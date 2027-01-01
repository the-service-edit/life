// Derived views and domain actions. Everything here is computed from recorded data — nothing is invented.
import { action, create, get, list, settings, toastUndo, update, nowIso } from './store';
import { soberDays } from './sober';
import type { Coll, Rec } from './schema';
import { addDays, addMonths, convertZone, diffDays, dow, fmtDate, fmtDur, fmtTime, getTz, inRange, isoDay, monthEnd, monthStart, nextOccurrence, nowMin, occursOn, quarterEnd, quarterStart, today, tzAbbr, weekStart, yearEnd, yearStart } from './dates';

export const num = (v: any) => (v == null || v === '' || isNaN(+v) ? 0 : +v);
export const money = (v: any, dp = 0) => (v == null || v === '' ? '—' : new Intl.NumberFormat('en-AU', { style: 'currency', currency: 'AUD', minimumFractionDigits: dp, maximumFractionDigits: dp }).format(num(v)));
export const pct = (v: number | null) => (v == null ? '—' : Math.round(v * 100) + '%');
export const sum = <T,>(a: T[], f: (x: T) => number) => a.reduce((s, x) => s + f(x), 0);
export const by = <T,>(a: T[], f: (x: T) => string) => a.reduce((m, x) => { const k = f(x); (m[k] ||= []).push(x); return m; }, {} as Record<string, T[]>);

// ── categories and colour ───────────────────────────────────────────────────
export const catOf = (id?: string) => settings().categories.find((c) => c.id === id);
export const WORKOUT_HUE = 'sage';
export function hueOf(c: Coll, r: Rec): string {
  if (c === 'workouts') return WORKOUT_HUE;
  if (c === 'deliverables') return get('clients', r.clientId)?.color || 'lav';
  if (c === 'prospects') return 'yel';
  if (c === 'invoices') return 'grey';
  if (r.category) return catOf(r.category)?.hue || 'grey';
  if (c === 'events') return ({ meeting: 'blue', birthday: 'pink', anniversary: 'pink', holiday: 'grey', trip: 'teal', race: 'sage', deadline: 'peach', campaign: 'lav', financial: 'grey', milestone: 'peach' } as any)[r.kind] || 'blue';
  if (r.clientId) return get('clients', r.clientId)?.color || 'lav';
  if (r.goalId) return 'peach';
  return 'grey';
}
export const pillFor = (c: Coll, r: Rec): { label: string; hue: string } | null => {
  if (r.clientId && get('clients', r.clientId)) return { label: get('clients', r.clientId)!.name, hue: get('clients', r.clientId)!.color || 'lav' };
  if (r.category && catOf(r.category)) return { label: catOf(r.category)!.label, hue: catOf(r.category)!.hue };
  if (c === 'workouts') return { label: r.type || 'workout', hue: 'sage' };
  return null;
};

// ── unified calendar items ──────────────────────────────────────────────────
export interface Item { key: string; c: Coll; id: string; title: string; date: string; start?: number; duration?: number; allDay?: boolean; hue: string; done?: boolean; kind: string; rec: Rec; tzNote?: string; multi?: 'start' | 'mid' | 'end' }
export const isOpenStage = (s?: string) => !!s && !/^(won|lost|nurture)$/i.test(s);
/** Whether CRM follow-ups may show outside the CRM page. */
export const crmShown = () => settings().crmOnToday === true;

export function itemsBetween(a: string, b: string, f: Record<string, boolean> = {}): Item[] {
  const out: Item[] = [], tz = getTz();
  const on = (k: string) => f[k] !== false;
  if (on('events')) for (const e of list('events')) {
    if (!e.date) continue;
    const span = e.endDate && e.endDate > e.date ? diffDays(e.endDate, e.date) : 0;
    const push = (d: string, multi?: Item['multi']) => {
      let date = d, start = e.allDay || span ? undefined : e.start, tzNote: string | undefined;
      if (start != null && e.tz && e.tz !== tz) { const z = convertZone(d, start, e.tz, tz); date = z.date; start = z.min; tzNote = `${fmtTime(e.start)} ${tzAbbr(e.tz, d)}`; }
      if (date < a || date > b) return;
      out.push({ key: `e:${e.id}:${d}`, c: 'events', id: e.id, title: e.title, date, start, duration: e.duration || (start != null ? 60 : undefined), allDay: e.allDay || !!span || start == null, hue: hueOf('events', e), kind: e.kind || 'event', rec: e, tzNote, multi });
    };
    if (e.recur?.freq) { for (let d = e.date > addDays(a, -1) ? e.date : addDays(a, -1); d <= b; d = addDays(d, 1)) if (occursOn(e.date, e.recur, d)) push(d); }
    else if (span) { for (let i = 0; i <= span; i++) push(addDays(e.date, i), i === 0 ? 'start' : i === span ? 'end' : 'mid'); }
    else push(e.date);
  }
  if (on('tasks')) for (const t of list('tasks')) if (inRange(t.date, a, b)) out.push({ key: 't:' + t.id, c: 'tasks', id: t.id, title: t.title, date: t.date, start: t.start ?? undefined, duration: t.duration || 30, allDay: t.start == null, hue: hueOf('tasks', t), done: t.status === 'done', kind: 'task', rec: t });
  if (on('workouts')) for (const w of list('workouts')) if (inRange(w.date, a, b)) out.push({ key: 'w:' + w.id, c: 'workouts', id: w.id, title: w.title, date: w.date, start: w.start ?? undefined, duration: w.duration || 45, allDay: w.start == null, hue: WORKOUT_HUE, done: w.status === 'done', kind: 'workout', rec: w });
  if (on('deliverables')) for (const d of list('deliverables')) if (inRange(d.date, a, b)) out.push({ key: 'd:' + d.id, c: 'deliverables', id: d.id, title: `${get('clients', d.clientId)?.name || 'Client'}: ${d.title}`, date: d.date, allDay: true, hue: hueOf('deliverables', d), done: d.status === 'live', kind: 'deliverable', rec: d });
  if (on('followups') && crmShown()) for (const p of list('prospects')) if (inRange(p.nextFollowUp, a, b) && isOpenStage(p.stage) && !p.onHold) out.push({ key: 'p:' + p.id, c: 'prospects', id: p.id, title: `Follow up: ${p.name}`, date: p.nextFollowUp, allDay: true, hue: 'yel', kind: 'followup', rec: p });
  if (on('finance')) for (const i of list('invoices')) if (inRange(i.due, a, b) && i.status === 'sent') out.push({ key: 'i:' + i.id, c: 'invoices', id: i.id, title: `Invoice due: ${get('clients', i.clientId)?.name || i.number || ''}`, date: i.due, allDay: true, hue: 'grey', kind: 'financial', rec: i });
  if (on('goals')) for (const g of list('goals')) if (inRange(g.targetDate, a, b) && g.level !== 'week' && g.status !== 'dropped') out.push({ key: 'g:' + g.id, c: 'goals', id: g.id, title: g.title, date: g.targetDate, allDay: true, hue: 'peach', kind: 'goal', rec: g });
  return out.sort((x, y) => x.date.localeCompare(y.date) || (x.start ?? -1) - (y.start ?? -1));
}

