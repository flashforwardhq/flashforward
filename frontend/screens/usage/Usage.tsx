'use client';
// Usage (#/usage): what FlashForward uses across every business (the agent CLI, pictures, posting), by module, step, service
// and business, with a forecast for the next 7 days. Its own data: GET /api/usage (src/usage.ts), loaded on the way
// in and again when it's over a minute old.
import { useEffect, useState } from 'react';
import { Icon } from '../../components/icons.tsx';
import { stamp } from '../../lib/format.ts';

const MODULE: Record<string, string> = { social: 'Social posts', seo: 'SEO & AEO', business: 'Setup', flash: 'Flash chat', core: 'Checks', app: 'Other' };
const STEP: Record<string, string> = {
  write_post: 'Make a post', research: 'Research', ideas: 'Ideas', learn: 'Learn from results', study: 'Study competitors', previews: 'Style previews',
  photos: 'Collect product photos', publish: 'Post on Instagram', measure: 'Read results', refresh_token: 'Keep Instagram connected',
  read_site: 'Read your website', find_competitors: 'Find competitors', chat: 'Chat with Flash', profile_chat: 'Business profile interview', read_file: 'Read a file', check: 'Agent CLI check',
};
const SERVICE: Record<string, [string, string]> = {
  claude: ['Claude Code', 'Thinking: writing, research, checking, chat'], codex: ['Codex', 'Thinking: writing, research, checking, chat'],
  agy: ['Antigravity', 'Thinking: writing, research, checking, chat'], gemini: ['Gemini', 'AI pictures'], openrouter: ['OpenRouter', 'AI pictures'],
  instagram: ['Instagram', 'Publishing posts (free, 50 a day per account)'], imgbb: ['ImgBB', 'Hosting slides for an hour while Instagram fetches them (free)'],
};
const KIND: Record<string, string> = { reported: 'Reported by the service', estimated: 'Estimated from a price list', free: 'Free', unreported: 'Cost not reported' };
/** The agent CLIs: counted in calls and tokens, not units. */
const isAgent = (service: string) => ['claude', 'codex', 'agy'].includes(service);
const PERIODS = [['today', 'Today', 'today', 'Today'], ['week', '7 days', 'in the last 7 days', 'Last 7 days'], ['month', '30 days', 'in the last 30 days', 'Last 30 days']] as const;
type Period = (typeof PERIODS)[number][0];

