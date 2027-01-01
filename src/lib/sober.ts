// Alcohol-free tracker: one record in the habits collection (kind: 'sober') holds the start date, the days marked
// alcohol-free (log), the days a drink was logged (slips) and optional day notes. Nothing is assumed: a day counts
// only when it was marked. Photos live in ./photos.ts under the kind 'sober'.
// The clock (days and hours, and the money saved) is separate from the marks: it runs from the time of day she chose
// on day one and keeps running until a drink day is logged. See soberClock below.
import { addDays, diffDays, inRange, today, yearEnd, yearStart, zoned, zonedToUtc } from './dates';
import { create, list, update, action } from './store';
import type { Rec } from './schema';

/** Whole days from one date to a later one. */
export const daysFrom = (from: string, to: string) => diffDays(to, from);
export type DayStatus = 'af' | 'drank' | 'none' | 'before' | 'future';
export const MILESTONES = [1, 3, 7, 14, 21, 30, 45, 60, 90, 100, 120, 150, 180, 200, 250, 300, 365];
export const soberHabit = (): Rec | undefined => list('habits').find((h) => h.kind === 'sober' && !h.archived);

export function statusOf(h: Rec, date: string, d = today()): DayStatus {
  if (date > d) return 'future';
  if (h.startDate && date < h.startDate) return 'before';
  if ((h.slips || []).includes(date)) return 'drank';
  return (h.log || []).includes(date) ? 'af' : 'none';
}
export interface SoberStats { start: string; today: DayStatus; streak: number; best: number; afYear: number; drankYear: number; openYear: number; elapsedYear: number; yearDays: number; afTotal: number; next: number | null; since: number }
/** Everything shown on the tracker, worked out from the marked days only. */
export function soberStats(h: Rec, d = today()): SoberStats {
  const start: string = h.startDate || d, af = new Set<string>((h.log || []).filter((x: string) => x >= start && x <= d && !(h.slips || []).includes(x)));
  const drank = new Set<string>((h.slips || []).filter((x: string) => x >= start && x <= d));
  // current run: today counts once marked; an unmarked today does not break yesterday's run; a drink today restarts it
  let streak = 0; if (!drank.has(d)) for (let x = af.has(d) ? d : addDays(d, -1); af.has(x); x = addDays(x, -1)) streak++;
  let best = 0, run = 0; for (let x = start; x <= d; x = addDays(x, 1)) { run = af.has(x) ? run + 1 : 0; if (run > best) best = run; }
  const ys = yearStart(d) > start ? yearStart(d) : start, ye = yearEnd(d);
  const afYear = [...af].filter((x) => inRange(x, ys, d)).length, drankYear = [...drank].filter((x) => inRange(x, ys, d)).length, elapsedYear = daysFrom(ys, d) + 1;
  return { start, today: statusOf(h, d, d), streak, best, afYear, drankYear, openYear: elapsedYear - afYear - drankYear, elapsedYear, yearDays: daysFrom(ys, ye) + 1, afTotal: af.size, next: MILESTONES.find((m) => m > streak) ?? null, since: daysFrom(start, d) + 1 };
}
/** Mark a day: alcohol-free, drank, or clear the mark. */
export function setDay(h: Rec, date: string, s: 'af' | 'drank' | null) {
  const log: string[] = (h.log || []).filter((x: string) => x !== date), slips: string[] = (h.slips || []).filter((x: string) => x !== date);
  if (s === 'af') log.push(date); if (s === 'drank') slips.push(date);
  update('habits', h.id, { log: log.sort(), slips: slips.sort() }, { label: s === 'af' ? 'Marked alcohol-free' : s === 'drank' ? 'Logged a drink day' : 'Cleared the day' });
}
export function setNote(h: Rec, date: string, text: string) {
  const notes = { ...(h.dayNotes || {}) }; if (text.trim()) notes[date] = text.trim(); else delete notes[date];
  update('habits', h.id, { dayNotes: notes }, { silent: true });
}
/** Start tracking. Optionally adds a linked annual goal whose progress is the count of alcohol-free days. */
export function startSober(startDate: string, withGoal: boolean): Rec {
  return action('Started alcohol-free tracking', () => {
    const h = create('habits', { title: 'Alcohol-free', cadence: 'daily', kind: 'sober', startDate, log: [], slips: [], dayNotes: {} }, { silent: true });
    if (withGoal) { const ye = yearEnd(startDate); create('goals', { title: `Alcohol-free in ${startDate.slice(0, 4)}`, level: 'annual', category: 'personal', status: 'active', kind: 'measurable', measure: 'sober', unit: 'days', start: startDate, targetDate: ye, startValue: 0, targetValue: daysFrom(startDate, ye) + 1 }); }
    return h;
  });
}
export const soberDays = (a: string, b: string) => { const h = soberHabit(); return h ? (h.log || []).filter((x: string) => inRange(x, a, b) && !(h.slips || []).includes(x)).length : 0; };

