# Browser check of the "how old is my Garmin data" line in Fitness.
# GitHub is a stand-in: the sync file is served by this test, so no real repo or token is used.
import json, sys, time, datetime, os
from playwright.sync_api import sync_playwright
LIFE = os.environ.get('LIFE_URL', 'http://127.0.0.1:4173/'); SHOTS = os.environ.get('SHOTS', '/tmp/garmin-fresh'); os.makedirs(SHOTS, exist_ok=True)
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + str(detail)) if detail else ''))
def go(pg, route, wait=1200): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
PERTH = datetime.timezone(datetime.timedelta(hours=8))
def utc(hours_ago): return (datetime.datetime.now(datetime.timezone.utc) - datetime.timedelta(hours=hours_ago)).strftime('%Y-%m-%dT%H:%M:%SZ')
def local(hours_ago): return (datetime.datetime.now(PERTH) - datetime.timedelta(hours=hours_ago)).strftime('%Y-%m-%dT%H:%M:%S')
def run(hours_ago, name): return {'activity_type': 'running', 'name': name, 'started_at': local(hours_ago), 'duration_s': 1800, 'distance_m': 5000, 'calories': 300, 'avg_hr': 140, 'max_hr': 160, 'training_load': None}
GH = {'status': 200, 'gen': utc(2), 'job': None, 'acts': [run(26, 'Test Park Run')], 'hits': 0}
def github(route):
    GH['hits'] += 1
    if GH['status'] != 200: return route.fulfill(status=GH['status'], headers={'access-control-allow-origin': '*'}, body='{}')
    route.fulfill(status=200, headers={'access-control-allow-origin': '*', 'content-type': 'application/json'}, body=json.dumps({'version': 1, 'generated_at': GH['gen'], **({'checked_at': GH['job']} if GH['job'] else {}), 'activities': GH['acts'], 'daily': []}))
