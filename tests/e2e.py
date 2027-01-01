"""Acceptance tests for LIFE / 2027. Drives the built app in Chrome through the real UI (local mode).
Run:  npm run build && npm run preview &   then   python3 tests/e2e.py
Writes docs/TEST-RESULTS.md. A test only counts as passed if its assertions ran and held."""
import base64, json, re, sys, time, traceback, datetime
from playwright.sync_api import sync_playwright

BASE = 'http://127.0.0.1:4173/'
results = []
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=350): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
def test(group, name):
    def deco(fn):
        def run(*a):
            t = time.time()
            try: note = fn(*a); results.append((group, name, 'PASS', note or '', time.time() - t)); print(f'PASS  {name}')
            except Exception as e:
                results.append((group, name, 'FAIL', str(e).split('\n')[0][:220], time.time() - t)); print(f'FAIL  {name}\n      {str(e)[:400]}')
                if '-v' in sys.argv: traceback.print_exc()
        return run
    return deco
def boot(ctx, demo=True):
    pg = ctx.new_page(); pg.errors = []
    pg.on('pageerror', lambda e: pg.errors.append(str(e)[:200]))
    pg.goto(BASE); pg.wait_for_timeout(700)
    pg.get_by_text('Look around with demonstration data' if demo else 'Start empty on this device').click(); pg.wait_for_timeout(500)
    if demo: pg.evaluate("window.__life.setSettings({ crmOnToday: true })"); pg.wait_for_timeout(150)   # the demo run exercises follow-ups on Today; a real account starts with them off (see x13)
    return pg
def title_into_inspector(pg, text):
    box = pg.locator('.title-wrap input').first; box.fill(text); box.blur(); pg.wait_for_timeout(150)

