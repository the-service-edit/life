import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SCHEMA, titleOf, type Coll, type Rec } from '../lib/schema';
import { closeRec, create, get, getApp, getUI, list, nav, openRec, setApp, setSettings, settings, setUI, toast, toastUndo, undo, update, useApp, useDB, useUI } from '../lib/store';
import { addDays, fmtDate, fmtDur, fmtTime, today } from '../lib/dates';
import { commitProposals, parseDump, search, setTaskDone, todayView, logTime, catOf, type Proposal } from '../lib/logic';
import { cloudConfigured, crmLive, prospectIds, signIn, signOut, syncNow, syncState, useSync } from '../lib/sync';
import { seedDemo, seedReference } from '../lib/seed';
import { download, exportAll } from '../lib/io';
import { Check, Icon, Menu, MenuItem, Modal, Pill, useMobile, useMedia } from './kit';
import { RecordForm } from './parts';

export const extras: Partial<Record<Coll, (p: { rec: Rec }) => ReactNode>> = {};

export const NAV: { g: string; items: [string, string, string][] }[] = [
  { g: 'Workspace', items: [['/today', 'Today', 'today'], ['/planner', 'Planner', 'calendar'], ['/tasks', 'Tasks', 'tasks'], ['/inbox', 'Inbox', 'inbox'], ['/goals', 'Goals', 'goals']] },
  { g: 'The Service Edit', items: [['/crm', 'CRM', 'crm'], ['/clients', 'Clients', 'clients'], ['/projects', 'Projects', 'projects'], ['/finance', 'Finance', 'finance'], ['/ai', 'AI Workspace', 'ai']] },
  { g: 'Personal', items: [['/sober', 'Sober', 'drop'], ['/cycle', 'Cycle', 'cycle'], ['/budget', 'Budget', 'star'], ['/fitness', 'Fitness', 'fitness'], ['/notes', 'Notes', 'notes'], ['/personal', 'Personal planning', 'personal'], ['/reviews', 'Reviews', 'reviews']] },
  { g: 'System', items: [['/settings', 'Settings', 'settings'], ['/integrations', 'Integrations', 'plug']] },
];
export const pageName = (path: string) => { if (path === '/more') return { group: '', label: 'More' }; if (path === '/business') return { group: '', label: 'The Service Edit' }; for (const g of NAV) for (const [p, l] of g.items) if (path === p || path.startsWith(p + '/')) return { group: g.g, label: l }; return { group: 'Workspace', label: 'Today' }; };

