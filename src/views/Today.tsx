import { useMemo, useState, type ReactNode } from 'react';
import { SoberCard } from './Sober';
import { CycleCard } from './Cycle';
import { WishCard } from './Budget';
import { VisionToday } from './Vision';
import { visionOfDay } from '../lib/vision';
import { soberHabit } from '../lib/sober';
import { create, get, getApp, list, nav, openRec, setApp, setSettings, settings, toast, update, useApp, useDB, useUI, setUI } from '../lib/store';
import { addDays, diffDays, dow, fmtDate, fmtDur, fmtTime, monthEnd, monthStart, nowMin, today, weekStart } from '../lib/dates';
import { briefing, finance, goalProgress, greeting, itemsBetween, ladder, measured, money, nextWorkDay, numWord, setDeliverableDone, toggleHabit, todayView, weekTraining, workload, setWorkoutDone } from '../lib/logic';
import { countDemo, removeDemo } from '../lib/io';
import { Check, Empty, Icon, Menu, MenuItem, Modal, Pill, Progress, Seg, useMedia, useMobile, useTick } from '../ui/kit';
import { AllDayChips, DayColumn, TaskRow, moveTask } from '../ui/parts';
import { GOAL_LEVELS } from '../lib/schema';
import { useSync } from '../lib/sync';

const Group = ({ title, n, dot, note, children, defaultOpen = true }: { title: string; n: number; dot: string; note?: string; children: ReactNode; defaultOpen?: boolean }) => {
  const [open, setOpen] = useState(defaultOpen); if (!n) return null;
  return <div className="mt-4"><button className="flex items-center gap-2 border-0 bg-transparent p-0 mb-1 w-full text-left" aria-expanded={open} onClick={() => setOpen(!open)}><span className="w-2 h-2 rounded-full" style={{ background: dot }} /><h2 className="!text-[1.05rem]">{title}</h2><span className="muted num">{n}</span>{note && <span className="faint text-[.85rem] trunc">· {note}</span>}<Icon n={open ? 'down' : 'right'} s={12} className="faint ml-auto" /></button>{open && children}</div>;
};
const Row = ({ onClick, left, title, pill, right }: { onClick: () => void; left?: ReactNode; title: ReactNode; pill?: ReactNode; right?: ReactNode }) => <div role="button" tabIndex={0} onClick={onClick} onKeyDown={(e) => e.key === 'Enter' && onClick()} className="flex items-center gap-2.5 px-2 min-h-[38px] border-b border-bd2 row-h cursor-pointer">{left}<span className="trunc flex-1 font-medium">{title}</span>{pill}{right}</div>;
const WIDGETS: [string, string][] = [['vision', 'Vision board picture'], ['ladder', 'Why today matters'], ['metrics', 'Numbers'], ['training', 'Training and habits'], ['deadlines', 'Next deadlines'], ['briefing', 'Morning briefing']];

