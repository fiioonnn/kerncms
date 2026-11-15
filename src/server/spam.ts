import { createHash } from "node:crypto";


/*
 * Spam check for public form submissions. Signals add up; at SPAM_SCORE the submission is
 * stored as spam (own tab, no mail, no notification) instead of being dropped, so a false
 * alarm can be moved back. The honeypot (_gotcha) is handled before this and drops silently.
 *
 * _t: the form carries an empty hidden field "_t" that the site's script fills with Date.now()
 * on page load. Bots that post the raw form without running JavaScript send it empty; bots
 * that do run it usually submit within a second or two. Sites without the field send no _t
 * at all and are not judged on timing.
 */

const SPAM_SCORE = 2;
const MIN_FILL_MS = 3000;

const URL_PATTERN = /\b(?:https?:\/\/|www\.)\S+/gi;
const MARKUP_LINK = /<a\s[^>]*href|\[url[=\]]|\[\/url\]|\[link[=\]]/i;
const FOREIGN_SCRIPT = /[\u0400-\u04FF\u4E00-\u9FFF\u3040-\u30FF\uAC00-\uD7AF\u0E00-\u0E7F]/g;

// Links to booking tools: a real enquiry asks for a call, a sales pitch sends its own calendar.
const BOOKING_LINK = /\b(?:calendly\.com|cal\.com|tidycal\.com|zcal\.co|savvycal\.com|hubspot\.com\/meetings|meetings\.hubspot)\b/i;

// Phrases only a cold pitch uses (freelancers, SEO and link sellers, lead-gen agencies).
// Deliberately narrow: things a real client might say ("SEO", "Google", "book a call",
// a link to their own site) are not in here, and no single phrase decides on its own.
const PITCH_PHRASES = [
  /\bfreelance (?:writer|copywriter|developer|designer)\b/i,
  /\b(?:do|would) you have (?:any )?(?:use|need) for (?:a|an|my|our)\b/i,
  /\bbook a time with me\b/i,
  /\bhoping to connect\b/i,
  /\bI(?:'m| am) (?:currently )?looking for new (?:opportunities|clients|projects)\b/i,
  /\b(?:guest post(?:ing)?|link insertion|sponsored post|do-?follow)\b/i,
  /\b(?:our|my) (?:seo|marketing|web design|development|lead generation|appointment setting|outsourcing) services?\b/i,
  /\b(?:increase|boost) your (?:website(?:'s)? )?(?:traffic|rankings?|sales|leads)\b/i,
  /\bI (?:came across|was checking out|noticed) your (?:website|site)\b/i,
  /\b(?:reply|respond) (?:with )?["“]?(?:stop|no|remove|unsubscribe)\b/i,
];

// Words that only occur in English or only in German, to tell the language of the message.
const EN_WORDS = new Set("the and you your with have for that this are would could can any our we i'm i've it's what about looking help if more from".split(" "));
const DE_WORDS = new Set("der die das und ich sie wir ihr ihre ihnen mit für ist sind ein eine einen nicht auch bitte gerne würde könnte haben habe über bei vielen dank hallo guten tag".split(" "));

export type SpamCheck = { spam: boolean; reasons: string[] };

export function checkSpam(data: Record<string, string>, meta: { t?: string; now?: number } = {}): SpamCheck {
  const reasons: string[] = [];
  let score = 0;
  const add = (points: number, reason: string) => {
    score += points;
    reasons.push(reason);
  };
  const values = Object.values(data);
  const all = values.join("\n");

  // Timing
  if (meta.t !== undefined) {
    const started = Number(meta.t);
    if (!meta.t.trim() || !Number.isFinite(started)) add(2, "Ohne JavaScript abgeschickt");
    else {
      const elapsed = (meta.now ?? Date.now()) - started;
      if (elapsed >= 0 && elapsed < MIN_FILL_MS) add(2, "In weniger als 3 Sekunden ausgefüllt");
    }
  }

  // Links
  if (MARKUP_LINK.test(all)) add(2, "Enthält HTML- oder Forum-Links");
  const links = all.match(URL_PATTERN)?.length ?? 0;
  if (links >= 3) add(2, `Enthält ${links} Links`);
  else if (links > 0) add(1, links === 1 ? "Enthält einen Link" : `Enthält ${links} Links`);

  // A name with a link or markup is never a name.
  const name = (data.name ?? "").trim();
  if (name && (/https?:\/\/|www\.|<|>/i.test(name) || name.length > 80)) add(2, "Ungewöhnlicher Name");

  // Mostly Cyrillic / Asian script on a German site.
  const letters = all.match(/\p{L}/gu)?.length ?? 0;
  const foreign = all.match(FOREIGN_SCRIPT)?.length ?? 0;
  if (letters > 20 && foreign / letters > 0.3) add(2, "Überwiegend fremde Schrift");

  // Sales pitches. Several weak hints have to come together, so a real enquiry that happens
  // to be in English, mention a call or carry a link is never caught by this alone.
  const pitches = PITCH_PHRASES.filter((p) => p.test(all)).length;
  if (pitches) {
    let hints = pitches;
    if (BOOKING_LINK.test(all)) hints++;
    if (isMostlyEnglish(all)) hints++;
    if (hints >= 3) add(2, "Typische Werbe- oder Akquise-Anfrage");
  }

  return { spam: score >= SPAM_SCORE, reasons };
}

function isMostlyEnglish(text: string) {
  const words = text.toLowerCase().match(/[\p{L}']+/gu) ?? [];
  if (words.length < 15) return false;
  const en = words.filter((w) => EN_WORDS.has(w)).length;
  const de = words.filter((w) => DE_WORDS.has(w)).length;
  return en / words.length > 0.12 && en > de * 3;
}

/*
 * StopForumSpam (free public list of addresses that sent spam elsewhere). Only the MD5 hash
 * of the email goes out, never the address or the visitor's IP. Counts only when the list is
 * fairly sure (confidence ≥ 50), and any failure or slow answer lets the message through.
 */
const SFS_MIN_CONFIDENCE = 50;
const sfsCache = new Map<string, { listed: boolean; at: number }>();

export async function checkSpamLists(email: string | undefined): Promise<string | null> {
  const address = (email ?? "").trim().toLowerCase();
  if (!address.includes("@")) return null;
  const hash = createHash("md5").update(address).digest("hex");
  const cached = sfsCache.get(hash);
  if (cached && Date.now() - cached.at < 6 * 3600_000) return cached.listed ? SFS_REASON : null;
  try {
    const res = await fetch(`https://api.stopforumspam.org/api?emailhash=${hash}&json`, { signal: AbortSignal.timeout(2000) });
    if (!res.ok) return null;
    const body = (await res.json()) as { success?: number; emailhash?: { appears?: number; confidence?: number } };
    if (body.success !== 1) return null;
    const listed = Boolean(body.emailhash?.appears) && (body.emailhash?.confidence ?? 0) >= SFS_MIN_CONFIDENCE;
    if (sfsCache.size > 5000) sfsCache.clear();
    sfsCache.set(hash, { listed, at: Date.now() });
    return listed ? SFS_REASON : null;
  } catch {
    return null;
  }
}

const SFS_REASON = "E-Mail-Adresse steht auf einer öffentlichen Spam-Liste";
