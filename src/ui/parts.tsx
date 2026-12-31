import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { SCHEMA, fieldsOf, titleOf, HUES, type Coll, type Field, type Rec } from '../lib/schema';
import { get, list, openRec, removeWithConfirm, settings, update, useDB, getApp, toast } from '../lib/store';
import { RECUR_OPTS, addDays, dow, fmtDate, fmtDur, fmtTime, getTz, nowMin, parseTime, today, fmtTime24 } from '../lib/dates';
import { descendants, pillFor, setDeliverableDone, setTaskDone, setWorkoutDone, type Item } from '../lib/logic';
import { syncState } from '../lib/sync';
import { Check, DurInput, Icon, Pill, useDraft, useTick } from './kit';

// ── schema-driven record form (autosaves) ───────────────────────────────────
function optsFor(f: Field, rec: Rec): [string, string][] {
  if (f.optsFrom === 'categories') return settings().categories.map((c) => [c.id, c.label]);
  if (f.optsFrom === 'goalCats') return settings().goalCats.map((c) => [c, c[0].toUpperCase() + c.slice(1)]);
  if (f.optsFrom === 'stages') { const live = syncState().crmStages?.[rec.pipeline || 'email']; const s = live || settings().stages; return (s.includes(rec.stage) || !rec.stage ? s : [rec.stage, ...s]).map((x) => [x, x]); }
  return (f.opts || []).map((o) => (typeof o === 'string' ? [o, o[0].toUpperCase() + o.slice(1)] : [o[0], o[1]]));
}
function visible(c: Coll, f: Field, r: Rec): boolean {
  if (f.hide) return false;
  if (c === 'deliverables') { const t = r.type || ''; if (f.group === 'Email campaign' || f.group === 'Results') return t.startsWith('email'); if (f.group === 'Social') return ['social post', 'story', 'reel'].includes(t); if (f.group === 'Website') return t === 'web page'; }
  if (c === 'goals') { const q = r.kind === 'qualitative'; if (['measure', 'metric', 'unit', 'startValue', 'targetValue'].includes(f.k)) return !q; if (f.k === 'currentValue') return !q && (!r.measure || r.measure === 'manual'); if (f.k === 'health') return q; }
  if (c === 'events' && r.allDay && ['start', 'duration', 'tz'].includes(f.k)) return false;
  if (c === 'events' && !r.allDay && f.k === 'endDate') return false;
  if (c === 'tasks' && f.k === 'waitingOn') return r.status === 'waiting';
  if (c === 'invoices' && f.k === 'paidOn') return r.status === 'paid';
  if (c === 'workouts' && ['distanceKm'].includes(f.k)) return !['strength', 'mobility', 'rest'].includes(r.type);
  return true;
}
const Text = ({ value, onCommit, long, type = 'text', ph, big }: { value: any; onCommit: (v: string) => void; long?: boolean; type?: string; ph?: string; big?: boolean }) => {
  const d = useDraft(value ?? '', onCommit), ta = useRef<HTMLTextAreaElement>(null);
  useEffect(() => { if (ta.current) { ta.current.style.height = 'auto'; ta.current.style.height = Math.min(420, ta.current.scrollHeight + 2) + 'px'; } }, [d.value]);
  if (long) return <textarea ref={ta} className="inp" rows={2} value={d.value} placeholder={ph} onChange={(e) => d.onChange(e.target.value)} onBlur={d.flush} />;
  return <input className={big ? 'inp bare text-[1.25rem] font-semibold tracking-tight !h-10' : 'inp'} type={type} inputMode={type === 'number' ? 'decimal' : undefined} step="any" value={d.value} placeholder={ph} onChange={(e) => d.onChange(e.target.value)} onBlur={d.flush} onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} />;
};
function Tags({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  const [t, setT] = useState(''); const add = () => { const x = t.trim().replace(/,$/, ''); if (x && !value.includes(x)) onChange([...value, x]); setT(''); };
  return <div className="flex flex-wrap gap-1 items-center">{value.map((x) => <span key={x} className="pill">{x}<button className="border-0 bg-transparent p-0 opacity-60 hover:opacity-100" aria-label={`Remove ${x}`} onClick={() => onChange(value.filter((y) => y !== x))}>×</button></span>)}<input className="inp bare !w-28 !h-7" placeholder="Add…" value={t} onChange={(e) => setT(e.target.value)} onBlur={add} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ',') { e.preventDefault(); add(); } }} /></div>;
}
function Checklist({ value, onChange }: { value: { id: string; title: string; done?: boolean }[]; onChange: (v: any[]) => void }) {
  const [t, setT] = useState(''); const add = () => { if (t.trim()) { onChange([...value, { id: Math.random().toString(36).slice(2, 8), title: t.trim(), done: false }]); setT(''); } };
  return <div className="flex flex-col gap-1">{value.map((s) => <div key={s.id} className="flex items-center gap-2 group"><Check on={!!s.done} onChange={(v) => onChange(value.map((x) => (x.id === s.id ? { ...x, done: v } : x)))} /><span className={`flex-1 ${s.done ? 'done-t' : ''}`}>{s.title}</span><button className="btn ghost icon sm opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label="Remove" onClick={() => onChange(value.filter((x) => x.id !== s.id))}><Icon n="x" s={13} /></button></div>)}
    <input className="inp bare !h-8" placeholder="Add an item and press Enter" value={t} onChange={(e) => setT(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} onBlur={add} /></div>;
}
function Links({ value, onChange }: { value: { label: string; url: string }[]; onChange: (v: any[]) => void }) {
  const [u, setU] = useState(''); const add = () => { const x = u.trim(); if (!x) return; const url = /^https?:\/\//i.test(x) ? x : 'https://' + x; let label = url; try { label = new URL(url).hostname.replace(/^www\./, ''); } catch { /* keep */ } onChange([...value, { label, url }]); setU(''); };
  return <div className="flex flex-col gap-1">{value.map((l, i) => <div key={i} className="flex items-center gap-2 group"><Icon n="link" s={14} className="text-tx2" /><a className="trunc flex-1 underline decoration-bd underline-offset-2" href={/^https:\/\//i.test(l.url) || /^http:\/\//i.test(l.url) ? l.url : undefined} target="_blank" rel="noreferrer noopener">{l.label}</a><button className="btn ghost icon sm opacity-0 group-hover:opacity-100 focus:opacity-100" aria-label="Remove link" onClick={() => onChange(value.filter((_, j) => j !== i))}><Icon n="x" s={13} /></button></div>)}
    <input className="inp bare !h-8" placeholder="Paste a link (Drive, Dropbox, Canva, GitHub…)" value={u} onChange={(e) => setU(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') add(); }} onBlur={add} /></div>;
}
export function FieldInput({ c, f, rec, set }: { c: Coll; f: Field; rec: Rec; set: (v: any) => void }) {
  const v = rec[f.k];
  switch (f.t) {
    case 'long': return <Text long value={v} onCommit={set} ph={f.ph} />;
    case 'url': return <div className="flex gap-1"><Text value={v} onCommit={(x) => set(x && !/^https?:\/\//i.test(x) ? 'https://' + x : x)} ph="https://" />{v && /^https?:\/\//i.test(v) && <a className="btn icon" href={v} target="_blank" rel="noreferrer noopener" aria-label="Open link"><Icon n="ext" s={14} /></a>}</div>;
    case 'email': return <div className="flex gap-1"><Text value={v} onCommit={set} type="email" />{v && <a className="btn icon" href={`mailto:${v}`} aria-label="Email"><Icon n="mail" s={14} /></a>}</div>;
    case 'int': case 'num': case 'pct': return <Text value={v} type="number" onCommit={(x) => set(x === '' ? null : +x)} />;
    case 'money': return <div className="relative"><span className="absolute left-2.5 top-1/2 -translate-y-1/2 muted">$</span><Text value={v} type="number" onCommit={(x) => set(x === '' ? null : +x)} /><style>{`.relative > input[type=number]{padding-left:20px}`}</style></div>;
    case 'dur': return <DurInput value={v} onChange={set} />;
    case 'time': return <input className="inp" type="time" value={v == null ? '' : fmtTime24(v)} onChange={(e) => set(parseTime(e.target.value))} />;
    case 'date': return <div className="flex gap-1"><input className="inp" type="date" value={v || ''} onChange={(e) => set(e.target.value || null)} />{v && <button className="btn ghost icon" aria-label="Clear date" onClick={() => set(null)}><Icon n="x" s={13} /></button>}</div>;
    case 'bool': return <label className="inline-flex items-center gap-2 h-8 cursor-pointer"><Check on={!!v} onChange={set} label={f.label} /><span className="muted">{v ? 'Yes' : 'No'}</span></label>;
    case 'select': return <select className="inp" value={v ?? ''} onChange={(e) => set(e.target.value || null)}>{!f.req && !optsFor(f, rec).some((o) => o[0] === '') && <option value="">—</option>}{optsFor(f, rec).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
    case 'ref': {
      let opts = list(f.ref!); if (f.ref === 'goals' && c === 'goals') { const bad = new Set(descendants(rec.id)); opts = opts.filter((g) => !bad.has(g.id)); }
      if (f.ref === 'projects' && rec.clientId) opts = opts.filter((p) => !p.clientId || p.clientId === rec.clientId);
      return <select className="inp" value={v ?? ''} onChange={(e) => set(e.target.value || null)}><option value="">—</option>{[...opts].sort((a, b) => titleOf(f.ref!, a).localeCompare(titleOf(f.ref!, b))).map((o) => <option key={o.id} value={o.id}>{titleOf(f.ref!, o)}</option>)}</select>;
    }
    case 'refs': { const ids: string[] = v || []; const opts = list(f.ref!).filter((o) => o.id !== rec.id && !ids.includes(o.id) && o.status !== 'done');
      return <div className="flex flex-col gap-1">{ids.map((id) => <span key={id} className="pill self-start max-w-full"><span className="trunc">{titleOf(f.ref!, get(f.ref!, id)) || 'Deleted'}</span><button className="border-0 bg-transparent p-0" aria-label="Remove" onClick={() => set(ids.filter((x) => x !== id))}>×</button></span>)}<select className="inp" value="" onChange={(e) => e.target.value && set([...ids, e.target.value])}><option value="">Add…</option>{opts.slice(0, 200).map((o) => <option key={o.id} value={o.id}>{titleOf(f.ref!, o)}</option>)}</select></div>; }
    case 'tags': return <Tags value={v || []} onChange={set} />;
    case 'recur': return <select className="inp" value={v?.freq || ''} onChange={(e) => set(e.target.value ? { freq: e.target.value } : null)}>{RECUR_OPTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
    case 'links': return <Links value={v || []} onChange={set} />;
    case 'checklist': return <Checklist value={v || []} onChange={set} />;
    default: return <Text value={v} onCommit={set} ph={f.ph} />;
  }
}
export function RecordForm({ c, id, skip = [], header }: { c: Coll; id: string; skip?: string[]; header?: ReactNode }) {
  useDB(); const rec = get(c, id); const [openG, setOpenG] = useState<Record<string, boolean>>({});
  if (!rec) return <div className="p-6 muted">This record no longer exists.</div>;
  const set = (k: string) => (v: any) => update(c, id, { [k]: v });
  const fields = fieldsOf(c).filter((f) => visible(c, f, rec) && !skip.includes(f.k)), tk = SCHEMA[c].title, groups: { name: string; fields: Field[] }[] = [];
  let cur = '';
  for (const f of fields) { if (f.k === tk) continue; if (f.group) cur = f.group; if (!groups.length || groups[groups.length - 1].name !== cur) groups.push({ name: cur, fields: [] }); groups[groups.length - 1].fields.push(f); }
  const wide = (f: Field) => ['long', 'checklist', 'links', 'refs'].includes(f.t);
  const filled = (f: Field) => { const v = rec[f.k]; return v != null && v !== '' && !(Array.isArray(v) && !v.length); };
  return (
    <div className="px-4 pb-8 pt-3">
      {fieldsOf(c).some((f) => f.k === tk) && <div className="title-wrap"><FieldInput c={c} f={{ ...fieldsOf(c).find((f) => f.k === tk)!, t: 'text', ph: SCHEMA[c].label + ' name' }} rec={rec} set={set(tk)} key={tk + id} /></div>}
      <style>{`.title-wrap input{font-size:1.25rem;font-weight:600;letter-spacing:-.015em;height:40px;border-color:transparent;padding-left:6px;margin-left:-6px}.title-wrap input:hover{background:var(--hover)}`}</style>
      {header}
      {groups.map((g) => { const collapsed = g.name && !(openG[g.name] ?? (g.fields.some(filled) || ['tasks', 'goals', 'events', 'invoices', 'projects'].includes(c))); return (
        <div key={g.name} className="mt-3">
          {g.name && <button className="cap flex items-center gap-1 border-0 bg-transparent p-0 mb-1.5 w-full text-left" aria-expanded={!collapsed} onClick={() => setOpenG({ ...openG, [g.name]: !!collapsed })}><Icon n={collapsed ? 'right' : 'down'} s={12} />{g.name}</button>}
          {!collapsed && <div className="grid gap-x-3 gap-y-1.5" style={{ gridTemplateColumns: 'minmax(96px, 34%) 1fr' }}>{g.fields.map((f) => wide(f)
            ? <div key={f.k} className="col-span-2 mt-1"><div className="lbl mb-1">{f.label}</div><FieldInput c={c} f={f} rec={rec} set={set(f.k)} key={f.k + id} /></div>
            : [<label key={f.k + 'l'} className="lbl flex items-center min-h-8 trunc" title={f.label}>{f.label}</label>, <div key={f.k}><FieldInput c={c} f={f} rec={rec} set={set(f.k)} key={f.k + id} /></div>])}</div>}
        </div>); })}
      <div className="mt-6 flex items-center gap-2 text-[.82rem] faint"><span>Created {fmtDate(rec.createdAt.slice(0, 10), 'med')}</span>{rec.demo && <span className="pill c-yel">Demo data</span>}<button className="btn ghost sm danger ml-auto" onClick={() => removeWithConfirm(c, id)}><Icon n="trash" s={14} />Delete</button></div>
    </div>
  );
}
export const hueOpts = HUES;

// ── task row (shared by Today, Tasks, Clients, Goals) ───────────────────────
export const dragData = (e: React.DragEvent, c: Coll, id: string, dur?: number) => { e.dataTransfer.setData('application/x-life', JSON.stringify({ c, id, dur })); e.dataTransfer.setData('text/plain', id); e.dataTransfer.effectAllowed = 'move'; };
export const readDrag = (e: React.DragEvent): { c: Coll; id: string; dur?: number } | null => { try { return JSON.parse(e.dataTransfer.getData('application/x-life')); } catch { return null; } };
export function TaskRow({ t, showDate = true, star, sel, onSel, flat = true }: { t: Rec; showDate?: boolean; star?: boolean; sel?: boolean; onSel?: (v: boolean) => void; flat?: boolean }) {
  const d = today(), done = t.status === 'done', pill = pillFor('tasks', t), late = !done && ((t.due && t.due < d) || (t.date && t.date < d)), active = getApp().sel?.id === t.id;
  const subs = t.subtasks || [], blocked = !done && (t.dependsOn || []).some((id: string) => { const b = get('tasks', id); return b && b.status !== 'done'; });
  return (
    <div draggable onDragStart={(e) => dragData(e, 'tasks', t.id, t.duration)} onClick={() => openRec('tasks', t.id)} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === 'Enter') openRec('tasks', t.id); if (e.key === ' ') { e.preventDefault(); setTaskDone(t.id, !done); } }}
      className={`flex items-center gap-2.5 px-2 min-h-[38px] cursor-pointer row-h ${flat ? 'border-b border-bd2' : 'card mb-1.5'} ${active ? 'bg-sel/60' : ''}`}>
      {onSel && <input type="checkbox" aria-label="Select" checked={!!sel} onClick={(e) => e.stopPropagation()} onChange={(e) => onSel(e.target.checked)} />}
      <Check on={done} onChange={(v) => setTaskDone(t.id, v)} />
      <span className={`trunc flex-1 font-medium ${done ? 'done-t' : ''}`}>{t.title || <span className="faint">Untitled</span>}</span>
      {t.demo && <span className="demo-dot" title="Demo data" />}
      {blocked && <span title="Blocked by another task" className="text-amber"><Icon n="lock" s={13} /></span>}
      {t.recur?.freq && <span title="Repeats" className="faint"><Icon n="repeat" s={13} /></span>}
      {subs.length > 0 && <span className="faint text-[.82rem] num">{subs.filter((s: any) => s.done).length}/{subs.length}</span>}
      {t.status === 'waiting' && t.waitingOn && <span className="muted text-[.85rem] trunc max-w-[28%]">{t.waitingOn}</span>}
      {pill && <Pill hue={pill.hue}>{pill.label.length > 16 ? pill.label.slice(0, 15) + '…' : pill.label}</Pill>}
      {showDate && (t.due || t.date) && <span className={`text-[.85rem] num whitespace-nowrap ${late ? 'text-red font-medium' : 'muted'}`}>{t.due ? 'Due ' : ''}{fmtDate(t.due || t.date, 'rel')}</span>}
      {t.start != null && <span className="muted text-[.85rem] num whitespace-nowrap max-xl:hidden">{fmtTime(t.start)}</span>}
      {t.duration ? <span className="faint text-[.85rem] num min-w-[3.4em] text-right whitespace-nowrap max-lg:hidden">{fmtDur(t.duration)}</span> : null}
      {star && !done && <button className={`btn ghost icon sm ${t.focusDate === d ? 'text-amber' : 'faint'}`} title={t.focusDate === d ? 'Remove from top three' : 'Make this one of today\'s top three'} aria-label="Toggle top three" onClick={(e) => { e.stopPropagation(); update('tasks', t.id, { focusDate: t.focusDate === d ? null : d, date: t.date && t.date <= d ? t.date : d }, { silent: true }); }}><Icon n="star" s={14} fill={t.focusDate === d} /></button>}
    </div>
  );
}

// ── day timeline (used by Today and Planner) ────────────────────────────────
function layout(items: Item[]) {
  const sorted = [...items].sort((a, b) => a.start! - b.start! || (b.duration || 0) - (a.duration || 0)), out: { it: Item; col: number; cols: number }[] = [];
  let cluster: typeof out = [], end = -1, colsEnd: number[] = [];
  const flush = () => { for (const x of cluster) x.cols = colsEnd.length; out.push(...cluster); cluster = []; colsEnd = []; };
  for (const it of sorted) { const s = it.start!, e = s + Math.max(20, it.duration || 30); if (s >= end) flush(); let c = colsEnd.findIndex((x) => x <= s); if (c < 0) { c = colsEnd.length; colsEnd.push(e); } else colsEnd[c] = e; cluster.push({ it, col: c, cols: 1 }); end = Math.max(end, e); }
  flush(); return out;
}
export const toggleItem = (it: Item) => { if (it.c === 'tasks') setTaskDone(it.id, !it.done); else if (it.c === 'workouts') setWorkoutDone(it.id, !it.done); else if (it.c === 'deliverables') setDeliverableDone(it.id, !it.done); };
export function DayColumn({ date, items, from = 6, to = 21, minHour = 44, labels = true, onCreate, fill = true, hourH }: { date: string; items: Item[]; from?: number; to?: number; minHour?: number; labels?: boolean; onCreate?: (date: string, min: number) => void; fill?: boolean; hourH?: number }) {
  useTick(60000);
  const ref = useRef<HTMLDivElement>(null), [h0, setH] = useState(minHour), h = hourH || h0, [over, setOver] = useState<number | null>(null), [resizing, setResizing] = useState<{ id: string; dur: number } | null>(null);
  const hours = to - from, isToday = date === today(), wh = settings().workHours[dow(date)];
  useEffect(() => { if (!fill || hourH || !ref.current?.parentElement) return; const el = ref.current.parentElement, ro = new ResizeObserver(() => setH(Math.max(minHour, Math.floor((el.clientHeight - 2) / hours)))); ro.observe(el); return () => ro.disconnect(); }, [fill, hours, minHour, hourH]);
  const timed = useMemo(() => layout(items.filter((i) => i.start != null && !i.allDay)), [items]);
  const y = (m: number) => ((m - from * 60) / 60) * h, pad = labels ? 52 : 4;
  const minAt = (clientY: number) => { const r = ref.current!.getBoundingClientRect(); return Math.max(from * 60, Math.min(to * 60 - 15, Math.round(((clientY - r.top) / h * 60 + from * 60) / 15) * 15)); };
  const drop = (e: React.DragEvent) => { e.preventDefault(); setOver(null); const d = readDrag(e); if (!d) return; const m = minAt(e.clientY - (Number(e.dataTransfer.getData('text/x-offset')) || 0)); const r = get(d.c, d.id); if (!r) return;
    if (d.c === 'tasks') update('tasks', d.id, { date, start: m, status: r.status === 'inbox' || r.status === 'someday' ? 'todo' : r.status, duration: r.duration || 30 }, { label: 'Scheduled' });
    else if (d.c === 'workouts') update('workouts', d.id, { date, start: m });
    else if (d.c === 'events') { if (r.recur?.freq) return toast('Repeating events are moved from their detail panel.'); update('events', d.id, { date, start: m, tz: getTz(), allDay: false }); } };
  const startResize = (e: React.PointerEvent, it: Item) => { e.stopPropagation(); e.preventDefault(); const y0 = e.clientY, d0 = it.duration || 30; let dur = d0;
    const mv = (ev: PointerEvent) => { dur = Math.max(15, Math.round((d0 + ((ev.clientY - y0) / h) * 60) / 15) * 15); setResizing({ id: it.key, dur }); };
    const up = () => { window.removeEventListener('pointermove', mv); window.removeEventListener('pointerup', up); setResizing(null); if (dur !== d0) update(it.c, it.id, { duration: dur }); };
    window.addEventListener('pointermove', mv); window.addEventListener('pointerup', up); };
  return (
    <div ref={ref} className="relative select-none" style={{ height: hours * h }} onDragOver={(e) => { e.preventDefault(); setOver(minAt(e.clientY)); }} onDragLeave={() => setOver(null)} onDrop={drop}
      onDoubleClick={(e) => { if (e.target === e.currentTarget || (e.target as HTMLElement).dataset.slot) onCreate?.(date, minAt(e.clientY)); }}>
      {wh && <><div className="absolute inset-x-0 top-0 bg-bg2/70" style={{ height: Math.max(0, y(wh.start)) }} /><div className="absolute inset-x-0 bottom-0 bg-bg2/70" style={{ top: Math.min(hours * h, y(wh.end)) }} /></>}
      {!wh && <div className="absolute inset-0 bg-bg2/70" />}
      {Array.from({ length: hours }, (_, i) => <div key={i} data-slot="1" className="absolute inset-x-0 border-t border-bd2" style={{ top: i * h, height: h }}>{labels && <span className="absolute left-2 -top-[.62em] text-[.76rem] faint bg-bg px-1 num pointer-events-none" style={{ display: i ? undefined : 'none' }}>{fmtTime((from + i) * 60).replace(':00', '')}</span>}</div>)}
      {over != null && <div className="absolute rounded-md drop-on pointer-events-none" style={{ left: pad, right: 4, top: y(over), height: h / 2 }}><span className="text-[.78rem] px-1.5 font-medium">{fmtTime(over)}</span></div>}
      {timed.map(({ it, col, cols }) => { const dur = resizing?.id === it.key ? resizing.dur : it.duration || 30, top = y(it.start!), height = Math.max(20, (dur / 60) * h - 2), small = height < 34, can = it.c === 'tasks' || it.c === 'workouts' || it.c === 'events';
        if (it.start! + dur <= from * 60 || it.start! >= to * 60) return null;
        return (
          <div key={it.key} draggable={can} onDragStart={(e) => { dragData(e, it.c, it.id, dur); e.dataTransfer.setData('text/x-offset', String(e.clientY - e.currentTarget.getBoundingClientRect().top)); }} onClick={(e) => { e.stopPropagation(); openRec(it.c, it.id); }}
            className={`absolute rounded-[7px] c-${it.hue} overflow-hidden cursor-pointer transition-shadow hover:shadow-md ${it.done ? 'opacity-55' : ''}`} style={{ top: top + 1, height, left: `calc(${pad}px + ${(col / cols) * 100}% - ${(col / cols) * (pad + 4)}px)`, width: `calc(${100 / cols}% - ${(pad + 4) / cols}px - 2px)`, borderLeft: `3px solid var(--${it.hue}-s)` }} title={`${it.title} · ${fmtTime(it.start)} to ${fmtTime(it.start! + dur)}`}>
            <div className={`flex gap-1.5 px-2 ${small ? 'items-center h-full' : 'pt-1.5'}`}>
              {(it.c === 'tasks' || it.c === 'workouts') && <Check on={!!it.done} onChange={() => toggleItem(it)} round={it.c === 'workouts'} />}
              <div className="min-w-0 flex-1 leading-tight"><div className={`font-medium trunc ${it.done ? 'line-through' : ''}`}>{it.title}</div>{!small && <div className="text-[.82rem] opacity-80 trunc num">{fmtTime(it.start)} to {fmtTime(it.start! + dur)}{it.tzNote ? ` · ${it.tzNote}` : ''}</div>}</div>
              {it.rec.recur?.freq && !small && <Icon n="repeat" s={12} className="opacity-60 mt-0.5" />}
            </div>
            {can && !it.rec.recur?.freq && <div className="absolute inset-x-0 bottom-0 h-2 cursor-ns-resize" onPointerDown={(e) => startResize(e, it)} />}
          </div>); })}
      {isToday && nowMin() >= from * 60 && nowMin() <= to * 60 && <div className="absolute inset-x-0 z-10 pointer-events-none" style={{ top: y(nowMin()) }}><div className="border-t-[1.5px] border-tx" style={{ marginLeft: labels ? 44 : 0 }} />{labels && <span className="absolute left-0 -top-[.72em] bg-tx text-bg text-[.72rem] font-semibold px-1.5 rounded-full num">{fmtTime(nowMin()).replace(/ [ap]m/, '')}</span>}</div>}
    </div>
  );
}
export const HourGutter = ({ from, to, h }: { from: number; to: number; h: number }) => <div className="relative flex-none w-12" style={{ height: (to - from) * h }}>{Array.from({ length: to - from }, (_, i) => i ? <span key={i} className="absolute right-1.5 text-[.76rem] faint num" style={{ top: i * h - 8 }}>{fmtTime((from + i) * 60).replace(':00', '')}</span> : null)}</div>;
/** Hour height that makes a timeline fill its scroll container. */
export function useFillHour(hours: number, min: number): [number, React.RefObject<HTMLDivElement>] {
  const ref = useRef<HTMLDivElement>(null) as React.RefObject<HTMLDivElement>, [h, setH] = useState(min);
  useEffect(() => { const el = ref.current; if (!el) return; const ro = new ResizeObserver(() => setH(Math.max(min, Math.floor((el.clientHeight - 1) / hours)))); ro.observe(el); return () => ro.disconnect(); }, [hours, min]);
  return [h, ref];
}
export const AllDayChips = ({ items, max = 4 }: { items: Item[]; max?: number }) => { const ad = items.filter((i) => i.allDay || i.start == null); return <>{ad.slice(0, max).map((it) => <ItemChip key={it.key} it={it} />)}{ad.length > max && <span className="text-[.8rem] muted px-1">+{ad.length - max} more</span>}</>; };
export function ItemChip({ it, time }: { it: Item; time?: boolean }) {
  return <div draggable={it.c === 'tasks' || it.c === 'workouts'} onDragStart={(e) => dragData(e, it.c, it.id, it.duration)} onClick={(e) => { e.stopPropagation(); openRec(it.c, it.id); }} title={it.title} className={`flex items-center gap-1 px-1.5 h-[22px] rounded-[5px] text-[.84rem] cursor-pointer c-${it.hue} ${it.done ? 'opacity-50 line-through' : ''} min-w-0`}>
    {time && it.start != null && <span className="num opacity-75 flex-none">{fmtTime(it.start).replace(':00', '').replace(' ', '')}</span>}<span className="trunc font-medium">{it.title}</span></div>;
}
/** Explicit, never automatic: move a task to another day. */
export const moveTask = (id: string, date: string) => { update('tasks', id, { date, start: null, focusDate: null }, { label: 'Rescheduled' }); toast(`Moved to ${fmtDate(date, 'short')}`, { action: { label: 'Open', fn: () => openRec('tasks', id) } }); };
export const tomorrow = () => addDays(today(), 1);

// ── page chrome ─────────────────────────────────────────────────────────────
export function Page({ title, sub, actions, toolbar, children, pad = true, scroll = true }: { title: ReactNode; sub?: ReactNode; actions?: ReactNode; toolbar?: ReactNode; children: ReactNode; pad?: boolean; scroll?: boolean }) {
  return (
    <div className="flex flex-col h-full min-h-0 min-w-0">
      <div className={`flex items-end gap-3 flex-wrap ${pad ? 'px-6 max-md:px-4' : 'px-6 max-md:px-4'} pt-5 pb-3 flex-none`}>
        <div className="min-w-0 mr-auto"><h1 className="trunc max-md:text-[1.5rem]">{title}</h1>{sub && <div className="muted mt-1">{sub}</div>}</div>
        {actions && <div className="flex items-center gap-2 flex-wrap">{actions}</div>}
      </div>
      {toolbar && <div className="flex items-center gap-2 px-6 max-md:px-4 pb-3 flex-none flex-wrap">{toolbar}</div>}
      <div className={`flex-1 min-h-0 ${scroll ? 'scroll' : 'overflow-hidden'} ${pad ? 'px-6 max-md:px-4 pb-8' : ''}`}>{children}</div>
    </div>
  );
}
