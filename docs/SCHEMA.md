# Database schema

Generated from `src/lib/schema.ts` by `npm run schema`. 18 tables plus `life_settings`.

Every table also has: `id uuid` (primary key, generated on the device so offline creates never collide), `user_id uuid` (owner; row-level security), `extra jsonb` (forward-compatible fields), `demo boolean`, `created_at`, `updated_at` (device clock; last write wins), `deleted_at` (soft delete) and `synced_at` (server clock; the pull cursor).

Prospects are not stored here: they live in the existing TSE CRM tables (`crm_companies`, `crm_opps`) and are read and written in place.

## Relationships

```
life_goals.parent_id → life_goals.id
life_projects.client_id → life_clients.id
life_projects.goal_id → life_goals.id
life_tasks.client_id → life_clients.id
life_tasks.project_id → life_projects.id
life_tasks.goal_id → life_goals.id
life_events.client_id → life_clients.id
life_deliverables.client_id → life_clients.id
life_deliverables.project_id → life_projects.id
life_time_entries.client_id → life_clients.id
life_time_entries.project_id → life_projects.id
life_time_entries.task_id → life_tasks.id
life_invoices.client_id → life_clients.id
life_expenses.client_id → life_clients.id
life_workouts.plan_id → life_plans.id
life_notes.client_id → life_clients.id
life_notes.project_id → life_projects.id
life_ai_items.client_id → life_clients.id
life_ai_items.project_id → life_projects.id
life_ai_items.prompt_id → life_prompts.id
```

## life_clients — Client

| Column | Type | Meaning |
|---|---|---|
| `name` | text | Client name |
| `status` | text | Status (active, paused, archived) |
| `industry` | text | Industry |
| `services` | jsonb | Services provided |
| `color` | text | Colour (lav, blue, sage, yel, pink, grey, peach, teal) |
| `contact_name` | text | Contact |
| `contact_role` | text | Role |
| `contact_email` | text | Email |
| `contact_phone` | text | Phone |
| `website` | text | Website |
| `location` | text | Location |
| `tz` | text | Timezone (Australia/Perth, Australia/Adelaide, Australia/Darwin, Australia/Brisbane, Australia/Sydney, Australia/Melbourne, Australia/Hobart, Pacific/Auckland, America/New_York, Europe/London) |
| `retainer` | numeric(12,2) | Retainer (ex GST) |
| `billing` | text | Billing frequency (weekly, fortnightly, monthly, quarterly, annual, per project) |
| `start_date` | date | Start date |
| `retainer_hours` | numeric | Hours included per month |
| `contract` | text | Contract notes |
| `brand_voice` | text | Brand voice |
| `brand_guidelines` | text | Brand guidelines |
| `links` | jsonb | Files and links |
| `notes` | text | Notes |
| `pinned` | boolean | Pin to sidebar |
| `crm_company_id` | text | CRM company |
| `crm_opp_id` | text | CRM opportunity |

## life_goals — Goal

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Goal |
| `level` | text | Level (vision, annual, quarter, month, week) |
| `parent_id` | uuid → life_goals | Contributes to |
| `category` | text | Category (business, financial, fitness, personal, relationships, experiences, creative, learning) |
| `status` | text | Status (draft, active, achieved, paused, dropped) |
| `start` | date | Starts |
| `target_date` | date | Target date |
| `description` | text | Description |
| `why` | text | Why this matters to me |
| `kind` | text | Type (measurable, qualitative) |
| `measure` | text | Progress comes from (manual, tasks, outreach, won, revenue, workouts, sober) |
| `metric` | text | Target metric |
| `unit` | text | Unit |
| `start_value` | numeric | Starting value |
| `current_value` | numeric | Current value |
| `target_value` | numeric | Target value |
| `health` | text | How it is going (not started, underway, on track, needs attention, achieved) |
| `review_notes` | text | Review notes and reflection |
| `history` | jsonb | Progress history |

Constraints: `level is null or level in ('vision','annual','quarter','month','week')`; `kind is null or kind in ('measurable','qualitative')`; `parent_id is null or parent_id <> id`

## life_projects — Project

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Project |
| `client_id` | uuid → life_clients | Client |
| `status` | text | Status (planned, active, on hold, done) |
| `template` | text | Type (email marketing, website development, social media management, CRM implementation, marketing automation, client onboarding, business audit) |
| `start` | date | Start |
| `due` | date | Due |
| `goal_id` | uuid → life_goals | Goal |
| `milestones` | jsonb | Milestones |
| `links` | jsonb | Files and links |
| `notes` | text | Notes |
| `pinned` | boolean | Pin to sidebar |

