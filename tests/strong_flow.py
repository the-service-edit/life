# End-to-end check of the Fitness (STRONG) section in a real browser:
#  A. a backup made by the ORIGINAL STRONG app (built from its own repo, served on :4174) imports into LIFE
#  B. logging a workout in LIFE's Fitness section works and reaches Today / Planner / Goals
#  C. two "devices" stay the same through the real sync code, against a stand-in server (no real login is used)
import json, sys, base64, time, re, os, traceback
from playwright.sync_api import sync_playwright
LIFE = 'http://127.0.0.1:4173/'; STRONG = 'http://127.0.0.1:4174/'; BK = '/tmp/strong-backup.ironlog'
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + detail) if detail else ''))
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=900): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
def new_page(br, mobile=False):
    ua = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1' if mobile else 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36'
    ctx = br.new_context(user_agent=ua, viewport={'width': 440, 'height': 956} if mobile else {'width': 1440, 'height': 900}, has_touch=mobile, is_mobile=mobile, timezone_id='Australia/Perth', locale='en-AU', accept_downloads=True)
    pg = ctx.new_page(); pg.errors = []
    pg.on('pageerror', lambda e: pg.errors.append(str(e)[:300])); pg.on('dialog', lambda d: d.accept())
    return ctx, pg

# ── stand-in for Supabase (auth + the two fitness tables), shared by every "device" ──
SRV = {'row': None, 'photos': {}, 'writes': 0}
def b64u(o): return base64.urlsafe_b64encode(json.dumps(o).encode()).decode().rstrip('=')
USER = {'id': '11111111-1111-4111-8111-111111111111', 'aud': 'authenticated', 'role': 'authenticated', 'email': 'tester@example.test', 'app_metadata': {}, 'user_metadata': {}, 'created_at': '2027-01-01T00:00:00Z'}
def session():
    exp = int(time.time()) + 3600
    return {'access_token': b64u({'alg': 'HS256', 'typ': 'JWT'}) + '.' + b64u({'sub': USER['id'], 'role': 'authenticated', 'exp': exp, 'email': USER['email']}) + '.sig', 'token_type': 'bearer', 'expires_in': 3600, 'expires_at': exp, 'refresh_token': 'r', 'user': USER}
def serve(route):
    rq = route.request; url = rq.url; m = rq.method; h = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*', 'access-control-expose-headers': '*', 'content-type': 'application/json'}
    def send(status, body): route.fulfill(status=status, headers=h, body=json.dumps(body) if body is not None else '')
    if m == 'OPTIONS': return route.fulfill(status=204, headers=h, body='')
    if '/auth/v1/token' in url: return send(200, session())
    if '/auth/v1/user' in url: return send(200, USER)
    if '/auth/v1/logout' in url: return send(204, None)
    if '/rest/v1/rpc/life_pull' in url: return send(200, {'now': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'settings': None, 'tables': {}})
    if '/rest/v1/rpc/' in url: return send(200, False)
    if '/rest/v1/life_fitness_db' in url:
        if m == 'GET':
            cols = re.search(r'select=([^&]+)', url).group(1).split('%2C') if 'select=' in url else None
            r = SRV['row']; return send(200, [] if not r else [{k: r[k] for k in (cols or r.keys()) if k in r}])
        body = rq.post_data_json
        if m == 'POST':
            if 'on_conflict' in url: SRV['row'] = {**body, 'user_id': USER['id']}; SRV['writes'] += 1; return send(201, None)
            if SRV['row']: return send(409, {'code': '23505', 'message': 'duplicate key value violates unique constraint', 'details': None, 'hint': None})
            SRV['row'] = {**body, 'user_id': USER['id']}; SRV['writes'] += 1; return send(201, None)
        if m == 'PATCH':
            want = int(re.search(r'version=eq\.(\d+)', url).group(1))
            if not SRV['row'] or SRV['row']['version'] != want: return send(200, [])
            SRV['row'] = {**SRV['row'], **body}; SRV['writes'] += 1; return send(200, [{'version': SRV['row']['version']}])
    if '/rest/v1/life_fitness_photos' in url:
        if m == 'GET':
            k = re.search(r'key=eq\.([^&]+)', url).group(1); p = SRV['photos'].get(k); return send(200, [p] if p else [])
        if m == 'POST': b = rq.post_data_json; SRV['photos'][b['key']] = b; return send(201, None)
        if m == 'DELETE': SRV['photos'].pop(re.search(r'key=eq\.([^&]+)', url).group(1), None); return send(204, None)
    if m == 'GET': return send(200, [])
    return send(201, None)
