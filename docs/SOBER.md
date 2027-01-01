# Sober: the alcohol-free tracker

A clock that counts by itself, money saved, the year at a glance, and one photo a day to compare over time. Sidebar: Personal → Sober. Once started it also shows as a card near the top of Today.

The page has three tabs: **Tracker** (everything below down to Photos), **Journal** and **My why**. Each has its own address (`#/sober`, `#/sober/journal`, `#/sober/why`).

## How it counts

It counts by itself. You say when you started (a day and a time) and never tick anything.

- **The clock.** Days and hours alcohol-free, total hours, and when it started. A day is added every 24 hours from the moment you started, so a start at 8:00 pm clocks over at 8:00 pm each day. The first hour is shown in minutes.
- **I had a drink.** One button. It asks once, then the clock goes back to zero and starts again from that minute. Today is marked as a drink day. Undo puts it back.
- **Nothing earlier is wiped.** The calendar, the year count, the longest run and the money all keep every day before a drink.
- **The calendar.** Every date from your start to today is alcohol-free unless it is a drink day. Tap a past day to mark it as a drink day after the fact. That has no time attached, so the whole date is taken out and the clock restarts at the midnight that ends it.
- **Changing when you started.** ⋯ → Clock and money: the day and the time. Everything re-counts.
- **Goal link.** Starting the tracker can add an annual goal for the current year whose progress is the count of alcohol-free dates.
- **Today** shows the days and hours. It does not show the money or a photo.

## Money saved

You enter what you used to spend (a day, a week or a month). The figure shown is that amount per day times every completed 24 hours alcohol-free since you started, across every run. Nothing is shown until you enter a figure, and none is suggested. It is an estimate from your own number, not a record of actual spending, and it is not linked to Finance or SORTED.

## What is stored

On the one tracker record: `startDate` and `clockMin` (the time of day, minutes after midnight; 4:00 pm if a record has none), `slips` (drink dates), `slipAt` (the moment each "I had a drink" was tapped), `spend: { amount, per }`, and day notes. `log`, from the first version that asked for a daily tick, is no longer read.

## Photos

- One photo per day. Two buttons wherever a photo can be added: **Take photo** opens the front camera (phone only), **Upload photo** lets you pick an existing one (on a phone: photo library, camera or Files). Earlier days can take a photo from the calendar, and a saved photo can be replaced.
- Shrunk on the device before saving (long edge 1280 px, JPEG) with a small thumbnail.
- **Compare:** slider or side by side, any two days, opening on the first photo against the latest. **Play the change** runs through every photo in order.
- **Private.** When signed in, photos are saved to your own database, readable only by your login, so they survive a lost or wiped phone and show on your other devices. Thumbnails arrive first; a full photo is fetched when it is opened.
- **This device only:** the tracker menu can stop all upload and erase the copies already online. Photos then live on that one device and are not backed up.
- Each photo can be saved out as a file from its day. Photos are not included in the JSON backup from Settings.

## Journal

For writing down how you feel through each day. As many entries a day as you like.

- **An entry** is feelings, words, or both. Tap any feelings that fit (a starting set of 20 is offered; type a word of your own and it is offered as a chip from then on), then write. It is stamped with the moment you save it. "Another day or time" back-dates it; an entry can never be dated in the future.
- **Reading it back.** Entries are grouped by day, newest first, each day labelled with its day number. Edit or delete from the ⋯ on an entry; a delete can be undone.
- **How it has felt** counts the feelings you tagged, over the last 7 days or all time. Tap a feeling to read only those entries. It counts tags and nothing else: no scores, no interpretation.
- **From the calendar.** Opening a day on the Tracker shows that day's entries and a box to add to it. Something added to a past day this way is kept with the day and shown as "Added later", with no invented time.
- **Day notes from before the journal.** A note typed on a calendar day before this existed shows in the journal as a "Day note". It becomes an ordinary entry the first time it is edited. Nothing is converted behind your back.

## My why