// ── quick capture ───────────────────────────────────────────────────────────
const CAPTURE: [string, string, string, string][] = [['task', 'Task', 'tasks', 'What needs doing?'], ['event', 'Event', 'calendar', 'Lunch tomorrow 12:30pm'], ['prospect', 'Prospect', 'crm', 'Business name'], ['expense', 'Expense', 'finance', '22 Canva'], ['workout', 'Workout', 'fitness', 'Run 8km 45m'], ['note', 'Note', 'notes', 'Idea, link or thought'], ['client', 'Client', 'clients', 'Client name'], ['dump', 'Brain dump', 'wand', 'Everything on your mind, in one go…']];
function parseWhen(text: string) {
  let t = text, date: string | null = null, start: number | null = null;
  const d = today(), rx: [RegExp, () => string][] = [[/\btoday\b/i, () => d], [/\btomorrow\b/i, () => addDays(d, 1)], [/\bnext week\b/i, () => addDays(d, 7)]];
  for (const [r, f] of rx) if (r.test(t)) { date = f(); t = t.replace(r, ''); break; }
  const days = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'], dm = new RegExp(`\\b(?:on )?(${days.join('|')}|mon|tue|wed|thu|fri|sat|sun)\\b`, 'i').exec(t);
  if (!date && dm) { const i = days.findIndex((x) => x.startsWith(dm[1].toLowerCase().slice(0, 3))); let n = addDays(d, 1); while ((new Date(n + 'T12:00:00Z').getUTCDay() + 6) % 7 !== i) n = addDays(n, 1); date = n; t = t.replace(dm[0], ''); }
  const tm = /\b(?:at )?(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/i.exec(t) || /\b(?:at )?(\d{1,2}):(\d{2})\b/.exec(t);
  if (tm) { let h = +tm[1]; const ap = (tm[3] || '').toLowerCase(); if (ap === 'pm' && h < 12) h += 12; if (ap === 'am' && h === 12) h = 0; if (h < 24) { start = h * 60 + +(tm[2] || 0); t = t.replace(tm[0], ''); } }
  return { text: t.replace(/\s{2,}/g, ' ').trim(), date, start };
}
export function captureItem(type: string, text: string): { c: Coll; r: Rec } | null {
  const raw = text.trim(); if (!raw) return null; const w = parseWhen(raw);
  switch (type) {
    case 'event': return { c: 'events', r: create('events', { title: w.text || raw, kind: 'event', date: w.date || today(), start: w.start, allDay: w.start == null, duration: w.start == null ? null : 60 }) };
    case 'prospect': { const live = crmLive(), stages = live ? syncState().crmStages?.email || [] : settings().stages; return { c: 'prospects', r: create('prospects', { ...(live ? prospectIds(raw) : {}), name: raw, pipeline: 'email', stage: stages[0] || 'Lead identified', source: 'Quick capture' }) }; }
    case 'expense': { const m = /\$?\s*(\d+(?:[.,]\d{1,2})?)/.exec(raw), amount = m ? +m[1].replace(',', '.') : null; return { c: 'expenses', r: create('expenses', { vendor: raw.replace(m?.[0] || '', '').trim() || 'Expense', amount, date: today(), gstIncluded: true, category: 'other' }) }; }
    case 'workout': { const l = raw.toLowerCase(), km = /(\d+(?:\.\d+)?)\s*km/.exec(l), mins = /(\d+)\s*(?:m|min|mins)\b/.exec(l), hrs = /(\d+(?:\.\d+)?)\s*h/.exec(l); const type2 = /run|jog/.test(l) ? 'run' : /swim/.test(l) ? 'swim' : /ride|bike|cycl/.test(l) ? 'ride' : /gym|strength|weights/.test(l) ? 'strength' : /walk/.test(l) ? 'walk' : /yoga|stretch|mobility/.test(l) ? 'mobility' : 'other';
      const date = w.date || today(), ahead = date > today(); // a future date plans the session; today or earlier logs it
      return { c: 'workouts', r: create('workouts', { title: ahead ? w.text || raw : raw, type: type2, status: ahead ? 'planned' : 'done', date, start: ahead ? w.start ?? null : null, distanceKm: km ? +km[1] : null, duration: hrs ? Math.round(+hrs[1] * 60) + (mins ? +mins[1] : 0) : mins ? +mins[1] : null, completedAt: ahead ? null : new Date().toISOString() }) }; }
    case 'note': { const [first, ...rest] = raw.split('\n'); const url = /https?:\/\/\S+/.exec(raw)?.[0]; return { c: 'notes', r: create('notes', { title: first.slice(0, 120), body: rest.join('\n'), kind: url ? 'link' : 'note', url: url || null, date: today() }) }; }
    case 'client': return { c: 'clients', r: create('clients', { name: raw, status: 'active', billing: 'monthly', color: 'lav' }) };
    default: return { c: 'tasks', r: create('tasks', { title: w.text || raw, status: w.date ? 'todo' : 'inbox', date: w.date, start: w.start, duration: w.start != null ? 30 : null }) };
  }
}
export function QuickCapture() {
  const app = useApp(), [type, setType] = useState(app.capture?.type || 'task'), [text, setText] = useState(app.capture?.text || ''), [props, setProps] = useState<Proposal[] | null>(null);
  const close = () => setApp({ capture: null }), meta = CAPTURE.find((c) => c[0] === type)!;
  const save = (keepOpen = false) => {
    if (type === 'dump') { if (!props) return setProps(parseDump(text)); const n = commitProposals(props); toastUndo(`${n} item${n === 1 ? '' : 's'} added`); return close(); }
    const out = captureItem(type, text); if (!out) return;
    toast(`${SCHEMA[out.c].label} captured`, { action: { label: 'Open', fn: () => openRec(out.c, out.r.id) } }); setText(''); if (!keepOpen) close();
  };
  return (
    <Modal onClose={close} w={600}>
      <div className="p-3">
        <div className="flex gap-1 flex-wrap mb-2">{CAPTURE.map(([k, l, ic]) => <button key={k} className={`btn sm ${type === k ? 'pri' : 'ghost'}`} onClick={() => { setType(k); setProps(null); }}><Icon n={ic} s={13} />{l}</button>)}</div>
        {props ? (
          <div><div className="lbl mb-1.5">Proposed from your brain dump. Untick anything you don't want, then confirm. Nothing is saved until you do.</div>
            <div className="card divide-y divide-bd2 max-h-[46vh] scroll">{props.map((p, i) => <div key={i} className="flex items-center gap-2 px-2.5 py-2"><Check on={p.keep} onChange={(v) => setProps(props.map((x, j) => (j === i ? { ...x, keep: v } : x)))} label="Keep" /><input className="inp bare flex-1" value={p.title} onChange={(e) => setProps(props.map((x, j) => (j === i ? { ...x, title: e.target.value } : x)))} />{p.kind === 'workout' ? <Pill hue="sage">Workout</Pill> : p.category && <Pill hue={catOf(p.category)?.hue}>{p.clientId ? get('clients', p.clientId)?.name : catOf(p.category)?.label}</Pill>}<span className="muted num text-[.85rem] w-16 text-right whitespace-nowrap">{fmtDur(p.duration)}</span><span className="muted text-[.85rem] w-16 text-right">{p.date ? fmtDate(p.date, 'rel') : 'Inbox'}</span></div>)}</div></div>
        ) : type === 'dump' || type === 'note' ? <textarea autoFocus className="inp" rows={type === 'dump' ? 6 : 4} placeholder={meta[3]} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); }} />
          : <input autoFocus className="inp !h-11 text-[1.1rem]" placeholder={meta[3]} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') save(e.shiftKey); }} enterKeyHint="done" />}
        <div className="flex items-center gap-2 mt-3"><span className="faint text-[.82rem] max-md:hidden">{type === 'dump' ? 'Splits into tasks with a client, time estimate and day. You confirm before anything is saved.' : type === 'task' ? 'Goes to your Inbox unless you say "today", "tomorrow" or a weekday. Shift+Enter keeps this open.' : type === 'event' ? 'Understands "tomorrow", weekdays and times like 2:30pm.' : 'Minimal now, details later.'}</span>
          <button className="btn ml-auto" onClick={props ? () => setProps(null) : close}>{props ? 'Back' : 'Cancel'}</button><button className="btn pri" disabled={!text.trim()} onClick={() => save()}>{type === 'dump' ? (props ? `Add ${props.filter((p) => p.keep).length}` : 'Sort it out') : 'Capture'}</button></div>
      </div>
    </Modal>
  );
}

