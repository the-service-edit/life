# Fitness: the STRONG app inside LIFE

The Fitness section is not a re-creation of the STRONG (Ironlog) workout app. It is that app's own code: the same screens, components and on-device SQLite engine, copied into `src/strong/` from the commit recorded in `src/strong/UPSTREAM`. LIFE supplies the shell around it.

## What is the same

Home, Food, Routines, Progress and More tabs (LIFE adds a Growth tab, below); workout logging with previous sets, one-side weights with bar or machine weight, rest timer and personal bests; History, Exercise library, Progress photos, Runs, Swims, Reports, Garmin import, Triathlon Pink and Settings. The `.ironlog` backup format is unchanged, so a backup moves freely between the standalone app and LIFE.

## What LIFE adds

| | |
|---|---|
| **Sync between devices** | The whole STRONG database is copied (gzipped) to one owner-only row and pulled by your other signed-in devices. Progress photos travel as one row each and download when first shown. |
| **Calendar link** | Finished workouts and Garmin activities appear as done sessions on Today, the Planner, Goals and Reviews. Routines with a weekday appear as planned sessions for the next two weeks and turn done when logged. One direction only: STRONG is the source. |
| **Growth tab** | A sixth tab with one graph per exercise: heaviest set, estimated 1RM or volume per session, over 3 months, a year or all time, with started / best / now and the change. Search and sort; tap an exercise for its full history. Exercises without weights graph most reps or longest hold. |
| **Wide screens** | Beside the app column, Growth, History and Progress show at the same time when there is room (one, two or three panes; a pane is skipped while the main column shows the same screen). |
| **Phone** | Fitness opens full screen with STRONG's own header and tab bar, plus a button back to LIFE. |
| **Weigh-in** | Starting a workout asks for your bodyweight first, once a day, showing the last reading. It is saved to STRONG's own bodyweight log (Progress → Bodyweight). Skippable; switch it off in Fitness → More → Settings. |
| **Garmin sync health** | On Home, Runs, Swims and Garmin import: one quiet line, "Garmin sync OK as of …", with the newest activity. It is about the sync job, not the data: days with nothing recorded do not raise it. The job stamps the sync file (`checked_at`) each time it reaches Garmin, at most every six hours; if the latest proof the job ran is 24 hours old or more, the line becomes a card ("Garmin sync has not run for 2 days") with a Check again button. A file from the older job has no stamp, so the time its data last changed is used instead. If the check itself fails (token rejected, GitHub unreachable) the card says so instead of failing silently. Not shown when auto-sync is not set up. An app left open on Fitness checks again when you return to it, at most every five minutes. |
| **Colours** | LIFE's palette by default. Fitness → More → Settings → Colours switches to STRONG's original navy. |

## Bringing your history across (once)

1. In the STRONG app: **More → Settings → Export backup**. It saves a file named `ironlog-backup-<date>.ironlog`.
2. In LIFE on the same device: **Fitness → More → Settings → Import backup** and choose that file.
3. If you are signed in to LIFE, it uploads within a few seconds and your other devices pick it up the next time Fitness opens.

Routines, history, personal bests, body weight, nutrition, progress photos, Triathlon Pink ticks, and the Garmin sync repo and token all come across in that one file. After that, log in LIFE; the standalone app does not sync and would drift.

## Sync rules

- A change you make is sent about three seconds later, and again after each finished workout.
- A newer copy on the server is pulled when Fitness opens, when the app regains focus, and once a minute, but only if this device has nothing unsent.
- If both sides changed, nothing is overwritten. A card asks which copy to keep, and the other copy is set aside (Settings → "Save the copy set aside").
- Start-up housekeeping and the automatic Garmin pull do not count as your changes. Each device repeats them for itself, so they can never cause a conflict.
- Signed out or offline, everything still works on the device and is sent later.

The Garmin sync token lives inside the STRONG database, as it does in the standalone app, so it is part of the synced copy. That copy is readable only by your own login.

## Database

`supabase/migrations/0002_fitness_sync.sql` (additive; rollback in `0002_fitness_sync_down.sql`).

| Table | Purpose |
|---|---|
| `life_fitness_db` | One row per user: `version`, `data` (base64 of the gzipped SQLite file), `enc`, `bytes`, `device`, `updated_at`. Writes are compare-and-swap on `version`. |
| `life_fitness_photos` | One row per progress photo: `key`, `mime`, `data` (base64), `bytes`. |

Both have row-level security limited to `user_id = auth.uid()` and no access for the public key.

## Tests

| Suite | Command | Covers |
|---|---|---|
| STRONG's own engine tests, run against the copy | `npm run test:strong` | 223 checks: logging, PRs, volume, reports, Garmin import, nutrition, backup round-trip, schema upgrade |
| Sync rules | `npm run test:strong` | 37 checks against the real engine with a stand-in server: push, pull, quiet housekeeping, conflict, both resolutions, upload race, offline, signed out, photos |
| Database | `npm run test:sql` | 13 checks on the two tables: ownership, version check, other-user and public-key isolation, rollback |
| Browser, end to end | `npm run test:fitness` | 32 checks: a backup exported by the original STRONG build imports with identical history; a workout is logged and reaches the calendar; two browser "devices" stay the same through the real sync code |
| Garmin sync health | `npm run test:strong` and `npm run test:garmin` | 24 rule checks (age is counted from the job, not from this device's check; a rest day is not a fault; local time; wording) and 24 browser checks with a stand-in for GitHub: healthy, job stopped, no stamp, failed check, Check again, phone and wide screens |

The browser sync test uses a stand-in for the server. Sync with a real login on two real devices has not been run by anyone but you.

## Updating from STRONG

Copy `app/src/{api.ts,util.ts,db,lib,components,screens}` from the STRONG repo over `src/strong/`, then re-apply the small LIFE edits (search for `LIFE:` in `db/sqlite.ts`, `screens/Photos.tsx` and `screens/Settings.tsx`; the `#/fitness` path and the friendlier wrong-file message in `screens/Settings.tsx`; no `accept` filter on the backup and Garmin file pickers, because iPhone greys out file types it does not recognise; and the wider `cx` type in `util.ts`). `StrongApp.tsx`, `Growth.tsx`, `GarminFresh.tsx`, `garminFresh.pure.ts`, `cloud.ts`, `bridge.ts` and `bridge.pure.ts` are LIFE's and are not overwritten. Run `npm run test:strong`.

## Limits

- The Garmin sync line reports what the sync file says about the job. It cannot see Garmin or your watch: if the job is healthy and an activity is missing, the watch has not uploaded it to Garmin Connect yet. The job's stamp moves at most every six hours, so "OK as of" can be that far behind the job's real last run.

- Sync is whole-database, last complete copy wins after you choose. It does not merge two devices' edits row by row.
- The screens are phone-shaped by design. On a wide screen the extra panes show more of the app; they are not a separate desktop layout.
- Barcode scanning needs camera permission and HTTPS.
- STRONG uses the browser's own prompt and confirm boxes in a few places, as the standalone app does.
