# The Sober clock and money saved, in a real browser with the clock held at chosen times (Perth):
# days and hours from the time of day she picked, what a drink day does, the money, the settings sheet, Today, phone.
import json, sys, re, traceback
from datetime import datetime, timezone, timedelta
from playwright.sync_api import sync_playwright
LIFE = 'http://127.0.0.1:4173/'
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + detail) if detail else ''))
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=600): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
PERTH = timezone(timedelta(hours=8))
def perth(y, mo, d, h=0, mi=0): return datetime(y, mo, d, h, mi, tzinfo=PERTH)
def txt(loc): return ' '.join(loc.inner_text().split())
def new_page(br, at, mobile=False):
    ctx = br.new_context(viewport={'width': 440, 'height': 956} if mobile else {'width': 1440, 'height': 900}, has_touch=mobile, is_mobile=mobile, timezone_id='Australia/Perth', locale='en-AU')
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e)[:300]))
    pg.clock.install(time=at); pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
    return ctx, pg
# pure rules: a habit record and a wall-clock time in Perth go in, the clock comes out
CALC = """(h, date, hh, mm) => { const c = L.soberClock({ id: 'x', startDate: '2027-01-01', log: [], slips: [], ...h }, L.zonedToUtc(date, hh * 60 + mm).getTime());
  return { ...c, from: L.zoned(c.from), nextAt: c.nextAt && L.zoned(c.nextAt), turnsAt: L.zoned(c.turnsAt) }; }"""