// ── command palette ─────────────────────────────────────────────────────────
export function Palette() {
  useDB(); const [q, setQ] = useState(''), [i, setI] = useState(0), close = () => setApp({ palette: false });
  const cmds = useMemo(() => {
    const a: { label: string; icon: string; hint?: string; run: () => void }[] = [];
    for (const [k, l, ic] of CAPTURE) a.push({ label: k === 'dump' ? 'Brain dump into tasks' : k === 'workout' ? 'Log a workout' : k === 'expense' ? 'Record an expense' : `New ${l.toLowerCase()}`, icon: ic, hint: 'Create', run: () => setApp({ capture: { type: k, text: '' }, palette: false }) });
    for (const g of NAV) for (const [p, l, ic] of g.items) a.push({ label: `Go to ${l}`, icon: ic, hint: g.g, run: () => { nav(p); close(); } });
    a.push({ label: 'Undo last change', icon: 'undo', run: () => { const l = undo(); toast(l ? `Undone: ${l}` : 'Nothing to undo'); close(); } }, { label: 'Switch light / dark', icon: 'moon', run: () => { setSettings({ theme: settings().theme === 'dark' ? 'light' : 'dark' }); close(); } },
      { label: 'Export a full backup', icon: 'download', run: () => { download(`life-2027-backup-${today()}.json`, exportAll(), 'application/json'); close(); } }, { label: 'Sync now', icon: 'refresh', run: () => { syncNow(); close(); } }, { label: 'Start end-of-day shutdown', icon: 'moon', run: () => { nav('/today?shutdown=1'); close(); } });
    return a;
  }, []);
  const s = q.trim().toLowerCase(), shown = s ? cmds.filter((c) => c.label.toLowerCase().includes(s)).slice(0, 6) : cmds.slice(0, 9), found = s ? search(s, 14) : [];
  const total = shown.length + found.length + (s ? 1 : 0);
  const run = (n: number) => { if (n < shown.length) return shown[n].run(); const f = found[n - shown.length]; if (f) { if (f.c === 'clients') nav('/clients/' + f.r.id); else openRec(f.c, f.r.id); close(); } else if (s) { captureItem('task', q); toast('Captured to Inbox'); close(); } };
  useEffect(() => setI(0), [q]);
  return (
    <Modal onClose={close} w={620}>
      <div className="flex items-center gap-2 px-3.5 h-12 border-b border-bd"><Icon n="search" className="text-tx2" /><input autoFocus className="flex-1 bg-transparent outline-none text-[1.05rem]" placeholder="Search everything, or type a command…" value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => { if (e.key === 'ArrowDown') { e.preventDefault(); setI((x) => Math.min(total - 1, x + 1)); } if (e.key === 'ArrowUp') { e.preventDefault(); setI((x) => Math.max(0, x - 1)); } if (e.key === 'Enter') run(i); }} aria-label="Command palette" /><span className="kbd">esc</span></div>
      <div className="p-1.5 max-h-[56vh] scroll">
        {shown.map((c, n) => <button key={c.label} className={`w-full flex items-center gap-2.5 px-2.5 h-9 rounded-md border-0 text-left ${i === n ? 'bg-sel text-sel-tx' : 'bg-transparent'}`} onMouseEnter={() => setI(n)} onClick={() => run(n)}><Icon n={c.icon} s={15} /><span className="flex-1 trunc">{c.label}</span>{c.hint && <span className="faint text-[.82rem]">{c.hint}</span>}</button>)}
        {found.length > 0 && <div className="cap px-2.5 pt-3 pb-1">Results</div>}
        {found.map((f, n) => { const k = shown.length + n; return <button key={f.c + f.r.id} className={`w-full flex items-center gap-2.5 px-2.5 h-9 rounded-md border-0 text-left ${i === k ? 'bg-sel text-sel-tx' : 'bg-transparent'}`} onMouseEnter={() => setI(k)} onClick={() => run(k)}><span className="pill">{SCHEMA[f.c].label}</span><span className="flex-1 trunc">{titleOf(f.c, f.r)}</span></button>; })}
        {s && <button className={`w-full flex items-center gap-2.5 px-2.5 h-9 rounded-md border-0 text-left ${i === total - 1 ? 'bg-sel text-sel-tx' : 'bg-transparent'}`} onMouseEnter={() => setI(total - 1)} onClick={() => run(total - 1)}><Icon n="plus" s={15} /><span className="trunc">Capture "{q}" as a task</span></button>}
      </div>
    </Modal>
  );
}

