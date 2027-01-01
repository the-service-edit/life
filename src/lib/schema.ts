// Single source of truth for the data model. Drives: TypeScript shapes, inspector forms, tables,
// and (via scripts/gen-sql.mjs) the Postgres migration. Add a field here and all three follow.
import { AU_ZONES } from './dates';

export type Coll = 'clients' | 'goals' | 'projects' | 'tasks' | 'events' | 'deliverables' | 'timeEntries' | 'invoices' | 'expenses' | 'savings' | 'plans' | 'workouts' | 'habits' | 'notes' | 'prompts' | 'aiItems' | 'reviews' | 'activity' | 'prospects';
export type FType = 'text' | 'long' | 'url' | 'email' | 'int' | 'dur' | 'time' | 'num' | 'money' | 'pct' | 'bool' | 'date' | 'select' | 'ref' | 'refs' | 'tags' | 'json' | 'recur' | 'links' | 'checklist';
export interface Field { k: string; label: string; t: FType; opts?: readonly (string | readonly [string, string])[]; ref?: Coll; req?: boolean; hide?: boolean; group?: string; ph?: string; optsFrom?: 'categories' | 'stages' | 'goalCats'; ext?: boolean }
export interface Rec { id: string; createdAt: string; updatedAt: string; deletedAt?: string | null; demo?: boolean; [k: string]: any }

const f = (k: string, label: string, t: FType = 'text', x: Partial<Field> = {}): Field => ({ k, label, t, ...x });
const sel = (k: string, label: string, opts: Field['opts'], x: Partial<Field> = {}) => f(k, label, 'select', { opts, ...x });
const ref = (k: string, label: string, r: Coll, x: Partial<Field> = {}) => f(k, label, 'ref', { ref: r, ...x });

export const HUES = ['lav', 'blue', 'sage', 'yel', 'pink', 'grey', 'peach', 'teal'] as const;
export const TASK_STATUS = ['inbox', 'todo', 'doing', 'waiting', 'someday', 'done'] as const;
export const PRIORITIES = [['must', 'Must do'], ['should', 'Should do'], ['could', 'Could do']] as const;
export const WORKOUT_TYPES = ['run', 'ride', 'swim', 'strength', 'walk', 'mobility', 'brick', 'rest', 'other'] as const;
export const EVENT_KINDS = ['event', 'meeting', 'deadline', 'birthday', 'anniversary', 'holiday', 'trip', 'race', 'milestone', 'campaign', 'financial'] as const;
export const DELIVERABLE_TYPES = ['email campaign', 'email flow', 'social post', 'story', 'reel', 'web page', 'report', 'other'] as const;
export const DELIVERABLE_STATUS = ['planned', 'in production', 'awaiting approval', 'approved', 'scheduled', 'live'] as const;
export const AI_STATUS = ['idea', 'prompt ready', 'submitted', 'in progress', 'output received', 'review required', 'revision required', 'approved', 'delivered'] as const;
export const AI_TOOLS = ['Claude', 'Fable', 'Higgsfield', 'Canva', 'Other'] as const;
export const PROMPT_CATS = ['website development', 'email marketing', 'business audits', 'lead generation', 'social media', 'image generation', 'creative strategy', 'personal productivity'] as const;
export const NOTE_KINDS = ['note', 'idea', 'business idea', 'product idea', 'creative idea', 'research', 'link', 'reading', 'wishlist', 'gift idea', 'shopping', 'plan', 'reference', 'brain dump', 'meeting', 'memory'] as const;
export const GOAL_LEVELS = [['vision', 'Annual vision'], ['annual', 'Annual goal'], ['quarter', 'Quarterly milestone'], ['month', 'Monthly target'], ['week', 'Weekly action']] as const;
export const GOAL_CATS = ['business', 'financial', 'fitness', 'personal', 'relationships', 'experiences', 'creative', 'learning'] as const;
export const DEFAULT_STAGES = ['Research pool', 'Qualified', 'Audit in progress', 'Outreach pack in production', 'Ready to pitch', 'Pitch sent', 'Follow-up due', 'In conversation', 'Meeting booked', 'Proposal sent', 'Negotiation', 'Won', 'Lost', 'Nurture'];
export const PROJECT_TEMPLATES = ['email marketing', 'website development', 'social media management', 'CRM implementation', 'marketing automation', 'client onboarding', 'business audit'] as const;

