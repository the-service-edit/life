// The Fitness section: the STRONG workout app, running inside LIFE.
// Screens, components and the data engine under ./screens, ./components, ./db and ./lib are STRONG's own code
// (see ./UPSTREAM for the commit they were taken from). This file is the shell STRONG's App.tsx used to be:
// same header, same five tabs, same routes, same workout overlay. What LIFE adds is around the edges:
// sync between devices, the link to Today / Planner / Goals, and extra panes on a wide screen.
import React, { useEffect, useRef, useState } from 'react';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import { api, initData, type Settings } from './api';
import { setUnits, getUnits, cx, fmtDate, fmtTime, fmtWeight, inKg, todayISO } from './util';
import { Home } from './screens/Home';
import { Nutrition } from './screens/Nutrition';
import { History, WorkoutDetail } from './screens/History';
import { Routines } from './screens/Routines';
import { Library, ExerciseDetail } from './screens/Library';
import { Progress } from './screens/Progress';
import { Reports } from './screens/Reports';
import { Garmin, ActivityDetail } from './screens/Garmin';
import { Runs } from './screens/Runs';
import { Swims } from './screens/Swims';
import { Photos } from './screens/Photos';
import { TriathlonPink } from './screens/TriathlonPink';
import { SettingsScreen } from './screens/Settings';
import { WorkoutScreen } from './screens/Workout';
import { RestTimerBar } from './components/RestTimer';
import { Spinner, Card, Button, Seg, Sheet, Field, TextInput } from './components/ui';
import { showToast, ToastHost } from './components/Toast';
import { check, getStash, photoStore, prepare, quiet, resolve, setRemote, start, supabaseRemote, useCloud } from './cloud';
import { mirrorToLife } from './bridge';
import { Growth } from './Growth';
import { GarminFresh, saveJobAt } from './GarminFresh';
import { jobStamp } from './garminFresh.pure';
import type { SyncOutcome } from './lib/remoteSync';
import { client, useSync } from '../lib/sync';
import { nav as lifeNav, useApp } from '../lib/store';
import { useMobile } from '../ui/kit';

// ── start-up: once per page load ────────────────────────────────────────────
let boot: Promise<void> | null = null;
function bootData(): Promise<void> {
  return (boot ??= (async () => {
    setRemote(supabaseRemote(() => client() as any));
    await prepare();
    await quiet(() => initData({ wasmUrl, photoStore: photoStore() }));
    start();
  })());
}
const mirror = () => { try { mirrorToLife(); } catch { /* the calendar link must never get in the way of training */ } };

const WEIGH_KEY = 'life2027.strongWeighIn';
const weighOn = () => { try { return localStorage.getItem(WEIGH_KEY) !== '0'; } catch { return true; } };
const LOOK_KEY = 'life2027.strongLook';
type Look = 'life' | 'strong';
const readLook = (): Look => { try { return localStorage.getItem(LOOK_KEY) === 'strong' ? 'strong' : 'life'; } catch { return 'life'; } };

const TABS = [
  { key: '', label: 'Home', icon: '⌂' },
  { key: 'food', label: 'Food', icon: '🍽' },
  { key: 'routines', label: 'Routines', icon: '▦' },
  { key: 'progress', label: 'Progress', icon: '↗' },
  { key: 'growth', label: 'Growth', icon: '📈' }, // LIFE's addition: a graph per exercise
  { key: 'more', label: 'More', icon: '•••' },
];
const MORE = ['history', 'library', 'garmin', 'reports', 'settings', 'runs', 'swims', 'photos', 'tripink', 'activity'];
const TITLES: Record<string, string> = {
  '': 'STRONG', food: 'Nutrition', history: 'History', routines: 'Routines', progress: 'Progress', growth: 'Growth',
  library: 'Exercises', reports: 'Reports', garmin: 'Garmin', runs: 'Runs', swims: 'Swims',
  activity: 'Activity', photos: 'Progress photos', tripink: 'Triathlon Pink', settings: 'Settings', more: 'More',
};
const SIDE: { key: string; title: string }[] = [{ key: 'growth', title: 'Growth' }, { key: 'history', title: 'History' }, { key: 'progress', title: 'Progress' }, { key: 'reports', title: 'Reports' }];

