# End-to-end check of Goals → Income plan in a real browser, with made-up figures: the arithmetic, the page, and
# writing the plan into Goals and the Planner only after it is confirmed.
import json, sys, traceback
from playwright.sync_api import sync_playwright
LIFE = 'http://127.0.0.1:4173/'
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + detail) if detail else ''))
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=500): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
def new_page(br, mobile=False):
    ctx = br.new_context(viewport={'width': 440, 'height': 956} if mobile else {'width': 1500, 'height': 950}, has_touch=mobile, is_mobile=mobile, timezone_id='Australia/Perth', locale='en-AU')
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e)[:300])); return ctx, pg
def fresh(pg): pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
def confirm(pg, label): pg.get_by_role('dialog').get_by_role('button', name=label).click(); pg.wait_for_timeout(350)
def fill(pg, label, v): b = pg.locator(f'input[aria-label="{label}"]').first; b.fill(str(v)); b.blur(); pg.wait_for_timeout(150)
def P(**k):
    p = {'year': 2027, 'target': 150000, 'lines': [], 'setup': 2000, 'retainer': 1000, 'pricesIncGst': False, 'signings': [1] * 12, 'extraSetups': 0, 'hoursPerClient': None, 'contactsPerClient': None, 'actuals': [None] * 12, 'applied': False}; p.update(k); return p
