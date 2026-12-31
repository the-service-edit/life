# Design decisions

## Three explorations for Today

All three used the same neutral tokens and were rendered in a browser at 3440 × 1440 and 440 × 956 before any app code was written.

| | A · Command strip | B · Timeline first | C · Headline list |
|---|---|---|---|
| Idea | Six-metric strip across the top, three equal columns below | Collapsed icon rail, three-day timeline as the hero, tasks as a drag source | One sentence that states the day, one grouped list, timeline centre, goal ladder right |
| Daily usability (30%) | 7 | 6 | 9 |
| Ultrawide (20%) | 7 | 8 | 8 |
| Mobile (20%) | 6 | 6 | 9 |
| Visual sophistication (15%) | 6 | 6 | 8 |
| Information architecture (15%) | 8 | 6 | 8 |
| **Weighted** | **6.8** | **6.4** | **8.5** |

**C was built.** It answers "what do I need to do today?" in the first line, and it is the only direction whose phone version is the same idea instead of a stacked desktop. A puts numbers above actions, which reads as a report. B is the best planning view but a poor morning view, so it became the Planner, and its three-day toggle was kept on Today. A's metrics survive as a compact block in the right rail.

Two faults in the explorations were fixed in the build: the timeline now fills the height of the screen, and type steps up at 2400 px and 3000 px so an ultrawide is not a wall of 13 px text.

## Against the four references

| Reference | Taken | Where |
|---|---|---|
| Calendar | White canvas, hairline grid, pastel blocks with a darker left edge, pill time marker, quiet controls | Planner day and week, Today schedule |
| Project workspace | Grouped sidebar, lavender active state, identity tiles, chip metadata, segmented filters | Sidebar, Clients gallery, Projects |
| Three-panel workspace | Navigation, working canvas, contextual inspector; breadcrumb; compact actions | App shell; every record opens in the inspector without leaving the page |
| Kanban board | Pastel column headers with counts, compact cards, flag priorities, bordered date chips | CRM pipeline, Tasks board, AI queue, Projects board |

Where it is still weaker than the references: there are no thumbnails on project cards (attachments are links, so there is nothing to show yet), and icons are a purpose-drawn outline set that is less refined than a commercial family.

## Rules the interface follows

- 4 / 8 px spacing; 32 px controls on desktop, 40 px on phones; 6 to 10 px radii.
- Six category colours, configurable, used only for category. Red only for late or overdue.
- Tabular numerals everywhere.
- Text 13 px (14 at ≥ 2400 px, 15 at ≥ 3000 px and on phones); phone inputs 16 px so iOS does not zoom.
- Measured contrast (WCAG): body text 15.7:1, secondary text 5.4:1 (4.9:1 on the sidebar), every category pill between 5.4:1 and 6.7:1.
- No gradients, glass, glows, emoji or decorative charts. A chart exists only where it answers a question.
- Nothing reschedules itself. Conflicts are shown with a suggestion and a button.
