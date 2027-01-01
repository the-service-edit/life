// Alcohol-free tracker: one record in the habits collection (kind: 'sober') holds when she started (startDate plus
// clockMin, the time of day), the days a drink was logged (slips), the moment each was logged (slipAt) and optional
// day notes. It counts by itself: every day since the start is alcohol-free unless a drink was logged on it. Nothing
// has to be ticked. "I had a drink" puts the clock back to zero from that moment and keeps everything before it.
// Photos live in ./photos.ts under the kind 'sober'. (`log`, from the earlier tick-each-day version, is no longer read.)
import { addDays, diffDays, today, yearEnd, yearStart, zoned, zonedToUtc } from './dates';
import { create, list, update, action } from './store';
import type { Rec } from './schema';

/** Whole days from one date to a later one. */
export const daysFrom = (from: string, to: string) => diffDays(to, from);
export type DayStatus = 'af' | 'drank' | 'before' | 'future';
export const MILESTONES = [1, 3, 7, 14, 21, 30, 45, 60, 90, 100, 120, 150, 180, 200, 250, 300, 365];
export const soberHabit = (): Rec | undefined => list('habits').find((h) => h.kind === 'sober' && !h.archived);
const slipsOf = (h: Rec, from: string, to: string): string[] => [...new Set<string>((h.slips || []).filter((x: string) => x >= from && x <= to))].sort();

export function statusOf(h: Rec, date: string, d = today()): DayStatus {
  if (date > d) return 'future';
  if (h.startDate && date < h.startDate) return 'before';
  return (h.slips || []).includes(date) ? 'drank' : 'af';
}
export interface SoberStats { start: string; today: DayStatus; streak: number; best: number; afYear: number; drankYear: number; elapsedYear: number; yearDays: number; afTotal: number; since: number }
/** The calendar view of it: which dates were alcohol-free. Every date from the start to today counts unless a drink was logged on it. */
export function soberStats(h: Rec, d = today()): SoberStats {
  const start: string = h.startDate && h.startDate <= d ? h.startDate : d, drank = new Set(slipsOf(h, start, d));
  let streak = 0; for (let x = d; x >= start && !drank.has(x); x = addDays(x, -1)) streak++;
  let best = 0, run = 0; for (let x = start; x <= d; x = addDays(x, 1)) { run = drank.has(x) ? 0 : run + 1; if (run > best) best = run; }
  const ys = yearStart(d) > start ? yearStart(d) : start, ye = yearEnd(d), elapsedYear = daysFrom(ys, d) + 1, drankYear = [...drank].filter((x) => x >= ys).length, since = daysFrom(start, d) + 1;
  return { start, today: statusOf(h, d, d), streak, best, afYear: elapsedYear - drankYear, drankYear, elapsedYear, yearDays: daysFrom(ys, ye) + 1, afTotal: since - drank.size, since };
}
/** Mark a day as a drink day, or clear that. A drink logged for today is stamped with the moment, which is when the clock restarts. */
export function setDay(h: Rec, date: string, s: 'drank' | null) {
  const slips: string[] = (h.slips || []).filter((x: string) => x !== date), slipAt: Record<string, string> = { ...(h.slipAt || {}) }; delete slipAt[date];
  if (s === 'drank') { slips.push(date); if (date === today()) slipAt[date] = new Date().toISOString(); }
  update('habits', h.id, { slips: slips.sort(), slipAt }, { label: s === 'drank' ? (date === today() ? 'Logged a drink and reset the clock' : 'Logged a drink day') : 'Removed the drink day' });
}
/** "I had a drink": today becomes a drink day and the clock starts again from this moment. */
export const hadDrink = (h: Rec) => setDay(h, today(), 'drank');
export function setNote(h: Rec, date: string, text: string) {
  const notes = { ...(h.dayNotes || {}) }; if (text.trim()) notes[date] = text.trim(); else delete notes[date];
  update('habits', h.id, { dayNotes: notes }, { silent: true });
}
/** Start tracking from a date and time of day. Optionally adds a linked annual goal whose progress is the count of alcohol-free days. */
export function startSober(startDate: string, withGoal: boolean, min: number = CLOCK_DEFAULT): Rec {
  return action('Started alcohol-free tracking', () => {
    const h = create('habits', { title: 'Alcohol-free', cadence: 'daily', kind: 'sober', startDate, clockMin: min, slips: [], slipAt: {}, dayNotes: {} }, { silent: true });
    // the goal is for the current year: a start late last year counts from 1 January
    if (withGoal) { const d = today(), gs = startDate > yearStart(d) ? startDate : yearStart(d), ye = yearEnd(d); create('goals', { title: `Alcohol-free in ${d.slice(0, 4)}`, level: 'annual', category: 'personal', status: 'active', kind: 'measurable', measure: 'sober', unit: 'days', start: gs, targetDate: ye, startValue: 0, targetValue: daysFrom(gs, ye) + 1 }); }
    return h;
  });
}
/** Alcohol-free dates between two dates (for the linked goal). */
export const soberDays = (a: string, b: string) => { const h = soberHabit(); if (!h) return 0; const d = today(), from = a > h.startDate ? a : h.startDate, to = b < d ? b : d; return from > to ? 0 : daysFrom(from, to) + 1 - slipsOf(h, from, to).length; };

