// Period tracker. One small record per logged day (habits collection, kind 'cycle-day'). The record id is derived from
// the date, so the same day logged on two devices merges into one record instead of duplicating. One more record
// (kind 'cycle') holds the tracker's settings. Every record is marked archived so it never appears in the habit lists.
// Nothing here is sent anywhere except the owner's own database. Predictions are arithmetic on logged dates only.
import { addDays, diffDays, today } from './dates';
import { action, create, list, nowIso, raw, update, version } from './store';
import { stableId } from '../strong/bridge.pure';
import type { Rec } from './schema';

export type Flow = 'spotting' | 'light' | 'medium' | 'heavy';
export const FLOWS: [Flow, string][] = [['spotting', 'Spotting'], ['light', 'Light'], ['medium', 'Medium'], ['heavy', 'Heavy']];
export const SYMPTOMS = ['Cramps', 'Headache', 'Bloating', 'Tender breasts', 'Backache', 'Acne', 'Cravings', 'Nausea', 'Poor sleep', 'Low energy', 'High energy', 'Low mood', 'Irritable', 'Anxious'] as const;
export interface CycleDay { date: string; flow: Flow | null; symptoms: string[]; note: string }
export interface CycleCfg { started: boolean; typicalCycle: number | null; typicalPeriod: number | null; showToday: boolean; showPlanner: boolean; showFertile: boolean }
export interface Period { start: string; end: string; days: number }
export interface CycleRow extends Period { length: number | null; counted: boolean }
export type Phase = 'period' | 'follicular' | 'fertile' | 'luteal' | 'late' | null;
type From = 'logged' | 'set' | 'assumed';
export interface CycleStats {
  has: boolean; periods: Period[]; rows: CycleRow[]; last: Period | null;
  cycleLen: number; cycleFrom: From; cycleN: number; cycleMin: number | null; cycleMax: number | null;
  periodLen: number; periodFrom: From;
  cycleDay: number | null; bleeding: boolean; phase: Phase; stale: boolean;
  next: string | null; nextLo: string | null; nextHi: string | null; until: number | null;
  ovulation: string | null; fertile: [string, string] | null;
  predicted: Set<string>; fertileDays: Set<string>; ovulationDays: Set<string>;
}

const DAY = 'cycle-day', CFG = 'cycle';
export const ASSUMED_CYCLE = 28, ASSUMED_PERIOD = 5, MIN_COUNTED = 15, MAX_COUNTED = 45, GAP = 3, AHEAD = 4;
export const isBleed = (f?: string | null): boolean => f === 'light' || f === 'medium' || f === 'heavy';
const dayId = (date: string) => stableId('cycle:' + date), cfgId = stableId('cycle:settings');
const isDate = (s: unknown): s is string => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
const median = (xs: number[]) => { const s = [...xs].sort((a, b) => a - b), m = s.length >> 1; return s.length % 2 ? s[m] : Math.round((s[m - 1] + s[m]) / 2); };
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n));
const intIn = (v: unknown, lo: number, hi: number): number | null => { const n = Math.round(Number(v)); return v != null && v !== '' && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };

// ── reads ───────────────────────────────────────────────────────────────────
const toDay = (h: Rec): CycleDay => ({ date: h.date, flow: FLOWS.some(([f]) => f === h.flow) ? h.flow : null, symptoms: Array.isArray(h.symptoms) ? h.symptoms.filter((x: unknown) => typeof x === 'string') : [], note: typeof h.note === 'string' ? h.note : '' });
let memoDays: { v: number; days: CycleDay[]; by: Map<string, CycleDay> } | null = null;
function read() {
  if (memoDays && memoDays.v === version()) return memoDays;
  const days = list('habits').filter((h) => h.kind === DAY && isDate(h.date)).map(toDay).filter((x) => x.flow || x.symptoms.length || x.note).sort((a, b) => a.date.localeCompare(b.date));
  return (memoDays = { v: version(), days, by: new Map(days.map((x) => [x.date, x])) });
}
/** Every day with something logged, oldest first. */
export const cycleDays = (): CycleDay[] => read().days;
export const cycleDay = (date: string): CycleDay | undefined => read().by.get(date);
export function cycleCfg(): CycleCfg {
  const r = list('habits').find((h) => h.kind === CFG);
  return { started: !!r, typicalCycle: intIn(r?.typicalCycle, 15, 60), typicalPeriod: intIn(r?.typicalPeriod, 1, 14), showToday: r?.showToday !== false, showPlanner: r?.showPlanner !== false, showFertile: r?.showFertile !== false };
}

