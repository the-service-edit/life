# LIFE / 2027

A personal operating system: today, planner, tasks, goals, CRM, clients, finance, training, notes and reviews in one installable app that works offline and syncs between a Mac and an iPhone.

Built for one person. Not a template.

## What state it is in

| | |
|---|---|
| **Complete and tested** | App shell (sidebar, resizable inspector, command palette, quick capture, focus mode, undo, dark mode). Today, Planner (day, week, month, quarter, year), Tasks, Goals (with an Ins and outs list for each year), CRM, Clients, Projects, Finance, Sober (alcohol-free tracker with a daily photo, a journal and a "My why" page, see [docs/SOBER.md](docs/SOBER.md)), Cycle (period tracker, see [docs/CYCLE.md](docs/CYCLE.md)), Fitness (the STRONG workout app itself, see [docs/FITNESS.md](docs/FITNESS.md)), AI Workspace, Notes, Personal planning, Reviews, Settings, Integrations. Local storage that survives reloads and works offline. Backup, CSV, calendar (.ics) and prospect import. Database schema, row-level security and sync rules (tested on Postgres 17). |
| **Built, needs one step from you** | Cross-device sync and the live TSE CRM link. Both need the migration applied to your Supabase project and your first sign-in. Until then the app runs in device-only mode. |
| **Not built** | Live Google Calendar sync, push notifications, model-generated AI briefing, file uploads (attachments are links), a native Mac wrapper. Each is listed with the reason in [docs/INTEGRATIONS.md](docs/INTEGRATIONS.md) and under Known limitations below. |

Test evidence: [docs/TEST-RESULTS.md](docs/TEST-RESULTS.md) (32 browser tests through the real interface), `npm run test:sql` (47 database tests), `npm run test:strong` (260 Fitness engine and sync-rule tests), `npm run test:fitness` (32 end-to-end Fitness tests) and `npm run test:sober` (42 end-to-end tracker tests).

## Why it is built this way

- **Vite + React + TypeScript + Tailwind, not Next.js.** Every screen sits behind a login and renders from data already on the device. There is nothing to server-render, and an offline-first installable app is simpler and more reliable as a static bundle. It also deploys the way the existing apps do: static files on GitHub Pages.
- **Supabase (Postgres) for sync**, reusing the project that already holds the TSE CRM, so one login covers both and the CRM is read in place instead of copied.
- **Local-first.** Every read and write hits memory and IndexedDB first. The network is never on the critical path, which is why it stays fast and works on a plane.
- **Installable PWA, not Tauri or Electron.** Standalone window, Dock icon, offline, persistent login, file import and export all work as a PWA on macOS (Safari "Add to Dock", Chrome "Install") and iOS ("Add to Home Screen"). A wrapper would add signing and update plumbing for no capability this app uses. If that changes, see Native wrapper below.
- **One schema file.** `src/lib/schema.ts` drives the TypeScript shapes, every form, and (through `npm run schema`) the SQL migration and [docs/SCHEMA.md](docs/SCHEMA.md).

## Run it

```bash
npm install
npm run dev            # http://localhost:5173
npm run build          # type-check + production build into dist/
npm run preview        # serve the build on http://127.0.0.1:4173
npm run test:sql       # database migration, security and sync-rule tests (in-process Postgres)
npm run test:strong    # the STRONG engine's own tests plus the Fitness sync rules (Node)
npm run test:fitness   # Fitness end to end in Chrome, including a backup from the original STRONG build (see the header of tests/strong_flow.py)
npm run test:sober     # the alcohol-free tracker end to end in Chrome
npm run test:sober-clock  # the Sober clock (days and hours from 4 pm) and money saved, with the time held fixed
npm run test:sober-words  # the Sober journal, "My why" and the questions, end to end in Chrome
npm run test:cycle     # the period tracker end to end in Chrome
npm run test:budget    # the one-new-thing wish list end to end in Chrome
npm run test:income    # the income plan end to end in Chrome
npm run test:vision    # the vision board end to end in Chrome
npm run test:e2e       # 32 acceptance tests in Chrome (needs: pip install playwright, a local Chrome, and `npm run preview` running)
npm run schema         # regenerate the migration and schema docs after editing src/lib/schema.ts
```

## Environment

`.env` (see `.env.example`):

| Variable | What |
|---|---|
| `VITE_SUPABASE_URL` | Project URL |
| `VITE_SUPABASE_ANON_KEY` | The **publishable** key. Public by design; row-level security protects the data. Never put a secret or service-role key in this file: everything prefixed `VITE_` ships to the browser. |
| `VITE_CRM_URL` | Optional. Address of the TSE CRM app for the "Open TSE CRM" button. |

With no variables set, the app still runs fully in device-only mode, and a project can be connected later from Settings → Account and sync.

## Database setup (once)

1. Apply `supabase/migrations/0001_life_2027.sql` to the project (SQL editor, or `supabase db push`). It only creates `life_*` tables, one trigger function and one read function. It does not read, change or drop anything else, and is safe to run twice. Then apply `0002_fitness_sync.sql` and `0003_photos.sql` the same way (three more `life_` tables: Fitness sync and dated photos).
2. Open the app, choose **Sign in to sync**, and use the existing Supabase login.
3. Anything already entered on the device uploads. Signing in on a second device downloads it.

