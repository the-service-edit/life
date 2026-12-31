import sys, json
from playwright.sync_api import sync_playwright
# usage: shots.py WIDTHxHEIGHT[@scale] outdir path1 path2 ...   (paths are hash routes; "name=route" to name the file)
size, out, routes = sys.argv[1], sys.argv[2], sys.argv[3:]
scale = float(size.split('@')[1]) if '@' in size else 1
w, h = map(int, size.split('@')[0].split('x'))
BASE = 'http://127.0.0.1:4173/'
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale, timezone_id='Australia/Perth', locale='en-AU', has_touch=w < 800, is_mobile=w < 800)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:300]))
    pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
    pg.goto(BASE); pg.wait_for_timeout(700)
    if pg.get_by_text('Look around with demonstration data').count(): pg.get_by_text('Look around with demonstration data').click(); pg.wait_for_timeout(500)
    for r in routes:
        name, route = r.split('=', 1) if '=' in r else (r.strip('/').replace('/', '-').replace('?', '_') or 'today', r)
        pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(650)
        pg.screenshot(path=f'{out}/{name}-{w}.png')
    if errs: print('ERRORS:', *sorted(set(errs))[:12], sep='\n  ')
    else: print('no console errors', len(routes), 'routes')
    b.close()
