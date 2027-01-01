import { useState, useEffect } from 'react';
import { create, get, list, nav, openRec, settings, update, useDB, useApp } from '../lib/store';
import { addDays, fmtDate, monthEnd, monthStart, quarterEnd, quarterOf, quarterStart, today, weekStart, yearEnd, yearStart, inRange } from '../lib/dates';
import { GOAL_LEVELS, type Rec } from '../lib/schema';
import { childrenOf, descendants, goalProgress, goalRange } from '../lib/logic';
import { Empty, Icon, Pill, Progress, Seg, useMobile } from '../ui/kit';
import { Page, TaskRow } from '../ui/parts';
import { extras } from '../ui/shell';
import { InsOuts } from './InsOuts';
import { IncomePlan } from './IncomePlan';
import { VisionBoard } from './Vision';

const LV = GOAL_LEVELS.map((l) => l[0]) as string[], lvLabel = (l: string) => GOAL_LEVELS.find((x) => x[0] === l)?.[1] || l;
const CAT_HUE: Record<string, string> = { business: 'lav', financial: 'yel', fitness: 'sage', personal: 'pink', relationships: 'peach', experiences: 'teal', creative: 'blue', learning: 'grey' };
const rangeFor = (level: string, d = today()): [string, string] => level === 'week' ? [weekStart(d), addDays(weekStart(d), 6)] : level === 'month' ? [monthStart(d), monthEnd(d)] : level === 'quarter' ? [quarterStart(d), quarterEnd(d)] : [yearStart(d), yearEnd(d)];
export function newGoal(level: string, parentId: string | null = null, extra: Partial<Rec> = {}) { const [start, targetDate] = rangeFor(level), p = get('goals', parentId); const g = create('goals', { title: '', level, parentId, kind: 'measurable', measure: 'manual', category: p?.category || 'business', status: 'active', start, targetDate, ...extra }); openRec('goals', g.id); return g; }

