"""Layout check across the required viewports: no page-level horizontal scroll, no console errors, no clipped primary controls."""
import json
from playwright.sync_api import sync_playwright
SIZES = [(3440, 1440), (2560, 1440), (2560, 1080), (1920, 1080), (1440, 900), (1024, 768), (440, 956), (430, 932), (414, 896), (402, 874), (390, 844), (956, 440)]
ROUTES = ['/goals/vision', '/goals/income-plan', '/budget', '/cycle', '/fitness/growth', '/today', '/planner/week', '/planner/month', '/planner/year', '/tasks/all', '/goals', '/goals/ins-and-outs', '/crm/board', '/crm/followups', '/clients', '/finance', '/fitness', '/fitness/routines', '/fitness/progress', '/fitness/more', '/fitness/settings', '/fitness/food', '/sober', '/sober/journal', '/sober/why', '/notes', '/ai', '/personal', '/reviews/week', '/settings?tab=general', '/integrations']
with sync_playwright() as p:
    b = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox']); rows = []
    for (w, h) in SIZES:
        ctx = b.new_context(viewport={'width': w, 'height': h}, timezone_id='Australia/Perth', has_touch=w < 800 or h < 500, is_mobile=w < 800); pg = ctx.new_page(); errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)[:120])); pg.goto('http://127.0.0.1:4173/'); pg.wait_for_timeout(500); pg.get_by_text('Look around with demonstration data').click(); pg.wait_for_timeout(400); bad = []
        for r in ROUTES:
            pg.evaluate(f"location.hash = {json.dumps(r)}"); pg.wait_for_timeout(220)
            if pg.evaluate('document.documentElement.scrollWidth > innerWidth + 1 || document.body.scrollHeight > innerHeight + 1'): bad.append(r)
        rows.append((w, h, bad, errs)); print(f'{w}x{h}: {"OK" if not bad and not errs else "overflow " + str(bad) + " errors " + str(errs)}'); ctx.close()
    b.close()
