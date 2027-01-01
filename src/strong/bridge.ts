// Mirrors what happened in STRONG into LIFE's own workout records, so Today, the Planner, Goals and Reviews
// all see your training without you logging anything twice. One direction only: STRONG is the source.
//   • every finished STRONG workout → a "done" strength session
//   • every Garmin activity         → a "done" run / swim / ride / walk (a Garmin strength entry is skipped on a day
//                                     STRONG already has a workout, so one gym visit is not counted twice)
//   • every routine with a weekday  → a "planned" strength session on that weekday for the next two weeks, which
//                                     becomes the done one when you log it
// Records are keyed by a stable id derived from the STRONG row, so two devices mirroring the same data agree.
import { getDb } from './db/sqlite';
import { list, raw, create, update, quietly, nowIso } from '../lib/store';
import { addDays, dow, today } from '../lib/dates';
import type { Rec } from '../lib/schema';

const SINCE = '2026-01-01';
import { LEFT_RUNNING_S, garminType, sessionMinutes, stableId } from './bridge.pure';
export { garminType, stableId };
const mins = (iso: string) => { const m = /T(\d{2}):(\d{2})/.exec(iso || ''); return m ? +m[1] * 60 + +m[2] : null; };
const secsBetween = (a: string, b: string) => { const x = new Date(a).getTime(), y = new Date(b).getTime(); return Number.isFinite(x) && Number.isFinite(y) && y > x ? (y - x) / 1000 : 0; };