// ── Today ───────────────────────────────────────────────────────────────────
export interface TodayView { top: Rec[]; must: Rec[]; should: Rec[]; could: Rec[]; waiting: Rec[]; overdue: Set<string>; followUps: Rec[]; deliverables: Rec[]; done: Rec[]; later: number; count: number }
export const isRelevant = (t: Rec, d: string) => t.status !== 'done' && t.status !== 'someday' && ((t.date && t.date <= d) || (t.due && t.due <= d) || t.focusDate === d);
export function todayView(d = today()): TodayView {
  const tasks = list('tasks'), v: TodayView = { top: [], must: [], should: [], could: [], waiting: [], overdue: new Set(), followUps: [], deliverables: [], done: [], later: 0, count: 0 };
  for (const t of tasks) {
    if (t.status === 'done') { if (isoDay(t.completedAt) === d) v.done.push(t); continue; }
    if (t.status === 'waiting') { if (!t.date || t.date <= addDays(d, 7)) v.waiting.push(t); continue; }
    if (t.date && t.date > d && t.date <= addDays(d, 7)) v.later++;
    if (!isRelevant(t, d)) continue;
    if ((t.due && t.due < d) || (t.date && t.date < d)) v.overdue.add(t.id);
    if (t.focusDate === d) v.top.push(t);
    else if (t.priority === 'must' || (t.due && t.due <= d)) v.must.push(t);
    else if (t.priority === 'could') v.could.push(t);
    else v.should.push(t);
  }
  const ord = (x: Rec, y: Rec) => (x.start ?? 9999) - (y.start ?? 9999) || (x.due || '9').localeCompare(y.due || '9');
  [v.top, v.must, v.should, v.could].forEach((l) => l.sort(ord));
  v.followUps = !crmShown() ? [] : list('prospects').filter((p) => p.nextFollowUp && p.nextFollowUp <= d && isOpenStage(p.stage) && !p.onHold).sort((x, y) => x.nextFollowUp.localeCompare(y.nextFollowUp));
  v.deliverables = list('deliverables').filter((x) => x.date && x.date <= d && x.status !== 'live').sort((x, y) => x.date.localeCompare(y.date));
  v.count = v.top.length + v.must.length + v.should.length + v.could.length + v.followUps.length + v.deliverables.length;
  return v;
}
export interface Workload { available: number; meetings: number; free: number; planned: number; over: number; suggestions: Rec[]; hours: { start: number; end: number } | null }
export function workload(d = today()): Workload {
  const wh = settings().workHours[dow(d)] || null, available = wh ? wh.end - wh.start : 0;
  const items = itemsBetween(d, d);
  const meetings = wh ? sum(items.filter((i) => i.c === 'events' && i.start != null), (i) => Math.max(0, Math.min(wh.end, i.start! + (i.duration || 0)) - Math.max(wh.start, i.start!))) : 0;
  const v = todayView(d), open = [...v.top, ...v.must, ...v.should, ...v.could].filter((t) => t.category !== 'personal' && t.category !== 'fitness');
  const planned = sum(open, (t) => t.duration || 30) + sum(v.deliverables, (x) => x.duration || 0);
  const free = Math.max(0, available - meetings), over = planned - free;
  const suggestions: Rec[] = [];
  if (over > 0) { let need = over; for (const t of [...v.could, ...v.should.filter((t) => !t.due || t.due > d)].filter((t) => t.category !== 'personal' && t.category !== 'fitness')) { if (need <= 0) break; suggestions.push(t); need -= t.duration || 30; } }
  return { available, meetings, free, planned, over, suggestions, hours: wh };
}
/** Next working day after d according to configured hours. */
export function nextWorkDay(d: string) { let n = addDays(d, 1); for (let i = 0; i < 7 && !settings().workHours[dow(n)]; i++) n = addDays(n, 1); return n; }

