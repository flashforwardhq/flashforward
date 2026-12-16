'use client';
// The agent CLI and its Chrome (#/agent, Settings → Agent and Chrome, and the first start before any business).
// One choice for every business: Claude Code, Codex or Antigravity (src/agents.ts). Connecting checks the CLI answers
// on the owner's own login; then Chrome: Claude Code uses Claude in Chrome, Codex and Antigravity a Chrome window of
// FlashForward's own (src/chrome.ts). The check proves Flash can open a page, type and click (src/agent-setup.ts).
// Its own state and API calls, like Settings → The loop.
import { useCallback, useEffect, useState } from 'react';
import * as api from '../../lib/api.ts';
import { Icon } from '../../components/icons.tsx';
import type { Shell } from '../../lib/use-shell.ts';
import { ProblemHelp } from '../../components/ProblemHelp.tsx';
import { BrowserChoice, ChromeChain } from '../../components/ChromeChain.tsx';

type Busy = '' | 'connect' | 'check' | 'skip' | 'open' | 'model' | 'effort';
const CUSTOM = '__custom__';

/** The saved agent and the choices, loaded once; `set` after each change the server confirms. */
export function useAgent() {
  const [state, set] = useState<api.AgentState | null>(null);
  const [error, setError] = useState('');
  const load = useCallback(async () => {
    try { set(await api.agents()); setError(''); } catch (e: any) { setError(e.message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  return { state, set, error, load };
}
export type Agent = ReturnType<typeof useAgent>;

/** Whether the first start still needs the agent step (no agent, or Chrome neither checked nor put off). */
export const needsSetup = (s: api.AgentState | null) => !s?.agent || s.agent.browser === 'pending';

const activeModelOf = (choice: api.AgentChoice, saved?: api.AgentSetup | null) =>
  saved && saved.id === choice.id ? (saved.model ?? choice.defaultModel) : choice.defaultModel;

const modelLabelOf = (choice: api.AgentChoice, model: string) =>
  choice.models.find((m) => m.id === model)?.name || model || 'CLI default';

function ModelField({ choice, value, disabled, onPick, onSave, busy }: {
  choice: api.AgentChoice; value: string; disabled?: boolean;
  onPick?: (next: string) => void; onSave?: (next: string) => Promise<void>; busy?: boolean;
}) {
  const isPreset = choice.models.some((m) => m.id === value);
  const [customOpen, setCustomOpen] = useState(!isPreset);
  const [draft, setDraft] = useState(isPreset ? '' : value);
  // Only re-sync from `value` when switching agents or after an external/saved update (never mid-typing in `onPick` mode).
  useEffect(() => {
    const preset = choice.models.some((m) => m.id === value);
    setCustomOpen(!preset);
    if (!preset) setDraft(value);
  }, [choice.id, onSave ? value : choice.id]);

  const selectVal = customOpen ? CUSTOM : value;
  const current = choice.models.find((m) => m.id === value);
  const id = `agent-model-${choice.id}`;

  return (
    <div className="agent-model">
      <div className="row agent-model-row">
        <label htmlFor={id}>Model</label>
        <select
          id={id}
          className="in"
          value={selectVal}
          disabled={disabled || busy}
          onChange={(e) => {
            const v = e.target.value;
            if (v === CUSTOM) {
              const nextDraft = isPreset ? '' : value;
              setCustomOpen(true);
              setDraft(nextDraft);
              onPick?.(nextDraft);
              return;
            }
            setCustomOpen(false);
            if (onSave) void onSave(v);
            else onPick?.(v);
          }}
        >
          {choice.models.map((m) => (
            <option key={m.id || '__default__'} value={m.id}>
              {m.id ? `${m.name} (${m.id})` : m.name}
            </option>
          ))}
          <option value={CUSTOM}>Custom model…</option>
        </select>
      </div>
      {customOpen ? (
        <div className="row agent-model-custom">
          <input
            className="in"
            type="text"
            value={draft}
            disabled={disabled || busy}
            placeholder={choice.defaultModel || 'Enter model ID'}
            aria-label={`Custom ${choice.name} model`}
            onChange={(e) => {
              const v = e.target.value;
              setDraft(v);
              onPick?.(v);
            }}
          />
          {onSave ? (
            <button
              className="btn sm primary"
              type="button"
              disabled={disabled || busy || !draft.trim() || draft.trim() === value}
              onClick={() => void onSave(draft.trim())}
            >
              {busy ? 'Saving…' : 'Save'}
            </button>
          ) : null}
        </div>
      ) : null}
      <p className="muted sm-t">
        {customOpen
          ? `Enter any model ID supported by ${choice.name}.`
          : current?.desc || `Active model: ${value || 'CLI default'}.`}
      </p>
    </div>
  );
}

/** Claude Code's effort level for every run (Claude Code only), saved as soon as it's picked. */
function EffortField({ state, disabled, busy, onSave }: {
  state: api.AgentState; disabled?: boolean; busy?: boolean; onSave: (next: api.Effort) => void;
}) {
  const efforts = state.efforts ?? [];
  if (!efforts.length) return null;
  const value = state.agent?.effort ?? state.defaultEffort ?? 'medium';
  const current = efforts.find((e) => e.id === value);
  return (
    <div className="agent-model">
      <div className="row agent-model-row">
        <label htmlFor="agent-effort">Effort</label>
        <select id="agent-effort" className="in" value={value} disabled={disabled || busy}
          onChange={(e) => onSave(e.target.value as api.Effort)}>
          {efforts.map((e) => <option key={e.id} value={e.id}>{e.name}</option>)}
        </select>
      </div>
      <p className="muted sm-t">{busy ? 'Saving…' : current?.desc}</p>
    </div>
  );
}

/** Choose and connect the agent, then Chrome. `onDone` after Chrome is checked or put off. */
export function AgentSetup({ agent, onDone, editing: startEditing = false, shell }: { agent: Agent; onDone?: () => void; editing?: boolean; shell?: Shell }) {
  const s = agent.state;
  const [editing, setEditing] = useState(startEditing);
  const [choice, setChoice] = useState<string>('');
  const [model, setModel] = useState<string>('');
  const [busy, setBusy] = useState<Busy>('');
  const [error, setError] = useState('');
  useEffect(() => {
    if (!s || choice) return;
    const initId = s.agent?.id ?? 'claude';
    const initChoice = s.choices.find((c) => c.id === initId);
    setChoice(initId);
    if (initChoice) setModel(activeModelOf(initChoice, s.agent));
  }, [s, choice]);

  if (!s) return <section className="card"><p className="muted sm-t">{agent.error ? `Couldn’t load: ${agent.error}` : 'Loading…'}</p></section>;
  const saved = s.agent;
  const choosing = !saved || editing;
  const picked = s.choices.find((c) => c.id === choice);
  const selected = s.choices.find((c) => c.id === saved?.id);
  const reconnecting = !!saved && picked?.id === saved.id;
  const chromeName = s.chromeProfile?.name || 'FlashForward';
  const bName = s.browser?.short ?? 'Chrome'; // Chrome or Edge (app 1.16.0)

  const pickAgent = (c: api.AgentChoice) => {
    setChoice(c.id);
    setModel(activeModelOf(c, saved));
    setError('');
  };

  const act = async (what: Busy, nextModel?: string) => {
    if (busy) return;
    setBusy(what); setError('');
    try {
      const next = what === 'connect'
        ? await api.connectAgent(picked!.id, model)
        : what === 'model'
          ? await api.setAgentModel(nextModel ?? '', saved!.revision)
          : what === 'effort'
            ? await api.setAgentEffort(nextModel as api.Effort, saved!.revision)
          : await api.configureChrome(what as 'check' | 'skip' | 'open', saved!.revision);
      agent.set(next);
      if (what === 'connect') setEditing(false);
      if (what === 'check' || what === 'skip') onDone?.();
    } catch (e: any) {
      setError(e.message);
      await agent.load();
    } finally { setBusy(''); }
  };
  const err = error ? <><p className="add-err" role="alert">{error}</p><ProblemHelp message={error} place={choosing ? 'Connect your agent CLI' : 'Chrome check'} shell={shell} /></> : null;

  const chooser = (
    <>
      <div className="agent-options" role="group" aria-label="Agent CLI">
        {s.choices.map((c) => (
          <button key={c.id} className="agent-option" type="button" aria-pressed={c.id === choice} disabled={!!busy} onClick={() => pickAgent(c)}>
            <b>{c.name}</b><code>{c.id}</code><span>{c.installed ? 'Installed' : 'Install needed'}</span>
          </button>
        ))}
      </div>
      {picked ? <>
        <ModelField choice={picked} value={model} disabled={!!busy} onPick={setModel} />
        <p className="sm-t">{reconnecting ? 'After switching accounts, reconnect to check the CLI’s current sign-in.' : <>To sign in, run <code>{picked.login}</code> in your terminal.</>}</p>
        <p className="sm-t"><a href={picked.install} target="_blank" rel="noopener noreferrer">{picked.installed ? 'Installation help' : `Install ${picked.name}`}</a></p>
      </> : null}
      {err}
      <div className="row agent-actions">
        {saved ? <button className="btn ghost" type="button" disabled={!!busy} onClick={() => { setEditing(false); pickAgent(selected!); }}>Back</button> : null}
        <button className="btn primary" type="button" disabled={!picked || !!busy} onClick={() => void act('connect')}>
          {busy === 'connect' ? 'Checking the CLI…' : reconnecting ? 'Reconnect agent' : 'Connect agent'}
        </button>
      </div>
    </>
  );

  const browser = (
    <div className="agent-browser">
      {saved && selected ? (
        <div className="agent-saved-model">
          <ModelField
            choice={selected}
            value={activeModelOf(selected, saved)}
            disabled={!!busy}
            busy={busy === 'model'}
            onSave={(m) => act('model', m)}
          />
          {saved.id === 'claude' ? <EffortField state={s} disabled={!!busy} busy={busy === 'effort'} onSave={(e) => void act('effort', e)} /> : null}
        </div>
      ) : null}
      {s.browser ? <BrowserChoice b={s.browser} disabled={!!busy} onChange={(x) => agent.set(x)} /> : null}
      {s.chain?.length ? <ChromeChain chain={s.chain} b={s.browser} busy={busy === 'check'} onCheck={() => void act('check')} onReload={agent.load} /> : null}
      {saved?.id === 'claude' ? null : <>
        <p className="sm-t">{bName} profile <b>{chromeName}</b></p>
        <p className="sm-t">Sign in to the sites you want Flash to use in this window. Flash reopens the same profile each time.</p>
        <p className="sm-t"><button className="btn sm" type="button" disabled={!!busy} onClick={() => void act('open')}>{busy === 'open' ? `Opening ${bName}…` : `Open ${chromeName} in ${bName}`}</button>{' '}
          <a href={s.browser?.download ?? 'https://www.google.com/chrome/'} target="_blank" rel="noopener noreferrer">Get {s.browser?.name ?? 'Google Chrome'}</a></p>
      </>}
      {saved?.browser === 'connected' ? <p className="sm-t" role="status"><Icon name="check" size={13} /> {bName} connected.</p> : null}
      {err}
      <div className="row agent-actions">
        {saved?.browser !== 'connected' ? <button className="btn ghost" type="button" disabled={!!busy} onClick={() => void act('skip')}>{busy === 'skip' ? 'Saving…' : 'Set up later'}</button> : null}
        {/* With the chain, its own link holds Check Chrome until it passes (app 1.10.0). */}
        {!s.chain?.length || saved?.browser === 'connected' ? <button className="btn primary" type="button" disabled={!!busy} onClick={() => void act('check')}>
          {busy === 'check' ? `Checking ${bName}…` : saved?.browser === 'connected' ? 'Check again' : `Check ${bName}`}
        </button> : null}
      </div>
      <button className="btn sm ghost" type="button" disabled={!!busy} onClick={() => { setEditing(true); if (selected) pickAgent(selected); }}>Change or reconnect agent</button>
    </div>
  );

  return (
    <div className="page agent-setup">
      <div className="page-h">
        <h1>{choosing ? 'Connect your agent CLI' : `Connect your browser for ${selected?.name ?? ''}`}</h1>
        <p>{choosing ? 'Choose the CLI and model Flash will use, for every business, to research, draft and answer questions. It runs on your own login.' : `Pick Chrome or Edge, then check that Flash can open a page, type into a field and click a button. Flash uses ${bName} for Search Console, Keyword Planner, Instagram and directory listings.`}</p>
      </div>
      <section className="card">{choosing ? chooser : browser}</section>
    </div>
  );
}

/** #/agent: the same, for an open business; back to Settings when Chrome is done. */
export function AgentPage({ shell }: { shell: Shell }) {
  const agent = useAgent();
  return <AgentSetup agent={agent} shell={shell} onDone={() => { location.hash = '#/settings'; }} />;
}

/** Settings → Agent and Chrome: which agent, its model selector, whether Chrome is connected, and a link to change it. */
export function AgentCard({ toast }: { toast?: (msg: string, icon?: string) => void }) {
  const { state, set, error, load } = useAgent();
  const [busy, setBusy] = useState(false);
  const [saveErr, setSaveErr] = useState('');
  const a = state?.agent;
  const choice = a ? state!.choices.find((c) => c.id === a.id) : state?.choices.find((c) => c.id === 'claude');
  const activeModel = choice ? activeModelOf(choice, a) : '';

  const saveModel = async (nextModel: string) => {
    if (!a || !choice || busy) return;
    setBusy(true); setSaveErr('');
    try {
      const next = await api.setAgentModel(nextModel, a.revision);
      set(next);
      toast?.(`Model set to ${modelLabelOf(choice, nextModel)}.`, 'check');
    } catch (e: any) {
      setSaveErr(e.message);
      await load();
    } finally { setBusy(false); }
  };
  const saveEffort = async (next: api.Effort) => {
    if (!a || busy) return;
    setBusy(true); setSaveErr('');
    try {
      set(await api.setAgentEffort(next, a.revision));
      toast?.(`Effort set to ${state?.efforts?.find((e) => e.id === next)?.name ?? next}.`, 'check');
    } catch (e: any) {
      setSaveErr(e.message);
      await load();
    } finally { setBusy(false); }
  };

  return (
    <section className="card" id="agent">
      <div className="sec-h"><h3><Icon name="cpu" size={16} /> Agent and Chrome</h3><a className="btn sm" href="#/agent">Manage</a></div>
      <p className="sm-t">{!state ? (error ? `Couldn’t load: ${error}` : 'Loading…')
        : a ? `${choice?.name ?? a.id}${a.version ? ` (${a.version})` : ''} · ${modelLabelOf(choice!, activeModel)} · ${state.browser?.short ?? 'Chrome'} ${a.browser === 'connected' ? 'connected' : 'not connected yet: Flash skips work that needs it'}`
          : `Claude Code (${choice ? modelLabelOf(choice, choice.defaultModel) : 'claude-opus-5-5'}), until you choose. Choose which agent CLI Flash uses for all your businesses.`}</p>
      {a && choice ? (
        <ModelField choice={choice} value={activeModel} busy={busy} onSave={saveModel} />
      ) : null}
      {a?.id === 'claude' && state ? <EffortField state={state} busy={busy} onSave={(e) => void saveEffort(e)} /> : null}
      {saveErr ? <p className="add-err" role="alert">{saveErr}</p> : null}
    </section>
  );
}