const num = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `${(n / 1e6).toFixed(1)}M` : n >= 1e4 ? `${Math.round(n / 1e3)}k` : n >= 1e3 ? `${(n / 1e3).toFixed(1)}k` : String(Math.round(n)));
const usd = (n: number) => (n === 0 ? '$0' : n < 0.01 ? '<$0.01' : n < 10 ? `$${n.toFixed(2)}` : `$${Math.round(n)}`);
const secs = (ms: number) => (ms < 60_000 ? `${Math.round(ms / 1000)} s` : `${(ms / 60_000).toFixed(1)} min`);
const mod = (m: string) => MODULE[m] ?? m;
const step = (s: string) => STEP[s] ?? (s ? s.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase()) : '–');
const dayLabel = (d: string) => new Date(`${d}T12:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
const s1 = (n: number) => (n === 1 ? '' : 's');

// Kept between visits to the page, so coming back shows the last numbers at once.
const cache: { data: any; at: number } = { data: null, at: 0 };

function useUsage() {
  const [data, setData] = useState<any>(cache.data);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const load = async () => {
    setLoading(true); setError('');
    try {
      const res = await fetch('/api/usage');
      const d = await res.json();
      if (!res.ok) throw new Error(d.error || `The server answered ${res.status}.`);
      cache.data = d; cache.at = Date.now(); setData(d);
    } catch (e: any) { setError(e.message); }
    setLoading(false);
  };
  useEffect(() => { if (!cache.data || Date.now() - cache.at > 60_000) void load(); }, []);
  return { data, error, loading, load };
}

const Tile = ({ label, big, sub, cls = '' }: { label: React.ReactNode; big: string; sub: string; cls?: string }) =>
  <div className={`u-tile ${cls}`}><span className="u-l">{label}</span><b>{big}</b><span className="u-s">{sub}</span></div>;
const Share = ({ v, all }: { v: number; all: number }) => <span className="u-share"><i style={{ width: `${all ? Math.max(2, (v / all) * 100) : 0}%` }} /></span>;
const Nothing = ({ text = 'Nothing yet.' }: { text?: string }) => <p className="muted sm-t">{text}</p>;
const Table = ({ cls = '', head, children }: { cls?: string; head: string[]; children: React.ReactNode }) => (
  <div className="u-scroll"><table className={`tbl u-tbl ${cls}`}><thead><tr>{head.map((h, i) => <th key={i} className={h === '' ? 'u-w' : undefined}>{h}</th>)}</tr></thead><tbody>{children}</tbody></table></div>
);
const Unknown = () => <span className="muted" title="No runs yet to go on">–</span>;

export function Usage() {
  const { data: d, error, loading, load } = useUsage();
  const [period, setPeriod] = useState<Period>('week');
  const head = <div className="page-h"><h1>Usage</h1><p>What FlashForward uses for all your businesses: your agent CLI for thinking, pictures, and posting. Use it to see which modules and steps cost the most.</p></div>;
  if (!d) return <main className="content"><div className="page">{head}<section className="card"><p className="muted">{error ? <><Icon name="alert" size={13} /> {error}</> : 'Loading…'}</p></section></div></main>;

  const t = d[period];
  const [, , periodName, title] = PERIODS.find((p) => p[0] === period)!;
  const fc = d.forecast as any[];
  const fcUsd = fc.reduce((a, f) => a + f.usd, 0);
  const fcTokens = fc.reduce((a, f) => a + f.tokens, 0);
  const fcRuns = fc.filter((f) => f.module !== 'flash').reduce((a, f) => a + f.runs, 0);
  const igMax = Math.max(0, ...d.instagram.last24.map((r: any) => r.posts));
  const days = d.daily as any[];
  const max = Math.max(...days.map((x) => x.usd), 0);
  const mUsd = (d.byModule as any[]).reduce((a, m) => a + m.usd, 0);

  return (
    <main className="content">
      <div className="page">{head}
        <section className="card">
          <div className="sec-h"><h3>{title}</h3><div className="row">
            <div className="seg">{PERIODS.map(([k, l]) => <button key={k} className={period === k ? 'on' : ''} onClick={() => setPeriod(k)}>{l}</button>)}</div>
            <button className="btn sm ghost" onClick={() => void load()} disabled={loading} aria-label="Refresh"><Icon name="refresh" size={13} /></button></div></div>
          <div className="u-tiles">
            <Tile label={<><Icon name="cpu" size={12} /> Agent CLI</>} big={`${num(t.agentCalls)} call${s1(t.agentCalls)}`} sub={`${num(t.tokens)} tokens${t.claudeUsd ? ` · ${usd(t.claudeUsd)} if paid by API` : ''}`} />
            <Tile label={<><Icon name="image" size={12} /> AI pictures</>} big={num(t.pictures)} sub={t.pictures ? `${usd(t.pictureUsd)} estimated` : 'None made'} />
            <Tile label={<><Icon name="send" size={12} /> Instagram posts</>} big={num(t.posts)} sub={`Busiest account: ${igMax} of ${d.instagram.limit} in the last 24 hours`} />
            <Tile label={<><Icon name="clock" size={12} /> Next 7 days</>} big={`~${num(fcRuns)} agent runs`} sub={fc.length ? `~${num(fcTokens)} tokens · ~${usd(fcUsd)} if paid by API` : 'Not enough to go on yet'} cls="fc" />
          </div>
          <p className="muted sm-t u-note"><Icon name="alert" size={11} /> “If paid by API” is what the same work would cost on Claude’s API, as Claude Code reports it. On a subscription you don’t pay it: it shows how big the work is. Codex and Antigravity report tokens, not a cost. Used {periodName}: {usd(t.usd)} in all.</p>
        </section>

        <section className="card"><h3>Per day</h3><p className="muted sm-t">What each day’s work would cost if paid by API, last 30 days.</p>
          {max > 0 ? (
            <div className="u-chart" role="img" aria-label="Estimated cost per day, last 30 days">
              <div className="u-bars">{days.map((x) => (
                <div key={x.day} className="u-bar" tabIndex={0} style={{ '--h': `${Math.max(x.usd ? 2 : 0, (x.usd / max) * 100)}%` } as React.CSSProperties}><i />
                  <span className="u-tip"><b>{dayLabel(x.day)}</b>{usd(x.usd)} if paid by API · {num(x.calls)} agent call{s1(x.calls)} · {num(x.tokens)} tokens</span></div>
              ))}</div>
              <div className="u-axis"><span>{dayLabel(days[0].day)}</span><span>{dayLabel(days[days.length - 1].day)}</span></div>
              <span className="u-max">{usd(max)}</span>
            </div>
          ) : <Nothing text={`Nothing recorded yet. Counting started ${d.since ? stamp(d.since) : 'when this page was added'}: every agent call, picture and post from now on shows here.`} />}
        </section>

        <div className="two u-two">
          <section className="card"><h3>By module</h3><p className="muted sm-t">Last 30 days.</p>
            {d.byModule.length ? <Table head={['Module', 'Runs', 'Tokens', 'If paid by API', 'Time', '']}>
              {(d.byModule as any[]).map((m) => <tr key={m.module}><td><b>{mod(m.module)}</b></td><td>{num(m.runs)}</td><td>{num(m.tokens)}</td><td>{usd(m.usd)}</td><td>{secs(m.ms)}</td><td className="u-w"><Share v={m.usd} all={mUsd} /></td></tr>)}
            </Table> : <Nothing />}</section>
          <section className="card"><h3>Next 7 days</h3><p className="muted sm-t">The average run of each step, times how many are coming: from your Plan where a module knows, else this week’s pace.</p>
            {fc.length ? <>
              <Table head={['Step', 'Runs', 'Tokens', 'If paid by API']}>
                {fc.map((f) => (
                  <tr key={`${f.module}.${f.step}`}><td><b>{step(f.step)}</b><span className="muted sm-t"> · {mod(f.module)}</span><br /><span className="muted sm-t">{f.basis === 'plan' ? 'From your Plan' : 'At this week’s pace'}</span></td><td>{num(f.runs)}</td>
                    <td>{f.known ? `~${num(f.tokens)}` : <Unknown />}</td><td>{f.known ? `${f.usd < 0.01 ? '' : '~'}${usd(f.usd)}` : <Unknown />}</td></tr>
                ))}
              </Table>
              {fc.some((f) => !f.known) ? <Nothing text="– means it hasn’t run yet, so there’s nothing to go on." /> : null}
            </> : <Nothing text="Nothing planned yet." />}</section>
        </div>

        <section className="card"><h3>By step</h3><p className="muted sm-t">Which steps cost the most, last 30 days. A run can call the agent more than once (making a post writes it, then checks it).</p>
          {d.bySteps.length ? <Table head={['Step', 'Runs', 'Per run', 'Time per run', 'Total']}>
            {(d.bySteps as any[]).map((s) => (
              <tr key={`${s.module}.${s.step}`}><td><b>{step(s.step)}</b><span className="muted sm-t"> · {mod(s.module)}</span>{s.failed ? <> <span className="chip c-red">{s.failed} failed</span></> : null}</td><td>{num(s.runs)}</td>
                <td>{s.tokens ? `${num(s.tokens / s.runs)} tokens · ` : ''}{s.units && !s.tokens ? `${num(s.units / s.runs)} · ` : ''}{usd(s.usd / s.runs)}</td><td>{secs(s.ms / s.runs)}</td><td>{usd(s.usd)}</td></tr>
            ))}
          </Table> : <Nothing />}</section>

        <div className="two u-two">
          <section className="card"><h3>By service</h3>
            {d.byService.length ? (d.byService as any[]).map((s) => {
              const [name, what] = SERVICE[s.service] ?? [s.service, ''];
              const kinds = String(s.kinds ?? '').split(',').filter(Boolean).map((k) => KIND[k] ?? k).join(' · ');
              return (
                <div key={s.service} className="li-row"><div className="grow"><b>{name}</b><span>{what}</span></div>
                  <div className="u-sv"><b>{isAgent(s.service) ? `${num(s.calls)} calls · ${num(s.tokens)} tokens` : `${num(s.units)} ${s.service === 'instagram' ? 'posts' : s.service === 'imgbb' ? 'images hosted' : 'pictures'}`}</b><span>{s.kinds === 'unreported' ? kinds : `${usd(s.usd)} · ${kinds}`}</span></div></div>
              );
            }) : <Nothing />}</section>
          <section className="card"><h3>By business</h3>
            {d.byBusiness.length ? (d.byBusiness as any[]).map((b) => <div key={b.name} className="li-row"><div className="grow"><b>{b.name}</b></div><span className="muted sm-t">{num(b.runs)} runs · {num(b.tokens)} tokens · {usd(b.usd)}</span></div>) : <Nothing />}</section>
        </div>

        <section className="card"><h3>Latest calls</h3>
          {d.recent.length ? <Table cls="u-calls" head={['When', 'What', 'Business', 'Used', 'Cost']}>
            {(d.recent as any[]).map((r, i) => (
              <tr key={i}><td className="mono">{stamp(r.at)}</td><td>{SERVICE[r.service]?.[0] ?? r.service}: {step(r.step)} <span className="muted sm-t">· {mod(r.module)}{r.model ? ` · ${r.model}` : ''}</span>{r.ok ? null : <> <span className="chip c-red">failed</span></>}</td><td>{r.business || '–'}</td>
                <td>{isAgent(r.service) ? `${num(r.tokens)} tokens · ${secs(r.ms)}` : num(r.units)}</td><td>{r.kind === 'unreported' ? 'Not reported' : r.kind === 'free' ? 'Free' : `${usd(r.usd)}${r.kind === 'estimated' ? ' est.' : ''}`}</td></tr>
            ))}
          </Table> : <Nothing />}</section>
      </div>
    </main>
  );
}
