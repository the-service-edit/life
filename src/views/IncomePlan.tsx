// Goals → Income plan. A yearly revenue target worked back to new clients per month, with every number editable,
// and one button that writes the goal, checkpoints, monthly targets and recurring work into Goals and the Planner.
import { useState } from 'react';
import { confirmDo, toast, toastUndo, uid, useDB } from '../lib/store';
import { today, MON, MONL } from '../lib/dates';
import { money } from '../lib/logic';
import { applyPlan, blankPlan, incomePlan, lineYear, planCalc, planItems, savePlan, unapplyPlan, type IncomeLine, type IncomePlan as Plan, type PlanCalc } from '../lib/incomeplan';
import { Icon, Modal } from '../ui/kit';

const plural = (n: number, w: string) => `${n} ${w}${n === 1 ? '' : 's'}`;
/** A number box that keeps what you type and saves when you leave it. */
function Num({ value, onSave, label, prefix, className = '', placeholder }: { value: number | null; onSave: (n: number | null) => void; label: string; prefix?: string; className?: string; placeholder?: string }) {
  const shown = value == null ? '' : String(value), [v, setV] = useState(shown), [last, setLast] = useState(shown);
  if (last !== shown) { setLast(shown); setV(shown); }
  const commit = () => { const t = v.replace(/[^0-9.]/g, ''), n = t === '' ? null : Number(t); if ((n ?? null) !== (value ?? null)) onSave(Number.isFinite(n as number) ? n : null); };
  return <span className={`relative inline-flex items-center ${className}`}>{prefix && <span className="absolute left-2.5 faint pointer-events-none">{prefix}</span>}<input className={`inp num ${prefix ? '!pl-6' : ''}`} inputMode="decimal" value={v} placeholder={placeholder} aria-label={label} onChange={(e) => setV(e.target.value)} onBlur={commit} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} /></span>;
}

