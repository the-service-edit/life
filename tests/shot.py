import sys, json
from playwright.sync_api import sync_playwright
# usage: shot.py url out.png width height [scale] [wait_ms] [js]
url, out, w, h = sys.argv[1], sys.argv[2], int(sys.argv[3]), int(sys.argv[4])
scale = float(sys.argv[5]) if len(sys.argv) > 5 else 1
wait = int(sys.argv[6]) if len(sys.argv) > 6 else 600
js = sys.argv[7] if len(sys.argv) > 7 else None
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale, timezone_id='Australia/Perth', locale='en-AU')
    pg = ctx.new_page()
    errs = []
    pg.on('pageerror', lambda e: errs.append(str(e)))
    pg.on('console', lambda m: errs.append(m.text) if m.type == 'error' else None)
    pg.goto(url); pg.wait_for_timeout(wait)
    if js: pg.evaluate(js); pg.wait_for_timeout(400)
    pg.screenshot(path=out)
    if errs: print('ERRORS', json.dumps(errs[:8]))
    b.close()
