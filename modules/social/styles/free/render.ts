import { type Kit, need } from '../kit.ts';

// Flash's own: Flash wrote every slide's HTML itself, with no layout of ours. The slide page removes scripts and
// anything from the web (src/media.ts); pictures it names must be files it was given.
export default function render(c: any, k: Kit): string[] {
  const slides = (Array.isArray(c.slides) ? c.slides : []).map((h: unknown) => String(h ?? '')).filter((h: string) => h.trim()).slice(0, 10);
  need(slides.length, '"slides": at least one HTML slide');
  return slides.map((h: string) => h.replace(/\bsrc=(["'])([^"']+)\1/gi, (m, q, name) => (k.pictures.includes(name) ? m : `src=${q}${q}`)));
}
