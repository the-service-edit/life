# Integration status

Each integration is in exactly one of five states. Nothing is simulated: if it says "not built", no button pretends otherwise. The same table is in the app under Integrations.

| # | State |
|---|---|
| 1 | Implemented and tested |
| 2 | Available, needs credentials or a setup step |
| 3 | Needs provider approval |
| 4 | Manual import or export supported |
| 5 | Not currently feasible |

| Integration | State | Detail |
|---|---|---|
| Calendar file (.ics) for Google, Apple, Outlook | 1 | Export of events, timed tasks and planned workouts; import of any .ics with recurrence and timezone conversion. One-off, not live. Tested. |
| Cross-device sync (Supabase) | 2 | Built. Needs the migration applied and a sign-in. Database rules tested; signed-in browser path not yet run. |
| TSE CRM (existing Supabase CRM) | 2 | Built. Reads companies and opportunities live for the CRM owner; writes changed fields back through `crm_merge`. Not yet exercised against live data. |
| Google Calendar, live two-way | 2 | Not built. Needs a Google Cloud OAuth client and an edge function to store the refresh token. Next on the list. |
| Outlook | 2 | Not built. Microsoft Graph with an Azure app registration would work; no need identified. |
| AI Chief of Staff, model-written | 2 | Not connected. Briefing, conflict detection, brain-dump sorting and reviews are rule-based. A model needs an API key held server-side, never in the browser. |
| Push notifications | 2 | Not built. Needs a push server and, on iPhone, Home Screen installation. |
| Gmail | 3 | Reading mail needs Google's restricted-scope verification. The CRM's existing Gmail script already tracks replies; left there. |
| Garmin | 2 | Arrives through Fitness exactly as in the STRONG app: the `data/sync.json` from your private Garmin sync repo (repo name and read-only token, entered once, or carried across in a STRONG backup) plus file import. Runs, swims, steps and sleep show in Fitness; activities are mirrored onto Today and the Planner. A cloud job reads Garmin's official Personal API about hourly and writes that file; Fitness shows when the job last reached Garmin and warns if it has not for 24 hours. |
| Strava | 5 | Not wired in. A single-athlete API app is possible, but Strava's API terms restrict use of API data, including in AI features. Garmin already covers runs, rides and swims. |
| STRONG (Ironlog) | 1 | Built in. The Fitness section is the STRONG app's own code. History comes across once with a STRONG backup file; after that, training data syncs between signed-in devices. See [FITNESS.md](FITNESS.md). |
| Clearing (30-day app) | 4 | Sober → menu → Import from Clearing reads a Clearing data file: marked days and daily photos. One-off import, not a live link. See [SOBER.md](SOBER.md). |
| Claude, Fable, Higgsfield | 4 | No automation. The AI Workspace tracks work items and prompt versions; research output imports into the CRM as CSV or JSON. |
| Accounting (Xero, MYOB, QuickBooks) | 4 | CSV export of invoices and expenses. |
| Apple Calendar, live | 5 | No supported web API for iCloud calendars. Use .ics. |
| Apple Health | 5 | Readable only from a native iOS app with the HealthKit entitlement. |
| GitHub | 5 | Hosting and deployment only; nothing to integrate in-app. |
