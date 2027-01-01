# End-to-end check of the words side of Sober in a real browser: the journal (feelings through the day), "My why"
# (reasons to read back) and the questions she answers and re-answers. Nothing here uses a real login or real entries.
import json, sys, re, traceback
from playwright.sync_api import sync_playwright
LIFE = 'http://127.0.0.1:4173/'
SHOTS = sys.argv[1] if len(sys.argv) > 1 else None
results = []
def ok(name, cond, detail=''):
    results.append((name, bool(cond), detail)); print(('PASS  ' if cond else 'FAIL  ') + name + (('  ' + str(detail)) if detail else ''))
def L(pg, expr): return pg.evaluate(f"(() => {{ const L = window.__life; return {expr}; }})()")
def go(pg, route, wait=500): pg.evaluate(f"location.hash = {json.dumps(route)}"); pg.wait_for_timeout(wait)
def txt(loc): return ' '.join(loc.inner_text().split())
def shot(pg, name):
    if SHOTS: pg.screenshot(path=f'{SHOTS}/{name}.png')
def new_page(br, mobile=False, w=1440, h=900):
    ctx = br.new_context(viewport={'width': 440, 'height': 956} if mobile else {'width': w, 'height': h}, has_touch=mobile, is_mobile=mobile, device_scale_factor=2 if mobile else 1, timezone_id='Australia/Perth', locale='en-AU')
    pg = ctx.new_page(); pg.errors = []; pg.on('pageerror', lambda e: pg.errors.append(str(e)[:300])); return ctx, pg
def start(pg):
    pg.goto(LIFE); pg.wait_for_timeout(700); pg.get_by_text('Start empty on this device').click(); pg.wait_for_timeout(400)
    # a tracker that started three days ago, so "Day 4" is today and there are earlier days to write on
    L(pg, "L.startSober(L.addDays(L.today(), -3), false, 20 * 60).id"); go(pg, '/sober', 600)
def words(pg): return L(pg, "L.list('habits').filter((r) => /^sober-/.test(r.kind))")
def wide(pg): return pg.evaluate("document.documentElement.scrollWidth <= window.innerWidth + 1")

