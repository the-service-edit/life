// Demonstration data. Every record is flagged demo:true and removable in one click (Settings → Data).
// Client names are real; figures, dates and results are NOT — anything numeric lives on "Sample Client (demo figures)".
import { action, create, list, nowIso, quietly, raw, setSettings, settings, update } from './store';
import { stableId } from '../strong/bridge.pure';
import type { Coll, Rec } from './schema';
import { addDays, addMonths, dow, monthStart, quarterEnd, quarterStart, today, weekStart, yearEnd, yearStart } from './dates';

/** WA public holidays for 2027 as reference events (not demo data). King's Birthday is proclaimed each year — confirm on wa.gov.au. */
export const WA_HOLIDAYS_2027: [string, string][] = [
  ['2027-01-01', "New Year's Day"], ['2027-01-26', 'Australia Day'], ['2027-03-01', 'Labour Day (WA)'], ['2027-03-26', 'Good Friday'], ['2027-03-28', 'Easter Sunday'],
  ['2027-03-29', 'Easter Monday'], ['2027-04-25', 'Anzac Day'], ['2027-04-26', 'Anzac Day holiday'], ['2027-06-07', 'Western Australia Day'], ['2027-09-27', "King's Birthday (WA, confirm date)"],
  ['2027-12-25', 'Christmas Day'], ['2027-12-26', 'Boxing Day'], ['2027-12-27', 'Christmas Day holiday'], ['2027-12-28', 'Boxing Day holiday'],
];
export function seedReference() {
  const have = new Set(list('events').filter((e) => e.kind === 'holiday').map((e) => e.date));
  // the id comes from the date, so a second device adds the same record instead of a second copy
  action('Added public holidays', () => { for (const [date, title] of WA_HOLIDAYS_2027) if (!have.has(date) && !raw().db.events.some((e) => e.id === stableId('holiday:' + date))) create('events', { id: stableId('holiday:' + date), title, kind: 'holiday', date, allDay: true, category: 'admin' }, { silent: true }); });
}
/** Earlier versions added the public holidays once per device, so they showed two or three times. Keeps one of each untouched copy (the same one on every device) and removes the rest. */
export function dedupeHolidays(): number {
  const groups = new Map<string, Rec[]>();
  for (const e of list('events')) if (e.kind === 'holiday' && e.allDay && !e.notes && !e.clientId && !e.recur && WA_HOLIDAYS_2027.some(([d, t]) => d === e.date && t === e.title)) { const k = e.date + '|' + e.title; groups.set(k, [...(groups.get(k) || []), e]); }
  const extra = [...groups.values()].flatMap((g) => (g.length > 1 ? [...g].sort((a, b) => a.id.localeCompare(b.id)).slice(1) : []));
  if (extra.length) quietly(() => { for (const e of extra) update('events', e.id, { deletedAt: nowIso() }, { silent: true }); });
  return extra.length;
}