export default function Today() {
  useDB(); useTick(60000); const ui = useUI(), app = useApp(), mob = useMobile(), wide = useMedia('(min-width: 1500px)'), two = useMedia('(min-width: 1024px)'), sync = useSync();
  const d = today(), v = todayView(d), w = workload(d), S = settings(), [quick, setQuick] = useState('');
  const days = ui.todayDays === 3 && !mob ? [d, addDays(d, 1), addDays(d, 2)] : [d];
  const items = useMemo(() => itemsBetween(d, addDays(d, 2)), [d, v]);
  const mustN = v.top.length + v.must.length + v.deliverables.length, firstTask = [...v.top, ...v.must, ...v.should][0];
  const head = v.count === 0 ? 'Nothing needs you today.' : `${numWord(v.count)} thing${v.count === 1 ? ' needs' : 's need'} you today.`;
  const sub = !w.hours ? 'It is a day off in your working hours.' : v.count === 0 ? 'Capture something, or enjoy it.' : `${mustN ? `${numWord(mustN)} must happen. ` : ''}${fmtDur(w.planned)} planned against ${fmtDur(w.free)} free${w.over > 0 ? `, so you are over by ${fmtDur(w.over)}.` : ', so it fits.'}`;
  const addQuick = () => { if (!quick.trim()) return; create('tasks', { title: quick.trim(), status: 'todo', date: d, priority: 'should' }); setQuick(''); };
  const next = items.filter((i) => i.date === d && i.c === 'events' && i.start != null && i.start + (i.duration || 0) > nowMin())[0];
  const workouts = list('workouts').filter((x) => x.date === d && x.type !== 'rest');
  const focusText = S.dayFocus?.[d] || '';

  // a saved order keeps its place; any widget added since then goes on top
  const order: string[] = S.widgetOrder?.length ? [...WIDGETS.map((x) => x[0]).filter((k) => !S.widgetOrder!.includes(k)), ...S.widgetOrder] : WIDGETS.map((x) => x[0]);
  const actions = <div className="flex items-center gap-2 flex-none">
    <button className="btn" disabled={!firstTask} onClick={() => firstTask && setApp({ focus: firstTask.id })} title="Hide everything except the current task and a timer"><Icon n="focus" s={15} />Focus</button>
    <button className="btn" onClick={() => nav('/today?shutdown=1')}><Icon n="moon" s={15} />Shut down</button>
    <Menu button={<button className="btn ghost icon" aria-label="Customise dashboard"><Icon n="more" /></button>}>{() => <><div className="cap px-2.5 py-1.5">Show on Today</div>{order.map((k, i) => <div key={k} className="flex items-center gap-2 px-2.5 h-8"><Check on={S.widgets[k] !== false} onChange={(on) => setSettings({ widgets: { ...S.widgets, [k]: on } })} label={k} /><span className="flex-1">{WIDGETS.find((x) => x[0] === k)?.[1]}</span><button className="btn ghost icon sm" disabled={!i} aria-label="Move up" onClick={() => { const o = [...order]; [o[i - 1], o[i]] = [o[i], o[i - 1]]; setSettings({ widgetOrder: o }); }}><Icon n="up" s={13} /></button></div>)}</>}</Menu>
  </div>;

  const listCol = (
    <div className="min-w-0">
      <div className="flex items-start gap-3 min-h-8"><div className="muted font-medium flex-1 min-w-0 pt-1.5">{greeting()}, {S.name || 'Mel'}{mob ? ` · ${fmtDate(d, 'long')}` : ''} · <span className="num">{fmtTime(nowMin())}</span></div>{!mob && actions}</div>
      <h1 className="!text-[2.15rem] max-md:!text-[1.75rem] mt-1.5">{head}</h1>
      <div className="muted text-[1.05rem] mt-1">{sub}</div>
      <input className="inp bare mt-2 !pl-0 font-medium" placeholder="Today's focus, in one line…" defaultValue={focusText} key={d + focusText} onBlur={(e) => e.target.value !== focusText && setSettings({ dayFocus: { ...Object.fromEntries(Object.entries(S.dayFocus || {}).slice(-13)), [d]: e.target.value } })} aria-label="Daily focus" />
      {mob && <div className="mt-2.5" data-today="phone-actions">{actions}</div>}
      {soberHabit() && <div className="mt-3"><SoberCard /></div>}
      <div className="mt-3 empty:hidden"><CycleCard /></div>
      <div className="mt-3 empty:hidden"><WishCard /></div>
      {S.demoLoaded && countDemo() > 0 && <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg c-yel"><Icon n="info" s={15} /><span className="flex-1">You are looking at demonstration data (amber dots).</span><button className="btn sm" onClick={() => { const n = removeDemo(); setSettings({ demoLoaded: false }); toast(`${n} demo records removed`); }}>Remove it</button></div>}
      {sync.status === 'setup' && <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg c-yel"><Icon n="cloudOff" s={15} /><span className="flex-1">{sync.error}</span></div>}
      {w.over > 0 && w.suggestions.length > 0 && <div className="mt-3 card p-3 border-[var(--peach-s)]">
        <div className="font-medium flex items-center gap-2"><Icon n="flag" s={15} className="text-amber" />{fmtDur(w.planned)} of work, {fmtDur(w.free)} free. These could move:</div>
        {w.suggestions.map((t) => <div key={t.id} className="flex items-center gap-2 mt-2"><span className="trunc flex-1">{t.title} <span className="faint num">{fmtDur(t.duration || 30)}</span></span><button className="btn sm" onClick={() => moveTask(t.id, nextWorkDay(d))}>Move to {fmtDate(nextWorkDay(d), 'dow')}</button></div>)}
        <div className="faint text-[.82rem] mt-2">Nothing moves unless you press a button.</div></div>}
      {mob && next && <div className="card flex items-center gap-3 px-3 py-2.5 mt-3" onClick={() => openRec('events', next.id)}><Pill hue={next.hue}>{fmtTime(next.start)}</Pill><div className="min-w-0 flex-1"><div className="font-semibold trunc">{next.title}</div><div className="muted text-[.88rem]">{next.start! > nowMin() ? `in ${fmtDur(next.start! - nowMin())}` : 'now'}{next.tzNote ? ` · ${next.tzNote}` : ''}</div></div></div>}
      {mob && workouts.map((x) => <div key={x.id} className="card flex items-center gap-3 px-3 py-2.5 mt-2" onClick={() => openRec('workouts', x.id)}><Check round on={x.status === 'done'} onChange={(on) => setWorkoutDone(x.id, on)} /><div className="min-w-0 flex-1"><div className="font-semibold trunc">{x.title}</div><div className="muted text-[.88rem]">{x.duration ? fmtDur(x.duration) : x.type}</div></div><Pill hue="sage">{weekTraining(d).done} / {Math.max(weekTraining(d).planned, 1)} this week</Pill></div>)}
      <div className="flex items-center gap-2 mt-4 border-b border-bd pb-1.5"><Icon n="plus" s={15} className="faint" /><input className="flex-1 bg-transparent outline-none h-8" placeholder="Add a task for today and press Enter" value={quick} onChange={(e) => setQuick(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addQuick()} aria-label="Add a task for today" enterKeyHint="done" /></div>
      {v.count === 0 && v.waiting.length === 0 && <Empty icon="check" title="Clear" body="Tasks scheduled or due today, starred priorities, client deliverables and CRM follow-ups show up here automatically." />}
      <Group title="Top three" n={v.top.length} dot="var(--amber)">{v.top.map((t) => <TaskRow key={t.id} t={t} star showDate={v.overdue.has(t.id)} />)}</Group>
      <Group title="Must" n={v.must.length + v.deliverables.length} dot="var(--tx)">
        {v.must.map((t) => <TaskRow key={t.id} t={t} star showDate={v.overdue.has(t.id) || !!t.due} />)}
        {v.deliverables.map((x) => <Row key={x.id} onClick={() => openRec('deliverables', x.id)} left={<Check on={false} onChange={() => setDeliverableDone(x.id, true)} label="Mark delivered" />} title={x.title} pill={<><Pill hue={get('clients', x.clientId)?.color}>{get('clients', x.clientId)?.name || 'Client'}</Pill><Pill>{x.status}</Pill></>} right={<span className={`text-[.85rem] num ${x.date < d ? 'text-red font-medium' : 'muted'}`}>{fmtDate(x.date, 'rel')}</span>} />)}
      </Group>
      <Group title="Should" n={v.should.length} dot="var(--tx3)">{v.should.map((t) => <TaskRow key={t.id} t={t} star showDate={v.overdue.has(t.id)} />)}</Group>
      <Group title="Could" n={v.could.length} dot="var(--bd)">{v.could.map((t) => <TaskRow key={t.id} t={t} star showDate={v.overdue.has(t.id)} />)}</Group>
      <Group title="Follow-ups due" n={v.followUps.length} dot="var(--yel-s)" note={sync.crm === 'live' ? 'live from the TSE CRM' : undefined}>
        {v.followUps.slice(0, 12).map((p) => <Row key={p.id} onClick={() => openRec('prospects', p.id)} left={<Icon n="mail" s={15} className="faint mx-px" />} title={<>{p.name}{p.nextAction && <span className="muted font-normal"> · {p.nextAction}</span>}</>} pill={<Pill hue="yel">{p.stage}</Pill>} right={<span className={`text-[.85rem] num whitespace-nowrap ${p.nextFollowUp < d ? 'text-red font-medium' : 'muted'}`}>{fmtDate(p.nextFollowUp, 'rel')}</span>} />)}
        {v.followUps.length > 12 && <button className="btn ghost sm mt-1" onClick={() => nav('/crm/followups')}>All {v.followUps.length} follow-ups<Icon n="arrow" s={13} /></button>}
      </Group>
      <Group title="Waiting on someone" n={v.waiting.length} dot="var(--blue-s)" defaultOpen={false}>{v.waiting.map((t) => <TaskRow key={t.id} t={t} showDate={false} />)}</Group>
      <Group title="Done today" n={v.done.length} dot="var(--sage-s)" defaultOpen={false}>{v.done.map((t) => <TaskRow key={t.id} t={t} showDate={false} />)}</Group>
      {v.later > 0 && <button className="btn ghost sm mt-3" onClick={() => nav('/tasks/upcoming')}>{v.later} more scheduled over the next week<Icon n="arrow" s={13} /></button>}
    </div>
  );

  const timeline = (
    <div className="flex flex-col min-h-0 h-full min-w-0">
      <div className="flex items-center gap-2 mb-2 flex-none"><h2>Schedule</h2><span className="faint text-[.88rem] max-xl:hidden">Drag a task in to plan it. Double-click to add.</span>{!mob && <div className="ml-auto"><Seg value={String(ui.todayDays)} onChange={(x) => setUI({ todayDays: +x })} opts={[['1', 'Day'], ['3', '3 days']]} label="Days shown" /></div>}</div>
      <div className="card flex-1 min-h-0 flex overflow-hidden">{days.map((day, i) => { const its = items.filter((x) => x.date === day); return (
        <div key={day} className={`flex-1 min-w-0 flex flex-col ${i ? 'border-l border-bd' : ''}`}>
          <div className="flex items-center gap-1 px-2 py-1.5 border-b border-bd2 flex-none min-h-[34px] overflow-hidden" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); try { const x = JSON.parse(e.dataTransfer.getData('application/x-life')); if (x.c === 'tasks') update('tasks', x.id, { date: day, start: null }); } catch { /* ignore */ } }}>
            {days.length > 1 && <span className={`font-semibold mr-1 whitespace-nowrap ${day === d ? '' : 'muted'}`}>{fmtDate(day, 'short')}</span>}<AllDayChips items={its.filter((x) => x.c !== 'tasks' || days.length > 1)} max={days.length > 1 ? 2 : 4} /></div>
          <div className="flex-1 min-h-0 scroll"><DayColumn date={day} items={its} labels={i === 0} from={S.workHours[dow(day)] ? Math.max(5, Math.min(6, Math.floor((S.workHours[dow(day)]!.start) / 60) - 2)) : 6} to={21} minHour={mob ? 52 : 46} onCreate={(date, min) => setApp({ capture: { type: 'event', text: `${fmtDate(date, 'dow').toLowerCase() === fmtDate(d, 'dow').toLowerCase() && date === d ? 'today' : date === addDays(d, 1) ? 'tomorrow' : ''} ${fmtTime(min).replace(' ', '')} ` } })} /></div>
        </div>); })}</div>
    </div>
  );

  const lad = ladder(d), fin = finance(monthStart(d), monthEnd(d)), wt = weekTraining(d), out = measured('outreach', weekStart(d), addDays(weekStart(d), 6));
  const openPros = list('prospects').filter((p) => p.stage && !/^(won|lost|nurture)$/i.test(p.stage) && p.lastContact), habits = list('habits').filter((h) => !h.archived && !h.kind);
  const deadlines = itemsBetween(d, addDays(d, 45)).filter((i) => (i.c === 'events' && ['deadline', 'financial', 'race', 'birthday', 'trip', 'campaign'].includes(i.kind) && i.multi !== 'mid' && i.multi !== 'end') || i.c === 'deliverables' || (i.c === 'tasks' && i.rec.due && !i.done) || i.c === 'goals').slice(0, 6);
  const W: Record<string, ReactNode> = {
    vision: visionOfDay(d) && <VisionToday />,
    ladder: lad && <div className="card p-4"><h3 className="mb-3">Why today matters</h3><div className="grid gap-x-3" style={{ gridTemplateColumns: 'auto 1fr' }}>{lad.chain.map((g, i) => { const p = goalProgress(g), last = i === lad.chain.length - 1 && !lad.tasks.length; return [
      <div key={g.id + 'k'} className="cap pt-[3px] whitespace-nowrap">{GOAL_LEVELS.find((l) => l[0] === g.level)?.[1].replace(/^Annual |^Quarterly |^Monthly |^Weekly /, '') || g.level}</div>,
      <button key={g.id} onClick={() => openRec('goals', g.id)} className={`text-left bg-transparent border-0 border-l-[1.5px] border-solid border-bd pl-3 relative ${last ? '' : 'pb-3'}`}><i className="absolute -left-[4.5px] top-[6px] w-[7.5px] h-[7.5px] rounded-full border-[1.5px] border-solid" style={{ background: i >= lad.chain.length - 1 ? 'var(--tx)' : 'var(--bg)', borderColor: i >= lad.chain.length - 1 ? 'var(--tx)' : 'var(--tx3)' }} /><div className={i === lad.chain.length - 1 ? 'font-semibold' : ''}>{g.title || <span className="faint font-normal">Goal with no name</span>}{g.status === 'draft' && <span className="pill ml-1.5">draft</span>}</div>{p.ratio != null ? <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><Progress v={p.ratio} /></div><span className="muted text-[.82rem] num whitespace-nowrap">{p.label}</span></div> : g.kind === 'qualitative' ? <div className="muted text-[.85rem]">{p.label}</div> : null}</button>]; })}
      {lad.tasks.length > 0 && [<div key="tk" className="cap pt-[3px]">Today</div>, <div key="tv" className="border-l-[1.5px] border-solid border-bd pl-3 relative"><i className="absolute -left-[4.5px] top-[6px] w-[7.5px] h-[7.5px] rounded-full bg-tx" />{lad.tasks.map((t) => <button key={t.id} className={`block text-left bg-transparent border-0 p-0 ${t.status === 'done' ? 'done-t' : ''}`} onClick={() => openRec('tasks', t.id)}>{t.title}</button>)}</div>]}</div></div>,
    metrics: <div className="card grid grid-cols-2 [&>*:nth-child(odd)]:border-r [&>*:nth-child(-n+4)]:border-b [&>*]:border-bd2 [&>*]:border-solid [&>*]:border-0">
      {([['Revenue received · ' + fmtDate(d, 'my').split(' ')[0], money(fin.received), S.revenueTarget ? `of ${money(S.revenueTarget)} target` : 'ex GST · set a target', S.revenueTarget ? fin.received / S.revenueTarget : null, '/finance'],
        ['Active pipeline', String(openPros.length), fin.pipelineMrr ? `${money(fin.pipelineMrr)} / mo weighted` : 'contacted, still open', null, '/crm'],
        ['Outstanding invoices', String(fin.outstanding.length), fin.overdue.length ? `${fin.overdue.length} overdue · ${money(fin.outstandingTotal)}` : fin.outstanding.length ? money(fin.outstandingTotal) + ' inc GST' : 'none unpaid', null, '/finance'],
        ['Tasks today', `${v.done.length} / ${v.done.length + v.top.length + v.must.length + v.should.length + v.could.length}`, 'done', (v.done.length) / Math.max(1, v.done.length + v.top.length + v.must.length + v.should.length + v.could.length), '/tasks/today'],
        ['Training · this week', `${wt.done} / ${Math.max(wt.planned, wt.target)}`, 'sessions', wt.done / Math.max(1, wt.planned, wt.target), '/fitness'],
        ['Outreach · this week', `${out} / ${S.outreachTarget}`, 'prospects contacted', S.outreachTarget ? out / S.outreachTarget : null, '/crm/dashboard']] as [string, string, string, number | null, string][]).map(([l, val, s2, r, to]) => <button key={l} className="text-left px-4 py-3 bg-transparent row-h min-w-0" onClick={() => nav(to)}><div className="lbl trunc">{l}</div><div className="text-[1.35rem] font-semibold tracking-tight num leading-tight">{val}</div><div className="muted text-[.82rem] trunc mb-1.5">{s2}</div>{r != null && <Progress v={r} />}</button>)}</div>,
    training: (workouts.length > 0 || habits.length > 0) && <div className="card p-4"><h3 className="mb-2">Training and habits</h3>
      {workouts.map((x) => <div key={x.id} className="flex items-center gap-2.5 py-1.5 cursor-pointer" onClick={() => openRec('workouts', x.id)}><Check round on={x.status === 'done'} onChange={(on) => setWorkoutDone(x.id, on)} /><span className={`flex-1 trunc font-medium ${x.status === 'done' ? 'done-t' : ''}`}>{x.title}</span><Pill hue="sage">{x.type}</Pill><span className="muted num text-[.85rem]">{x.duration ? fmtDur(x.duration) : ''}</span></div>)}
      {workouts.length === 0 && <div className="muted py-1">No session planned today.</div>}
      {habits.length > 0 && <div className="border-t border-bd2 mt-2 pt-2">{habits.map((h) => <label key={h.id} className="flex items-center gap-2.5 py-1.5 cursor-pointer"><Check on={(h.log || []).includes(d)} onChange={() => toggleHabit(h.id, d)} /><span className="flex-1 trunc">{h.title}</span><span className="faint num text-[.82rem]">{(h.log || []).filter((x: string) => x >= weekStart(d)).length}/{h.target || 7}</span></label>)}</div>}</div>,
    deadlines: deadlines.length > 0 && <div className="card p-4"><h3 className="mb-2">Next deadlines</h3>{deadlines.map((i) => <button key={i.key} className="flex items-center gap-2 py-1.5 w-full text-left bg-transparent border-0 border-b border-solid border-bd2 last:border-0" onClick={() => openRec(i.c, i.id)}><i className="w-2 h-2 rounded-[3px] flex-none" style={{ background: `var(--${i.hue}-s)` }} /><span className="trunc flex-1">{i.title}</span><span className="muted num text-[.85rem] whitespace-nowrap">{diffDays(i.c === 'tasks' ? i.rec.due : i.date, d) < 7 ? fmtDate(i.c === 'tasks' ? i.rec.due : i.date, 'rel') : fmtDate(i.date, 'dm')}</span></button>)}</div>,
    briefing: <div className="card p-4"><h3 className="mb-1">Morning briefing</h3><div className="faint text-[.82rem] mb-2">Worked out from what is recorded here. No AI, nothing sent anywhere.</div><ul className="flex flex-col gap-1.5">{briefing(d).map((s, i) => <li key={i} className="flex gap-2"><span className="faint">–</span><span>{s}</span></li>)}</ul></div>,
  };
  const rail = <div className="flex flex-col gap-3">{!S.onboarded && <Onboarding />}{order.filter((k) => S.widgets[k] !== false).map((k) => W[k] ? <div key={k}>{W[k]}</div> : null)}</div>;

  return (<>
    {app.query.shutdown && <Shutdown onClose={() => nav('/today')} />}
    {mob ? <div className="scroll h-full px-4 pt-4 pb-28">{listCol}<div className="mt-6 h-[560px]">{timeline}</div><div className="mt-5">{rail}</div></div>
      : <div className="h-full grid min-h-0" style={{ gridTemplateColumns: wide ? 'minmax(440px, 1fr) minmax(440px, 1.08fr) minmax(340px, 430px)' : two ? 'minmax(380px, 1fr) minmax(360px, 1fr)' : '1fr' }}>
        <div className="scroll min-h-0 px-7 pt-5 pb-10 border-r border-bd">{listCol}{!wide && <div className="mt-6">{rail}</div>}</div>
        {two && <div className="min-h-0 p-4 pl-4">{timeline}</div>}
        {wide && <div className="scroll min-h-0 p-4 bg-bg2 border-l border-bd">{rail}</div>}
      </div>}
  </>);
}