export interface Mirrored { ext: string; title: string; type: string; date: string; start: number | null; duration: number | null; distanceKm: number | null; avgHr: number | null; notes: string; completedAt: string }
/** What STRONG currently holds, in LIFE's shape. Pure read. */
export function readStrong(): Mirrored[] {
  const db = getDb(), out: Mirrored[] = [];
  const ws = db.prepare(`SELECT w.id, w.name, w.started_at, w.ended_at, w.notes,
      (SELECT COUNT(*) FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id WHERE we.workout_id = w.id AND s.completed = 1) AS sets,
      (SELECT COUNT(*) FROM workout_exercises we WHERE we.workout_id = w.id) AS exercises
    FROM workouts w WHERE w.ended_at IS NOT NULL AND w.started_at >= ? ORDER BY w.started_at`).all(SINCE);
  const liftDays = new Set<string>();
  for (const w of ws) {
    const date = String(w.started_at).slice(0, 10); liftDays.add(date);
    const d = secsBetween(w.started_at, w.ended_at), leftRunning = d > LEFT_RUNNING_S;
    out.push({ ext: `strong:${w.id}:${w.started_at}`, title: w.name || 'Workout', type: 'strength', date, start: mins(w.started_at), duration: sessionMinutes(d), distanceKm: null, avgHr: null,
      notes: [`${w.exercises} exercise${w.exercises === 1 ? '' : 's'}, ${w.sets} set${w.sets === 1 ? '' : 's'}`, leftRunning ? `The timer ran for ${Math.floor(d / 3600)}h ${Math.round((d % 3600) / 60)}m in Fitness, so it was probably left running; no duration is counted here` : '', w.notes].filter(Boolean).join('. '), completedAt: w.ended_at });
  }
  const acts = db.prepare('SELECT hash, activity_type, name, started_at, duration_s, distance_m, avg_hr FROM garmin_activities WHERE started_at >= ? ORDER BY started_at').all(SINCE);
  for (const a of acts) {
    const type = garminType(a.activity_type), date = String(a.started_at).slice(0, 10);
    if (type === 'strength' && liftDays.has(date)) continue;
    out.push({ ext: `garmin:${a.hash}`, title: a.name || String(a.activity_type || 'Activity').replace(/_/g, ' '), type, date, start: mins(a.started_at), duration: a.duration_s ? Math.max(1, Math.round(a.duration_s / 60)) : null,
      distanceKm: a.distance_m ? Math.round(a.distance_m / 10) / 100 : null, avgHr: a.avg_hr || null, notes: '', completedAt: a.started_at });
  }
  return out;
}
export interface Planned { ext: string; title: string; date: string }
/** Routines that have a weekday, laid out over the next `days` days (today included), skipping days already trained. */
export function readRoutinePlan(days = 14): Planned[] {
  const db = getDb(), out: Planned[] = [], t0 = today();
  const routines = db.prepare('SELECT id, name, day_of_week FROM templates WHERE archived = 0 AND day_of_week IS NOT NULL ORDER BY position, id').all();
  if (!routines.length) return out;
  const trained = new Set(db.prepare('SELECT substr(started_at, 1, 10) AS d FROM workouts WHERE ended_at IS NOT NULL AND started_at >= ?').all(t0).map((r) => String(r.d)));
  for (let i = 0; i < days; i++) { const d = addDays(t0, i); if (trained.has(d)) continue; for (const r of routines) if (Number(r.day_of_week) === dow(d)) out.push({ ext: `routine:${r.id}:${d}`, title: r.name, date: d }); }
  return out;
}
const FIELDS = ['title', 'type', 'date', 'start', 'duration', 'distanceKm', 'avgHr', 'notes'] as const;
// Records LIFE's earlier file importer made use ids like "garmin:2026-12-30T…"; the mirror leaves those alone.
const mine = (ext: string) => /^strong:/.test(ext) || /^garmin:[0-9a-f]+$/.test(ext);
const isRoutine = (ext: unknown) => typeof ext === 'string' && /^routine:/.test(ext);
/** Bring LIFE's workout records in line with STRONG. Returns how many records changed. */
export function mirrorToLife(items: Mirrored[] = readStrong(), plan: Planned[] = readRoutinePlan()): number {
  let n = 0;
  quietly(() => {
    const all = raw().db.workouts, byExt = new Map<string, Rec>(), seen = new Set<string>();
    for (const r of all) if (r.externalId && !r.deletedAt) byExt.set(r.externalId, r);
    for (const m of items) {
      seen.add(m.ext);
      const data: Record<string, unknown> = { title: m.title, type: m.type, date: m.date, start: m.start, duration: m.duration, distanceKm: m.distanceKm, avgHr: m.avgHr, notes: m.notes };
      const rec = byExt.get(m.ext);
      if (rec) {
        const patch: Record<string, unknown> = {};
        for (const k of FIELDS) if ((rec as any)[k] !== data[k]) patch[k] = data[k];
        if (rec.status !== 'done') patch.status = 'done';
        if (Object.keys(patch).length) { update('workouts', rec.id, patch, { silent: true }); n++; }
        continue;
      }
      // a session you had planned for that day becomes the done one, instead of a second entry
      const cands = list('workouts').filter((w) => w.status === 'planned' && (!w.externalId || isRoutine(w.externalId)) && w.date === m.date && w.type === m.type);
      const planned = cands.find((w) => w.title === m.title) || cands[0];
      if (planned) { byExt.delete(planned.externalId); update('workouts', planned.id, { ...data, title: planned.title || m.title, status: 'done', externalId: m.ext, completedAt: m.completedAt }, { silent: true }); n++; continue; }
      const id = stableId(m.ext), ghost = all.find((r) => r.id === id);
      if (ghost && !ghost.mirrorGone) continue; // you deleted this entry in LIFE yourself: it stays deleted
      if (ghost) update('workouts', id, { ...data, status: 'done', externalId: m.ext, completedAt: m.completedAt, deletedAt: null, mirrorGone: false }, { silent: true });
      else create('workouts', { id, ...data, status: 'done', externalId: m.ext, completedAt: m.completedAt }, { silent: true });
      n++;
    }
    // routines on their weekdays, as planned sessions
    const t0 = today();
    for (const p of plan) {
      seen.add(p.ext);
      const rec = byExt.get(p.ext);
      if (rec) { if (rec.title !== p.title && rec.status === 'planned') { update('workouts', rec.id, { title: p.title }, { silent: true }); n++; } continue; }
      const id = stableId(p.ext), ghost = all.find((r) => r.id === id);
      if (ghost && !(ghost.deletedAt && ghost.mirrorGone)) continue; // already used for the logged session, or removed by you
      if (ghost) update('workouts', id, { title: p.title, type: 'strength', status: 'planned', date: p.date, externalId: p.ext, deletedAt: null, mirrorGone: false }, { silent: true });
      else create('workouts', { id, title: p.title, type: 'strength', status: 'planned', date: p.date, externalId: p.ext }, { silent: true });
      n++;
    }
    // a workout deleted in STRONG disappears from the calendar too; so does an upcoming routine day that no longer applies
    for (const [ext, rec] of byExt) {
      if (seen.has(ext)) continue;
      if ((mine(ext) && rec.date >= SINCE) || (isRoutine(ext) && rec.status === 'planned' && rec.date >= t0)) { update('workouts', rec.id, { deletedAt: nowIso(), mirrorGone: true }, { silent: true }); n++; }
    }
  });
  return n;
}
