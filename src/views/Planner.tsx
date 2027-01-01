import { useMemo, useState } from 'react';
import { create, list, nav, openRec, setUI, update, useApp, useDB, useUI, settings } from '../lib/store';
import { CycleMark } from './Cycle';
import { WORKOUT_MENU, newWorkout } from './Fitness';
import { MONL, MON, addDays, addMonths, daysInMonth, dow, fmtDate, fmtTime, isoWeek, monthEnd, monthGrid, monthStart, quarterOf, quarterStart, today, weekDays, weekStart, ymd, DOW_SHORT, getTz } from '../lib/dates';
import { itemsBetween, type Item } from '../lib/logic';
import { Check, Empty, Icon, Menu, MenuItem, Pill, Seg, useMobile } from '../ui/kit';
import { AllDayChips, DayColumn, HourGutter, ItemChip, TaskRow, readDrag, toggleItem, useFillHour } from '../ui/parts';

const VIEWS = [['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['quarter', 'Quarter'], ['year', 'Year']] as const;
const LAYERS: [string, string][] = [['events', 'Events and meetings'], ['tasks', 'Tasks'], ['workouts', 'Training'], ['deliverables', 'Client deliverables'], ['followups', 'CRM follow-ups'], ['finance', 'Invoices due'], ['goals', 'Goal dates'], ['work', 'Work calendar'], ['personal', 'Personal calendar']];
const isPersonal = (i: Item) => ['personal', 'fitness'].includes(i.rec.category) || i.c === 'workouts' || ['birthday', 'anniversary', 'trip', 'race'].includes(i.kind);
const YEAR_KINDS: [string, string, string][] = [['birthday', 'Birthdays', 'pink'], ['holiday', 'Public holidays', 'grey'], ['trip', 'Trips', 'teal'], ['deliverable', 'Client deadlines', 'lav'], ['project', 'Major projects', 'blue'], ['campaign', 'Campaigns', 'lav'], ['race', 'Race dates', 'sage'], ['milestone', 'Milestones', 'peach'], ['financial', 'Financial', 'grey'], ['goal', 'Goal dates', 'peach'], ['deadline', 'Deadlines', 'peach']];

function newEvent(date: string, start?: number) { const e = create('events', { title: '', kind: 'event', date, start: start ?? null, allDay: start == null, duration: start == null ? null : 60, tz: getTz() }); openRec('events', e.id); }
const dropOnDay = (e: React.DragEvent, date: string) => { e.preventDefault(); const d = readDrag(e); if (!d) return; if (d.c === 'tasks') update('tasks', d.id, { date, start: null, status: 'todo' }, { label: 'Scheduled' }); else if (d.c === 'workouts') update('workouts', d.id, { date }); };

export default function Planner() {
  useDB(); const ui = useUI(), app = useApp(), mob = useMobile(), t = today();
  const view = (app.path.split('/')[2] || ui.plannerView || 'week') as (typeof VIEWS)[number][0], cur = app.query.d || (view === 'year' && t.slice(5) >= '12-15' ? `${+t.slice(0, 4) + 1}-01-01` : t), [hh, fillRef] = useFillHour(17, mob ? 54 : 44);
  const go = (d: string, v = view) => { if (v !== ui.plannerView) setUI({ plannerView: v }); nav(`/planner/${v}?d=${d}`); };
  const step = (n: number) => go(view === 'day' ? addDays(cur, n) : view === 'week' ? addDays(cur, 7 * n) : view === 'month' ? addMonths(monthStart(cur), n) : view === 'quarter' ? addMonths(quarterStart(cur), 3 * n) : addMonths(cur.slice(0, 4) + '-01-01', 12 * n));
  const f = ui.calFilter, [a, b] = view === 'day' ? [cur, cur] : view === 'week' ? [weekStart(cur), addDays(weekStart(cur), 6)] : view === 'month' ? [monthGrid(cur)[0], monthGrid(cur)[41]] : view === 'quarter' ? [quarterStart(cur), monthEnd(addMonths(quarterStart(cur), 2))] : [cur.slice(0, 4) + '-01-01', cur.slice(0, 4) + '-12-31'];
  const items = useMemo(() => itemsBetween(a, b, f).filter((i) => (f.work !== false || isPersonal(i)) && (f.personal !== false || !isPersonal(i))), [a, b, f, list('events'), list('tasks'), list('workouts'), list('deliverables'), list('prospects')]);
  const byDay = useMemo(() => { const m: Record<string, Item[]> = {}; for (const i of items) (m[i.date] ||= []).push(i); return m; }, [items]);
  const label = view === 'day' ? fmtDate(cur, 'full') : view === 'week' ? `${fmtDate(a, 'dm')} to ${fmtDate(b, 'med')} · week ${isoWeek(cur)}` : view === 'month' ? fmtDate(cur, 'my') : view === 'quarter' ? `Q${quarterOf(cur)} ${cur.slice(0, 4)}` : cur.slice(0, 4);
  const unscheduled = list('tasks').filter((x) => !x.date && x.status !== 'done' && x.status !== 'someday' && x.status !== 'waiting');
  const [showInbox, setShowInbox] = useState(true);

  const bar = (
    <div className="flex items-center gap-2 px-5 max-md:px-3 h-12 border-b border-bd flex-none">
      <button className="btn sm" onClick={() => go(t)}>Today</button>
      <button className="btn ghost icon sm" onClick={() => step(-1)} aria-label="Previous"><Icon n="left" /></button><button className="btn ghost icon sm" onClick={() => step(1)} aria-label="Next"><Icon n="right" /></button>
      <h2 className="trunc num">{label}</h2>
      <div className="ml-auto flex items-center gap-2">
        {!mob && (view === 'week' || view === 'day') && <button className={`btn sm ${showInbox ? '' : 'ghost'}`} onClick={() => setShowInbox(!showInbox)} title="Unscheduled tasks"><Icon n="inbox" s={14} />{unscheduled.length}</button>}
        <Menu button={<button className="btn sm" aria-label="Calendar filters"><Icon n="filter" s={14} /><span className="max-md:hidden">Calendars</span></button>}>{() => LAYERS.map(([k, l]) => <label key={k} className="flex items-center gap-2 px-2.5 h-8 cursor-pointer"><Check on={f[k] !== false} onChange={(on) => setUI({ calFilter: { ...f, [k]: on } })} label={l} /><span>{l}</span></label>)}</Menu>
        {mob ? <select className="inp !w-auto" value={view} onChange={(e) => go(cur, e.target.value as any)} aria-label="View">{[['agenda', 'Agenda'], ['day', 'Day'], ['week', 'Week'], ['month', 'Month'], ['year', 'Year']].map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select> : <Seg value={view} onChange={(v) => go(cur, v)} opts={VIEWS as any} label="Planner view" />}
        <Menu button={<button className="btn sm max-md:hidden" aria-label="Add a workout"><Icon n="fitness" s={14} />Workout</button>}>{(close) => WORKOUT_MENU.map(([k, l]) => <MenuItem key={k} onClick={() => { close(); newWorkout(cur, k); }}>{l}</MenuItem>)}</Menu>
        <button className="btn pri sm max-md:hidden" onClick={() => newEvent(cur)}><Icon n="plus" s={14} />Event</button>
      </div>
    </div>
  );
  const inbox = showInbox && !mob && (view === 'week' || view === 'day') && (
    <div className="w-[280px] 2xl:w-[340px] flex-none border-r border-bd bg-bg2 flex flex-col min-h-0" onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); const d = readDrag(e); if (d?.c === 'tasks') update('tasks', d.id, { date: null, start: null }); }}>
      <div className="px-3 pt-3 pb-2"><h3>Unscheduled</h3><div className="faint text-[.85rem]">Drag onto a day or a time. Drop back here to unschedule.</div></div>
      <div className="scroll flex-1 px-2 pb-3">{unscheduled.length ? unscheduled.map((x) => <TaskRow key={x.id} t={x} flat={false} />) : <Empty icon="check" title="Everything has a day" />}</div>
    </div>
  );
  const dayHead = (d: string, big?: boolean) => <div className={`flex-none border-b border-bd2 px-1.5 pt-1.5 pb-1 min-h-[58px] ${d === t ? 'bg-sel/40' : ''}`} onDragOver={(e) => e.preventDefault()} onDrop={(e) => dropOnDay(e, d)}>
    <button className="flex items-baseline gap-1.5 border-0 bg-transparent p-0 mb-1" onClick={() => go(d, 'day')}><span className={`cap ${d === t ? '!text-tx' : ''}`}>{DOW_SHORT[dow(d)]}</span><span className={`num font-semibold ${big ? 'text-[1.2rem]' : ''} ${d === t ? 'bg-act text-act-tx rounded-md px-1.5' : ''}`}>{+d.slice(8)}</span><CycleMark d={d} /></button>
    <div className="flex flex-col gap-0.5"><AllDayChips items={byDay[d] || []} max={big ? 14 : 3} /></div></div>;

  let body;
  if (mob && (view === 'week' || app.path.endsWith('/agenda') || view === ('agenda' as any))) {
    const start = view === 'week' ? weekStart(cur) : cur, ag = itemsBetween(start, addDays(start, view === 'week' ? 6 : 20), f);
    body = <div className="scroll flex-1 px-3 pb-28">{Array.from({ length: view === 'week' ? 7 : 21 }, (_, i) => addDays(start, i)).map((d) => { const its = ag.filter((x) => x.date === d); if (!its.length && view !== 'week' && d !== t) return null; return <div key={d} className="mt-4"><button className="flex items-baseline gap-2 border-0 bg-transparent p-0 mb-1.5" onClick={() => go(d, 'day')}><span className={`font-semibold ${d === t ? '' : 'muted'}`}>{d === t ? 'Today' : fmtDate(d, 'long')}</span>{d === t && <span className="muted">{fmtDate(d, 'dm')}</span>}<CycleMark d={d} /></button>
      {its.length ? <div className="card divide-y divide-bd2">{its.map((it) => <div key={it.key} className="flex items-center gap-2.5 px-3 min-h-[46px]" onClick={() => openRec(it.c, it.id)}>{it.c === 'tasks' || it.c === 'workouts' ? <Check on={!!it.done} onChange={() => toggleItem(it)} round={it.c === 'workouts'} /> : <i className="w-2.5 h-2.5 rounded-[3px] mx-[3px]" style={{ background: `var(--${it.hue}-s)` }} />}<span className={`flex-1 trunc font-medium ${it.done ? 'done-t' : ''}`}>{it.title}</span><span className="muted num text-[.88rem] whitespace-nowrap">{it.start != null ? fmtTime(it.start) : ''}</span></div>)}</div> : <div className="faint text-[.9rem]">Nothing planned</div>}</div>; })}</div>;
  } else if (view === 'day' || view === 'week') {
    const days = view === 'day' ? [cur] : weekDays(cur);
    body = <div className="flex flex-1 min-h-0">{inbox}
      <div className="flex-1 min-w-0 flex flex-col min-h-0">
        {mob && view === 'day' && <div className="flex px-2 py-1.5 gap-1 border-b border-bd2">{weekDays(cur).map((d) => <button key={d} onClick={() => go(d, 'day')} className={`flex-1 rounded-lg py-1 border-0 text-center ${d === cur ? 'bg-act text-act-tx' : 'bg-transparent'}`}><div className="text-[.7rem] opacity-70">{DOW_SHORT[dow(d)][0]}</div><div className="font-semibold num">{+d.slice(8)}</div></button>)}</div>}
        <div className="flex flex-none"><div className="w-12 flex-none border-b border-bd2" />{days.map((d) => <div key={d} className="flex-1 min-w-0 border-l border-bd2">{dayHead(d, view === 'day')}</div>)}</div>
        <div className="flex-1 min-h-0 scroll" ref={fillRef}><div className="flex"><HourGutter from={5} to={22} h={hh} />{days.map((d) => <div key={d} className="flex-1 min-w-0 border-l border-bd2"><DayColumn date={d} items={byDay[d] || []} labels={false} from={5} to={22} hourH={hh} fill={false} onCreate={newEvent} /></div>)}</div></div>
      </div></div>;
  } else if (view === 'month') {
    const grid = monthGrid(cur), m = cur.slice(0, 7), max = mob ? 2 : 4;
    body = <div className="flex-1 min-h-0 flex flex-col"><div className="grid grid-cols-7 flex-none border-b border-bd2">{DOW_SHORT.map((d) => <div key={d} className="cap px-2 py-1.5 max-md:text-center">{mob ? d[0] : d}</div>)}</div>
      <div className="grid grid-cols-7 grid-rows-6 flex-1 min-h-0">{grid.map((d, i) => { const its = byDay[d] || [], off = d.slice(0, 7) !== m; return (
        <div key={d} className={`border-b border-r border-bd2 p-1 min-w-0 min-h-0 overflow-hidden flex flex-col gap-0.5 ${off ? 'bg-bg2/60' : ''} ${i % 7 > 4 && !off ? 'bg-bg2/40' : ''}`} onDragOver={(e) => { e.preventDefault(); e.currentTarget.classList.add('drop-on'); }} onDragLeave={(e) => e.currentTarget.classList.remove('drop-on')} onDrop={(e) => { e.currentTarget.classList.remove('drop-on'); dropOnDay(e, d); }} onDoubleClick={() => newEvent(d)}>
          <div className="flex items-center gap-1 self-start"><button className={`border-0 num text-[.88rem] leading-none px-1.5 py-1 rounded-md ${d === t ? 'bg-act text-act-tx font-semibold' : off ? 'bg-transparent faint' : 'bg-transparent font-medium'}`} onClick={() => go(d, 'day')} aria-label={fmtDate(d, 'full')}>{+d.slice(8) === 1 && !mob ? `1 ${MON[+d.slice(5, 7) - 1]}` : +d.slice(8)}</button><CycleMark d={d} /></div>
          {mob ? <div className="flex flex-wrap gap-[3px] px-1">{its.slice(0, 6).map((it) => <i key={it.key} className="w-[6px] h-[6px] rounded-full" style={{ background: `var(--${it.hue}-s)` }} />)}</div> : <>{its.slice(0, max).map((it) => <ItemChip key={it.key} it={it} time />)}{its.length > max && <button className="text-left text-[.8rem] muted px-1.5 border-0 bg-transparent" onClick={() => go(d, 'day')}>+{its.length - max} more</button>}</>}
        </div>); })}</div></div>;
  } else if (view === 'quarter') {
    const qs = quarterStart(cur);
    body = <div className="flex-1 min-h-0 scroll p-5 grid gap-5 lg:grid-cols-3">{[0, 1, 2].map((k) => { const ms = addMonths(qs, k), grid = monthGrid(ms), key = itemsBetween(ms, monthEnd(ms), { ...f, tasks: false, workouts: false, followups: false }).filter((i) => i.multi !== 'mid' && i.multi !== 'end' && !(i.c === 'events' && i.rec.recur?.freq && i.kind !== 'birthday'));
      return <div key={ms} className="card p-4 min-w-0"><button className="border-0 bg-transparent p-0 mb-2" onClick={() => go(ms, 'month')}><h2>{MONL[+ms.slice(5, 7) - 1]}</h2></button>
        <div className="grid grid-cols-7 gap-y-0.5 mb-3">{DOW_SHORT.map((d) => <div key={d} className="text-center faint text-[.75rem]">{d[0]}</div>)}{grid.slice(0, grid[35].slice(0, 7) === ms.slice(0, 7) ? 42 : 35).map((d) => { const its = byDay[d] || [], off = d.slice(0, 7) !== ms.slice(0, 7); return <button key={d} onClick={() => go(d, 'day')} className={`h-8 border-0 rounded-md flex flex-col items-center justify-center gap-[2px] ${d === t ? 'bg-act text-act-tx' : 'bg-transparent hover:bg-hover'} ${off ? 'opacity-25' : ''}`} title={its.map((x) => x.title).join('\n')}><span className="num text-[.85rem] leading-none">{+d.slice(8)}</span><span className="flex gap-[2px] h-[4px]">{!off && its.slice(0, 3).map((it) => <i key={it.key} className="w-[4px] h-[4px] rounded-full" style={{ background: d === t ? 'currentColor' : `var(--${it.hue}-s)` }} />)}</span></button>; })}</div>
        <div className="cap mb-1">Key dates</div>{key.length ? key.slice(0, 14).map((i) => <button key={i.key} className="flex items-center gap-2 py-1 w-full text-left border-0 bg-transparent" onClick={() => openRec(i.c, i.id)}><i className="w-2 h-2 rounded-[3px] flex-none" style={{ background: `var(--${i.hue}-s)` }} /><span className="num muted text-[.85rem] w-12 flex-none">{fmtDate(i.date, 'dm')}</span><span className="trunc">{i.title}</span></button>) : <div className="faint">Nothing significant recorded.</div>}</div>; })}</div>;
  } else body = <YearView year={+cur.slice(0, 4)} go={go} />;
  return <div className="flex flex-col h-full min-h-0">{bar}{body}</div>;
}