export const SCHEMA = {
  clients: { label: 'Client', title: 'name', fields: [
    f('name', 'Client name', 'text', { req: true }), sel('status', 'Status', ['active', 'paused', 'archived']), f('industry', 'Industry'),
    f('services', 'Services provided', 'tags'), sel('color', 'Colour', HUES),
    f('contactName', 'Contact', 'text', { group: 'Contact' }), f('contactRole', 'Role'), f('contactEmail', 'Email', 'email'), f('contactPhone', 'Phone'),
    f('website', 'Website', 'url'), f('location', 'Location'), sel('tz', 'Timezone', AU_ZONES),
    f('retainer', 'Retainer (ex GST)', 'money', { group: 'Contract' }), sel('billing', 'Billing frequency', ['weekly', 'fortnightly', 'monthly', 'quarterly', 'annual', 'per project']),
    f('startDate', 'Start date', 'date'), f('retainerHours', 'Hours included per month', 'num'), f('contract', 'Contract notes', 'long'),
    f('brandVoice', 'Brand voice', 'long', { group: 'Brand' }), f('brandGuidelines', 'Brand guidelines', 'long'),
    f('links', 'Files and links', 'links', { group: 'Reference' }), f('notes', 'Notes', 'long'), f('pinned', 'Pin to sidebar', 'bool'),
    f('crmCompanyId', 'CRM company', 'text', { hide: true }), f('crmOppId', 'CRM opportunity', 'text', { hide: true }),
  ] },
  goals: { label: 'Goal', title: 'title', fields: [
    f('title', 'Goal', 'text', { req: true }), sel('level', 'Level', GOAL_LEVELS), ref('parentId', 'Contributes to', 'goals'),
    sel('category', 'Category', GOAL_CATS, { optsFrom: 'goalCats' }), sel('status', 'Status', ['draft', 'active', 'achieved', 'paused', 'dropped']),
    f('start', 'Starts', 'date'), f('targetDate', 'Target date', 'date'),
    f('description', 'Description', 'long'), f('why', 'Why this matters to me', 'long'),
    sel('kind', 'Type', [['measurable', 'Measurable'], ['qualitative', 'Qualitative']], { group: 'Measurement' }),
    sel('measure', 'Progress comes from', [['manual', 'I update it'], ['tasks', 'Completed linked tasks'], ['outreach', 'Prospects contacted'], ['won', 'Prospects won'], ['revenue', 'Revenue received (ex GST)'], ['workouts', 'Workouts completed'], ['sober', 'Alcohol-free days']]),
    f('metric', 'Target metric'), f('unit', 'Unit'), f('startValue', 'Starting value', 'num'), f('currentValue', 'Current value', 'num'), f('targetValue', 'Target value', 'num'),
    sel('health', 'How it is going', ['not started', 'underway', 'on track', 'needs attention', 'achieved']),
    f('reviewNotes', 'Review notes and reflection', 'long', { group: 'Review' }), f('history', 'Progress history', 'json', { hide: true }),
  ] },
  projects: { label: 'Project', title: 'title', fields: [
    f('title', 'Project', 'text', { req: true }), ref('clientId', 'Client', 'clients'), sel('status', 'Status', ['planned', 'active', 'on hold', 'done']),
    sel('template', 'Type', PROJECT_TEMPLATES), f('start', 'Start', 'date'), f('due', 'Due', 'date'), ref('goalId', 'Goal', 'goals'),
    f('milestones', 'Milestones', 'checklist'), f('links', 'Files and links', 'links'), f('notes', 'Notes', 'long'), f('pinned', 'Pin to sidebar', 'bool'),
  ] },
  tasks: { label: 'Task', title: 'title', fields: [
    f('title', 'Task', 'text', { req: true }), sel('status', 'Status', TASK_STATUS), sel('priority', 'Priority', PRIORITIES),
    f('date', 'Scheduled', 'date'), f('start', 'Start time', 'time'), f('duration', 'Estimate', 'dur'), f('due', 'Due', 'date'), f('actual', 'Time spent', 'dur'),
    ref('clientId', 'Client', 'clients', { group: 'Links' }), ref('projectId', 'Project', 'projects'), ref('goalId', 'Goal', 'goals'),
    sel('category', 'Category', [], { optsFrom: 'categories' }), f('tags', 'Tags', 'tags'), f('recur', 'Repeats', 'recur'), f('waitingOn', 'Waiting on'),
    f('dependsOn', 'Blocked by', 'refs', { ref: 'tasks' }),
    f('subtasks', 'Subtasks', 'checklist', { group: 'Detail' }), f('notes', 'Description and notes', 'long'), f('links', 'Attachments and links', 'links'),
    f('focusDate', 'Top three on', 'date', { hide: true }), f('completedAt', 'Completed', 'text', { hide: true }), f('source', 'Source', 'text', { hide: true }),
  ] },
  events: { label: 'Event', title: 'title', fields: [
    f('title', 'Event', 'text', { req: true }), sel('kind', 'Kind', EVENT_KINDS), sel('category', 'Category', [], { optsFrom: 'categories' }),
    f('date', 'Date', 'date', { req: true }), f('endDate', 'Ends (multi-day)', 'date'), f('allDay', 'All day', 'bool'),
    f('start', 'Start time', 'time'), f('duration', 'Duration', 'dur'), sel('tz', 'Entered in timezone', AU_ZONES),
    f('location', 'Location'), ref('clientId', 'Client', 'clients'), f('recur', 'Repeats', 'recur'),
    sel('remind', 'Reminder', [['', 'None'], ['0', 'At start'], ['10', '10 minutes before'], ['30', '30 minutes before'], ['60', '1 hour before'], ['1440', '1 day before']]),
    f('protected', 'Protected personal time', 'bool'), f('notes', 'Notes', 'long'), f('externalId', 'External id', 'text', { hide: true }),
  ] },
  deliverables: { label: 'Deliverable', title: 'title', fields: [
    f('title', 'Deliverable', 'text', { req: true }), ref('clientId', 'Client', 'clients', { req: true }), ref('projectId', 'Project', 'projects'),
    sel('type', 'Type', DELIVERABLE_TYPES), sel('status', 'Approval status', DELIVERABLE_STATUS), f('date', 'Due or send date', 'date'),
    f('duration', 'Estimate', 'dur'), f('recur', 'Repeats', 'recur'), f('notes', 'Notes', 'long'),
    f('audience', 'Audience', 'text', { group: 'Email campaign' }), f('segment', 'Segment'), f('subject', 'Subject line'), f('previewText', 'Preview text'),
    f('objective', 'Campaign objective', 'long'), f('copy', 'Copy', 'long'), f('assetUrl', 'Design assets', 'url'), f('htmlUrl', 'HTML file', 'url'),
    f('revenue', 'Revenue generated', 'money', { group: 'Results' }), f('openRate', 'Open rate', 'pct'), f('clickRate', 'Click rate', 'pct'), f('convRate', 'Conversion rate', 'pct'),
    f('analysis', 'Post-campaign analysis', 'long'),
    f('caption', 'Caption', 'long', { group: 'Social' }), f('pillar', 'Content pillar'),
    f('version', 'Design version', 'text', { group: 'Website' }), f('feedback', 'Feedback', 'long'), f('deployUrl', 'Deployment link', 'url'),
    f('completedAt', 'Completed', 'text', { hide: true }),
  ] },
  timeEntries: { label: 'Time entry', title: 'note', fields: [
    f('date', 'Date', 'date', { req: true }), f('minutes', 'Time', 'dur', { req: true }), ref('clientId', 'Client', 'clients'), ref('projectId', 'Project', 'projects'),
    ref('taskId', 'Task', 'tasks'), f('note', 'Note'), f('billable', 'Billable', 'bool'),
  ] },
  invoices: { label: 'Invoice', title: 'number', fields: [
    f('number', 'Invoice number'), ref('clientId', 'Client', 'clients'), sel('kind', 'Kind', ['retainer', 'project']), f('amount', 'Amount (ex GST)', 'money', { req: true }),
    f('gst', 'Add 10% GST', 'bool'), sel('status', 'Status', ['draft', 'sent', 'paid', 'void']), f('issued', 'Issued', 'date'), f('due', 'Due', 'date'), f('paidOn', 'Paid on', 'date'),
    f('recur', 'Repeats', 'recur'), f('notes', 'Notes', 'long'),
  ] },
  expenses: { label: 'Expense', title: 'vendor', fields: [
    f('vendor', 'Paid to', 'text', { req: true }), f('amount', 'Amount paid', 'money', { req: true }), f('gstIncluded', 'Price includes GST', 'bool'), f('date', 'Date', 'date', { req: true }),
    sel('category', 'Category', ['software', 'contractors', 'equipment', 'travel', 'marketing', 'fees', 'other']), sel('recurring', 'Subscription', [['', 'One-off'], ['monthly', 'Monthly'], ['quarterly', 'Quarterly'], ['annual', 'Annual']]),
    ref('clientId', 'Direct cost for client', 'clients'), f('notes', 'Notes', 'long'),
  ] },
  savings: { label: 'Savings goal', title: 'name', fields: [
    f('name', 'Goal', 'text', { req: true }), sel('kind', 'Kind', ['savings', 'personal target']), f('target', 'Target', 'money'), f('current', 'Saved so far', 'money'), f('targetDate', 'Target date', 'date'), f('notes', 'Notes', 'long'),
  ] },
  plans: { label: 'Training plan', title: 'name', fields: [
    f('name', 'Plan', 'text', { req: true }), sel('sport', 'Sport', ['run', 'triathlon', 'ride', 'swim', 'strength', 'general']), f('startDate', 'Starts', 'date'), f('weeks', 'Weeks', 'int'),
    f('raceDate', 'Event date', 'date'), f('template', 'Weekly template', 'json', { hide: true }), f('notes', 'Notes', 'long'),
  ] },
  workouts: { label: 'Workout', title: 'title', fields: [
    f('title', 'Session', 'text', { req: true }), sel('type', 'Type', WORKOUT_TYPES), sel('status', 'Status', ['planned', 'done', 'skipped']), f('date', 'Date', 'date', { req: true }),
    f('start', 'Start time', 'time'), f('duration', 'Duration', 'dur'), f('distanceKm', 'Distance (km)', 'num'), f('avgHr', 'Average heart rate', 'int'), f('rpe', 'Effort (1 to 10)', 'int'),
    sel('feel', 'Recovery check-in', ['great', 'good', 'ok', 'tired', 'sore']), f('notes', 'Notes', 'long'),
    f('sets', 'Sets', 'json', { hide: true }), ref('planId', 'Plan', 'plans', { hide: true }), f('externalId', 'External id', 'text', { hide: true }), f('completedAt', 'Completed', 'text', { hide: true }),
  ] },
  habits: { label: 'Habit', title: 'title', fields: [
    f('title', 'Habit', 'text', { req: true }), sel('cadence', 'How often', ['daily', 'weekdays', 'weekly']), f('target', 'Times per week', 'int'), f('archived', 'Archived', 'bool'), f('log', 'Log', 'json', { hide: true }),
  ] },
  notes: { label: 'Note', title: 'title', fields: [
    f('title', 'Title'), sel('kind', 'Kind', NOTE_KINDS), f('body', 'Note', 'long'), f('tags', 'Tags', 'tags'), f('url', 'Link', 'url'), f('date', 'Date', 'date'),
    ref('clientId', 'Client', 'clients'), ref('projectId', 'Project', 'projects'), f('pinned', 'Pinned', 'bool'), f('done', 'Ticked off', 'bool', { hide: true }),
    f('image', 'Photo', 'text', { hide: true }), f('related', 'Related', 'json', { hide: true }),
  ] },
  prompts: { label: 'Prompt', title: 'title', fields: [
    f('title', 'Prompt name', 'text', { req: true }), sel('category', 'Category', PROMPT_CATS), sel('tool', 'Tool', AI_TOOLS), f('body', 'Prompt', 'long'), f('tags', 'Tags', 'tags'), f('versions', 'Versions', 'json', { hide: true }),
  ] },
  aiItems: { label: 'AI work item', title: 'title', fields: [
    f('title', 'Work item', 'text', { req: true }), sel('tool', 'Tool or model', AI_TOOLS), sel('status', 'Status', AI_STATUS), f('nextAction', 'Next action'),
    ref('clientId', 'Client', 'clients'), ref('projectId', 'Project', 'projects'), f('objective', 'Objective', 'long'), f('prompt', 'Prompt', 'long'),
    f('inputUrl', 'Input assets', 'url', { group: 'Assets' }), f('outputUrl', 'Output assets', 'url'), f('convoUrl', 'Conversation link', 'url'), f('links', 'Related files', 'links'),
    f('cost', 'Cost or credits used', 'num'), f('reviewNotes', 'Review notes', 'long'), ref('promptId', 'From prompt', 'prompts', { hide: true }),
  ] },
  reviews: { label: 'Review', title: 'period', fields: [
    sel('kind', 'Kind', ['week', 'month', 'quarter', 'year']), f('period', 'Period start', 'date'), f('answers', 'Answers', 'json'), f('snapshot', 'Snapshot', 'json'), f('completedAt', 'Completed', 'text'),
  ] },
  activity: { label: 'Activity', title: 'summary', fields: [f('at', 'At'), f('verb', 'Verb'), f('coll', 'Collection'), f('refId', 'Record'), f('summary', 'Summary')] },
  // Prospects are NOT a life_ table. Signed in as the CRM owner they are read live from the existing TSE CRM
  // (crm_companies + crm_opps) and written back with crm_merge. In local mode they live on this device only.
  prospects: { label: 'Prospect', title: 'name', external: true, fields: [
    f('name', 'Business name', 'text', { req: true }), sel('stage', 'Stage', [], { optsFrom: 'stages' }), sel('pipeline', 'Pipeline', ['email', 'web']), sel('priority', 'Priority', ['high', 'medium', 'low']),
    f('nextFollowUp', 'Next follow-up', 'date'), f('nextAction', 'Next action', 'long'),
    f('value', 'Estimated contract value', 'money', { group: 'Value' }), f('mrr', 'Estimated monthly recurring', 'money'), f('score', 'Lead score', 'int', { hide: true }),
    f('industry', 'Industry', 'text', { group: 'Business' }), f('website', 'Website', 'url'), f('location', 'Location'), f('contactName', 'Contact name'), f('contactRole', 'Contact role', 'text', { ext: true }),
    f('email', 'Email', 'email'), f('phone', 'Phone'), f('instagram', 'Social profile'), f('platform', 'Marketing platforms'),
    sel('maturity', 'Marketing maturity', ['none', 'basic', 'active', 'advanced'], { ext: true }), f('source', 'Lead source'),
    f('opportunities', 'Identified opportunities', 'long', { group: 'Research', ext: true }), f('painPoints', 'Pain points', 'long', { ext: true }), f('qualification', 'Qualification rationale', 'long', { ext: true }),
    f('audit', 'Business audit', 'long', { ext: true }), f('competitors', 'Competitor research', 'long', { ext: true }), f('strategy', 'Outreach strategy', 'long', { ext: true }),
    f('mockupUrl', 'Mockups and creative', 'url', { group: 'Outreach' }), f('proposal', 'Proposal details', 'long', { ext: true }), f('links', 'Files and links', 'links', { ext: true }), f('notes', 'Notes', 'long'),
    f('lastContact', 'Last contact', 'text', { hide: true }), f('comms', 'Communication history', 'json', { hide: true }), f('companyId', 'Company', 'text', { hide: true }),
    f('stageChangedAt', 'Stage changed', 'text', { hide: true }), f('onHold', 'On hold', 'bool', { hide: true }), f('lostReason', 'Lost reason', 'text', { hide: true }), f('batch', 'Batch', 'text', { hide: true }),
  ] },
} as const satisfies Record<Coll, { label: string; title: string; fields: readonly Field[]; external?: boolean }>;

