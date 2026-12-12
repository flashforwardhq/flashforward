// Which browser the dashboard is open in (app 1.10.0). FlashForward works only in Google Chrome on a Mac: Microsoft
// Edge is told so before anything else (components/ChromeChain.tsx → EdgeGate).
export const isEdge = (ua = typeof navigator === 'undefined' ? '' : navigator.userAgent) => /\bEdg(A|iOS)?\//.test(ua);
