// The dashboard's state and actions (lib/dashboard/, plain TypeScript), read by the React screens. It keeps
// the state (shell.S) and handles every data-act / data-form / data-change; each time it changes something it calls
// render(), and React draws again (shell.subscribe).
'use client';
import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { flushSync } from 'react-dom';

type Legacy = typeof import('./dashboard/index.ts');
export type Shell = Legacy['shell'];

let loading: Promise<Legacy> | null = null;
const load = () => (loading ??= import('./dashboard/index.ts').then((m) => {
  // `npm run dev` only: the dashboard's state in the browser console (window.ff), for trying a screen with made-up data.
  if (process.env.NODE_ENV === 'development') (window as any).ff = m.shell;
  return m;
}));

const none = () => () => {};
/** The dashboard's state once it has loaded, drawing again whenever it changes. */
export function useLegacy(): Shell | null {
  const [m, setM] = useState<Legacy | null>(null);
  useEffect(() => { void load().then(setM, (e) => console.error(e)); }, []);
  // React draws at once when today's code does (flushSync), so its handlers can focus what was just drawn
  // (`render(); el.focus()`), as they did when they drew everything themselves.
  const subscribe = useCallback((fn: () => void) => (m ? m.shell.subscribe(() => flushSync(fn)) : none()), [m]);
  useSyncExternalStore(subscribe, () => m?.shell.version() ?? -1, () => -1);
  return m ? m.shell : null;
}
