# Screenshots of the Fitness (STRONG) section at desktop and phone sizes, with STRONG's own sample data loaded.
import sys, json
from playwright.sync_api import sync_playwright
BASE = 'http://127.0.0.1:4173/'; OUT = 'shots/strong/'
def run(p, name, w, h, mobile, look, routes, scale=1):
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale, has_touch=mobile, is_mobile=mobile, timezone_id='Australia/Perth', locale='en-AU')
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)[:300])); pg.on('console', lambda m: errs.append(m.text[:300]) if m.type == 'error' else None)
    pg.on('dialog', lambda d: d.accept())
    pg.goto(BASE); pg.wait_for_timeout(700)
    pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
    if look == 'strong': pg.evaluate("localStorage.setItem('life2027.strongLook','strong')")
    if look == 'dark': pg.evaluate("window.__life.setSettings({theme:'dark'})")
    pg.evaluate("location.hash = '/fitness/settings'"); pg.wait_for_timeout(2500)
    pg.get_by_role('button', name='Load sample data').click(); pg.wait_for_timeout(3000)
    for r in routes:
        pg.evaluate(f"location.hash = '/fitness{('/' + r) if r else ''}'"); pg.wait_for_timeout(1200)
        pg.screenshot(path=f"{OUT}{name}-{r.replace('/', '_') or 'home'}.png")
    if errs: print(name, 'ERRORS', json.dumps(errs[:6]))
    b.close()
with sync_playwright() as p:
    which = sys.argv[1] if len(sys.argv) > 1 else 'all'
    if which in ('all', 'desk'): run(p, 'd1920', 1920, 1080, False, 'life', ['', 'routines', 'progress', 'more', 'settings', 'food'])
    if which in ('all', 'wide'): run(p, 'd3440', 3440, 1440, False, 'life', [''])
    if which in ('all', 'mob'): run(p, 'm440', 440, 956, True, 'life', ['', 'routines', 'progress', 'more', 'history', 'tripink'], 2)
    if which in ('all', 'orig'): run(p, 'm440-strong', 440, 956, True, 'strong', ['', 'routines'], 2)
    if which in ('all', 'dark'): run(p, 'd1440-dark', 1440, 900, False, 'dark', [''])
print('done')