def main():
    with sync_playwright() as p:
        br = p.chromium.launch(executable_path='/usr/bin/google-chrome', args=['--no-sandbox'])
        try:
            ctx, pg = new_page(br); start(pg)
            # ── A. the three tabs ─────────────────────────────────────────────
            tabs = [t.inner_text() for t in pg.get_by_role('tab').all()]
            ok('A1. Sober has three tabs: Tracker, Journal, My why', tabs == ['Tracker', 'Journal', 'My why'], tabs)
            strip = pg.locator('[data-sober="why-strip"]')
            ok('A2. with nothing written, the tracker invites her to write her why and shows no reason of its own', strip.count() == 1 and strip.get_by_role('button', name='Write my why').count() == 1 and len(words(pg)) == 0, txt(strip)[:90])
            ok('A3. "Thinking about a drink?" is not offered while there is nothing of hers to read', pg.locator('[data-sober="pause"]').count() == 0 and pg.get_by_role('button', name='I had a drink').count() == 1)
            shot(pg, '01-tracker-empty')
            pg.get_by_role('tab', name='Journal').click(); pg.wait_for_timeout(300)
            ok('A4. the Journal tab has its own address', L(pg, 'location.hash') == '#/sober/journal' and pg.locator('[data-sober="journal"]').count() == 1)
            go(pg, '/sober/why'); ok('A5. a link straight to My why opens that tab', pg.locator('[data-sober="why-tab"]').count() == 1 and pg.get_by_role('tab', name='My why').get_attribute('aria-selected') == 'true')
            shot(pg, '02-why-empty')

            # ── B. journal ────────────────────────────────────────────────────
            go(pg, '/sober/journal'); comp = pg.locator('[data-sober="composer"]').first
            ok('B1. an empty journal says so and nothing can be saved yet', pg.get_by_text('Nothing written yet').count() == 1 and comp.get_by_role('button', name='Save entry').is_disabled())
            shot(pg, '03-journal-empty')
            comp.get_by_role('button', name='Anxious', exact=True).click(); comp.get_by_role('button', name='Craving', exact=True).click(); comp.get_by_role('button', name='Save entry').click(); pg.wait_for_timeout(300)
            j = L(pg, 'L.journal()'); t = L(pg, 'L.today()')
            ok('B2. feelings alone can be saved, stamped with today and the time now', len(j) == 1 and j[0]['feelings'] == ['Anxious', 'Craving'] and j[0]['date'] == t and j[0]['min'] is not None and abs(j[0]['min'] - L(pg, 'L.nowMin()')) <= 1, j)
            comp.get_by_role('button', name='Proud', exact=True).click(); comp.get_by_label('Add a feeling in your own word').fill('wired'); comp.get_by_label('Add a feeling in your own word').press('Enter')
            comp.get_by_label('Journal entry').fill('Walked past the bottle shop on the way home.\nWent for a run instead and it passed.'); comp.get_by_role('button', name='Save entry').click(); pg.wait_for_timeout(300)
            j = L(pg, 'L.journal()'); day = pg.locator('[data-sober="journal-day"]').first
            ok('B3. an entry keeps its words, line breaks, picked feelings and a feeling typed in her own word', len(j) == 2 and j[0]['feelings'] == ['Proud', 'Wired'] and '\n' in j[0]['text'] and 'Went for a run instead' in txt(day), j[0])
            ok('B4. entries sit under Today with the day number, newest first', 'Today' in txt(day) and 'Day 4' in txt(day) and day.locator('[data-sober="entry"]').count() == 2 and 'Walked past' in txt(day.locator('[data-sober="entry"]').first))
            ok('B5. her own word is offered as a chip next time', comp.get_by_role('button', name='Wired', exact=True).count() == 1)
            recs = words(pg)
            ok('B6. each entry is its own record, archived so it is in no habit list, with a title that says nothing', len(recs) == 2 and all(r['kind'] == 'sober-journal' and r['archived'] is True and r['title'] == 'Journal entry' for r in recs))
            ok('B7. nothing about the journal is in the activity log', not any(re.search('journal|Walked|Anxious|Craving', json.dumps(a), re.I) for a in L(pg, "L.list('activity')")), len(L(pg, "L.list('activity')")))
            ok('B8. the journal cannot be found in search', L(pg, "L.search('bottle shop').length + L.search('Journal entry').length + L.search('Anxious').length") == 0)
            row = L(pg, f"L.toRow('habits', L.list('habits').find((r) => r.kind === 'sober-journal' && r.text))")
            ok('B9. it syncs as an ordinary habit row with the words in the private extra column', row['title'] == 'Journal entry' and row['archived'] is True and 'Walked past' in row['extra']['text'] and row['extra']['feelings'] == ['Proud', 'Wired'], {k: row[k] for k in ('title', 'kind', 'archived') if k in row})
            # another day and time
            comp.get_by_role('button', name='Another day or time').click(); y = L(pg, 'L.addDays(L.today(), -1)')
            comp.get_by_label('Day of this entry').fill(y); comp.get_by_label('Time of this entry').fill('21:30'); comp.get_by_role('button', name='Tired', exact=True).click(); comp.get_by_label('Journal entry').fill('Friday drinks invite. Said no. Felt left out for an hour.'); comp.get_by_role('button', name='Save entry').click(); pg.wait_for_timeout(300)
            j = L(pg, 'L.journal()'); days = pg.locator('[data-sober="journal-day"]')
            ok('B10. an entry can be written for an earlier day and time, and lands under that day', len(j) == 3 and j[2]['date'] == y and j[2]['min'] == 21 * 60 + 30 and days.count() == 2 and 'Yesterday' in txt(days.nth(1)) and 'Day 3' in txt(days.nth(1)) and '9:30 pm' in txt(days.nth(1)), txt(days.nth(1))[:80])
            comp.get_by_role('button', name='Another day or time').click(); comp.get_by_label('Day of this entry').fill(L(pg, 'L.addDays(L.today(), 1)')); comp.get_by_label('Journal entry').fill('x'); pg.wait_for_timeout(100)
            ok('B11. an entry cannot be dated in the future', comp.get_by_role('button', name='Save entry').is_disabled() and comp.get_by_text('Pick a day up to today.').count() == 1)
            comp.get_by_role('button', name='Back to now').click(); comp.get_by_label('Journal entry').fill('')
            fl = pg.locator('[data-sober="feelings"]')
            ok('B12. "How it has felt" counts the feelings she tagged', all(x in txt(fl) for x in ['Anxious', 'Craving', 'Proud', 'Wired', 'Tired']) and fl.get_by_role('button').filter(has_text='Craving').count() == 1, txt(fl)[:120])
            shot(pg, '04-journal')
            fl.get_by_role('button').filter(has_text='Tired').click(); pg.wait_for_timeout(200)
            ok('B13. tapping a feeling shows only those entries, and tapping again clears it', pg.locator('[data-sober="entry"]').count() == 1 and 'Friday drinks' in txt(pg.locator('[data-sober="entry"]').first))
            fl.get_by_role('button').filter(has_text='Tired').click(); pg.wait_for_timeout(200); ok('B13b. filter cleared', pg.locator('[data-sober="entry"]').count() == 3)
            # edit, delete, undo
            e0 = pg.locator('[data-sober="entry"]').first; e0.get_by_role('button', name='Entry options').click(); pg.get_by_role('menuitem', name='Edit').click(); pg.wait_for_timeout(250)
            dlg = pg.get_by_role('dialog'); before = L(pg, 'L.journal()[0]')
            dlg.get_by_label('Journal entry').fill('Walked past the bottle shop. Ran instead. It passed in about twenty minutes.'); dlg.get_by_role('button', name='Proud', exact=True).click(); dlg.get_by_role('button', name='Strong', exact=True).click(); dlg.get_by_role('button', name='Save', exact=True).click(); pg.wait_for_timeout(300)
            after = L(pg, 'L.journal()[0]')
            ok('B14. an entry can be edited and keeps its day and time', after['id'] == before['id'] and 'twenty minutes' in after['text'] and after['feelings'] == ['Wired', 'Strong'] and after['date'] == before['date'] and after['min'] == before['min'] and len(L(pg, 'L.journal()')) == 3, after)
            pg.locator('[data-sober="entry"]').nth(1).get_by_role('button', name='Entry options').click(); pg.get_by_role('menuitem', name='Delete').click(); pg.wait_for_timeout(250)
            n1 = len(L(pg, 'L.journal()')); pg.get_by_role('button', name='Undo').click(); pg.wait_for_timeout(300)
            ok('B15. an entry can be deleted, and the delete undone', n1 == 2 and len(L(pg, 'L.journal()')) == 3)
            pg.reload(); pg.wait_for_timeout(1200); go(pg, '/sober/journal', 700)
            ok('B16. the journal survives a reload', len(L(pg, 'L.journal()')) == 3 and pg.locator('[data-sober="entry"]').count() == 3)

            # ── C. the calendar day sheet, and day notes from before ──────────
            d2 = L(pg, "L.addDays(L.today(), -2)"); L(pg, f"L.setNote(L.soberHabit(), '{d2}', 'Slept through. Skin looks clearer.')")
            go(pg, '/sober'); shown = int(pg.locator('.card h3').filter(has_text=re.compile(r'^\d{4}$')).first.inner_text())
            if shown != int(d2[:4]): pg.get_by_role('button', name='Previous year' if int(d2[:4]) < shown else 'Next year').click(); pg.wait_for_timeout(200)
            pg.get_by_role('button', name=re.compile('^' + re.escape(L(pg, f"L.fmtDate('{d2}', 'long')")))).first.click(); pg.wait_for_timeout(300)
            dlg = pg.get_by_role('dialog'); dj = dlg.locator('[data-sober="day-journal"]')
            ok('C1. a day on the calendar shows that day\'s journal, including a note written before the journal existed', 'Slept through' in txt(dj) and 'Day note' in txt(dj), txt(dj)[:100])
            dj.get_by_label("Add to this day's journal").fill('Headache gone by lunch.'); dj.get_by_role('button', name='Add to journal').click(); pg.wait_for_timeout(300)
            on = L(pg, f"L.journalOn('{d2}')")
            ok('C2. she can add to a past day from the calendar; it is kept with that day and no invented time', len(on) == 2 and any(e['text'] == 'Headache gone by lunch.' and e['min'] is None and not e.get('old') for e in on) and 'Headache gone' in txt(dj), on)
            shot(pg, '05-day-sheet')
            pg.keyboard.press('Escape'); go(pg, '/sober/journal')
            old = pg.locator('[data-sober="entry"]').filter(has_text='Slept through'); old.get_by_role('button', name='Entry options').click(); pg.get_by_role('menuitem', name='Edit').click(); pg.wait_for_timeout(250)
            dlg = pg.get_by_role('dialog'); dlg.get_by_role('button', name='Clear-headed', exact=True).click(); dlg.get_by_role('button', name='Save', exact=True).click(); pg.wait_for_timeout(300)
            on = L(pg, f"L.journalOn('{d2}')")
            ok('C3. editing an old day note turns it into a journal entry once, with nothing lost or doubled', len(on) == 2 and not any(e.get('old') for e in on) and any(e['text'] == 'Slept through. Skin looks clearer.' and e['feelings'] == ['Clear-headed'] for e in on) and d2 not in L(pg, 'L.soberHabit().dayNotes'), on)

            # ── D. why I am doing this ────────────────────────────────────────
            go(pg, '/sober/why'); box = pg.locator('[data-sober="whys"]'); add = box.get_by_label('Add a reason')
            ok('D1. the reasons start empty: none are written for her', box.locator('[data-sober="why"]').count() == 0 and L(pg, 'L.whys().length') == 0 and box.get_by_role('button', name='Read it back').count() == 0)
            add.fill('I want to wake up clear every morning'); add.press('Enter'); pg.wait_for_timeout(200)
            pg.evaluate("""() => { const el = document.querySelector('[data-sober="whys"] input[aria-label="Add a reason"]'); el.focus(); const dt = new DataTransfer(); dt.setData('text/plain', '- To be proud of myself\\n2. My skin and my sleep\\n• More money for the things I actually want'); el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: dt, bubbles: true, cancelable: true })); }"""); pg.wait_for_timeout(300)
            w = [x['text'] for x in L(pg, 'L.whys()')]
            ok('D2. reasons are added one at a time or by pasting a list, with the bullets stripped', w == ['I want to wake up clear every morning', 'To be proud of myself', 'My skin and my sleep', 'More money for the things I actually want'], w)
            r2 = box.get_by_role('textbox', name='Reason 2'); r2.fill('To be proud of myself, every single day'); r2.press('Enter'); pg.wait_for_timeout(200)
            box.get_by_role('button', name='Options for reason 4').click(); pg.get_by_role('menuitem', name='Move up').click(); pg.wait_for_timeout(200)
            w = [x['text'] for x in L(pg, 'L.whys()')]
            ok('D3. a reason can be reworded in place and reordered', w[1] == 'To be proud of myself, every single day' and w[2].startswith('More money') and w[3] == 'My skin and my sleep', w)
            box.get_by_role('button', name='Options for reason 4').click(); pg.get_by_role('menuitem', name='Remove').click(); pg.wait_for_timeout(200); n1 = L(pg, 'L.whys().length'); pg.get_by_role('button', name='Undo').click(); pg.wait_for_timeout(300)
            ok('D4. a reason can be removed, and that undone', n1 == 3 and L(pg, 'L.whys().length') == 4)
            recs = [r for r in words(pg) if r['kind'] == 'sober-why']
            ok('D5. reasons are private records too: archived, plain title, not in the activity log or search', len(recs) == 4 and all(r['archived'] is True and r['title'] == 'Reason' for r in recs) and not any('proud' in json.dumps(a).lower() for a in L(pg, "L.list('activity')")) and L(pg, "L.search('proud').length") == 0)
            shot(pg, '06-why')

            # ── E. questions ──────────────────────────────────────────────────
            qs = pg.locator('[data-sober="question"]'); first4 = [txt(qs.nth(i)).replace(' Write my answer', '') for i in range(4)]
            ok('E1. the four core questions come first, worded exactly', first4 == ['What do I think alcohol gives me?', 'Why do I drink?', 'What does it take away?', 'What are my goals here?'], first4)
            ok('E2. no question is answered for her', pg.locator('[data-sober="answer"]').count() == 0 and L(pg, 'L.answers().length') == 0 and '0 of 9 answered' in txt(pg.locator('[data-sober="questions"]')))
            q1 = qs.nth(0); q1.get_by_role('button', name='Write my answer').click(); pg.wait_for_timeout(150); q1.get_by_role('textbox').fill('A way to switch off at the end of the day.\nSomething to do with my hands at a party.'); q1.get_by_role('button', name='Save answer').click(); pg.wait_for_timeout(250)
            a = L(pg, 'L.answers()')
            ok('E3. an answer is saved under its question with the day she wrote it', len(a) == 1 and a[0]['q'] == 'gives' and a[0]['date'] == t and 'switch off' in txt(q1.locator('[data-sober="answer"]')) and 'Day 4' in txt(q1), a)
            q1.get_by_role('button', name='Answer again').click(); pg.wait_for_timeout(150); q1.get_by_role('textbox').fill('Honestly, less than I thought.'); q1.get_by_role('button', name='Save answer').click(); pg.wait_for_timeout(250)
            ok('E4. answering again shows the new answer and keeps the earlier one to look back on', L(pg, 'L.answers().length') == 2 and 'less than I thought' in txt(q1.locator('[data-sober="answer"]')) and q1.get_by_text('1 earlier answer').count() == 1 and q1.locator('[data-sober="earlier"]').count() == 0)
            q1.get_by_text('1 earlier answer').click(); pg.wait_for_timeout(150); ok('E4b. the earlier answer opens underneath', 'switch off' in txt(q1.locator('[data-sober="earlier"]')))
            q1.get_by_role('button', name='Edit').first.click(); pg.wait_for_timeout(150); q1.get_by_role('textbox').fill('Less than I thought.'); q1.get_by_role('button', name='Save answer').click(); pg.wait_for_timeout(250)
            ok('E5. an answer can be corrected without adding another', L(pg, 'L.answers().length') == 2 and L(pg, "L.answersTo('gives')[0].text") == 'Less than I thought.')
            q4 = qs.nth(3); q4.get_by_role('button', name='Write my answer').click(); q4.get_by_role('textbox').fill('A full year. Then decide from a clear head.'); q4.get_by_role('button', name='Save answer').click(); pg.wait_for_timeout(250)
            nq = pg.get_by_label('Add a question of your own'); nq.fill('Who am I doing this for'); nq.press('Enter'); pg.wait_for_timeout(250)
            ok('E6. she can add a question of her own', L(pg, 'L.questions().length') == 10 and L(pg, 'L.questions()[9].text') == 'Who am I doing this for?' and qs.count() == 10)
            qs.nth(0).get_by_role('button', name=re.compile('^Options for')).click(); pg.get_by_role('menuitem', name='Remove this question').click(); pg.wait_for_timeout(250)
            ok('E7. a question can be taken off the page and its answers are kept', L(pg, 'L.questions().length') == 9 and L(pg, 'L.answers().length') == 3 and txt(qs.nth(0)).startswith('Why do I drink?'))
            pg.get_by_text(re.compile('^Bring back the question you removed')).click(); pg.wait_for_timeout(250)
            ok('E8. and brought back, answers and all', L(pg, 'L.questions().length') == 10 and 'Less than I thought.' in txt(qs.nth(0)))
            ok('E9. answers are private records as well', all(r['archived'] is True and r['title'] == 'Reflection' for r in words(pg) if r['kind'] == 'sober-answer') and L(pg, "L.search('switch off').length + L.search('clear head').length") == 0)
            shot(pg, '07-why-answered')

            # ── F. reading it back ────────────────────────────────────────────
            cards = L(pg, 'L.whyCards()')
            ok('F1. "read it back" is her reasons, then her latest answer to each question she has answered', len(cards) == 6 and [c['label'] for c in cards[4:]] == ['What do I think alcohol gives me?', 'What are my goals here?'] and cards[4]['text'] == 'Less than I thought.', [c['label'] for c in cards])
            pg.locator('[data-sober="whys"]').get_by_role('button', name='Read it back').click(); pg.wait_for_timeout(300); rd = pg.get_by_role('dialog')
            ok('F2. it opens on her first reason, large, one at a time', 'I want to wake up clear every morning' in txt(rd.locator('[data-sober="reader"]')) and '1 of 6' in txt(rd))
            shot(pg, '08-reader')
            for _ in range(5): rd.get_by_role('button', name='Next').click(); pg.wait_for_timeout(120)
            ok('F3. it steps through to her last answer and then offers the journal', '6 of 6' in txt(rd) and 'A full year' in txt(rd) and rd.get_by_role('button', name='Write how I feel').count() == 1 and 'You wrote this on' in txt(rd))
            rd.get_by_role('button', name='Write how I feel').click(); pg.wait_for_timeout(350)
            ok('F4. "Write how I feel" lands on the journal', L(pg, 'location.hash') == '#/sober/journal' and pg.get_by_role('dialog').count() == 0)
            go(pg, '/sober'); strip = pg.locator('[data-sober="why-strip"]'); today_why = L(pg, 'L.whyOfDay().text')
            ok('F5. the tracker now leads with one of her reasons, a different one each day in turn', today_why in txt(strip) and strip.get_by_role('button', name='Read all 4').count() == 1 and len({L(pg, f"L.whyOfDay(L.addDays(L.today(), {k})).id") for k in range(4)}) == 4, txt(strip)[:80])
            pg.locator('[data-sober="pause"]').click(); pg.wait_for_timeout(300)
            ok('F6. "Thinking about a drink?" opens her own words before anything is reset', 'Before you decide' in txt(pg.get_by_role('dialog')) and L(pg, "L.soberStats(L.soberHabit()).today") == 'af' and pg.locator('[data-sober="reader"]').count() == 1)
            pg.keyboard.press('Escape'); pg.wait_for_timeout(200); shot(pg, '09-tracker')
            go(pg, '/today'); card = pg.locator('[data-sober="today-card"]')
            ok('F7. none of her words are on Today', card.count() == 1 and not any(x in pg.locator('main').inner_text() for x in ['wake up clear', 'bottle shop', 'Less than I thought', 'Craving']))
            go(pg, '/personal'); pg.get_by_role('tab', name='Habits').click(); pg.wait_for_timeout(250)
            ok('F8. none of these records show in the habit list, Notes or Reviews, and the review counts the alcohol-free days (4)', not any(x in pg.locator('main').inner_text() for x in ['Journal entry', 'Reason', 'Reflection']) and L(pg, "L.list('notes').length") == 0 and L(pg, "L.periodSummary(L.addDays(L.today(), -6), L.today()).habits.map((x) => [x.h.title, x.n])") == [['Alcohol-free', 4]])
            ok('F9. no page errors on the wide screen', not pg.errors, pg.errors[:2]); ctx.close()

            # ── G. phone ──────────────────────────────────────────────────────
            ctx, pg = new_page(br, mobile=True); start(pg)
            L(pg, "(L.addWhys('I want to wake up clear every morning\\nTo be proud of myself'), L.addEntry({ text: 'Long day. Wanted a wine at five. Made tea and sat outside until it passed.', feelings: ['Craving', 'Tired', 'Proud'] }), L.addAnswer(L.questions()[0], 'A way to switch off.'), 1)"); pg.wait_for_timeout(300)
            ok('G1. phone tracker: nothing runs off the side', wide(pg) and pg.locator('[data-sober="why-strip"]').count() == 1); shot(pg, '10-phone-tracker')
            pg.get_by_role('tab', name='Journal').click(); pg.wait_for_timeout(350); comp = pg.locator('[data-sober="composer"]').first
            sizes = pg.evaluate("[...document.querySelectorAll('[data-sober=\"composer\"] button')].map((b) => Math.round(b.getBoundingClientRect().height))")
            ok('G2. phone journal fits, and every feeling and button is at least 40px tall to tap', wide(pg) and min(sizes) >= 40, f'smallest {min(sizes)}px of {len(sizes)}'); shot(pg, '11-phone-journal')
            comp.get_by_role('button', name='Calm', exact=True).tap(); comp.get_by_label('Journal entry').fill('Better tonight.'); comp.get_by_role('button', name='Save entry').tap(); pg.wait_for_timeout(300)
            ok('G3. an entry can be written on the phone', len(L(pg, 'L.journal()')) == 2 and L(pg, 'L.journal()[0].feelings') == ['Calm'])
            fs = pg.evaluate("[...document.querySelectorAll('[data-sober=\"composer\"] textarea, [data-sober=\"composer\"] input')].map((e) => parseFloat(getComputedStyle(e).fontSize))")
            ok('G4. every field is 16px or more, so iPhone does not zoom the page when typing', min(fs) >= 16, fs)
            pg.evaluate("document.querySelector('main .scroll').scrollTo(0, 99999)"); pg.wait_for_timeout(200); shot(pg, '12-phone-journal-list')
            pg.evaluate("document.querySelector('main .scroll').scrollTo(0, 0)"); pg.get_by_role('tab', name='My why').click(); pg.wait_for_timeout(350)
            fs = pg.evaluate("[...document.querySelectorAll('[data-sober=\"why-tab\"] textarea, [data-sober=\"why-tab\"] input')].map((e) => parseFloat(getComputedStyle(e).fontSize))")
            ok('G5. phone My why fits and its fields are 16px or more', wide(pg) and min(fs) >= 16, min(fs)); shot(pg, '13-phone-why')
            pg.locator('[data-sober="whys"]').get_by_role('button', name='Read it back').tap(); pg.wait_for_timeout(350); rd = pg.get_by_role('dialog'); box = rd.bounding_box()
            ok('G6. on the phone, reading it back fills the screen', box['height'] >= 900 and '1 of 3' in txt(rd), box); shot(pg, '14-phone-reader')
            ok('G7. no page errors on the phone', not pg.errors, pg.errors[:2]); ctx.close()
        except Exception:
            traceback.print_exc(); ok('the run completed', False, 'stopped early')
        finally: br.close()
    bad = [r for r in results if not r[1]]; print(f"\n{len(results) - len(bad)} of {len(results)} checks passed"); sys.exit(1 if bad else 0)
main()