## life_tasks — Task

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Task |
| `status` | text | Status (inbox, todo, doing, waiting, someday, done) |
| `priority` | text | Priority (must, should, could) |
| `date` | date | Scheduled |
| `start` | integer | Start time |
| `duration` | integer | Estimate |
| `due` | date | Due |
| `actual` | integer | Time spent |
| `client_id` | uuid → life_clients | Client |
| `project_id` | uuid → life_projects | Project |
| `goal_id` | uuid → life_goals | Goal |
| `category` | text | Category |
| `tags` | jsonb | Tags |
| `recur` | jsonb | Repeats |
| `waiting_on` | text | Waiting on |
| `depends_on` | jsonb | Blocked by |
| `subtasks` | jsonb | Subtasks |
| `notes` | text | Description and notes |
| `links` | jsonb | Attachments and links |
| `focus_date` | date | Top three on |
| `completed_at` | text | Completed |
| `source` | text | Source |

Constraints: `status in ('inbox','todo','doing','waiting','someday','done')`; `priority is null or priority in ('must','should','could')`; `duration is null or duration >= 0`; `start is null or (start >= 0 and start < 1440)`

## life_events — Event

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Event |
| `kind` | text | Kind (event, meeting, deadline, birthday, anniversary, holiday, trip, race, milestone, campaign, financial) |
| `category` | text | Category |
| `date` | date | Date |
| `end_date` | date | Ends (multi-day) |
| `all_day` | boolean | All day |
| `start` | integer | Start time |
| `duration` | integer | Duration |
| `tz` | text | Entered in timezone (Australia/Perth, Australia/Adelaide, Australia/Darwin, Australia/Brisbane, Australia/Sydney, Australia/Melbourne, Australia/Hobart, Pacific/Auckland, America/New_York, Europe/London) |
| `location` | text | Location |
| `client_id` | uuid → life_clients | Client |
| `recur` | jsonb | Repeats |
| `remind` | text | Reminder (0, 10, 30, 60, 1440) |
| `protected` | boolean | Protected personal time |
| `notes` | text | Notes |
| `external_id` | text | External id |

Constraints: `end_date is null or end_date >= date`; `start is null or (start >= 0 and start < 1440)`

## life_deliverables — Deliverable

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Deliverable |
| `client_id` | uuid → life_clients | Client |
| `project_id` | uuid → life_projects | Project |
| `type` | text | Type (email campaign, email flow, social post, story, reel, web page, report, other) |
| `status` | text | Approval status (planned, in production, awaiting approval, approved, scheduled, live) |
| `date` | date | Due or send date |
| `duration` | integer | Estimate |
| `recur` | jsonb | Repeats |
| `notes` | text | Notes |
| `audience` | text | Audience |
| `segment` | text | Segment |
| `subject` | text | Subject line |
| `preview_text` | text | Preview text |
| `objective` | text | Campaign objective |
| `copy` | text | Copy |
| `asset_url` | text | Design assets |
| `html_url` | text | HTML file |
| `revenue` | numeric(12,2) | Revenue generated |
| `open_rate` | numeric | Open rate |
| `click_rate` | numeric | Click rate |
| `conv_rate` | numeric | Conversion rate |
| `analysis` | text | Post-campaign analysis |
| `caption` | text | Caption |
| `pillar` | text | Content pillar |
| `version` | text | Design version |
| `feedback` | text | Feedback |
| `deploy_url` | text | Deployment link |
| `completed_at` | text | Completed |

## life_time_entries — Time entry

| Column | Type | Meaning |
|---|---|---|
| `date` | date | Date |
| `minutes` | integer | Time |
| `client_id` | uuid → life_clients | Client |
| `project_id` | uuid → life_projects | Project |
| `task_id` | uuid → life_tasks | Task |
| `note` | text | Note |
| `billable` | boolean | Billable |

Constraints: `minutes > 0`

## life_invoices — Invoice

| Column | Type | Meaning |
|---|---|---|
| `number` | text | Invoice number |
| `client_id` | uuid → life_clients | Client |
| `kind` | text | Kind (retainer, project) |
| `amount` | numeric(12,2) | Amount (ex GST) |
| `gst` | boolean | Add 10% GST |
| `status` | text | Status (draft, sent, paid, void) |
| `issued` | date | Issued |
| `due` | date | Due |
| `paid_on` | date | Paid on |
| `recur` | jsonb | Repeats |
| `notes` | text | Notes |

Constraints: `status is null or status in ('draft','sent','paid','void')`; `amount is null or amount >= 0`

## life_expenses — Expense

