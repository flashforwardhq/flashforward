// The rule for an internal-links change (lib/links.ts), pure so its test needs no database.
/** A links FIX keeps every word that was there and adds at least one link (HTML or Markdown). */
export function onlyAddsLinks(before: string, after: string) {
  const plain = (s: string) => s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();
  const nLinks = (s: string) => (s.match(/<a\b[^>]*href|\]\(/gi) ?? []).length;
  return plain(after).includes(plain(before)) && nLinks(after) > nLinks(before);
}
