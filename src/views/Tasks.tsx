import { useMemo, useState } from 'react';
import { action, create, get, list, nav, remove, setApp, setUI, toastUndo, update, useApp, useDB, useUI, confirmDo } from '../lib/store';
import { addDays, fmtDate, fmtDur, isoDay, today, weekStart } from '../lib/dates';
import { PRIORITIES, TASK_STATUS, type Rec } from '../lib/schema';
import { isRelevant, logTime, setTaskDone, sum } from '../lib/logic';
import { DurInput, Empty, Icon, Pill, Seg, useMobile } from '../ui/kit';
import { Page, TaskRow, dragData, readDrag, moveTask, tomorrow } from '../ui/parts';
import { extras } from '../ui/shell';

const VIEWS: [string, string, string, (t: Rec, d: string) => boolean][] = [
  ['inbox', 'Inbox', 'inbox', (t) => t.status === 'inbox'], ['today', 'Today', 'today', (t, d) => isRelevant(t, d) && t.status !== 'waiting'], ['upcoming', 'Upcoming', 'calendar', (t, d) => t.status !== 'done' && !!t.date && t.date > d],
  ['overdue', 'Overdue', 'flag', (t, d) => t.status !== 'done' && t.status !== 'someday' && ((!!t.due && t.due < d) || (!!t.date && t.date < d))], ['week', 'This week', 'calendar', (t, d) => t.status !== 'done' && !!t.date && t.date >= weekStart(d) && t.date <= addDays(weekStart(d), 6)],
  ['all', 'All tasks', 'list', (t) => t.status !== 'done' && t.status !== 'someday'], ['waiting', 'Waiting on', 'clock', (t) => t.status === 'waiting'], ['someday', 'Someday', 'moon', (t) => t.status === 'someday'], ['completed', 'Completed', 'check', (t) => t.status === 'done'],
];
const GROUPS: [string, string][] = [['none', 'No grouping'], ['date', 'By date'], ['client', 'By client'], ['project', 'By project'], ['goal', 'By goal'], ['priority', 'By priority']];
const STATUS_HUE: Record<string, string> = { inbox: 'grey', todo: 'blue', doing: 'lav', waiting: 'yel', someday: 'grey', done: 'sage' };

extras.tasks = ({ rec }) => { const [m, setM] = useState<number | null>(null); return (
  <div className="flex flex-wrap gap-1.5 mb-1">
    {rec.status !== 'done' ? <button className="btn sm pri" onClick={() => setTaskDone(rec.id, true)}><Icon n="check" s={13} />Complete</button> : <button className="btn sm" onClick={() => setTaskDone(rec.id, false)}>Reopen</button>}
    {rec.status !== 'done' && <button className="btn sm" onClick={() => setApp({ focus: rec.id, sel: null })}><Icon n="focus" s={13} />Focus</button>}
    {rec.status !== 'done' && <button className="btn sm" onClick={() => moveTask(rec.id, rec.date === today() ? tomorrow() : today())}>{rec.date === today() ? 'Tomorrow' : 'Do today'}</button>}
    <span className="inline-flex gap-1 items-center"><span className="w-24"><DurInput value={m} onChange={setM} className="inp !h-[26px] !text-[.9rem]" placeholder="Log 30m" /></span><button className="btn sm" disabled={!m} onClick={() => { logTime({ minutes: m!, taskId: rec.id }); setM(null); toastUndo('Time logged'); }}>Log</button></span>
    <button className="btn sm ghost" onClick={() => { const { id, createdAt, updatedAt, completedAt, ...rest } = rec; create('tasks', { ...rest, title: rec.title + ' (copy)', status: rec.status === 'done' ? 'todo' : rec.status }); }}><Icon n="copy" s={13} />Duplicate</button>
  </div>); };