// ── completing things (recurrence keeps history: the finished record stays, a new one is created) ──
function spawnNext(c: Coll, r: Rec, dateKey: string, reset: Partial<Rec>) {
  const base = r[dateKey] || today(), next = nextOccurrence(base, r.recur);
  if (!next) return null;
  const delta = diffDays(next, base), { id, createdAt, updatedAt, completedAt, actual, ...rest } = r;
  const copy: Partial<Rec> = { ...rest, ...reset, [dateKey]: next, source: r.source || `repeat:${r.id}` };
  if (c === 'tasks') { if (r.due) copy.due = addDays(r.due, delta); copy.subtasks = (r.subtasks || []).map((s: any) => ({ ...s, done: false })); copy.focusDate = null; }
  return create(c, copy, { silent: true });
}
export function setTaskDone(id: string, done: boolean, quiet = false) {
  const t = get('tasks', id); if (!t) return;
  action(done ? 'Completed task' : 'Reopened task', () => {
    if (done) { update('tasks', id, { status: 'done', completedAt: nowIso(), prevStatus: t.status }, { label: 'Completed' }); if (t.recur?.freq) spawnNext('tasks', t, 'date', { status: 'todo' }); }
    else update('tasks', id, { status: t.prevStatus && t.prevStatus !== 'done' ? t.prevStatus : 'todo', completedAt: null });
  });
  if (done && !quiet) toastUndo(t.recur?.freq ? 'Done. Next occurrence created.' : 'Task completed');
}
export function setDeliverableDone(id: string, done: boolean) {
  const d = get('deliverables', id); if (!d) return;
  action('Updated deliverable', () => {
    update('deliverables', id, done ? { status: 'live', completedAt: nowIso(), prevStatus: d.status } : { status: d.prevStatus || 'planned', completedAt: null }, { label: done ? 'Delivered' : undefined });
    if (done && d.recur?.freq) spawnNext('deliverables', d, 'date', { status: 'planned', revenue: null, openRate: null, clickRate: null, convRate: null, analysis: '', subject: '', previewText: '', copy: '' });
  });
  if (done) toastUndo(d.recur?.freq ? 'Delivered. Next one scheduled.' : 'Marked as live');
}
export function setWorkoutDone(id: string, done: boolean, patch: Partial<Rec> = {}) {
  update('workouts', id, { ...patch, status: done ? 'done' : 'planned', completedAt: done ? nowIso() : null }, { label: done ? 'Completed' : undefined });
}
export function toggleHabit(id: string, d: string) { const h = get('habits', id); if (!h) return; const log: string[] = h.log || []; update('habits', id, { log: log.includes(d) ? log.filter((x) => x !== d) : [...log, d] }, { silent: true }); }
export function logTime(p: { minutes: number; taskId?: string; clientId?: string; projectId?: string; note?: string; date?: string }) {
  if (p.minutes <= 0) return;
  action('Logged time', () => {
    const t = get('tasks', p.taskId);
    create('timeEntries', { date: p.date || today(), minutes: Math.round(p.minutes), taskId: p.taskId || null, clientId: p.clientId || t?.clientId || null, projectId: p.projectId || t?.projectId || null, note: p.note || t?.title || '', billable: true }, { silent: true });
    if (t) update('tasks', t.id, { actual: num(t.actual) + Math.round(p.minutes) }, { silent: true });
  });
}

