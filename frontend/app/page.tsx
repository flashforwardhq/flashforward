'use client';
// The dashboard: one page, with routing in the browser (#/home, #/ready…). The shell and every screen are React
// (./shell.tsx, ../screens/); the dashboard's state and what its buttons do are lib/dashboard/, which React reads
// through useShell (lib/use-shell.ts).
import { useLegacy } from '../lib/use-shell.ts';
import { Down, Shell, Welcome } from './shell.tsx';

export default function Dashboard() {
  const shell = useLegacy();
  return (
    <div id="app">
      {!shell ? null : shell.down() ? <Down why={shell.down()} /> : shell.S.business ? <Shell shell={shell} /> : <Welcome shell={shell} />}
    </div>
  );
}
