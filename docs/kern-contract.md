# kerncms ↔ Astro: der Vertrag

Dieses Dokument beschreibt, was eine Astro-Website mitbringen muss, damit kerncms sie bearbeiten kann.
CMS und Website halten sich beide daran. Git ist die einzige Quelle der Wahrheit.

## 1. `kern.config.yaml` (Repo-Wurzel)

```yaml
version: 1
framework: astro
site:
  id: baeckerei-mueller          # stabiler Schlüssel, auch für Formulare und Statistik
  name: Bäckerei Müller
  url: https://baeckerei-mueller.de
branch: main                      # Live-Branch
preview:
  command: pnpm exec astro dev --port {port} --host {host} --ignore-lock   # {host}: 0.0.0.0 (Handy-Vorschau) oder 127.0.0.1
build:
  command: pnpm exec astro build
media:
  dir: public/media               # Uploads landen hier, URL = /media/<datei>
marks:                            # erlaubte Hervorhebungen in Feldern vom Typ "inline"
  - { id: accent, label: Akzent, class: mark-accent }
  - { id: marker, label: Marker, class: mark-marker }

pages:
  label: Seiten
  path: src/content/pages         # eine JSON-Datei pro Seite
  
blocks:                           # Bausteine, aus denen Seiten bestehen
  hero:
    label: Hero
    description: Große Überschrift mit Text und Button
    icon: layout-template         # lucide-Name
    fields:
      headline: { type: inline, label: Überschrift, required: true }
      text:     { type: textarea, label: Text }
      ...
  events:
    label: Termine
    icon: calendar-days
    source: events                # optional: Block zeigt eine Sammlung oder ein Global an.
                                  # Bei einer Sammlung listet der Editor die Einträge am Block;
                                  # Reihenfolge und ausgeblendete Einträge landen im Block als
                                  # entries: { order: [ids], hidden: [ids] } (fehlt = Standard).
                                  # Die Website wendet das an: ausgeblendete weglassen, `order`
                                  # zuerst, der Rest in der Standard-Reihenfolge danach.
    fields:
      limit: { type: number, label: Anzahl, default: 3 }

collections:
  posts:
    label: Beiträge
    singular: Beitrag
    path: src/content/posts
    format: md                    # md: Frontmatter + Body; json: eine Datei pro Eintrag
    titleField: title
    listFields: [date, category]
    sort: -date                   # optional: Standard-Reihenfolge (Feld, "-" = absteigend);
                                  # die Website sortiert genauso
    fields:
      title: { type: text, label: Titel, required: true }
      body:  { type: richtext, label: Inhalt }   # bei format md: der Markdown-Body (HTML erlaubt)
      ...

globals:
  site:
    label: Allgemein
    description: …
    path: src/content/globals/site.json
    fields: { … }

forms:
  kontakt:
    label: Kontaktformular
    fields:
      name:    { type: text, label: Name, required: true }
      email:   { type: email, label: E-Mail, required: true }
      message: { type: textarea, label: Nachricht, required: true }

redirects: src/content/globals/redirects.json
```

Felder sind immer ein Objekt `name → Definition`. Die Reihenfolge im YAML ist die Reihenfolge im Formular.

### Feldtypen

| type       | gespeichert als                     | Optionen |
|------------|-------------------------------------|----------|
| `text`     | string                              | `placeholder` nicht verwenden |
| `textarea` | string (Zeilenumbrüche `\n`)        | |
| `inline`   | string, HTML-Subset: nur `<span class="mark-…">`, `<br>` | nutzt `marks` |
| `richtext` | string, HTML (`p h2 h3 ul ol li strong em a blockquote`) | |
| `number`   | number                              | `suffix`, `min`, `max` |
| `boolean`  | boolean                             | |
| `select`   | string                              | `options: [{ label, value }]` |
| `date`     | string `YYYY-MM-DD`                 | |
| `image`    | string: `/media/x.jpg` (im Repository) oder eine volle URL (kerncms- oder S3-Speicher) | siehe „Medien-Speicher“ |
| `video`    | string wie bei `image`, Datei ist `.mp4` oder `.webm` | |
| `link`     | `{ "type": "page", "path": "/kontakt" }` oder `{ "type": "external", "url": "https://…", "newTab": true }` | |
| `tags`     | string[]                            | |
| `list`     | Array von Objekten                  | `fields: {…}`, `itemLabel: <feldname>` |
| `blocks`   | nur in Seiten (siehe unten)         | |

Jedes Feld kann `label`, `description`, `required` und `default` haben.

## 2. Seiten

`src/content/pages/<name>.json`. Der Dateiname ist frei; die URL steht in `path`.