// ── inspector (right panel on desktop, sheet on phone) ──────────────────────
export function Inspector() {
  const app = useApp(), ui = useUI(), mob = useMobile(), overlay = useMedia('(max-width: 1279px)'); useDB();
  if (!app.sel) return null; const { c, id } = app.sel, rec = get(c, id), X = extras[c];
  const head = <div className="flex items-center gap-2 px-4 h-12 border-b border-bd flex-none"><span className="cap">{SCHEMA[c].label}</span><div className="ml-auto flex items-center gap-1">{c === 'clients' && <button className="btn sm" onClick={() => { nav('/clients/' + id); closeRec(); }}>Open workspace</button>}<button className="btn ghost icon sm" onClick={closeRec} aria-label="Close panel"><Icon n="x" /></button></div></div>;
  const body = <div className="scroll flex-1 min-h-0">{rec && X && <div className="px-4 pt-3"><X rec={rec} /></div>}<RecordForm c={c} id={id} key={c + id} /></div>;
  if (mob) return <Modal onClose={closeRec} full><div className="flex flex-col h-full">{head}{body}</div></Modal>;
  const drag = (e: React.PointerEvent) => { e.preventDefault(); const x0 = e.clientX, w0 = ui.inspW; const mv = (ev: PointerEvent) => setUI({ inspW: Math.max(320, Math.min(640, w0 + x0 - ev.clientX)) }); const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); }; window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); };
  return (
    <aside className={`bg-bg border-l border-bd flex flex-col h-full no-print ${overlay ? 'absolute right-0 top-0 z-30' : 'relative flex-none'}`} style={{ width: ui.inspW, boxShadow: overlay ? 'var(--shadow)' : undefined }} aria-label="Details">
      <div className="absolute left-0 top-0 bottom-0 w-1.5 -ml-[3px] cursor-col-resize hover:bg-[var(--lav-s)] opacity-40 z-10" onPointerDown={drag} role="separator" aria-label="Resize panel" />
      {head}{body}
    </aside>
  );
}

