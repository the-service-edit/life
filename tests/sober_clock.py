# The Sober clock and money saved, in a real browser with the clock held at chosen times (Perth): days and hours
# counted by themselves from the moment she started, "I had a drink" resetting it, the money, the settings, Today, phone.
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
# pure rules: a tracker record and a wall-clock time in Perth go in, the clock comes out
CALC = """(h, date, hh, mm) => { const c = L.soberClock({ id: 'x', startDate: '2026-12-31', clockMin: 1200, slips: [], slipAt: {}, ...h }, L.zonedToUtc(date, hh * 60 + mm).getTime());
  return { ...c, from: L.zoned(c.from), startAt: L.zoned(c.startAt), nextAt: c.nextAt && L.zoned(c.nextAt), turnsAt: L.zoned(c.turnsAt) }; }"""
def calc(pg, h, date, hh, mm=0): return L(pg, f"({CALC})({json.dumps(h)}, {json.dumps(date)}, {hh}, {mm})")
def iso(y, mo, d, h, mi): return perth(y, mo, d, h, mi).astimezone(timezone.utc).strftime('%Y-%m-%dT%H:%M:%S.000Z')
def at(date, m): return {'date': date, 'min': m, 'sec': 0}
def setup(pg, date='2026-12-31', time='20:00'):
    go(pg, '/sober'); pg.get_by_label('Start day').fill(date); pg.get_by_label('Start time').fill(time); pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(400)

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            # ── A. the rules (started 8:00 pm on New Year's Eve) ──────────────
            ctx, pg = new_page(br, perth(2027, 1, 10, 22, 30))
            ok('A0. the test clock is held at 10:30 pm on 10 Jan 2027, Perth', L(pg, 'L.today()') == '2027-01-10' and L(pg, 'L.nowMin()') == 22 * 60 + 30)
            c = calc(pg, {}, '2027-01-01', 16, 1)
            ok('A1. started 8 pm on 31 Dec, looked at 4:01 pm on 1 Jan: 0 days 20 hours', c['running'] and c['days'] == 0 and c['hours'] == 20 and c['totalHours'] == 20 and c['startAt'] == at('2026-12-31', 1200) and not c['reset'], f"{c['days']} days {c['hours']} hours")
            a = calc(pg, {}, '2027-01-01', 19, 59); b = calc(pg, {}, '2027-01-01', 20, 0); m = calc(pg, {}, '2027-01-01', 0, 1)
            ok('A2. it clocks over by itself at 8:00 pm, not at midnight', (a['days'], a['hours']) == (0, 23) and (b['days'], b['hours']) == (1, 0) and (m['days'], m['hours']) == (0, 4), f"7:59 pm: {a['days']}d {a['hours']}h; 8:00 pm: {b['days']}d {b['hours']}h")
            c = calc(pg, {}, '2027-01-10', 22, 30)
            ok('A3. ten days and two and a half hours on: 10 days 2 hours, 242 hours, next day added 8 pm tomorrow, 14 days on 14 Jan', c['days'] == 10 and c['hours'] == 2 and c['totalHours'] == 242 and c['turnsAt'] == at('2027-01-11', 1200) and c['next'] == 14 and c['nextAt'] == at('2027-01-14', 1200) and c['daysAll'] == 10 and c['best'] == 10)
            c = calc(pg, {'startDate': '2027-01-10', 'clockMin': 1380}, '2027-01-10', 22, 30)
            ok('A4. a start time still ahead today: nothing counted yet, and it says when it starts', not c['running'] and c['days'] == 0 and c['totalHours'] == 0 and c['daysAll'] == 0 and c['from'] == at('2027-01-10', 1380) and not c['reset'])
            tap = {'slips': ['2027-01-05'], 'slipAt': {'2027-01-05': iso(2027, 1, 5, 21, 15)}}
            c = calc(pg, tap, '2027-01-10', 22, 30)
            ok('A5. "I had a drink" tapped at 9:15 pm on the 5th: the clock restarts from that minute (5 days 1 hour), the 5 days before are kept', c['days'] == 5 and c['hours'] == 1 and c['from'] == at('2027-01-05', 21 * 60 + 15) and c['reset'] and c['daysAll'] == 10 and c['best'] == 5, f"{c['days']} days {c['hours']} hours; {c['daysAll']} days in all; longest {c['best']}")
            c = calc(pg, {'slips': ['2027-01-10'], 'slipAt': {'2027-01-10': iso(2027, 1, 10, 22, 30)}}, '2027-01-10', 22, 30)
            ok('A6. tapped this minute: the clock is at zero and running, and the ten days already done are kept', c['running'] and c['days'] == 0 and c['minutes'] == 0 and c['daysAll'] == 10 and c['best'] == 10)
            c = calc(pg, {'slips': ['2027-01-05']}, '2027-01-10', 22, 30)
            ok('A7. a drink day marked on the calendar afterwards (no time): that date is taken out and the clock restarts at the midnight that ends it', c['from'] == at('2027-01-06', 0) and (c['days'], c['hours']) == (4, 22) and c['daysAll'] == 8 and c['best'] == 4, f"{c['days']} days {c['hours']} hours; {c['daysAll']} days in all")
            c = calc(pg, {'slips': ['2027-01-03', '2027-01-05'], 'slipAt': {'2027-01-03': iso(2027, 1, 3, 20, 0), '2027-01-05': iso(2027, 1, 5, 21, 15)}}, '2027-01-10', 22, 30)
            ok('A8. two drinks: three runs, each counted (3 + 2 + 5 days), longest 5', c['daysAll'] == 10 and c['best'] == 5 and c['days'] == 5)
            n = calc(pg, {}, '2027-01-10', 22, 30); w = calc(pg, {**tap, 'spend': {'amount': 70, 'per': 'week'}}, '2027-01-10', 22, 30)
            d = calc(pg, {'spend': {'amount': 12.5, 'per': 'day'}}, '2027-01-10', 22, 30); m = calc(pg, {'spend': {'amount': 365, 'per': 'month'}}, '2027-01-10', 22, 30); k = calc(pg, {'slips': ['2027-01-05'], 'spend': {'amount': 70, 'per': 'week'}}, '2027-01-10', 22, 30)
            ok('A9. money is her figure times completed alcohol-free days, nothing until she enters one, and a drink does not wipe it', n['saved'] is None and n['perDay'] is None and w['perDay'] == 10 and w['saved'] == 100 and d['saved'] == 125 and m['perDay'] == 12 and m['saved'] == 120 and k['saved'] == 80, f"$70 a week with a reset: ${w['saved']}; $12.50 a day: ${d['saved']}; $365 a month: ${m['saved']}; with a whole drink day out: ${k['saved']}")
            c = calc(pg, {'slips': ['2026-12-20', '2027-02-01']}, '2027-01-10', 22, 30)
            ok('A10. drink days before the start or in the future are ignored', c['days'] == 10 and c['daysAll'] == 10 and not c['reset'])
            c = calc(pg, {'clockMin': None}, '2027-01-10', 22, 30)
            ok('A11. a tracker saved before the start time existed counts from 4:00 pm', c['startAt'] == at('2026-12-31', 960) and (c['days'], c['hours']) == (10, 6))

            # ── B. on the page ────────────────────────────────────────────────
            setup(pg); h = L(pg, 'L.soberHabit()')
            clock = txt(pg.locator('[data-sober="clock"]')); saved = txt(pg.locator('[data-sober="saved"]')); page = txt(pg.locator('main'))
            ok('B1. set up with 8:00 pm on 31 Dec: the page leads with 10 days 2 hours, 242 hours, and when it started', h['startDate'] == '2026-12-31' and h['clockMin'] == 1200 and '10 days' in clock and '2 hours' in clock and '242 hours in all' in clock and 'since 8:00 pm, 31 Dec 2026' in clock and 'Started 8:00 pm, Thursday 31 December 2026' in page, clock[:150])
            ok('B2. it says when the next day is added and how long to the next milestone', 'Next: 14 days, in 3 days 22 hours' in clock and 'The next day is added at 8:00 pm tomorrow' in clock, clock[-110:])
            ok('B3. there is nothing to tick: one "I had a drink" button, and the calendar is already filled in', pg.get_by_role('button', name='Alcohol-free today').count() == 0 and pg.get_by_role('button', name='I had a drink').count() == 1 and L(pg, "L.soberStats(L.soberHabit())")['afTotal'] == 11 and pg.locator('button[aria-label$=", alcohol-free"]').count() == 10, f"{pg.locator('button[aria-label$=\", alcohol-free\"]').count()} green days shown for 2027")
            ok('B4. no money is shown or guessed until she enters what she spent', '$' not in saved and pg.get_by_role('button', name='Add what you used to spend').count() == 1 and L(pg, 'L.soberHabit().spend') is None, saved[:80])
            pg.clock.fast_forward('01:00:00'); pg.wait_for_timeout(300); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('B5. left open for an hour, the hours move by themselves', '10 days' in clock and '3 hours' in clock and '243 hours in all' in clock, clock[:70])
            pg.get_by_role('button', name='Add what you used to spend').click(); pg.wait_for_timeout(300); dlg = pg.get_by_role('dialog')
            ok('B6. the sheet shows when she started, with the amount empty', dlg.get_by_label('The day I started').input_value() == '2026-12-31' and dlg.get_by_label('The time I started').input_value() == '20:00' and dlg.get_by_label('What I used to spend on alcohol').input_value() == '' and dlg.get_by_label('How often').input_value() == 'week')
            dlg.get_by_label('What I used to spend on alcohol').fill('210'); pg.wait_for_timeout(150)
            ok('B7. it shows the working before saving', '$30.00 a day' in txt(dlg) and '$300.00' in txt(dlg), txt(dlg)[-90:])
            dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(350); saved = txt(pg.locator('[data-sober="saved"]')); h = L(pg, 'L.soberHabit()')
            ok('B8. saving shows the money: $300.00, $30.00 a day × 10 alcohol-free days, $10,950 over a year', h['spend'] == {'amount': 210, 'per': 'week'} and h['startDate'] == '2026-12-31' and '$300.00' in saved and '$30.00 a day × 10 alcohol-free days' in saved and '$10,950 over a full year' in saved, saved)
            row = json.dumps(L(pg, "L.toRow('habits', L.soberHabit())"))
            ok('B9. the start time and the figure travel with the record when it syncs', row.count('"spend"') == 1 and row.count('"clockMin": 1200') == 1 and row.count('"startDate": "2026-12-31"') == 1)
            pg.get_by_role('button', name='Tracker options').click(); pg.get_by_role('menuitem', name='Clock and money').click(); pg.wait_for_timeout(300); dlg = pg.get_by_role('dialog')
            dlg.get_by_label('The day I started').fill('2027-01-01'); dlg.get_by_label('The time I started').fill('06:00'); dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(350); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('B10. the start day and time can be corrected, and everything re-counts', L(pg, 'L.soberHabit().clockMin') == 360 and L(pg, 'L.soberHabit().startDate') == '2027-01-01' and '9 days' in clock and '17 hours' in clock and 'since 6:00 am, Fri 1 Jan' in clock, clock[:110])
            L(pg, "L.setStart(L.soberHabit(), '2026-12-31', 1200)"); pg.wait_for_timeout(250)
            pg.get_by_role('button', name='I had a drink').click(); pg.wait_for_timeout(250); asked = pg.get_by_role('dialog').get_by_text('Reset the clock?').count(); pg.get_by_role('dialog').get_by_role('button', name='Yes, reset it').click(); pg.wait_for_timeout(350)
            clock = txt(pg.locator('[data-sober="clock"]')); saved = txt(pg.locator('[data-sober="saved"]')); note = txt(pg.locator('[data-sober="reset-note"]'))
            ok('B11. "I had a drink": one confirmation, then the clock is at zero and counting, and the money already saved stays', asked == 1 and '0 minutes' in clock and 'Since 11:30 pm today' in clock and '$300.00' in saved and 'Clock reset at 11:30 pm today' in note and pg.locator('button[aria-label$=", drink day"]').count() == 1, clock[:90] + ' | ' + note[:60])
            pg.get_by_role('button', name='Undo').first.click(); pg.wait_for_timeout(300); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('B12. Undo puts the clock back', '10 days' in clock and '3 hours' in clock and pg.locator('[data-sober="reset-note"]').count() == 0 and pg.locator('button[aria-label$=", drink day"]').count() == 0, clock[:60])
            pg.get_by_role('button', name='I had a drink').click(); pg.wait_for_timeout(250); pg.get_by_role('dialog').get_by_role('button', name='Yes, reset it').click(); pg.wait_for_timeout(300)
            pg.clock.fast_forward('25:10:00'); pg.wait_for_timeout(400); clock = txt(pg.locator('[data-sober="clock"]')); saved = txt(pg.locator('[data-sober="saved"]')); best = txt(pg.locator('[data-sober="best"]'))
            ok('B13. 25 hours after a reset it reads 1 day 1 hour by itself; money is 11 days; longest run still 10', '1 day' in clock and '1 hour' in clock and 'since 11:30 pm, Sun 10 Jan' in clock and '$330.00' in saved and '11 alcohol-free days' in saved and '10' in best, clock[:100] + ' | ' + saved[:60])
            go(pg, '/today'); card = pg.locator('[data-sober="today-card"]').first; t = txt(card)
            ok('B14. Today shows days and hours, no money, no photo and nothing to tick', '1 day' in t and '1 hour' in t and '$' not in t and card.locator('img').count() == 0 and card.get_by_role('button', name='Alcohol-free today').count() == 0, t[:90])
            g = L(pg, "L.goalProgress(L.list('goals').find(g => g.measure === 'sober'))")
            ok('B15. the linked goal counts alcohol-free days by itself, drink day left out', g['cur'] == 11 and g['target'] == 365 and g['auto'], g['label'])
            go(pg, '/sober'); pg.get_by_role('button', name='Tracker options').click(); pg.get_by_role('menuitem', name='Clock and money').click(); pg.wait_for_timeout(300); dlg = pg.get_by_role('dialog')
            dlg.get_by_label('What I used to spend on alcohol').fill(''); dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(300)
            ok('B16. clearing the amount hides the money again', L(pg, 'L.soberHabit().spend') is None and '$' not in txt(pg.locator('[data-sober="saved"]')))
            ok('B17. no page errors', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            # ── C. starting now, and a start later today ──────────────────────
            ctx, pg = new_page(br, perth(2027, 1, 1, 14, 46)); go(pg, '/sober')
            ok('C1. a new tracker offers today and the time now', pg.get_by_label('Start day').input_value() == '2027-01-01' and pg.get_by_label('Start time').input_value() == '14:46')
            pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(400); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('C2. started now: 0 minutes, and it says the first full day lands at the same time tomorrow', '0 minutes' in clock and 'Since 2:46 pm today' in clock and 'first full day lands at 2:46 pm tomorrow' in clock, clock[:120])
            pg.clock.fast_forward('01:30:00'); pg.wait_for_timeout(300); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('C3. after the first hour it switches to days and hours', '0 days' in clock and '1 hour ' in clock, clock[:60])
            L(pg, "L.setStart(L.soberHabit(), '2027-01-01', 1200)"); pg.wait_for_timeout(300); clock = txt(pg.locator('[data-sober="clock"]'))
            ok('C4. a start time later today: it says it starts at 8:00 pm today and counts nothing yet', 'Starts at 8:00 pm today' in clock and 'In 4 hours' in clock, clock[:110])
            go(pg, '/today'); ok('C5. Today says the same', 'Starts at 8:00 pm today' in txt(pg.locator('[data-sober="today-card"]').first)); ctx.close()

            # ── D. phone ──────────────────────────────────────────────────────
            ctx, pg = new_page(br, perth(2027, 1, 10, 22, 30), mobile=True); setup(pg)
            pg.get_by_role('button', name='Add what you used to spend').click(); pg.wait_for_timeout(350); dlg = pg.get_by_role('dialog')
            dlg.get_by_label('What I used to spend on alcohol').fill('210'); box = dlg.get_by_role('button', name='Save').bounding_box()
            top = pg.evaluate("(() => { const b = [...document.querySelectorAll('[role=dialog] button')].find(x => x.textContent.trim() === 'Save'), r = b.getBoundingClientRect(), e = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return e === b || b.contains(e); })()")
            fonts = pg.evaluate("[...document.querySelectorAll('[role=dialog] input, [role=dialog] select')].map(e => parseFloat(getComputedStyle(e).fontSize))"); wide = pg.evaluate("[...document.querySelectorAll('[role=dialog] input')].every(e => e.getBoundingClientRect().right <= innerWidth)")
            ok('D1. phone: Save is on screen and tappable, the fields fit and will not zoom the page', box and box['y'] + box['height'] <= 956 and top and all(f >= 16 for f in fonts) and wide, f"Save bottom at {int(box['y'] + box['height'])} px, field fonts {fonts}")
            dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(350)
            over = pg.evaluate('document.documentElement.scrollWidth > innerWidth'); saved = txt(pg.locator('[data-sober="saved"]')); b = pg.get_by_role('button', name='I had a drink').bounding_box()
            ok('D2. phone: clock and money both show, "I had a drink" is a full-height button, no sideways scroll', '10 days' in txt(pg.locator('[data-sober="clock"]')) and '$300.00' in saved and not over and b and b['height'] >= 44)
            ok('D3. no page errors on the phone', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()
        except Exception as e:
            traceback.print_exc(); ok('run completed', False, str(e)[:300])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed"); sys.exit(1 if bad else 0)
main()