```json
{
  "title": "Über uns",
  "path": "/ueber-uns",
  "seo": { "title": "", "description": "", "image": "", "noindex": false },
  "blocks": [
    { "id": "b-8f2k1", "type": "hero", "headline": "Drei <span class=\"mark-marker\">Generationen</span>", "text": "…" }
  ]
}
```

- `id` ist pro Seite eindeutig und stabil (das CMS vergibt `b-` + 5 Zeichen).
- Die Startseite hat `"path": "/"` und heißt `index.json`.
- Astro rendert alle Seiten über `src/pages/[...slug].astro` aus der Collection `pages`.

## 3. Markierungen für den visuellen Editor

Jede Block-Komponente setzt auf ihr Wurzelelement:

```html
<section data-kern-block="{block.id}" data-kern-type="{block.type}">
```

Jedes Element, das ein Feld direkt anzeigt, bekommt den Feldpfad relativ zum Block:

```html
<h1 data-kern-field="headline">…</h1>
<p data-kern-field="tiles.0.title">…</p>
<img data-kern-field="image" src="…">
<video data-kern-field="video" src="…" muted autoplay loop playsinline></video>
```

Globals, die im Layout erscheinen, verwenden `data-kern-global="site#phone"` (Datei-Schlüssel # Feldpfad).

Die Markierungen sind immer im HTML (sie stören nicht). Das Overlay-Skript lädt nur in der Vorschau:

```astro
{import.meta.env.KERN_PREVIEW && <script is:inline src={`${import.meta.env.KERN_CMS_URL}/kern-overlay.js`}></script>}
```

Damit die Vorschau auch auf dem Handy (gleiches WLAN, per QR-Code) funktioniert, lauscht der Vorschau-Server auf allen Netzwerk-Schnittstellen.
Mit `KERN_PREVIEW_LAN=0` bleibt er auf `127.0.0.1`.

Das CMS startet den Vorschau-Server mit den Umgebungsvariablen `KERN_PREVIEW=1` und `KERN_CMS_URL`. In `astro.config.mjs` daher
`vite: { define: … }` nicht nötig; Astro liest Variablen ohne `PUBLIC_` serverseitig über `import.meta.env` bzw. `process.env`.

## 4. Inline-Hervorhebungen

`inline`-Felder enthalten bereinigtes HTML mit erlaubten Mark-Klassen. Astro gibt sie mit `set:html` aus.
Die Website definiert die CSS-Klassen aus `marks` selbst.

## 5. Formulare und Statistik

Die Website kennt das CMS über die Datei `kern.public.json` im Repository. kerncms schreibt sie unter
Einstellungen → Einbindung („In die Website eintragen“) und hält sie beim Erneuern des Schlüssels aktuell:

```json
{ "url": "https://app.kerncms.com", "site": "pk_…" }
```

Die Website liest sie beim Bauen (Astro: `import.meta.glob("/kern.public.json", { eager: true })`).
Die Variablen `PUBLIC_KERN_URL` und `PUBLIC_KERN_SITE` haben Vorrang, z. B. für ein lokales CMS.

Der Schlüssel ist nicht geheim (er steht im HTML), aber zufällig und im CMS austauschbar.
Formulare werden nur von der Live-Adresse der Website (mit/ohne www), von eingetragenen weiteren Domains
und lokal von localhost angenommen.

- Formular: `POST {PUBLIC_KERN_URL}/api/public/{PUBLIC_KERN_SITE}/forms/{form}` mit JSON oder `FormData`.
  Antwort `{ ok: true }` oder `{ ok: false, errors: { feld: "Meldung" } }`. CORS ist offen.
  Ein Honeypot-Feld `_gotcha` muss leer bleiben. Spamschutz: ein verstecktes Feld `_t`, das das Script beim
  Laden mit `Date.now()` füllt. Fehlt der Wert, kam die Einsendung ohne JavaScript; unter 3 Sekunden gilt sie als Bot.
  Zusammen mit Links, HTML-Links und fremder Schrift ergibt das eine Spam-Einstufung: solche Einsendungen landen
  im CMS unter „Spam“, ohne Benachrichtigung. Sites ohne `_t` werden nicht nach Zeit bewertet.
  Jede Einsendung erscheint im CMS unter Formulare. Optional schickt das CMS eine Benachrichtigung per E-Mail
  (Empfänger und Betreff pro Formular im CMS einstellbar, Versand über den SMTP des CMS, ohne Reply-To;
  die Mail enthält einen Button, der eine neue Mail an den Besucher öffnet).
- Statistik (ohne Cookies, im Browser wird nichts gespeichert):
  `POST {PUBLIC_KERN_URL}/api/public/{PUBLIC_KERN_SITE}/collect` per `navigator.sendBeacon`, JSON als Text:
  - Seitenaufruf beim Laden: `{ "path": "/", "query": "?utm_source=…", "referrer": "…", "width": 1280, "tz": "Europe/Berlin" }`
  - Sichtbare Zeit, wenn der Tab verborgen oder geschlossen wird: `{ "type": "leave", "path": "/", "time": 42 }` (Sekunden)
  - Klick auf `tel:`, `mailto:`, Download oder externen Link: `{ "type": "click", "path": "/", "kind": "tel" | "mailto" | "download" | "outbound", "target": "…" }`

  Nicht senden, wenn `KERN_PREVIEW` aktiv ist. Das Snippet steht in `skills/kerncms-astro/references/patterns.md`.
  Alte Websites, die nur `{ path, referrer, width }` senden, funktionieren weiter.
  Land, Sprache, Betriebssystem, Browser und Besuche ermittelt kerncms auf dem Server (Geo-Header von CDN oder
  Zeitzone, Accept-Language, User-Agent). Standard ist anonym (IP wird nicht gespeichert, Tages-Salt, „Do Not Track“
  wird beachtet). Mit „Personenbezogene Statistik“ in den Einstellungen speichert kerncms zusätzlich IP-Adresse und
  User-Agent und erkennt wiederkehrende Besucher; nur mit Einwilligung der Besucher einschalten.

### Medien-Speicher

Wo neue Uploads landen, stellt man in den Website-Einstellungen unter „Medien“ ein:

- **Repository** (Standard): Datei in `media.dir`, Wert `/media/x.jpg`, geht mit dem Veröffentlichen live.
- **kerncms-Speicher**: Datei im Bucket von kerncms, Wert `<KERN_PUBLIC_URL>/files/<site-id>/x.jpg`, sofort online.
  `KERN_PUBLIC_URL` muss dafür öffentlich erreichbar sein.
- **Eigener S3-Speicher**: Bucket des Kunden (R2, AWS, Hetzner, MinIO …), Wert `<öffentliche Adresse>/<ordner>/x.jpg`.

Die Website muss daher beide Formen ausgeben können: `<img src={block.image}>` funktioniert für beide, ebenso `<video src={block.video}>`.
Wer `astro:assets` nutzt, muss die Domains unter `image.domains` erlauben.

„Medien verschieben“ kopiert Dateien in einen anderen Speicher, schreibt alle Verweise in Seiten, Einträgen und
Globals um und legt dafür einen Commit im Entwurf an. Alte Objekte im Speicher werden eine Stunde nach dem
nächsten Veröffentlichen gelöscht, damit die Live-Website bis dahin weiter funktioniert.

## 6. Weiterleitungen

`src/content/globals/redirects.json`: `[{ "from": "/alt", "to": "/neu", "status": 301 }]`.
`astro.config.mjs` liest die Datei und setzt `redirects`.

## 7. Git-Ablauf im CMS

- Das CMS arbeitet in einem eigenen Worktree auf dem Branch `kern/draft` (unter `.kern-data/` im CMS).
- Bearbeiten schreibt Dateien in den Worktree → Astro-Vorschau lädt neu.
- „Speichern" = Commit auf `kern/draft`.
- „Veröffentlichen" = Merge von `kern/draft` in `main`, danach Build.
- `node_modules` der Website wird in den Worktree verlinkt; vorher einmal `pnpm install` im Repo.

## Bedienung im visuellen Editor

Ein Linksklick auf ein markiertes Feld öffnet den ganzen Seitenbereich in der rechten Sidebar. Das passende Accordion öffnet sich und das Feld wird hervorgehoben. Texte ändern Sie im Eingabefeld. Ein Rechtsklick aktiviert Links, Menüs und Buttons. Externe Links benötigen eine Bestätigung. Unter **Weitere Aktionen → Editor-Einstellungen** lassen sich mehrere gleichzeitig geöffnete Abschnitte erlauben.

Die Sidebar enthält Seiten, Seitenbereiche, Seiteneinstellungen, Website-Informationen, Sammlungen und SEO. Bei einem Bereich mit Sammlungsquelle kann das jeweilige Element zusätzlich `data-kern-entry` mit der Eintrags-ID tragen. Die Vorschau öffnet dann den Eintrag. Ohne diese Angabe öffnet sie die Sammlung. Beim Anlegen aus dem Editor führt **Speichern und zurück in den Editor** zurück zur vorherigen Ansicht.

Die Vorschau bietet Desktop, Tablet, Smartphone und eine eigene Breite ab 320 Pixeln. Weitere Informationen enthalten die [Plugin-Anleitung](plugins.md) und die [Website-Informationen](website-informationen.md).