export function seedDemo() {
  const d = today(), ws = weekStart(d), mk = (c: Coll, data: Partial<Rec>) => create(c, { ...data, demo: true }, { silent: true });
  const wd = (n: number) => { let x = addDays(d, n); while (dow(x) > 4) x = addDays(x, 1); return x; };
  action('Loaded demonstration data', () => {
    seedReference();
    // clients — real names, no financial details
    const C: Record<string, Rec> = {};
    for (const [k, name, color, services, tz, industry] of [
      ['cvbs', 'CVBS', 'blue', ['website', 'SEO'], 'Australia/Brisbane', 'Venue finding'], ['jordys', "Jordy's Casuarina", 'peach', ['email marketing', 'social media'], 'Australia/Sydney', 'Hospitality'],
      ['tucker', 'Tucker Casuarina', 'teal', ['social media', 'website'], 'Australia/Sydney', 'Hospitality'], ['sticky', 'Sticky Rice Cooking School', 'pink', ['email marketing'], 'Australia/Adelaide', 'Cooking school'],
      ['foxdog', 'Foxdog Distillery', 'yel', ['email marketing'], 'Australia/Sydney', 'Distillery'], ['lizzy', 'The Last Drop Elizabethan', 'sage', ['email marketing'], 'Australia/Perth', 'Hospitality'],
    ] as const) C[k] = mk('clients', { name, color, services, tz, industry, status: 'active', billing: 'monthly', notes: 'Demo record. Add the retainer, contact and contract details, or import them from the CRM.' });
    const sample = mk('clients', { name: 'Sample Client (demo figures)', color: 'grey', services: ['email marketing'], status: 'active', billing: 'monthly', retainer: 1200, retainerHours: 10, tz: 'Australia/Perth', industry: 'Fictional', startDate: addMonths(d, -3), notes: 'Fictional client that exists only so Finance and profitability have numbers to show. Delete with the rest of the demo data.' });

    // goals — examples only, all marked draft until confirmed or replaced
    const vision = mk('goals', { title: 'My 2027 vision (rewrite this in your own words)', level: 'vision', kind: 'qualitative', category: 'personal', status: 'draft', health: 'not started', start: yearStart(d > '2026-12-15' ? addDays(d, 20) : d), targetDate: yearEnd(d > '2026-12-15' ? addDays(d, 20) : d), description: 'Draft. Rewrite this in your own words: what does the end of 2027 look like?' });
    const y = vision.start, ye = vision.targetDate;
    const gRev = mk('goals', { title: 'One new retainer client every month', level: 'annual', parentId: vision.id, kind: 'measurable', measure: 'won', category: 'business', status: 'draft', startValue: 0, targetValue: 12, unit: 'clients', metric: 'Prospects won', start: y, targetDate: ye, why: 'Predictable recurring revenue.' });
    const gQ = mk('goals', { title: 'Three new retainer clients this quarter', level: 'quarter', parentId: gRev.id, kind: 'measurable', measure: 'won', category: 'business', status: 'draft', startValue: 0, targetValue: 3, unit: 'clients', start: quarterStart(y), targetDate: quarterEnd(y) });
    const gM = mk('goals', { title: 'Convert one qualified prospect this month', level: 'month', parentId: gQ.id, kind: 'measurable', measure: 'won', category: 'business', status: 'draft', startValue: 0, targetValue: 1, unit: 'client', start: monthStart(d), targetDate: addDays(addMonths(monthStart(d), 1), -1) });
    const gW = mk('goals', { title: 'Contact 25 prospects this week', level: 'week', parentId: gM.id, kind: 'measurable', measure: 'outreach', category: 'business', status: 'draft', startValue: 0, targetValue: 25, unit: 'prospects', start: ws, targetDate: addDays(ws, 6) });
    const gFit = mk('goals', { title: 'Finish a half marathon', level: 'annual', parentId: vision.id, kind: 'qualitative', category: 'fitness', status: 'draft', health: 'underway', start: y, targetDate: y.slice(0, 4) + '-05-31' });
    mk('goals', { title: 'Six training sessions this week', level: 'week', parentId: gFit.id, kind: 'measurable', measure: 'workouts', category: 'fitness', status: 'draft', startValue: 0, targetValue: 6, unit: 'sessions', start: ws, targetDate: addDays(ws, 6) });
    mk('goals', { title: 'A personal goal (example of one without a number)', level: 'annual', parentId: vision.id, kind: 'qualitative', category: 'personal', status: 'draft', health: 'not started', start: y, targetDate: ye });
    mk('goals', { title: 'Savings target (set your number)', level: 'annual', parentId: vision.id, kind: 'measurable', measure: 'manual', category: 'financial', status: 'draft', unit: '$', startValue: 0, currentValue: 0, targetValue: null, start: y, targetDate: ye });

    // projects
    const pWeb = mk('projects', { title: 'CVBS venue index', clientId: C.cvbs.id, status: 'active', template: 'website development', start: addDays(d, -14), due: addDays(d, 21), milestones: [{ id: 'a', title: 'Record template agreed', done: true }, { id: 'b', title: 'First ten venues published', done: false }, { id: 'c', title: 'Search and filters', done: false }] });
    const pFlow = mk('projects', { title: 'Sticky Rice welcome flow', clientId: C.sticky.id, status: 'active', template: 'marketing automation', start: addDays(d, -7), due: addDays(d, 14) });

    // tasks
    const T = (title: string, x: Partial<Rec>) => mk('tasks', { title, status: 'todo', ...x });
    T('Send Foxdog campaign for approval', { priority: 'must', date: d, start: 510, duration: 45, clientId: C.foxdog.id, category: 'client', focusDate: d });
    T('Publish next venue record', { priority: 'must', date: d, start: 615, duration: 90, clientId: C.cvbs.id, projectId: pWeb.id, category: 'client', focusDate: d });
    T('Five personalised pitches', { priority: 'must', date: d, start: 780, duration: 75, category: 'bizdev', goalId: gW.id, recur: { freq: 'weekdays' }, focusDate: d });
    T('Draft welcome flow, email 2', { priority: 'should', date: d, duration: 60, clientId: C.sticky.id, projectId: pFlow.id, category: 'client' });
    T('Send the monthly invoice', { priority: 'should', date: d, duration: 10, clientId: C.lizzy.id, category: 'admin', recur: { freq: 'monthly' } });
    T('Book a birthday dinner', { priority: 'should', date: d, duration: 10, category: 'personal' });
    T('Tidy the image-generation prompts', { priority: 'could', date: d, duration: 20, category: 'admin' });
    T('Schedule Tucker posts for next week', { priority: 'should', date: wd(1), duration: 60, clientId: C.tucker.id, category: 'client', recur: { freq: 'weekly' } });
    T("Schedule Jordy's stories", { priority: 'should', date: wd(2), duration: 45, clientId: C.jordys.id, category: 'client', recur: { freq: 'weekly' } });
    T('Reconcile receipts', { priority: 'could', date: wd(3), duration: 30, category: 'admin', due: wd(5) });
    T('Chase logo files', { status: 'waiting', waitingOn: 'Foxdog', clientId: C.foxdog.id, category: 'client', date: addDays(d, -2) });
    T('Quote for a second flow', { status: 'waiting', waitingOn: 'Sticky Rice reply', clientId: C.sticky.id, category: 'client' });
    T('Idea: one-page offer', { status: 'inbox' }); T('Look at an event entry', { status: 'inbox' }); T('Renew domain', { status: 'inbox', due: addDays(d, 9) });
    T('Write up a new offer idea', { status: 'someday', category: 'bizdev' });
    T('Overdue example: send December report', { priority: 'should', date: addDays(d, -2), due: addDays(d, -1), duration: 40, clientId: C.cvbs.id, category: 'client' });
    T('Weekly review', { priority: 'should', date: addDays(ws, 4) < d ? addDays(ws, 11) : addDays(ws, 4), duration: 30, category: 'admin', recur: { freq: 'weekly' } });

    // events (interstate meeting shows timezone handling; personal time is protected)
    mk('events', { title: 'Sticky Rice check-in', kind: 'meeting', category: 'meeting', date: d, start: 720, duration: 30, tz: 'Australia/Adelaide', clientId: C.sticky.id, notes: 'Entered in Adelaide time; shown in yours.' });
    mk('events', { title: 'Dinner out', kind: 'event', category: 'personal', date: d, start: 1080, duration: 90, protected: true });
    mk('events', { title: 'CVBS fortnightly call', kind: 'meeting', category: 'meeting', date: wd(1), start: 600, duration: 45, tz: 'Australia/Brisbane', clientId: C.cvbs.id, recur: { freq: 'fortnightly' } });
    mk('events', { title: 'Family birthday (demo date, edit me)', kind: 'birthday', category: 'personal', date: addDays(d, 23), allDay: true, recur: { freq: 'yearly' } });
    mk('events', { title: 'Trip (demo dates)', kind: 'trip', category: 'personal', date: addDays(d, 54), endDate: addDays(d, 60), allDay: true });
    mk('events', { title: 'Half marathon (set your race date)', kind: 'race', category: 'fitness', date: y.slice(0, 4) + '-05-16', allDay: true });
    mk('events', { title: 'BAS due (confirm with your accountant)', kind: 'financial', category: 'admin', date: y.slice(0, 4) + '-02-28', allDay: true });
    mk('events', { title: 'Foxdog campaign window', kind: 'campaign', category: 'client', date: addDays(d, 10), endDate: addDays(d, 17), allDay: true, clientId: C.foxdog.id });

    // deliverables
    const D = (title: string, clientId: string, x: Partial<Rec>) => mk('deliverables', { title, clientId, status: 'planned', ...x });
    D('Monthly campaign', C.foxdog.id, { type: 'email campaign', date: addDays(d, 4), status: 'awaiting approval', recur: { freq: 'monthly' }, duration: 120 });
    D('Monthly campaign', C.lizzy.id, { type: 'email campaign', date: addDays(d, 8), status: 'in production', recur: { freq: 'monthly' }, duration: 120 });
    D('Welcome flow', C.sticky.id, { type: 'email flow', date: addDays(d, 12), projectId: pFlow.id, duration: 180 });
    D('Week of posts', C.tucker.id, { type: 'social post', date: wd(2), recur: { freq: 'weekly' }, pillar: 'Menu', duration: 60 });
    D('Week of stories', C.jordys.id, { type: 'story', date: wd(3), recur: { freq: 'weekly' }, duration: 45 });
    D('Venue records batch', C.cvbs.id, { type: 'web page', date: addDays(d, 6), projectId: pWeb.id, duration: 240 });
    D('Sample campaign (results are invented)', sample.id, { type: 'email campaign', date: addDays(d, -20), status: 'live', completedAt: addDays(d, -20), subject: 'Example subject line', audience: 'All subscribers', revenue: 1840, openRate: 46, clickRate: 3.8, convRate: 1.1, analysis: 'Invented figures to show the layout.' });

    // finance — fictional client only
    for (let i = 3; i >= 1; i--) mk('invoices', { number: `DEMO-00${4 - i}`, clientId: sample.id, kind: 'retainer', amount: 1200, gst: true, status: 'paid', issued: addMonths(monthStart(d), -i), due: addDays(addMonths(monthStart(d), -i), 14), paidOn: addDays(addMonths(monthStart(d), -i), 9) });
    mk('invoices', { number: 'DEMO-004', clientId: sample.id, kind: 'retainer', amount: 1200, gst: true, status: 'sent', issued: monthStart(d), due: addDays(monthStart(d), 14), recur: { freq: 'monthly' } });
    mk('invoices', { number: 'DEMO-005', clientId: sample.id, kind: 'project', amount: 900, gst: true, status: 'draft', issued: d, due: addDays(d, 14), notes: 'Fictional one-off project.' });
    for (let i = 2; i >= 0; i--) { mk('expenses', { vendor: 'Example design tool (demo)', amount: 22, gstIncluded: true, date: addDays(addMonths(monthStart(d), -i), 3), category: 'software', recurring: 'monthly' }); mk('expenses', { vendor: 'Example email platform (demo)', amount: 66, gstIncluded: true, date: addDays(addMonths(monthStart(d), -i), 5), category: 'software', recurring: 'monthly', clientId: sample.id }); }
    for (const [n, m, note] of [[-12, 150, 'Campaign build'], [-9, 90, 'Revisions'], [-3, 120, 'Flow planning'], [-1, 45, 'Reporting']] as const) mk('timeEntries', { date: addDays(d, n), minutes: m, clientId: sample.id, note, billable: true });
    mk('savings', { name: 'Emergency fund (demo: set your own)', kind: 'savings', target: null, current: null });

    // training — planned sessions only; nothing is marked done and no health numbers are invented
    const plan = mk('plans', { name: 'Half marathon base (demo)', sport: 'run', startDate: ws, weeks: 2, template: [[{ type: 'strength', title: 'Gym: lower', duration: 50 }], [{ type: 'run', title: 'Easy run', duration: 40 }], [{ type: 'strength', title: 'Gym: upper', duration: 50 }], [{ type: 'run', title: 'Tempo run', duration: 45 }], [{ type: 'strength', title: 'Gym: full body', duration: 50 }], [{ type: 'run', title: 'Long run', duration: 75 }], []] });
    for (let i = 0; i < 14; i++) { const date = addDays(ws, i); if (date < d) continue; for (const s of (plan.template[i % 7] || []) as any[]) mk('workouts', { title: s.title, type: s.type, status: 'planned', date, start: s.type === 'run' ? 360 : 1020, duration: s.duration, planId: plan.id }); }
    mk('habits', { title: 'Plan tomorrow before shutting down', cadence: 'weekdays', target: 5, log: [] }); mk('habits', { title: 'One thing out of the house', cadence: 'daily', target: 7, log: [] });

    // second brain, AI workspace
    mk('notes', { title: 'Offer idea', kind: 'business idea', body: 'Describe the offer, who it is for and how you would test it.', tags: ['offer'], pinned: true });
    mk('notes', { title: 'Gift idea', kind: 'gift idea', body: 'Add ideas here as they come up.' });
    mk('notes', { title: 'Reading list', kind: 'reading', body: 'Add books and articles.' });
    mk('notes', { title: 'Brain dump', kind: 'brain dump', body: 'I need to finish the CVBS website, follow up with three prospects, organise a birthday, do Tucker\'s content and fit in a run.' });
    const pr = mk('prompts', { title: 'Prospect research → CRM import JSON', category: 'lead generation', tool: 'Claude', tags: ['crm'], body: 'Research [N] [business type] in [region] that would benefit from retainer email marketing.\nReturn ONLY a JSON array. Each item must use exactly these keys:\nname, industry, website, location, contactName, contactRole, email, instagram, platform, maturity (none|basic|active|advanced), opportunities, painPoints, mrr (number, AUD), source, notes.\nLeave a value as an empty string if you cannot verify it. Do not guess emails.', versions: [] });
    mk('prompts', { title: 'Email campaign brief', category: 'email marketing', tool: 'Claude', body: 'Brand: [client]\nAudience and segment: [who]\nObjective: [one measurable outcome]\nOffer and deadline: [details]\nBrand voice: [paste from Client Studio]\nWrite: 3 subject lines with preview text, then the email in sections (hero, body, CTA). Australian English. No filler.', versions: [] });
    mk('prompts', { title: 'Business audit outline', category: 'business audits', tool: 'Fable', body: 'Audit [business] ([website]).\nCover: site speed and conversion paths, email capture and welcome sequence, last 10 social posts, booking or checkout friction, three competitors.\nFor each finding give: evidence, estimated impact, fix, effort (S/M/L). Finish with the three changes that would pay for a retainer.', versions: [] });
    mk('aiItems', { title: 'Brewery prospect batch', tool: 'Claude', status: 'prompt ready', objective: 'Twenty qualified brewery leads as CRM import JSON.', promptId: pr.id, prompt: pr.body, nextAction: 'Run it, then import the JSON in CRM → Import.' });
    mk('aiItems', { title: 'Foxdog hero imagery', tool: 'Higgsfield', status: 'review required', clientId: C.foxdog.id, objective: 'Three hero frames, product hard-locked.', nextAction: 'Pick one, request a 4:5 crop.' });

    // prospects — fictional businesses, local demo only (replaced by the live TSE CRM when you sign in as its owner)
    const st = settings().stages;
    for (const [name, stage, mrr, nf, pri, contact, lc] of [
      ['Saltbush Brewing (demo)', st[5], 750, 0, 'high', 'Alex Demo', -3], ['Harbour Lane Wines (demo)', st[5], 750, -1, 'medium', 'Sam Demo', -5], ['Quokka Coffee Roasters (demo)', st[7], 950, 0, 'high', 'Jo Demo', -1],
      ['Tideline Distilling (demo)', st[4], 750, 2, 'medium', '', null], ['North Mole Bakery (demo)', st[1], 500, 5, 'low', 'Pat Demo', null], ['Karri Ridge Retreat (demo)', st[0], 0, null, 'low', '', null],
      ['Limestone Kitchen (demo)', st[9], 1200, 3, 'high', 'Kim Demo', -2], ['Swan Valley Honey (demo)', st[12], 500, null, 'low', '', -30],
    ] as const) mk('prospects', { name, stage, pipeline: 'email', mrr, priority: pri, contactName: contact, email: contact ? 'hello@example.com' : '', website: 'https://example.com', location: 'Perth, WA', industry: 'Demo', platform: mrr > 700 ? 'Klaviyo' : '', source: 'Demo data', nextFollowUp: nf == null ? null : addDays(d, nf), nextAction: nf == null ? '' : 'Send the follow-up', lastContact: lc == null ? null : addDays(d, lc), stageChangedAt: addDays(d, lc ?? -1) });
  });
  setSettings({ demoLoaded: true });
}
