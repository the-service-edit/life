# Functional test results

Run 01 Jan 2027 12:57 (Perth) against the production build in Chrome (headless, Linux), local mode, through the real interface. **34 of 34 passed.**

These are automated browser tests in viewport emulation. They are not real-device tests: nothing here was run on a physical Mac or iPhone. See the README for what still needs your hands.


## The 20 acceptance workflows

| Test | Result | What was observed |
|---|---|---|
| 1. Create a task and schedule it in the planner | Pass | typed capture parsed 'tomorrow 2pm'; drag-and-drop scheduled a task at 10:30 |
| 2. Complete a task and verify the dashboard updates | Pass | headline changed from "Twelve things need you today." to "Eleven things need you today."; done-today counter moved |
| 3. Create a recurring task and verify the next occurrence | Pass | finished occurrence kept with its completion time; next one created 7 days on |
| 4. Create an annual goal and link a daily action | Pass | completing the linked task moved the goal to 1 of 12 (measured from tasks, not typed in) |
| 5. Create a CRM prospect | Pass |  |
| 6. Move the prospect through the pipeline | Pass | dragged Research pool → Qualified on the board, then set Pitch sent in the side panel |
| 7. Schedule a prospect follow-up | Pass | follow-up date surfaced on Today and in the planner with no task created by hand |
| 8. Convert a prospect into an active client | Pass | client, onboarding project (6 tasks), recurring deliverable and draft invoice created; contact details carried across; prospect kept as Won |
| 9. Create a recurring client deliverable | Pass | marking it live kept the delivered record and scheduled next month |
| 10. Record client time and calculate the effective hourly rate | Pass | $1,000 ex GST over 2h shown as $500/h; the $100 GST was not counted as revenue |
| 11. Record an invoice; invoiced vs received kept separate | Pass | sent raised Invoiced only; paid raised Received by $2,000 and GST collected by $200 (held separately) |
| 12. Schedule and complete a workout | Pass | run planned for tomorrow 6am from quick capture; a STRONG routine put on today showed as planned on the calendar, was started (weigh-in asked first, 72.4 kg logged), a set logged (rest timer ran), finished, and the same calendar entry turned done |
| 13. Workout history and calendar update | Pass | session is in Fitness history and progress with the weigh-in under Bodyweight, a second workout the same day did not ask again, counted in this week's training, ticked on today's Planner, and next week's routine day is already planned |
| 14. Create an AI work item | Pass |  |
| 15. Convert a note into a task | Pass | task landed in the Inbox; the note is kept and linked to it |
| 16. Generate a weekly review from recorded activity | Pass | summary counted 3 tasks, 1 workout, 285 min logged and $3000 received from the steps above |
| 17. Refresh the app and verify data persists | Pass | all counts identical after reload (29 tasks, 9 prospects); stored in IndexedDB |
| 18. Export application data | Pass | JSON backup (29 tasks), tasks CSV and calendar .ics downloaded; backup restored after a wipe |
| 19. Mobile navigation and quick capture (440 × 956 emulation) | Pass | all five tabs navigate; Fitness opens STRONG full screen with its own tab bar and a button back to LIFE; capture saved to Inbox; nav and capture targets ≥ 44 px; no sideways scroll; inputs ≥ 16 px so iOS will not zoom |
| 20. Destructive actions require confirmation | Pass | cancel kept the task; confirm removed it; Undo on the toast brought it back |

## Further checks

| Test | Result | What was observed |
|---|---|---|
| Empty states | Pass | 9 modules checked with no data |
| Invalid inputs | Pass | bad email dropped, AU date normalised, currency parsed, nameless/duplicate/junk rows rejected with reasons; wrong backup file refused |
| Timezone handling (interstate clients, daylight saving) | Pass | noon Adelaide = 9:30 am Perth in January and 10:30 am in July; 1 am Sydney in summer lands on the previous day in Perth |
| Recurring events; month and year transitions | Pass | 31 Jan → 28 Feb (29 Feb in 2028); weekdays skip the weekend across New Year; a fortnightly series expands to 26 dates across 2027; Monday-start weeks |
| Long task names | Pass | 360-character title truncates cleanly on Today, Tasks and both planner views |
| Large dataset (3,000 tasks, 400 prospects) | Pass | route render times in ms: /today 503, /tasks/all 1134, /planner/month 132, /crm/board 243, /crm/table 248, /planner/year 161 |
| Failed API request (wrong sign-in) | Pass | real request to the auth server was refused; the app said "That email and password do not match." and stayed usable |
| Unavailable integrations / offline | Pass | with the network cut, the installed shell reloaded from the service worker and a new task survived a second reload |
| Accessibility basics | Pass | every visible control on 8 screens has an accessible name; text and pill colour pairs measure text 15.7:1, muted 5.4:1, mutedOnSide 4.9:1, lav 6.7:1, yel 5.4:1, sage 5.7:1, pink 5.4:1, blue 5.9:1 |
| Keyboard navigation and shortcuts | Pass | G-then-letter navigation, ⌘K palette with typed command, / search, Esc, [ sidebar collapse (236→60 px), Ctrl+Z undo; Tab lands on a BUTTON |
| Sidebar collapse, inspector resize and preferences persist | Pass | panel dragged from 380 to 501 px and remembered after reload |
| Ins and outs for the year (Goals) | Pass | lines added one at a time and by pasting a list; edited, reordered, moved across, removed and restored; kept out of Notes; survive a reload; each year has its own lists |
| CRM follow-ups stay on the CRM page until switched on; no photo on Today; holidays not duplicated | Pass | with the switch off a due follow-up is absent from Today, the Planner, the briefing and the sidebar count but still on the CRM page; one click or the Settings switch shows it; the Today card has no image after a photo is saved; 3 copies of a holiday became 1 on reopening |
| Plan a run in the Planner; turn an event into a workout; an unnamed new record does not stop sync | Pass | on a phone, Today shows Focus and Shut down and Focus opens the task with its timer and a reachable Done button; Planner → Workout → Run made a planned run in the fitness colour that counts towards the week; an untitled event became a planned swim with its time kept, and undo restored it; a client call was not offered the buttons; unnamed events, tasks and clients are sent with an empty name |

Uncaught page errors during the main run: 0