// ── goals ───────────────────────────────────────────────────────────────────
export const childrenOf = (id: string | null) => list('goals').filter((g) => (g.parentId || null) === id);
export function goalChain(id?: string | null): Rec[] { const out: Rec[] = []; let g = get('goals', id), n = 0; while (g && n++ < 8) { out.unshift(g); g = get('goals', g.parentId); } return out; }
export function descendants(id: string): string[] { const out = [id]; for (let i = 0; i < out.length; i++) for (const g of childrenOf(out[i])) if (!out.includes(g.id)) out.push(g.id); return out; }
export const goalRange = (g: Rec): [string, string] => {
  const t = g.targetDate || today(), s = g.start || (g.level === 'week' ? weekStart(t) : g.level === 'month' ? monthStart(t) : g.level === 'quarter' ? quarterStart(t) : yearStart(t));
  const e = g.targetDate || (g.level === 'week' ? addDays(s, 6) : g.level === 'month' ? monthEnd(s) : g.level === 'quarter' ? quarterEnd(s) : yearEnd(s));
  return [s, e];
};
export interface Progress { cur: number; target: number; ratio: number | null; auto: boolean; label: string }
export function measured(kind: string, a: string, b: string, goalId?: string): number {
  switch (kind) {
    case 'tasks': { const ids = goalId ? new Set(descendants(goalId)) : null; return list('tasks').filter((t) => t.status === 'done' && (!ids || ids.has(t.goalId)) && (ids || inRange(isoDay(t.completedAt), a, b))).length; }
    case 'outreach': return list('prospects').filter((p) => inRange(isoDay(p.lastContact), a, b)).length;
    case 'won': return list('prospects').filter((p) => /^won$/i.test(p.stage || '') && inRange(isoDay(p.stageChangedAt || p.updatedAt), a, b)).length;
    case 'revenue': return sum(list('invoices').filter((i) => i.status === 'paid' && inRange(i.paidOn, a, b)), (i) => num(i.amount));
    case 'workouts': return list('workouts').filter((w) => w.status === 'done' && inRange(w.date, a, b)).length;
    case 'sober': return soberDays(a, b);
  }
  return 0;
}
export function goalProgress(g: Rec): Progress {
  const unit = g.unit ? ' ' + g.unit : '';
  if (g.kind === 'qualitative') return { cur: 0, target: 0, ratio: null, auto: false, label: g.health || 'not started' };
  const auto = !!g.measure && g.measure !== 'manual', [a, b] = goalRange(g);
  const start = num(g.startValue), cur = auto ? start + measured(g.measure, a, b, g.measure === 'tasks' ? g.id : undefined) : num(g.currentValue ?? g.startValue);
  let target = num(g.targetValue);
  if (!target && g.measure === 'tasks') target = list('tasks').filter((t) => descendants(g.id).includes(t.goalId)).length;
  const ratio = target !== start ? Math.max(0, Math.min(1, (cur - start) / (target - start))) : null;
  const f = (n: number) => (g.unit === '$' ? money(n) : (Math.round(n * 10) / 10).toLocaleString('en-AU') + (g.unit === '$' ? '' : unit));
  return { cur, target, ratio, auto, label: target ? `${f(cur)} of ${f(target)}` : f(cur) };
}
/** The chain to show on Today: the weekly action that today's work feeds, walked up to the annual vision. */
export function ladder(d = today()): { chain: Rec[]; tasks: Rec[] } | null {
  const goals = list('goals').filter((g) => g.status !== 'dropped' && g.status !== 'paused' && g.status !== 'achieved');
  const todays = list('tasks').filter((t) => t.goalId && (t.date === d || t.focusDate === d));
  const inWeek = goals.filter((g) => g.level === 'week' && inRange(d, ...goalRange(g)));
  const pick = get('goals', todays[0]?.goalId) || inWeek[0] || goals.filter((g) => g.level === 'month' && inRange(d, ...goalRange(g)))[0] || goals.find((g) => g.level === 'annual');
  if (!pick) return null;
  const chain = goalChain(pick.id), ids = new Set(chain.map((g) => g.id));
  return { chain, tasks: list('tasks').filter((t) => ids.has(t.goalId) && (t.date === d || t.focusDate === d)) };
}
export const neglectedGoals = (d = today()) => list('goals').filter((g) => g.status === 'active' && (g.level === 'annual' || g.level === 'quarter')).filter((g) => {
  const ids = new Set(descendants(g.id)); const tasks = list('tasks').filter((t) => ids.has(t.goalId));
  return !tasks.some((t) => (t.status === 'done' && isoDay(t.completedAt) >= addDays(d, -14)) || (t.status !== 'done' && t.date && t.date <= addDays(d, 7)));
});

// ── finance (management estimates, not accounting) ──────────────────────────
export const GST = 0.1;
export const invGst = (i: Rec) => (i.gst ? num(i.amount) * GST : 0);
export const invTotal = (i: Rec) => num(i.amount) + invGst(i);
export const expGst = (e: Rec) => (e.gstIncluded ? num(e.amount) / 11 : 0);
export const expNet = (e: Rec) => num(e.amount) - expGst(e);
export const monthlyOf = (amount: number, billing?: string) => ({ weekly: (amount * 52) / 12, fortnightly: (amount * 26) / 12, monthly: amount, quarterly: amount / 3, annual: amount / 12 } as any)[billing || 'monthly'] ?? 0;
export const fyStart = (d = today()) => (+d.slice(5, 7) >= 7 ? d.slice(0, 4) : String(+d.slice(0, 4) - 1)) + '-07-01';
export function finance(a: string, b: string) {
  const inv = list('invoices').filter((i) => i.status !== 'void'), exp = list('expenses');
  const paid = inv.filter((i) => i.status === 'paid' && inRange(i.paidOn, a, b)), issued = inv.filter((i) => (i.status === 'sent' || i.status === 'paid') && inRange(i.issued, a, b));
  const outstanding = inv.filter((i) => i.status === 'sent'), drafts = inv.filter((i) => i.status === 'draft');
  const ex = exp.filter((e) => inRange(e.date, a, b));
  const clients = list('clients').filter((c) => c.status !== 'archived' && c.status !== 'paused');
  const open = list('prospects').filter((p) => isOpenStage(p.stage)), prob = settings().stageProb;
  return {
    received: sum(paid, (i) => num(i.amount)), receivedRetainer: sum(paid.filter((i) => i.kind !== 'project'), (i) => num(i.amount)), receivedProject: sum(paid.filter((i) => i.kind === 'project'), (i) => num(i.amount)),
    invoiced: sum(issued, (i) => num(i.amount)), gstCollected: sum(paid, invGst), gstCredits: sum(ex, expGst),
    outstanding, outstandingTotal: sum(outstanding, invTotal), overdue: outstanding.filter((i) => i.due && i.due < today()),
    expected: sum(outstanding, (i) => num(i.amount)) + sum(drafts.filter((i) => inRange(i.due || i.issued, a, addMonths(b, 1))), (i) => num(i.amount)), drafts,
    expenses: sum(ex, expNet), expensesGross: sum(ex, (e) => num(e.amount)),
    mrr: sum(clients, (c) => monthlyOf(num(c.retainer), c.billing)),
    pipelineOnce: sum(open, (p) => num(p.value) * (prob[p.stage] || 0)), pipelineMrr: sum(open, (p) => num(p.mrr) * (prob[p.stage] || 0)), pipelineRaw: sum(open, (p) => num(p.mrr)),
    subscriptions: exp.filter((e) => e.recurring).reduce((m, e) => { const k = e.vendor.toLowerCase(); if (!m[k] || m[k].date < e.date) m[k] = e; return m; }, {} as Record<string, Rec>),
  };
}
export function monthlySeries(months = 12, end = today()) {
  return Array.from({ length: months }, (_, i) => { const s = monthStart(addMonths(end, i - months + 1)), f = finance(s, monthEnd(s)); return { month: s, received: f.received, invoiced: f.invoiced, expenses: f.expenses }; });
}
export function profitability(a: string, b: string) {
  return list('clients').filter((c) => c.status !== 'archived').map((c) => {
    const rev = sum(list('invoices').filter((i) => i.clientId === c.id && i.status === 'paid' && inRange(i.paidOn, a, b)), (i) => num(i.amount));
    const mins = sum(list('timeEntries').filter((t) => t.clientId === c.id && inRange(t.date, a, b)), (t) => num(t.minutes));
    const direct = sum(list('expenses').filter((e) => e.clientId === c.id && inRange(e.date, a, b)), expNet);
    const months = Math.max(1, Math.round(diffDays(b, a) / 30.4));
    return { client: c, revenue: rev, minutes: mins, direct, profit: rev - direct, rate: mins ? (rev - direct) / (mins / 60) : null, utilisation: num(c.retainerHours) ? mins / 60 / (num(c.retainerHours) * months) : null };
  });
}
export function clientStats(id: string) {
  const d = today(), ms = monthStart(d);
  const mins = sum(list('timeEntries').filter((t) => t.clientId === id && t.date >= ms), (t) => num(t.minutes));
  const next = list('deliverables').filter((x) => x.clientId === id && x.status !== 'live' && x.date).sort((x, y) => x.date.localeCompare(y.date))[0];
  return { minutesThisMonth: mins, next, openTasks: list('tasks').filter((t) => t.clientId === id && t.status !== 'done').length, awaiting: list('deliverables').filter((x) => x.clientId === id && x.status === 'awaiting approval').length };
}