def fresh(pg): return pg.locator('[data-garmin-fresh]')
def kind(pg): return fresh(pg).first.get_attribute('data-garmin-fresh') if fresh(pg).count() else None
def text(pg): return ' '.join(fresh(pg).first.inner_text().split()) if fresh(pg).count() else ''

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'], **({'proxy': {'server': os.environ['HTTPS_PROXY']}} if LIFE.startswith('https') and os.environ.get('HTTPS_PROXY') else {}))
        ctx = br.new_context(viewport={'width': 440, 'height': 956}, has_touch=True, is_mobile=True, timezone_id='Australia/Perth', locale='en-AU', service_workers='block')
        ctx.route('https://api.github.com/**', github)
        pg = ctx.new_page(); errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)[:300])); pg.on('dialog', lambda d: d.accept())
        pg.goto(LIFE); pg.wait_for_timeout(800); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)

        go(pg, '/fitness', 2500)
        ok('1. auto-sync not set up: no line is shown', kind(pg) is None and GH['hits'] == 0, f"hits {GH['hits']}")

        go(pg, '/fitness/garmin')
        pg.get_by_role('button', name='Set up').click(); pg.wait_for_timeout(200)
        pg.get_by_placeholder('you/ironlog-sync').fill('tester/sync'); pg.locator('input[type=password]').first.fill('stand-in-token')
        pg.get_by_role('button', name='Save & sync').click(); pg.wait_for_timeout(1500)
        go(pg, '/fitness')
        t = text(pg)
        ok('2. file changed 2 hours ago: quiet "fresh" line', kind(pg) == 'fresh' and 'Garmin sync OK as of today' in t and 'Newest activity: Test Park Run, yesterday.' in t, t)
        ok('3. the fresh state is a single line, not a card', fresh(pg).first.evaluate("e => e.tagName") == 'P' and fresh(pg).first.bounding_box()['height'] < 60, fresh(pg).first.bounding_box()['height'])
        pg.screenshot(path=f'{SHOTS}/1-fresh.png')
        for r in ('/fitness/runs', '/fitness/garmin'):
            go(pg, r, 700); ok(f'4. shown on {r}', kind(pg) == 'fresh')
        go(pg, '/fitness/routines', 700); ok('5. not shown on screens that have nothing to do with Garmin', kind(pg) is None)

        GH['gen'] = utc(30); pg.reload(); pg.wait_for_timeout(1200); go(pg, '/fitness', 2500); t = text(pg)
        ok('6. file untouched for 30 hours, no stamp from the job: warning card', kind(pg) == 'stale' and 'Garmin sync has not run for 30 hours' in t, t)
        ok('7. it names the newest activity and when the file was checked', 'Newest activity: Test Park Run, yesterday.' in t and 'Checked today' in t, t)
        ok('8. it says this is the job, not the watch', 'This is the sync job, not your watch' in t and fresh(pg).get_by_role('button', name='Check again').count() == 1)
        box = fresh(pg).first.bounding_box(); over = pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        ok('9. fits a phone screen with no sideways scroll', over <= 0 and box['width'] <= 440, f'overflow {over}, width {box["width"]}')
        pg.screenshot(path=f'{SHOTS}/2-stale.png')

        hits = GH['hits']; fresh(pg).get_by_role('button', name='Check again').click(); pg.wait_for_timeout(1500)
        ok('10. "Check again" with nothing new: asks GitHub, stays a warning', GH['hits'] == hits + 1 and kind(pg) == 'stale', f"hits {GH['hits'] - hits}")

        GH['gen'] = utc(0.02); GH['acts'] = [run(1, 'Test Morning Run'), run(26, 'Test Park Run')]
        fresh(pg).get_by_role('button', name='Check again').click(); pg.wait_for_timeout(1800); t = text(pg)
        ok('11. "Check again" after new data lands: warning clears', kind(pg) == 'fresh', t)
        ok('12. the new run is in Fitness', pg.get_by_text('Test Morning Run').count() >= 1 or pg.evaluate("document.body.innerText.includes('5.00')"))

        GH['status'] = 401; pg.reload(); pg.wait_for_timeout(1200); go(pg, '/fitness', 2500); t = text(pg)
        ok('13. GitHub rejects the token: the failure is shown, not hidden', kind(pg) == 'error' and 'Garmin check failed' in t and 'rejected the token' in t, t)
        ok('14. it says how old the data on screen is', 'What you see is from today' in t, t)
        pg.screenshot(path=f'{SHOTS}/3-error.png')
        GH['status'] = 200; fresh(pg).get_by_role('button', name='Try again').click(); pg.wait_for_timeout(1500)
        ok('15. "Try again" once GitHub answers: back to the fresh line', kind(pg) == 'fresh', text(pg))

        hits = GH['hits']; pg.evaluate("window.dispatchEvent(new Event('focus'))"); pg.wait_for_timeout(600)
        ok('16. coming back to the app within five minutes does not ask GitHub again', GH['hits'] == hits, GH['hits'] - hits)

        wide = br.new_context(viewport={'width': 1720, 'height': 1000}, timezone_id='Australia/Perth', locale='en-AU', service_workers='block'); wide.route('https://api.github.com/**', github)
        w = wide.new_page(); w.on('pageerror', lambda e: errors.append(str(e)[:300])); w.on('dialog', lambda d: d.accept())
        w.goto(LIFE); w.wait_for_timeout(800); w.get_by_text('Start empty on this device').click(); w.wait_for_timeout(400)
        go(w, '/fitness/garmin', 2500); w.get_by_role('button', name='Set up').click(); w.wait_for_timeout(200)
        w.get_by_placeholder('you/ironlog-sync').fill('tester/sync'); w.locator('input[type=password]').first.fill('stand-in-token')
        GH['gen'] = utc(24 * 3 + 2); w.get_by_role('button', name='Save & sync').click(); w.wait_for_timeout(1500); go(w, '/fitness', 1500); t = text(w)
        ok('17. wide screen, three days old: reads in days', kind(w) == 'stale' and 'Garmin sync has not run for 3 days' in t, t)
        w.screenshot(path=f'{SHOTS}/4-wide-stale.png')

        GH['job'] = utc(3); w.reload(); w.wait_for_timeout(1200); go(w, '/fitness', 2500); t = text(w)
        ok('18. nothing recorded for three days but the job reached Garmin 3 hours ago: no warning', kind(w) == 'fresh' and 'Garmin sync OK as of today' in t, t)
        ok('19. the stamp is remembered on this device', w.evaluate("localStorage.getItem('life.garmin.jobAt')") == GH['job'])
        GH['job'] = utc(40); w.reload(); w.wait_for_timeout(1200); go(w, '/fitness', 2500); t = text(w)
        ok('20. the job itself stopped 40 hours ago: warning, counted from the job', kind(w) == 'stale' and 'Garmin sync has not run for 40 hours' in t, t)
        GH['job'] = None; w.reload(); w.wait_for_timeout(1200); go(w, '/fitness', 2500); t = text(w)
        ok('21. file rewritten by the older job (no stamp): falls back to when the data changed', kind(w) == 'stale' and 'has not run for 3 days' in t and w.evaluate("localStorage.getItem('life.garmin.jobAt')") == '', t)
        GH['status'] = 500; GH['job'] = utc(1); w.reload(); w.wait_for_timeout(1200); go(w, '/fitness', 2500)
        ok('22. a failed check does not update the stamp', kind(w) == 'error' and w.evaluate("localStorage.getItem('life.garmin.jobAt')") == '', text(w))
        GH['status'] = 200

        ok('23. no script errors', not errors, errors[:2])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} of {len(results)} passed"); sys.exit(1 if bad else 0)
main()