// ── onboarding checklist ────────────────────────────────────────────────────
function Onboarding() {
  const sync = useSync(), steps: [string, boolean, string][] = [
    ['Set your 2027 goals', list('goals').some((g) => !g.demo && g.status !== 'draft') , '/goals'], ['Bring in your CRM', sync.crm === 'live' || list('prospects').some((p) => !p.demo), '/crm'], ['Configure your clients', list('clients').some((c) => !c.demo), '/clients'],
    ['Set recurring deliverables', list('deliverables').some((x) => !x.demo && x.recur?.freq), '/clients'], ['Define working hours', !!settings().updatedAt, '/settings?tab=hours'], ['Set financial targets', settings().revenueTarget > 0, '/settings?tab=targets'],
    ['Plan your training', list('workouts').some((x) => !x.demo), '/fitness'], ['Check integrations', false, '/integrations']];
  return <div className="card p-4"><div className="flex items-center mb-2"><h3 className="flex-1">Set up LIFE / 2027</h3><button className="btn ghost sm" onClick={() => setSettings({ onboarded: true })}>Hide</button></div>{steps.map(([l, done, to]) => <a key={l} href={'#' + to} className="flex items-center gap-2.5 py-1.5 no-underline text-tx"><span className={`chk round ${done ? 'on' : ''}`}>{done && <Icon n="check" s={11} />}</span><span className={`flex-1 ${done ? 'done-t' : ''}`}>{l}</span><Icon n="right" s={13} className="faint" /></a>)}</div>;
}

