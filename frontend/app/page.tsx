'use client';
// The dashboard: one page, with routing in the browser (#/home, #/ready…). The shell and every screen are React
// (./shell.tsx, ../screens/); the dashboard's state and what its buttons do are lib/dashboard/, which React reads
// through useShell (lib/use-shell.ts).
import { useLegacy } from '../lib/use-shell.ts';
import { Down, Shell, Welcome } from './shell.tsx';
import { EdgeGate, isEdge } from '../components/ChromeChain.tsx';

export default function Dashboard() {
  const shell = useLegacy();
  return (
    <div id="app">
      {/* Microsoft Edge: FlashForward works only in Google Chrome (app 1.10.0), before anything else. */}
      {!shell ? null : shell.down() ? <Down why={shell.down()} /> : isEdge() ? <EdgeGate /> : shell.S.business ? <Shell shell={shell} /> : <Welcome shell={shell} />}
    </div>
  );
}
