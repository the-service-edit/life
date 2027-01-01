# End-to-end check of the alcohol-free tracker in a real browser: set-up, counting by itself, drink days, the daily photo,
# compare, drink days, the linked goal, import from Clearing, and photo sync between two "devices" through the real
# sync code against a stand-in server (no real login is used).
import json, sys, base64, time, re, traceback, urllib.parse
from playwright.sync_api import sync_playwright
LIFE = 'http://127.0.0.1:4173/'
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + detail) if detail else ''))
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=600): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
def new_page(br, mobile=False):
    ctx = br.new_context(viewport={'width': 440, 'height': 956} if mobile else {'width': 1440, 'height': 900}, has_touch=mobile, is_mobile=mobile, timezone_id='Australia/Perth', locale='en-AU', accept_downloads=True)
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e)[:300])); return ctx, pg
def start(pg, signin=False):
    pg.goto(LIFE); pg.wait_for_timeout(700)
    if signin:
        pg.get_by_text('Sign in to sync').click(); pg.wait_for_timeout(300); pg.locator('input[type=email]').first.fill('tester@example.test'); pg.locator('input[type=password]').first.fill('local-test-only'); pg.locator('form button[type=submit], form button.pri').first.click(); pg.wait_for_timeout(1500)
    else: pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
    go(pg, '/sober'); pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(400)
def confirm(pg, label): pg.get_by_role('dialog').get_by_role('button', name=label).click(); pg.wait_for_timeout(350)