| Column | Type | Meaning |
|---|---|---|
| `vendor` | text | Paid to |
| `amount` | numeric(12,2) | Amount paid |
| `gst_included` | boolean | Price includes GST |
| `date` | date | Date |
| `category` | text | Category (software, contractors, equipment, travel, marketing, fees, other) |
| `recurring` | text | Subscription (monthly, quarterly, annual) |
| `client_id` | uuid → life_clients | Direct cost for client |
| `notes` | text | Notes |

Constraints: `amount is null or amount >= 0`

## life_savings — Savings goal

| Column | Type | Meaning |
|---|---|---|
| `name` | text | Goal |
| `kind` | text | Kind (savings, personal target) |
| `target` | numeric(12,2) | Target |
| `current` | numeric(12,2) | Saved so far |
| `target_date` | date | Target date |
| `notes` | text | Notes |

## life_plans — Training plan

| Column | Type | Meaning |
|---|---|---|
| `name` | text | Plan |
| `sport` | text | Sport (run, triathlon, ride, swim, strength, general) |
| `start_date` | date | Starts |
| `weeks` | integer | Weeks |
| `race_date` | date | Event date |
| `template` | jsonb | Weekly template |
| `notes` | text | Notes |

## life_workouts — Workout

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Session |
| `type` | text | Type (run, ride, swim, strength, walk, mobility, brick, rest, other) |
| `status` | text | Status (planned, done, skipped) |
| `date` | date | Date |
| `start` | integer | Start time |
| `duration` | integer | Duration |
| `distance_km` | numeric | Distance (km) |
| `avg_hr` | integer | Average heart rate |
| `rpe` | integer | Effort (1 to 10) |
| `feel` | text | Recovery check-in (great, good, ok, tired, sore) |
| `notes` | text | Notes |
| `sets` | jsonb | Sets |
| `plan_id` | uuid → life_plans | Plan |
| `external_id` | text | External id |
| `completed_at` | text | Completed |

Constraints: `status is null or status in ('planned','done','skipped')`; `rpe is null or (rpe between 1 and 10)`; `distance_km is null or distance_km >= 0`

## life_habits — Habit

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Habit |
| `cadence` | text | How often (daily, weekdays, weekly) |
| `target` | integer | Times per week |
| `archived` | boolean | Archived |
| `log` | jsonb | Log |

## life_notes — Note

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Title |
| `kind` | text | Kind (note, idea, business idea, product idea, creative idea, research, link, reading, wishlist, gift idea, shopping, plan) |
| `body` | text | Note |
| `tags` | jsonb | Tags |
| `url` | text | Link |
| `date` | date | Date |
| `client_id` | uuid → life_clients | Client |
| `project_id` | uuid → life_projects | Project |
| `pinned` | boolean | Pinned |
| `done` | boolean | Ticked off |
| `image` | text | Photo |
| `related` | jsonb | Related |

## life_prompts — Prompt

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Prompt name |
| `category` | text | Category (website development, email marketing, business audits, lead generation, social media, image generation, creative strategy, personal productivity) |
| `tool` | text | Tool (Claude, Fable, Higgsfield, Canva, Other) |
| `body` | text | Prompt |
| `tags` | jsonb | Tags |
| `versions` | jsonb | Versions |

## life_ai_items — AI work item

| Column | Type | Meaning |
|---|---|---|
| `title` | text | Work item |
| `tool` | text | Tool or model (Claude, Fable, Higgsfield, Canva, Other) |
| `status` | text | Status (idea, prompt ready, submitted, in progress, output received, review required, revision required, approved, delivered) |
| `next_action` | text | Next action |
| `client_id` | uuid → life_clients | Client |
| `project_id` | uuid → life_projects | Project |
| `objective` | text | Objective |
| `prompt` | text | Prompt |
| `input_url` | text | Input assets |
| `output_url` | text | Output assets |
| `convo_url` | text | Conversation link |
| `links` | jsonb | Related files |
| `cost` | numeric | Cost or credits used |
| `review_notes` | text | Review notes |
| `prompt_id` | uuid → life_prompts | From prompt |

## life_reviews — Review

| Column | Type | Meaning |
|---|---|---|
| `kind` | text | Kind (week, month, quarter, year) |
| `period` | date | Period start |
| `answers` | jsonb | Answers |
| `snapshot` | jsonb | Snapshot |
| `completed_at` | text | Completed |

## life_activity — Activity

| Column | Type | Meaning |
|---|---|---|
| `at` | text | At |
| `verb` | text | Verb |
| `coll` | text | Collection |
| `ref_id` | text | Record |
| `summary` | text | Summary |
