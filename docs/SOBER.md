# Sober: the alcohol-free tracker

A daily check-in, the year at a glance, and one photo a day to compare over time. Sidebar: Personal → Sober. Once started it also shows as a card near the top of Today.

## How it counts

- **Only marked days count.** A day is alcohol-free when you mark it. An unmarked day in the past stops the run there until you go back and mark it. Nothing is assumed.
- **Today does not break yesterday.** Until you check in today, the run shows what you had up to yesterday.
- **A drink day restarts the run and keeps everything else.** It needs confirming, can be undone, and the alcohol-free days already marked stay in the year's count and the longest run.
- **The goal is optional.** Starting the tracker can add an annual goal ("Alcohol-free in 2027") whose progress is the number of marked alcohol-free days. It appears on Goals like any other goal.

## The clock and money saved

The top of the page is a clock: days and hours alcohol-free, total hours, and when it started.

- **When the day starts.** The clock counts from a time of day you choose (4:00 pm unless changed) on day one, and a new day is added at that time each day, not at midnight. Change it in ⋯ → Clock and money.
- **Before it starts.** On day one before that time, it says when it starts and counts nothing yet. The first hour is shown in minutes.
- **A drink day.** Logging a drink day for a date takes out the 24 hours that begin at your start time on that date. The clock starts again at the same time the next day. Earlier days are not wiped.
- **Money saved.** You enter what you used to spend (a day, a week or a month). The figure shown is that amount per day times every completed alcohol-free day since day one, drink days left out. Nothing is shown until you enter a figure, and none is suggested. It is an estimate from your own number, not a record of actual spending, and it is not linked to Finance or SORTED.
- **The clock and the check-in are separate.** The clock runs on elapsed time and keeps running until a drink day is logged. The year count, the calendar and the linked goal still count only the days you mark.
- **Today** shows the days and hours. It does not show the money.

The start time (`clockMin`, minutes after midnight) and the spend figure (`spend: { amount, per }`) are stored on the same tracker record, so they sync with it.

## Photos

- One photo per day. Two buttons wherever a photo can be added: **Take photo** opens the front camera (phone only), **Upload photo** lets you pick an existing one (on a phone: photo library, camera or Files). Earlier days can take a photo from the calendar, and a saved photo can be replaced.
- Shrunk on the device before saving (long edge 1280 px, JPEG) with a small thumbnail.
- **Compare:** slider or side by side, any two days, opening on the first photo against the latest. **Play the change** runs through every photo in order.
- **Private.** When signed in, photos are saved to your own database, readable only by your login, so they survive a lost or wiped phone and show on your other devices. Thumbnails arrive first; a full photo is fetched when it is opened.
- **This device only:** the tracker menu can stop all upload and erase the copies already online. Photos then live on that one device and are not backed up.
- Each photo can be saved out as a file from its day. Photos are not included in the JSON backup from Settings.

## Coming from Clearing

Tracker menu → **Import from Clearing** reads a Clearing "download my data" file: its alcohol-free and drink days, and its daily photos. Days and photos already here are kept, and importing the same file twice adds nothing. Clearing's lessons, journal and garden are not imported.

## Data

- Check-ins: one record in the existing `habits` collection (`kind: 'sober'`) with `startDate`, `log` (alcohol-free days), `slips` (drink days) and `dayNotes`. It syncs with everything else.
- Photos: `supabase/migrations/0003_photos.sql` adds `life_photos` (one row per user, kind and date; owner-only; newest edit wins; rollback in `0003_photos_down.sql`). On the device they are in IndexedDB (`life2027-photos`).

## Tests

`npm run test:sober-clock` holds the browser clock at chosen Perth times and checks the days and hours, the 4:00 pm turn-over, drink days, the money, the settings sheet, Today and a phone-sized screen (36 checks).

`npm run test:sober` (Chrome): 42 checks covering set-up, the counting rules, the photo (size, thumbnail, bad files), compare and play, drink days, notes, delete, save a copy, the Clearing import, phone layout, and photo sync between two browser "devices" against a stand-in server. `npm run test:sql` adds 11 checks on the photo table.

Not tested: a real iPhone camera, and photo sync with a real login on two real devices.

## Limits

- A year of daily photos is roughly 60 to 90 MB in the database. The free Supabase tier allows 500 MB in total, shared with everything else in the project.
- Photos line up only as well as they were taken. Same spot, same light and same distance make the comparison useful.
- This is a tracker, not treatment or medical advice.