def calc(pg, p): return pg.evaluate("p => window.__life.planCalc(p)", p)
def line(name, amount, per='month', gst=False, on=True): return {'id': name, 'name': name, 'amount': amount, 'per': per, 'gst': gst, 'on': on}

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            ctx, pg = new_page(br); fresh(pg)
            # ── A. the arithmetic ─────────────────────────────────────────────
            ls = [line('Monthly incl GST', 1100, 'month', True), line('Weekly incl GST', 110, 'week', True), line('Monthly plus GST', 500), line('Not sure', 900, 'month', False, False)]
            c = calc(pg, P(lines=ls))
            ok('A1. existing income: GST taken out where included, weekly counted as 52 weeks, unticked clients left out', c['baseline'] == 12000 + 5200 + 6000, str(c['baseline']))
            ok('A2. one client a month at 2,000 then 1,000 a month brings 12 set-ups and 66 retainer-months (90,000)', c['newRevenue'] == 90000 and c['total'] == 113200 and c['clients'] == 12 and c['short'] == 36800, json.dumps([c['newRevenue'], c['total'], c['short']]))
            m = c['months']
            ok('A3. a client pays the set-up in the month signed and the retainer from the next', [m[0]['setup'], m[0]['retainer'], m[1]['retainer'], m[11]['retainer']] == [2000, 0, 1000, 11000] and m[0]['total'] == 2000 + 23200 / 12 or abs(m[0]['total'] - (2000 + 23200 / 12)) < 0.01, json.dumps([m[0]['setup'], m[0]['retainer'], m[1]['retainer'], m[11]['retainer']]))
            ok('A4. quarterly checkpoints are the running totals at March, June, September and December', c['quarters'] == [m[2]['running'], m[5]['running'], m[8]['running'], m[11]['running']] and c['quarters'][3] == c['total'] and m[5]['pace'] == 75000)
            ok('A5. prices that include GST are reduced to their ex-GST value', calc(pg, P(setup=2200, retainer=1100, pricesIncGst=True))['newRevenue'] == 90000)
            c2 = calc(pg, P(signings=[0, 2, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]))
            ok('A6. the month pattern is honoured: two signed in February pay 2 set-ups and 10 months of retainer each', c2['newRevenue'] == 2 * 2000 + 2 * 10 * 1000 and c2['months'][0]['total'] == 0 and c2['clients'] == 2)
            c3 = calc(pg, P(extraSetups=3, hoursPerClient=4, contactsPerClient=50))
            ok('A7. set-ups sold to existing clients add to the year; workload and weekly outreach follow from your own numbers', c3['newRevenue'] == 96000 and c3['hours'] == 48 and c3['contactsPerWeek'] == 12 and c3['recurringDec'] == 12000, json.dumps([c3['newRevenue'], c3['hours'], c3['contactsPerWeek'], c3['recurringDec']]))
            c4 = calc(pg, P(actuals=[5000, 7000, None, None, None, None, None, None, None, None, None, None]))
            ok('A8. what was received is totalled only for the months entered', c4['received'] == 12000 and c4['monthsEntered'] == 2 and c4['months'][1]['actualRunning'] == 12000 and c4['months'][2]['actualRunning'] is None)
            ok('A9. with no prices and no clients the plan claims nothing', calc(pg, P(setup=0, retainer=0))['total'] == 0)

            # ── B. the page ───────────────────────────────────────────────────
            go(pg, '/goals/income-plan', 600)
            ok('B1. starts with nothing filled in', pg.get_by_text('Work back from a number').count() == 1 and pg.locator('input[aria-label="Revenue target"]').input_value() == '' and L(pg, "L.list('goals').length") == 0)
            pg.locator('input[aria-label="Revenue target"]').fill('150000'); pg.get_by_role('button', name='Start the plan').click(); pg.wait_for_timeout(300)
            ok('B2. a new plan has a target and no prices, and says so rather than guessing', pg.locator('[data-plan=total]').inner_text() == '$0' and 'Add your set-up and monthly prices' in pg.locator('[data-plan=line]').inner_text())
            for name, amt, per, gst in [('Alpha Co', 1100, 'month', True), ('Beta Bar', 110, 'week', True), ('Gamma', 500, 'month', False)]:
                pg.get_by_role('button', name='Add a client').click(); pg.wait_for_timeout(150); row = pg.locator('[data-line=""]').last
                nm = row.locator('input[aria-label="Client name"]'); nm.fill(name); nm.blur(); pg.wait_for_timeout(150); row = pg.locator(f'[data-line="{name}"]')
                a = row.locator(f'input[aria-label="Amount for {name}"]'); a.fill(str(amt)); a.blur(); pg.wait_for_timeout(120); row.locator('select').select_option(per); pg.wait_for_timeout(120)
                if gst: row.get_by_text('incl. GST').click(); pg.wait_for_timeout(120)
            fill(pg, 'Set-up fee', 2000); fill(pg, 'Retainer a month', 1000)
            ok('B3. entering clients and prices gives the same answer as the arithmetic', pg.locator('[data-plan=total]').inner_text() == '$113,200' and pg.locator('[data-plan=verdict]').inner_text() == 'Short by $36,800' and pg.get_by_text('$23,200 a year').count() == 1, pg.locator('[data-plan=total]').inner_text() + ' / ' + pg.locator('[data-plan=verdict]').inner_text())
            fill(pg, 'Target for the year', 110000)
            ok('B4. the verdict follows the target', pg.locator('[data-plan=verdict]').inner_text() == 'Gets there with $3,200 to spare')
            pg.locator('[data-line="Gamma"] input[aria-label="Count Gamma in the plan"]').uncheck(); pg.wait_for_timeout(200)
            ok('B5. unticking a client shows the plan without them', pg.locator('[data-plan=verdict]').inner_text() == 'Short by $2,800' and pg.locator('[data-line="Gamma"]').get_by_text('not counted').count() == 1, pg.locator('[data-plan=verdict]').inner_text())
            pg.locator('[data-line="Gamma"] input[aria-label="Count Gamma in the plan"]').check(); fill(pg, 'Hours a month for one client', 4); fill(pg, 'Businesses contacted per client won', 50)
            ok('B6. workload and outreach are stated from her own two numbers', 'about 48 hours of work a month by December' in pg.locator('[data-plan=work]').inner_text() and 'about 12 new contacts a week' in pg.locator('[data-plan=work]').inner_text(), pg.locator('[data-plan=work]').inner_text())
            pg.get_by_role('button', name='Add to Goals and the Planner').click(); pg.wait_for_timeout(300); dlg = pg.get_by_role('dialog')
            listed = [dlg.get_by_text('Year', exact=True).count(), dlg.get_by_text('Quarter', exact=True).count(), dlg.get_by_text('Month', exact=True).count()]
            ok('B7. the preview lists every goal and task, and nothing exists until it is confirmed', listed == [1, 4, 12] and dlg.get_by_text('Outreach: 12 new contacts this week').count() == 1 and dlg.get_by_text('Income check').count() == 1 and L(pg, "L.list('goals').length + L.list('tasks').length") == 0, json.dumps(listed))
            pg.keyboard.press('Escape'); pg.wait_for_timeout(200); ok('B8. cancelling the preview adds nothing', L(pg, "L.list('goals').length + L.list('tasks').length") == 0)
            pg.get_by_role('button', name='Add to Goals and the Planner').click(); pg.wait_for_timeout(250); confirm(pg, 'Add them')
            g = L(pg, "L.list('goals').map(g => [g.level, g.title, g.targetValue, g.measure, g.parentId ? 1 : 0]).sort((a, b) => a[1].localeCompare(b[1]))"); t = L(pg, "L.list('tasks').map(t => [t.title, t.recur && t.recur.freq, t.date, L.dow(t.date), t.start == null, t.planRole]).sort((a, b) => a[0].localeCompare(b[0]))")
            levels = sorted(x[0] for x in g)
            ok('B9. confirming adds 1 yearly goal, 4 quarterly checkpoints and 12 monthly signing targets, linked in a tree', levels == ['annual'] + ['month'] * 12 + ['quarter'] * 4 and ['annual', '$110,000 revenue in ' + L(pg, "L.today().slice(0, 4)"), 110000, 'manual', 0] in g and sum(x[4] for x in g) == 16 and any(x[1].startswith('Sign 1 new client in January') and x[3] == 'won' and x[2] == 1 for x in g), json.dumps(g[:3]))
            ok('B10. and two repeating tasks with a day but no time: outreach every Monday, an income check at month end', len(t) == 2 and t[1][:2] == ['Outreach: 12 new contacts this week', 'weekly'] and t[1][3] == 0 and t[1][4] and t[0][1] == 'monthly' and t[0][3] <= 4 and t[0][4] and t[1][2] >= L(pg, 'L.today()'), json.dumps(t))
            q = L(pg, "L.list('goals').filter(g => g.level === 'quarter').map(g => g.targetValue).sort((a, b) => a - b)"); cq = L(pg, "L.planCalc(L.incomePlan(+L.today().slice(0, 4))).quarters.map(Math.round)")
            ok('B11. the quarterly checkpoints carry the plan\'s running totals', q == cq and q[3] == 113200, json.dumps(q))
            mon = t[1][2]; go(pg, f'/planner/week?d={mon}', 500); ok('B12. the outreach task is on the Planner on its Monday', pg.get_by_text('Outreach: 12 new contacts this week').count() >= 1); go(pg, '/goals', 400)
            ok('B13. the yearly goal is in the Goals hierarchy', pg.get_by_text('$110,000 revenue in').count() >= 1); go(pg, '/goals/income-plan', 500)
            fill(pg, 'Received in January', 9000); fill(pg, 'Received in February', 11000)
            ok('B14. typing what came in moves the yearly goal and the first checkpoint', L(pg, "L.list('goals').find(g => g.level === 'annual').currentValue") == 20000 and L(pg, "L.list('goals').filter(g => g.level === 'quarter').map(g => g.currentValue).sort((a, b) => a - b)") == [20000, 20000, 20000, 20000] and '$20,000' in pg.locator('.card', has=pg.get_by_text('Received so far')).first.inner_text())
            fill(pg, 'New clients in February', 0); fill(pg, 'New clients in March', 2)
            ok('B15. changing the month pattern keeps the goals in step: February\'s target goes, March becomes two', L(pg, "L.list('goals').filter(g => g.level === 'month').length") == 11 and L(pg, "L.list('goals').some(g => g.title === 'Sign 2 new clients in March' && g.targetValue === 2)") and not L(pg, "L.list('goals').some(g => /February/.test(g.title) && g.level === 'month')"))
            L(pg, "(L.setTaskDone(L.list('tasks').find(t => t.planRole === 'outreach').id, true), 1)"); pg.wait_for_timeout(300); fill(pg, 'Businesses contacted per client won', 100)
            tt = L(pg, "L.list('tasks').filter(t => t.planRole === 'outreach').map(t => [t.status, t.title])")
            ok('B16. finishing the weekly task makes next week\'s, and a plan change rewords the open one without adding another', len(tt) == 2 and sorted(x[0] for x in tt) == ['done', 'todo'] and [x[1] for x in tt if x[0] == 'todo'] == ['Outreach: 24 new contacts this week'], json.dumps(tt))
            ok('B17. the plan record is not a note you can stumble on', L(pg, "L.search('income plan').filter(x => x.c === 'notes').length") == 0)
            pg.wait_for_timeout(900); pg.reload(); pg.wait_for_timeout(900); go(pg, '/goals/income-plan', 500)
            ok('B18. the plan survives closing and reopening', pg.locator('input[aria-label="Retainer a month"]').input_value() == '1000' and pg.get_by_role('button', name='Update Goals and the Planner').count() == 1 and L(pg, "L.list('goals').length") == 16)
            pg.get_by_role('button', name='Remove from Goals').click(); pg.wait_for_timeout(250); confirm(pg, 'Remove them')
            ok('B19. the plan can be taken back out of Goals and the Planner, and is itself kept', L(pg, "L.list('goals').length") == 0 and L(pg, "L.list('tasks').filter(t => t.status !== 'done').length") == 0 and pg.get_by_role('button', name='Add to Goals and the Planner').count() == 1 and pg.locator('[data-line="Alpha Co"]').count() == 1)
            pg.get_by_role('button', name='Add to Goals and the Planner').click(); pg.wait_for_timeout(250); confirm(pg, 'Add them'); n1 = L(pg, "L.list('goals').length"); L(pg, '(L.undo(), 1)'); pg.wait_for_timeout(300)
            ok('B20. adding it again works, and one Undo takes the whole lot back out', n1 == 16 and L(pg, "L.list('goals').length") == 0 and L(pg, "L.list('tasks').filter(t => t.status !== 'done').length") == 0)
            ok('B21. no page errors (desktop)', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            ctx, pg = new_page(br, mobile=True); fresh(pg); L(pg, "(L.savePlan({ ...L.blankPlan(+L.today().slice(0, 4)), target: 150000, setup: 2000, retainer: 1000, lines: [{ id: 'a', name: 'Alpha Co', amount: 1100, per: 'month', gst: true, on: true }] }), 1)"); go(pg, '/goals/income-plan', 600)
            m = pg.evaluate("""() => ({ wide: document.documentElement.scrollWidth - innerWidth, fonts: [...document.querySelectorAll('input.inp, select.inp')].filter(i => parseFloat(getComputedStyle(i).fontSize) < 16).length })""")
            ok('C1. on a phone the page fits (the table scrolls inside its card) and fields do not trigger zoom', m['wide'] <= 0 and m['fonts'] == 0 and pg.locator('[data-plan=total]').inner_text() == '$102,000', json.dumps(m))
            ok('C2. no page errors (phone)', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()
        except Exception as e:
            traceback.print_exc(); ok('run completed', False, str(e)[:300])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed"); json.dump(results, open('/tmp/income_flow.json', 'w')); sys.exit(1 if bad else 0)
main()