export function IncomePlan() {
  useDB(); const year = +today().slice(0, 4), plan = incomePlan(year), [target, setTarget] = useState(''), [preview, setPreview] = useState(false);
  if (!plan) return (
    <div className="card p-5 max-w-[560px]">
      <h3>Work back from a number</h3>
      <div className="muted mt-1">Give the year a revenue target. Then add what your clients pay now and the price of your offer, and this works out how many new clients each month gets you there.</div>
      <label className="block mt-4"><span className="lbl">Revenue target for {year}, excluding GST</span><input className="inp mt-1 max-w-[220px]" inputMode="decimal" placeholder="$" value={target} onChange={(e) => setTarget(e.target.value)} aria-label="Revenue target" /></label>
      <button className="btn pri mt-4 !h-10 max-md:!h-[44px]" disabled={!(parseFloat(target.replace(/[^0-9.]/g, '')) > 0)} onClick={() => { savePlan({ ...blankPlan(year), target: parseFloat(target.replace(/[^0-9.]/g, '')) }, 'Started an income plan'); }}>Start the plan</button>
    </div>
  );
  const c = planCalc(plan), set = (patch: Partial<Plan>) => savePlan({ ...plan, ...patch }), setLine = (id: string, patch: Partial<IncomeLine>) => set({ lines: plan.lines.map((l) => (l.id === id ? { ...l, ...patch } : l)) });
  const ok = c.short <= 0, priced = c.setupEx > 0 || c.retainerEx > 0;
  const apply = () => { const r = applyPlan(plan); setPreview(false); toastUndo(`${plural(r.goals, 'goal')} and ${plural(r.tasks, 'repeating task')} ${plan.applied ? 'updated' : 'added'}`); };

  const head = (
    <div className="card p-4">
      <div className="cap">{year} plan</div>
      <div className="flex items-baseline gap-2 flex-wrap mt-0.5"><span className="text-[2.2rem] max-md:text-[1.7rem] font-semibold tracking-tight num leading-tight" data-plan="total">{money(c.total)}</span><span className="muted">of {money(plan.target)}</span><span className={`pill !py-1.5 ${ok ? 'c-sage' : 'c-yel'}`} data-plan="verdict">{ok ? `Gets there with ${money(-c.short)} to spare` : `Short by ${money(c.short)}`}</span></div>
      <div className="muted mt-1.5" data-plan="line">{!priced ? 'Add your set-up and monthly prices below to see what new clients bring in.' : `${plural(c.clients, 'new client')} this year at ${money(c.setupEx)} set-up then ${money(c.retainerEx)} a month brings ${money(c.newRevenue)}. You would end December on about ${money(c.recurringDec)} a month.`}</div>
      <div className="grid grid-cols-3 mt-4 border-t border-bd2 pt-3 gap-3">
        <div><div className="lbl">Existing clients</div><div className="text-[1.25rem] font-semibold num">{money(c.baseline)}</div><div className="faint text-[.8rem]">a year, if they all stay</div></div>
        <div><div className="lbl">Gap to close</div><div className="text-[1.25rem] font-semibold num">{money(Math.max(0, c.gap))}</div><div className="faint text-[.8rem]">from new work</div></div>
        <div><div className="lbl">Received so far</div><div className="text-[1.25rem] font-semibold num">{c.monthsEntered ? money(c.received) : '—'}</div><div className="faint text-[.8rem]">{c.monthsEntered ? `to the end of ${MONL[c.monthsEntered - 1]}` : 'enter each month below'}</div></div>
      </div>
      <div className="mt-4 flex gap-2 flex-wrap items-center">
        <button className="btn pri max-md:!h-[44px]" disabled={!priced && !c.baseline} onClick={() => setPreview(true)}><Icon n="goals" s={15} />{plan.applied ? 'Update Goals and the Planner' : 'Add to Goals and the Planner'}</button>
        {plan.applied && <button className="btn ghost max-md:!h-[44px]" onClick={() => confirmDo({ title: 'Take the plan out of Goals and the Planner?', body: 'The goal, checkpoints, monthly targets and the two repeating tasks are removed. The plan on this page is kept.', ok: 'Remove them', danger: true, fn: () => { const n = unapplyPlan(plan); toastUndo(`${plural(n, 'item')} removed`); } })}>Remove from Goals</button>}
        <span className="faint text-[.82rem]">{plan.applied ? 'In Goals and the Planner. Changes here keep the goals in step.' : 'Nothing is added until you press this and confirm.'}</span>
      </div>
    </div>
  );

  const offer = (
    <div className="card p-4">
      <h3 className="mb-3">Target and offer</h3>
      <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
        <label className="flex flex-col"><span className="lbl">Target for the year</span><Num className="mt-1.5 w-full" prefix="$" value={plan.target} label="Target for the year" onSave={(n) => set({ target: n || 0 })} /></label>
        <label className="flex flex-col"><span className="lbl">Set-up fee (one-off)</span><Num className="mt-1.5 w-full" prefix="$" value={plan.setup || null} label="Set-up fee" onSave={(n) => set({ setup: n || 0 })} /></label>
        <label className="flex flex-col"><span className="lbl">Retainer a month</span><Num className="mt-1.5 w-full" prefix="$" value={plan.retainer || null} label="Retainer a month" onSave={(n) => set({ retainer: n || 0 })} /></label>
        <label className="flex flex-col"><span className="lbl">Set-ups sold to existing clients</span><Num className="mt-1.5 w-full" value={plan.extraSetups || null} placeholder="0" label="Set-ups sold to existing clients" onSave={(n) => set({ extraSetups: Math.round(n || 0) })} /></label>
      </div>
      <label className="flex items-center gap-2 mt-3 cursor-pointer"><input type="checkbox" checked={plan.pricesIncGst} onChange={(e) => set({ pricesIncGst: e.target.checked })} aria-label="Those two prices include GST" /><span>Those two prices include GST <span className="faint">(off means they are plus GST; the target always excludes GST)</span></span></label>
      <div className="grid gap-3 grid-cols-2 mt-4 border-t border-bd2 pt-3">
        <label className="flex flex-col"><span className="lbl">Hours a month for one client</span><Num className="mt-1.5 w-full max-w-[160px]" value={plan.hoursPerClient} placeholder="Not set" label="Hours a month for one client" onSave={(n) => set({ hoursPerClient: n })} /></label>
        <label className="flex flex-col"><span className="lbl">Businesses contacted per client won</span><Num className="mt-1.5 w-full max-w-[160px]" value={plan.contactsPerClient} placeholder="Not set" label="Businesses contacted per client won" onSave={(n) => set({ contactsPerClient: n })} /></label>
      </div>
      {(c.hours != null || c.contactsPerWeek != null) && <div className="muted mt-3" data-plan="work">{c.hours != null && `The new clients add about ${c.hours} hours of work a month by December. `}{c.contactsPerWeek != null && `To win ${plural(c.clients, 'client')} you need about ${c.contactsPerWeek} new contacts a week.`}</div>}
    </div>
  );

  const lines = (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-2"><h3 className="mr-auto">What clients pay now</h3><span className="muted num">{money(c.baseline)} a year</span></div>
      {plan.lines.length > 0 && <div className="flex flex-col">{plan.lines.map((l) => (
        <div key={l.id} className={`flex items-center gap-2 py-1.5 border-b border-bd2 flex-wrap ${l.on ? '' : 'opacity-60'}`} data-line={l.name}>
          <input type="checkbox" checked={l.on} onChange={(e) => setLine(l.id, { on: e.target.checked })} aria-label={`Count ${l.name || 'this client'} in the plan`} title="Count in the plan" />
          <input className="inp bare flex-1 min-w-[8rem] font-medium" defaultValue={l.name} placeholder="Client" aria-label="Client name" onBlur={(e) => e.target.value !== l.name && setLine(l.id, { name: e.target.value })} />
          <Num className="w-24" prefix="$" value={l.amount || null} label={`Amount for ${l.name || 'client'}`} onSave={(n) => setLine(l.id, { amount: n || 0 })} />
          <select className="inp !w-auto" value={l.per} onChange={(e) => setLine(l.id, { per: e.target.value as IncomeLine['per'] })} aria-label={`How often ${l.name || 'client'} pays`}><option value="week">a week</option><option value="month">a month</option><option value="year">a year</option></select>
          <label className="flex items-center gap-1.5 faint text-[.85rem] cursor-pointer"><input type="checkbox" checked={l.gst} onChange={(e) => setLine(l.id, { gst: e.target.checked })} aria-label={`${l.name || 'This'} amount includes GST`} />incl. GST</label>
          <span className="num muted w-[5.5rem] text-right text-[.9rem]">{l.on ? money(lineYear(l)) : 'not counted'}</span>
          <button className="btn ghost icon sm" onClick={() => set({ lines: plan.lines.filter((x) => x.id !== l.id) })} aria-label={`Remove ${l.name || 'this client'}`}><Icon n="x" s={13} /></button>
        </div>))}</div>}
      <button className="btn sm mt-2" onClick={() => set({ lines: [...plan.lines, { id: uid(), name: '', amount: 0, per: 'month', gst: false, on: true }] })}><Icon n="plus" s={13} />Add a client</button>
      <div className="faint text-[.8rem] mt-2">Untick a client you are not sure of and the plan shows what happens without them. Weekly fees are counted as 52 weeks.</div>
    </div>
  );

  const table = (
    <div className="card p-4">
      <div className="flex items-center gap-2 mb-2 flex-wrap"><h3 className="mr-auto">Month by month</h3><span className="faint text-[.82rem]">A client signed in a month pays the set-up that month and the retainer from the next.</span></div>
      <div className="overflow-x-auto"><table className="tbl min-w-[760px]"><thead><tr><th>Month</th><th>New clients</th><th className="text-right">Set-ups</th><th className="text-right">Retainers</th><th className="text-right">Existing</th><th className="text-right">Month</th><th className="text-right">Running total</th><th className="text-right">Even pace</th><th>Received</th></tr></thead>
        <tbody>{c.months.map((m) => <tr key={m.m} data-month={m.m}>
          <td className="font-medium">{MON[m.m - 1]}</td>
          <td><Num className="w-16" value={m.signings} label={`New clients in ${MONL[m.m - 1]}`} onSave={(n) => set({ signings: plan.signings.map((s, i) => (i === m.m - 1 ? Math.max(0, Math.round(n || 0)) : s)) })} /></td>
          <td className="num text-right">{money(m.setup + m.extra)}</td><td className="num text-right">{money(m.retainer)}</td><td className="num text-right muted">{money(m.existing)}</td><td className="num text-right font-medium">{money(m.total)}</td>
          <td className={`num text-right font-medium ${m.running >= m.pace ? '' : 'muted'}`}>{money(m.running)}</td><td className="num text-right faint">{money(m.pace)}</td>
          <td><Num className="w-28" prefix="$" value={m.actual} placeholder="—" label={`Received in ${MONL[m.m - 1]}`} onSave={(n) => set({ actuals: plan.actuals.map((a, i) => (i === m.m - 1 ? n : a)) })} /></td>
        </tr>)}</tbody></table></div>
      <Chart c={c} target={plan.target} />
    </div>
  );

  const items = preview ? planItems(plan) : [];
  return (
    <div className="flex flex-col gap-4 max-w-[1500px]">
      {head}
      <div className="grid gap-4 items-start xl:grid-cols-2">{offer}{lines}</div>
      {table}
      {preview && <Modal title={plan.applied ? 'Update Goals and the Planner' : 'Add to Goals and the Planner'} onClose={() => setPreview(false)} w={560} footer={<><button className="btn ghost" onClick={() => setPreview(false)}>Cancel</button><button className="btn pri" onClick={apply}>{plan.applied ? 'Update them' : 'Add them'}</button></>}>
        <div className="p-4 flex flex-col gap-3">
          <div className="muted">{plan.applied ? 'These will be brought in line with the plan.' : 'This is everything that will be created. One Undo takes it all back out.'}</div>
          <div><div className="cap mb-1">Goals</div>{items.filter((i) => i.c === 'goals').map((i) => <div key={i.id} className="py-1 border-b border-bd2 flex items-center gap-2"><span className="pill flex-none">{i.role === 'annual' ? 'Year' : i.role === 'quarter' ? 'Quarter' : 'Month'}</span><span className="trunc">{String(i.data.title)}</span></div>)}</div>
          <div><div className="cap mb-1">Repeating tasks in the Planner</div>{items.filter((i) => i.c === 'tasks').map((i) => <div key={i.role} className="py-1 border-b border-bd2"><div className="trunc">{String(i.data.title)}</div><div className="faint text-[.82rem]">{i.role === 'outreach' ? 'Every Monday' : 'Last weekday of each month'}, starting {String(i.data.date)}. No time is set; drag it where it suits.</div></div>)}</div>
          <div className="faint text-[.82rem]">The yearly and quarterly goals move when you type a month's income in the Received column. Monthly targets count prospects you mark as won in the CRM.</div>
        </div>
      </Modal>}
    </div>
  );
}

