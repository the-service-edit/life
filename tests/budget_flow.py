# End-to-end check of Budget ("one new thing a month") in a real browser: the month rules with fixed dates, the wish
# list, choosing, passing, second-hand, unplanned purchases, closing a month with nothing, Today, and a phone screen.
import json, sys, traceback
from playwright.sync_api import sync_playwright
LIFE = 'http://127.0.0.1:4173/'
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + detail) if detail else ''))
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=500): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
def new_page(br, mobile=False):
    ctx = br.new_context(viewport={'width': 440, 'height': 956} if mobile else {'width': 1440, 'height': 900}, has_touch=mobile, is_mobile=mobile, timezone_id='Australia/Perth', locale='en-AU')
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e)[:300])); return ctx, pg
def fresh(pg): pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
def confirm(pg, label): pg.get_by_role('dialog').get_by_role('button', name=label).click(); pg.wait_for_timeout(350)
def W(title, status='wanted', month=None, price=None, unplanned=False, added='2027-01-03', decided=None): return {'id': title, 'title': title, 'price': price, 'url': '', 'why': '', 'added': added, 'status': status, 'month': month, 'decided': decided, 'unplanned': unplanned}
R = {'perMonth': 1, 'windowDays': 5, 'none': [], 'since': None}
def ms(pg, ws, rule, month, d): return pg.evaluate("([ws, r, m, d]) => { const s = window.__life.monthState(ws, r, m, d); return { ...s, picks: s.picks.map(p => p.title) }; }", [ws, rule, month, d])
def dm(pg, ws, rule, d): return pg.evaluate("([ws, r, d]) => window.__life.decidingMonth(ws, r, d)", [ws, rule, d])
def set_rule(pg, per, win):
    pg.get_by_role('button', name='Rule options').click(); pg.get_by_role('menuitem', name='Change the rule').click(); pg.wait_for_timeout(200); dlg = pg.get_by_role('dialog')
    dlg.locator('input[aria-label="New things each month"]').fill(str(per)); dlg.locator('input[aria-label="Days at the end of the month"]').fill(str(win)); dlg.get_by_role('button', name='Save').click(); pg.wait_for_timeout(300)