function useWidth(): [(el: HTMLDivElement | null) => void, number] {
  const [el, setEl] = useState<HTMLDivElement | null>(null), [w, setW] = useState(0);
  useEffect(() => { if (!el) return; setW(el.clientWidth); if (typeof ResizeObserver === 'undefined') return; const ro = new ResizeObserver(() => setW(el.clientWidth)); ro.observe(el); return () => ro.disconnect(); }, [el]);
  return [setEl, w];
}

export default function StrongApp() {
  const app = useApp(), mob = useMobile(), cloud = useCloud(), sync = useSync();
  const route = app.path.replace(/^\/fitness\/?/, '');
  const nav = (r: string) => lifeNav('/fitness' + (r ? '/' + r : ''));
  const [bootInfo, setBoot] = useState<{ settings: Settings; muscles: string[]; equipment: string[] } | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [showWorkout, setShowWorkout] = useState(false);
  const [rev, setRev] = useState(0); // bumps when data changed underneath the screens
  const [weigh, setWeigh] = useState<{ last: { date: string; weight: number } | null } | null>(null);
  const [total, setTotal] = useState<number | null>(null); // finished workouts on this device; 0 means there is no history yet
  const [look, setLookState] = useState<Look>(readLook);
  const setLook = (l: Look) => { setLookState(l); try { localStorage.setItem(LOOK_KEY, l); } catch { /* not remembered */ } };
  const scroller = useRef<HTMLDivElement>(null), [wrap, width] = useWidth();

  // errors must never be silent (same rule as STRONG), but only while Fitness is on screen
  useEffect(() => {
    const rej = (e: PromiseRejectionEvent) => { showToast(e.reason?.message || String(e.reason || 'Something went wrong')); e.preventDefault(); };
    window.addEventListener('unhandledrejection', rej); return () => window.removeEventListener('unhandledrejection', rej);
  }, []);

  // open the database (again after another device's copy was applied)
  useEffect(() => {
    let live = true;
    bootData().then(() => api.bootstrap()).then((b) => {
      if (!live) return;
      setUnits(b.settings.units); setBoot(b);
      setActiveId(b.active_workout ? b.active_workout.id : null); if (!b.active_workout) setShowWorkout(false);
      setRev((x) => x + 1); mirror();
      api.stats.overview().then((o) => { if (live) setTotal(o.total_workouts); }).catch(() => {});
    }, (e) => { if (live) setFailed(String(e?.message || e)); });
    return () => { live = false; };
  }, [cloud.rev]);

  // Garmin pull. The result is kept so the freshness line can show a failed check instead of hiding it.
  const [gsync, setGsync] = useState<SyncOutcome | null>(null), gAt = useRef(0);
  async function checkGarmin(): Promise<SyncOutcome> {
    gAt.current = Date.now();
    // read the job's own "reached Garmin" stamp off the same response, without a second request
    let stamp: string | null = null;
    const spy: typeof fetch = async (...args) => { const res = await fetch(...args); try { if (res.ok) stamp = jobStamp(await res.clone().json()); } catch { /* not JSON: the sync itself reports that */ } return res; };
    const r = await quiet(() => api.garmin.sync.now(false, spy));
    if (stamp !== null && r.state !== 'error') saveJobAt(stamp);
    if (r.state === 'ok' && (r.activities > 0 || r.daily > 0)) { showToast(`Garmin: ${r.activities} new ${r.activities === 1 ? 'activity' : 'activities'}, ${r.daily} wellness days`, 'ok'); setRev((x) => x + 1); mirror(); }
    setGsync({ ...r });
    return r;
  }
  // once per visit: the same quiet background jobs STRONG runs on launch
  useEffect(() => {
    if (!bootInfo || navigator.onLine === false) return;
    checkGarmin().catch(() => {});
    quiet(() => api.backup.cloud.now()).catch(() => {});
  }, [!!bootInfo]);
  // an app left open on Fitness looks again when you come back to it, at most every five minutes
  useEffect(() => {
    if (!bootInfo) return;
    const back = () => { if (document.visibilityState === 'visible' && navigator.onLine !== false && Date.now() - gAt.current > 5 * 60_000) checkGarmin().catch(() => {}); };
    document.addEventListener('visibilitychange', back); window.addEventListener('focus', back);
    return () => { document.removeEventListener('visibilitychange', back); window.removeEventListener('focus', back); };
  }, [!!bootInfo]);

  useEffect(() => { if (sync.email) void check(); }, [sync.email]);                    // just signed in: compare with the server
  const base = route.split('/')[0];
  useEffect(() => { scroller.current?.scrollTo(0, 0); if (bootInfo) mirror(); }, [base]); // new screen starts at the top; edits made on the last one reach the calendar

  const frameCls = 'strong-frame main';
  const rootCls = cx('strong', mob ? 'strong-mobile' : 'strong-desk');
  if (failed) return (
    <div className={rootCls} data-look={look}><div className={frameCls}><div className="h-full flex items-center justify-center p-6 text-center">
      <div className="max-w-sm"><div className="text-[40px] mb-3">⚠️</div><div className="text-[17px] font-semibold mb-2">Fitness couldn't start</div>
        <div className="text-[13px] text-mut leading-relaxed">{failed}. Try closing and reopening the app. If this keeps happening, your browser may be blocking storage (private browsing mode?).</div></div>
    </div></div></div>
  );
  if (!bootInfo) return <div className={rootCls} data-look={look}><div className={frameCls}><div className="h-full flex items-center justify-center"><Spinner /></div></div></div>;

  const { muscles, equipment } = bootInfo;
  const seg = route.split('/');

  // Never silently orphan an in-progress workout: resume it instead of stacking a new one.
  function guardActive(): boolean { if (!activeId) return true; setShowWorkout(true); return false; }
  // LIFE: every workout opens with a weigh-in, unless today's weight is already logged or the prompt is switched off.
  async function askWeight() {
    if (!weighOn()) return;
    try { const all = await api.bodyweight.list(), t = todayISO(); if (all.some((b) => b.date === t)) return; setWeigh({ last: all.length ? all[all.length - 1] : null }); } catch { /* never block the workout */ }
  }
  async function startTemplate(id: number) { if (!guardActive()) return; const w = await api.templates.start(id); setActiveId(w.id); setShowWorkout(true); void askWeight(); }
  async function startBlank() { if (!guardActive()) return; const w = await api.workouts.create(); setActiveId(w.id); setShowWorkout(true); void askWeight(); }
  function workoutDone() {
    setActiveId(null); setShowWorkout(false);
    quiet(() => api.backup.cloud.now(true)).catch(() => {}); // safeguard the just-finished session
    setRev((x) => x + 1); mirror(); void check();
    api.stats.overview().then((o) => setTotal(o.total_workouts)).catch(() => {});
    nav(''); // refresh home
  }
  const resumeDuplicate = () => { api.workouts.active().then((w) => { if (w) { setActiveId(w.id); setShowWorkout(true); } }); };
  const title = TITLES[base] ?? 'STRONG';
  const panes = mob ? 0 : Math.max(0, Math.min(3, Math.floor((width - 540) / 430))); // side panes skip whatever the main column is showing
  const dot = cloud.status === 'conflict' || cloud.status === 'error' ? 'bg-bad' : cloud.status === 'off' ? 'bg-dim' : cloud.dirty || cloud.status === 'working' ? 'bg-protein' : 'bg-good';
  const dotLabel = cloud.status === 'off' ? 'Only on this device' : cloud.status === 'conflict' ? 'Needs your choice' : cloud.status === 'error' ? 'Sync problem' : cloud.dirty || cloud.status === 'working' ? 'Saving to your other devices' : 'Same on all your devices';

  return (
    <div className={rootCls} data-look={look} ref={wrap}>
      <div className={frameCls}>
        <div className="strong-scroll" ref={scroller}>
          <div className="min-h-full max-w-lg mx-auto pb-[calc(env(safe-area-inset-bottom)+84px)]">
            {/* header */}
            <header className="sticky top-0 z-30 bg-bg/85 backdrop-blur border-b border-edge/60 px-4 pt-[calc(env(safe-area-inset-top)+14px)] pb-3 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                {mob && <button onClick={() => lifeNav('/today')} aria-label="Back to LIFE" className="h-11 -my-1 flex items-center shrink-0"><span className="h-9 pl-2 pr-3 rounded-full bg-surface border border-edge text-mut text-[13px] font-medium flex items-center gap-1"><span className="text-[17px] leading-none -mt-px">‹</span>LIFE</span></button>}
                <h1 className="text-[21px] font-bold tracking-tight truncate">{base === '' ? <><span className="text-accent">STR</span>ONG</> : title}</h1>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button onClick={() => nav('settings')} title={dotLabel} aria-label={dotLabel} className="w-11 h-11 -my-1 -mr-1 flex items-center justify-center"><span className={cx('w-2.5 h-2.5 rounded-full', dot)} /></button>
                {base === '' && <button onClick={() => nav('settings')} aria-label="Settings" className="w-9 h-9 rounded-full bg-surface border border-edge text-mut flex items-center justify-center">⚙</button>}
              </div>
            </header>

            {cloud.status === 'conflict' && <ConflictCard />}
            {total === 0 && (base === '' || base === 'history' || base === 'growth') && (
              <div className="px-4 pt-3">
                <Card className="p-4 border-accent/50">
                  <div className="text-[15px] font-semibold">Bring your STRONG history across</div>
                  <p className="text-[12.5px] text-mut leading-relaxed mt-1 mb-3">In your old STRONG app: More → Settings → Export backup. Then choose that <span className="font-medium">ironlog-backup</span> file here. Routines, history, PRs, bodyweight and photos all come with it.</p>
                  <ImportBackup label="Import my STRONG backup" askFirst={false} />
                </Card>
              </div>
            )}

            {(base === '' || base === 'garmin' || base === 'runs' || base === 'swims') && <GarminFresh outcome={gsync} onCheck={checkGarmin} refresh={`${rev}:${base}`} />}

            {/* routes */}
            <div key={rev}>
              {base === '' && <Home onStartTemplate={startTemplate} onStartBlank={startBlank} activeId={activeId} onResume={() => setShowWorkout(true)} onNav={nav} />}
              {base === 'food' && <Nutrition onNav={nav} />}
              {base === 'history' && !seg[1] && <History onNav={nav} onDuplicated={resumeDuplicate} />}
              {base === 'history' && seg[1] && <WorkoutDetail id={Number(seg[1])} onNav={nav} onDuplicated={resumeDuplicate} />}
              {base === 'routines' && <Routines muscles={muscles} equipment={equipment} onStart={startTemplate} />}
              {base === 'library' && !seg[1] && <Library muscles={muscles} equipment={equipment} onNav={nav} />}
              {base === 'library' && seg[1] && <ExerciseDetail id={Number(seg[1])} onNav={nav} muscles={muscles} equipment={equipment} />}
              {base === 'progress' && <Progress onNav={nav} />}
              {base === 'growth' && <Growth onNav={nav} />}
              {base === 'reports' && <Reports onNav={nav} />}
              {base === 'garmin' && <Garmin onNav={nav} />}
              {base === 'activity' && seg[1] && <ActivityDetail id={Number(seg[1])} onNav={nav} />}
              {base === 'runs' && <Runs onNav={nav} />}
              {base === 'swims' && <Swims onNav={nav} />}
              {base === 'photos' && <Photos />}
              {base === 'tripink' && <TriathlonPink />}
              {base === 'settings' && <><LifeCard look={look} setLook={setLook} signedIn={!!sync.email} /><SettingsScreen settings={bootInfo.settings} onChange={(s) => setBoot({ ...bootInfo, settings: s })} /></>}
              {base === 'more' && <More onNav={nav} />}
            </div>
          </div>
        </div>

        {/* resume pill */}
        {activeId && !showWorkout && (
          <button onClick={() => setShowWorkout(true)}
            className="fixed left-4 right-4 bottom-[calc(env(safe-area-inset-bottom)+76px)] z-40 max-w-lg mx-auto bg-accent text-white font-semibold rounded-2xl py-3 text-[14px] shadow-xl shadow-black/50 animate-slideup">
            ● Workout in progress — tap to resume
          </button>
        )}

        {/* tab bar */}
        <nav className="fixed bottom-0 left-0 right-0 z-30 bg-bg/90 backdrop-blur border-t border-edge">
          <div className="max-w-lg mx-auto flex pb-[env(safe-area-inset-bottom)]">
            {TABS.map((t) => {
              const active = base === t.key || (t.key === 'more' && MORE.includes(base));
              return (
                <button key={t.key} onClick={() => nav(t.key)} className={cx('flex-1 pt-2.5 pb-2 flex flex-col items-center gap-0.5 transition-colors', active ? 'text-accent' : 'text-dim')}>
                  <span className="text-[19px] leading-none">{t.icon}</span>
                  <span className="text-[10px] font-medium">{t.label}</span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* active workout overlay */}
        {showWorkout && activeId && <WorkoutScreen workoutId={activeId} onDone={workoutDone} onMinimize={() => setShowWorkout(false)} muscles={muscles} equipment={equipment} />}
        <RestTimerBar />
        {weigh && <WeighIn last={weigh.last} onClose={(saved) => { setWeigh(null); if (saved) setRev((x) => x + 1); }} />}
        <ToastHost />
      </div>

      {/* wide screens: more of STRONG at once */}
      {panes > 0 && (
        <div className="strong-side">
          {SIDE.filter((p) => p.key !== base).slice(0, panes).map((p) => (
            <div key={p.key} className="strong-frame">
              <div className="strong-scroll">
                <div className="max-w-xl mx-auto pb-10">
                  <div className="sticky top-0 z-20 bg-bg/85 backdrop-blur border-b border-edge/60 px-4 pt-[14px] pb-3"><h2 className="text-[17px] font-bold tracking-tight">{p.title}</h2></div>
                  <div key={rev + ':' + base}>
                    {p.key === 'growth' && <Growth onNav={nav} />}
                    {p.key === 'history' && <History onNav={nav} onDuplicated={resumeDuplicate} />}
                    {p.key === 'progress' && <Progress onNav={nav} />}
                    {p.key === 'reports' && <Reports onNav={nav} />}
                  </div>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function More({ onNav }: { onNav: (r: string) => void }) {
  const items = [
    { key: 'tripink', icon: '🏅', label: 'Triathlon Pink', sub: 'Your 16-week plan to the Perth Long — tick off each week' },
    { key: 'history', icon: '☰', label: 'Workout history', sub: 'Every logged session, PRs, and details' },
    { key: 'library', icon: '🏋️', label: 'Exercise library', sub: 'Browse, search, and add custom exercises' },
    { key: 'photos', icon: '📸', label: 'Progress photos', sub: 'Weekly shots, side-by-side compare' },
    { key: 'runs', icon: '🏃', label: 'Runs', sub: 'Distance, pace, and weekly mileage from Garmin' },
    { key: 'swims', icon: '🏊', label: 'Swims', sub: 'Distance, pace per 100 m, and weekly volume from Garmin' },
    { key: 'reports', icon: '📊', label: 'Weekly & monthly reports', sub: 'Volume, PRs, muscle balance, recovery' },
    { key: 'garmin', icon: '⌚', label: 'Garmin import', sub: 'Import activities and wellness data' },
    { key: 'settings', icon: '⚙️', label: 'Settings', sub: 'Units, rest timer, backup, data' },
  ];
  return (
    <div className="px-4 pt-2 space-y-2">
      {items.map((i) => (
        <button key={i.key} onClick={() => onNav(i.key)} className="w-full bg-surface border border-edge rounded-2xl px-4 py-3.5 flex items-center gap-3.5 text-left active:bg-surface2">
          <span className="text-2xl">{i.icon}</span>
          <span className="grow"><span className="block text-[15px] font-semibold">{i.label}</span><span className="block text-[12px] text-mut">{i.sub}</span></span>
          <span className="text-dim">›</span>
        </button>
      ))}
    </div>
  );
}

// ── what LIFE adds ──────────────────────────────────────────────────────────
function ConflictCard() {
  const cloud = useCloud(), [busy, setBusy] = useState(false), c = cloud.conflict;
  const go = async (which: 'mine' | 'theirs') => { setBusy(true); try { await resolve(which); } finally { setBusy(false); } };
  return (
    <div className="px-4 pt-3">
      <Card className="p-4 border-bad/50">
        <div className="text-[15px] font-semibold">Two devices changed your training data</div>
        <p className="text-[12.5px] text-mut leading-relaxed mt-1 mb-3">
          This device has changes that were never sent, and {c?.device ? `your ${c.device}` : 'another device'} saved a newer copy{c?.updated_at ? ` on ${fmtDate(c.updated_at)} at ${fmtTime(c.updated_at)}` : ''}.
          Nothing has been overwritten. Choose which copy to keep; the other is set aside in Settings so it can be restored.
        </p>
        <div className="flex gap-2 flex-wrap">
          <Button small disabled={busy} onClick={() => go('mine')}>Keep this device's</Button>
          <Button small kind="ghost" disabled={busy} onClick={() => go('theirs')}>Use the other device's</Button>
        </div>
        {cloud.error && <div className="text-[12.5px] text-bad mt-2">{cloud.error}</div>}
      </Card>
    </div>
  );
}

// One button that takes a STRONG backup file. No file-type filter: iPhone greys out types it does not recognise.
function ImportBackup({ label, askFirst, small }: { label: string; askFirst: boolean; small?: boolean }) {
  const ref = useRef<HTMLInputElement>(null), [busy, setBusy] = useState(false);
  const run = async (f: File | undefined) => {
    if (ref.current) ref.current.value = ''; if (!f) return;
    if (askFirst && !window.confirm('Importing a backup REPLACES all current Fitness data on this device. Continue?')) return;
    setBusy(true);
    try { await api.backup.import(f); showToast('Backup imported', 'ok'); void check(); setTimeout(() => location.reload(), 900); }
    catch (e: any) { showToast(/not a database|Not a STRONG/i.test(e?.message || '') ? 'That file is not a STRONG backup. Choose the file named ironlog-backup…' : e?.message || 'Import failed'); setBusy(false); }
  };
  return <><Button small={small} disabled={busy} onClick={() => ref.current?.click()}>{busy ? 'Importing…' : label}</Button><input ref={ref} type="file" aria-label="STRONG backup file" className="hidden" onChange={(e) => run(e.target.files?.[0])} /></>;
}

function WeighIn({ last, onClose }: { last: { date: string; weight: number } | null; onClose: (saved: boolean) => void }) {
  const [v, setV] = useState(''), [busy, setBusy] = useState(false), n = Number(v.replace(',', '.'));
  const save = async () => { setBusy(true); try { await api.bodyweight.add(todayISO(), inKg(n) as number); showToast(`Weight logged: ${fmtWeight(inKg(n))}`, 'ok'); onClose(true); } catch (e: any) { showToast(e?.message || 'Enter a valid weight'); setBusy(false); } };
  return (
    <Sheet open onClose={() => onClose(false)} title="Weigh in">
      <p className="text-[13px] text-mut mb-4">Your weight before this workout.{last ? ` Last time: ${fmtWeight(last.weight)} on ${fmtDate(last.date)}.` : ''}</p>
      <Field label={`Bodyweight (${getUnits()})`}>
        <TextInput autoFocus inputMode="decimal" value={v} onChange={(e) => setV(e.target.value)} placeholder={last ? fmtWeight(last.weight, false) : '0.0'} onKeyDown={(e) => { if (e.key === 'Enter' && n > 0) void save(); }} />
      </Field>
      <Button className="w-full" disabled={busy || !(n > 0)} onClick={save}>Save and start</Button>
      <button onClick={() => onClose(false)} className="w-full mt-3 text-mut text-[14px] font-medium py-2 active:opacity-60">Skip today</button>
      <p className="text-[12px] text-dim mt-3 text-center">Shows on Progress → Bodyweight. Turn this prompt off in Settings.</p>
    </Sheet>
  );
}

function LifeCard({ look, setLook, signedIn }: { look: Look; setLook: (l: Look) => void; signedIn: boolean }) {
  const cloud = useCloud(), [stashed, setStashed] = useState<{ bytes: Uint8Array; from: string; at: string } | null>(null), [weighAsk, setWeighAsk] = useState(weighOn);
  useEffect(() => { getStash().then(setStashed).catch(() => {}); }, [cloud.status]);
  const line = !signedIn ? 'Your training data is only on this device. Sign in to LIFE to keep your Mac and iPhone the same.'
    : cloud.status === 'conflict' ? 'Two devices changed your data. Choose which copy to keep at the top of the Home tab.'
    : cloud.status === 'error' ? `Could not reach the server: ${cloud.error}. Your data is safe on this device and will be sent when the connection is back.`
    : cloud.dirty ? 'Changes on this device are waiting to be sent.'
    : cloud.last ? `Same on all your devices. Last checked ${fmtDate(cloud.last)} at ${fmtTime(cloud.last)}.` : 'Connected. Nothing to send yet.';
  const saveStash = () => { if (!stashed) return; const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([stashed.bytes as BlobPart], { type: 'application/octet-stream' })); a.download = `strong-set-aside-${stashed.at.slice(0, 10)}.db`; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000); };
  return (
    <div className="px-4 pt-2 space-y-4">
      <Card className="p-4">
        <div className="text-[14px] font-semibold mb-1">Inside LIFE {signedIn && cloud.status !== 'conflict' && cloud.status !== 'error' && <span className="text-good text-[12px] font-medium">· syncing</span>}</div>
        <p className="text-[12.5px] text-mut leading-relaxed mb-3">{line}{cloud.photosWaiting > 0 ? ` ${cloud.photosWaiting} progress photo${cloud.photosWaiting === 1 ? '' : 's'} still uploading.` : ''}</p>
        <div className="flex gap-2 flex-wrap">
          {signedIn ? <Button small kind="ghost" onClick={() => { void check(); }}>Check now</Button> : <Button small onClick={() => lifeNav('/settings')}>Sign in</Button>}
          {stashed && <Button small kind="ghost" onClick={saveStash}>Save the copy set aside ({stashed.from}, {fmtDate(stashed.at)})</Button>}
        </div>
        <p className="text-[12.5px] text-mut leading-relaxed mt-3">Finished workouts and Garmin activities show on LIFE's Today, Planner and Goals automatically.</p>
      </Card>
      <Card className="p-4">
        <div className="text-[14px] font-semibold mb-1">Move your STRONG history in</div>
        <p className="text-[12.5px] text-mut leading-relaxed mb-3">In your old STRONG app: More → Settings → Export backup. Then choose that ironlog-backup file here. It replaces what is in Fitness on this device.</p>
        <ImportBackup label="Import my STRONG backup" askFirst small />
      </Card>
      <Card className="p-4">
        <div className="text-[14px] font-semibold mb-1">Weigh-in</div>
        <p className="text-[12.5px] text-mut leading-relaxed mb-2">Ask for your bodyweight when a workout starts (once a day).</p>
        <Seg value={weighAsk ? 'on' : 'off'} onChange={(x) => { try { localStorage.setItem(WEIGH_KEY, x === 'on' ? '1' : '0'); } catch { /* not remembered */ } setWeighAsk(x === 'on'); }} options={[{ value: 'on', label: 'Ask each workout' }, { value: 'off', label: 'Off' }]} />
      </Card>
      <Card className="p-4">
        <div className="text-[14px] font-semibold mb-2">Colours</div>
        <Seg value={look} onChange={setLook} options={[{ value: 'life', label: 'Match LIFE' }, { value: 'strong', label: 'Original STRONG' }]} />
      </Card>
    </div>
  );
}