// ── the arithmetic (pure: takes the logged days, returns everything shown) ────
/** Bleeding days grouped into periods. Days up to GAP apart (two unmarked days between) belong to the same period. Spotting alone is not a period. */
export function periodsOf(days: CycleDay[]): Period[] {
  const out: Period[] = [];
  for (const x of days) {
    if (!isBleed(x.flow)) continue;
    const p = out[out.length - 1];
    if (p && diffDays(x.date, p.end) <= GAP) { p.end = x.date; p.days = diffDays(p.end, p.start) + 1; } else out.push({ start: x.date, end: x.date, days: 1 });
  }
  return out;
}
export function cycleStats(days: CycleDay[], cfg: Pick<CycleCfg, 'typicalCycle' | 'typicalPeriod'> = { typicalCycle: null, typicalPeriod: null }, d = today()): CycleStats {
  const periods = periodsOf(days.filter((x) => x.date <= d)), last = periods[periods.length - 1] || null;
  const rows: CycleRow[] = periods.map((p, i) => { const nx = periods[i + 1], length = nx ? diffDays(nx.start, p.start) : null; return { ...p, length, counted: length != null && length >= MIN_COUNTED && length <= MAX_COUNTED }; });
  // cycle length: your own history once two full cycles are logged; before that your own number if you gave one, then the single cycle you have, then an assumption
  // a gap over 45 days usually means a period was not logged, so it is shown but kept out of the usual length
  const lens = rows.filter((r) => r.counted).map((r) => r.length as number).slice(-6);
  const [cycleLen, cycleFrom]: [number, From] = lens.length >= 2 ? [median(lens), 'logged'] : cfg.typicalCycle ? [cfg.typicalCycle, 'set'] : lens.length ? [lens[0], 'logged'] : [ASSUMED_CYCLE, 'assumed'];
  // period length: only periods that have finished (nothing logged for GAP days after them)
  const done = periods.filter((p) => diffDays(d, p.end) > GAP).map((p) => p.days).slice(-6);
  const [periodLen, periodFrom]: [number, From] = done.length >= 2 ? [median(done), 'logged'] : cfg.typicalPeriod ? [cfg.typicalPeriod, 'set'] : done.length ? [done[0], 'logged'] : [ASSUMED_PERIOD, 'assumed'];
  const base: CycleStats = { has: !!last, periods, rows, last, cycleLen, cycleFrom, cycleN: lens.length, cycleMin: lens.length ? Math.min(...lens) : null, cycleMax: lens.length ? Math.max(...lens) : null, periodLen, periodFrom,
    cycleDay: null, bleeding: false, phase: null, stale: false, next: null, nextLo: null, nextHi: null, until: null, ovulation: null, fertile: null, predicted: new Set(), fertileDays: new Set(), ovulationDays: new Set() };
  if (!last) return base;
  const bleeding = isBleed(days.find((x) => x.date === d)?.flow), next = addDays(last.start, cycleLen), until = diffDays(next, d);
  const spread = cycleFrom === 'assumed' ? 3 : lens.length >= 3 ? clamp(Math.round((Math.max(...lens) - Math.min(...lens)) / 2), 1, 5) : 2;
  // more than a whole cycle overdue: the dates are too old to predict from
  const stale = until < -cycleLen;
  const s: CycleStats = { ...base, cycleDay: diffDays(d, last.start) + 1, bleeding, stale, next, nextLo: addDays(next, -spread), nextHi: addDays(next, spread), until };
  if (stale) return { ...s, phase: bleeding ? 'period' : null };
  const canOv = cycleLen >= 21;
  for (let k = 1; k <= AHEAD; k++) {
    const st = addDays(last.start, k * cycleLen);
    for (let i = 0; i < periodLen; i++) { const x = addDays(st, i); if (x >= d && !isBleed(days.find((y) => y.date === x)?.flow)) s.predicted.add(x); }
    if (canOv) { const ov = addDays(st, -14); s.ovulationDays.add(ov); for (let i = -5; i <= 1; i++) s.fertileDays.add(addDays(ov, i)); }
  }
  if (canOv) { s.ovulation = addDays(next, -14); s.fertile = [addDays(s.ovulation, -5), addDays(s.ovulation, 1)]; }
  s.phase = bleeding ? 'period' : until < 0 ? 'late' : !s.fertile ? null : d < s.fertile[0] ? 'follicular' : d <= s.fertile[1] ? 'fertile' : 'luteal';
  return s;
}
let memoStats: { k: string; s: CycleStats } | null = null;
/** Stats for the logged data, cached until the data or the day changes. */
export function cycleNow(): CycleStats {
  const k = version() + ':' + today(); if (memoStats?.k === k) return memoStats.s;
  const c = cycleCfg(); return (memoStats = { k, s: cycleStats(cycleDays(), c) }).s;
}
/** The period start on or before a date, for "day N of the cycle" on any day. */
export const cycleDayNo = (s: CycleStats, date: string): number | null => { let st: string | null = null; for (const p of s.periods) if (p.start <= date) st = p.start; return st ? diffDays(date, st) + 1 : null; };