// ── the clock: days and hours, and money saved ───────────────────────────────
// The clock starts at a moment (start date + time of day) and adds a day every 24 hours from there, by itself.
// A drink logged with "I had a drink" restarts it from the moment of the tap. A drink day marked afterwards on the
// calendar has no time, so that whole date is taken out and the clock restarts at the midnight that ends it.
// Nothing already earned is wiped: the money counts every completed 24 hours alcohol-free since the start.
export const CLOCK_DEFAULT = 16 * 60;
const DAY = 86400000, HOUR = 3600000;
export const clockMin = (h: Rec): number => (typeof h.clockMin === 'number' && h.clockMin >= 0 && h.clockMin < 1440 ? h.clockMin : CLOCK_DEFAULT);
export type SpendPer = 'day' | 'week' | 'month';
export const SPEND_PER: [SpendPer, string][] = [['day', 'a day'], ['week', 'a week'], ['month', 'a month']];
/** What she used to spend, as dollars a day. Null until she has entered a figure: nothing is assumed. */
export function spendPerDay(h: Rec): number | null {
  const a = Number(h.spend?.amount); if (!h.spend || !isFinite(a) || a <= 0) return null;
  return h.spend.per === 'day' ? a : h.spend.per === 'month' ? (a * 12) / 365 : a / 7;
}
export interface SoberClock {
  /** false while the start is still ahead (a start time later today, or a drink day marked for today with no time). */
  running: boolean; startAt: Date; from: Date; reset: boolean; days: number; hours: number; minutes: number; totalHours: number;
  /** completed 24 hours alcohol-free since the start, across every run. Money is worked out from this. */
  daysAll: number; best: number; perDay: number | null; saved: number | null;
  next: number | null; nextAt: Date | null; turnsAt: Date;
}
export function soberClock(h: Rec, now: number = Date.now()): SoberClock {
  const z = zoned(now), start: string = h.startDate || z.date, startAt = zonedToUtc(start, clockMin(h)).getTime();
  const drinks = slipsOf(h, start, z.date).map((x) => { const at = Date.parse(h.slipAt?.[x] || ''); return isFinite(at) ? { end: at, restart: at } : { end: zonedToUtc(x, 0).getTime(), restart: zonedToUtc(addDays(x, 1), 0).getTime() }; })
    .filter((d) => d.restart > startAt).sort((a, b) => a.restart - b.restart);
  let from = startAt, daysAll = 0, best = 0;
  for (const d of drinks) { if (d.end > from) { const n = Math.floor((d.end - from) / DAY); daysAll += n; if (n > best) best = n; } if (d.restart > from) from = d.restart; }
  const running = now >= from, ms = running ? now - from : 0, days = Math.floor(ms / DAY);
  daysAll += days; if (days > best) best = days;
  const perDay = spendPerDay(h), next = MILESTONES.find((m) => m > days) ?? null;
  return { running, startAt: new Date(startAt), from: new Date(from), reset: from !== startAt, days, hours: Math.floor(ms / HOUR) % 24, minutes: Math.floor(ms / 60000), totalHours: Math.floor(ms / HOUR), daysAll, best, perDay,
    saved: perDay == null ? null : Math.round(perDay * daysAll * 100) / 100, next, nextAt: next ? new Date(from + next * DAY) : null, turnsAt: new Date(from + (days + 1) * DAY) };
}
/** Change when she started: the date and the time of day. */
export function setStart(h: Rec, date: string, min: number) { update('habits', h.id, { startDate: date, clockMin: Math.max(0, Math.min(1439, Math.round(min))) }, { label: 'Changed when you started' }); }
export function setSpend(h: Rec, amount: number | null, per: SpendPer) {
  update('habits', h.id, { spend: amount && amount > 0 ? { amount: Math.round(amount * 100) / 100, per } : null }, { label: amount ? 'Set what you used to spend' : 'Cleared the spend figure' });
}
