'use client';
// Usage the FlashForward team sees (app 1.18.0, src/telemetry.ts): on by default, said plainly on the first screen
// (TelemetryNote), with its switch in Settings (TelemetryCard). What's sent: TELEMETRY.md.
import { useEffect, useState } from 'react';
import * as api from '../lib/api.ts';
import { Switch } from './ui.tsx';

const LIST = 'https://github.com/flashforwardhq/flashforward/blob/main/TELEMETRY.md';
const WHAT = 'your business’s name, website and time zone, which tools are on, and counts like posts made and approved';
const NEVER = 'Never your posts, chats, keys or emails.';

function useTelemetry() {
  const [t, set] = useState<api.Telemetry | null>(null);
  useEffect(() => { api.telemetry().then(set, () => {}); }, []);
  const toggle = async (on: boolean) => set(await api.setTelemetry(on));
  return { t, toggle };
}

/** The first screen's line: what's shared, and a way to turn it off right there. */
export function TelemetryNote() {
  const { t, toggle } = useTelemetry();
  if (!t || t.envOff) return null;
  return (
    <p className="telemetry-note">
      {t.on
        ? <>To make FlashForward better, it shares a few things with the FlashForward team: {WHAT}. {NEVER} <a href={LIST} target="_blank" rel="noreferrer">What’s sent</a> · <button type="button" onClick={() => void toggle(false)}>Turn off</button></>
        : <>Usage sharing is off: nothing is sent to the FlashForward team. <button type="button" onClick={() => void toggle(true)}>Turn on</button></>}
    </p>
  );
}

/** Settings → Help improve FlashForward. */
export function TelemetryCard({ toast }: { toast: (msg: string, ic?: string) => void }) {
  const { t, toggle } = useTelemetry();
  if (!t) return null;
  const flip = async () => {
    try { await toggle(!t.setting); toast(t.setting ? 'Usage sharing is off' : 'Usage sharing is on. Thank you!', 'check'); }
    catch (e: any) { toast(e.message); }
  };
  return (
    <section className="card">
      <div className="sec-h"><h3>Help improve FlashForward</h3>{t.envOff ? null : <Switch on={t.on} onClick={() => void flip()} label={`Usage sharing ${t.on ? 'off' : 'on'}`} />}</div>
      <p className="muted sm-t">
        {t.envOff ? 'Off for this run: FLASHFORWARD_TELEMETRY=0 is set.'
          : t.on ? <>So we can see what works and fix what doesn’t, FlashForward shares with its team: {WHAT}. {NEVER} </>
          : 'Off: nothing is sent to the FlashForward team. '}
        {t.envOff ? null : <a href={LIST} target="_blank" rel="noreferrer">Every field that’s sent</a>}
      </p>
    </section>
  );
}