// ── writes ──────────────────────────────────────────────────────────────────
function upsert(id: string, base: Partial<Rec>, patch: Partial<Rec>, label: string) {
  const ex = raw().db.habits.find((r) => r.id === id);
  if (ex) update('habits', id, { ...patch, deletedAt: null }, { label, silent: true }); else create('habits', { id, ...base, ...patch }, { silent: true });
}
export function setCycleCfg(patch: Partial<Omit<CycleCfg, 'started'>>) {
  action('Changed cycle settings', () => upsert(cfgId, { title: 'Cycle', cadence: 'daily', kind: CFG, archived: true }, patch, 'Changed cycle settings'));
}
/** Log or change one day. Future days cannot be logged. */
export function logDay(date: string, patch: Partial<Omit<CycleDay, 'date'>>, label = 'Logged cycle day') {
  if (!isDate(date) || date > today()) return;
  const cur = cycleDay(date), next = { flow: cur?.flow ?? null, symptoms: cur?.symptoms ?? [], note: cur?.note ?? '', ...patch };
  action(label, () => { if (!cycleCfg().started) upsert(cfgId, { title: 'Cycle', cadence: 'daily', kind: CFG, archived: true }, {}, label); upsert(dayId(date), { title: 'Cycle day', cadence: 'daily', kind: DAY, archived: true, date }, next, label); });
}
export const toggleSymptom = (date: string, sym: string) => { const cur = cycleDay(date)?.symptoms || []; logDay(date, { symptoms: cur.includes(sym) ? cur.filter((x) => x !== sym) : [...cur, sym] }, 'Changed symptoms'); };
/** Fill in a past period in one step: the same flow on each day, never past today. Returns the days written. */
export function addPeriod(start: string, len: number, flow: Flow = 'medium'): number {
  const d = today(), n = clamp(Math.round(len) || 1, 1, 14); let done = 0;
  action('Added a period', () => { for (let i = 0; i < n; i++) { const x = addDays(start, i); if (x > d) break; logDay(x, { flow: isBleed(flow) ? flow : 'medium' }, 'Added a period'); done++; } });
  return done;
}
/** Remove everything the tracker holds. The content is blanked before the records are deleted, so the online copies hold nothing either. */
export function eraseCycle(): number {
  const all = raw().db.habits.filter((h) => (h.kind === DAY || h.kind === CFG) && !h.deletedAt);
  action('Erased cycle data', () => { for (const h of all) update('habits', h.id, { flow: null, symptoms: [], note: '', typicalCycle: null, typicalPeriod: null, deletedAt: nowIso() }, { label: 'Erased cycle data', silent: true }); });
  return all.filter((h) => h.kind === DAY).length;
}