export const COLLS = Object.keys(SCHEMA) as Coll[];
/** Collections stored in life_* tables, in foreign-key dependency order (parents first). */
export const SYNCED: Coll[] = ['clients', 'goals', 'projects', 'tasks', 'events', 'deliverables', 'timeEntries', 'invoices', 'expenses', 'savings', 'plans', 'workouts', 'habits', 'notes', 'prompts', 'aiItems', 'reviews', 'activity'];
export const fieldsOf = (c: Coll): readonly Field[] => SCHEMA[c].fields;
export const titleOf = (c: Coll, r?: Rec | null) => (r ? String(r[SCHEMA[c].title] || r.title || r.name || r.vendor || '(untitled)') : '');
export const snake = (s: string) => s.replace(/[A-Z]/g, (m) => '_' + m.toLowerCase());
export const tableOf = (c: Coll) => 'life_' + snake(c);

// ── Settings (one synced document per user) ─────────────────────────────────
export interface Category { id: string; label: string; hue: (typeof HUES)[number] }
export interface Settings {
  /** CRM follow-ups on Today, the Planner, the briefing and the sidebar count. Off until switched on in Settings or on the CRM page. */
  crmOnToday?: boolean;
  /** The one line at the top of the vision board. */
  visionLine?: string;
  name: string; tz: string; theme: 'light' | 'dark' | 'system';
  workHours: ({ start: number; end: number } | null)[]; // Monday-first; null = day off
  categories: Category[]; goalCats: string[];
  revenueTarget: number; outreachTarget: number; trainingTarget: number;
  gstRegistered: boolean; taxReservePct: number; hourlyTarget: number;
  stages: string[]; stageProb: Record<string, number>;
  scoring: { id: string; label: string; test: 'has' | 'eq' | 'gte'; field: string; value?: string; points: number }[];
  widgets: Record<string, boolean>; exercises: { name: string; base: number; perSide: boolean }[];
  onboarded: boolean; demoLoaded: boolean; updatedAt?: string; dayFocus?: Record<string, string>; widgetOrder?: string[];
}
export const DEFAULT_SETTINGS: Settings = {
  name: 'Mel', tz: 'Australia/Perth', theme: 'light',
  workHours: [{ start: 510, end: 1020 }, { start: 510, end: 1020 }, { start: 510, end: 1020 }, { start: 510, end: 1020 }, { start: 510, end: 900 }, null, null],
  categories: [
    { id: 'client', label: 'Client work', hue: 'lav' }, { id: 'meeting', label: 'Meetings', hue: 'blue' }, { id: 'fitness', label: 'Fitness and health', hue: 'sage' },
    { id: 'bizdev', label: 'Business development', hue: 'yel' }, { id: 'personal', label: 'Personal', hue: 'pink' }, { id: 'admin', label: 'Admin', hue: 'grey' },
  ],
  goalCats: [...GOAL_CATS],
  revenueTarget: 0, outreachTarget: 25, trainingTarget: 6, gstRegistered: true, taxReservePct: 25, hourlyTarget: 0,
  stages: DEFAULT_STAGES,
  stageProb: { 'Ready to pitch': 0.05, 'Pitch sent': 0.08, 'Outreach sent': 0.08, 'Follow-up due': 0.1, 'First follow-up': 0.1, 'Second follow-up': 0.1, 'In conversation': 0.3, Replied: 0.3, 'Meeting booked': 0.45, 'Discovery call': 0.45, 'Proposal sent': 0.6, Negotiation: 0.75, Won: 1 },
  scoring: [
    { id: 's1', label: 'Has a named contact', test: 'has', field: 'contactName', points: 15 },
    { id: 's2', label: 'Has a direct email', test: 'has', field: 'email', points: 15 },
    { id: 's3', label: 'Recurring value of $500 a month or more', test: 'gte', field: 'mrr', value: '500', points: 30 },
    { id: 's4', label: 'Already on an email platform', test: 'has', field: 'platform', points: 20 },
    { id: 's5', label: 'Marked high priority', test: 'eq', field: 'priority', value: 'high', points: 20 },
  ],
  widgets: { ladder: true, metrics: true, training: true, habits: true, deadlines: true, briefing: true },
  exercises: [
    { name: 'Back squat', base: 20, perSide: true }, { name: 'Deadlift', base: 20, perSide: true }, { name: 'Bench press', base: 20, perSide: true }, { name: 'Overhead press', base: 20, perSide: true },
    { name: 'Hip thrust', base: 20, perSide: true }, { name: 'Leg press', base: 0, perSide: true }, { name: 'Lat pulldown', base: 0, perSide: false }, { name: 'Seated row', base: 0, perSide: false },
    { name: 'Dumbbell row', base: 0, perSide: false }, { name: 'Romanian deadlift', base: 20, perSide: true }, { name: 'Walking lunge', base: 0, perSide: false }, { name: 'Plank (seconds)', base: 0, perSide: false },
  ],
  onboarded: false, demoLoaded: false,
};