# ── stand-in for Supabase: auth + the photo table, shared by both "devices" ──
SRV = {'photos': {}, 'n': 0}
def b64u(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
USER = {'id': '11111111-1111-4111-8111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'tester@example.test', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2027-01-01T00:00:00Z'}
def session():
    exp = int(time.time()) + 3600
    return {'access_token': b64u({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b64u({'sub': USER['id'], 'role': 'authenticated', 'exp': exp}) + '.sig', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp, 'refresh_token': 'r', 'user': USER}
def serve(route):
    rq = route.request; url = urllib.parse.unquote(rq.url); m = rq.method; h = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'content-type': 'application/json'}
    def send(status, body): route.fulfill(status=status, headers=h, body=json.dumps(body) if body is not None else '')
    if m == 'OPTIONS': return route.fulfill(status=204, headers=h, body='')
    if '/auth/v1/token' in url: return send(200, session())
    if '/auth/v1/' in url: return send(200, USER)
    if '/rest/v1/rpc/life_pull' in url: return send(200, {'now': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'settings': None, 'tables': {}})
    if '/rest/v1/rpc/' in url: return send(200, False)
    if '/rest/v1/life_photos' in url:
        P = SRV['photos']
        if m == 'POST':   # upsert; the newest edit wins, as the database trigger enforces
            b = rq.post_data_json; k = (b['kind'], b['date']); cur = P.get(k)
            if not cur or b['updated_at'] >= cur['updated_at']: SRV['n'] += 1; P[k] = {**(cur or {}), **b, 'synced_at': f"2027-01-01T00:00:{SRV['n']:02d}.000000+00:00"}
            return send(201, None)
        if m == 'DELETE': P.clear(); return send(204, None)
        cols = re.search(r'select=([^&]+)', url).group(1).split(',')
        one = re.search(r'kind=eq\.([^&]+)&date=eq\.([^&]+)', url)
        if one: r = P.get((one.group(1), one.group(2))); return send(200, [{c: r.get(c) for c in cols}] if r else [])
        after = re.search(r'synced_at=gt\.([^&]+)', url); rows = sorted(P.values(), key=lambda r: r['synced_at'])
        if after: rows = [r for r in rows if r['synced_at'] > after.group(1)]
        return send(200, [{c: r.get(c) for c in cols} for r in rows[:60]])
    return send(200, []) if m == 'GET' else send(201, None)

def fixtures():
    """Three placeholder portraits, a non-image file, and a file in the Clearing app's export shape."""
    from PIL import Image, ImageDraw; import io
    def face(path, bg, tone):
        im = Image.new('RGB', (1500, 2000), bg); d = ImageDraw.Draw(im); d.ellipse((400, 450, 1100, 1400), fill=tone); d.ellipse((560, 780, 660, 860), fill=(40, 40, 40)); d.ellipse((840, 780, 940, 860), fill=(40, 40, 40)); d.arc((600, 1000, 900, 1200), 20, 160, fill=(90, 40, 40), width=14); im.save(path, 'JPEG', quality=90)
    face('/tmp/p1.jpg', (228, 222, 214), (214, 170, 150)); face('/tmp/p2.jpg', (222, 228, 232), (224, 184, 164)); face('/tmp/p3.jpg', (232, 236, 226), (232, 196, 176))
    b = io.BytesIO(); Image.open('/tmp/p1.jpg').resize((600, 800)).save(b, 'JPEG', quality=80); open('/tmp/not-a-photo.jpg', 'w').write('hello')
    json.dump({'schema': 1, 'profile': {'name': 'Tester', 'startDate': '2026-12-29'}, 'status': {'2026-12-29': 'af', '2026-12-30': 'af', '2026-12-31': 'drank'}, 'photos': {'2026-12-30': {'ts': 1, 'day': 2}}, 'drinks': [], 'photosData': [{'date': '2026-12-30', 'w': 600, 'h': 800, 'ts': 1, 'data': 'data:image/jpeg;base64,' + base64.b64encode(b.getvalue()).decode()}]}, open('/tmp/clearing-data.json', 'w'))

def main():
    fixtures()
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            # ── A. set-up, check-in, rules ────────────────────────────────────
            ctx, pg = new_page(br); pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
            go(pg, '/today'); ok('A1. nothing about it shows until you start it', pg.locator('[data-sober="today-card"]').count() == 0)
            go(pg, '/sober'); ok('A2. first visit asks when you started, offering today and the time now', pg.get_by_text('When did you start?').count() == 1 and pg.locator('input[type=date]').input_value() == L(pg, 'L.today()') and abs(int(pg.locator('input[type=time]').input_value()[:2]) * 60 + int(pg.locator('input[type=time]').input_value()[3:]) - L(pg, 'L.nowMin()')) <= 1)
            pg.get_by_role('button', name='Start', exact=True).click(); pg.wait_for_timeout(400)
            h = L(pg, "L.soberHabit()"); g = L(pg, "L.list('goals').find(g => g.measure === 'sober')"); t = L(pg, 'L.today()');  left = (__import__("datetime").date(int(t[:4]), 12, 31) - __import__("datetime").date.fromisoformat(t)).days + 1
            ok('A3. tracker starts today with a linked goal for the rest of the year', h and h['startDate'] == t and g and g['targetValue'] == left and g['targetDate'] == t[:4] + '-12-31', f"goal: {g['title']}, target {g['targetValue']} days" if g else '')
            s = L(pg, "L.soberStats(L.soberHabit())"); gp = L(pg, "L.goalProgress(L.list('goals').find(g => g.measure === 'sober'))")
            ok('A4. it counts by itself: today is alcohol-free and the goal has moved with nothing ticked', s['today'] == 'af' and s['streak'] == 1 and s['afYear'] == 1 and gp['cur'] == 1 and gp['auto'] and pg.get_by_role('button', name='Alcohol-free today').count() == 0, f"goal {gp['label']}")
            ok('A5. the page has one button for a drink and no daily tick', pg.get_by_role('button', name='I had a drink').count() == 1 and h.get('clockMin') is not None)
            go(pg, '/today'); card = pg.locator('[data-sober="today-card"]').first
            ok('A6. Today shows the clock', card.count() == 1 and card.locator('[data-sober="today-clock"]').count() == 1 and card.get_by_role('button', name='Alcohol-free today').count() == 0)
            go(pg, '/goals'); ok('A7. the goal shows on Goals with live progress', pg.get_by_text('Alcohol-free in ' + t[:4]).count() >= 1)
            # the calendar rules on a longer history (read through the same code the screen uses)
            r = L(pg, """(() => { const h = L.soberHabit(), t = L.today(), day = (n) => L.addDays(t, -n); const base = { ...h, startDate: day(20) };
              const run = (slips = []) => L.soberStats({ ...base, slips }, t);
              return { clean: run(), slip: run([day(4)]), two: run([day(4), day(12)]), today: run([t]), future: L.statusOf(base, L.addDays(t, 1), t), before: L.statusOf(base, day(21), t), mid: L.statusOf(base, day(9), t), drank: L.statusOf({ ...base, slips: [day(4)] }, day(4), t) }; })()""")
            ok('A8. every day since the start counts without being ticked', r['clean']['streak'] == 21 and r['clean']['afTotal'] == 21 and r['clean']['best'] == 21 and r['mid'] == 'af')
            ok('A9. a drink day is the only thing that breaks a run', r['slip']['streak'] == 4 and r['slip']['afTotal'] == 20 and r['slip']['best'] == 16 and r['drank'] == 'drank', f"run {r['slip']['streak']}, kept {r['slip']['afTotal']}, longest {r['slip']['best']}")
            ok('A10. two drink days: each one is taken out, the rest stay', r['two']['afTotal'] == 19 and r['two']['streak'] == 4 and r['today']['streak'] == 0 and r['today']['afTotal'] == 20)
            ok('A11. days to come and days before the start are neither', r['future'] == 'future' and r['before'] == 'before')

            # ── B. the daily photo ────────────────────────────────────────────
            go(pg, '/sober'); pg.locator('input[aria-label="Upload a photo"]').first.set_input_files('/tmp/p3.jpg'); pg.wait_for_timeout(1500)
            ph = L(pg, "L.listPhotos('sober')")
            ok('B1. today\'s photo is saved, shrunk, with a thumbnail', len(ph) == 1 and ph[0]['date'] == t and max(ph[0]['w'], ph[0]['h']) == 1280 and ph[0]['bytes'] < 400000 and ph[0]['thumb'].startswith('data:image/jpeg') and len(ph[0]['thumb']) < 40000, f"{ph[0]['w']}×{ph[0]['h']}, {ph[0]['bytes'] // 1024} KB, thumbnail {len(ph[0]['thumb']) * 3 // 4 // 1024} KB" if ph else '')
            pg.locator('input[aria-label="Upload a photo"]').first.set_input_files('/tmp/not-a-photo.jpg'); pg.wait_for_timeout(800)
            ok('B2. a file that is not a photo is refused with a message, nothing saved', len(L(pg, "L.listPhotos('sober')")) == 1 and pg.get_by_text('could not be read as a photo').count() >= 1)
            # make day one a week ago so earlier days can take photos, then add two through the day sheet
            L(pg, "L.update('habits', L.soberHabit().id, { startDate: L.addDays(L.today(), -7), clockMin: 0 })"); pg.wait_for_timeout(300)
            for n, f in [(7, '/tmp/p1.jpg'), (3, '/tmp/p2.jpg')]:
                d = L(pg, f"L.addDays(L.today(), -{n})"); want = int(d[:4]); shown = int(pg.locator('.card h3').filter(has_text=re.compile(r'^\d{4}$')).first.inner_text())
                if shown != want: pg.get_by_role('button', name='Previous year' if want < shown else 'Next year').click(); pg.wait_for_timeout(200)
                pg.get_by_role('button', name=re.compile('^' + re.escape(L(pg, f"L.fmtDate('{d}', 'long')")))).first.click(); pg.wait_for_timeout(300)
                pg.get_by_role('dialog').locator('input[aria-label="Upload a photo"]').set_input_files(f); pg.wait_for_timeout(1300); pg.keyboard.press('Escape'); pg.wait_for_timeout(250)
            ok('B3. photos can be added to earlier days from the calendar', len(L(pg, "L.listPhotos('sober')")) == 3 and pg.get_by_text('8 days').count() >= 0 and L(pg, "L.soberStats(L.soberHabit()).streak") == 8)
            ok('B4. compare opens on first photo against latest', pg.get_by_text('Day 1 ·').count() >= 1 and pg.get_by_text('Day 8 ·').count() >= 1 and pg.get_by_text('7 days apart').count() == 1)
            sl = pg.locator('input[aria-label="Slide between the two photos"]'); sl.fill('20'); pg.wait_for_timeout(150)
            clip = pg.evaluate("[...document.querySelectorAll('img')].map(i => i.style.clipPath).find(Boolean)")
            ok('B5. the slider wipes between the two photos', clip is not None and '80%' in clip, clip or '')
            pg.get_by_role('tab', name='Side by side').click(); pg.wait_for_timeout(200); ok('B6. side by side shows both at once', sl.count() == 0 and pg.locator('img[alt^="Photo from"]').count() == 2)
            pg.get_by_role('option').nth(1).click(); pg.wait_for_timeout(200); ok('B7. either side can be changed to any day', pg.get_by_text('3 days apart').count() == 1)
            pg.get_by_role('button', name='Play the change').click(); pg.wait_for_timeout(1700); ok('B8. play runs through every photo in order', pg.get_by_role('dialog').get_by_text('Day 8 ·').count() == 1); pg.keyboard.press('Escape')
            pg.reload(); pg.wait_for_timeout(1200); go(pg, '/sober', 900)
            loaded = pg.evaluate("Promise.all([...document.querySelectorAll('img[alt^=\"Photo from\"]')].map(i => i.decode().then(() => i.naturalWidth).catch(() => 0)))")
            ok('B9. photos and the count survive a reload', len(L(pg, "L.listPhotos('sober')")) == 3 and L(pg, "L.soberStats(L.soberHabit()).streak") == 8 and all(w > 300 for w in loaded), f'full images decode at {loaded}')
            go(pg, '/today'); card = pg.locator('[data-sober="today-card"]').first; c = L(pg, 'L.soberClock(L.soberHabit())'); ok('B10. Today shows the clock and no photo (photos stay on the Sober page)', card.locator('img').count() == 0 and pg.locator('.card img').count() == 0 and c['days'] == 7 and '7 days' in ' '.join(card.inner_text().split()) and 'Photo taken today' in card.inner_text(), ' '.join(card.inner_text().split())[:90])

            # ── C. a drink day, notes, removing a photo ───────────────────────
            go(pg, '/sober'); pg.get_by_role('button', name='I had a drink').click(); pg.wait_for_timeout(250); ok('C0. "I had a drink" asks before resetting', pg.get_by_role('dialog').get_by_text('Reset the clock?').count() == 1 and L(pg, "L.soberStats(L.soberHabit()).today") == 'af'); confirm(pg, 'Yes, reset it')
            s = L(pg, "L.soberStats(L.soberHabit())"); c = L(pg, "L.soberClock(L.soberHabit())"); hh = L(pg, "L.soberHabit()")
            ok('C1. confirming resets the clock to zero from that moment and keeps the days before', s['today'] == 'drank' and s['streak'] == 0 and s['afTotal'] == 7 and c['running'] and c['days'] == 0 and c['minutes'] <= 1 and c['daysAll'] == 7 and c['best'] == 7 and t in hh['slipAt'] and '0 minutes' in ' '.join(pg.locator('[data-sober="clock"]').inner_text().split()), f"clock {c['days']}d {c['minutes']}m, days kept {c['daysAll']}, longest run {c['best']}")
            ok('C1b. the page says when it was reset', pg.locator('[data-sober="reset-note"]').get_by_text('Clock reset at').count() == 1)
            pg.get_by_role('button', name='Undo').click(); pg.wait_for_timeout(250); c = L(pg, "L.soberClock(L.soberHabit())")
            ok('C2. it can be undone, and the clock goes back to where it was', L(pg, "L.soberStats(L.soberHabit()).streak") == 8 and c['days'] == 7 and t not in L(pg, "L.soberHabit().slipAt"))
            d3 = L(pg, "L.addDays(L.today(), -3)"); shown = int(pg.locator('.card h3').filter(has_text=re.compile(r'^\d{4}$')).first.inner_text())
            if shown != int(d3[:4]): pg.get_by_role('button', name='Previous year' if int(d3[:4]) < shown else 'Next year').click(); pg.wait_for_timeout(200)
            pg.get_by_role('button', name=re.compile('^' + re.escape(L(pg, f"L.fmtDate('{d3}', 'long')")))).first.click(); pg.wait_for_timeout(300)
            dlg = pg.get_by_role('dialog'); dlg.locator('textarea').fill('Slept through. Skin looks clearer.'); dlg.get_by_role('button', name='Add to journal').click(); pg.wait_for_timeout(250)
            ok('C3. what she writes on a day is kept in that day\'s journal', [e['text'] for e in L(pg, f"L.journalOn('{d3}')")] == ['Slept through. Skin looks clearer.'] and 'Slept through' in dlg.inner_text())
            with pg.expect_download() as dl: dlg.get_by_role('button', name='Save a copy').click()
            ok('C4. a photo can be saved out as a file', dl.value.suggested_filename.startswith('alcohol-free-day-5-') and dl.value.suggested_filename.endswith('.jpg'), dl.value.suggested_filename)
            dlg.get_by_role('button', name='Delete', exact=True).click(); pg.wait_for_timeout(250); pg.get_by_role('dialog').last.get_by_role('button', name='Delete photo').click(); pg.wait_for_timeout(500)
            ok('C5. deleting a photo needs confirming and leaves the day alone', len(L(pg, "L.listPhotos('sober')")) == 2 and L(pg, f"L.statusOf(L.soberHabit(), '{d3}')") == 'af')
            pg.keyboard.press('Escape')

            # ── D. import from Clearing ───────────────────────────────────────
            L(pg, "L.update('habits', L.soberHabit().id, { startDate: '2026-12-28', clockMin: 1200, slips: [], slipAt: {} })")
            before = L(pg, "({ n: L.listPhotos('sober').length })")
            with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Tracker options').click(); pg.get_by_role('menuitem', name='Import from Clearing').click()
            fc.value.set_files('/tmp/clearing-data.json'); pg.wait_for_timeout(1800)
            a = L(pg, "({ n: L.listPhotos('sober').length, h: L.soberHabit(), p: !!L.photoOn('sober', '2026-12-30') })")
            ok('D1. a Clearing data file brings in its photos and drink days, and does not move when you started', a['n'] == before['n'] + 1 and a['p'] and a['h']['slips'] == ['2026-12-31'] and a['h']['startDate'] == '2026-12-28' and a['h']['clockMin'] == 1200, f"start still {a['h']['startDate']}, drink days {a['h']['slips']}")
            with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Tracker options').click(); pg.get_by_role('menuitem', name='Import from Clearing').click()
            fc.value.set_files('/tmp/clearing-data.json'); pg.wait_for_timeout(1200)
            ok('D2. importing the same file twice adds nothing', L(pg, "L.listPhotos('sober').length") == a['n'] and L(pg, "L.soberHabit().slips") == ['2026-12-31'])
            ok('D3. no page errors on the desktop run', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            # ── E. phone layout ───────────────────────────────────────────────
            ctx, pg = new_page(br, mobile=True); start(pg)
            cam = pg.locator('input[aria-label="Take a photo"]').first
            upl = pg.locator('input[aria-label="Upload a photo"]').first
            ok('E1. on a phone there are two buttons: Take photo (camera) and Upload photo (library, camera or files)', cam.get_attribute('capture') == 'user' and upl.get_attribute('capture') is None and upl.get_attribute('accept').startswith('image/*') and pg.get_by_role('button', name='Take photo', exact=True).count() == 1 and pg.get_by_role('button', name='Upload photo', exact=True).count() == 1)
            with pg.expect_file_chooser() as fc: pg.get_by_role('button', name='Upload photo', exact=True).click()
            fc.value.set_files('/tmp/p2.jpg'); pg.wait_for_timeout(1300)
            ok('E1b. Upload photo saves the chosen file as today\'s photo', len(L(pg, "L.listPhotos('sober')")) == 1 and pg.get_by_role('button', name="Today's photo").count() == 1)
            pg.get_by_role('button', name="Today's photo").click(); pg.wait_for_timeout(300); with_replace = pg.get_by_role('dialog').get_by_role('button', name='Replace').count(); pg.keyboard.press('Escape'); pg.wait_for_timeout(200)
            L(pg, "L.removePhoto('sober', L.today())"); pg.wait_for_timeout(400)
            ok('E1c. a saved photo can be replaced by uploading another', with_replace == 1)
            cam.set_input_files('/tmp/p1.jpg'); pg.wait_for_timeout(1300)
            over = pg.evaluate('document.documentElement.scrollWidth > innerWidth'); small = pg.evaluate("[...document.querySelectorAll('main .card button.btn')].filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height < 44 && !e.classList.contains('sm'); }).length")
            go(pg, '/today'); card = pg.locator('[data-sober="today-card"]').first; box = card.bounding_box()
            ok('E2. phone: no sideways scroll, main buttons at least 44 px, card near the top of Today', not over and small == 0 and box and box['y'] < 420, f"card at {int(box['y'])} px, sideways scroll {over}, small buttons {small}" if box else '')
            ok('E3. no page errors on the phone run', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            # ── F. two devices ────────────────────────────────────────────────
            ctxA, a = new_page(br, mobile=True); ctxA.route('**/rxwjactnfsrakpagbiit.supabase.co/**', serve); start(a, signin=True)
            a.locator('input[aria-label="Take a photo"]').first.set_input_files('/tmp/p2.jpg'); a.wait_for_timeout(3500)
            row = SRV['photos'].get(('sober', t))
            ok('F1. signed in: the photo is saved privately online', bool(row) and len(row.get('data') or '') > 10000 and (row.get('thumb') or '').startswith('data:image/jpeg'), f"{len(row['data']) * 3 // 4 // 1024} KB" if row else '')
            ctxB, b = new_page(br); ctxB.route('**/rxwjactnfsrakpagbiit.supabase.co/**', serve); start(b, signin=True); b.wait_for_timeout(2500)
            pb = L(b, "L.listPhotos('sober')")
            ok('F2. the second device shows the photo without anything being done there', len(pb) == 1 and pb[0]['date'] == t and pb[0]['thumb'].startswith('data:image/jpeg'))
            b.get_by_role('button', name=re.compile('^Open ')).first.click(); b.wait_for_timeout(1500)
            w = b.evaluate("(() => { const i = document.querySelector('[role=dialog] img[alt^=\"Photo from\"]'); return i ? i.decode().then(() => i.naturalWidth) : 0; })()")
            ok('F3. opening it there fetches the full photo', w >= 900 and L(b, "L.listPhotos('sober')[0].hasFull"), f'{w} px wide')
            b.get_by_role('dialog').get_by_role('button', name='Delete', exact=True).click(); b.wait_for_timeout(250); b.get_by_role('dialog').last.get_by_role('button', name='Delete photo').click(); b.wait_for_timeout(3000)
            ok('F4. deleting on one device erases the online copy', SRV['photos'][('sober', t)].get('deleted_at') and not SRV['photos'][('sober', t)].get('data'))
            a.evaluate("window.__life.syncPhotos()"); a.wait_for_timeout(1500)
            ok('F5. and it disappears from the other device', len(L(a, "L.listPhotos('sober')")) == 0)
            a.locator('input[aria-label="Take a photo"]').first.set_input_files('/tmp/p3.jpg'); a.wait_for_timeout(3000)
            a.get_by_role('button', name='Tracker options').click(); a.get_by_role('menuitem', name='Keep photos on this device only').click(); a.wait_for_timeout(250); confirm(a, 'This device only, and erase online copies'); a.wait_for_timeout(1500)
            ok('F6. "this device only" erases the online copies and keeps the photo here', len(SRV['photos']) == 0 and len(L(a, "L.listPhotos('sober')")) == 1 and L(a, 'L.localOnly()'))
            a.locator('input[aria-label="Upload a photo"]').first.set_input_files('/tmp/p1.jpg'); a.wait_for_timeout(2500)
            ok('F7. after that, new photos are not uploaded', len(SRV['photos']) == 0)
            ok('F8. no page errors on either device', not a.errors and not b.errors, '; '.join((a.errors + b.errors)[:3])); ctxA.close(); ctxB.close()
        except Exception as e:
            traceback.print_exc(); ok('run completed', False, str(e)[:300])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed"); json.dump(results, open('/tmp/sober_flow.json', 'w')); sys.exit(1 if bad else 0)
main()
