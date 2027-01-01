# End-to-end check of the vision board in a real browser: the wall layout, adding photos and words, captions, goal
# links, sizes, rearranging, achieved, removing, full screen, Today, and a phone screen. Pictures are generated here.
import json, struct, sys, traceback, zlib
from playwright.sync_api import sync_playwright
LIFE = 'http://127.0.0.1:4173/'
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + detail) if detail else ''))
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=600): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
def new_page(br, mobile=False, w=1500):
    ctx = br.new_context(viewport={'width': 440, 'height': 956} if mobile else {'width': w, 'height': 950}, has_touch=mobile, is_mobile=mobile, timezone_id='Australia/Perth', locale='en-AU')
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e)[:300])); return ctx, pg
def fresh(pg): pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
def confirm(pg, label): pg.get_by_role('dialog').get_by_role('button', name=label).last.click(); pg.wait_for_timeout(350)
def png(path, w, h, rgb):
    row = b'\x00' + bytes(rgb) * w; raw = zlib.compress(row * h, 9)
    ch = lambda t, d: struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    open(path, 'wb').write(b'\x89PNG\r\n\x1a\n' + ch(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + ch(b'IDAT', raw) + ch(b'IEND', b''))
def boxes(pg): return pg.evaluate("""() => [...document.querySelectorAll('[data-vision-wall] [data-vision-id]')].map(e => { const r = e.getBoundingClientRect(); return { id: e.dataset.visionId, type: e.dataset.vision, x: Math.round(r.left), y: Math.round(r.top), w: Math.round(r.width), h: Math.round(r.height) }; })""")
def overlap(bs): return any(a['x'] < b['x'] + b['w'] - 1 and b['x'] < a['x'] + a['w'] - 1 and a['y'] < b['y'] + b['h'] - 1 and b['y'] < a['y'] + a['h'] - 1 for i, a in enumerate(bs) for b in bs[i + 1:])

def main():
    png('/tmp/v-wide.png', 800, 450, (214, 170, 120)); png('/tmp/v-tall.png', 450, 800, (120, 160, 200)); png('/tmp/v-square.png', 600, 600, (150, 190, 150)); open('/tmp/v-bad.jpg', 'w').write('not a picture')
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            ctx, pg = new_page(br); fresh(pg)
            # ── A. the wall layout ────────────────────────────────────────────
            its = [{'id': 'a', 'type': 'photo', 'span': 1, 'w': 800, 'h': 450}, {'id': 'b', 'type': 'photo', 'span': 1, 'w': 450, 'h': 800}, {'id': 'c', 'type': 'photo', 'span': 2, 'w': 600, 'h': 600}, {'id': 'd', 'type': 'words', 'span': 1, 'w': 4, 'h': 3}, {'id': 'e', 'type': 'photo', 'span': 1, 'w': 100, 'h': 900}]
            lay = pg.evaluate("([its, w]) => window.__life.layoutWall(its, w)", [its, 1200]); B = lay['boxes']; bs = [dict(B[k], id=k) for k in B]
            ok('A1. every tile is placed inside the width with no overlaps', lay['cols'] == 4 and not overlap(bs) and all(b['x'] >= 0 and b['x'] + b['w'] <= 1200 for b in bs), json.dumps(B))
            ok('A2. photos keep their own shape; a large tile spans two columns; a phrase is square', abs(B['a']['h'] / B['a']['w'] - 450 / 800) < 0.01 and abs(B['b']['h'] / B['b']['w'] - 800 / 450) < 0.01 and abs(B['c']['w'] - (2 * lay['colW'] + 10)) <= 1 and B['d']['w'] == B['d']['h'] and abs(B['e']['h'] / B['e']['w'] - 1.8) < 0.01)
            ok('A3. the wall uses more columns as the screen widens: 2 on a phone up to 7 on an ultrawide', [pg.evaluate("w => window.__life.wallCols(w)", w) for w in [408, 700, 1100, 1500, 2300, 3100]] == [2, 3, 4, 5, 6, 7])

            # ── B. the board ──────────────────────────────────────────────────
            go(pg, '/goals/vision')
            ok('B1. starts empty, with an invitation rather than sample pictures', pg.locator('[data-vision-empty]').count() == 1 and L(pg, 'L.visionItems().length') == 0)
            pg.locator('input[aria-label="Add photos to the vision board"]').set_input_files(['/tmp/v-wide.png', '/tmp/v-tall.png', '/tmp/v-square.png', '/tmp/v-bad.jpg']); pg.wait_for_timeout(3500)
            bs = boxes(pg); its = L(pg, 'L.visionItems()')
            ok('B2. several photos can be added at once; a file that is not a picture adds nothing', len(bs) == 3 and len(its) == 3 and [round(i['h'] / i['w'], 2) for i in its] == [0.56, 1.78, 1.0], json.dumps([[i['w'], i['h']] for i in its]))
            ok('B3. they sit side by side at their own proportions with no overlap', not overlap(bs) and len(set(b['y'] for b in bs)) == 1 and all(abs(b['h'] / b['w'] - i['h'] / i['w']) < 0.02 for b, i in zip(bs, its)), json.dumps(bs))
            sharp = pg.evaluate("""() => Promise.all([...document.querySelectorAll('[data-vision-wall] img')].map(i => i.decode().then(() => [i.naturalWidth, getComputedStyle(i).filter]).catch(() => [0, '']))) """)
            ok('B4. the full-size pictures are shown, not the small previews', all(s[0] >= 450 and s[1] == 'none' for s in sharp), json.dumps(sharp))
            pg.get_by_role('button', name='Add words').click(); pg.wait_for_timeout(200); dlg = pg.get_by_role('dialog'); dlg.locator('input[aria-label="Words for the board"]').fill('Half marathon in May'); dlg.get_by_role('button', name='Colour peach').click(); dlg.get_by_role('button', name='Add to the board').click(); pg.wait_for_timeout(400)
            ok('B5. a phrase can be added as its own tile in a chosen colour', L(pg, "L.visionItems().filter(x => x.type === 'words').map(x => [x.text, x.hue])") == [['Half marathon in May', 'peach']] and pg.locator('[data-vision=words]').get_by_text('Half marathon in May').count() == 1)
            g = L(pg, "L.create('goals', { title: 'Run a half marathon', level: 'annual', status: 'active', kind: 'measurable', measure: 'manual', startValue: 0, currentValue: 40, targetValue: 100 })")
            first = its[0]['id']; pg.locator(f'[data-vision-id="{first}"]').click(); pg.wait_for_timeout(300); dlg = pg.get_by_role('dialog')
            dlg.locator('input[aria-label="Caption"]').fill('The finish line'); dlg.locator('select[aria-label="Goal it belongs to"]').select_option(g['id']); pg.wait_for_timeout(200)
            w0 = next(b for b in boxes(pg) if b['id'] == first)['w']; dlg.get_by_role('tab', name='Large').click(); pg.wait_for_timeout(700); dlg.get_by_role('button', name='Done').click(); pg.wait_for_timeout(500)
            bs = boxes(pg); b1 = next(b for b in bs if b['id'] == first); tile = pg.locator(f'[data-vision-id="{first}"]')
            ok('B6. a picture takes a caption and a goal, and shows that goal\'s progress', 'The finish line' in tile.inner_text() and 'Run a half marathon' in tile.inner_text() and '40%' in tile.inner_text() and tile.locator('[data-vision-progress]').evaluate("e => e.style.width") == '40%', tile.inner_text().replace('\n', ' | '))
            ok('B7. made large, it takes two columns and the wall rearranges around it without overlaps', abs(b1['w'] - (2 * w0 + 10)) <= 2 and not overlap(bs), f"{w0} -> {b1['w']}")
            order0 = L(pg, 'L.visionItems().map(x => x.id)'); L(pg, f"(L.moveVision('{order0[3]}', '{order0[0]}'), 1)"); pg.wait_for_timeout(700)
            order1 = L(pg, 'L.visionItems().map(x => x.id)'); bs = boxes(pg)
            ok('B8. a tile can be moved to the front and the wall follows', order1 == [order0[3], order0[0], order0[1], order0[2]] and min(bs, key=lambda b: (b['y'], b['x']))['id'] == order0[3] and not overlap(bs))
            pg.locator(f'[data-vision-id="{order0[1]}"]').click(); pg.wait_for_timeout(250); dlg = pg.get_by_role('dialog'); dlg.get_by_role('button', name='Later').click(); pg.wait_for_timeout(200); dlg.get_by_label('Achieved').check(); pg.wait_for_timeout(200); dlg.get_by_role('button', name='Done').click(); pg.wait_for_timeout(300)
            ok('B9. Earlier and Later move a tile one place (for touch screens); achieved adds a tick and keeps it on the board', L(pg, 'L.visionItems().map(x => x.id)') == [order0[3], order0[0], order0[2], order0[1]] and pg.locator(f'[data-vision-id="{order0[1]}"] [title=Achieved]').count() == 1 and len(boxes(pg)) == 4)
            pg.locator('input[aria-label="What this year is for"]').fill('Strong, sober and booked out'); pg.locator('input[aria-label="What this year is for"]').blur(); pg.wait_for_timeout(200)
            pg.get_by_role('button', name='Full screen').click(); pg.wait_for_timeout(600); full = pg.locator('[data-vision-full]')
            fb = pg.evaluate("""() => { const f = document.querySelector('[data-vision-full]'); return { bg: getComputedStyle(f).backgroundColor, tiles: f.querySelectorAll('[data-vision-id]').length, covers: f.getBoundingClientRect().width >= innerWidth && f.getBoundingClientRect().height >= innerHeight, chrome: f.querySelectorAll('button').length }; }""")
            ok('B10. full screen shows the whole wall on black with the one line and nothing else but a close button', full.count() == 1 and fb == {'bg': 'rgb(0, 0, 0)', 'tiles': 4, 'covers': True, 'chrome': 1} and full.get_by_text('Strong, sober and booked out').count() == 1, json.dumps(fb))
            pg.keyboard.press('Escape'); pg.wait_for_timeout(300); ok('B11. Escape leaves full screen', pg.locator('[data-vision-full]').count() == 0)
            go(pg, '/today', 600); t = pg.locator('[data-vision-today]')
            ok('B12. Today shows one picture from the board, never one already achieved', t.count() == 1 and t.locator('img').count() == 1 and L(pg, 'L.visionOfDay().id') != order0[1] and L(pg, "L.visionOfDay().type") == 'photo')
            days = L(pg, "[0, 1, 2, 3].map(n => L.visionOfDay(L.addDays(L.today(), n)).id)"); ok('B13. and a different one each day', len(set(days[:2])) == 2 and days[0] == days[2], json.dumps(days))
            ok('B14. captions are not notes you can stumble on in search or Notes', L(pg, "L.search('finish line').filter(x => x.c === 'notes').length") == 0)
            pg.wait_for_timeout(900); pg.reload(); pg.wait_for_timeout(1200); go(pg, '/goals/vision', 900)
            ok('B15. the board, its order, caption and line survive closing and reopening', len(boxes(pg)) == 4 and L(pg, 'L.visionItems().map(x => x.id)') == [order0[3], order0[0], order0[2], order0[1]] and pg.locator('input[aria-label="What this year is for"]').input_value() == 'Strong, sober and booked out' and pg.get_by_text('The finish line').count() >= 1)
            pg.locator(f'[data-vision-id="{order0[2]}"]').click(); pg.wait_for_timeout(250); pg.get_by_role('dialog').get_by_role('button', name='Remove').click(); pg.wait_for_timeout(250); confirm(pg, 'Remove'); pg.wait_for_timeout(500)
            ok('B16. removing a picture takes it off the board and erases the picture itself', len(boxes(pg)) == 3 and L(pg, f"L.photoOn('vision:{order0[2]}', '2000-01-01') === undefined") and not overlap(boxes(pg)))
            ok('B17. no page errors (desktop)', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()

            # ── C. an ultrawide and a phone ───────────────────────────────────
            ctx, pg = new_page(br, w=3440); fresh(pg); go(pg, '/goals/vision'); pg.locator('input[aria-label="Add photos to the vision board"]').set_input_files(['/tmp/v-wide.png', '/tmp/v-tall.png', '/tmp/v-square.png'] * 3); pg.wait_for_timeout(6000)
            bs = boxes(pg); cols = pg.locator('[data-vision-wall]').get_attribute('data-cols')
            ok('C1. on a 34-inch screen the wall spreads across 7 columns', cols == '7' and len(bs) == 9 and not overlap(bs) and max(b['x'] + b['w'] for b in bs) > 2600, f"cols {cols}, right edge {max(b['x'] + b['w'] for b in bs)}"); ctx.close()
            ctx, pg = new_page(br, mobile=True); fresh(pg); go(pg, '/goals/vision'); pg.locator('input[aria-label="Add photos to the vision board"]').set_input_files(['/tmp/v-wide.png', '/tmp/v-tall.png', '/tmp/v-square.png']); pg.wait_for_timeout(3500)
            bs = boxes(pg); m = pg.evaluate("() => ({ wide: document.documentElement.scrollWidth - innerWidth, small: [...document.querySelectorAll('button.btn')].filter(b => b.offsetParent && /Add photos|Add words|Full screen/.test(b.textContent) && b.getBoundingClientRect().height < 44).length })")
            ok('C2. on a phone: two columns, nothing wider than the screen, buttons big enough to tap', pg.locator('[data-vision-wall]').get_attribute('data-cols') == '2' and not overlap(bs) and m == {'wide': 0, 'small': 0}, json.dumps(m))
            pg.locator(f'[data-vision-id="{bs[0]["id"]}"]').click(); pg.wait_for_timeout(300); ok('C3. tapping a picture opens its sheet with Earlier and Later', pg.get_by_role('dialog').get_by_role('button', name='Later').count() == 1)
            ok('C4. no page errors (phone)', not pg.errors, '; '.join(pg.errors[:3])); ctx.close()
        except Exception as e:
            traceback.print_exc(); ok('run completed', False, str(e)[:300])
        br.close()
    bad = [r for r in results if not r[1]]
    print(f"\n{len(results) - len(bad)} passed, {len(bad)} failed"); json.dump(results, open('/tmp/vision_flow.json', 'w')); sys.exit(1 if bad else 0)
main()
