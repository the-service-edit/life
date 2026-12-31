import sys, json
from playwright.sync_api import sync_playwright
# Interaction screenshots: inspector, palette, capture, focus, dark mode.
w, h = int(sys.argv[1]), int(sys.argv[2]); out = sys.argv[3]; scale = float(sys.argv[4]) if len(sys.argv) > 4 else 1
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
    ctx = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=scale, timezone_id='Australia/Perth', locale='en-AU', has_touch=w < 800, is_mobile=w < 800)
    pg = ctx.new_page(); errs = []
    pg.on('pageerror', lambda e: errs.append('PAGEERROR ' + str(e)[:300])); pg.on('console', lambda m: errs.append('CONSOLE ' + m.text[:300]) if m.type == 'error' else None)
    pg.goto('http://127.0.0.1:4173/'); pg.wait_for_timeout(600)
    pg.get_by_text('Look around with demonstration data').click(); pg.wait_for_timeout(500)
    pg.screenshot(path=f'{out}/today-{w}.png')
    pg.get_by_text('Publish next venue record').first.click(); pg.wait_for_timeout(400); pg.screenshot(path=f'{out}/inspector-{w}.png')
    if w >= 800:
        pg.keyboard.press('Escape'); pg.keyboard.press('Control+k'); pg.wait_for_timeout(300); pg.keyboard.type('foxdog'); pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/palette-{w}.png'); pg.keyboard.press('Escape')
        pg.keyboard.press('c'); pg.wait_for_timeout(300); pg.get_by_text('Brain dump').click(); pg.locator('textarea').fill("I need to finish the CVBS website, follow up with three prospects, organise Mum's birthday, do Tucker's content and fit in a run."); pg.get_by_text('Sort it out').click(); pg.wait_for_timeout(300); pg.screenshot(path=f'{out}/dump-{w}.png'); pg.keyboard.press('Escape')
        pg.evaluate("location.hash='/settings?tab=general'"); pg.wait_for_timeout(300); pg.get_by_role('tab', name='Dark').click(); pg.evaluate("location.hash='/today'"); pg.wait_for_timeout(500); pg.screenshot(path=f'{out}/dark-{w}.png')
    print('ERRORS:' if errs else 'no console errors', *sorted(set(errs))[:10], sep='\n  ')
    b.close()
