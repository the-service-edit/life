// Income plan: turns a yearly revenue target into new clients per month. You enter what existing clients pay, the
// price of the offer (a one-off set-up, then a monthly retainer) and how many clients you plan to sign each month;
// it works out every month of the year, and on your say-so writes the goal, quarterly checkpoints, monthly signing
// targets and the recurring work into Goals and the Planner. Nothing here is assumed: every number is yours to edit.
// The plan is one note (kind 'income-plan') per year, so it syncs like everything else. No figures live in the code.
import { addDays, dow, monthEnd, today, MONL } from './dates';
import { action, create, list, nowIso, raw, update } from './store';
import { money } from './logic';
import { stableId } from '../strong/bridge.pure';
import type { Coll, Rec } from './schema';

export const GST = 1.1;
export interface IncomeLine { id: string; name: string; amount: number; per: 'week' | 'month' | 'year'; gst: boolean; on: boolean }
export interface IncomePlan { id?: string; year: number; target: number; lines: IncomeLine[]; setup: number; retainer: number; pricesIncGst: boolean; signings: number[]; extraSetups: number; hoursPerClient: number | null; contactsPerClient: number | null; actuals: (number | null)[]; applied: boolean }
export interface PlanMonth { m: number; signings: number; setup: number; retainer: number; existing: number; extra: number; total: number; running: number; pace: number; actual: number | null; actualRunning: number | null }
export interface PlanCalc { baseline: number; setupEx: number; retainerEx: number; months: PlanMonth[]; newRevenue: number; total: number; gap: number; short: number; quarters: number[]; clients: number; hours: number | null; contactsPerWeek: number | null; recurringDec: number; received: number; monthsEntered: number }
const KIND = 'income-plan';
const n0 = (v: unknown) => { const n = typeof v === 'number' ? v : parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, '')); return Number.isFinite(n) ? n : 0; };
const nn = (v: unknown): number | null => (v == null || v === '' ? null : Number.isFinite(Number(v)) ? Number(v) : null);
const r2 = (n: number) => Math.round(n * 100) / 100;
export const blankPlan = (year: number): IncomePlan => ({ year, target: 0, lines: [], setup: 0, retainer: 0, pricesIncGst: false, signings: Array(12).fill(1), extraSetups: 0, hoursPerClient: null, contactsPerClient: null, actuals: Array(12).fill(null), applied: false });
/** A line's yearly value excluding GST. Weekly amounts are counted as 52 weeks. */
export const lineYear = (l: IncomeLine) => (l.on === false ? 0 : (l.gst ? n0(l.amount) / GST : n0(l.amount)) * (l.per === 'week' ? 52 : l.per === 'year' ? 1 : 12));

/** The whole year, worked out. A client signed in a month pays the set-up that month and the retainer from the next. */
export function planCalc(p: IncomePlan): PlanCalc {
  const baseline = p.lines.reduce((t, l) => t + lineYear(l), 0), setupEx = p.pricesIncGst ? n0(p.setup) / GST : n0(p.setup), retainerEx = p.pricesIncGst ? n0(p.retainer) / GST : n0(p.retainer), extraEach = (Math.max(0, n0(p.extraSetups)) * setupEx) / 12;
  const months: PlanMonth[] = []; let signed = 0, running = 0, actualRunning = 0, seen = 0;
  for (let m = 1; m <= 12; m++) {
    const s = Math.max(0, Math.round(n0(p.signings[m - 1]))), setup = s * setupEx, retainer = signed * retainerEx, existing = baseline / 12, total = setup + retainer + existing + extraEach, actual = nn(p.actuals?.[m - 1]);
    running += total; if (actual != null) { actualRunning += actual; seen = m; }
    months.push({ m, signings: s, setup: r2(setup), retainer: r2(retainer), existing: r2(existing), extra: r2(extraEach), total: r2(total), running: r2(running), pace: r2((n0(p.target) * m) / 12), actual, actualRunning: actual != null ? r2(actualRunning) : null });
    signed += s;
  }
  const total = r2(running), clients = signed, perWeek = p.contactsPerClient && clients ? Math.ceil((clients * p.contactsPerClient) / 52) : null;
  return { baseline: r2(baseline), setupEx: r2(setupEx), retainerEx: r2(retainerEx), months, newRevenue: r2(total - baseline), total, gap: r2(n0(p.target) - baseline), short: r2(n0(p.target) - total), quarters: [3, 6, 9, 12].map((m) => months[m - 1].running), clients,
    hours: p.hoursPerClient != null ? r2(clients * p.hoursPerClient) : null, contactsPerWeek: perWeek, recurringDec: r2(baseline / 12 + clients * retainerEx), received: r2(actualRunning), monthsEntered: seen };
}

