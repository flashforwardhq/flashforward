// Which browser the dashboard is open in (app 1.10.0), and the owner's browser, Chrome or Edge (app 1.16.0): module
// screens are written for Chrome, and say Edge when Edge is the one (src/browser-words.ts, the same swap the server uses).
import { swapBrowserWords, type BrowserWords } from '../../src/browser-words.ts';

export const isEdge = (ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) => /\bEdg(A|iOS)?\//.test(ua);

let owner: BrowserWords | null = null;
/** Set from the server's state on every load. */
export const setOwnerBrowser = (b: BrowserWords | null | undefined) => { owner = b ?? null; };
/** Help written for Chrome, in the owner's browser's words. */
export const inBrowser = (text: string) => swapBrowserWords(text, owner);