// ── focus mode ──────────────────────────────────────────────────────────────
export function FocusMode() {
  const app = useApp(); useDB(); const t = get('tasks', app.focus), key = 'life2027.focus';
  const [st, setSt] = useState<{ id: string; start: number | null; acc: number }>(() => { try { const s = JSON.parse(localStorage.getItem(key) || 'null'); if (s && s.id === app.focus) return s; } catch { /* ignore */ } return { id: app.focus!, start: Date.now(), acc: 0 }; }), [, tick] = useState(0);
  useEffect(() => { localStorage.setItem(key, JSON.stringify(st)); }, [st]);
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 1000); return () => clearInterval(i); }, []);
  if (!t) return null;
  const secs = Math.floor(st.acc + (st.start ? (Date.now() - st.start) / 1000 : 0)), mm = String(Math.floor(secs / 60)).padStart(2, '0'), ss = String(secs % 60).padStart(2, '0'), est = t.duration || 0;
  const end = (done: boolean) => { const mins = Math.round(secs / 60); if (mins >= 1) logTime({ minutes: mins, taskId: t.id }); if (done) setTaskDone(t.id, true, true); localStorage.removeItem(key); setApp({ focus: null }); toast(mins >= 1 ? `${fmtDur(mins)} logged${done ? ' and task completed' : ''}` : done ? 'Task completed' : 'Focus ended'); };
  const subs: any[] = t.subtasks || [], cl = get('clients', t.clientId), pr = get('projects', t.projectId);
  return (
    <div className="fixed inset-0 z-[60] bg-bg flex flex-col items-center justify-center px-6 fade-in" role="dialog" aria-label="Focus mode">
      <div className="w-full max-w-[640px]">
        <div className="cap mb-3 flex items-center gap-2"><Icon n="focus" s={14} />Focus{cl && <Pill hue={cl.color}>{cl.name}</Pill>}{pr && <span className="normal-case tracking-normal">{pr.title}</span>}</div>
        <h1 className="!text-[2.2rem]">{t.title}</h1>
        <div className="text-[4.4rem] font-semibold tracking-tight num my-6 leading-none">{mm}:{ss}{est ? <span className="text-[1.1rem] muted font-medium ml-3">of {fmtDur(est)} planned</span> : null}</div>
        {t.notes && <p className="muted whitespace-pre-wrap mb-4 max-h-40 scroll">{t.notes}</p>}
        {subs.length > 0 && <div className="card divide-y divide-bd2 mb-5">{subs.map((s) => <label key={s.id} className="flex items-center gap-2.5 px-3 py-2 cursor-pointer"><Check on={!!s.done} onChange={(v) => update('tasks', t.id, { subtasks: subs.map((x) => (x.id === s.id ? { ...x, done: v } : x)) }, { silent: true })} /><span className={s.done ? 'done-t' : ''}>{s.title}</span></label>)}</div>}
        <div className="flex gap-2 flex-wrap"><button className="btn pri" onClick={() => end(true)}><Icon n="check" s={15} />Done</button><button className="btn" onClick={() => setSt(st.start ? { ...st, acc: secs, start: null } : { ...st, start: Date.now() })}><Icon n={st.start ? 'pause' : 'play'} s={14} />{st.start ? 'Pause' : 'Resume'}</button><button className="btn" onClick={() => end(false)}>Stop and log time</button><button className="btn ghost ml-auto" onClick={() => { localStorage.removeItem(key); setApp({ focus: null }); }}>Exit without logging</button></div>
      </div>
    </div>
  );
}

// ── toasts, confirm ─────────────────────────────────────────────────────────
export function Toasts() {
  const app = useApp();
  return <div className="fixed z-[70] left-1/2 -translate-x-1/2 flex flex-col gap-2 items-center no-print pointer-events-none" style={{ bottom: 'calc(84px + var(--sab))' }} aria-live="polite">{app.toasts.map((t) => <div key={t.id} className="pointer-events-auto fade-in flex items-center gap-3 pl-3.5 pr-2 h-10 rounded-[10px] text-[.95rem] font-medium" style={{ background: t.kind === 'err' ? 'var(--red)' : 'var(--act)', color: t.kind === 'err' ? '#fff' : 'var(--act-tx)', boxShadow: 'var(--shadow)', maxWidth: '92vw' }}><span className="trunc">{t.msg}</span>{t.action ? <button className="border-0 bg-transparent underline underline-offset-2 px-2 h-8 font-semibold" style={{ color: 'inherit' }} onClick={() => { t.action!.fn(); setApp({ toasts: getApp().toasts.filter((x) => x.id !== t.id) }); }}>{t.action.label}</button> : <span className="w-1.5" />}</div>)}</div>;
}
export function ConfirmHost() {
  const app = useApp(); const c = app.confirm; if (!c) return null; const close = () => setApp({ confirm: null });
  return <Modal title={c.title} onClose={close} w={420} footer={<><button className="btn" onClick={close}>Cancel</button><button className={`btn ${c.danger ? '' : 'pri'}`} style={c.danger ? { background: 'var(--red)', color: '#fff', borderColor: 'var(--red)' } : undefined} onClick={() => { close(); c.fn(); }}>{c.ok}</button></>}>{c.body && <div className="p-4 muted">{c.body}</div>}</Modal>;
}