extras.goals = ({ rec }) => {
  const p = goalProgress(rec), [v, setV] = useState(''), tasks = list('tasks').filter((t) => descendants(rec.id).includes(t.goalId)), kids = childrenOf(rec.id), hist: any[] = rec.history || [], next = LV[LV.indexOf(rec.level) + 1];
  const log = () => { if (v === '' || isNaN(+v)) return; update('goals', rec.id, { currentValue: +v, history: [...hist, { date: today(), value: +v }] }, { label: 'Logged progress' }); setV(''); };
  return (
    <div className="mb-2">
      {rec.kind !== 'qualitative' ? <div className="card p-3 mb-2"><div className="flex items-baseline gap-2"><span className="text-[1.5rem] font-semibold tracking-tight num">{p.ratio != null ? Math.round(p.ratio * 100) + '%' : '—'}</span><span className="muted">{p.label}</span>{p.auto && <span className="pill ml-auto" title="Counted from recorded activity">automatic</span>}</div><div className="mt-2"><Progress v={p.ratio} hue={CAT_HUE[rec.category]} /></div>
        {!p.auto && <div className="flex gap-1.5 mt-3"><input className="inp" type="number" inputMode="decimal" placeholder={`New value${rec.unit ? ` (${rec.unit})` : ''}`} value={v} onChange={(e) => setV(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && log()} /><button className="btn" onClick={log} disabled={v === ''}>Log progress</button></div>}
        {hist.length > 0 && <div className="mt-2 text-[.85rem] muted">History: {hist.slice(-5).map((h) => `${fmtDate(h.date, 'dm')} · ${h.value}`).join('   ')}</div>}</div>
        : <div className="card p-3 mb-2 muted">Qualitative goal. No percentage is shown, only how you say it is going.</div>}
      <div className="flex flex-wrap gap-1.5 mb-2">{rec.status === 'draft' && <button className="btn sm pri" onClick={() => update('goals', rec.id, { status: 'active' }, { label: 'Confirmed' })}>Confirm this goal</button>}{rec.status === 'active' && <button className="btn sm" onClick={() => update('goals', rec.id, { status: 'achieved', health: 'achieved' }, { label: 'Achieved' })}><Icon n="check" s={13} />Mark achieved</button>}
        {next && <button className="btn sm" onClick={() => newGoal(next, rec.id)}><Icon n="plus" s={13} />{lvLabel(next)}</button>}<button className="btn sm" onClick={() => { const t = create('tasks', { title: '', status: 'todo', goalId: rec.id, date: today() }); openRec('tasks', t.id); }}><Icon n="plus" s={13} />Linked task</button></div>
      {kids.length > 0 && <div className="mb-2"><div className="cap mb-1">Broken down into</div>{kids.map((k) => <button key={k.id} className="flex items-center gap-2 w-full text-left border-0 bg-transparent py-1" onClick={() => openRec('goals', k.id)}><Pill>{k.level}</Pill><span className="trunc flex-1">{k.title}</span><span className="muted num text-[.85rem]">{goalProgress(k).ratio != null ? Math.round(goalProgress(k).ratio! * 100) + '%' : goalProgress(k).label}</span></button>)}</div>}
      {tasks.length > 0 && <div><div className="cap mb-1">Linked tasks · {tasks.filter((t) => t.status === 'done').length} of {tasks.length} done</div>{tasks.slice(0, 8).map((t) => <TaskRow key={t.id} t={t} />)}</div>}
    </div>);
};

function Tree({ g, depth, open, setOpen }: { g: Rec; depth: number; open: Record<string, boolean>; setOpen: (o: Record<string, boolean>) => void }) {
  const kids = childrenOf(g.id).filter((k) => !['achieved', 'dropped'].includes(k.status) || k.level === 'week'), p = goalProgress(g), isOpen = open[g.id] ?? depth < 2, next = LV[LV.indexOf(g.level) + 1], mob = useMobile();
  return (<>
    <div role="button" tabIndex={0} onClick={() => openRec('goals', g.id)} onKeyDown={(e) => e.key === 'Enter' && openRec('goals', g.id)} className="flex items-center gap-2.5 max-md:gap-1.5 min-h-[44px] border-b border-bd2 row-h cursor-pointer group" style={{ paddingLeft: depth * (mob ? 10 : 26) + (mob ? 0 : 4) }}>
      <button className="btn ghost icon sm" style={{ visibility: kids.length ? 'visible' : 'hidden' }} aria-label={isOpen ? 'Collapse' : 'Expand'} onClick={(e) => { e.stopPropagation(); setOpen({ ...open, [g.id]: !isOpen }); }}><Icon n={isOpen ? 'down' : 'right'} s={13} /></button>
      <span className="cap w-[5.5em] flex-none max-md:hidden">{g.level}</span>
      <span className={`flex-1 trunc ${depth === 0 ? 'font-semibold text-[1.05rem]' : 'font-medium'}`}>{g.title || <span className="faint">Untitled goal</span>}{g.demo && <span className="demo-dot ml-2" title="Demo data" />}</span>
      {g.status === 'draft' && <Pill>draft</Pill>}{g.status === 'achieved' && <Pill hue="sage">achieved</Pill>}
      <span className="max-md:hidden"><Pill hue={CAT_HUE[g.category]}>{g.category}</Pill></span>
      {p.ratio != null ? <div className="w-[190px] max-lg:w-[110px] max-md:w-[84px] flex items-center gap-2 flex-none"><div className="flex-1"><Progress v={p.ratio} hue={CAT_HUE[g.category]} /></div><span className="num muted text-[.85rem] w-9 text-right">{Math.round(p.ratio * 100)}%</span></div> : <span className="muted text-[.88rem] w-[190px] max-lg:w-[110px] max-md:w-auto flex-none text-right">{g.kind === 'qualitative' ? p.label : p.label !== '0' ? p.label : 'no target set'}</span>}
      <span className="muted num text-[.85rem] w-[5.5em] text-right max-md:hidden">{g.targetDate ? fmtDate(g.targetDate, 'dm') : ''}</span>
      {next ? <button className="btn ghost icon sm opacity-0 group-hover:opacity-100 focus:opacity-100 max-md:hidden" title={`Add ${lvLabel(next).toLowerCase()}`} aria-label="Add sub-goal" onClick={(e) => { e.stopPropagation(); newGoal(next, g.id); setOpen({ ...open, [g.id]: true }); }}><Icon n="plus" s={14} /></button> : <span className="w-[26px] max-md:hidden" />}
    </div>
    {isOpen && kids.map((k) => <Tree key={k.id} g={k} depth={depth + 1} open={open} setOpen={setOpen} />)}
  </>);
}

export default function Goals() {
  useDB(); const [tab, setTab] = useState<'tree' | 'vision' | 'plan' | 'income' | 'inout' | 'archive'>(() => (/^#\/goals\/ins-and-outs/.test(location.hash) ? 'inout' : /^#\/goals\/income-plan/.test(location.hash) ? 'income' : /^#\/goals\/vision/.test(location.hash) ? 'vision' : 'tree')), [open, setOpen] = useState<Record<string, boolean>>({}), d = today();
  const path = useApp().path; useEffect(() => { if (/^\/goals\/income-plan/.test(path)) setTab('income'); else if (/^\/goals\/ins-and-outs/.test(path)) setTab('inout'); else if (/^\/goals\/vision/.test(path)) setTab('vision'); }, [path]); // links straight to a tab work from anywhere
  const goals = list('goals'), live = goals.filter((g) => !['achieved', 'dropped'].includes(g.status)), roots = live.filter((g) => !g.parentId || !get('goals', g.parentId));
  const drafts = goals.filter((g) => g.status === 'draft').length;
  return (
    <Page title="Goals" sub="Annual vision down to today's task. Daily work rolls up; nothing here is a guess."
      actions={<><div className="overflow-x-auto max-w-full"><Seg value={tab} onChange={setTab} opts={[['tree', 'Hierarchy'], ['vision', 'Vision board'], ['plan', 'Planning'], ['income', 'Income plan'], ['inout', 'Ins and outs'], ['archive', 'Achieved']]} label="Goals view" /></div><button className="btn pri" onClick={() => newGoal('annual')}><Icon n="plus" s={15} />Goal</button></>}>
      {tab === 'inout' && <InsOuts />}
      {tab === 'income' && <IncomePlan />}
      {drafts > 0 && tab !== 'archive' && tab !== 'inout' && tab !== 'income' && tab !== 'vision' && <div className="flex items-center gap-2 px-3 py-2 rounded-lg c-yel mb-3 max-w-[1100px]"><Icon n="info" s={15} /><span className="flex-1">{drafts} goal{drafts === 1 ? ' is a draft' : 's are drafts'}. Open each one to confirm, reword or delete it. Drafts never count as your confirmed goals.</span></div>}
      {tab === 'tree' && (roots.length ? <div className="max-w-[1500px]">{roots.sort((a, b) => LV.indexOf(a.level) - LV.indexOf(b.level)).map((g) => <Tree key={g.id} g={g} depth={0} open={open} setOpen={setOpen} />)}</div> : <Empty icon="goals" title="No goals yet" body="Start with one annual goal, then break it into a quarterly milestone, a monthly target and a weekly action."><button className="btn pri" onClick={() => newGoal('vision', null, { kind: 'qualitative' })}>Write your 2027 vision</button><button className="btn" onClick={() => newGoal('annual')}>Add an annual goal</button></Empty>)}
      {tab === 'vision' && <div className="mb-8"><VisionBoard /></div>}
      {tab === 'vision' && <h3 className="mb-3">Goals by area</h3>}
      {tab === 'vision' && <div className="grid gap-4" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(300px, 1fr))' }}>{settings().goalCats.map((c) => { const gs = live.filter((g) => g.category === c && (g.level === 'annual' || g.level === 'vision')); return (
        <div key={c} className="card overflow-hidden"><div className={`c-${CAT_HUE[c] || 'grey'} px-4 h-9 flex items-center font-semibold capitalize`}>{c}<button className="btn ghost icon sm ml-auto" aria-label={`Add ${c} goal`} onClick={() => newGoal('annual', null, { category: c })}><Icon n="plus" s={14} /></button></div>
          <div className="p-2">{gs.length ? gs.map((g) => { const p = goalProgress(g); return <button key={g.id} className="block w-full text-left border-0 bg-transparent rounded-lg p-2.5 row-h" onClick={() => openRec('goals', g.id)}><div className="font-semibold leading-snug">{g.title}</div>{g.why && <div className="muted text-[.9rem] mt-1 line-clamp-3">{g.why}</div>}{p.ratio != null ? <div className="mt-2 flex items-center gap-2"><div className="flex-1"><Progress v={p.ratio} hue={CAT_HUE[c]} /></div><span className="muted num text-[.82rem]">{p.label}</span></div> : <div className="mt-1.5"><Pill>{p.label}</Pill></div>}</button>; }) : <div className="faint px-2.5 py-4 text-[.92rem]">Nothing set for {c} yet.</div>}</div></div>); })}</div>}
      {tab === 'plan' && <div className="grid gap-4 lg:grid-cols-3 max-w-[1700px]">{(['quarter', 'month', 'week'] as const).map((lv) => { const [a, b] = rangeFor(lv, d), gs = live.filter((g) => g.level === lv && inRange(d, ...goalRange(g))); return (
        <div key={lv} className="card p-4"><div className="flex items-center mb-1"><h2>{lv === 'quarter' ? `Q${quarterOf(d)} milestones` : lv === 'month' ? `${fmtDate(d, 'my').split(' ')[0]} targets` : 'This week\'s actions'}</h2><button className="btn sm ml-auto" onClick={() => newGoal(lv, live.find((g) => g.level === LV[LV.indexOf(lv) - 1] && inRange(d, ...goalRange(g)))?.id || null)}><Icon n="plus" s={13} />Add</button></div><div className="faint text-[.85rem] mb-3">{fmtDate(a, 'dm')} to {fmtDate(b, 'dm')}</div>
          {gs.length ? gs.map((g) => { const p = goalProgress(g), parent = get('goals', g.parentId), tasks = list('tasks').filter((t) => t.goalId === g.id && t.status !== 'done'); return <div key={g.id} className="py-2.5 border-t border-bd2 first:border-0"><button className="block w-full text-left border-0 bg-transparent p-0" onClick={() => openRec('goals', g.id)}><div className="font-medium">{g.title}</div>{parent && <div className="faint text-[.82rem] trunc">for: {parent.title}</div>}{p.ratio != null ? <div className="mt-1.5 flex items-center gap-2"><div className="flex-1"><Progress v={p.ratio} hue={CAT_HUE[g.category]} /></div><span className="muted num text-[.82rem]">{p.label}</span></div> : <div className="mt-1"><Pill>{p.label}</Pill></div>}</button>{lv === 'week' && tasks.slice(0, 4).map((t) => <TaskRow key={t.id} t={t} />)}</div>; }) : <div className="faint py-3">Nothing set for this {lv}.</div>}</div>); })}
        <div className="lg:col-span-3 flex items-center gap-2 muted"><Icon n="reviews" s={15} />The weekly check-in lives in Reviews, where goal progress is summarised from recorded activity.<button className="btn sm" onClick={() => nav('/reviews')}>Open weekly review</button></div></div>}
      {tab === 'archive' && (() => { const done = goals.filter((g) => ['achieved', 'dropped'].includes(g.status)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)); return done.length ? <div className="max-w-[900px]">{done.map((g) => <div key={g.id} role="button" tabIndex={0} className="flex items-center gap-2.5 min-h-[44px] border-b border-bd2 row-h cursor-pointer px-1" onClick={() => openRec('goals', g.id)}><Pill hue={g.status === 'achieved' ? 'sage' : 'grey'}>{g.status}</Pill><span className="flex-1 trunc font-medium">{g.title}</span><span className="cap">{g.level}</span><span className="muted num text-[.85rem]">{fmtDate(g.updatedAt.slice(0, 10), 'med')}</span></div>)}</div> : <Empty icon="star" title="Nothing achieved yet" body="Goals you mark as achieved or dropped are kept here with their notes and history." />; })()}
    </Page>
  );
}
