// Growth: one graph per exercise, so the change over time in every lift is visible at a glance.
// This screen is LIFE's addition to STRONG. It reads the same logged sets STRONG's own stats use
// (finished workouts, completed sets, warm-ups left out) and draws them with STRONG's chart component.
import { useEffect, useMemo, useState } from 'react';
import { getDb } from './db/sqlite';
import { e1rm } from './db/stats';
import { LineChart } from './components/charts';
import { Card, Seg, Empty, Button, TextInput } from './components/ui';
import { cx, cap, fmtDate, getUnits, kgOut, todayISO, MUSCLE_COLORS } from './util';

type Metric = 'top' | 'e1rm' | 'volume';
type Range = '90' | '365' | 'all';
type Kind = 'weight' | 'reps' | 'time';
interface Day { day: string; top: number; e1rm: number; volume: number; reps: number; hold: number; sets: number }
export interface Lift { id: number; name: string; muscle: string; kind: Kind; days: Day[] }

/** Every exercise that has finished, non-warm-up sets, with one point per training day. Pure read. */
export function readGrowth(): Lift[] {
  const rows = getDb().prepare(`
    SELECT we.exercise_id AS id, e.name, e.muscle, substr(w.started_at, 1, 10) AS day,
           CASE WHEN s.weight IS NULL THEN NULL ELSE s.weight * (1 + COALESCE(s.per_side, 0)) + COALESCE(s.base_weight, 0) END AS weight,
           s.reps, s.duration_s
    FROM sets s JOIN workout_exercises we ON we.id = s.workout_exercise_id JOIN workouts w ON w.id = we.workout_id JOIN exercises e ON e.id = we.exercise_id
    WHERE s.completed = 1 AND s.set_type != 'warmup' AND w.ended_at IS NOT NULL
    ORDER BY w.started_at ASC`).all();
  const by = new Map<number, { name: string; muscle: string; days: Map<string, Day>; w: number; r: number; t: number }>();
  for (const x of rows) {
    let L = by.get(x.id as number); if (!L) by.set(x.id as number, (L = { name: x.name as string, muscle: x.muscle as string, days: new Map(), w: 0, r: 0, t: 0 }));
    let d = L.days.get(x.day as string); if (!d) L.days.set(x.day as string, (d = { day: x.day as string, top: 0, e1rm: 0, volume: 0, reps: 0, hold: 0, sets: 0 }));
    const weight = x.weight as number | null, reps = x.reps as number | null, dur = x.duration_s as number | null;
    d.sets++;
    if (weight != null && weight > 0 && reps) { L.w++; d.top = Math.max(d.top, weight); d.e1rm = Math.max(d.e1rm, e1rm(weight, reps) || 0); d.volume += weight * reps; }
    if (reps) { L.r++; d.reps = Math.max(d.reps, reps); }
    if (dur) { L.t++; d.hold = Math.max(d.hold, dur); }
  }
  return [...by.entries()].map(([id, L]) => ({ id, name: L.name, muscle: L.muscle, kind: (L.w ? 'weight' : L.r ? 'reps' : 'time') as Kind, days: [...L.days.values()] }));
}
const valueOf = (l: Lift, d: Day, m: Metric) => (l.kind === 'weight' ? (m === 'top' ? d.top : m === 'e1rm' ? d.e1rm : d.volume) : l.kind === 'reps' ? d.reps : d.hold);
/** Points for one lift under the chosen measure and period (days with no value for that measure are left out). */
export function seriesOf(l: Lift, m: Metric, since: string | null): { day: string; v: number }[] {
  return l.days.filter((d) => !since || d.day >= since).map((d) => ({ day: d.day, v: valueOf(l, d, m) })).filter((p) => p.v > 0);
}
const fmtNum = (v: number) => (Math.abs(v) >= 1000 ? `${(v / 1000).toFixed(1)}k` : String(Math.round(v * 10) / 10));