// ── sync badge ──────────────────────────────────────────────────────────────
export function SyncBadge({ compact }: { compact?: boolean }) {
  const s = useSync(), ui = useUI();
  const map: Record<string, [string, string, string]> = { local: ['cloudOff', 'This device only', 'grey'], signedout: ['cloudOff', 'Not signed in', 'grey'], syncing: ['refresh', 'Syncing…', 'blue'], synced: ['cloud', 'Synced', 'sage'], offline: ['cloudOff', `Offline${s.pending ? ` · ${s.pending} to send` : ''}`, 'yel'], error: ['cloudOff', 'Sync problem', 'pink'], setup: ['cloudOff', 'Database setup needed', 'yel'] };
  const [ic, label, hue] = map[ui.mode === 'local' && s.status === 'signedout' ? 'local' : s.status];
  return <button className={`pill c-${hue} border-0 h-[26px] cursor-pointer`} title={s.error || (s.last ? `Last synced ${fmtTime(new Date(s.last).getHours() * 60 + new Date(s.last).getMinutes())}` : label)} onClick={() => nav('/settings?tab=account')} aria-label={`Sync status: ${label}`}><Icon n={ic} s={13} className={s.status === 'syncing' ? 'animate-spin' : ''} />{!compact && label}</button>;
}