- **Why I am doing this.** Your reasons, one line each. Add by typing or by pasting a list; reword in place; reorder and remove from the ⋯. None are written for you.
- **On the Tracker.** One reason sits at the top of the Tracker, a different one each day in turn, so all of them get seen.
- **Questions to sit with.** Four come first: "What do I think alcohol gives me?", "Why do I drink?", "What does it take away?", "What are my goals here?". Five more sit under "More to think about". Any can be removed (and brought back), and you can add your own.
- **Answer again.** Each question keeps every answer you give it with the day you wrote it. "Answer again" puts a new one on top and keeps the earlier ones underneath, so the answers can be compared over months. "Edit" corrects an answer without adding another.
- **Read it back.** Steps through your reasons and then your latest answer to each question, one at a time in large type, ending with a button into the journal. On a phone it fills the screen.
- **Thinking about a drink?** Once there is something of yours to read, this button sits beside "I had a drink" on the Tracker and opens the same read-back. It changes nothing on the clock.

### Private

Entries, reasons and answers are stored in your own database only, readable only by your login. They are not written to the activity log and cannot be found in search, and they do not appear on Today, in Notes, Reviews, the briefing or the AI Workspace. They are included in the JSON backup from Settings, which is a file you make yourself.

A deleted entry, reason or answer disappears from every page and can be undone straight away. The row stays in the database marked as deleted, like every other delete in LIFE.

## Coming from Clearing

Tracker menu → **Import from Clearing** reads a Clearing "download my data" file: its daily photos, and its drink days since you started. It never moves when you started. What is already here is kept, and importing the same file twice adds nothing. Clearing's lessons, journal and garden are not imported.

## Data

- Check-ins: one record in the existing `habits` collection (`kind: 'sober'`) with `startDate`, `log` (alcohol-free days), `slips` (drink days) and `dayNotes`. It syncs with everything else.
- Journal, reasons and answers: one record each in the same `habits` collection (`kind: 'sober-journal'`, `'sober-why'`, `'sober-answer'`), marked `archived` so they are in no habit list, with a plain title ("Journal entry", "Reason", "Reflection") and the words in the row's `extra` column. One record per item means two devices writing at the same time merge instead of one overwriting the other. Questions you add or remove are kept on the tracker record (`questions`, `questionsOff`). No database change was needed.
- Photos: `supabase/migrations/0003_photos.sql` adds `life_photos` (one row per user, kind and date; owner-only; newest edit wins; rollback in `0003_photos_down.sql`). On the device they are in IndexedDB (`life2027-photos`).

## Tests

`npm run test:sober-clock` holds the browser clock at chosen Perth times and checks the days and hours, the clock-over at the start time, "I had a drink", drink days marked afterwards, the money, the settings, Today and a phone-sized screen (37 checks).

`npm run test:sober` (Chrome): 44 checks covering set-up, the counting rules, the photo (size, thumbnail, bad files), compare and play, drink days, notes, delete, save a copy, the Clearing import, phone layout, and photo sync between two browser "devices" against a stand-in server. `npm run test:sql` adds 11 checks on the photo table.

`npm run test:sober-words` (Chrome): 56 checks covering the three tabs, writing, back-dating, editing, deleting and undoing journal entries, the feelings count and filter, the calendar day sheet, old day notes, reasons (add, paste, reword, reorder, remove), questions (answer, answer again, edit, add, remove, bring back), the read-back, privacy (activity log, search, Today, habit list, Notes, Reviews), the shape of the synced row, and a phone-sized screen (tap sizes, 16px fields, nothing off the side).

Not tested: a real iPhone camera, photo sync with a real login on two real devices, and the journal on a physical iPhone (including dictation and the on-screen keyboard).

## Limits

- A year of daily photos is roughly 60 to 90 MB in the database. The free Supabase tier allows 500 MB in total, shared with everything else in the project.
- Photos line up only as well as they were taken. Same spot, same light and same distance make the comparison useful.
- The feelings list and the questions are a starting point, not a clinical tool.
- This is a tracker, not treatment or medical advice.