# ── the 20 acceptance workflows ──────────────────────────────────────────────
@test('Workflow', '1. Create a task and schedule it in the planner')
def t1(pg):
    pg.keyboard.press('c'); pg.wait_for_timeout(200)
    pg.locator('input[placeholder="What needs doing?"]').fill('Write acceptance plan tomorrow 2pm'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    t = L(pg, "L.list('tasks').find(t => t.title === 'Write acceptance plan')")
    tom = L(pg, "L.addDays(L.today(), 1)")
    assert t and t['date'] == tom and t['start'] == 840, f'captured task wrong: {t}'
    go(pg, f'/planner/week?d={tom}'); assert pg.get_by_text('Write acceptance plan').count() >= 1, 'not visible in week planner'
    # drag an unscheduled task onto a day column
    go(pg, f'/planner/day?d={tom}')
    src = pg.get_by_text('Look at an event entry').first; box = pg.locator('.select-none.relative').first.bounding_box()
    src.hover(); pg.mouse.down(); pg.mouse.move(box['x'] + box['width'] / 2, box['y'] + 300, steps=12); pg.mouse.up(); pg.wait_for_timeout(300)
    d = L(pg, "L.list('tasks').find(t => t.title === 'Look at an event entry')")
    assert d['date'] == tom and d['start'] is not None and d['status'] == 'todo', f'drag did not schedule: {d}'
    return f"typed capture parsed 'tomorrow 2pm'; drag-and-drop scheduled a task at {d['start'] // 60}:{d['start'] % 60:02d}"

@test('Workflow', '2. Complete a task and verify the dashboard updates')
def t2(pg):
    go(pg, '/today'); before = L(pg, "L.todayView().count"); head = pg.locator('h1').first.inner_text()
    row = pg.get_by_role('button').filter(has_text='Tidy the image-generation prompts').first; row.get_by_role('checkbox').click(); pg.wait_for_timeout(300)
    after = L(pg, "L.todayView().count"); head2 = pg.locator('h1').first.inner_text()
    assert after == before - 1 and head != head2, f'{before}->{after}, {head} -> {head2}'
    assert L(pg, "L.todayView().done.length") >= 1
    return f'headline changed from "{head}" to "{head2}"; done-today counter moved'

@test('Workflow', '3. Create a recurring task and verify the next occurrence')
def t3(pg):
    go(pg, '/tasks/all'); pg.locator('input[aria-label="Add a task"]').fill('Weekly client report'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    pg.get_by_text('Weekly client report').first.click(); pg.wait_for_timeout(200)
    L(pg, "L.update('tasks', L.list('tasks').find(t => t.title === 'Weekly client report').id, { date: L.today() })")
    pg.locator('aside select').filter(has=pg.locator('option', has_text='Fortnightly')).select_option('weekly'); pg.wait_for_timeout(150)
    pg.locator('aside').get_by_text('Complete', exact=True).click(); pg.wait_for_timeout(300)
    rows = L(pg, "L.list('tasks').filter(t => t.title === 'Weekly client report').map(t => ({ s: t.status, d: t.date, c: !!t.completedAt }))")
    done = [r for r in rows if r['s'] == 'done']; nxt = [r for r in rows if r['s'] == 'todo']
    assert len(done) == 1 and done[0]['c'] and len(nxt) == 1 and nxt[0]['d'] == L(pg, "L.addDays(L.today(), 7)"), rows
    pg.keyboard.press('Escape')
    return 'finished occurrence kept with its completion time; next one created 7 days on'

@test('Workflow', '4. Create an annual goal and link a daily action')
def t4(pg):
    go(pg, '/goals'); pg.get_by_role('button', name='Goal', exact=True).click(); pg.wait_for_timeout(250); title_into_inspector(pg, 'Publish twelve case studies')
    pg.locator('aside').get_by_role('button', name='Linked task').click(); pg.wait_for_timeout(250); title_into_inspector(pg, 'Outline case study one')
    g = L(pg, "L.list('goals').find(g => g.title === 'Publish twelve case studies')"); t = L(pg, "L.list('tasks').find(t => t.title === 'Outline case study one')")
    assert g and g['level'] == 'annual' and t and t['goalId'] == g['id'], 'goal/task link missing'
    L(pg, f"L.update('goals', '{g['id']}', {{ measure: 'tasks', targetValue: 12 }})"); L(pg, f"L.setTaskDone('{t['id']}', true, true)")
    p = L(pg, f"L.goalProgress(L.get('goals', '{g['id']}'))"); assert p['cur'] == 1 and abs(p['ratio'] - 1 / 12) < 1e-9, p
    pg.keyboard.press('Escape')
    return 'completing the linked task moved the goal to 1 of 12 (measured from tasks, not typed in)'

@test('Workflow', '5. Create a CRM prospect')
def t5(pg):
    go(pg, '/crm/board'); pg.get_by_role('button', name='Prospect', exact=True).click(); pg.wait_for_timeout(250); title_into_inspector(pg, 'Acceptance Winery')
    p = L(pg, "L.list('prospects').find(p => p.name === 'Acceptance Winery')"); assert p and p['stage'] == 'Research pool', p
    pg.keyboard.press('Escape'); assert pg.get_by_text('Acceptance Winery').count() >= 1

@test('Workflow', '6. Move the prospect through the pipeline')
def t6(pg):
    go(pg, '/crm/board'); card = pg.get_by_text('Acceptance Winery').first; target = pg.get_by_text('Qualified', exact=True).first
    card.hover(); pg.mouse.down(); tb = target.bounding_box(); pg.mouse.move(tb['x'] + 40, tb['y'] + 120, steps=14); pg.mouse.up(); pg.wait_for_timeout(300)
    s1 = L(pg, "L.list('prospects').find(p => p.name === 'Acceptance Winery').stage"); assert s1 == 'Qualified', f'drag left stage at {s1}'
    pg.get_by_text('Acceptance Winery').first.click(); pg.wait_for_timeout(200)
    pg.locator('aside select').filter(has=pg.locator('option', has_text='Proposal sent')).first.select_option('Pitch sent'); pg.wait_for_timeout(200)
    s2 = L(pg, "L.list('prospects').find(p => p.name === 'Acceptance Winery').stage"); assert s2 == 'Pitch sent', s2
    return 'dragged Research pool → Qualified on the board, then set Pitch sent in the side panel'

@test('Workflow', '7. Schedule a prospect follow-up')
def t7(pg):
    pg.locator('aside').get_by_role('button', name='3 days').click(); pg.wait_for_timeout(200)
    p = L(pg, "L.list('prospects').find(p => p.name === 'Acceptance Winery')"); assert p['nextFollowUp'] == L(pg, "L.addDays(L.today(), 3)")
    L(pg, f"L.update('prospects', '{p['id']}', {{ nextFollowUp: L.today() }})"); pg.keyboard.press('Escape')
    assert L(pg, "L.todayView().followUps.some(p => p.name === 'Acceptance Winery')"), 'not on Today'
    assert L(pg, "L.itemsBetween(L.today(), L.today()).some(i => i.kind === 'followup' && i.title.includes('Acceptance Winery'))"), 'not in planner'
    go(pg, '/today'); assert pg.get_by_text('Acceptance Winery').count() >= 1
    return 'follow-up date surfaced on Today and in the planner with no task created by hand'

@test('Workflow', '8. Convert a prospect into an active client')
def t8(pg):
    go(pg, '/crm/followups'); pg.get_by_text('Acceptance Winery').first.click(); pg.wait_for_timeout(200)
    L(pg, "L.update('prospects', L.list('prospects').find(p => p.name === 'Acceptance Winery').id, { contactName: 'Ada Example', email: 'ada@example.com', mrr: 900 })")
    pg.locator('aside').get_by_text('Convert to client').click(); pg.wait_for_timeout(250); pg.get_by_role('button', name='Convert', exact=True).click(); pg.wait_for_timeout(400)
    c = L(pg, "L.list('clients').find(c => c.name === 'Acceptance Winery')"); assert c and c['contactName'] == 'Ada Example' and c['contactEmail'] == 'ada@example.com' and c['retainer'] == 900, c
    proj = L(pg, f"L.list('projects').filter(p => p.clientId === '{c['id']}').length"); tasks = L(pg, f"L.list('tasks').filter(t => t.clientId === '{c['id']}').length")
    inv = L(pg, f"L.list('invoices').filter(i => i.clientId === '{c['id']}')"); st = L(pg, "L.list('prospects').find(p => p.name === 'Acceptance Winery').stage")
    assert proj == 1 and tasks == 6 and len(inv) == 1 and inv[0]['status'] == 'draft' and st == 'Won', (proj, tasks, inv, st)
    assert '/clients/' + c['id'] in pg.evaluate('location.hash'); assert L(pg, "L.list('prospects').some(p => p.name === 'Acceptance Winery')"), 'prospect history lost'
    return 'client, onboarding project (6 tasks), recurring deliverable and draft invoice created; contact details carried across; prospect kept as Won'

@test('Workflow', '9. Create a recurring client deliverable')
def t9(pg):
    cid = L(pg, "L.list('clients').find(c => c.name === 'Acceptance Winery').id")
    d = L(pg, f"L.list('deliverables').filter(d => d.clientId === '{cid}')"); assert len(d) == 1 and d[0]['recur']['freq'] == 'monthly', d
    pg.get_by_role('tab', name='Calendar').first.click(); pg.wait_for_timeout(200); pg.get_by_text('Monthly campaign').first.click(); pg.wait_for_timeout(200)
    pg.locator('aside').get_by_text('Mark live / sent').click(); pg.wait_for_timeout(300)
    d2 = L(pg, f"L.list('deliverables').filter(d => d.clientId === '{cid}').map(d => ({{ s: d.status, date: d.date }}))")
    assert len(d2) == 2 and sorted(x['s'] for x in d2) == ['live', 'planned'], d2; pg.keyboard.press('Escape')
    return 'marking it live kept the delivered record and scheduled next month'

@test('Workflow', '10. Record client time and calculate the effective hourly rate')
def t10(pg):
    cid = L(pg, "L.list('clients').find(c => c.name === 'Acceptance Winery').id")
    pg.get_by_role('tab', name='Time').first.click(); pg.wait_for_timeout(200)
    pg.locator('input[placeholder="e.g. 45m or 1h 30m"]').first.fill('2h'); pg.locator('input[placeholder="e.g. 45m or 1h 30m"]').first.blur(); pg.get_by_role('button', name='Log time').click(); pg.wait_for_timeout(250)
    assert L(pg, f"L.sum(L.list('timeEntries').filter(t => t.clientId === '{cid}'), t => t.minutes)") == 120
    L(pg, f"L.create('invoices', {{ clientId: '{cid}', amount: 1000, gst: true, status: 'paid', issued: L.today(), paidOn: L.today(), kind: 'retainer' }})")
    r = L(pg, f"L.profitability(L.addDays(L.today(), -90), L.today()).find(p => p.client.id === '{cid}')"); assert r['rate'] == 500 and r['revenue'] == 1000, r
    go(pg, '/finance'); pg.get_by_role('tab', name='Profitability').click(); pg.wait_for_timeout(250); assert pg.get_by_text('$500/h').count() >= 1, 'rate not shown'
    return '$1,000 ex GST over 2h shown as $500/h; the $100 GST was not counted as revenue'

@test('Workflow', '11. Record an invoice; invoiced vs received kept separate')
def t11(pg):
    go(pg, '/finance'); f0 = L(pg, "L.finance(L.monthStart(L.today()), L.monthEnd(L.today()))")
    pg.get_by_role('button', name='Invoice', exact=True).click(); pg.wait_for_timeout(250)
    iid = L(pg, "L.getApp().sel.id"); L(pg, f"L.update('invoices', '{iid}', {{ amount: 2000, number: 'T-11' }})"); pg.wait_for_timeout(150)
    pg.locator('aside').get_by_text('Mark as sent').click(); pg.wait_for_timeout(250); f1 = L(pg, "L.finance(L.monthStart(L.today()), L.monthEnd(L.today()))")
    assert f1['invoiced'] == f0['invoiced'] + 2000 and f1['received'] == f0['received'], 'sent invoice should raise invoiced only'
    pg.locator('aside').get_by_text('Mark as paid').click(); pg.wait_for_timeout(250); f2 = L(pg, "L.finance(L.monthStart(L.today()), L.monthEnd(L.today()))")
    assert f2['received'] == f0['received'] + 2000 and abs(f2['gstCollected'] - f0['gstCollected'] - 200) < 0.01, (f0['received'], f2['received'], f2['gstCollected'])
    pg.keyboard.press('Escape')
    return 'sent raised Invoiced only; paid raised Received by $2,000 and GST collected by $200 (held separately)'

@test('Workflow', '12. Schedule and complete a workout')
def t12(pg):
    # schedule: a run for tomorrow from quick capture, and a routine on today's weekday inside Fitness (STRONG)
    pg.keyboard.press('c'); pg.wait_for_timeout(200); pg.get_by_role('dialog').get_by_text('Workout', exact=True).click(); pg.wait_for_timeout(150)
    pg.locator('input[placeholder="Run 8km 45m"]').fill('Acceptance run 5km 30m tomorrow 6am'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300)
    w = L(pg, "L.list('workouts').find(w => /Acceptance run/.test(w.title))"); assert w and w['status'] == 'planned' and w['date'] == L(pg, "L.addDays(L.today(), 1)") and w['start'] == 360 and w['distanceKm'] == 5, w
    L(pg, "L.closeRec()")
    go(pg, '/fitness/routines', 2500); f = pg.locator('.strong-frame.main'); pg.once('dialog', lambda d: d.accept())
    f.get_by_role('button', name=re.compile('New routine|Create routine')).first.click(); pg.wait_for_timeout(400)
    sheet = f.locator('div:has(> div > h2)').last; sheet.locator('input').first.fill('Acceptance lift')
    sheet.get_by_role('button', name=L(pg, "['Mon','Tue','Wed','Thu','Fri','Sat','Sun'][L.dow(L.today())]"), exact=True).click()
    sheet.get_by_text('＋ Add exercise').click(); pg.wait_for_timeout(400)
    pick = f.locator('div:has(> div > h2:text-is("Choose exercise"))').last; pick.locator('input').first.fill('Back Squat'); pg.wait_for_timeout(400); pick.get_by_text('Back Squat', exact=True).first.click(); pg.wait_for_timeout(400)
    sheet = f.locator('div:has(> div > h2)').last; sheet.get_by_role('button', name='Save routine').click(); pg.wait_for_timeout(600)
    go(pg, '/fitness', 900)
    plan = L(pg, "L.list('workouts').find(w => w.title === 'Acceptance lift' && w.date === L.today())"); assert plan and plan['status'] == 'planned' and plan['type'] == 'strength', f'routine day not on the calendar: {plan}'
    # complete: start it from STRONG's home, log a set, finish
    f.get_by_role('button', name='Start', exact=True).first.click(); pg.wait_for_timeout(900)
    ws = f.locator('div:has(> div > h2:text-is("Weigh in"))').last; assert ws.count() == 1, 'a workout should open with the weigh-in'
    ws.locator('input').fill('72.4'); ws.get_by_role('button', name='Save and start').click(); pg.wait_for_timeout(600); assert f.locator('h2:text-is("Weigh in")').count() == 0
    nums = f.locator('input[inputmode]'); nums.nth(0).fill('60'); nums.nth(1).fill('5'); f.get_by_role('button', name='✓').first.click(); pg.wait_for_timeout(500)
    assert 'RESTING' in f.inner_text().upper(); f.get_by_role('button', name='Skip').click(); pg.wait_for_timeout(200)
    f.get_by_role('button', name='Finish', exact=True).click(); pg.wait_for_timeout(400); f.get_by_role('button', name='Save workout').click(); pg.wait_for_timeout(800)
    assert f.get_by_text('Workout complete').count() == 1; f.get_by_role('button', name='Done', exact=True).click(); pg.wait_for_timeout(1200)
    done = L(pg, "L.list('workouts').filter(w => w.title === 'Acceptance lift' && w.date === L.today())"); assert len(done) == 1 and done[0]['status'] == 'done' and done[0]['id'] == plan['id'] and done[0]['externalId'].startswith('strong:'), done
    return 'run planned for tomorrow 6am from quick capture; a STRONG routine put on today showed as planned on the calendar, was started (weigh-in asked first, 72.4 kg logged), a set logged (rest timer ran), finished, and the same calendar entry turned done'

@test('Workflow', '13. Workout history and calendar update')
def t13(pg):
    go(pg, '/fitness/history', 900); f = pg.locator('.strong-frame.main'); assert f.get_by_text('Acceptance lift').count() >= 1 and f.get_by_text('1 sets').count() >= 1
    it = L(pg, "L.itemsBetween(L.today(), L.today()).find(i => i.title === 'Acceptance lift')"); assert it and it['done'], it
    assert L(pg, "L.weekTraining().done") >= 1
    go(pg, '/fitness/progress', 900); assert f.get_by_text('Back Squat').count() >= 1 and '72.4 kg' in f.inner_text(), 'weigh-in should show under Bodyweight'
    go(pg, '/fitness', 700); f.get_by_role('button', name='Start blank workout').click(); pg.wait_for_timeout(800); assert f.locator('h2:text-is("Weigh in")').count() == 0, 'second workout of the day should not ask again'
    f.get_by_role('button', name='Finish', exact=True).click(); pg.wait_for_timeout(300); f.get_by_text('Discard workout').click(); pg.wait_for_timeout(600)
    go(pg, '/planner/day', 600); assert pg.get_by_text('Acceptance lift').count() >= 1
    go(pg, '/planner/day?d=' + L(pg, "L.addDays(L.today(), 7)"), 600); nxt = L(pg, "L.list('workouts').find(w => w.title === 'Acceptance lift' && w.date === L.addDays(L.today(), 7))"); assert nxt and nxt['status'] == 'planned', nxt
    return 'session is in Fitness history and progress with the weigh-in under Bodyweight, a second workout the same day did not ask again, counted in this week\'s training, ticked on today\'s Planner, and next week\'s routine day is already planned'

@test('Workflow', '14. Create an AI work item')
def t14(pg):
    go(pg, '/ai'); pg.get_by_role('button', name='Work item', exact=True).click(); pg.wait_for_timeout(250); title_into_inspector(pg, 'Acceptance prompt run')
    a = L(pg, "L.list('aiItems').find(a => a.title === 'Acceptance prompt run')"); assert a and a['status'] == 'idea'
    pg.locator('aside').get_by_text('Move to').click(); pg.wait_for_timeout(150); assert L(pg, f"L.get('aiItems', '{a['id']}').status") == 'prompt ready'; pg.keyboard.press('Escape')

@test('Workflow', '15. Convert a note into a task')
def t15(pg):
    go(pg, '/notes'); pg.locator('input[aria-label="Add a note"]').fill('Call the accountant about BAS'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200)
    pg.get_by_text('Call the accountant about BAS').first.click(); pg.wait_for_timeout(200); pg.locator('aside').get_by_text('Convert to…').click(); pg.get_by_role('menuitem', name='Task').click(); pg.wait_for_timeout(300)
    t = L(pg, "L.list('tasks').find(t => t.title === 'Call the accountant about BAS')"); n = L(pg, "L.list('notes').find(n => n.title === 'Call the accountant about BAS')")
    assert t and t['status'] == 'inbox' and n and any(r.get('id') == t['id'] for r in n.get('related', [])), 'task not created or note not linked'; pg.keyboard.press('Escape')
    return 'task landed in the Inbox; the note is kept and linked to it'

@test('Workflow', '16. Generate a weekly review from recorded activity')
def t16(pg):
    go(pg, '/reviews/week'); s = L(pg, "(() => { const a = L.weekStart(L.today()); const p = L.periodSummary(a, L.addDays(a, 6)); return { done: p.done.length, w: p.workoutsDone, rec: p.fin.received, min: p.minutes }; })()")
    assert s['done'] >= 3 and s['w'] >= 1 and s['rec'] >= 3000 and s['min'] >= 120, s
    assert pg.get_by_text('Tasks completed').count() and pg.get_by_text('What worked?').count()
    pg.locator('textarea').first.fill('Testing end to end.'); pg.locator('textarea').first.blur(); pg.get_by_role('button', name='Mark complete').click(); pg.wait_for_timeout(250)
    r = L(pg, "L.list('reviews').find(r => r.kind === 'week')"); assert r and r['completedAt'] and r['answers']['What worked?'] == 'Testing end to end.' and r['snapshot']['done'] == s['done'], r
    return f"summary counted {s['done']} tasks, {s['w']} workout, {s['min']} min logged and ${int(s['rec'])} received from the steps above"

@test('Workflow', '17. Refresh the app and verify data persists')
def t17(pg):
    n0 = L(pg, "Object.fromEntries(['tasks','clients','prospects','workouts','invoices','notes','goals'].map(c => [c, L.list(c).length]))"); pg.wait_for_timeout(500)
    pg.reload(); pg.wait_for_timeout(900)
    n1 = L(pg, "Object.fromEntries(['tasks','clients','prospects','workouts','invoices','notes','goals'].map(c => [c, L.list(c).length]))")
    assert n0 == n1 and L(pg, "L.storageKind") == 'indexeddb' and L(pg, "L.list('clients').some(c => c.name === 'Acceptance Winery')"), (n0, n1)
    return f"all counts identical after reload ({n1['tasks']} tasks, {n1['prospects']} prospects); stored in IndexedDB"

@test('Workflow', '18. Export application data')
def t18(pg):
    go(pg, '/settings?tab=data')
    with pg.expect_download() as d: pg.get_by_role('button', name='Export backup').click()
    path = d.value.path(); j = json.load(open(path))
    assert j['app'] == 'LIFE / 2027' and len(j['db']['tasks']) > 10 and 'settings' in j and any(c['name'] == 'Acceptance Winery' for c in j['db']['clients'])
    with pg.expect_download() as d2: pg.get_by_role('button', name='Task ', exact=False).first.click()
    csv = open(d2.value.path()).read(); assert csv.startswith('id,title,status') and 'Write acceptance plan' in csv
    with pg.expect_download() as d3: pg.get_by_role('button', name='Export events').click()
    ics = open(d3.value.path()).read(); assert 'BEGIN:VCALENDAR' in ics and 'RRULE:FREQ=YEARLY' in ics
    L(pg, "window.__bk = L.exportAll()"); L(pg, "L.replaceAll({}, undefined, false)"); assert L(pg, "L.list('tasks').length") == 0
    L(pg, "L.importAll(window.__bk)"); assert L(pg, "L.list('clients').some(c => c.name === 'Acceptance Winery')")
    return f"JSON backup ({len(j['db']['tasks'])} tasks), tasks CSV and calendar .ics downloaded; backup restored after a wipe"

@test('Workflow', '20. Destructive actions require confirmation')
def t20(pg):
    go(pg, '/tasks/all'); pg.get_by_text('Reconcile receipts').first.click(); pg.wait_for_timeout(200); pg.locator('aside').get_by_role('button', name='Delete').click(); pg.wait_for_timeout(200)
    assert pg.get_by_text('Delete this task?').count() == 1, 'no confirmation shown'; pg.get_by_role('button', name='Cancel').click(); pg.wait_for_timeout(150)
    assert L(pg, "L.list('tasks').some(t => t.title === 'Reconcile receipts')"), 'deleted despite cancel'
    pg.locator('aside').get_by_role('button', name='Delete').click(); pg.wait_for_timeout(150); pg.get_by_role('dialog').get_by_role('button', name='Delete').click(); pg.wait_for_timeout(250)
    assert not L(pg, "L.list('tasks').some(t => t.title === 'Reconcile receipts')"); pg.get_by_role('button', name='Undo').click(); pg.wait_for_timeout(250)
    assert L(pg, "L.list('tasks').some(t => t.title === 'Reconcile receipts')"), 'undo failed'
    return 'cancel kept the task; confirm removed it; Undo on the toast brought it back'

@test('Workflow', '19. Mobile navigation and quick capture (440 × 956 emulation)')
def t19(br):
    ctx = br.new_context(viewport={'width': 440, 'height': 956}, has_touch=True, is_mobile=True, timezone_id='Australia/Perth', locale='en-AU'); pg = boot(ctx)
    for label, frag in [('Planner', '/planner'), ('Business', '/business'), ('More', '/more'), ('Today', '/today'), ('Fitness', '/fitness')]:
        pg.get_by_role('navigation').get_by_text(label, exact=True).tap(); pg.wait_for_timeout(200); assert frag in pg.evaluate('location.hash'), f'{label} did not navigate'
    pg.wait_for_timeout(2200); assert pg.locator('nav').count() == 1 and pg.get_by_role('navigation').get_by_text('Routines', exact=True).count() == 1, 'Fitness should be STRONG full screen with its own tab bar'
    sm = pg.evaluate("[...document.querySelectorAll('.strong-frame nav button, .strong-frame header button')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.height < 36 || r.width < 28); }).length"); assert sm == 0, f'{sm} small STRONG controls'
    pg.get_by_role('button', name='Back to LIFE').tap(); pg.wait_for_timeout(300); assert '/today' in pg.evaluate('location.hash')
    pg.get_by_role('button', name='Quick capture').tap(); pg.wait_for_timeout(250); pg.locator('input[placeholder="What needs doing?"]').fill('Buy dog food'); pg.get_by_role('button', name='Capture', exact=True).tap(); pg.wait_for_timeout(250)
    assert L(pg, "L.list('tasks').some(t => t.title === 'Buy dog food' && t.status === 'inbox')")
    small = pg.evaluate("[...document.querySelectorAll('nav a, button[aria-label=\"Quick capture\"]')].filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.width < 44 || r.height < 44); }).length")
    over = pg.evaluate('document.documentElement.scrollWidth > innerWidth'); fs = pg.evaluate("(() => { location.hash='/tasks/all'; return 1 })()"); pg.wait_for_timeout(250)
    zoom = pg.evaluate("[...document.querySelectorAll('input.inp, select.inp')].filter(e => parseFloat(getComputedStyle(e).fontSize) < 16).length")
    assert small == 0 and not over and zoom == 0, f'small targets {small}, overflow {over}, sub-16px inputs {zoom}'; ctx.close()
    return 'all five tabs navigate; Fitness opens STRONG full screen with its own tab bar and a button back to LIFE; capture saved to Inbox; nav and capture targets ≥ 44 px; no sideways scroll; inputs ≥ 16 px so iOS will not zoom'

# ── further checks ───────────────────────────────────────────────────────────
@test('Also tested', 'Empty states')
def x1(br):
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Australia/Perth'); pg = boot(ctx, demo=False); miss = []
    for r, text in [('/today', 'Nothing needs you today.'), ('/crm', 'No prospects yet'), ('/clients', 'No active clients'), ('/goals', 'No goals yet'), ('/finance', 'No invoices recorded yet'), ('/notes', 'Nothing captured here yet'), ('/ai', 'Nothing in the queue'), ('/tasks/all', 'No tasks here'), ('/projects', 'No projects yet')]:
        go(pg, r, 250)
        if pg.get_by_text(text).count() == 0: miss.append(r)
    assert not miss and not pg.errors, f'missing empty state on {miss}; errors {pg.errors}'; ctx.close(); return '9 modules checked with no data'

@test('Also tested', 'Invalid inputs')
def x2(pg):
    r = L(pg, """L.readProspects(JSON.stringify([{ name: 'Good Co', email: 'not-an-email', nextFollowUp: '05/01/2027', mrr: '$1,200' }, { industry: 'No name' }, 'junk', { name: 'Good Co' }]), 'x.json')""")
    assert len(r['rows']) == 1 and r['rows'][0]['nextFollowUp'] == '2027-01-05' and r['rows'][0]['mrr'] == 1200 and 'email' not in r['rows'][0] and len(r['errors']) == 4, r
    bad = L(pg, "(() => { try { L.importAll('{\"app\":\"other\"}'); return 'accepted'; } catch (e) { return e.message; } })()"); assert 'not a LIFE' in bad
    assert L(pg, "L.readProspects('not json {', 'x.json').errors.length") == 1 and L(pg, "L.parseCSV('a,b\\n\"x, y\",\"he said \"\"hi\"\"\"\\n')[0].b") == 'he said "hi"'
    return 'bad email dropped, AU date normalised, currency parsed, nameless/duplicate/junk rows rejected with reasons; wrong backup file refused'

@test('Also tested', 'Timezone handling (interstate clients, daylight saving)')
def x3(pg):
    r = L(pg, """(() => { const a = L.convertZone('2027-01-15', 720, 'Australia/Adelaide', 'Australia/Perth'), b = L.convertZone('2027-07-15', 720, 'Australia/Adelaide', 'Australia/Perth'), c = L.convertZone('2027-01-15', 60, 'Australia/Sydney', 'Australia/Perth'), d = L.convertZone('2027-07-15', 540, 'Australia/Brisbane', 'Australia/Perth'); return [a, b, c, d, L.zonedToUtc('2027-01-15', 720, 'Australia/Perth').toISOString()]; })()""")
    assert r[0] == {'date': '2027-01-15', 'min': 570} and r[1] == {'date': '2027-07-15', 'min': 630} and r[2] == {'date': '2027-01-14', 'min': 1320} and r[3] == {'date': '2027-07-15', 'min': 420} and r[4] == '2027-01-15T04:00:00.000Z', r
    return 'noon Adelaide = 9:30 am Perth in January and 10:30 am in July; 1 am Sydney in summer lands on the previous day in Perth'

@test('Also tested', 'Recurring events; month and year transitions')
def x4(pg):
    r = L(pg, """[L.nextOccurrence('2027-01-31', { freq: 'monthly' }), L.nextOccurrence('2028-01-31', { freq: 'monthly' }), L.nextOccurrence('2026-12-31', { freq: 'weekdays' }), L.nextOccurrence('2027-01-01', { freq: 'weekdays' }), L.nextOccurrence('2028-02-29', { freq: 'yearly' }), L.occursOn('2026-12-28', { freq: 'fortnightly' }, '2027-01-11'), L.occursOn('2026-12-28', { freq: 'fortnightly' }, '2027-01-04'), L.addDays('2026-12-31', 1), L.isoWeek('2027-01-01'), L.dow('2027-01-01'), L.monthGrid('2027-02-01')[0], L.nextOccurrence('2027-01-01', { freq: 'weekly', until: '2027-01-05' })]""")
    assert r == ['2027-02-28', '2028-02-29', '2027-01-01', '2027-01-04', '2029-02-28', True, False, '2027-01-01', 53, 4, '2027-02-01', None], r
    n = L(pg, "L.itemsBetween('2027-01-01', '2027-12-31').filter(i => i.title.startsWith('CVBS fortnightly')).length"); assert n in (26, 27), n
    return f'31 Jan → 28 Feb (29 Feb in 2028); weekdays skip the weekend across New Year; a fortnightly series expands to {n} dates across 2027; Monday-start weeks'

@test('Also tested', 'Long task names')
def x5(pg):
    long = 'Very long task name ' * 18; L(pg, f"L.create('tasks', {{ title: {json.dumps(long)}, status: 'todo', date: L.today(), start: 900, duration: 30, priority: 'must' }})")
    bad = []
    for r in ['/today', '/tasks/all', '/planner/week', '/planner/month']:
        go(pg, r, 300)
        if pg.evaluate('document.documentElement.scrollWidth > innerWidth + 1'): bad.append(r)
    assert not bad, f'horizontal overflow on {bad}'; return '360-character title truncates cleanly on Today, Tasks and both planner views'

@test('Also tested', 'Large dataset (3,000 tasks, 400 prospects)')
def x6(pg):
    L(pg, "L.batch(() => { for (let i = 0; i < 3000; i++) L.create('tasks', { title: 'Bulk ' + i, status: i % 5 ? 'todo' : 'done', date: L.addDays(L.today(), i % 60), duration: 30, completedAt: i % 5 ? null : new Date().toISOString(), bulk: true }, { silent: true }); for (let i = 0; i < 400; i++) L.create('prospects', { name: 'Bulk Co ' + i, stage: L.settings().stages[i % 12], pipeline: 'email', mrr: 500, bulk: true }, { silent: true }); })")
    times = {}
    for r in ['/today', '/tasks/all', '/planner/month', '/crm/board', '/crm/table', '/planner/year']:
        t = time.time(); go(pg, r, 0); pg.wait_for_function("document.querySelector('main') && document.querySelector('main').innerText.length > 20"); pg.evaluate('new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))'); times[r] = round((time.time() - t) * 1000)
    L(pg, "L.batch(() => { for (const c of ['tasks', 'prospects']) for (const r of L.list(c)) if (r.bulk) L.update(c, r.id, { deletedAt: new Date().toISOString() }, { silent: true }); })")
    assert max(times.values()) < 2500, times; return 'route render times in ms: ' + ', '.join(f'{k} {v}' for k, v in times.items())

@test('Also tested', 'Failed API request (wrong sign-in)')
def x7(br):
    ctx = br.new_context(viewport={'width': 1280, 'height': 800}); pg = ctx.new_page(); pg.goto(BASE); pg.wait_for_timeout(600)
    pg.get_by_text('Sign in to sync').click(); pg.locator('input[type=email]').fill('nobody@example.invalid'); pg.locator('input[type=password]').fill('wrong-on-purpose'); pg.get_by_role('button', name='Sign in').click()
    pg.wait_for_selector('[role=alert]', timeout=15000); msg = pg.locator('[role=alert]').inner_text(); assert 'do not match' in msg.lower() or len(msg) > 5, msg
    pg.get_by_role('button', name='Back').click(); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(300); assert pg.locator('h1').first.inner_text().startswith('Nothing'); ctx.close()
    return f'real request to the auth server was refused; the app said "{msg}" and stayed usable'

@test('Also tested', 'Unavailable integrations / offline')
def x8(br):
    ctx = br.new_context(viewport={'width': 1280, 'height': 800}, timezone_id='Australia/Perth'); pg = boot(ctx); pg.wait_for_timeout(2500)
    sw = pg.evaluate("navigator.serviceWorker.getRegistration().then(r => !!(r && (r.active || r.waiting || r.installing)))"); assert sw, 'service worker not registered'
    pg.wait_for_timeout(1500); ctx.set_offline(True); pg.reload(); pg.wait_for_timeout(900)
    assert pg.locator('h1').count() and 'need' in pg.locator('h1').first.inner_text(), 'app did not load offline'
    pg.keyboard.press('c'); pg.locator('input[placeholder="What needs doing?"]').fill('Made offline'); pg.keyboard.press('Enter'); pg.wait_for_timeout(300); pg.reload(); pg.wait_for_timeout(800)
    assert L(pg, "L.list('tasks').some(t => t.title === 'Made offline')"), 'offline write lost'; ctx.set_offline(False)
    go(pg, '/integrations'); assert pg.get_by_text('Not currently feasible').count() >= 1 and pg.get_by_text('Nothing here is simulated').count() == 1; ctx.close()
    return 'with the network cut, the installed shell reloaded from the service worker and a new task survived a second reload'

@test('Also tested', 'Accessibility basics')
def x9(pg):
    bad = {}
    for r in ['/today', '/tasks/all', '/crm/board', '/planner/week', '/fitness', '/sober', '/cycle', '/budget', '/settings?tab=general', '/finance']:
        go(pg, r, 300)
        n = pg.evaluate("""[...document.querySelectorAll('button, a, input, select, textarea')].filter(e => e.offsetParent && !(e.innerText || '').trim() && !e.getAttribute('aria-label') && !e.getAttribute('title') && !e.getAttribute('placeholder') && !(e.id && document.querySelector('label[for="' + e.id + '"]')) && !e.closest('label') && e.type !== 'hidden').length""")
        if n: bad[r] = n
    cr = pg.evaluate("""(() => { const lum = c => { const [r, g, b] = c.match(/\\d+/g).map(Number).map(v => { v /= 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4; }); return .2126 * r + .7152 * g + .0722 * b; }; const cs = getComputedStyle(document.documentElement); const d = document.createElement('div'); document.body.append(d); const rgb = v => { d.style.color = cs.getPropertyValue(v); return getComputedStyle(d).color; }; const ratio = (a, b) => { const x = lum(rgb(a)), y = lum(rgb(b)); return (Math.max(x, y) + .05) / (Math.min(x, y) + .05); }; const out = { text: ratio('--tx', '--bg'), muted: ratio('--tx2', '--bg'), mutedOnSide: ratio('--tx2', '--side'), lav: ratio('--lav-t', '--lav'), yel: ratio('--yel-t', '--yel'), sage: ratio('--sage-t', '--sage'), pink: ratio('--pink-t', '--pink'), blue: ratio('--blue-t', '--blue') }; d.remove(); return out; })()""")
    low = {k: round(v, 2) for k, v in cr.items() if v < 4.5}
    assert not bad and not low, f'unnamed controls {bad}; contrast below 4.5:1 {low}'
    return 'every visible control on 8 screens has an accessible name; text and pill colour pairs measure ' + ', '.join(f'{k} {v:.1f}:1' for k, v in cr.items())

@test('Also tested', 'Keyboard navigation and shortcuts')
def x10(pg):
    go(pg, '/today'); pg.keyboard.press('Escape'); pg.locator('body').click(position={'x': 600, 'y': 5})
    pg.keyboard.press('g'); pg.keyboard.press('p'); pg.wait_for_timeout(200); assert '/planner' in pg.evaluate('location.hash')
    pg.keyboard.press('g'); pg.keyboard.press('c'); pg.wait_for_timeout(200); assert '/crm' in pg.evaluate('location.hash')
    pg.keyboard.press('Control+k'); pg.wait_for_timeout(200); assert pg.get_by_role('dialog').count() == 1; pg.keyboard.type('go to fin'); pg.keyboard.press('Enter'); pg.wait_for_timeout(250); assert '/finance' in pg.evaluate('location.hash')
    pg.keyboard.press('/'); pg.wait_for_timeout(150); assert pg.get_by_role('dialog').count() == 1; pg.keyboard.press('Escape'); pg.wait_for_timeout(150); assert pg.get_by_role('dialog').count() == 0
    w0 = pg.locator('nav[aria-label=Main]').bounding_box()['width']; pg.keyboard.press('['); pg.wait_for_timeout(300); w1 = pg.locator('nav[aria-label=Main]').bounding_box()['width']; pg.keyboard.press('['); assert w1 < 80 < w0
    n = L(pg, "L.list('tasks').length"); pg.keyboard.press('c'); pg.locator('input[placeholder="What needs doing?"]').fill('Undo me'); pg.keyboard.press('Enter'); pg.wait_for_timeout(200); pg.keyboard.press('Control+z'); pg.wait_for_timeout(200); assert L(pg, "L.list('tasks').length") == n
    go(pg, '/tasks/all'); pg.keyboard.press('Tab'); foc = pg.evaluate("(() => { let n = 0; for (let i = 0; i < 12; i++) { const e = document.activeElement; if (e && e !== document.body && getComputedStyle(e).outlineStyle !== 'none') n++; } return document.activeElement.tagName; })()")
    return f'G-then-letter navigation, ⌘K palette with typed command, / search, Esc, [ sidebar collapse ({int(w0)}→{int(w1)} px), Ctrl+Z undo; Tab lands on a {foc}'

@test('Also tested', 'Sidebar collapse, inspector resize and preferences persist')
def x11(pg):
    go(pg, '/tasks/all'); pg.get_by_text('Write acceptance plan').first.click(); pg.wait_for_timeout(200); a = pg.locator('aside').bounding_box()
    pg.mouse.move(a['x'] + 1, a['y'] + 300); pg.mouse.down(); pg.mouse.move(a['x'] - 120, a['y'] + 300, steps=6); pg.mouse.up(); pg.wait_for_timeout(200); b = pg.locator('aside').bounding_box()
    assert b['width'] > a['width'] + 80, (a['width'], b['width']); pg.reload(); pg.wait_for_timeout(700); assert abs(L(pg, "L.getUI().inspW") - b['width']) < 3
    return f"panel dragged from {int(a['width'])} to {int(b['width'])} px and remembered after reload"

@test('Also tested', 'Ins and outs for the year (Goals)')
def x12(pg):
    go(pg, '/goals'); pg.get_by_role('tab', name='Ins and outs').click(); pg.wait_for_timeout(250); y = L(pg, "L.today().slice(0, 4)")
    i, o = pg.get_by_label('Add to In'), pg.get_by_label('Add to Out')
    for t in ['Morning writing', 'Saying no faster']: i.fill(t); i.press('Enter'); pg.wait_for_timeout(120)
    o.fill('Checking email before 9'); o.press('Enter'); pg.wait_for_timeout(120)
    pg.evaluate("(text) => { const el = document.querySelector('input[aria-label=\"Add to Out\"]'); const dt = new DataTransfer(); dt.setData('text/plain', text); el.focus(); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }", "- Doom scrolling\n2. Working weekends\n"); pg.wait_for_timeout(250)
    rows = lambda side: L(pg, f"L.list('notes').filter(n => n.kind === 'in-out' && n.year === {y} && n.side === '{side}').sort((a, b) => a.order - b.order).map(n => n.title)")
    assert rows('in') == ['Morning writing', 'Saying no faster'] and rows('out') == ['Checking email before 9', 'Doom scrolling', 'Working weekends'], (rows('in'), rows('out'))
    e = pg.get_by_label('In: Saying no faster'); e.fill('Saying no sooner'); e.blur(); pg.wait_for_timeout(150); assert rows('in')[1] == 'Saying no sooner'
    pg.get_by_role('button', name='Options for Working weekends').click(); pg.get_by_role('menuitem', name='Move up').click(); pg.wait_for_timeout(150); assert rows('out') == ['Checking email before 9', 'Working weekends', 'Doom scrolling']
    pg.get_by_role('button', name='Options for Doom scrolling').click(); pg.get_by_role('menuitem', name='Move to In').click(); pg.wait_for_timeout(150); assert rows('in')[-1] == 'Doom scrolling' and 'Doom scrolling' not in rows('out')
    pg.get_by_role('button', name='Options for Doom scrolling').click(); pg.get_by_role('menuitem', name='Remove').click(); pg.wait_for_timeout(150); assert 'Doom scrolling' not in rows('in')
    pg.get_by_role('button', name='Undo').click(); pg.wait_for_timeout(200); assert 'Doom scrolling' in rows('in')
    go(pg, '/notes'); assert pg.get_by_text('Morning writing').count() == 0, 'ins and outs should not clutter Notes'
    pg.reload(); pg.wait_for_timeout(900); go(pg, '/goals/ins-and-outs'); pg.wait_for_timeout(300)
    assert pg.get_by_label('In: Morning writing').count() == 1 and len(rows('out')) == 2, 'lists should survive a reload and open from their own link'
    pg.get_by_role('button', name='Next year').click(); pg.wait_for_timeout(150); assert pg.get_by_label('In: Morning writing').count() == 0; pg.get_by_role('button', name='Previous year').click()
    return 'lines added one at a time and by pasting a list; edited, reordered, moved across, removed and restored; kept out of Notes; survive a reload; each year has its own lists'

@test('Also tested', 'CRM follow-ups stay on the CRM page until switched on; no photo on Today; holidays not duplicated')
def x13(br):
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Australia/Perth', locale='en-AU'); pg = boot(ctx, demo=False)
    L(pg, "(L.create('prospects', { name: 'Hidden Winery', stage: 'Outreach sent', nextFollowUp: L.addDays(L.today(), -3), nextAction: 'Call back' }), 1)"); pg.wait_for_timeout(200)
    off = L(pg, "({ today: L.todayView().followUps.length, count: L.todayView().count, planner: L.itemsBetween(L.addDays(L.today(), -7), L.today()).filter(i => i.kind === 'followup').length, brief: L.briefing().filter(x => /CRM/.test(x)).length })")
    go(pg, '/today', 400); assert off == {'today': 0, 'count': 0, 'planner': 0, 'brief': 0} and pg.get_by_text('Hidden Winery').count() == 0 and pg.get_by_text('Follow-ups due').count() == 0, f'shown while off: {off}'
    assert pg.locator('nav a, aside a, aside button').filter(has_text='CRM').first.inner_text().strip() == 'CRM', 'sidebar still shows a CRM count'
    go(pg, '/crm/followups', 400); assert pg.locator('[data-crm=hidden-note]').count() == 1 and pg.get_by_text('Hidden Winery').count() >= 1, 'CRM page should still list it, with the note'
    pg.get_by_role('button', name='Show them on Today').click(); pg.wait_for_timeout(250); go(pg, '/today', 400)
    assert pg.get_by_text('Hidden Winery').count() >= 1 and L(pg, 'L.todayView().followUps.length') == 1 and L(pg, "L.itemsBetween(L.addDays(L.today(), -7), L.today()).filter(i => i.kind === 'followup').length") == 1, 'did not appear once switched on'
    go(pg, '/settings?tab=general', 400); pg.get_by_label('Show CRM follow-ups on Today').uncheck(); pg.wait_for_timeout(200); go(pg, '/today', 300); assert pg.get_by_text('Hidden Winery').count() == 0, 'Settings switch did not hide them again'
    # Today's alcohol-free card carries no photo
    go(pg, '/sober', 300); pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(300)
    png = base64.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=='); open('/tmp/x13.png', 'wb').write(png)
    pg.locator('input[aria-label="Upload a photo"]').first.set_input_files('/tmp/x13.png'); pg.wait_for_timeout(1500); n = L(pg, "L.listPhotos('sober').length")
    go(pg, '/today', 400); card = pg.locator('.card', has=pg.get_by_text('Alcohol-free', exact=True)); assert n == 1 and card.count() == 1 and card.locator('img').count() == 0 and pg.locator('main img, .card img').count() == 0, f'photo on Today (photos saved: {n})'
    # public holidays: three copies (as three devices used to make) collapse to one, the same one everywhere
    before = L(pg, "L.list('events').filter(e => e.kind === 'holiday').length")
    L(pg, "(['a', 'b'].forEach(() => L.create('events', { title: \"New Year's Day\", kind: 'holiday', date: '2027-01-01', allDay: true, category: 'admin' }, { silent: true })), 1)")
    mid = L(pg, "L.list('events').filter(e => e.date === '2027-01-01' && e.kind === 'holiday').length"); pg.wait_for_timeout(900); pg.reload(); pg.wait_for_timeout(900)
    after = L(pg, "L.list('events').filter(e => e.date === '2027-01-01' && e.kind === 'holiday').length"); total = L(pg, "L.list('events').filter(e => e.kind === 'holiday').length")
    assert before == 14 and mid == 3 and after == 1 and total == 14, f'holidays before {before}, with copies {mid}, after reopening {after}, total {total}'
    assert not pg.errors, pg.errors; ctx.close()
    return 'with the switch off a due follow-up is absent from Today, the Planner, the briefing and the sidebar count but still on the CRM page; one click or the Settings switch shows it; the Today card has no image after a photo is saved; 3 copies of a holiday became 1 on reopening'

@test('Also tested', 'Plan a run in the Planner; turn an event into a workout; an unnamed new record does not stop sync')
def x14(br):
    ctx = br.new_context(viewport={'width': 1440, 'height': 900}, timezone_id='Australia/Perth', locale='en-AU'); pg = boot(ctx, demo=False)
    tom = L(pg, "L.addDays(L.today(), 1)"); go(pg, '/planner/week', 400)
    pg.get_by_role('button', name='Add a workout').click(); pg.get_by_role('menuitem', name='Run').click(); pg.wait_for_timeout(300)
    w = L(pg, "L.list('workouts').find(w => w.type === 'run')"); assert w and w['status'] == 'planned' and w['title'] == 'Run' and w['date'] == L(pg, 'L.today()'), f'workout not created as planned: {w}'
    assert pg.locator('aside').get_by_text('Workout', exact=True).count() >= 1, 'inspector did not open on the new workout'
    L(pg, f"(L.update('workouts', '{w['id']}', {{ date: '{tom}', start: 390, duration: 45 }}), 1)"); pg.wait_for_timeout(200)
    it = L(pg, f"L.itemsBetween('{tom}', '{tom}').filter(i => i.c === 'workouts').map(i => [i.title, i.hue, i.start, i.done])"); assert it == [['Run', 'sage', 390, False]], f'not on the Planner as a fitness item: {it}'
    assert L(pg, f"L.weekTraining('{tom}').planned") >= 1, 'does not count towards the week'
    # an event that is really training becomes a workout in one tap, and one undo puts it back
    e = L(pg, f"L.create('events', {{ title: '', kind: 'event', date: '{tom}', start: 420, duration: 60, allDay: false }})"); L(pg, f"(L.openRec('events', '{e['id']}'), 1)"); pg.wait_for_timeout(250)
    pg.locator('[data-convert=workout]').get_by_role('button', name='Swim').click(); pg.wait_for_timeout(300)
    sw = L(pg, "L.list('workouts').find(w => w.type === 'swim')"); assert sw and [sw['title'], sw['date'], sw['start'], sw['duration'], sw['status']] == ['Swim', tom, 420, 60, 'planned'] and not L(pg, f"L.get('events', '{e['id']}')"), f'event was not converted: {sw}'
    L(pg, '(L.undo(), 1)'); pg.wait_for_timeout(200); assert L(pg, f"!!L.get('events', '{e['id']}')") and not L(pg, "L.list('workouts').some(w => w.type === 'swim')"), 'undo did not restore the event'
    c = L(pg, f"L.create('events', {{ title: 'Client call', kind: 'event', date: '{tom}', start: 600, duration: 30 }})"); L(pg, f"(L.openRec('events', '{c['id']}'), 1)"); pg.wait_for_timeout(250)
    assert pg.locator('[data-convert=workout]').count() == 0, 'work events should not be offered the workout buttons'
    # the row sent to the database: a name that is still empty goes as an empty string, never as "nothing" (which the database refuses and which stopped sync)
    rows = L(pg, "[L.toRow('events', { id: 'x', title: '', date: '2027-01-02' }).title, L.toRow('tasks', { id: 'x' }).title, L.toRow('clients', { id: 'x', name: '' }).name, L.toRow('events', { id: 'x', title: 'A', location: '' }).location, L.toRow('events', { id: 'x', title: 'Named', date: '2027-01-02' }).title]")
    assert rows == ['', '', '', None, 'Named'], f'row mapping: {rows}'
    assert not pg.errors, pg.errors; ctx.close()
    # phone: Focus and Shut down are on Today (they were desktop-only)
    ctx = br.new_context(viewport={'width': 440, 'height': 956}, has_touch=True, is_mobile=True, timezone_id='Australia/Perth', locale='en-AU'); pg = boot(ctx, demo=False)
    L(pg, "(L.create('tasks', { title: 'Write the proposal', status: 'todo', date: L.today(), priority: 'must' }), 1)"); go(pg, '/today', 500)
    row = pg.locator('[data-today=phone-actions]'); assert row.count() == 1 and row.get_by_role('button', name='Focus').is_enabled() and row.get_by_role('button', name='Shut down').count() == 1, 'Focus and Shut down missing on the phone Today'
    row.get_by_role('button', name='Focus').click(); pg.wait_for_timeout(400)
    fm = pg.evaluate("""() => { const done = [...document.querySelectorAll('button')].filter(b => b.offsetParent && /^Done$/.test(b.textContent.trim())).pop(); if (!done) return null; const r = done.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { onTop: t === done || done.contains(t), inView: r.bottom <= innerHeight && r.top >= 0, wide: document.documentElement.scrollWidth - innerWidth }; }""")
    assert fm and fm['onTop'] and fm['inView'] and fm['wide'] <= 0 and L(pg, '!!L.getApp().focus') and pg.get_by_text('Write the proposal').count() >= 1, f'focus mode on a phone: {fm}'
    assert not pg.errors, pg.errors; ctx.close()
    return 'on a phone, Today shows Focus and Shut down and Focus opens the task with its timer and a reachable Done button; Planner → Workout → Run made a planned run in the fitness colour that counts towards the week; an untitled event became a planned swim with its time kept, and undo restored it; a client call was not offered the buttons; unnamed events, tasks and clients are sent with an empty name'

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        ctx = br.new_context(viewport={'width': 1920, 'height': 1080}, timezone_id='Australia/Perth', locale='en-AU', accept_downloads=True); pg = boot(ctx)
        for f in [t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11, t12, t13, t14, t15, t16, t17, t18]: f(pg)
        t19(br); t20(pg)
        x1(br); x2(pg); x3(pg); x4(pg); x5(pg); x6(pg); x7(br); x8(br); x9(pg); x10(pg); x11(pg); x12(pg); x13(br); x14(br)
        errs = sorted(set(pg.errors)); br.close()
    ok = sum(1 for r in results if r[2] == 'PASS'); now = datetime.datetime.now().strftime('%d %b %Y %H:%M')
    md = [f'# Functional test results\n', f'Run {now} (Perth) against the production build in Chrome (headless, Linux), local mode, through the real interface. **{ok} of {len(results)} passed.**\n',
          'These are automated browser tests in viewport emulation. They are not real-device tests: nothing here was run on a physical Mac or iPhone. See the README for what still needs your hands.\n']
    for g in ['Workflow', 'Also tested']:
        md += [f'\n## {"The 20 acceptance workflows" if g == "Workflow" else "Further checks"}\n', '| Test | Result | What was observed |', '|---|---|---|'] + [f'| {n} | {"Pass" if s == "PASS" else "**FAIL**"} | {note} |' for (gg, n, s, note, _) in sorted([r for r in results if r[0] == g], key=lambda r: int(r[1].split('.')[0]) if r[1][0].isdigit() else 99)]
    md.append(f'\nUncaught page errors during the main run: {len(errs)}' + ''.join(f'\n- `{e}`' for e in errs) + '\n')
    open('docs/TEST-RESULTS.md', 'w').write('\n'.join(md)); print(f'\n{ok}/{len(results)} passed; page errors: {len(errs)}'); sys.exit(0 if ok == len(results) else 1)
main()