// ── sidebar / topbar / mobile nav ───────────────────────────────────────────
export function useBadges() { useDB(); const v = todayView(); return { '/today': v.count, '/inbox': list('tasks').filter((t) => t.status === 'inbox').length, '/crm': v.followUps.length } as Record<string, number>; }
export function Sidebar() {
  const ui = useUI(), app = useApp(), badges = useBadges(), narrow = useMedia('(max-width: 1199px)'), open = ui.side && !narrow;
  const pins: [string, string, string][] = [...list('clients').filter((c) => c.pinned).map((c) => ['/clients/' + c.id, c.name, 'clients'] as [string, string, string]), ...list('projects').filter((p) => p.pinned).map((p) => ['/projects?p=' + p.id, p.title, 'projects'] as [string, string, string]), ...ui.shortcuts.map((s) => [s.path, s.label, 'pin'] as [string, string, string])];
  const Item = ({ p, l, ic }: { p: string; l: string; ic: string }) => { const on = app.path === p || app.path.startsWith(p + '/') || (p.includes('?') && location.hash === '#' + p); return (
    <a href={'#' + p} title={open ? undefined : l} aria-current={on ? 'page' : undefined} className={`flex items-center gap-2.5 rounded-[7px] font-medium no-underline ${open ? 'px-2 h-[30px]' : 'justify-center h-9 w-9 mx-auto'} ${on ? 'bg-sel text-sel-tx' : 'text-tx hover:bg-hover'}`}><Icon n={ic} s={16} className={on ? '' : 'opacity-70'} />{open && <span className="trunc flex-1">{l}</span>}{open && badges[p] > 0 && <span className="text-[.8rem] num opacity-60">{badges[p]}</span>}</a>); };
  return (
    <nav className="bg-side border-r border-bd flex flex-col h-full flex-none no-print transition-[width] duration-150" style={{ width: open ? 236 : 60 }} aria-label="Main">
      <div className={`flex items-center h-12 flex-none ${open ? 'px-3 gap-2' : 'justify-center'}`}>
        {open && <><span className="w-[22px] h-[22px] rounded-[6px] bg-act text-act-tx flex items-center justify-center text-[11px] font-bold">L</span><span className="font-semibold tracking-tight">LIFE / 2027</span></>}
        <button className={`btn ghost icon sm ${open ? 'ml-auto' : ''}`} disabled={narrow} onClick={() => setUI({ side: !open })} aria-label={open ? 'Collapse sidebar' : 'Expand sidebar'} title="Toggle sidebar  ["><Icon n="panelL" /></button>
      </div>
      <div className="scroll flex-1 px-2 pb-3">
        {pins.length > 0 && <div className="mb-1">{open && <div className="cap px-2 pt-3 pb-1">Pinned</div>}<div className="flex flex-col gap-px">{pins.map(([p, l, ic]) => <Item key={p} p={p} l={l} ic={ic} />)}</div></div>}
        {NAV.map((g) => { const closed = ui.groups[g.g]; return <div key={g.g}>
          {open ? <button className="cap px-2 pt-3.5 pb-1 w-full text-left border-0 bg-transparent flex items-center gap-1" aria-expanded={!closed} onClick={() => setUI({ groups: { ...ui.groups, [g.g]: !closed } })}>{g.g}<Icon n={closed ? 'right' : 'down'} s={11} className="opacity-50" /></button> : <div className="h-3" />}
          {(!closed || !open) && <div className="flex flex-col gap-px">{g.items.map(([p, l, ic]) => <Item key={p} p={p} l={l} ic={ic} />)}</div>}</div>; })}
      </div>
      <div className={`border-t border-bd p-2 flex items-center gap-2 ${open ? '' : 'justify-center'}`}><span className="w-7 h-7 rounded-full bg-sel text-sel-tx flex items-center justify-center font-semibold text-[.85rem] flex-none">{(settings().name || 'M')[0]}</span>{open && <div className="min-w-0 flex-1 leading-tight"><div className="font-medium trunc">{settings().name || 'Mel'}</div><div className="faint text-[.8rem] trunc">The Service Edit</div></div>}{open && <SyncBadge compact />}</div>
    </nav>
  );
}
export function Topbar() {
  const app = useApp(), ui = useUI(), mob = useMobile(), { group, label } = pageName(app.path), pinned = ui.shortcuts.some((s) => s.path === app.path);
  return (
    <header className="h-12 border-b border-bd flex items-center gap-2 px-4 flex-none no-print bg-bg" style={mob ? { paddingTop: 'var(--sat)', height: 'calc(48px + var(--sat))' } : undefined}>
      <div className="trunc"><span className="muted max-md:hidden">{group} / </span><span className="font-semibold">{label}</span></div>
      <span className="muted max-xl:hidden ml-1 whitespace-nowrap">{fmtDate(today(), 'full')}</span>
      <button className="ml-auto flex items-center gap-2 h-8 px-2.5 rounded-lg border border-bd bg-bg2 muted w-[min(340px,34vw)] max-md:w-9 max-md:px-0 max-md:justify-center" onClick={() => setApp({ palette: true })} aria-label="Search or run a command"><Icon n="search" s={15} /><span className="max-md:hidden trunc flex-1 text-left">Search or run a command</span><span className="kbd max-md:hidden">⌘K</span></button>
      <span className="max-md:hidden"><SyncBadge /></span>
      {!mob && <Menu button={<button className="btn ghost icon" aria-label="View settings"><Icon n="more" /></button>}>{(close) => <>
        <MenuItem icon={settings().theme === 'dark' ? 'sun' : 'moon'} onClick={() => { setSettings({ theme: settings().theme === 'dark' ? 'light' : 'dark' }); close(); }}>{settings().theme === 'dark' ? 'Light mode' : 'Dark mode'}</MenuItem>
        <MenuItem icon="pin" onClick={() => { setUI({ shortcuts: pinned ? ui.shortcuts.filter((s) => s.path !== app.path) : [...ui.shortcuts, { path: app.path, label }] }); close(); }}>{pinned ? 'Unpin this page' : 'Pin this page to sidebar'}</MenuItem>
        <MenuItem icon="undo" onClick={() => { const l = undo(); toast(l ? `Undone: ${l}` : 'Nothing to undo'); close(); }}>Undo last change</MenuItem>
        <MenuItem icon="focus" onClick={() => { (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen?.())?.catch?.(() => {}); close(); }}>Toggle full screen</MenuItem>
      </>}</Menu>}
      <button className="btn pri max-md:hidden" onClick={() => setApp({ capture: {} })}><Icon n="plus" s={15} />Capture<span className="kbd !bg-transparent !border-white/25 !text-current opacity-70">C</span></button>
    </header>
  );
}
export function MobileNav() {
  const app = useApp(), tabs: [string, string, string, (p: string) => boolean][] = [['/today', 'Today', 'today', (p) => p === '/today'], ['/planner', 'Planner', 'calendar', (p) => p.startsWith('/planner')], ['/business', 'Business', 'clients', (p) => /^\/(business|crm|clients|projects|finance|ai)/.test(p)], ['/fitness', 'Fitness', 'fitness', (p) => p.startsWith('/fitness')], ['/more', 'More', 'menu', (p) => /^\/(more|tasks|inbox|goals|notes|personal|reviews|settings|integrations)/.test(p)]];
  return (<>
    <button className="fixed right-4 z-40 w-[54px] h-[54px] rounded-full bg-act text-act-tx border-0 flex items-center justify-center no-print" style={{ bottom: 'calc(72px + var(--sab))', boxShadow: 'var(--shadow)' }} onClick={() => setApp({ capture: {} })} aria-label="Quick capture"><Icon n="plus" s={24} /></button>
    <nav className="flex border-t border-bd bg-bg flex-none no-print" style={{ paddingBottom: 'var(--sab)' }} aria-label="Main">{tabs.map(([p, l, ic, on]) => <a key={p} href={'#' + p} aria-current={on(app.path) ? 'page' : undefined} className={`flex-1 flex flex-col items-center justify-center gap-0.5 h-[56px] no-underline text-[.72rem] font-medium ${on(app.path) ? 'text-tx' : 'text-tx3'}`}><Icon n={ic} s={21} />{l}</a>)}</nav>
  </>);
}
export function HubPage({ kind }: { kind: 'business' | 'more' }) {
  const badges = useBadges(), groups = kind === 'business' ? NAV.filter((g) => g.g === 'The Service Edit') : NAV.filter((g) => g.g !== 'The Service Edit').map((g) => ({ ...g, items: g.items.filter(([p]) => !['/today', '/planner', '/fitness'].includes(p)) }));
  return <div className="scroll h-full px-4 pt-5 pb-8"><h1 className="mb-4">{kind === 'business' ? 'The Service Edit' : 'More'}</h1>{groups.map((g) => <div key={g.g} className="mb-5">{kind === 'more' && <div className="cap mb-1.5">{g.g}</div>}<div className="card divide-y divide-bd2">{g.items.map(([p, l, ic]) => <a key={p} href={'#' + p} className="flex items-center gap-3 px-3.5 h-[52px] no-underline text-tx"><Icon n={ic} s={19} className="opacity-70" /><span className="flex-1 font-medium">{l}</span>{badges[p] > 0 && <span className="muted num">{badges[p]}</span>}<Icon n="right" s={15} className="faint" /></a>)}</div></div>)}<div className="flex justify-center"><SyncBadge /></div></div>;
}

