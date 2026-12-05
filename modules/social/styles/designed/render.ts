import { type Kit, need } from '../kit.ts';

// Flash wrote the HTML itself. The slide page removes scripts and anything from the web (src/media.ts).
export default function render(c: any, k: Kit): string[] {
  const slides = (Array.isArray(c.slides) ? c.slides : []).map((h: unknown) => String(h ?? '')).filter((h: string) => h.trim()).slice(0, 8);
  need(slides.length, '"slides": at least one HTML slide');
  // AI pictures are named by the post ("ai-1.png"); keep only names that exist, so a slide never points elsewhere.
  return slides.map((h: string) => h.replace(/\bsrc=(["'])([^"']+)\1/gi, (m, q, name) => (k.pictures.includes(name) ? m : `src=${q}${q}`)));
}
