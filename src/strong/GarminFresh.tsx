// LIFE: shows how old the Garmin data is, so a sync job that has stopped delivering is visible
// instead of silent. Lives in LIFE's shell; the copied STRONG screens are not touched.
import React, { useEffect, useState } from 'react';
import { api, type GarminActivity } from './api';
import { getSetting } from './db/schema';
import { Card, Button } from './components/ui';
import { cx } from './util';
import type { SyncOutcome } from './lib/remoteSync';
import { garminFreshness, gapText, whenText, dayText } from './garminFresh.pure';

export const JOB_KEY = 'life.garmin.jobAt';
/** The sync job's own "I reached Garmin" stamp, as last seen by this device. Kept per device: each one reads the file itself. */
export function readJobAt(): string { try { return localStorage.getItem(JOB_KEY) || ''; } catch { return ''; } }
export function saveJobAt(v: string) { try { localStorage.setItem(JOB_KEY, v); } catch { /* not remembered: falls back to when the data last changed */ } }

export function GarminFresh({ outcome, onCheck, refresh }: { outcome: SyncOutcome | null; onCheck: () => Promise<SyncOutcome>; refresh?: string }) {
  const [now, setNow] = useState(() => Date.now());
  const [newest, setNewest] = useState<GarminActivity | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 60_000); return () => clearInterval(t); }, []);
  useEffect(() => { setNow(Date.now()); api.garmin.activities(1).then((a) => setNewest(a[0] || null)).catch(() => {}); }, [outcome, refresh]); // refresh: the screen or the data underneath changed (a file import, a manual sync)

  const f = garminFreshness({
    configured: !!getSetting('garmin_sync_repo', '') && !!getSetting('garmin_sync_token', ''),
    generatedAt: getSetting('garmin_sync_generated', ''), jobAt: readJobAt(), checkedAt: getSetting('garmin_sync_at', ''), now,
  });
  if (f.state === 'off') return null;

  const again = async () => { setBusy(true); try { await onCheck(); } finally { setBusy(false); setNow(Date.now()); } };
  const checked = f.checkedAt ? `Checked ${whenText(f.checkedAt, now)}.` : '';
  const started = newest ? new Date(newest.started_at) : null;
  const newestLine = newest && started && !Number.isNaN(started.getTime())
    ? `Newest activity: ${newest.name || newest.activity_type.replace(/_/g, ' ')}, ${dayText(started, now)}.` : '';

  if (outcome?.state === 'error') return (
    <div className="px-4 pt-3" data-garmin-fresh="error">
      <Card className="p-4 border-bad/60">
        <div className="text-[14px] font-semibold flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-bad shrink-0" />Garmin check failed</div>
        <p className="text-[12.5px] text-mut leading-relaxed mt-1 mb-3">{outcome.message} {f.state !== 'waiting' ? `What you see is from ${whenText(f.liveAt, now)}.` : ''}</p>
        <Button small kind="ghost" disabled={busy} onClick={again}>{busy ? 'Checking…' : 'Try again'}</Button>
      </Card>
    </div>
  );

  if (f.state === 'waiting') return (
    <p className="px-4 pt-3 text-[12px] text-dim" data-garmin-fresh="waiting">Garmin: nothing has arrived yet. {checked}</p>
  );

  if (f.state === 'fresh') return (
    <p className="px-4 pt-3 text-[12px] text-dim leading-relaxed" data-garmin-fresh="fresh">
      <span className="inline-block w-1.5 h-1.5 rounded-full bg-good mr-1.5 align-middle" />
      Garmin sync OK as of {whenText(f.liveAt, now)}. {newestLine}
    </p>
  );

  return (
    <div className="px-4 pt-3" data-garmin-fresh="stale">
      <Card className={cx('p-4 border-protein/60')}>
        <div className="text-[14px] font-semibold flex items-center gap-2"><span className="w-2 h-2 rounded-full bg-protein shrink-0" />Garmin sync has not run for {gapText(f.hours)}</div>
        <p className="text-[12.5px] text-mut leading-relaxed mt-1">It last reached Garmin {whenText(f.liveAt, now)}, so anything you have recorded since then is not here. {newestLine} {checked}</p>
        <p className="text-[12.5px] text-mut leading-relaxed mt-1 mb-3">This is the sync job, not your watch. The usual cause is an expired Garmin key.</p>
        <Button small kind="ghost" disabled={busy} onClick={again}>{busy ? 'Checking…' : 'Check again'}</Button>
      </Card>
    </div>
  );
}