// ── CRM ─────────────────────────────────────────────────────────────────────
export function scoreProspect(p: Rec) {
  const parts = settings().scoring.map((s) => { const v = p[s.field]; const hit = s.test === 'has' ? !!v && String(v).trim() !== '' : s.test === 'eq' ? String(v || '').toLowerCase() === String(s.value || '').toLowerCase() : num(v) >= num(s.value); return { ...s, hit }; });
  return { score: sum(parts.filter((x) => x.hit), (x) => x.points), max: sum(parts, (x) => x.points), parts };
}
export const PROJECT_STEPS: Record<string, string[]> = {
  'client onboarding': ['Send agreement and first invoice', 'Collect platform logins and brand assets', 'Kick-off call', 'Audit current marketing', 'Agree the first 30 days', 'Set up reporting'],
  'email marketing': ['Audit list, flows and deliverability', 'Agree the campaign calendar', 'Build the welcome flow', 'Design the campaign template', 'First campaign approved and sent', 'First performance report'],
  'website development': ['Page inventory and sitemap', 'Design version 1', 'Feedback round', 'Build', 'SEO checklist', 'Launch checklist', 'Go live and hand over'],
  'social media management': ['Agree content pillars', 'Build the month\'s content calendar', 'Shoot or generate assets', 'Captions drafted', 'Client approval', 'Schedule posts'],
  'CRM implementation': ['Map the pipeline', 'Import contacts', 'Build automations', 'Train the team', 'Review after two weeks'],
  'marketing automation': ['Map the customer journey', 'Write the flow emails', 'Build and test triggers', 'Go live', 'Review results at 30 days'],
  'business audit': ['Website and SEO review', 'Email and CRM review', 'Social review', 'Competitor scan', 'Write up findings', 'Present the audit'],
};
export function createProjectFromTemplate(clientId: string | null, template: string, title?: string, start = today()) {
  return action('Created project', () => {
    const steps = PROJECT_STEPS[template] || [];
    const p = create('projects', { title: title || `${template[0].toUpperCase()}${template.slice(1)}`, clientId, template, status: 'active', start, milestones: steps.map((s, i) => ({ id: 'm' + i, title: s, done: false })) });
    steps.forEach((s, i) => create('tasks', { title: s, status: 'todo', projectId: p.id, clientId, category: 'client', date: i === 0 ? start : null, duration: 45 }, { silent: true }));
    return p;
  });
}
export interface ConvertOpts { client: boolean; onboarding: boolean; deliverables: boolean; retainer: number; billing: string; invoices: boolean; service: string; markWon: boolean }
export function convertProspect(p: Rec, o: ConvertOpts) {
  return action('Converted prospect to client', () => {
    const d = today();
    const existing = list('clients').find((c) => c.crmOppId === p.id || (p.companyId && c.crmCompanyId === p.companyId));
    const client = existing || create('clients', { name: p.name, status: 'active', industry: p.industry, contactName: p.contactName, contactRole: p.contactRole, contactEmail: p.email, contactPhone: p.phone, website: p.website, location: p.location, services: o.service ? [o.service] : [], retainer: o.retainer || num(p.mrr) || null, billing: o.billing, startDate: d, color: 'lav', notes: p.notes || '', crmOppId: p.id, crmCompanyId: p.companyId || null, links: p.mockupUrl ? [{ label: 'Original pitch mockup', url: p.mockupUrl }] : [] });
    if (o.onboarding) createProjectFromTemplate(client.id, 'client onboarding', `Onboarding: ${p.name}`, d);
    if (o.deliverables) create('deliverables', { title: o.service === 'email marketing' ? 'Monthly campaign' : 'Monthly deliverable', clientId: client.id, type: o.service === 'email marketing' ? 'email campaign' : 'other', status: 'planned', date: addMonths(d, 1), recur: { freq: 'monthly' } }, { silent: true });
    if (o.invoices && (o.retainer || num(p.mrr))) create('invoices', { clientId: client.id, kind: 'retainer', amount: o.retainer || num(p.mrr), gst: settings().gstRegistered, status: 'draft', issued: d, due: addDays(d, 14), recur: { freq: o.billing === 'per project' ? 'monthly' : o.billing }, notes: 'Created on conversion. Send when ready.' }, { silent: true });
    if (o.markWon && !/^won$/i.test(p.stage || '')) update('prospects', p.id, { stage: 'Won', stageChangedAt: nowIso(), nextFollowUp: null }, { label: 'Won' });
    return client;
  });
}