export function Growth({ onNav }: { onNav: (r: string) => void }) {
  const [lifts, setLifts] = useState<Lift[] | null>(null), [metric, setMetric] = useState<Metric>('top'), [range, setRange] = useState<Range>('all'), [sort, setSort] = useState<'often' | 'gain' | 'recent'>('often'), [q, setQ] = useState('');
  useEffect(() => { try { setLifts(readGrowth()); } catch { setLifts([]); } }, []);
  const since = useMemo(() => { if (range === 'all') return null; const d = new Date(); d.setDate(d.getDate() - Number(range)); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; }, [range]);
  const view = useMemo(() => {
    const out = (lifts || []).map((l) => { const s = seriesOf(l, metric, since), first = s[0]?.v ?? 0, last = s[s.length - 1]?.v ?? 0; return { l, s, first, last, delta: last - first, pct: first ? (last - first) / first : 0, best: s.reduce((m, p) => Math.max(m, p.v), 0) }; })
      .filter((x) => x.s.length > 0 && (!q.trim() || x.l.name.toLowerCase().includes(q.trim().toLowerCase())));
    out.sort((a, b) => (sort === 'often' ? b.s.length - a.s.length : sort === 'gain' ? b.pct - a.pct : b.s[b.s.length - 1].day.localeCompare(a.s[a.s.length - 1].day)) || a.l.name.localeCompare(b.l.name));
    return out;
  }, [lifts, metric, since, sort, q]);
  if (!lifts) return null;
  if (lifts.length === 0) return <Empty icon="📈" title="No lifts logged yet" sub="Finish a workout and each exercise gets its own graph here, growing with every session." action={<Button onClick={() => onNav('')}>Go to Home</Button>} />;
  const up = view.filter((x) => x.s.length > 1 && x.delta > 0).length, flat = view.filter((x) => x.s.length > 1 && x.delta <= 0).length;
  return (
    <div className="px-4 pt-2 pb-6 space-y-4">
      <Seg value={metric} onChange={setMetric} options={[{ value: 'top', label: 'Heaviest' }, { value: 'e1rm', label: 'Est. 1RM' }, { value: 'volume', label: 'Volume' }]} />
      <div className="flex gap-2">
        <Seg className="grow" value={range} onChange={setRange} options={[{ value: '90', label: '3 months' }, { value: '365', label: 'Year' }, { value: 'all', label: 'All time' }]} />
      </div>
      <div className="flex gap-2 items-center">
        <TextInput value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find an exercise…" aria-label="Find an exercise" className="!py-2" />
        <select value={sort} onChange={(e) => setSort(e.target.value as typeof sort)} aria-label="Sort exercises" className="bg-surface2 border border-edge rounded-xl px-3 py-2 text-[13px] text-ink shrink-0">
          <option value="often">Most trained</option><option value="gain">Biggest gain</option><option value="recent">Most recent</option>
        </select>
      </div>
      <div className="text-[12.5px] text-mut">{view.length} exercise{view.length === 1 ? '' : 's'}{up + flat > 0 ? ` · ${up} up${flat ? `, ${flat} level or down` : ''} over this period` : ''}. {metric === 'top' ? 'Heaviest set each session, whole weight lifted.' : metric === 'e1rm' ? 'Best estimated one-rep max each session.' : 'Weight × reps added up each session.'}</div>
      {view.length === 0 && <div className="text-dim text-[13px] text-center py-8">Nothing logged in this period{q ? ' for that search' : ''}.</div>}
      {view.map(({ l, s, first, last, delta, pct, best }) => {
        const unit = l.kind === 'weight' ? ` ${getUnits()}` : l.kind === 'reps' ? ' reps' : ' s', conv = (v: number) => (l.kind === 'weight' ? (kgOut(v) as number) : v);
        const many = s.length > 1, good = delta > 0, days = many ? Math.round((new Date(s[s.length - 1].day).getTime() - new Date(s[0].day).getTime()) / 86400000) : 0;
        return (
          <Card key={l.id} className="p-4">
            <div className="flex items-start gap-3">
              <button className="min-w-0 grow text-left" onClick={() => onNav(`library/${l.id}`)} aria-label={`Open ${l.name}`}>
                <div className="text-[15px] font-semibold truncate"><span className="inline-block w-2 h-2 rounded-full mr-2 align-middle" style={{ background: MUSCLE_COLORS[l.muscle] || '#5b5b63' }} />{l.name}</div>
                <div className="text-[12px] text-mut mt-0.5">{cap(l.muscle || '')}{l.muscle ? ' · ' : ''}{s.length} session{s.length === 1 ? '' : 's'}{l.kind !== 'weight' ? ` · ${l.kind === 'reps' ? 'most reps in a set' : 'longest hold'}` : ''}</div>
              </button>
              <div className="text-right shrink-0">
                {many ? <div className={cx('text-[17px] font-bold tabular-nums', good ? 'text-good' : delta < 0 ? 'text-bad' : 'text-mut')}>{delta > 0 ? '+' : delta < 0 ? '−' : ''}{fmtNum(Math.abs(conv(delta)))}{unit}</div> : <div className="text-[17px] font-bold tabular-nums">{fmtNum(conv(last))}{unit}</div>}
                <div className="text-[11.5px] text-mut tabular-nums">{many ? `${delta >= 0 ? '+' : '−'}${Math.abs(Math.round(pct * 100))}% in ${days} day${days === 1 ? '' : 's'}` : 'first session'}</div>
              </div>
            </div>
            {many ? <>
              <div className="mt-2"><LineChart height={130} data={s.map((p) => ({ x: fmtDate(p.day), y: conv(p.v) }))} unit={unit} color={good ? '#2a9d76' : '#4b93f8'} /></div>
              <div className="flex justify-between text-[12px] text-mut tabular-nums"><span>Started {fmtNum(conv(first))}{unit}</span><span>Best {fmtNum(conv(best))}{unit}</span><span>Now {fmtNum(conv(last))}{unit}</span></div>
            </> : <div className="text-dim text-[12.5px] mt-2">Logged once{s[0].day === todayISO() ? ' today' : ` on ${fmtDate(s[0].day)}`}. Train it again and the line starts.</div>}
          </Card>
        );
      })}
    </div>
  );
}
