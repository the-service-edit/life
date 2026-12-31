// Fitness is the STRONG workout app (src/strong). It loads on demand so the rest of LIFE stays light.
import { lazy, Suspense } from 'react';
import { closeRec, nav } from '../lib/store';
import { setWorkoutDone } from '../lib/logic';
import { Icon } from '../ui/kit';
import { extras } from '../ui/shell';

const Strong = lazy(() => import('../strong/StrongApp'));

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
