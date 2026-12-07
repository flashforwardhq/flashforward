// How debug Chrome reads each engine's page: the selectors and small scripts that run inside the page. When Google or
// ChatGPT redesign a page, this is the one file to change. Each `read` returns a JSON string.

// A source link: any site, including Google's own sites that are real sources (Play Store apps, YouTube, Blogger),
// but not Google's search pages, menus and account links. A Google redirect (/url?url=…) is unwrapped first.
const notGoogle = `(u) => {
  try { const x = new URL(u, location.href); if (/^\\/url$/.test(x.pathname) && (x.searchParams.get('url') || x.searchParams.get('q'))) u = x.searchParams.get('url') || x.searchParams.get('q'); } catch { return false; }
  if (!/^https?:/.test(u)) return false;
  const h = u.replace(/^https?:\\/\\//, '').split(/[/?#]/)[0].toLowerCase();
  return !/(^|\\.)(gstatic|googleusercontent|googleapis|doubleclick)\\./.test(h) && !/^((www|support|accounts|policies|maps|myactivity|translate|news|images|lens|consent)\\.)?google\\.[a-z.]+$/.test(h);
}`;
// The answer's picks, in order, read from its structure while the page is open (2026-11-29): headings and the bold
// first words of list items, each with its kind (tag + depth), so a place can be counted among items of the same kind
// ("Pillar" 4th among the h3 picks) without counting section headings like "Quick comparison" or "Best for:".
const picks = `(root) => {
  const out = [];
  const depth = (e) => { let d = 0; for (let x = e; x && x !== root; x = x.parentElement) d++; return d; };
  for (const e of root.querySelectorAll('h1, h2, h3, h4, h5, [role=heading], li > strong:first-child, li > b:first-child, li > p:first-child > strong:first-child, li > span:first-child > strong:first-child, p > strong:first-child')) {
    const t = (e.innerText || '').replace(/\\s+/g, ' ').trim();
    if (!t || t.length > 70 || /:$/.test(t) || /^(best for|key features?|pros|cons|price|pricing|why|verdict|summary|note|tip)\\b/i.test(t)) continue;
    out.push({ t, k: e.tagName.toLowerCase() + ':' + depth(e) });
  }
  return out.slice(0, 60);
}`;
const unwrap = `(u) => { try { const x = new URL(u, location.href); return (/^\\/url$/.test(x.pathname) && (x.searchParams.get('url') || x.searchParams.get('q'))) || u; } catch { return u; } }`;

export const ENGINES = {
  google: {
    read: `(() => {
      const ok = ${notGoogle};
      const seen = new Set(), results = [];
      // Result links are often an encoded Google redirect; the address shows in the result's cite line instead
      // ("https://www.example.com › blog › post"), so read it from there when the link itself isn't the site.
      const fromCite = (a) => {
        let box = a; for (let i = 0; i < 6 && box.parentElement && !box.querySelector('cite'); i++) box = box.parentElement;
        const c = (box.querySelector('cite')?.innerText || '').trim();
        if (!/^https?:\\/\\//.test(c)) return '';
        return c.replace(/\\s*›\\s*/g, '/').replace(/\\/?(…|\\.\\.\\.)$/, '').replace(/\\s+/g, '');
      };
      for (const h of document.querySelectorAll('#rso a h3, #search a h3')) {
        const a = h.closest('a'); if (!a) continue;
        const u = ok(a.href) ? a.href : fromCite(a);
        if (!u || !ok(u) || seen.has(u)) continue; seen.add(u);
        results.push({ url: u, title: h.innerText.trim() });
      }
      let ai = null;
      const head = [...document.querySelectorAll('h1, h2, [role=heading], strong, span')].find((e) => (e.innerText || '').trim() === 'AI Overview');
      if (head) {
        let box = head; for (let i = 0; i < 8 && box.parentElement && (box.innerText || '').length < 300; i++) box = box.parentElement;
        const un = ${unwrap};
        const links = [...new Set([...box.querySelectorAll('a[href]')].map((a) => un(a.href)).filter(ok))];
        const text = (box.innerText || '').replace(/^AI Overview\\s*/, '').replace(/[.#][\\w-]+(,[.#][\\w-]+)*\\{[^}]*\\}/g, '').trim();
        // "An AI Overview is not available for this search" / "Can't generate an AI overview right now": none shown.
        ai = /AI Overview is not available|generate an AI overview right now/i.test(text) ? null : { text: text.slice(0, 4000), links: links.slice(0, 20), items: (${picks})(box) };
      }
      // "People also ask": the questions Google shows under the results (2026-12-04). Each item carries its question in
      // data-q; failing that, the expandable rows under the "People also ask" heading.
      const paa = [];
      for (const e of document.querySelectorAll('[data-q]')) { const t = (e.getAttribute('data-q') || '').trim(); if (t && !paa.includes(t)) paa.push(t); }
      if (!paa.length) {
        const ph = [...document.querySelectorAll('h2, h3, [role=heading], span, div')].find((e) => /^People also ask$/i.test((e.innerText || '').trim()));
        let box = ph; for (let i = 0; i < 6 && box && box.parentElement && box.querySelectorAll('[aria-expanded]').length < 2; i++) box = box.parentElement;
        for (const e of box ? box.querySelectorAll('[aria-expanded]') : []) { const t = (e.innerText || '').split('\\n')[0].trim(); if (t && t.length < 200 && /\\?$|^(what|which|who|how|is|are|can|does|do|should|why|where|when)\\b/i.test(t) && !paa.includes(t)) paa.push(t); }
      }
      return JSON.stringify({ results: results.slice(0, 20), ai, paa: paa.slice(0, 12) });
    })()`,
  },
  ai_mode: {
    url: 'https://www.google.com/search?udm=50&hl=en',
    box: 'textarea[aria-label="Ask anything"], textarea[placeholder="Ask anything"], [contenteditable="true"][role="textbox"]',
    read: `(() => {
      const ok = ${notGoogle};
      const main = document.querySelector('[data-subtree="aimc"], [data-container-id="main-col"], #rso, main') || document.body;
      const text = (main.innerText || '').trim();
      const un = ${unwrap};
      const links = [...new Set([...main.querySelectorAll('a[href]')].map((a) => un(a.href)).filter(ok))];
      const busy = !!document.querySelector('[aria-label*="Stop"], [data-is-streaming="true"]');
      return JSON.stringify({ text: text.slice(0, 6000), links: links.slice(0, 30), busy, items: (${picks})(main) });
    })()`,
  },
  chatgpt: {
    url: 'https://chatgpt.com/',
    box: '#prompt-textarea, textarea[id*="composer"], [contenteditable="true"][role="textbox"], [contenteditable="true"]',
    read: `(() => {
      // 2026-11: messages are list items in the transcript, li[data-message-role="assistant"]; older pages used
      // data-message-author-role.
      const msgs = document.querySelectorAll('[data-message-role="assistant"], [data-message-author-role="assistant"]');
      const m = msgs[msgs.length - 1];
      if (!m) return JSON.stringify({ text: '', busy: true });
      const links = [...new Set([...m.querySelectorAll('a[href^="http"]')].map((a) => a.href.replace(/[?&]utm_source=chatgpt\\.com/, '')))];
      const busy = !!document.querySelector('[data-testid="stop-button"], button[aria-label*="Stop"]');
      return JSON.stringify({ text: (m.innerText || '').trim().slice(0, 6000), links: links.slice(0, 30), busy, items: (${picks})(m) });
    })()`,
  },
};