export default function Tasks({ inbox }: { inbox?: boolean }) {
  useDB(); const ui = useUI(), app = useApp(), mob = useMobile(), d = today();
  const view = inbox ? 'inbox' : app.path.split('/')[2] || ui.taskView || 'today', V = VIEWS.find((v) => v[0] === view) || VIEWS[1];
  const [q, setQ] = useState(''), [group, setGroup] = useState('none'), [mode, setMode] = useState<'list' | 'board'>('list'), [sel, setSel] = useState<Set<string> | null>(null), [quick, setQuick] = useState('');
  const all = list('tasks'), counts = useMemo(() => Object.fromEntries(VIEWS.map((v) => [v[0], v[0] === 'completed' ? 0 : all.filter((t) => v[3](t, d)).length])), [all, d]);
  let tasks = all.filter((t) => V[3](t, d) && (!q || (t.title + ' ' + (t.notes || '') + ' ' + (t.tags || []).join(' ')).toLowerCase().includes(q.toLowerCase())));
  tasks = view === 'completed' ? tasks.sort((a, b) => (b.completedAt || '').localeCompare(a.completedAt || '')).slice(0, 300) : tasks.sort((a, b) => (a.date || a.due || '9999').localeCompare(b.date || b.due || '9999') || (a.start ?? 9999) - (b.start ?? 9999) || ['must', 'should', 'could', ''].indexOf(a.priority || '') - ['must', 'should', 'could', ''].indexOf(b.priority || ''));
  const go = (v: string) => { setUI({ taskView: v }); setSel(null); nav(v === 'inbox' ? '/inbox' : '/tasks/' + v); };
  const add = () => { if (!quick.trim()) return; create('tasks', { title: quick.trim(), status: view === 'inbox' ? 'inbox' : view === 'waiting' ? 'waiting' : view === 'someday' ? 'someday' : 'todo', date: view === 'today' ? d : view === 'week' ? d : view === 'upcoming' ? tomorrow() : null }); setQuick(''); };
  const key = (t: Rec) => group === 'client' ? get('clients', t.clientId)?.name || 'No client' : group === 'project' ? get('projects', t.projectId)?.title || 'No project' : group === 'goal' ? get('goals', t.goalId)?.title || 'No goal' : group === 'priority' ? PRIORITIES.find((p) => p[0] === t.priority)?.[1] || 'No priority' : group === 'date' ? (view === 'completed' ? fmtDate(isoDay(t.completedAt), 'short') : t.date ? (t.date < d ? 'Earlier' : fmtDate(t.date, 'rel') === 'Today' ? 'Today' : fmtDate(t.date, 'short')) : 'No date') : '';
  const groups = useMemo(() => { const m = new Map<string, Rec[]>(); for (const t of tasks) { const k = key(t); if (!m.has(k)) m.set(k, []); m.get(k)!.push(t); } return [...m.entries()]; }, [tasks, group]);
  const bulk = (label: string, fn: (id: string) => void) => { action(label, () => sel!.forEach(fn)); toastUndo(`${label}: ${sel!.size} task${sel!.size === 1 ? '' : 's'}`); setSel(null); };
  const side = !mob && !inbox && <div className="w-[200px] flex-none border-r border-bd py-4 px-2 scroll">{VIEWS.map(([k, l, ic]) => <button key={k} onClick={() => go(k)} className={`w-full flex items-center gap-2.5 px-2 h-[30px] rounded-[7px] border-0 text-left font-medium ${k === view ? 'bg-sel text-sel-tx' : 'bg-transparent hover:bg-hover'}`}><Icon n={ic} s={15} className="opacity-70" /><span className="flex-1">{l}</span>{counts[k] > 0 && <span className={`text-[.8rem] num ${k === 'overdue' ? 'text-red' : 'opacity-60'}`}>{counts[k]}</span>}</button>)}</div>;
  return (
    <div className="flex h-full min-h-0">{side}
      <div className="flex-1 min-w-0"><Page title={inbox ? 'Inbox' : V[1]} sub={view === 'inbox' ? 'Captured, not yet decided. Give each a day, a priority, or let it go.' : `${tasks.length} task${tasks.length === 1 ? '' : 's'}${tasks.length && view !== 'completed' ? ` · ${fmtDur(sum(tasks, (t) => t.duration || 0))} estimated` : ''}`}
        actions={<>{mob && !inbox && <select className="inp !w-auto" value={view} onChange={(e) => go(e.target.value)} aria-label="View">{VIEWS.map(([k, l]) => <option key={k} value={k}>{l}{counts[k] ? ` (${counts[k]})` : ''}</option>)}</select>}
          <div className="relative max-md:hidden"><Icon n="search" s={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 faint" /><input className="inp !pl-8 !w-52" placeholder="Filter" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Filter tasks" /></div>
          <select className="inp !w-auto max-md:hidden" value={group} onChange={(e) => setGroup(e.target.value)} aria-label="Group by">{GROUPS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          {!mob && <Seg value={mode} onChange={setMode} opts={[['list', 'List', 'list'], ['board', 'Board', 'board']]} label="Layout" />}
          <button className={`btn ${sel ? 'pri' : ''} max-md:hidden`} onClick={() => setSel(sel ? null : new Set())}>{sel ? 'Done selecting' : 'Select'}</button></>}
        toolbar={sel && sel.size > 0 ? <div className="flex items-center gap-2 flex-wrap w-full card px-3 py-2 bg-bg2"><b>{sel.size} selected</b><button className="btn sm" onClick={() => bulk('Completed', (id) => setTaskDone(id, true, true))}>Complete</button><button className="btn sm" onClick={() => bulk('Moved to today', (id) => update('tasks', id, { date: d, status: 'todo' }))}>Today</button><button className="btn sm" onClick={() => bulk('Moved to tomorrow', (id) => update('tasks', id, { date: tomorrow(), status: 'todo' }))}>Tomorrow</button>
          <select className="inp !w-auto !h-[26px]" value="" onChange={(e) => e.target.value && bulk('Priority set', (id) => update('tasks', id, { priority: e.target.value }))} aria-label="Set priority"><option value="">Priority…</option>{PRIORITIES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          <select className="inp !w-auto !h-[26px]" value="" onChange={(e) => e.target.value && bulk('Client set', (id) => update('tasks', id, { clientId: e.target.value }))} aria-label="Set client"><option value="">Client…</option>{list('clients').map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
          <select className="inp !w-auto !h-[26px]" value="" onChange={(e) => e.target.value && bulk('Status set', (id) => update('tasks', id, { status: e.target.value }))} aria-label="Set status"><option value="">Status…</option>{TASK_STATUS.filter((s) => s !== 'done').map((s) => <option key={s} value={s}>{s}</option>)}</select>
          <button className="btn sm danger ml-auto" onClick={() => confirmDo({ title: `Delete ${sel.size} task${sel.size === 1 ? '' : 's'}?`, body: 'You can undo straight afterwards.', danger: true, ok: 'Delete', fn: () => bulk('Deleted', (id) => remove('tasks', id)) })}><Icon n="trash" s={13} />Delete</button></div> : undefined}>
        {view !== 'completed' && <div className="flex items-center gap-2 border-b border-bd pb-1.5 mb-1 max-w-[980px]"><Icon n="plus" s={15} className="faint" /><input className="flex-1 bg-transparent outline-none h-8" placeholder={view === 'inbox' ? 'Capture a task and press Enter' : 'Add a task and press Enter'} value={quick} onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} aria-label="Add a task" enterKeyHint="done" /></div>}
        {mode === 'board' && !mob ? <div className="flex gap-3 h-[calc(100%-48px)] min-h-[300px] overflow-x-auto pb-2">{TASK_STATUS.filter((s) => s !== 'someday' || view === 'someday').map((s) => { const col = (view === 'completed' || view === 'all' || s === 'done' ? all.filter((t) => t.status === s && (s !== 'done' || isoDay(t.completedAt) >= addDays(d, -7))) : tasks.filter((t) => t.status === s)); return (
          <div key={s} className="w-[300px] flex-none flex flex-col rounded-[10px] bg-bg2 border border-bd min-h-0" onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drop-on'); }} onDragLeave={(e) => e.currentTarget.classList.remove('drop-on')} onDrop={(e) => { e.currentTarget.classList.remove('drop-on'); const x = readDrag(e); if (x?.c === 'tasks') s === 'done' ? setTaskDone(x.id, true) : get('tasks', x.id)?.status === 'done' ? (setTaskDone(x.id, false, true), update('tasks', x.id, { status: s })) : update('tasks', x.id, { status: s }, { label: 'Moved' }); }}>
            <div className={`c-${STATUS_HUE[s]} px-3 h-8 flex items-center rounded-t-[9px] font-medium capitalize`}>{s === 'todo' ? 'To do' : s}<span className="ml-auto num opacity-70">{col.length}</span></div>
            <div className="scroll flex-1 p-2 flex flex-col gap-1.5">{col.map((t) => <BoardCard key={t.id} t={t} />)}{!col.length && <div className="faint text-center py-6 text-[.9rem]">Drop here</div>}</div></div>); })}</div>
          : tasks.length === 0 ? <Empty icon={V[2]} title={view === 'inbox' ? 'Inbox zero' : view === 'overdue' ? 'Nothing overdue' : 'No tasks here'} body={view === 'inbox' ? 'Press C anywhere to capture a thought without deciding where it belongs.' : view === 'completed' ? 'Finished tasks are kept here, including each occurrence of a repeating task.' : undefined} />
            : <div className="max-w-[980px]">{groups.map(([k, ts]) => <div key={k} className={k ? 'mt-4' : ''}>{k && <div className="flex items-center gap-2 mb-1"><h3>{k}</h3><span className="muted num">{ts.length}</span></div>}{ts.map((t) => <TaskRow key={t.id} t={t} sel={sel?.has(t.id)} onSel={sel ? (v) => { const n = new Set(sel); v ? n.add(t.id) : n.delete(t.id); setSel(n); } : undefined} />)}</div>)}</div>}
      </Page></div>
    </div>
  );
}
export function BoardCard({ t }: { t: Rec }) {
  const cl = get('clients', t.clientId), d = today(), late = t.status !== 'done' && ((t.due && t.due < d) || (t.date && t.date < d));
  return <div draggable onDragStart={(e) => dragData(e, 'tasks', t.id)} onClick={() => setApp({ sel: { c: 'tasks', id: t.id } })} className="card p-2.5 cursor-pointer hover:border-[var(--tx3)] transition-colors"><div className={`font-medium leading-snug ${t.status === 'done' ? 'done-t' : ''}`}>{t.title}</div>
    <div className="flex items-center gap-1.5 flex-wrap mt-2">{cl && <Pill hue={cl.color}>{cl.name}</Pill>}{t.priority && <Pill hue={t.priority === 'must' ? 'pink' : t.priority === 'should' ? 'yel' : 'grey'}><Icon n="flag" s={11} />{t.priority}</Pill>}{(t.date || t.due) && <span className={`pill ${late ? '!text-red' : ''}`} style={{ background: 'transparent', border: '1px solid var(--bd)' }}><Icon n="calendar" s={11} />{fmtDate(t.due || t.date, 'rel')}</span>}{t.duration ? <span className="faint text-[.82rem] num ml-auto">{fmtDur(t.duration)}</span> : null}</div></div>;
}