// ── storage ─────────────────────────────────────────────────────────────────
const toPlan = (n: Rec): IncomePlan => ({ id: n.id, year: +n.year || +today().slice(0, 4), target: n0(n.target),
  lines: (Array.isArray(n.lines) ? n.lines : []).map((l: any, i: number) => ({ id: String(l.id || i), name: String(l.name || ''), amount: n0(l.amount), per: l.per === 'week' || l.per === 'year' ? l.per : 'month', gst: !!l.gst, on: l.on !== false })),
  setup: n0(n.setup), retainer: n0(n.retainer), pricesIncGst: !!n.pricesIncGst, signings: Array.from({ length: 12 }, (_, i) => Math.max(0, Math.round(n0(n.signings?.[i] ?? 1)))), extraSetups: Math.max(0, Math.round(n0(n.extraSetups))),
  hoursPerClient: nn(n.hoursPerClient), contactsPerClient: nn(n.contactsPerClient), actuals: Array.from({ length: 12 }, (_, i) => nn(n.actuals?.[i])), applied: !!n.applied });
export const incomePlan = (year: number): IncomePlan | null => { const n = list('notes').find((x) => x.kind === KIND && +x.year === year); return n ? toPlan(n) : null; };
/** Save the plan. If it has been added to Goals, the goals' figures follow. */
export function savePlan(p: IncomePlan, label = 'Changed the income plan'): IncomePlan {
  const { id, ...data } = p; let out = p;
  action(label, () => {
    const ex = id ? list('notes').find((x) => x.id === id) : list('notes').find((x) => x.kind === KIND && +x.year === p.year);
    if (ex) { update('notes', ex.id, data, { label, silent: true }); out = { ...p, id: ex.id }; } else out = { ...p, id: create('notes', { title: `Income plan ${p.year}`, kind: KIND, ...data }, { silent: true }).id };
    if (out.applied) writePlanItems(out, true);
  });
  return out;
}

