# Cycle (period tracker)

Personal → Cycle. Log bleeding, symptoms and a note for any day up to today; see the cycle day, when the next period is expected, the months at a glance, and the history.

## What is stored, and where

- One small record per logged day, in the `habits` collection (`life_habits` table) with `kind: 'cycle-day'`. The fields `date`, `flow` (`spotting`, `light`, `medium`, `heavy`), `symptoms` and `note` travel in the row's `extra` column. No database change was needed.
- One settings record (`kind: 'cycle'`): optional usual cycle and period length, and three switches.
- A day's record id is derived from its date, so the same day logged on two devices is one record (the newer edit wins for that day only) rather than two.
- Every record is marked `archived`, so it never appears in habit lists, including on a device still running an older copy of the app.
- Private in the same way as everything else: owner-only rows, refused to the public key. Checked in the live database inside a rolled-back transaction on 1 Jan 2027.
- Writes are silent: nothing goes to the activity log. Search, Reviews, the briefing and the AI Workspace do not read these records. They are in the full JSON export from Settings, which is the owner's own backup.
- Cycle options → Erase all cycle data blanks every record and then deletes it, so the online copies hold nothing either.

## How the estimates are worked out (`src/lib/cycle.ts`)

Nothing is assumed silently. Where a default is used, the page says so.

| Thing | Rule |
|---|---|
| A period | Light, medium or heavy days at most 3 days apart. Spotting alone is not a period. |
| Cycle length | Days from one period's first day to the next one's. |
| Usual cycle | Median of the last 6 counted cycles once two are logged. Before that: the number she set, else the single cycle logged, else 28 days (shown as "assumed"). |
| Counted | A cycle of 15 to 45 days. Anything else is listed as "not counted" because it usually means a period was not logged. |
| Usual period | Median length of the last 6 finished periods once two are logged; before that her number, else the one logged, else 5 days ("assumed"). |
| Next period | Last first day plus the usual cycle. The "likely between" range is half the spread of her recent cycles (1 to 5 days; 2 with little history; 3 when assumed). |
| Expected days | The next 4 periods, today onwards. |
| Fertile window | 5 days before to 1 day after an ovulation estimate of 14 days before the next expected period. Not shown for cycles under 21 days. Can be switched off. |
| Too old | If the next period is more than a whole cycle overdue, no estimates are shown until a period is logged. |

The estimates are arithmetic on logged dates. They are not medical advice and not a method of contraception, and the page says so.

## Where else it shows

- **Today:** a small card with the cycle day and the next expected date. It names the phase only for "Period" and "Late". Switch off in Cycle settings.
- **Planner:** a pink dot beside a period day and a dashed ring beside an expected one (day, week, month and phone agenda). No text. Switch off in Cycle settings.
- Nowhere else.

## Tests

`npm run test:cycle` (37 checks in Chrome): 13 on the arithmetic with fixed dates, 10 on set-up and logging, 8 on Today, the Planner, privacy and erase, 4 on a phone-sized screen, 2 on fixes made alongside.

Not tested on a physical iPhone. Sync of these records uses the same path as every other record and was not separately exercised between her two real devices.
