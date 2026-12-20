// kernCMS variables v1
(() => {
  if (window.__kernVariables) return;
  window.__kernVariables = true;
  const extensions = new Map(/* kern-values */ []);
  const templates = new Map();
  const pattern = /\{\{\s*([\w-]+\.[\w-]+)\s*\}\}/g;
  const locale = document.documentElement.lang || "de-DE";
  const browser = new Intl.Locale(navigator.language || "de");
  const language = new Intl.DisplayNames(locale, { type: "language" });
  const country = new Intl.DisplayNames(locale, { type: "region" });
  const date = new Intl.DateTimeFormat(locale, { dateStyle: "medium" });
  const time = new Intl.DateTimeFormat(locale, { hour: "2-digit", minute: "2-digit" });
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "long" });
  function values() {
    const now = new Date();
    return new Map([
      ...extensions,
      ["system.date", date.format(now)],
      ["system.time", time.format(now)],
      ["system.year", String(now.getFullYear())],
      ["system.weekday", weekday.format(now)],
      ["system.language", language.of(browser.language)],
      ["system.timezone", date.resolvedOptions().timeZone],
      ["system.country", browser.region ? country.of(browser.region) : ""],
      ["system.url", location.origin + location.pathname],
    ]);
  }
  function render(node, template, data) {
    const output = template.replace(pattern, (token, key) => data.get(key) ?? token);
    if (output !== node.data) node.data = output;
    if (output !== template) templates.set(node, { template, output });
  }
  function scan(root) {
    const data = values();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    let node;
    while ((node = walker.nextNode())) {
      if (!node.data.includes("{{") || node.parentElement?.closest("script,style,textarea,code,pre,noscript,[contenteditable]")) continue;
      render(node, node.data, data);
    }
  }
  function refresh() {
    const data = values();
    for (const [node, { template, output }] of templates) {
      if (!node.isConnected || node.data !== output) templates.delete(node);
      else render(node, template, data);
    }
  }
  function start() {
    scan(document.body);
    document.addEventListener("kern:patch", event => scan(event.target));
    document.addEventListener("astro:page-load", () => scan(document.body));
    document.addEventListener("visibilitychange", () => { if (!document.hidden) refresh(); });
    function tick() {
      if (templates.size && !document.hidden) refresh();
      setTimeout(tick, 60000 - Date.now() % 60000);
    }
    tick();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start, { once: true });
  else start();
})();