// ── the clock: days and hours, and money saved ───────────────────────────────
// Her day turns over at a time she picks (4:00 pm unless changed), not at midnight. "Day X" here means the 24 hours
// that begin at that time on date X. A drink day logged for date X takes out those 24 hours and the clock starts again
// at the same time the next day. Nothing already earned is wiped: the money counts every completed alcohol-free day
// since day one.
export const CLOCK_DEFAULT = 16 * 60;
export const clockMin = (h: Rec): number => (typeof h.clockMin === 'number' && h.clockMin >= 0 && h.clockMin < 1440 ? h.clockMin : CLOCK_DEFAULT);
export type SpendPer = 'day' | 'week' | 'month';
export const SPEND_PER: [SpendPer, string][] = [['day', 'a day'], ['week', 'a week'], ['month', 'a month']];
/** What she used to spend, as dollars a day. Null until she has entered a figure: nothing is assumed. */
export function spendPerDay(h: Rec): number | null {
  const a = Number(h.spend?.amount); if (!h.spend || !isFinite(a) || a <= 0) return null;
  return h.spend.per === 'day' ? a : h.spend.per === 'month' ? (a * 12) / 365 : a / 7;
}
export interface SoberClock {
  /** false before the clock has started (day one's start time is still ahead, or a drink day was just logged). */
  running: boolean; from: Date; fromDate: string; days: number; hours: number; totalHours: number;
  /** completed alcohol-free days since day one, drink days left out. Money is worked out from this. */
  daysAll: number; perDay: number | null; saved: number | null;
  next: number | null; nextAt: Date | null; turnsAt: Date;
}
export function soberClock(h: Rec, now: number = Date.now()): SoberClock {
  const T = clockMin(h), z = zoned(now), cur = z.min >= T ? z.date : addDays(z.date, -1);   // the 24 hours under way began at T on `cur`
  const start: string = h.startDate || z.date;
  const slips: string[] = (h.slips || []).filter((x: string) => x >= start && x <= z.date).sort();
  const fromDate = slips.length ? addDays(slips[slips.length - 1], 1) : start, from = zonedToUtc(fromDate, T);
  const running = now >= from.getTime(), turn = zonedToUtc(cur, T).getTime();
  const days = running ? diffDays(cur, fromDate) : 0, hours = running ? Math.floor((now - turn) / 3600000) : 0;
  let daysAll = 0; for (let x = start; x < cur; x = addDays(x, 1)) if (!slips.includes(x)) daysAll++;
  const perDay = spendPerDay(h), next = MILESTONES.find((m) => m > days) ?? null;
  return { running, from, fromDate, days, hours, totalHours: running ? Math.floor((now - from.getTime()) / 3600000) : 0, daysAll, perDay,
    saved: perDay == null ? null : Math.round(perDay * daysAll * 100) / 100, next, nextAt: next ? zonedToUtc(addDays(fromDate, next), T) : null, turnsAt: zonedToUtc(addDays(cur, 1), T) };
}
export function setClock(h: Rec, min: number) { update('habits', h.id, { clockMin: Math.max(0, Math.min(1439, Math.round(min))) }, { label: 'Changed when the day starts' }); }
export function setSpend(h: Rec, amount: number | null, per: SpendPer) {
  update('habits', h.id, { spend: amount && amount > 0 ? { amount: Math.round(amount * 100) / 100, per } : null }, { label: amount ? 'Set what you used to spend' : 'Cleared the spend figure' });
}