def calc(pg, h, date, hh, mm=0): return L(pg, f"({CALC})({json.dumps(h)}, {json.dumps(date)}, {hh}, {mm})")

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            # ── A. the rules ──────────────────────────────────────────────────
            ctx, pg = new_page(br, perth(2027, 1, 11, 18, 30))
            ok('A0. the test clock is held at 6:30 pm on 11 Jan 2027, Perth', L(pg, 'L.today()') == '2027-01-11' and L(pg, 'L.nowMin()') == 18 * 60 + 30)
            c = calc(pg, {}, '2027-01-11', 18, 30)
            ok('A1. day one at 4 pm, ten days and two and a half hours later: 10 days 2 hours, 242 hours in all', c['running'] and c['days'] == 10 and c['hours'] == 2 and c['totalHours'] == 242 and c['from'] == {'date': '2027-01-01', 'min': 960, 'sec': 0}, f"{c['days']} days {c['hours']} hours, {c['totalHours']} hours")
            c = calc(pg, {}, '2027-01-11', 9)
            ok('A2. the same morning, before 4 pm: still day 9, 17 hours in', c['days'] == 9 and c['hours'] == 17 and c['totalHours'] == 233 and c['turnsAt'] == {'date': '2027-01-11', 'min': 960, 'sec': 0}, f"{c['days']} days {c['hours']} hours")
            a = calc(pg, {}, '2027-01-11', 15, 59); b = calc(pg, {}, '2027-01-11', 16, 0)
            ok('A3. the day is added at 4:00 pm exactly, not at midnight', (a['days'], a['hours']) == (9, 23) and (b['days'], b['hours']) == (10, 0) and calc(pg, {}, '2027-01-11', 0, 1)['days'] == 9, f"3:59 pm: {a['days']}d {a['hours']}h; 4:00 pm: {b['days']}d {b['hours']}h")
            c = calc(pg, {}, '2027-01-01', 10)
            ok('A4. on day one before 4 pm nothing is counted yet and it says when it starts', not c['running'] and c['days'] == 0 and c['hours'] == 0 and c['totalHours'] == 0 and c['daysAll'] == 0 and c['from']['date'] == '2027-01-01' and c['from']['min'] == 960)
            c = calc(pg, {'slips': ['2027-01-05']}, '2027-01-11', 18, 30)
            ok('A5. a drink day on the 5th: the clock restarts at 4 pm on the 6th, and the nine other completed days still count', c['days'] == 5 and c['hours'] == 2 and c['from'] == {'date': '2027-01-06', 'min': 960, 'sec': 0} and c['daysAll'] == 9, f"{c['days']} days {c['hours']} hours; {c['daysAll']} alcohol-free days in all")
            c = calc(pg, {'slips': ['2027-01-11']}, '2027-01-11', 18, 30)
            ok('A6. a drink logged today stops the clock until 4 pm tomorrow and keeps the ten days already done', not c['running'] and c['from'] == {'date': '2027-01-12', 'min': 960, 'sec': 0} and c['daysAll'] == 10 and c['days'] == 0)
            c = calc(pg, {'spend': {'amount': 70, 'per': 'week'}}, '2027-01-11', 18, 30); n = calc(pg, {}, '2027-01-11', 18, 30)
            d = calc(pg, {'spend': {'amount': 12.5, 'per': 'day'}}, '2027-01-11', 18, 30); m = calc(pg, {'spend': {'amount': 365, 'per': 'month'}}, '2027-01-11', 18, 30)
            ok('A7. money is her figure times completed alcohol-free days, and nothing until she enters one', c['perDay'] == 10 and c['saved'] == 100 and n['saved'] is None and n['perDay'] is None and d['saved'] == 125 and m['perDay'] == 12 and m['saved'] == 120, f"$70 a week: ${c['saved']}; $12.50 a day: ${d['saved']}; $365 a month: ${m['saved']}")
            c = calc(pg, {'spend': {'amount': 70, 'per': 'week'}, 'slips': ['2027-01-05']}, '2027-01-11', 18, 30)
            ok('A8. a drink day takes one day out of the money and leaves the rest', c['saved'] == 90 and c['daysAll'] == 9)
            c = calc(pg, {'clockMin': 0}, '2027-01-11', 18, 30); e = calc(pg, {'clockMin': 360}, '2027-01-11', 5)
            ok('A9. the start time can be changed (midnight: 10 days 18 hours; 6 am, checked at 5 am: 9 days 23 hours)', (c['days'], c['hours']) == (10, 18) and (e['days'], e['hours']) == (9, 23))
            c = calc(pg, {}, '2027-01-11', 18, 30)
            ok('A10. next milestone is 14 days, at 4 pm on 15 Jan', c['next'] == 14 and c['nextAt'] == {'date': '2027-01-15', 'min': 960, 'sec': 0})
            c = calc(pg, {'slips': ['2026-12-20', '2027-02-01']}, '2027-01-11', 18, 30)
            ok('A11. drink days before day one or in the future are ignored', c['days'] == 10 and c['daysAll'] == 10)

            # ── B. on the page ────────────────────────────────────────────────
            go(pg, '/sober'); pg.locator('input[type=date]').fill('2027-01-01'); pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(400)
            clock = txt(pg.locator('[data-sober="clock"]')); saved = txt(pg.locator('[data-sober="saved"]'))
            ok('B1. the page leads with days and hours, total hours and when it started', '10 days' in clock and '2 hours' in clock and '242 hours in all' in clock and 'since 4:00 pm, Fri 1 Jan' in clock and 'turns over at 4:00 pm' in clock, clock[:140])
            ok('B2. next milestone shows how long to go', 'Next: 14 days, in 3 days 22 hours' in clock, clock[-90:])
            ok('B3. no money is shown or guessed until she enters what she spent', '$' not in saved and pg.get_by_role('button', name='Add what you used to spend').count() == 1 and L(pg, 'L.soberHabit().spend') is None, saved[:80])
            pg.clock.fast_forward('01:00:00'); pg.wait_for_timeout(300); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('B4. left open for an hour, the hours move by themselves', '10 days' in clock and '3 hours' in clock and '243 hours in all' in clock, clock[:70])
            pg.get_by_role('button', name='Add what you used to spend').click(); pg.wait_for_timeout(300); dlg = pg.get_by_role('dialog')
            ok('B5. the sheet opens on 4:00 pm with the amount empty', dlg.get_by_label('My day starts at').input_value() == '16:00' and dlg.get_by_label('What I used to spend on alcohol').input_value() == '' and dlg.get_by_label('How often').input_value() == 'week')
            dlg.get_by_label('What I used to spend on alcohol').fill('210'); pg.wait_for_timeout(150)
            ok('B6. it shows the working before saving', '$30.00 a day' in txt(dlg) and '$300.00' in txt(dlg), txt(dlg)[-90:])
            dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(350); saved = txt(pg.locator('[data-sober="saved"]')); h = L(pg, 'L.soberHabit()')
            ok('B7. saving shows the money: $300.00, $30.00 a day × 10 alcohol-free days, $10,950 over a year', h['spend'] == {'amount': 210, 'per': 'week'} and '$300.00' in saved and '$30.00 a day × 10 alcohol-free days' in saved and '$10,950 over a full year' in saved, saved)
            row = L(pg, "L.toRow('habits', L.soberHabit())")
            ok('B8. the figure and the start time travel with the record when it syncs', json.dumps(row).count('"spend"') == 1 and '210' in json.dumps(row), json.dumps(row.get('extra', row))[:160])
            pg.get_by_role('button', name='Tracker options').click(); pg.get_by_role('menuitem', name='Clock and money').click(); pg.wait_for_timeout(300); dlg = pg.get_by_role('dialog')
            dlg.get_by_label('My day starts at').fill('06:00'); dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(350); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('B9. changing the start time to 6 am re-counts from 6 am on day one', L(pg, 'L.soberHabit().clockMin') == 360 and '10 days' in clock and '13 hours' in clock and 'since 6:00 am, Fri 1 Jan' in clock and L(pg, "JSON.stringify(L.toRow('habits', L.soberHabit()))").count('clockMin') == 1, clock[:110])
            L(pg, "L.setClock(L.soberHabit(), 960)"); pg.wait_for_timeout(250)
            pg.get_by_role('button', name='I drank today').click(); pg.wait_for_timeout(250); pg.get_by_role('dialog').get_by_role('button', name='Log it').click(); pg.wait_for_timeout(350)
            clock = txt(pg.locator('[data-sober="clock"]')); saved = txt(pg.locator('[data-sober="saved"]'))
            ok('B10. logging a drink today: the clock says when it starts again, and the money already saved stays', 'Starts again at 4:00 pm tomorrow' in clock and '$300.00' in saved, clock[:120])
            pg.get_by_role('button', name='Undo').first.click(); pg.wait_for_timeout(300); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('B11. undoing it puts the clock back', '10 days' in clock and '3 hours' in clock, clock[:60])
            go(pg, '/today'); card = pg.locator('[data-sober="today-card"]').first; t = txt(card)
            ok('B12. Today shows days and hours, and no money', '10 days' in t and '3 hours' in t and '$' not in t and card.locator('img').count() == 0, t[:90])
            pg.clock.fast_forward('21:00:00'); pg.wait_for_timeout(300); t = txt(pg.locator('[data-sober="today-card"]').first)
            ok('B13. the next afternoon at 4:30 pm it reads 11 days 0 hours', '11 days' in t and '0 hours' in t, t[:60])
            go(pg, '/sober'); saved = txt(pg.locator('[data-sober="saved"]'))
            ok('B14. and the money has gone up by one day', '$330.00' in saved and '11 alcohol-free days' in saved, saved[:80])
            go(pg, '/sober'); pg.get_by_role('button', name='Tracker options').click(); pg.get_by_role('menuitem', name='Clock and money').click(); pg.wait_for_timeout(300); dlg = pg.get_by_role('dialog')
            dlg.get_by_label('What I used to spend on alcohol').fill(''); dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(300)
            ok('B15. clearing the amount hides the money again', L(pg, 'L.soberHabit().spend') is None and '$' not in txt(pg.locator('[data-sober="saved"]')))
            ok('B16. no page errors', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            # ── C. day one, before 4 pm ───────────────────────────────────────
            ctx, pg = new_page(br, perth(2027, 1, 1, 14, 46)); go(pg, '/sober'); pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(400)
            clock = txt(pg.locator('[data-sober="clock"]'))
            ok('C1. started today at 2:46 pm: it says it starts at 4:00 pm today, in 2 hours', 'Starts at 4:00 pm today' in clock and 'In 2 hours' in clock, clock[:120])
            go(pg, '/today'); ok('C2. Today says the same', 'Starts at 4:00 pm today' in txt(pg.locator('[data-sober="today-card"]').first))
            pg.clock.fast_forward('01:30:00'); pg.wait_for_timeout(300); t = txt(pg.locator('[data-sober="today-card"]').first)
            ok('C3. at 4:16 pm the clock is running and the first hour is shown in minutes', '16 minutes' in t, t[:60])
            go(pg, '/sober'); clock = txt(pg.locator('[data-sober="clock"]')); ok('C4. the page says the same, with the start time', '16 minutes' in clock and 'Since 4:00 pm today' in clock and 'first full day lands at 4:00 pm tomorrow' in clock, clock[:90])
            pg.clock.fast_forward('00:50:00'); pg.wait_for_timeout(300); clock = txt(pg.locator('[data-sober="clock"]')); ok('C5. after the first hour it switches to days and hours', '0 days' in clock and '1 hour ' in clock, clock[:60]); ctx.close()

            # ── D. phone ──────────────────────────────────────────────────────
            ctx, pg = new_page(br, perth(2027, 1, 11, 18, 30), mobile=True); go(pg, '/sober'); pg.locator('input[type=date]').fill('2027-01-01'); pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(400)
            pg.get_by_role('button', name='Add what you used to spend').click(); pg.wait_for_timeout(350); dlg = pg.get_by_role('dialog')
            dlg.get_by_label('What I used to spend on alcohol').fill('210'); box = dlg.get_by_role('button', name='Save').bounding_box()
            top = pg.evaluate("(() => { const b = [...document.querySelectorAll('[role=dialog] button')].find(x => x.textContent.trim() === 'Save'), r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e === b || b.contains(e); })()")
            fonts = pg.evaluate("[...document.querySelectorAll('[role=dialog] input, [role=dialog] select')].map(e => parseFloat(getComputedStyle(e).fontSize))")
            ok('D1. phone: Save is on screen and tappable, and the fields will not zoom the page', box and box['y'] + box['height'] <= 956 and top and all(f >= 16 for f in fonts), f"Save bottom at {int(box['y'] + box['height'])} px, field fonts {fonts}")
            dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(350)
            over = pg.evaluate('document.documentElement.scrollWidth > innerWidth'); saved = txt(pg.locator('[data-sober="saved"]'))
            ok('D2. phone: clock and money both show, no sideways scroll', '10 days' in txt(pg.locator('[data-sober="clock"]')) and '$300.00' in saved and not over)
            ok('D3. no page errors on the phone', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()
        except Exception as e:
            traceback.print_exc(); ok('run completed', False, str(e)[:300])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed"); sys.exit(1 if bad else 0)
main()
