# Income plan (Goals → Income plan)

Works a yearly revenue target back to new clients per month. Every number is entered by the owner and stays editable; no figures live in the code or in this repository.

## Inputs

- Target for the year, excluding GST.
- What clients pay now: a name, an amount, weekly, monthly or yearly, and whether that amount includes GST. A client can be unticked to see the plan without them. Weekly fees count as 52 weeks.
- The offer: a one-off set-up fee and a monthly retainer, plus or including GST.
- New clients planned in each month (default 1 a month).
- Optional: set-ups sold to existing clients, hours a month for one client, businesses contacted per client won.

## Rules (`src/lib/incomeplan.ts`)

- A client signed in a month pays the set-up that month and the retainer from the next month.
- Existing income is spread evenly over the twelve months.
- Workload is new clients multiplied by the hours given. Weekly outreach is new clients multiplied by contacts per client, divided by 52, rounded up.
- "Received" is typed in per month; it is not read from invoices or a bank.

## Adding it to Goals and the Planner

Nothing is written until "Add to Goals and the Planner" is pressed and the preview confirmed. It then creates, as one undoable step:

- one yearly goal (manual measure, fed by the Received column);
- four quarterly checkpoints carrying the plan's running totals;
- a monthly goal for each month with a signing target, counted from prospects marked won in the CRM;
- two repeating tasks with a day and no time: outreach every Monday, and an income check on the last weekday of each month.

Later changes to the plan keep those goals in step. "Remove from Goals" takes them out and keeps the plan.

## Tests

`npm run test:income` (32 checks in Chrome, made-up figures): 9 on the arithmetic, 21 on the page and on writing to Goals and the Planner, 2 on a phone-sized screen.