To remove everything LIFE created: `0003_photos_down.sql`, `0002_fitness_sync_down.sql`, then `0001_life_2027_down.sql` (export a backup first).

### How sync behaves

- Changes save locally at once and upload within about a second; other devices pick them up within 30 seconds or when the app regains focus.
- Offline changes queue (the badge shows how many) and send on reconnect, with back-off retries.
- Conflicts: the most recently edited copy of a record wins, per record. A stale device cannot overwrite a newer row (enforced in the database).
- Ids are generated on the device, so a retry can never create a duplicate.
- Deletes are soft, so they sync and can be undone.
- **TSE CRM:** when the signed-in user is the CRM owner, prospects are read live from `crm_companies` and `crm_opps` and edits are written back through the CRM's own `crm_merge` function, touching only the fields that changed. Stage moves also add a stage entry to the CRM activity log. Prospects cannot be deleted from LIFE.

## Deploy (GitHub Pages)

Pushing to `main` runs `.github/workflows/deploy.yml`: install, database tests, build, publish.

1. Repository → Settings → Pages → Source: **GitHub Actions**.
2. Same page → Custom domain: `life.theserviceedit.com`.
3. DNS: add a `CNAME` record, name `life`, value `the-service-edit.github.io`.
4. When the certificate is issued, tick **Enforce HTTPS**. The service worker (offline, install) needs HTTPS.

The site is public like any Pages site, but it holds no data: everything is in the database behind the login. `index.html` carries `noindex`.

## Install

**Mac:** Safari → File → Add to Dock. Or Chrome → the install icon in the address bar. It opens in its own window, stays signed in and works offline. Full screen: ⌃⌘F.

**iPhone:** open the address in Safari → Share → Add to Home Screen. Launch from the icon; it runs full screen with safe-area handling.

### Native wrapper (not needed today)

If a menu-bar item, global hotkey or auto-start is ever wanted, wrap the same build with Tauri: `npm create tauri-app` pointing `frontendDist` at `dist/`, then `npm run tauri build` on a Mac. Unsigned builds open with right-click → Open; distribution to other Macs needs an Apple Developer ID and notarisation. iOS native packaging needs an Apple Developer account, signing and App Store review, and is not proposed.

## Your data

- **Backup:** Settings → Data → Export backup (one JSON file). Restore from the same place.
- **CSV** per table, and **.ics** for the calendar, from the same screen.
- **Demonstration data** is flagged, marked with an amber dot, and removed in one click. Client names in it are real; every figure, date and result is invented and sits on a fictional "Sample Client".
- **Import templates:** [docs/templates](docs/templates) (prospects as CSV or JSON, workouts as CSV).
- Nothing is sent anywhere except your own database. No analytics, no third-party scripts, no AI service.

## Known limitations

- **Not tested on real devices.** All testing was in desktop Chrome with viewport emulation. Safari on macOS and iOS, Home Screen install, safe areas, the iOS keyboard and Dock install have not been checked on hardware.
- **Signed-in sync is only partly observed.** Sign-in and upload have worked on the owner's account (records arrived in the database). Download onto a second device, and Fitness sync between two real devices, have only been run in automated tests against a stand-in server.
- **Fitness sync is whole-database.** If two devices both change training data without syncing in between, you choose which copy to keep; the other is set aside, not merged. See [docs/FITNESS.md](docs/FITNESS.md).
- **CRM write-back is untested against live data.** It follows the CRM's function signature and id conventions exactly, but has not been exercised on the real pipeline. Make the first stage move on a low-stakes prospect and check it in the CRM.
- Clocks: last-write-wins uses each device's clock. Two devices editing the same record within the same minute with skewed clocks could resolve the wrong way.
- Drag-and-drop uses mouse events; on a phone, reschedule from the detail sheet instead.
- Dragging a repeating event moves nothing; edit the series from its panel. There is no "this occurrence only" edit for events.
- Reminders are a stored field only. No notification fires yet.
- Photos on memories are stored inline (compressed to about 150 KB). Fine for dozens, not thousands.
- The "outreach" measure counts prospects by their last-contact date, so a prospect contacted in two different weeks counts once.
- GST and tax figures are cash-basis estimates for planning. They are not a BAS or a tax calculation.
- Public holidays are WA 2027; the King's Birthday date is proclaimed each year and should be confirmed.

## What to build next, in order

1. Real-device pass on the iPhone and Safari, then fix what it finds.
2. Supabase Realtime, so changes appear on the other device in a second instead of up to thirty.
3. Google Calendar two-way sync (OAuth client + one edge function to hold the refresh token).
4. Web push for follow-ups and events, reusing the CRM's existing push function.
5. Garmin personal API key in an edge function, replacing the file import.
6. Optional model-written briefing and brain-dump parsing behind an edge function, off by default, with fitness and finance excluded unless switched on.

## Layout

```
src/lib/schema.ts   data model (single source of truth)      src/lib/store.ts   local-first store, undo, routing
src/lib/logic.ts    everything derived: today, goals, money   src/lib/sync.ts    Supabase sync + TSE CRM bridge
src/lib/io.ts       import, export, backup, .ics, Garmin      src/lib/seed.ts    demonstration data
src/ui/             design system, inspector, shell           src/views/         one file per module
src/strong/         Fitness: the STRONG app's own code, plus cloud.ts (sync) and bridge.ts (calendar link)
supabase/migrations generated SQL (up and down)               tests/             browser acceptance tests
```
