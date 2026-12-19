// The words a visitor reads, pulled out of a piece of a page's code. Pure: the dashboard and the server both use it.

/** The words a visitor (or Google's results page) reads, pulled out of the code; '' when there are none. */
export function readable(code: string): string {
  let t = String(code || '');
  const attr = t.match(/^\s*[\w-]+\s*=\s*"([^"]*)"\s*$/); if (attr) return attr[1].trim(); // title="…", description="…"
  t = t.replace(/<script[\s\S]*?<\/script>/g, ' ').replace(/<style[\s\S]*?<\/style>/g, ' ');
  for (let i = 0; i < 12 && /\{[^{}]*\}/.test(t); i++) t = t.replace(/\{[^{}]*\}/g, ' '); // JSX and data in {…}
  t = t.replace(/<[^>]*>/g, ' ').replace(/[\w-]+=\s*("[^"]*"|'[^']*')?\s*\/?>?/g, ' ')
    .replace(/^\s*[\w$]+\s*:\s*['"`]/, '').replace(/^\s*['"`]/, '').replace(/['"`]\s*,?\s*$/, '')
    .replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
  return /[a-z]{3}/i.test(t) && !/^(import|const|export)\b/.test(t) ? t : '';
}

/** Names one exact version of a draft: pictures made for another version are out of date. */
export function draftKey(it: { page?: string; changes?: any[] }): string {
  const s = JSON.stringify([it.page ?? '', ...(it.changes ?? []).map((c) => [c.file, c.before, c.after, !!c.create])]);
  let a = 0x811c9dc5, b = 5381;
  for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 0x01000193); b = (Math.imul(b, 33) + c) | 0; }
  return (a >>> 0).toString(16).padStart(8, '0') + (b >>> 0).toString(16).padStart(8, '0');
}