// ── writing the plan into Goals and the Planner ─────────────────────────────
const keyOf = (p: IncomePlan) => `income:${p.year}`, ym = (y: number, m: number) => `${y}-${String(m).padStart(2, '0')}`;
function lastWeekday(y: number, m: number) { let d = monthEnd(ym(y, m) + '-01'); while (dow(d) > 4) d = addDays(d, -1); return d; }
function nextMonday(from: string) { let d = from; while (dow(d) !== 0) d = addDays(d, 1); return d; }
export interface PlanItem { c: Coll; id: string | null; role: string; data: Partial<Rec> }
/** Everything the plan would put into Goals and the Planner, as a list, so it can be shown before it is written. */
export function planItems(p: IncomePlan, d = today()): PlanItem[] {
  const c = planCalc(p), y = p.year, key = keyOf(p), gid = (s: string) => stableId(`${key}:${s}`), out: PlanItem[] = [], cumActual = (m: number) => c.months.slice(0, m).reduce((t, x) => t + (x.actual || 0), 0);
  const how = `${money(c.setupEx)} set-up then ${money(c.retainerEx)} a month (excluding GST). ${c.clients} new client${c.clients === 1 ? '' : 's'} planned. Existing clients bring ${money(c.baseline)} a year. Edit the plan in Goals → Income plan.`;
  out.push({ c: 'goals', id: gid('annual'), role: 'annual', data: { title: `${money(p.target)} revenue in ${y}`, level: 'annual', category: 'financial', status: 'active', kind: 'measurable', measure: 'manual', unit: '$', metric: 'Revenue received, excluding GST', startValue: 0, targetValue: Math.round(p.target), currentValue: Math.round(c.received), start: `${y}-01-01`, targetDate: `${y}-12-31`, description: how } });
  [3, 6, 9, 12].forEach((m, i) => out.push({ c: 'goals', id: gid('q' + (i + 1)), role: 'quarter', data: { title: `Q${i + 1}: ${money(c.quarters[i])} received by ${monthEnd(ym(y, m) + '-01').slice(8)} ${MONL[m - 1]}`, level: 'quarter', parentId: gid('annual'), category: 'financial', status: 'active', kind: 'measurable', measure: 'manual', unit: '$', startValue: 0, targetValue: Math.round(c.quarters[i]), currentValue: Math.round(cumActual(m)), start: `${y}-01-01`, targetDate: monthEnd(ym(y, m) + '-01') } }));
  c.months.forEach((mo) => { if (mo.signings > 0) out.push({ c: 'goals', id: gid('m' + mo.m), role: 'month', data: { title: `Sign ${mo.signings} new client${mo.signings === 1 ? '' : 's'} in ${MONL[mo.m - 1]}`, level: 'month', parentId: gid('q' + Math.ceil(mo.m / 3)), category: 'business', status: 'active', kind: 'measurable', measure: 'won', unit: mo.signings === 1 ? 'client' : 'clients', startValue: 0, targetValue: mo.signings, start: ym(y, mo.m) + '-01', targetDate: monthEnd(ym(y, mo.m) + '-01') } }); });
  const from = d > `${y}-01-01` ? d : `${y}-01-01`, inYear = from <= `${y}-12-31`;
  if (inYear && c.clients > 0) out.push({ c: 'tasks', id: null, role: 'outreach', data: { title: c.contactsPerWeek ? `Outreach: ${c.contactsPerWeek} new contacts this week` : 'Outreach for this month\u2019s new client', status: 'todo', priority: 'should', category: 'bizdev', date: nextMonday(from), recur: { freq: 'weekly' }, goalId: gid('annual'), notes: c.contactsPerWeek ? `From the income plan: ${c.clients} new clients this year at about ${p.contactsPerClient} contacts per client.` : '' } });
  if (inYear) { const m = +from.slice(5, 7), lw = lastWeekday(y, m); out.push({ c: 'tasks', id: null, role: 'check', data: { title: 'Income check: enter this month\u2019s income and compare with the plan', status: 'todo', priority: 'should', category: 'admin', date: lw >= from ? lw : lastWeekday(y, Math.min(12, m + 1)), recur: { freq: 'monthly' }, goalId: gid('annual'), notes: 'Goals → Income plan → type what was received this month in the Received column.' } }); }
  return out.map((it) => ({ ...it, data: { ...it.data, planKey: key, planRole: it.role } }));
}
function writePlanItems(p: IncomePlan, quiet = false) {
  const key = keyOf(p), items = planItems(p), keep = new Set(items.filter((i) => i.id).map((i) => i.id as string));
  for (const it of items) {
    if (it.c === 'goals') { const ex = raw().db.goals.find((g) => g.id === it.id); if (ex) update('goals', ex.id, { ...it.data, deletedAt: null }, { silent: true }); else create('goals', { id: it.id as string, ...it.data }, { silent: true }); continue; }
    // the repeating tasks: keep whichever copy is currently open (finishing one makes the next), and only refresh its wording
    const open = list('tasks').find((t) => t.planKey === key && t.planRole === it.role && t.status !== 'done');
    if (open) { if (open.title !== it.data.title) update('tasks', open.id, { title: it.data.title, notes: it.data.notes }, { silent: true }); } else if (!quiet) create('tasks', it.data, { silent: true });
  }
  // a month whose signing target went to zero loses its goal
  for (const g of list('goals')) if (g.planKey === key && !keep.has(g.id)) update('goals', g.id, { deletedAt: nowIso() }, { silent: true });
}
/** Add (or refresh) the plan in Goals and the Planner. One step to undo. Returns how many goals and tasks it covers. */
export function applyPlan(p: IncomePlan): { goals: number; tasks: number } {
  const items = planItems(p);
  action('Added the income plan to Goals and the Planner', () => { const saved = savePlan({ ...p, applied: false }); writePlanItems(saved); update('notes', saved.id as string, { applied: true }, { silent: true }); });
  return { goals: items.filter((i) => i.c === 'goals').length, tasks: items.filter((i) => i.c === 'tasks').length };
}
/** Take the plan's goals and open tasks back out. The plan itself is kept. */
export function unapplyPlan(p: IncomePlan): number {
  const key = keyOf(p), goals = list('goals').filter((g) => g.planKey === key), tasks = list('tasks').filter((t) => t.planKey === key && t.status !== 'done');
  action('Removed the income plan from Goals and the Planner', () => { for (const g of goals) update('goals', g.id, { deletedAt: nowIso() }, { silent: true }); for (const t of tasks) update('tasks', t.id, { deletedAt: nowIso() }, { silent: true }); if (p.id) update('notes', p.id, { applied: false }, { silent: true }); });
  return goals.length + tasks.length;
}