// ── fitness ─────────────────────────────────────────────────────────────────
export const paceOf = (w: Rec) => (num(w.distanceKm) && num(w.duration) ? (w.type === 'swim' ? num(w.duration) / (num(w.distanceKm) * 10) : num(w.duration) / num(w.distanceKm)) : null);
export const fmtPace = (w: Rec) => { const p = paceOf(w); if (!p) return ''; const m = Math.floor(p), s = Math.round((p - m) * 60); return `${m}:${String(s).padStart(2, '0')} ${w.type === 'swim' ? '/100 m' : w.type === 'ride' ? '' : '/km'}`.trim(); };
export const liftTotal = (name: string, w: number) => { const e = settings().exercises.find((x) => x.name === name); return e ? e.base + (e.perSide ? 2 * w : w) : w; };
export function weekTraining(d = today()) {
  const a = weekStart(d), b = addDays(a, 6), ws = list('workouts').filter((w) => inRange(w.date, a, b) && w.type !== 'rest');
  const done = ws.filter((w) => w.status === 'done');
  return { planned: ws.length, done: done.length, minutes: sum(done, (w) => num(w.duration)), km: sum(done.filter((w) => w.type === 'run'), (w) => num(w.distanceKm)), sessions: ws, target: settings().trainingTarget };
}
export function trainingVolume(weeks = 8, d = today()) {
  return Array.from({ length: weeks }, (_, i) => { const a = addDays(weekStart(d), (i - weeks + 1) * 7), b = addDays(a, 6); const done = list('workouts').filter((w) => w.status === 'done' && inRange(w.date, a, b)); const byType = by(done, (w) => w.type || 'other'); return { week: a, total: sum(done, (w) => num(w.duration)), byType: Object.fromEntries(Object.entries(byType).map(([k, v]) => [k, sum(v, (w) => num(w.duration))])) as Record<string, number>, count: done.length }; });
}
export function personalBests() {
  const done = list('workouts').filter((w) => w.status === 'done'), out: { label: string; value: string; date: string }[] = [];
  const best = (label: string, arr: Rec[], score: (w: Rec) => number, show: (w: Rec) => string, low = false) => { const c = arr.filter((w) => score(w) > 0).sort((x, y) => (low ? score(x) - score(y) : score(y) - score(x)))[0]; if (c) out.push({ label, value: show(c), date: c.date }); };
  const runs = done.filter((w) => w.type === 'run');
  best('Longest run', runs, (w) => num(w.distanceKm), (w) => `${num(w.distanceKm)} km`);
  for (const [km, name] of [[5, '5 km'], [10, '10 km'], [21.1, 'Half marathon']] as const) best(`Best pace over ${name}`, runs.filter((w) => num(w.distanceKm) >= km), (w) => paceOf(w) || 0, fmtPace, true);
  best('Longest ride', done.filter((w) => w.type === 'ride'), (w) => num(w.distanceKm), (w) => `${num(w.distanceKm)} km`);
  best('Longest swim', done.filter((w) => w.type === 'swim'), (w) => num(w.distanceKm), (w) => `${Math.round(num(w.distanceKm) * 1000)} m`);
  const lifts: Record<string, { w: number; reps: number; date: string }> = {};
  for (const w of done) for (const ex of w.sets || []) for (const s of ex.sets || []) { const tot = liftTotal(ex.name, num(s.weight)); if (num(s.reps) > 0 && (!lifts[ex.name] || tot > lifts[ex.name].w)) lifts[ex.name] = { w: tot, reps: num(s.reps), date: w.date }; }
  for (const [n, l] of Object.entries(lifts)) out.push({ label: n, value: `${l.w} kg × ${l.reps}`, date: l.date });
  return out;
}
export const lastSets = (name: string, before?: string) => { for (const w of list('workouts').filter((w) => w.status === 'done' && (!before || w.date < before)).sort((a, b) => b.date.localeCompare(a.date))) { const ex = (w.sets || []).find((e: any) => e.name === name); if (ex) return { date: w.date, sets: ex.sets as { reps: number; weight: number }[] }; } return null; };
export const races = (d = today()) => list('events').filter((e) => e.kind === 'race' && e.date >= d).sort((a, b) => a.date.localeCompare(b.date));
export function generatePlan(plan: Rec) {
  const tpl: any[][] = plan.template || []; let n = 0;
  action('Generated training plan', () => { for (let w = 0; w < num(plan.weeks); w++) for (let i = 0; i < 7; i++) for (const s of tpl[i] || []) {
    const date = addDays(weekStart(plan.startDate || today()), w * 7 + i);
    if (list('workouts').some((x) => x.planId === plan.id && x.date === date && x.title === s.title)) continue;
    const grow = 1 + Math.min(w, 8) * num(s.growPct || 0) / 100;
    create('workouts', { title: s.title, type: s.type, status: 'planned', date, start: s.start ?? null, duration: Math.round(num(s.duration) * grow / 5) * 5 || null, distanceKm: s.distanceKm ? Math.round(num(s.distanceKm) * grow * 10) / 10 : null, planId: plan.id }, { silent: true }); n++;
  } });
  return n;
}

