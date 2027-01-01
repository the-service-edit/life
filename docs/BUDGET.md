# Budget: one new thing a month

Personal → Budget. The rule Mel set on 1 Jan 2027: buy nothing brand new except one thing a month. Things she wants go on a wish list and wait; at the end of the month she chooses one, or nothing.

## How it works (`src/lib/wishlist.ts`)

| Thing | Rule |
|---|---|
| A wish | A note of kind `wishlist` with a price, link and reason (price, status and month travel in the row's `extra`). Older wishlist notes carry over. |
| Choosing | Opens in the last 5 days of the month (editable, 1 to 31; 31 means any time). Before that the list can only grow, shrink or wait. |
| Allowance | 1 a month (editable, 0 to 10). Once used, the month is closed to more. |
| Grace | The first 2 days of a new month can still settle the month before. |
| No carry-over | A month that is not used does not add to the next. |
| Nothing new | A month can be closed with nothing, and reopened from the year strip. |
| Second-hand | Resolves a wish without using the month. |
| Passed on | "Don't want it any more" keeps the wish under Decided and adds its price to "not spent". |
| Unplanned purchase | "Log a new purchase" records something bought new outside the list against its month; a second one shows the month as over. |
| Start | The month the rule began is recorded; earlier months are never asked about. |
| Links | Pasting a product link into the add box saves it as the wish's link (named from what was typed, or from the page address). |
| Photos | One photo per wish, added from the wish's panel. Stored in the existing private photo table under the kind `wish:<id>`, so it syncs like the Sober photos and needed no database change. |

Today shows a prompt only while a month is waiting for its decision and the list has something on it.

The defaults for the window (5 days), grace (2 days) and no carry-over were Claude's choices, not Mel's. There is no money budget (categories, limits, actual spending) yet: that depends on where actual spending comes from.

## Tests

`npm run test:budget` (31 checks in Chrome): 11 on the month rules with fixed dates, 16 on the page, 4 on closing a month and a phone-sized screen.
