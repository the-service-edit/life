// Alcohol-free tracker: one record in the habits collection (kind: 'sober') holds the start date, the days marked
// alcohol-free (log), the days a drink was logged (slips) and optional day notes. Nothing is assumed: a day counts
// only when it was marked. Photos live in ./photos.ts under the kind 'sober'.
import { addDays, diffDays, inRange, today, yearEnd, yearStart } from './dates';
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
