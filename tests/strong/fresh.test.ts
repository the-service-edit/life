// Rules of the "how old is my Garmin data" line in Fitness.
process.env.TZ = 'Australia/Perth';
import { garminFreshness, jobStamp, gapText, whenText, dayText, STALE_HOURS } from '../../src/strong/garminFresh.pure';

let passed = 0, failed = 0;
const ok = (c: any, name: string, extra = '') => { if (c) { passed++; console.log(`  ✓ ${name}`); } else { failed++; console.log(`  ✗ ${name} ${extra}`); } };
const at = (iso: string) => new Date(iso).getTime();
const H = 3_600_000;

// The morning this was built for: file last changed 6:47am Fri 1 Jan (Perth), looked at 8:09am Sat 2 Jan, older job (no checked_at).
const now = at('2027-01-02T08:10:00+08:00');
const f = garminFreshness({ configured: true, generatedAt: '2026-12-31T22:47:52Z', jobAt: '', checkedAt: '2027-01-02T08:09:56', now });
ok(f.state === 'stale', 'a file untouched for 25 hours is stale even though this device checked it a minute ago', JSON.stringify(f));
ok(f.state === 'stale' && Math.floor(f.hours) === 25, 'age is counted from the job, not from the device check');
ok(f.state === 'stale' && whenText(f.liveAt, now, 'en-AU') === 'yesterday 6:47 am', 'file time (UTC) is shown in local time', f.state === 'stale' ? whenText(f.liveAt, now, 'en-AU') : '');
ok(f.state === 'stale' && f.checkedAt && whenText(f.checkedAt, now, 'en-AU') === 'today 8:09 am', 'check time (already local) is not shifted');
ok(f.state === 'stale' && gapText(f.hours) === '25 hours', 'gap under two days reads in hours');

ok(garminFreshness({ configured: false, generatedAt: '2026-12-31T22:47:52Z', now }).state === 'off', 'not set up: nothing to show');
const w = garminFreshness({ configured: true, generatedAt: '', checkedAt: '2027-01-02T08:09:56', now });
ok(w.state === 'waiting' && !!w.checkedAt, 'set up but no file read yet: waiting, with the check time');
ok(garminFreshness({ configured: true, generatedAt: 'not a date', now }).state === 'waiting', 'an unreadable file time is treated as no file, not as fresh');

const g = (h: number) => garminFreshness({ configured: true, generatedAt: new Date(now - h * H).toISOString(), now }).state;
ok(g(2) === 'fresh' && g(STALE_HOURS - 0.1) === 'fresh', 'under 24 hours is fresh');
ok(g(STALE_HOURS) === 'stale' && g(24 * 9) === 'stale', '24 hours or more is stale');
ok(g(-3) === 'fresh', 'a file time slightly in the future (clock drift) is fresh, not an error');

// The job's own stamp: it reached Garmin, whether or not there was anything new.
const iso = (h: number) => new Date(now - h * H).toISOString();
const rest = garminFreshness({ configured: true, generatedAt: iso(24 * 4), jobAt: iso(3), now });
ok(rest.state === 'fresh' && Math.floor(rest.hours) === 3, 'four days with nothing recorded but the job ran 3 hours ago: no warning', JSON.stringify(rest));
ok(rest.state === 'fresh' && rest.changedAt && Math.round((now - rest.changedAt.getTime()) / H) === 96, 'when the data last changed is still kept, separately');
ok(garminFreshness({ configured: true, generatedAt: iso(24 * 4), jobAt: iso(30), now }).state === 'stale', 'nothing new and the job last ran 30 hours ago: warning');
const later = garminFreshness({ configured: true, generatedAt: iso(2), jobAt: iso(30), now });
ok(later.state === 'fresh' && Math.floor(later.hours) === 2, 'data that arrived after the last stamp (older job wrote the file) counts as proof the sync ran');
ok(garminFreshness({ configured: true, generatedAt: '', jobAt: iso(1), now }).state === 'fresh', 'a stamp with no data time is enough');
ok(garminFreshness({ configured: true, generatedAt: iso(30), jobAt: 'garbage', now }).state === 'stale', 'an unreadable stamp is ignored, not trusted');
ok(jobStamp({ version: 1, checked_at: '2027-01-02T01:13:21Z' }) === '2027-01-02T01:13:21Z' && jobStamp({ version: 1 }) === '' && jobStamp({ checked_at: 5 }) === '' && jobStamp(null) === null && jobStamp('x') === null, 'stamp is read from the file; a file without one gives "", an unreadable file gives null');

ok(gapText(0.2) === '1 hour' && gapText(24) === '24 hours' && gapText(47.9) === '47 hours', 'hours are whole and rounded down', [gapText(0.2), gapText(24), gapText(47.9)].join('|'));
ok(gapText(48) === '2 days' && gapText(71.9) === '2 days' && gapText(24 * 9 + 5) === '9 days', 'two days or more reads in whole days, rounded down');

ok(whenText(new Date('2027-01-02T06:50:00+08:00'), now, 'en-AU') === 'today 6:50 am', 'today');
ok(whenText(new Date('2026-12-24T06:40:00+08:00'), now, 'en-AU') === 'Thu 24 Dec, 6:40 am', 'older dates carry the weekday and date', whenText(new Date('2026-12-24T06:40:00+08:00'), now, 'en-AU'));
ok(whenText(new Date('2027-01-01T23:59:00+08:00'), at('2027-01-02T00:01:00+08:00'), 'en-AU') === 'yesterday 11:59 pm', 'two minutes ago across midnight is "yesterday", by calendar day');
ok(dayText(new Date('2026-12-24T06:40:00'), now, 'en-AU') === 'Thu 24 Dec' && dayText(new Date('2027-01-02T06:40:00'), now, 'en-AU') === 'today' && dayText(new Date('2027-01-01T06:40:00'), now, 'en-AU') === 'yesterday', 'newest-activity day');

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