def sign_in(pg):
    go(pg, '/settings?tab=account', 500)
    pg.locator('input[type=email]').first.fill('tester@example.test'); pg.locator('input[type=password]').first.fill('local-test-only'); pg.get_by_role('button', name=re.compile('^Sign in')).first.click(); pg.wait_for_timeout(1500)

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            # ── A. backup from the original app ───────────────────────────────
            ctx, pg = new_page(br, mobile=True)
            pg.goto(STRONG + '#/settings'); pg.wait_for_timeout(2500)
            pg.get_by_role('button', name='Load sample data').click(); pg.wait_for_timeout(3000)
            pg.goto(STRONG + '#/history'); pg.wait_for_timeout(1200)
            orig_hist = pg.locator('text=/sets ·/').count()
            pg.goto(STRONG + '#/settings'); pg.wait_for_timeout(1200)
            with pg.expect_download() as d: pg.get_by_role('button', name='Export backup').click()
            d.value.save_as(BK); size = os.path.getsize(BK); head = open(BK, 'rb').read(8)
            ok('A1. original STRONG app exports a backup file', size > 100000 and head == b'IRONLOG2', f'{size:,} bytes, {orig_hist} workouts in its history')
            ctx.close()

            ctx, pg = new_page(br, mobile=True)
            pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
            go(pg, '/fitness/settings', 2500)
            ok('A2. Fitness opens empty in LIFE', pg.get_by_role('button', name='Import backup').count() == 1 and L(pg, "L.list('workouts').length") == 0)
            picker = pg.locator('input[aria-label="Backup file to import"]')
            ok('A2b. the backup picker does not filter by file type (iPhone greys out types it does not know)', picker.get_attribute('accept') is None)
            open('/tmp/not-a-backup.ironlog', 'w').write('this is not a backup'); picker.set_input_files('/tmp/not-a-backup.ironlog'); pg.wait_for_timeout(1500)
            msg = pg.locator('.strong-frame.main').inner_text()
            ok('A2c. a wrong file is refused with a message and nothing is changed', pg.get_by_role('button', name='Import backup').count() == 1 and L(pg, "L.list('workouts').length") == 0 and ('not a' in msg.lower() or 'backup' in msg.lower()), [l for l in msg.split('\n') if 'not a' in l.lower()][:1].__str__())
            pg.wait_for_timeout(4200)
            picker.set_input_files(BK); pg.wait_for_timeout(3500)   # confirm dialog auto-accepted; page reloads
            go(pg, '/fitness/history', 1500)
            life_hist = pg.locator('text=/sets ·/').count()
            ok('A3. the backup imports and history matches the original app', life_hist == orig_hist and life_hist >= 9, f'{life_hist} workouts')
            go(pg, '/fitness/routines', 900); ok('A4. routines came across', pg.get_by_role('button', name='Start workout').count() == 3)
            go(pg, '/fitness/progress', 900); ok('A5. progress charts render from the imported data', pg.get_by_text('Estimated 1RM').count() >= 1 and pg.get_by_text('Leg Press').count() >= 1)
            go(pg, '/fitness/growth', 1000); fr = pg.locator('.strong-frame.main'); lp = fr.locator('div.rounded-2xl', has_text='Leg Press').first
            cards = fr.locator('div.rounded-2xl:has(svg)').count(); top = lp.inner_text()
            fr.get_by_role('button', name='Est. 1RM').click(); pg.wait_for_timeout(300); est = fr.locator('div.rounded-2xl', has_text='Leg Press').first.inner_text()
            ok('A5b. Growth tab: a graph for every exercise, with start, best and now', cards >= 12 and 'Now 170 kg' in top and 'Started' in top and 'Now 238 kg' in est and pg.get_by_role('navigation').get_by_text('Growth', exact=True).count() == 1, f'{cards} exercise graphs; Leg Press heaviest now 170 kg, estimated 1RM now 238 kg')
            fr.get_by_placeholder('Find an exercise…').fill('squat'); pg.wait_for_timeout(300)
            ok('A5c. Growth: search narrows to matching exercises', fr.locator('div.rounded-2xl:has(svg)').count() == 1 and 'Back Squat' in fr.inner_text())
            fr.get_by_role('button', name='Open Back Squat').click(); pg.wait_for_timeout(700)
            ok('A5d. Growth: tapping an exercise opens its full history', '/fitness/library/' in pg.evaluate('location.hash'))
            go(pg, '/fitness', 900)
            n = L(pg, "L.list('workouts').filter(w => /^strong:/.test(w.externalId || '') && w.status === 'done').length")
            ok('A6. imported sessions appear in LIFE\'s own records (Today, Planner, Goals)', n == life_hist, f'{n} sessions mirrored')
            n2 = (go(pg, '/fitness/more', 600), go(pg, '/fitness', 600), L(pg, "L.list('workouts').filter(w => /^strong:/.test(w.externalId || '')).length"))[2]
            ok('A7. mirroring twice does not duplicate', n2 == n)
            ok('A8. phone layout: STRONG is full screen with a way back to LIFE', pg.get_by_role('button', name='Back to LIFE').count() == 1 and pg.locator('nav').count() == 1 and not pg.evaluate('document.documentElement.scrollWidth > innerWidth'))

            # ── B. log a workout ──────────────────────────────────────────────
            before = L(pg, "({ done: L.weekTraining().done, n: L.list('workouts').length })")
            pg.get_by_role('button', name='Start blank workout').click(); pg.wait_for_timeout(900)
            ok('B0. no weigh-in prompt when today\'s weight is already logged (the imported data has one for today)', pg.locator('.strong-frame.main').locator('h2:text-is("Weigh in")').count() == 0)
            pg.get_by_text('＋ Add exercise').click(); pg.wait_for_timeout(600)
            body = pg.locator('.strong-frame.main')
            sheet = body.locator('div:has(> div > h2:text-is("Choose exercise"))').last
            sheet.locator('input').first.fill('Back Squat'); pg.wait_for_timeout(500)
            sheet.get_by_text('Back Squat', exact=True).first.click(); pg.wait_for_timeout(900)
            prev = body.get_by_text('105 × 6').count()
            nums = body.locator('input[inputmode]'); nums.nth(0).fill('40'); nums.nth(1).fill('8'); pg.wait_for_timeout(200)
            body.get_by_role('button', name='✓').first.click(); pg.wait_for_timeout(700)
            shown = body.inner_text()
            ok('B1. logging a set: last session shown, volume counted, rest timer starts', prev >= 1 and '1 sets · 320 kg' in shown and 'RESTING' in shown.upper(), '40 kg × 8 = 320 kg' if '320 kg' in shown else shown[:200].replace('\n', ' | '))
            body.get_by_role('button', name='Skip').click(); pg.wait_for_timeout(300)
            body.get_by_role('button', name='Finish', exact=True).click(); pg.wait_for_timeout(500)
            body.get_by_role('button', name='Save workout').click(); pg.wait_for_timeout(900)
            complete = body.get_by_text('Workout complete').count()
            body.get_by_role('button', name='Done', exact=True).click(); pg.wait_for_timeout(1500)
            after = L(pg, "({ done: L.weekTraining().done, n: L.list('workouts').length, last: L.list('workouts').filter(w => /^strong:/.test(w.externalId || '')).sort((a, b) => (a.completedAt < b.completedAt ? 1 : -1))[0] })")
            ok('B2. finishing a workout adds it to LIFE and to this week\'s training count', complete == 1 and after['n'] == before['n'] + 1 and after['done'] == before['done'] + 1 and after['last']['date'] == L(pg, 'L.today()'), f"{before['done']} → {after['done']} sessions this week")
            go(pg, '/planner/day', 900); ok('B3. the session shows on today\'s Planner', pg.get_by_text(after['last']['title']).count() >= 1)
            sid = re.match(r'strong:(\d+):', after['last']['externalId']).group(1)
            go(pg, '/fitness/history/' + sid, 900); pg.get_by_role('button', name=re.compile('Delete')).first.click(); pg.wait_for_timeout(900); go(pg, '/fitness', 900)
            gone = L(pg, f"!L.list('workouts').some(w => w.id === '{after['last']['id']}')")
            ok('B4. deleting the workout in Fitness removes it from LIFE', gone and L(pg, "L.weekTraining().done") == before['done'])
            ok('B5. no page errors on the phone run', not pg.errors, '; '.join(pg.errors[:3]))
            ctx.close()

            # ── B6. the two other ways in ─────────────────────────────────────
            ctx, pg = new_page(br, mobile=True); pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
            go(pg, '/fitness', 2500); fr = pg.locator('.strong-frame.main')
            shown = fr.get_by_role('button', name='Import my STRONG backup').count() == 1; top = fr.get_by_text('Bring your STRONG history across').bounding_box()
            fr.locator('input[aria-label="STRONG backup file"]').first.set_input_files(BK); pg.wait_for_timeout(4500); go(pg, '/fitness/history', 1500)
            ok('B6. empty Fitness shows one obvious import button at the top of Home, and it imports the backup', shown and top and top['y'] < 200 and fr.locator('text=/sets ·/').count() >= 9 and fr.get_by_role('button', name='Import my STRONG backup').count() == 0, f"{fr.locator('text=/sets ·/').count()} workouts; button gone once there is history")
            ctx.close()
            ctx, pg = new_page(br, mobile=True); pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
            go(pg, '/fitness/settings', 2500); fr = pg.locator('.strong-frame.main'); csv = fr.locator('input[aria-label="CSV file to import"]')
            nofilter = csv.get_attribute('accept') is None; csv.set_input_files(BK); pg.wait_for_timeout(4500); go(pg, '/fitness/history', 1500)
            ok('B7. picking the backup with the CSV button still imports it (not refused as "not a CSV")', nofilter and fr.locator('text=/sets ·/').count() >= 9, f"{fr.locator('text=/sets ·/').count()} workouts")
            ok('B8. no page errors on these runs', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            # ── B9. sheets on a phone, with the scrolling area layered the way iPhone Safari layers it ──
            ctx, pg = new_page(br, mobile=True); pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
            go(pg, '/fitness', 2500); fr = pg.locator('.strong-frame.main'); fr.locator('input[aria-label="STRONG backup file"]').first.set_input_files(BK); pg.wait_for_timeout(4500)
            pg.add_style_tag(content='.strong-scroll{isolation:isolate}'); go(pg, '/fitness/progress', 1500); fr.get_by_role('button', name='＋ Log').click(); pg.wait_for_timeout(500)
            fr.locator('input[inputmode="decimal"]').last.fill('59.1')
            info = pg.evaluate("""() => { const fr = document.querySelector('.strong-frame.main'); const save = [...fr.querySelectorAll('button')].find(b => b.textContent.trim() === 'Save');
              const r = save.getBoundingClientRect(), top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2), d = fr.querySelector('input[type=date]'), dr = d.getBoundingClientRect(), pr = d.parentElement.getBoundingClientRect();
              return { onTop: top === save || save.contains(top), small: [...fr.querySelectorAll('input:not([type=file]):not([type=checkbox]), select, textarea')].filter(i => parseFloat(getComputedStyle(i).fontSize) < 16).length, dateFits: dr.right <= pr.right + 0.5 }; }""")
            if info['onTop']: fr.get_by_role('button', name='Save', exact=True).click(); pg.wait_for_timeout(900)
            ok('B9. Log bodyweight on a phone: Save is not hidden behind the tab bar, and it saves', info['onTop'] and fr.locator('input[type=date]').count() == 0 and fr.get_by_text('59.1').count() >= 1, json.dumps(info))
            ok('B10. no field in Fitness has text under 16px on a phone (under 16px makes iPhone zoom the page), and the date field stays inside the sheet', info['small'] == 0 and info['dateFits'], json.dumps(info)); ctx.close()

            # ── C. two devices through the real sync code ─────────────────────
            ctxA, a = new_page(br, mobile=True); ctxA.route('**/rxwjactnfsrakpagbiit.supabase.co/**', serve)
            a.goto(LIFE); a.wait_for_timeout(700); a.get_by_text('Start empty on this device').click(); a.wait_for_timeout(400)
            go(a, '/fitness/settings', 2500)
            a.locator('input[aria-label="Backup file to import"]').set_input_files(BK); a.wait_for_timeout(3500)
            ok('C1. signed out: nothing leaves the device', SRV['row'] is None)
            sign_in(a); go(a, '/fitness', 2500); a.wait_for_timeout(4500)
            r = SRV['row']
            ok('C2. phone signs in: its data is saved as version 1', bool(r) and r['version'] == 1 and r['enc'] == 'gz' and r['device'] == 'iPhone', f"{len(r['data']) * 3 // 4:,} bytes gzipped from {r['bytes']:,}, device {r['device']}" if r else '')
            ctxB, b = new_page(br); ctxB.route('**/rxwjactnfsrakpagbiit.supabase.co/**', serve)
            b.goto(LIFE); b.wait_for_timeout(700); b.get_by_text('Sign in to sync').click(); b.wait_for_timeout(400)
            b.locator('input[type=email]').first.fill('tester@example.test'); b.locator('input[type=password]').first.fill('local-test-only'); b.locator('form button[type=submit], form button.pri').first.click(); b.wait_for_timeout(1800)
            go(b, '/fitness/history', 3500)
            nb = b.locator('.strong-frame.main').locator('text=/sets ·/').count()
            ok('C3. Mac signs in with nothing on it: the phone\'s history appears', nb >= 9, f'{nb} workouts')
            ok('C4. opening it on the Mac uploads nothing', SRV['row']['version'] == 1)
            go(b, '/fitness/settings', 1200)
            goal = b.locator('.strong-frame.main').locator('xpath=.//label[contains(., "Weekly workout goal")]//input | .//*[contains(text(), "Weekly workout goal")]/following::input[1]').first
            goal.fill('5'); goal.blur(); b.wait_for_timeout(5000)
            ok('C5. a change on the Mac is saved as version 2', SRV['row']['version'] == 2 and SRV['row']['device'] == 'Mac', f"version {SRV['row']['version']}, device {SRV['row']['device']}")
            go(a, '/fitness/settings', 1200); a.get_by_role('button', name='Check now').click(); a.wait_for_timeout(2500)
            got = a.locator('.strong-frame.main').locator('xpath=.//*[contains(text(), "Weekly workout goal")]/following::input[1]').first.input_value()
            ok('C6. the phone picks the change up', got == '5', f'weekly goal on the phone reads {got}')
            ok('C7. picking it up does not send it back', SRV['row']['version'] == 2)
            a.wait_for_timeout(300); ok('C8. no page errors on either device', not a.errors and not b.errors, '; '.join((a.errors + b.errors)[:3]))
            ctxA.close(); ctxB.close()
        except Exception as e:
            traceback.print_exc(); ok('run completed', False, str(e)[:300])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed"); json.dump(results, open('/tmp/strong_flow.json', 'w')); sys.exit(1 if bad else 0)
main()
