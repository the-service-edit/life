// Fitness is the STRONG workout app (src/strong). It loads on demand so the rest of LIFE stays light.
import { lazy, Suspense } from 'react';
import { action, closeRec, create, nav, nowIso, openRec, toastUndo, update } from '../lib/store';
import { today } from '../lib/dates';
import type { Rec } from '../lib/schema';
import { setWorkoutDone } from '../lib/logic';
import { Icon } from '../ui/kit';
import { extras } from '../ui/shell';

const Strong = lazy(() => import('../strong/StrongApp'));

// Training you plan by hand (a run, a swim) is a workout record, not an event: it is in the fitness colour, can be ticked
// done, counts towards the week's sessions, and the matching Garmin or Fitness session takes its place when it arrives.
export const WORKOUT_MENU: [string, string][] = [['run', 'Run'], ['strength', 'Strength'], ['ride', 'Ride'], ['swim', 'Swim'], ['walk', 'Walk'], ['mobility', 'Mobility'], ['other', 'Other']];
const labelOf = (type: string) => WORKOUT_MENU.find(([t]) => t === type)?.[1] || 'Workout';
/** Add a workout to a day. Today or later is planned; an earlier day is logged as done. */
export function newWorkout(date: string, type: string, start?: number | null, duration?: number | null): Rec {
  const w = create('workouts', { title: labelOf(type), type, status: date >= today() ? 'planned' : 'done', date, start: start ?? null, duration: duration ?? null });
  openRec('workouts', w.id); return w;
}
/** Turn a plain calendar event into a workout on the same day and time. One step to undo. */
export function eventToWorkout(ev: Rec, type: string): Rec {
  const timed = !ev.allDay && ev.start != null;
  const w = action('Changed to a workout', () => {
    const r = create('workouts', { title: ev.title || labelOf(type), type, status: ev.date >= today() ? 'planned' : 'done', date: ev.date, start: timed ? ev.start : null, duration: timed ? ev.duration ?? null : null, notes: ev.notes || '' }, { silent: true });
    update('events', ev.id, { deletedAt: nowIso() }, { silent: true }); return r;
  });
  openRec('workouts', w.id); toastUndo(`Now a ${w.status === 'planned' ? 'planned ' : ''}${labelOf(type).toLowerCase()}${type === 'strength' || type === 'mobility' || type === 'other' ? ' session' : ''}`); return w;
}
const looksLikeTraining = (ev: Rec) => !ev.title || ev.category === 'fitness' || /\b(run|jog|gym|workout|training|swim|ride|cycle|walk|hike|yoga|pilates|weights|lift)/i.test(ev.title || '');
// Inspector action for an event that is really training: one tap makes it a workout.
extras.events = ({ rec }) => {
  if (rec.recur?.freq || (rec.endDate && rec.endDate > rec.date) || (rec.kind && rec.kind !== 'event') || !looksLikeTraining(rec)) return null;
  return (
    <div className="mb-2" data-convert="workout">
      <div className="lbl mb-1.5">Training? Make it a workout</div>
      <div className="flex gap-1.5 flex-wrap">{WORKOUT_MENU.map(([t, l]) => <button key={t} className="btn sm" onClick={() => eventToWorkout(rec, t)}>{l}</button>)}</div>
      <p className="faint text-[.82rem] mt-1.5">Workouts use the fitness colour, can be ticked off and count towards your week.</p>
    </div>
  );
};

// Inspector actions for a workout opened from Today or the Planner.
extras.workouts = ({ rec }) => {
  const m = /^strong:(\d+):/.exec(rec.externalId || ''), fromGarmin = /^garmin:/.test(rec.externalId || '');
  return (
    <div className="mb-2">
      <div className="flex gap-1.5 flex-wrap">
        {m ? <button className="btn sm pri" onClick={() => { closeRec(); nav('/fitness/history/' + m[1]); }}><Icon n="fitness" s={12} />Open in Fitness</button>
          : fromGarmin ? <button className="btn sm" onClick={() => { closeRec(); nav(rec.type === 'swim' ? '/fitness/swims' : rec.type === 'run' ? '/fitness/runs' : '/fitness/garmin'); }}><Icon n="fitness" s={12} />Open in Fitness</button>
          : rec.status !== 'done' ? <><button className="btn sm pri" onClick={() => { closeRec(); nav('/fitness'); }}><Icon n="play" s={12} />Start in Fitness</button><button className="btn sm" onClick={() => setWorkoutDone(rec.id, true)}><Icon n="check" s={12} />Mark done</button></>
          : <button className="btn sm" onClick={() => setWorkoutDone(rec.id, false)}>Mark not done</button>}
      </div>
      {(m || fromGarmin) && <p className="faint text-[.85rem] mt-2">This entry comes from {m ? 'a workout logged in Fitness' : 'Garmin'}. Edit it there; changes show here automatically.</p>}
    </div>
  );
};

export default function Fitness() {
  return <Suspense fallback={<div className="h-full flex items-center justify-center muted">Opening Fitness…</div>}><Strong /></Suspense>;
}