// ── first run ───────────────────────────────────────────────────────────────
export function Welcome() {
  const [mode, setMode] = useState<'pick' | 'signin'>('pick'), [email, setEmail] = useState(''), [pw, setPw] = useState(''), [err, setErr] = useState<string | null>(null), [busy, setBusy] = useState(false), ref = useRef<HTMLFormElement>(null);
  const local = (demo: boolean) => { if (demo) seedDemo(); else seedReference(); setUI({ mode: 'local' }); };
  return (
    <div className="h-full scroll flex items-center justify-center p-6 bg-bg2">
      <div className="w-full max-w-[460px] card p-7" style={{ boxShadow: 'var(--shadow)' }}>
        <div className="flex items-center gap-2 mb-5"><span className="w-7 h-7 rounded-lg bg-act text-act-tx flex items-center justify-center font-bold">L</span><span className="font-semibold tracking-tight text-[1.1rem]">LIFE / 2027</span></div>
        {mode === 'pick' ? <>
          <h1 className="!text-[1.6rem] mb-2">One place for the business, the training and the rest.</h1>
          <p className="muted mb-5">Everything works on this device with no account. Sign in to keep your Mac and iPhone in step and to bring in the live TSE CRM.</p>
          <div className="flex flex-col gap-2">
            {cloudConfigured && <button className="btn pri !h-10" onClick={() => setMode('signin')}><Icon n="cloud" s={16} />Sign in to sync</button>}
            <button className="btn !h-10" onClick={() => local(true)}>Look around with demonstration data</button>
            <button className="btn ghost !h-10" onClick={() => local(false)}>Start empty on this device</button>
          </div>
          <p className="faint text-[.85rem] mt-4">Demonstration data is labelled and removable in one click. You can sign in later from Settings and your device data uploads then.</p>
        </> : <form ref={ref} onSubmit={async (e) => { e.preventDefault(); setBusy(true); setErr(null); const m = await signIn(email, pw); setBusy(false); if (m) setErr(m); else { seedReference(); setUI({ mode: 'cloud' }); } }}>
          <h1 className="!text-[1.6rem] mb-2">Sign in</h1><p className="muted mb-4">Use the same email and password as the TSE CRM. That account already owns your pipeline.</p>
          <label className="lbl">Email</label><input className="inp mb-3 mt-1" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} />
          <label className="lbl">Password</label><input className="inp mt-1" type="password" autoComplete="current-password" required value={pw} onChange={(e) => setPw(e.target.value)} />
          {err && <div className="text-red mt-2 text-[.95rem]" role="alert">{err}</div>}
          <div className="flex gap-2 mt-5"><button type="button" className="btn" onClick={() => setMode('pick')}>Back</button><button className="btn pri flex-1" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button></div>
        </form>}
      </div>
    </div>
  );
}
export { signOut };