// ── reviews: summaries of what was actually recorded ────────────────────────
export function periodSummary(a: string, b: string) {
  const tasks = list('tasks'), done = tasks.filter((t) => t.status === 'done' && inRange(isoDay(t.completedAt), a, b));
  const carried = tasks.filter((t) => t.status !== 'done' && t.status !== 'someday' && ((t.date && inRange(t.date, a, b)) || (t.due && inRange(t.due, a, b))));
  const del = list('deliverables').filter((d) => d.status === 'live' && inRange(isoDay(d.completedAt) || d.date, a, b));
  const mins = sum(list('timeEntries').filter((t) => inRange(t.date, a, b)), (t) => num(t.minutes));
  const pros = list('prospects'), w = list('workouts').filter((x) => inRange(x.date, a, b) && x.type !== 'rest');
  const fin = finance(a, b);
  const goals = list('goals').filter((g) => g.status === 'active' && g.level !== 'vision').map((g) => ({ g, p: goalProgress(g) }));
  return {
    a, b, done, carried, deliverables: del, minutes: mins,
    newProspects: pros.filter((p) => inRange(isoDay(p.createdAt), a, b)).length, outreach: pros.filter((p) => inRange(isoDay(p.lastContact), a, b)).length,
    won: pros.filter((p) => /^won$/i.test(p.stage || '') && inRange(isoDay(p.stageChangedAt), a, b)), newClients: list('clients').filter((c) => inRange(c.startDate || isoDay(c.createdAt), a, b)),
    activeClients: list('clients').filter((c) => c.status === 'active').length,
    workoutsDone: w.filter((x) => x.status === 'done').length, workoutsPlanned: w.length, trainingMinutes: sum(w.filter((x) => x.status === 'done'), (x) => num(x.duration)),
    fin, goals, achieved: list('goals').filter((g) => g.status === 'achieved' && inRange(isoDay(g.updatedAt), a, b)),
    memories: list('notes').filter((n) => n.kind === 'memory' && inRange(n.date || isoDay(n.createdAt), a, b)),
    profit: profitability(a, b), habits: list('habits').filter((h) => !h.archived && h.kind !== 'cycle' && h.kind !== 'cycle-day').map((h) => ({ h, n: h.kind === 'sober' ? soberDays(a, b) : (h.log || []).filter((x: string) => inRange(x, a, b)).length })),   // the alcohol-free tracker counts by itself and keeps no tick log
  };
}
export function forecast(a: string) { // planned work vs available hours for the week starting a
  const days = Array.from({ length: 7 }, (_, i) => addDays(a, i));
  const available = sum(days, (d) => { const h = settings().workHours[dow(d)]; return h ? h.end - h.start : 0; });
  const planned = sum(list('tasks').filter((t) => t.status !== 'done' && inRange(t.date, a, days[6]) && t.category !== 'personal' && t.category !== 'fitness'), (t) => t.duration || 30) + sum(list('deliverables').filter((d) => d.status !== 'live' && inRange(d.date, a, days[6])), (d) => num(d.duration));
  const meetings = sum(itemsBetween(a, days[6], { tasks: false, workouts: false, deliverables: false, followups: false, finance: false, goals: false }).filter((i) => i.start != null && !['personal', 'fitness'].includes(i.rec.category)), (i) => i.duration || 0);
  return { available, planned, meetings, load: available ? (planned + meetings) / available : null };
}