def add(pg, title, price=''):
    pg.locator('input[aria-label="Something you want"]').fill(title); pg.locator('input[aria-label="Price (optional)"]').fill(price); pg.get_by_role('button', name='Add', exact=True).click(); pg.wait_for_timeout(200)

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            ctx, pg = new_page(br); fresh(pg)
            # ── A. the month rules, with fixed dates ──────────────────────────
            s = ms(pg, [W('Sheets')], R, '2027-01', '2027-01-01')
            ok('A1. early in the month choosing is closed and opens 5 days from the end (27 Jan)', not s['open'] and s['opens'] == '2027-01-27' and s['daysToOpen'] == 26 and s['left'] == 1, json.dumps([s['open'], s['opens'], s['daysToOpen']]))
            ok('A2. it opens on the 27th and stays open to the 31st', ms(pg, [], R, '2027-01', '2027-01-27')['open'] and ms(pg, [], R, '2027-01', '2027-01-31')['open'] and not ms(pg, [], R, '2027-01', '2027-01-26')['open'])
            ok('A3. February (28 days) opens on the 24th', ms(pg, [], R, '2027-02', '2027-02-01')['opens'] == '2027-02-24')
            ok('A4. the first 2 days of February can still settle January; the 3rd cannot', dm(pg, [], R, '2027-02-01') == '2027-01' and dm(pg, [], R, '2027-02-02') == '2027-01' and dm(pg, [], R, '2027-02-03') is None)
            one = [W('Sheets', 'picked', '2027-01', 180)]
            s = ms(pg, one, R, '2027-01', '2027-01-29')
            ok('A5. once the one thing is chosen the month is closed to more', s['used'] == 1 and s['left'] == 0 and not s['open'] and s['picks'] == ['Sheets'] and dm(pg, one, R, '2027-01-29') is None)
            s = ms(pg, one + [W('Headphones', 'picked', '2027-01', 300, True)], R, '2027-01', '2027-01-29')
            ok('A6. an unplanned purchase puts the month one over', s['used'] == 2 and s['over'] == 1)
            ok('A7. a month closed with nothing cannot be chosen for', not ms(pg, [], {**R, 'none': ['2027-01']}, '2027-01', '2027-01-30')['open'] and ms(pg, [], {**R, 'none': ['2027-01']}, '2027-01', '2027-01-30')['closedNone'])
            ok('A8. a 31-day window means any day; an allowance of 0 never opens', ms(pg, [], {**R, 'windowDays': 31}, '2027-01', '2027-01-01')['open'] and ms(pg, [], {**R, 'windowDays': 31}, '2027-02', '2027-02-01')['open'] and not ms(pg, [], {**R, 'perMonth': 0, 'windowDays': 31}, '2027-01', '2027-01-30')['open'])
            t = pg.evaluate("([ws, r, d]) => { const t = window.__life.wishTotals(ws, r, d); return [t.wanted.length, t.wantedValue, t.passed.length, t.passedValue, t.secondhand.length, t.monthsUsed, t.monthsSoFar, t.extra]; }", [[W('A', price=50), W('B', price=25.5), W('C', 'dropped', price=400, decided='2027-02-01'), W('D', 'secondhand', decided='2027-02-03'), W('E', 'picked', '2027-01', 90), W('F', 'picked', '2027-01', 10, True), W('Old', 'dropped', price=999, added='2026-11-01', decided='2026-12-01')], R, '2027-03-10'])
            ok('A9. totals: 2 wanted ($75.50), 1 passed on this year ($400, last year excluded), 1 second-hand, 1 of 3 months used, 1 extra', t == [2, 75.5, 1, 400, 1, 1, 3, 1], json.dumps(t))
            ok('A10. an unused month does not carry over: February has one pick, not two, after an empty January', ms(pg, [], R, '2027-02', '2027-02-26')['left'] == 1)

            ok('A11. months before the rule began are never asked about: starting on 1 Jan does not open December', dm(pg, [W('Sheets')], {**R, 'since': '2027-01'}, '2027-01-01') is None and dm(pg, [W('Sheets')], {**R, 'since': '2027-01'}, '2027-02-01') == '2027-01' and not ms(pg, [], {**R, 'since': '2027-03'}, '2027-01', '2027-03-10')['started'])

            # ── B. the page ───────────────────────────────────────────────────
            go(pg, '/budget'); cur = L(pg, "L.today().slice(0, 7)"); st = L(pg, "L.monthState(L.wishes(), L.wishRule(), L.today().slice(0, 7))")
            ok('B1. starts empty with the rule stated and nothing invented', pg.locator('[data-budget=headline]').inner_text() == 'Nothing new bought yet' and pg.get_by_text('Nothing on the list').count() == 1 and pg.get_by_text('One brand-new thing a month').count() >= 1 and L(pg, 'L.wishes().length') == 0)
            add(pg, 'Linen sheets', '180'); add(pg, 'Running vest', '$95'); add(pg, 'Ceramic lamp')
            ok('B2. wishes are added with or without a price', L(pg, "L.wishes().map(w => [w.title, w.price, w.status])") == [['Ceramic lamp', None, 'wanted'], ['Linen sheets', 180, 'wanted'], ['Running vest', 95, 'wanted']] and pg.get_by_text('$275 in total').count() == 1, json.dumps(L(pg, "L.wishes().map(w => [w.title, w.price])")))
            if not st['open']:
                sheets = L(pg, "L.wishes().find(w => w.title === 'Linen sheets').id")
                ok('B3. before the end of the month nothing can be chosen, on screen or otherwise', pg.get_by_role('button', name='Choose', exact=True).count() == 0 and L(pg, f"L.pickWish('{sheets}', '{cur}')") is False and L(pg, 'L.wishes().every(w => w.status === "wanted")') and 'You choose from' in pg.locator('[data-budget=line]').inner_text(), pg.locator('[data-budget=line]').inner_text())
            else: ok('B3. (run inside the deciding window: closed-state check skipped)', True)
            pg.get_by_role('button', name='Options for Running vest').click(); pg.get_by_role('menuitem', name="Don't want it any more").click(); pg.wait_for_timeout(300)
            ok('B4. passing on something records what was not spent', L(pg, "L.wishes().find(w => w.title === 'Running vest').status") == 'dropped' and pg.get_by_text('$95 not spent').count() >= 1 and pg.locator('[data-wish="Running vest"]').count() == 0)
            pg.get_by_role('button', name='Options for Ceramic lamp').click(); pg.get_by_role('menuitem', name='Got it second-hand').click(); pg.wait_for_timeout(300)
            pg.get_by_role('button', name='Decided').click(); pg.wait_for_timeout(200)
            ok('B5. second-hand does not use the month; both show under Decided', L(pg, f"L.monthState(L.wishes(), L.wishRule(), '{cur}').used") == 0 and pg.get_by_text('Second-hand', exact=True).count() == 1 and pg.get_by_text('Passed on', exact=True).count() == 1)
            pg.get_by_role('button', name='Put Ceramic lamp back on the wish list').click(); pg.wait_for_timeout(250)
            ok('B6. a decision can be undone back onto the list', L(pg, "L.wishes().find(w => w.title === 'Ceramic lamp').status") == 'wanted' and pg.locator('[data-wish="Ceramic lamp"]').count() == 1)
            set_rule(pg, 1, 31); go(pg, '/today', 400); card = pg.locator('.card', has=pg.get_by_text('One new thing', exact=True))
            ok('B7. when it is time to decide, Today says so', card.count() == 1 and 'Time to choose' in card.inner_text() and '2 things' in card.inner_text(), card.inner_text().replace('\n', ' | ') if card.count() else 'no card')
            go(pg, '/budget'); n = pg.get_by_role('button', name='Choose', exact=True).count()
            pg.locator('[data-wish="Linen sheets"]').get_by_role('button', name='Choose', exact=True).click(); pg.wait_for_timeout(250); confirm(pg, 'Choose it')
            ok('B8. choosing one makes it the month\'s new thing and closes the month to more', n == 2 and pg.locator('[data-budget=headline]').inner_text() == 'Linen sheets' and 'Linen sheets' in pg.locator(f'[data-month="{cur}"]').inner_text() and pg.get_by_role('button', name='Choose', exact=True).count() == 0 and pg.locator('[data-wish="Ceramic lamp"]').count() == 1, pg.locator('[data-budget=headline]').inner_text())
            go(pg, '/today', 400); ok('B9. the Today prompt goes once the month is settled', pg.locator('.card', has=pg.get_by_text('One new thing', exact=True)).count() == 0); go(pg, '/budget')
            pg.get_by_role('button', name='Log a new purchase').click(); pg.wait_for_timeout(200); dlg = pg.get_by_role('dialog'); dlg.locator('input[aria-label="What you bought"]').fill('Headphones'); dlg.locator('input[aria-label="Price paid"]').fill('300'); dlg.get_by_role('button', name='Log it').click(); pg.wait_for_timeout(300)
            ok('B10. an unplanned new purchase is logged honestly and shows the month as over', pg.locator('[data-budget=headline]').inner_text() == '2 new things bought, 1 over' and '1 over' in pg.locator(f'[data-month="{cur}"]').inner_text() and pg.get_by_text('1 extra purchase this year').count() == 1, pg.locator('[data-budget=headline]').inner_text())
            row = L(pg, "(() => { const n = L.list('notes').find(n => n.title === 'Linen sheets'), r = L.toRow('notes', n); return [r.title, r.kind, r.done, r.extra.price, r.extra.status, r.extra.month]; })()")
            ok('B11. a wish syncs as an ordinary note with its price, status and month', row == ['Linen sheets', 'wishlist', True, 180, 'picked', cur], json.dumps(row))
            # links and photos
            add(pg, 'https://shop.example.com/products/stoneware-mug-set-48213'); add(pg, 'Wool throw https://shop.example.com/throw', '140')
            got = L(pg, "L.wishes().filter(w => w.url).map(w => [w.title, w.url, w.price])")
            ok('B11a. pasting a link adds it as the wish\'s link, named from the page or from what was typed', got == [['Stoneware mug set', 'https://shop.example.com/products/stoneware-mug-set-48213', None], ['Wool throw', 'https://shop.example.com/throw', 140]] and pg.locator('[data-wish="Wool throw"] a[href="https://shop.example.com/throw"]').count() == 1, json.dumps(got))
            import base64 as _b; open('/tmp/wish.png', 'wb').write(_b.b64decode('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAYAAABytg0kAAAAFElEQVR42mP8z8Dwn4GBgYGJAQoAHgQCAZ7Qp3kAAAAASUVORK5CYII='))
            pg.get_by_role('button', name='Edit Wool throw').click(); pg.wait_for_timeout(250); dlg = pg.get_by_role('dialog'); dlg.locator('input[aria-label="Upload a photo of it"]').set_input_files('/tmp/wish.png'); pg.wait_for_timeout(1500)
            inside = dlg.locator('img[alt="Photo of Wool throw"]').count(); pg.keyboard.press('Escape'); pg.wait_for_timeout(250)
            ok('B11b. a photo can be added to a wish and shows on the list', inside == 1 and pg.locator('[data-wish="Wool throw"] img').count() == 1 and pg.locator('[data-wish="Ceramic lamp"] img').count() == 0)
            L(pg, "(L.wishes().filter(w => w.url).forEach(w => L.remove('notes', w.id)), 1)"); pg.wait_for_timeout(200)
            L(pg, "(L.create('notes', { title: 'Old boots', kind: 'wishlist', done: true }, { silent: true }), 1)"); pg.wait_for_timeout(200); go(pg, '/personal', 300)
            ok('B12. a wish ticked off in the old list carries over as bought without counting against any month; the old list is gone from Personal planning', L(pg, "L.wishes().find(w => w.title === 'Old boots').status") == 'picked' and L(pg, f"L.monthState(L.wishes(), L.wishRule(), '{cur}').used") == 2 and pg.get_by_text('Wishlist', exact=True).count() == 0)
            pg.wait_for_timeout(900); pg.reload(); pg.wait_for_timeout(900); go(pg, '/budget')
            ok('B13. everything is still there after closing and reopening', pg.locator('[data-budget=headline]').inner_text() == '2 new things bought, 1 over' and L(pg, 'L.wishRule().windowDays') == 31)
            ok('B14. no page errors (desktop)', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            # ── C. closing a month with nothing, and a phone ──────────────────
            ctx, pg = new_page(br, mobile=True); fresh(pg); go(pg, '/budget'); cur = L(pg, "L.today().slice(0, 7)"); mname = L(pg, "L.MONL[+L.today().slice(5, 7) - 1]")
            add(pg, 'Espresso cups', '60'); set_rule(pg, 1, 31)
            pg.get_by_role('button', name=f'Nothing new for {mname}').click(); pg.wait_for_timeout(250); confirm(pg, 'Nothing new this month')
            ok('C1. a month can be closed with nothing new, and the wish stays on the list', pg.locator('[data-budget=headline]').inner_text() == 'Nothing new this month' and L(pg, 'L.wishRule().none') == [cur] and L(pg, 'L.wishRule().since') == cur and pg.get_by_role('button', name='Choose', exact=True).count() == 0 and pg.locator('[data-wish="Espresso cups"]').count() == 1)
            pg.locator(f'[data-month="{cur}"]').get_by_role('button', name='reopen').click(); pg.wait_for_timeout(250)
            ok('C2. and reopened from the year strip', L(pg, 'L.wishRule().none') == [] and pg.get_by_role('button', name='Choose', exact=True).count() == 1)
            m = pg.evaluate("""() => ({ wide: document.documentElement.scrollWidth - innerWidth, fonts: [...document.querySelectorAll('input.inp, textarea.inp')].filter(i => parseFloat(getComputedStyle(i).fontSize) < 16).length })""")
            ok('C3. on a phone the page fits the screen and fields do not trigger zoom', m['wide'] <= 0 and m['fonts'] == 0, json.dumps(m))
            ok('C4. no page errors (phone)', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()
        except Exception as e:
            traceback.print_exc(); ok('run completed', False, str(e)[:300])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed"); json.dump(results, open('/tmp/budget_flow.json', 'w')); sys.exit(1 if bad else 0)
main()
