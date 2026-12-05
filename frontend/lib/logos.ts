// Service logos for Connectors, taken from each company's own website or official asset host (2026-11-24).
// Files live in public/logos/. Trademarks belong to their owners.
export const FILES: Record<string, string> = {
  claude: 'claude.svg',         // claude.com/icon.svg
  shopify: 'shopify.png',       // shopify.com apple-touch-icon
  instagram: 'instagram.webp',  // instagram.com apple-touch-icon
  gmail: 'gmail.png',           // Google product branding (gstatic)
  gsc: 'gsc.png',               // Google product branding (gstatic)
  linkedin: 'linkedin.svg',     // LinkedIn favicon (static.licdn.com)
  ahrefs: 'ahrefs.svg',         // static.ahrefs.com/favicon.svg
  elevenlabs: 'elevenlabs.svg', // elevenlabs.io/icon.svg
  dataforseo: 'dataforseo.png', // dataforseo.com site icon
  higgsfield: 'higgsfield.png', // higgsfield.ai apple-icon
  semrush: 'semrush.svg',       // semrush.com favicon.svg
  canva: 'canva.png',           // static.canva.com apple-touch icon
  runway: 'runway.png',         // runwayml.com icon
  klaviyo: 'klaviyo.png',       // klaviyo.com apple-touch icon
  meta: 'meta.ico',             // meta.com site icon (static.xx.fbcdn.net)
  instagram_api: 'instagram.webp',
  imgbb: 'imgbb.png',           // imgbb.com apple-touch-icon (simgbb.com), 2026-11-26
  openrouter: 'openrouter.png', // openrouter.ai apple-touch-icon, 2026-11-26
  gemini: 'gemini.svg',         // Google Gemini sparkle (gstatic), 2026-11-26
};

export function logo(id: string, size = 30): string {
  const f = FILES[id];
  if (!f) return '';
  return `<span class="logo-t" style="width:${size}px;height:${size}px"><img src="/logos/${f}" alt="" width="${size}" height="${size}" loading="lazy"></span>`;
}