// ── year at a glance: months down, days across, like a wall planner ─────────
function YearView({ year, go }: { year: number; go: (d: string, v?: any) => void }) {
  const ui = useUI(), mob = useMobile(), t = today(), f = ui.calFilter, a = `${year}-01-01`, b = `${year}-12-31`;
  const map = useMemo(() => {
    const m: Record<string, { title: string; hue: string; kind: string; c: any; id: string; multi?: string }[]> = {};
    const add = (d: string, x: any) => (m[d] ||= []).push(x);
    for (const i of itemsBetween(a, b, { tasks: false, workouts: false, followups: false, finance: false })) {
      const kind = i.c === 'deliverables' ? 'deliverable' : i.c === 'goals' ? 'goal' : i.kind; if (i.c === 'events' && (i.kind === 'event' || i.kind === 'meeting')) continue;
      if (f['y:' + kind] === false) continue; add(i.date, { title: i.title, hue: YEAR_KINDS.find((k) => k[0] === kind)?.[2] || i.hue, kind, c: i.c, id: i.id, multi: i.multi });
    }
    if (f['y:project'] !== false) for (const p of list('projects')) if (p.due && p.due >= a && p.due <= b && p.status !== 'done') add(p.due, { title: p.title + ' due', hue: 'blue', kind: 'project', c: 'projects', id: p.id });
    if (f['y:financial'] !== false) for (const i of list('invoices')) if (i.due && i.due >= a && i.due <= b && i.status === 'sent') add(i.due, { title: 'Invoice due', hue: 'grey', kind: 'financial', c: 'invoices', id: i.id });
    return m;
  }, [year, f, list('events'), list('deliverables'), list('goals'), list('projects'), list('invoices')]);
  const used = new Set(Object.values(map).flat().map((x) => x.kind));
  return (
    <div className="flex-1 min-h-0 flex flex-col">
      <div className="flex items-center gap-1.5 px-5 max-md:px-3 py-2 flex-wrap flex-none border-b border-bd2">{YEAR_KINDS.map(([k, l, hue]) => <button key={k} className={`pill border-0 cursor-pointer h-6 ${f['y:' + k] === false ? 'opacity-40' : ''} c-${hue}`} aria-pressed={f['y:' + k] !== false} onClick={() => setUI({ calFilter: { ...f, ['y:' + k]: f['y:' + k] === false } })}>{l}{used.has(k) ? '' : ''}</button>)}<span className="faint text-[.85rem] ml-auto max-lg:hidden">Quarter lines mark your quarterly goals. Click a day to open it.</span></div>
      <div className="flex-1 min-h-0 scroll"><div className="grid min-h-full" style={{ gridTemplateColumns: `${mob ? 34 : 54}px repeat(31, minmax(${mob ? 30 : 0}px, 1fr))`, gridTemplateRows: `22px repeat(12, minmax(${mob ? 44 : 52}px, 1fr))`, minWidth: mob ? 1000 : undefined }}>
        <div className="sticky top-0 left-0 bg-bg z-20 border-b border-bd2" />{Array.from({ length: 31 }, (_, i) => <div key={i} className="sticky top-0 bg-bg z-10 text-center faint text-[.75rem] num border-b border-bd2 leading-[22px]">{i + 1}</div>)}
        {Array.from({ length: 12 }, (_, mi) => [
          <button key={'m' + mi} className={`sticky left-0 z-10 bg-bg border-0 border-b border-r border-solid border-bd2 text-left pl-2 font-semibold ${mi % 3 === 0 ? '!border-t-[1.5px] !border-t-[var(--tx3)]' : ''}`} onClick={() => go(ymd(year, mi + 1, 1), 'month')}>{mob ? MON[mi][0] : MON[mi]}{mi % 3 === 0 && !mob && <div className="cap !text-[.65rem] -mt-0.5">Q{mi / 3 + 1}</div>}</button>,
          ...Array.from({ length: 31 }, (_, di) => { if (di >= daysInMonth(year, mi + 1)) return <div key={mi + '-' + di} className={`bg-bg2 border-b border-bd2 ${mi % 3 === 0 ? 'border-t-[1.5px] border-t-[var(--tx3)]' : ''}`} />; const d = ymd(year, mi + 1, di + 1), its = map[d] || [], we = dow(d) > 4, hol = its.some((x) => x.kind === 'holiday');
            return <div key={d} role="button" tabIndex={-1} onClick={() => go(d, 'day')} title={`${fmtDate(d, 'full')}${its.length ? '\n' + its.map((x) => x.title).join('\n') : ''}`} className={`border-b border-r border-bd2 min-w-0 overflow-hidden cursor-pointer flex flex-col gap-px p-px hover:bg-hover ${we || hol ? 'bg-bg2' : ''} ${mi % 3 === 0 ? 'border-t-[1.5px] border-t-[var(--tx3)]' : ''} ${d === t ? 'outline outline-2 -outline-offset-2 outline-[var(--tx)]' : ''}`}>
              <span className="text-[.62rem] faint leading-none pl-px pt-px">{DOW_SHORT[dow(d)][0]}</span>
              {its.slice(0, 3).map((x, k) => <span key={k} onClick={(e) => { e.stopPropagation(); openRec(x.c, x.id); }} className={`c-${x.hue} text-[.68rem] leading-[1.25] px-[3px] trunc font-medium ${x.multi === 'mid' || x.multi === 'end' ? '-ml-px rounded-r-[3px]' : 'rounded-[3px]'} ${x.multi === 'start' || x.multi === 'mid' ? '-mr-px !rounded-r-none' : ''}`}>{x.multi === 'mid' || x.multi === 'end' ? '\u00a0' : x.title}</span>)}
              {its.length > 3 && <span className="text-[.6rem] faint leading-none pl-px">+{its.length - 3}</span>}
            </div>; })])}
      </div></div>
    </div>
  );
}
export { Pill, settings };