// ── end-of-day shutdown ─────────────────────────────────────────────────────
function Shutdown({ onClose }: { onClose: () => void }) {
  useDB(); const d = today(), nd = nextWorkDay(d), v = todayView(d), open = [...v.top, ...v.must, ...v.should, ...v.could], S = settings();
  const tomorrow = list('tasks').filter((t) => t.status !== 'done' && t.date === nd), tw = workload(nd), [note, setNote] = useState(S.dayFocus?.[nd] || '');
  const finish = () => { if (note !== (S.dayFocus?.[nd] || '')) setSettings({ dayFocus: { ...(S.dayFocus || {}), [nd]: note } }); onClose(); toast(`Shut down. ${fmtDate(nd, 'long')} is planned.`); };
  return (
    <Modal title="End-of-day shutdown" onClose={onClose} w={640} footer={<><button className="btn" onClick={onClose}>Not yet</button><button className="btn pri" onClick={finish}>Finish the day</button></>}>
      <div className="p-4 flex flex-col gap-5">
        <div><div className="cap mb-1">1 · Today</div><div className="text-[1.05rem]"><b>{v.done.length}</b> task{v.done.length === 1 ? '' : 's'} completed{v.done.length ? ': ' : '.'}<span className="muted">{v.done.slice(0, 4).map((t) => t.title).join(', ')}{v.done.length > 4 ? '…' : ''}</span></div></div>
        <div><div className="cap mb-1">2 · Unfinished ({open.length})</div>{open.length === 0 ? <div className="muted">Nothing left open.</div> : <div className="card divide-y divide-bd2">{open.map((t) => <div key={t.id} className="flex items-center gap-2 px-3 py-2"><span className="trunc flex-1">{t.title}</span><button className="btn sm" onClick={() => moveTask(t.id, nd)}>{fmtDate(nd, 'dow')}</button><button className="btn sm ghost" onClick={() => update('tasks', t.id, { date: null, status: 'inbox', focusDate: null })}>Inbox</button><button className="btn sm ghost" onClick={() => update('tasks', t.id, { status: 'someday', date: null })}>Someday</button></div>)}</div>}<div className="faint text-[.82rem] mt-1">Each one moves only when you choose. Anything you leave stays on today and shows as carried over.</div></div>
        <div><div className="cap mb-1">3 · {fmtDate(nd, 'long')}</div><div className="muted mb-2">{tomorrow.length} task{tomorrow.length === 1 ? '' : 's'}, {fmtDur(tw.planned)} planned against {fmtDur(tw.free)} free. Star up to three.</div>{tomorrow.slice(0, 8).map((t) => <div key={t.id} className="flex items-center gap-2 py-1"><button className={`btn ghost icon sm ${t.focusDate === nd ? 'text-amber' : 'faint'}`} aria-label="Top three" onClick={() => update('tasks', t.id, { focusDate: t.focusDate === nd ? null : nd }, { silent: true })}><Icon n="star" s={14} fill={t.focusDate === nd} /></button><span className="trunc flex-1">{t.title}</span><span className="faint num text-[.85rem]">{fmtDur(t.duration || 30)}</span></div>)}
          <input className="inp mt-2" placeholder={`One line: what would make ${fmtDate(nd, 'dow')} a good day?`} value={note} onChange={(e) => setNote(e.target.value)} /></div>
      </div>
    </Modal>
  );
}