// ── deterministic briefing (the "chief of staff" without an AI key) ─────────
export function briefing(d = today()): string[] {
  const v = todayView(d), w = workload(d), out: string[] = [];
  if (!w.hours) out.push('Today is outside your working hours, so nothing is scheduled against capacity.');
  else if (w.over > 0) out.push(`${fmtDur(w.planned)} of work is planned against ${fmtDur(w.free)} free. You are over by ${fmtDur(w.over)}.`);
  else out.push(`${fmtDur(w.planned)} of work is planned against ${fmtDur(w.free)} free${w.meetings ? ` (after ${fmtDur(w.meetings)} of meetings)` : ''}. It fits.`);
  if (v.overdue.size) out.push(`${v.overdue.size} ${v.overdue.size === 1 ? 'task is' : 'tasks are'} overdue or carried over from an earlier day.`);
  const late = v.followUps.filter((p) => p.nextFollowUp < d).length;
  if (v.followUps.length) out.push(`${v.followUps.length} CRM follow-up${v.followUps.length === 1 ? ' is' : 's are'} due${late ? `, ${late} of them late` : ''}.`);
  const waiting = v.deliverables.filter((x) => x.date <= d);
  if (waiting.length) out.push(`${waiting.length} client deliverable${waiting.length === 1 ? ' is' : 's are'} due: ${waiting.slice(0, 2).map((x) => get('clients', x.clientId)?.name || x.title).join(', ')}.`);
  const appr = list('deliverables').filter((x) => x.status === 'awaiting approval').length;
  if (appr) out.push(`${appr} deliverable${appr === 1 ? ' is' : 's are'} waiting on client approval.`);
  const over = finance(d, d).overdue;
  if (over.length) out.push(`${over.length} invoice${over.length === 1 ? ' is' : 's are'} past due.`);
  const ng = neglectedGoals(d);
  if (ng.length) out.push(`No recent or upcoming work is linked to: ${ng.slice(0, 2).map((g) => g.title || 'a goal with no name').join('; ')}.`);
  const wt = weekTraining(d), left = 6 - dow(d);
  if (wt.planned && wt.done < wt.planned) out.push(`Training: ${wt.done} of ${wt.planned} sessions done this week, ${left} day${left === 1 ? '' : 's'} left.`);
  return out;
}
export const greeting = () => { const m = nowMin(); return m < 720 ? 'Good morning' : m < 1020 ? 'Good afternoon' : 'Good evening'; };
export const numWord = (n: number) => ['No', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten', 'Eleven', 'Twelve'][n] ?? String(n);

// ── brain dump → proposed tasks (rule-based; nothing is saved until confirmed) ──
export interface Proposal { title: string; category: string; clientId?: string; duration: number; priority: string; date: string | null; kind: 'task' | 'workout'; keep: boolean; workoutType?: string }
export function parseDump(text: string): Proposal[] {
  const parts = text.replace(/^\s*i (need|have|want) to\s+/i, '').split(/\n|;|,(?!\d)|\band then\b|\.\s+|\s+and\s+(?=(?:do|finish|follow|organise|organize|fit|send|call|email|book|write|draft|update|go|run|swim|ride|plan|pay|buy|check|review|build|make|get)\b)/i).map((s) => s.trim().replace(/^(and|then|also)\s+/i, '').replace(/[.]+$/, '')).filter((s) => s.length > 2);
  const clients = list('clients');
  return parts.map((raw) => {
    const s = raw[0].toUpperCase() + raw.slice(1), l = raw.toLowerCase();
    const client = clients.find((c) => { const n = c.name.toLowerCase(); return l.includes(n) || l.includes(n.split(/[\s']/)[0]) && n.split(/[\s']/)[0].length > 3; });
    const wt = /\brun\b|\bjog/.test(l) ? 'run' : /\bswim/.test(l) ? 'swim' : /\bride\b|\bcycl|\bbike/.test(l) ? 'ride' : /\bgym\b|\bstrength|\bweights|\blift/.test(l) ? 'strength' : null;
    let category = client ? 'client' : wt ? 'fitness' : /follow.?up|prospect|pitch|outreach|lead|proposal|cold/.test(l) ? 'bizdev' : /invoice|bas\b|tax|receipt|admin|bank|email inbox/.test(l) ? 'admin' : /mum|dad|partner|birthday|dinner|gift|family|friend|house|dog|vet|doctor|dentist|groceries/.test(l) ? 'personal' : /call|meeting|catch.?up|zoom/.test(l) ? 'meeting' : '';
    const m = /(\d+(?:\.\d+)?)\s*(h|hr|hrs|hour|hours|m|min|mins|minutes)\b/.exec(l);
    const duration = m ? Math.round(+m[1] * (m[2][0] === 'h' ? 60 : 1)) : wt ? 45 : /website|build|design|content|campaign|audit|write|draft/.test(l) ? 90 : /follow.?up|call|email|book|organise|organize|pay|invoice/.test(l) ? 20 : 30;
    const date = /\btomorrow\b/.test(l) ? addDays(today(), 1) : /\btoday\b|\bthis (morning|arvo|afternoon)\b|\btonight\b/.test(l) ? today() : null;
    return { title: s, category, clientId: client?.id, duration, priority: /urgent|asap|must|deadline|overdue/.test(l) ? 'must' : 'should', date, kind: wt ? 'workout' : 'task', keep: true, workoutType: wt || undefined } as Proposal;
  });
}
export function commitProposals(ps: Proposal[]) {
  return action('Added from brain dump', () => ps.filter((p) => p.keep).map((p) => p.kind === 'workout'
    ? create('workouts', { title: p.title, type: p.workoutType, status: 'planned', date: p.date || today(), duration: p.duration })
    : create('tasks', { title: p.title, status: p.date ? 'todo' : 'inbox', priority: p.priority, category: p.category || null, clientId: p.clientId || null, duration: p.duration, date: p.date })).length);
}

// ── search ──────────────────────────────────────────────────────────────────
const SEARCHABLE: Coll[] = ['tasks', 'clients', 'prospects', 'projects', 'goals', 'notes', 'events', 'deliverables', 'workouts', 'prompts', 'aiItems', 'invoices'];
export function search(q: string, limit = 30) {
  const s = q.trim().toLowerCase(); if (s.length < 2) return [];
  const out: { c: Coll; r: Rec; score: number }[] = [];
  for (const c of SEARCHABLE) for (const r of list(c)) {
    if (c === 'notes' && (r.kind === 'income-plan' || r.kind === 'wishlist-rule' || r.kind === 'vision')) continue; // working records behind the Income plan and Budget pages, not notes to find
    const t = String(r.title || r.name || r.number || r.vendor || '').toLowerCase();
    const body = String(r.notes || r.body || r.nextAction || r.description || '').toLowerCase();
    const score = t.startsWith(s) ? 3 : t.includes(s) ? 2 : body.includes(s) || (r.tags || []).some((x: string) => x.toLowerCase().includes(s)) ? 1 : 0;
    if (score) out.push({ c, r, score });
  }
  return out.sort((x, y) => y.score - x.score || (y.r.updatedAt || '').localeCompare(x.r.updatedAt || '')).slice(0, limit);
}
export const fmtRange = (a: string, b: string) => `${fmtDate(a, 'dm')} to ${fmtDate(b, 'med')}`;