/** Running total against an even pace, with what was actually received. */
function Chart({ c, target }: { c: PlanCalc; target: number }) {
  const W = 720, H = 200, L = 8, R = 8, T = 10, B = 22, max = Math.max(target, c.total, c.received, 1), x = (m: number) => L + ((m - 1) / 11) * (W - L - R), y = (v: number) => T + (1 - v / max) * (H - T - B);
  const path = (vs: number[]) => vs.map((v, i) => `${i ? 'L' : 'M'}${x(i + 1).toFixed(1)},${y(v).toFixed(1)}`).join(' '), act = c.months.filter((m) => m.actualRunning != null);
  return (
    <div className="mt-4">
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto" role="img" aria-label={`Running total of the plan against an even pace to ${money(target)}`}>
        <line x1={L} x2={W - R} y1={y(target)} y2={y(target)} stroke="var(--bd)" strokeDasharray="4 4" />
        <path d={path(c.months.map((m) => m.pace))} fill="none" stroke="var(--tx3)" strokeWidth="1.5" strokeDasharray="5 4" />
        <path d={path(c.months.map((m) => m.running))} fill="none" stroke="var(--lav-s)" strokeWidth="2.5" />
        {act.length > 0 && <path d={act.map((m, i) => `${i ? 'L' : 'M'}${x(m.m).toFixed(1)},${y(m.actualRunning as number).toFixed(1)}`).join(' ')} fill="none" stroke="var(--sage-s)" strokeWidth="2.5" />}
        {act.map((m) => <circle key={m.m} cx={x(m.m)} cy={y(m.actualRunning as number)} r="3.5" fill="var(--sage-s)" />)}
        {c.months.map((m) => <text key={m.m} x={x(m.m)} y={H - 6} textAnchor={m.m === 1 ? 'start' : m.m === 12 ? 'end' : 'middle'} fontSize="11" fill="var(--tx3)">{MON[m.m - 1]}</text>)}
      </svg>
      <div className="flex gap-4 flex-wrap faint text-[.8rem] mt-1"><span className="inline-flex items-center gap-1.5"><i className="w-4 h-[3px] inline-block rounded" style={{ background: 'var(--lav-s)' }} />Plan, running total</span><span className="inline-flex items-center gap-1.5"><i className="w-4 h-0 inline-block border-t-[1.5px] border-dashed" style={{ borderColor: 'var(--tx3)' }} />Even pace</span><span className="inline-flex items-center gap-1.5"><i className="w-4 h-[3px] inline-block rounded" style={{ background: 'var(--sage-s)' }} />Received</span></div>
    </div>
  );
}
