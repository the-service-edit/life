# End-to-end check of the period tracker in a real browser: the arithmetic behind the estimates, set-up, daily logging,
# the calendar, history, Today and Planner, privacy (nothing in habit lists or the activity log), and erase.
# Also covers two things fixed alongside it: the Sober calendar's month lengths, and pop-ups on a phone.
import json, sys, traceback
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo
from playwright.sync_api import sync_playwright
LIFE = 'http://127.0.0.1:4173/'
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + detail) if detail else ''))
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=600): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
def new_page(br, mobile=False):
    ctx = br.new_context(viewport={'width': 440, 'height': 956} if mobile else {'width': 1440, 'height': 900}, has_touch=mobile, is_mobile=mobile, timezone_id='Australia/Perth', locale='en-AU')
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e)[:300])); return ctx, pg
def fresh(pg): pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
def confirm(pg, label): pg.get_by_role('dialog').get_by_role('button', name=label).click(); pg.wait_for_timeout(350)
T = datetime.now(ZoneInfo('Australia/Perth')).date()
def day(n): return (T + timedelta(days=n)).isoformat()
def days(start, n, flow='medium'): return [{'date': (datetime.fromisoformat(start).date() + timedelta(days=i)).isoformat(), 'flow': flow, 'symptoms': [], 'note': ''} for i in range(n)]
def stats(pg, ds, cfg=None, d='2027-06-15'):
    return pg.evaluate("""([ds, cfg, d]) => { const s = window.__life.cycleStats(ds, cfg || { typicalCycle: null, typicalPeriod: null }, d); return { ...s, predicted: [...s.predicted].sort(), fertileDays: [...s.fertileDays].sort(), ovulationDays: [...s.ovulationDays].sort() }; }""", [ds, cfg, d])

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            # ── A. the arithmetic, with fixed dates ───────────────────────────
            ctx, pg = new_page(br); fresh(pg)
            one = days('2027-06-01', 3) + [{'date': '2027-06-05', 'flow': 'light', 'symptoms': [], 'note': ''}]
            ps = pg.evaluate("ds => window.__life.periodsOf(ds)", one + days('2027-06-10', 1))
            ok('A1. bleeding days up to 3 days apart are one period; a later day starts a new one', ps == [{'start': '2027-06-01', 'end': '2027-06-05', 'days': 5}, {'start': '2027-06-10', 'end': '2027-06-10', 'days': 1}], json.dumps(ps))
            ok('A2. spotting on its own is not a period', pg.evaluate("ds => window.__life.periodsOf(ds)", days('2027-06-01', 3, 'spotting')) == [])
            s = stats(pg, days('2027-06-01', 5))
            ok('A3. one period, nothing set: a 28-day cycle is assumed and labelled as assumed', s['cycleLen'] == 28 and s['cycleFrom'] == 'assumed' and s['next'] == '2027-06-29' and s['cycleDay'] == 15 and s['until'] == 14, f"{s['cycleLen']} {s['cycleFrom']} next {s['next']} day {s['cycleDay']}")
            s = stats(pg, days('2027-06-01', 5), {'typicalCycle': 31, 'typicalPeriod': 4})
            ok('A4. her own numbers are used until two full cycles are logged', s['cycleLen'] == 31 and s['cycleFrom'] == 'set' and s['next'] == '2027-07-02' and s['periodLen'] == 4 and s['periodFrom'] == 'set', f"{s['cycleLen']} {s['cycleFrom']} {s['periodLen']} {s['periodFrom']}")
            three = days('2027-03-01', 5) + days('2027-03-29', 4) + days('2027-04-28', 6)   # 28 then 30 days apart
            s = stats(pg, three, {'typicalCycle': 35, 'typicalPeriod': None}, '2027-05-10')
            ok('A5. with two full cycles logged, her history wins over the number she set (median 29)', s['cycleLen'] == 29 and s['cycleFrom'] == 'logged' and s['cycleN'] == 2 and s['next'] == '2027-05-27' and s['cycleMin'] == 28 and s['cycleMax'] == 30 and s['periodLen'] == 5, f"{s['cycleLen']} n{s['cycleN']} next {s['next']} period {s['periodLen']}")
            gap = days('2027-01-04', 5) + days('2027-02-01', 5) + days('2027-03-29', 5) + days('2027-04-26', 5)   # 28, 56 (one not logged), 28
            s = stats(pg, gap, None, '2027-05-01')
            ok('A6. a 56-day gap is shown but left out of the usual cycle length', s['cycleLen'] == 28 and [r['counted'] for r in s['rows']] == [True, False, True, False] and s['rows'][1]['length'] == 56, json.dumps([[r['length'], r['counted']] for r in s['rows']]))
            s = stats(pg, days('2027-06-01', 5), None, '2027-06-15')
            ok('A7. expected days: the next four periods, 5 days each, none in the past', len(s['predicted']) == 20 and s['predicted'][0] == '2027-06-29' and s['predicted'][4] == '2027-07-03' and s['predicted'][5] == '2027-07-27' and min(s['predicted']) >= '2027-06-15', f"{len(s['predicted'])} from {s['predicted'][0]}")
            ok('A8. fertile-window estimate is 5 days before to 1 day after ovulation, 14 days before the next period', s['ovulation'] == '2027-06-15' and s['fertile'] == ['2027-06-10', '2027-06-16'] and s['phase'] == 'fertile', f"{s['ovulation']} {s['fertile']} {s['phase']}")
            s = stats(pg, days('2027-06-01', 5), None, '2027-07-02')
            ok('A9. three days past the expected date reads as late, and the expected days still showing are today onwards', s['until'] == -3 and s['phase'] == 'late' and s['predicted'][0] == '2027-07-02' and not s['stale'], f"until {s['until']} {s['phase']} first {s['predicted'][0]}")
            s = stats(pg, days('2027-06-01', 5), None, '2027-08-05')
            ok('A10. more than a whole cycle overdue: no estimates are shown at all', s['stale'] and s['predicted'] == [] and s['phase'] is None and s['fertile'] is None)
            s = stats(pg, days('2027-05-03', 5) + days('2027-06-01', 2), None, '2027-06-02')
            ok('A11. a period still in progress is not used for the usual period length', s['bleeding'] and s['phase'] == 'period' and s['periodLen'] == 5 and s['cycleDay'] == 2 and s['cycleLen'] == 29, f"period {s['periodLen']} day {s['cycleDay']} cycle {s['cycleLen']}")
            s = stats(pg, days('2027-05-01', 3) + days('2027-05-19', 3) + days('2027-06-06', 3), None, '2027-06-10')
            ok('A12. cycles under 21 days get no fertile-window estimate', s['cycleLen'] == 18 and s['fertile'] is None and s['fertileDays'] == [] and s['phase'] is None and len(s['predicted']) > 0, f"{s['cycleLen']} {s['fertile']}")
            ok('A13. nothing logged: no numbers are made up', (lambda e: not e['has'] and e['cycleDay'] is None and e['next'] is None and e['predicted'] == [])(stats(pg, [])))

            # ── B. set-up and the page (desktop) ──────────────────────────────
            go(pg, '/cycle'); ok('B1. first visit shows set-up, with nothing pre-filled', pg.get_by_text('When did your last period start?').count() == 1 and pg.locator('input[aria-label="First day of your last period"]').input_value() == '' and L(pg, 'L.cycleDays().length') == 0)
            pg.locator('input[aria-label="First day of your last period"]').fill(day(-10)); pg.locator('input[aria-label="Days it lasted"]').fill('5'); pg.get_by_role('button', name='Start tracking').click(); pg.wait_for_timeout(500)
            line = pg.locator('[data-cycle=line]').inner_text(); basis = pg.locator('[data-cycle=basis]').inner_text()
            ok('B2. after set-up: day 11, next period in 18 days, and the 28-day assumption is stated', pg.get_by_text('Day 11', exact=True).count() >= 1 and 'in 18 days' in line and 'Assuming a 28-day cycle' in basis and L(pg, 'L.cycleDays().length') == 5, line + ' | ' + basis)
            ok('B3. the calendar shows 5 period days and expected days, all from her dates', pg.locator('button[data-cycle=period]').count() == 5 and pg.locator('button[data-cycle=expected]').count() >= 5 and pg.locator('button[data-cycle=fertile]').count() >= 1, f"{pg.locator('button[data-cycle=period]').count()} period, {pg.locator('button[data-cycle=expected]').count()} expected")
            ok('B4. future days cannot be logged', pg.locator('button[data-cycle=expected]').first.is_disabled() and L(pg, f"(L.logDay({json.dumps(day(3))}, {{ flow: 'heavy' }}), L.cycleDays().length)") == 5)
            pg.get_by_role('group', name='Bleeding').get_by_role('button', name='Heavy').click(); pg.wait_for_timeout(300)
            ok('B5. logging bleeding today starts a new period; the 10-day gap is not counted as a cycle', 'Period day 1' in pg.locator('[data-cycle=line]').inner_text() and L(pg, "L.cycleNow().rows.map(r => r.counted).join()") == 'false,false' and pg.get_by_text('not counted').count() == 1, pg.locator('[data-cycle=line]').inner_text())
            pg.get_by_role('group', name='Bleeding').get_by_role('button', name='None').click(); pg.wait_for_timeout(300)
            ok('B6. setting it back to None undoes that', 'in 18 days' in pg.locator('[data-cycle=line]').inner_text() and L(pg, 'L.cycleDays().length') == 5)
            pg.get_by_role('group', name='Symptoms').get_by_role('button', name='Cramps').click(); pg.get_by_role('group', name='Symptoms').get_by_role('button', name='Low energy').click(); pg.locator('textarea[aria-label=Note]').fill('Slept badly'); pg.locator('textarea[aria-label=Note]').blur(); pg.wait_for_timeout(300)
            td = L(pg, f"L.cycleDay({json.dumps(day(0))})")
            ok('B7. symptoms and a note save for today without counting as a period', td == {'date': day(0), 'flow': None, 'symptoms': ['Cramps', 'Low energy'], 'note': 'Slept badly'} and L(pg, 'L.cycleNow().periods.length') == 1, json.dumps(td))
            pg.get_by_role('button', name='Add a past period').first.click(); pg.wait_for_timeout(250); dlg = pg.get_by_role('dialog')
            dlg.locator('input[aria-label="First day of the period"]').fill(day(-38)); dlg.locator('input[aria-label="Days it lasted"]').fill('4'); dlg.locator('select[aria-label=Flow]').select_option('light'); dlg.get_by_role('button', name='Add period').click(); pg.wait_for_timeout(400)
            ok('B8. adding an earlier period gives a real 28-day cycle, and the estimate switches to her own log', 'From your last 1 cycle: usually 28 days' in pg.locator('[data-cycle=basis]').inner_text() and L(pg, 'L.cycleNow().cycleFrom') == 'logged' and L(pg, f"L.cycleDay({json.dumps(day(-38))}).flow") == 'light', pg.locator('[data-cycle=basis]').inner_text())
            pg.locator(f'button[aria-label^="Open "]').last.click(); pg.wait_for_timeout(250); dlg = pg.get_by_role('dialog')
            dlg.get_by_role('group', name='Bleeding').get_by_role('button', name='Heavy').click(); pg.wait_for_timeout(250)
            ok('B9. any past day opens from History and can be changed', L(pg, f"L.cycleDay({json.dumps(day(-38))}).flow") == 'heavy' and dlg.get_by_text('Day 1').count() >= 1)
            pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
            pg.wait_for_timeout(900); pg.reload(); pg.wait_for_timeout(900); go(pg, '/cycle')
            ok('B10. everything is still there after closing and reopening', L(pg, 'L.cycleDays().length') == 10 and L(pg, f"L.cycleDay({json.dumps(day(0))}).note") == 'Slept badly')

            # ── C. Today, Planner, and staying out of everything else ─────────
            go(pg, '/today'); card = pg.locator('.card', has=pg.get_by_text('Cycle', exact=True))
            ok('C1. Today shows the cycle day and the next expected date', card.count() == 1 and 'Day 11' in card.inner_text() and 'in 18 days' in card.inner_text(), card.inner_text().replace('\n', ' | ') if card.count() else 'no card')
            go(pg, '/planner/month'); exp = pg.locator('i[aria-label="Period expected (estimate)"]').count(); per = pg.locator('i[aria-label="Period"]').count()
            go(pg, f"/planner/month?d={day(18)}"); exp2 = pg.locator('i[aria-label="Period expected (estimate)"]').count()
            ok('C2. the Planner marks expected days (5 in the month they fall in)', exp2 >= 5, f"this month: {per} period, {exp} expected; month of the next period: {exp2} expected")
            go(pg, '/personal'); pg.wait_for_timeout(300)
            plain = L(pg, "L.list('habits').filter(h => !h.archived).length"); act = L(pg, "L.list('activity').filter(a => /cycle|period/i.test(a.summary || '')).length"); found = L(pg, "L.search('cycle').length + L.search('slept').length + L.search('cramps').length")
            ok('C3. nothing from the tracker appears in habit lists, the activity log or search', plain == 0 and act == 0 and found == 0 and pg.get_by_text('Cycle day').count() == 0, f"habits {plain}, activity {act}, search {found}")
            ids = L(pg, "L.raw().db.habits.filter(h => h.kind === 'cycle-day').map(h => h.id + '|' + h.date).sort()")
            ctx2, pg2 = new_page(br); fresh(pg2); L(pg2, f"L.logDay({json.dumps(day(-10))}, {{ flow: 'light' }})"); other = L(pg2, "L.raw().db.habits.filter(h => h.kind === 'cycle-day').map(h => h.id + '|' + h.date)[0]"); ctx2.close()
            ok('C4. the same day logged on another device gets the same record id, so the two merge rather than duplicate', other in ids and len(set(i.split('|')[0] for i in ids)) == 10, other)
            go(pg, '/cycle'); pg.get_by_role('button', name='Cycle options').click(); pg.get_by_role('menuitem', name='Cycle settings').click(); pg.wait_for_timeout(250); dlg = pg.get_by_role('dialog')
            dlg.get_by_text('Show on Today').click(); dlg.get_by_text('Show on the Planner').click(); dlg.get_by_text('Show fertile-window and phase estimates').click(); pg.wait_for_timeout(250); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
            fert = pg.locator('button[data-cycle=fertile]').count(); go(pg, '/today'); tc = pg.locator('.card', has=pg.get_by_text('Cycle', exact=True)).count(); go(pg, f"/planner/month?d={day(18)}"); pm = pg.locator('i[aria-label="Period expected (estimate)"]').count()
            ok('C5. each of the three can be switched off: Today card, Planner marks, fertile-window estimate', tc == 0 and pm == 0 and fert == 0, f"today {tc}, planner {pm}, fertile {fert}")
            go(pg, '/cycle'); pg.get_by_role('button', name='Cycle options').click(); pg.get_by_role('menuitem', name='Cycle settings').click(); pg.wait_for_timeout(250); dlg = pg.get_by_role('dialog')
            dlg.locator('input[aria-label="Usual cycle length"]').fill('90'); bad = dlg.get_by_role('button', name='Save lengths').is_disabled(); dlg.locator('input[aria-label="Usual cycle length"]').fill('31'); dlg.get_by_role('button', name='Save lengths').click(); pg.wait_for_timeout(300)
            ok('C6. an impossible cycle length is refused; a sensible one is used while only one cycle is logged', bad and L(pg, 'L.cycleNow().cycleLen') == 31 and L(pg, 'L.cycleNow().cycleFrom') == 'set', f"{L(pg, 'L.cycleNow().cycleLen')} {L(pg, 'L.cycleNow().cycleFrom')}")
            pg.get_by_role('button', name='Cycle options').click(); pg.get_by_role('menuitem', name='Erase all cycle data').click(); pg.wait_for_timeout(250); confirm(pg, 'Erase everything'); pg.wait_for_timeout(300)
            left = L(pg, "L.raw().db.habits.filter(h => (h.kind === 'cycle-day' || h.kind === 'cycle') && (!h.deletedAt || h.flow || h.note || (h.symptoms || []).length || h.typicalCycle)).length")
            ok('C7. erase removes every logged day and setting, blanked before deletion, and set-up returns', left == 0 and L(pg, 'L.cycleDays().length') == 0 and pg.get_by_text('When did your last period start?').count() == 1, f"{left} records still holding data")
            ok('C8. no page errors (desktop)', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            # ── D. phone ──────────────────────────────────────────────────────
            ctx, pg = new_page(br, mobile=True); fresh(pg)
            pg.add_style_tag(content='.scroll{isolation:isolate}')   # layer the scrolling areas the way iPhone Safari can
            go(pg, '/cycle'); pg.locator('input[aria-label="First day of your last period"]').fill(day(-2)); pg.get_by_role('button', name='Start tracking').click(); pg.wait_for_timeout(500)
            m = pg.evaluate("""() => ({ wide: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('[role=group][aria-label=Bleeding] button')].filter(b => b.getBoundingClientRect().height < 44).length, fonts: [...document.querySelectorAll('input.inp, textarea.inp, select.inp')].filter(i => parseFloat(getComputedStyle(i).fontSize) < 16).length })""")
            ok('D1. on a phone the page fits the screen, bleeding buttons are 44px tall and fields do not trigger zoom', m['wide'] <= 0 and m['small'] == 0 and m['fonts'] == 0 and pg.get_by_text('Day 3', exact=True).count() >= 1, json.dumps(m))
            pg.locator('button[data-cycle=period]').first.click(); pg.wait_for_timeout(350)
            top = pg.evaluate("""() => { const d = document.querySelector('[role=dialog]'), b = [...d.querySelectorAll('button')].find(x => x.textContent.includes('Day before')), r = b.getBoundingClientRect(), t = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2); return { onTop: t === b || b.contains(t), inBody: d.parentElement.parentElement === document.body, bottom: Math.round(r.bottom), h: innerHeight }; }""")
            ok('D2. a pop-up on a phone sits above the nav bar: its bottom buttons can be tapped', top['onTop'] and top['inBody'] and top['bottom'] <= top['h'], json.dumps(top))
            pg.get_by_role('dialog').get_by_role('group', name='Symptoms').get_by_role('button', name='Headache').click(); pg.wait_for_timeout(250)
            ok('D3. logging from the day sheet works on a phone', L(pg, f"L.cycleDay({json.dumps(day(-2))}).symptoms.join()") == 'Headache')
            pg.keyboard.press('Escape'); go(pg, '/today'); ok('D4. the Today card shows on a phone', pg.locator('.card', has=pg.get_by_text('Cycle', exact=True)).count() == 1)

            # ── E. Sober calendar month lengths (found while building this) ───
            go(pg, '/sober'); pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(500)
            counts = pg.evaluate("""() => [...document.querySelectorAll('.card .grid.grid-cols-7')].map(g => g.querySelectorAll('button').length)""")
            y = T.year; leap = y % 4 == 0 and (y % 100 != 0 or y % 400 == 0)
            ok('E1. the Sober year calendar shows the right number of days in every month', counts == [31, 29 if leap else 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31], json.dumps(counts))
            ok('E2. no page errors (phone)', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()
        except Exception as e:
            traceback.print_exc(); ok('run completed', False, str(e)[:300])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed"); json.dump(results, open('/tmp/cycle_flow.json', 'w')); sys.exit(1 if bad else 0)
main()
