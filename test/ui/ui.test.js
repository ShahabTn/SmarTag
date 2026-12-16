// node test/ui/ui.test.js — clicks through the UI in Chromium with the pretend API.
const { chromium } = require('playwright');
const path = require('path');
const assert = require('assert');


(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/kimg|ERR_UNKNOWN_URL_SCHEME|Failed to load resource/.test(m.text()) && errors.push(m.text()));
  await page.goto('file://' + path.join(__dirname, 'harness.html'));
  const shots = process.env.SHOTS || '/tmp';
  const tab = async (name) => {
    await page.click(`.stab[data-tab=${name}]`);
    await page.waitForSelector(`.stab.on[data-tab=${name}]`);
  };
  // open a session the way a person does: unfold its group if needed, then click it
  // the lock, the layout buttons and + New / Edit sit in a card that the tag symbol opens
  // the three filters sit behind one symbol in the bottom row
  // the ★ / ? / ◌ views and the start page are reached through the search pop-up
  const JUMP = { 'open-star': 'Important', 'open-ask': 'Questions', 'open-untagged': 'Untagged', 'filt-all': 'Start page' };
  const jumpRow = (action) => `.jp-row:not(.is-q):has(.jp-t:text-is("${JUMP[action]}"))`;
  const openJump = async (text) => {
    if (!(await page.locator('#jumpInput').count())) await page.keyboard.press('Control+k');
    await page.waitForSelector('#jumpInput');
    await page.fill('#jumpInput', text);
  };
  const filt = async (action) => {
    await openJump(JUMP[action]);
    await page.click(jumpRow(action));
    await page.waitForSelector('#jumpInput', { state: 'detached' });
  };
  const filtText = async (action) => {
    await openJump(JUMP[action]);
    const s = await page.textContent(jumpRow(action));
    await page.keyboard.press('Escape');
    await page.waitForTimeout(80);
    return s;
  };
  const search = async (text) => {
    if (!(await page.locator('#jumpInput').count())) await page.keyboard.press('Control+k');
    await page.waitForSelector('#jumpInput');
    await page.fill('#jumpInput', text);
    await page.keyboard.press('Enter');
    await page.waitForSelector('#jumpInput', { state: 'detached' });
  };
  const tools = async () => {
    if (!(await page.locator('.tools-pop').count())) await page.click('.tools-btn');
    await page.waitForSelector('.tools-pop');
  };
  const openSession = async (name) => {
    if (!(await page.locator(`.side .nav.sess[title^="${name}"]`).count())) {
      const heads = page.locator('.side .ghead:not(.gopen)');
      for (let i = 0; i < (await heads.count()); i++) {
        await heads.nth(i).click();
        if (await page.locator(`.side .nav.sess[title^="${name}"]`).count()) break;
        await heads.nth(i).click();
      }
    }
    await page.click(`.side .nav.sess[title^="${name}"]`);
  };


  // --- setup ---
  await page.fill('#tokenInput', 'BAD');
  await page.click('[data-action=setup-connect]');
  await page.waitForSelector('.err');
  assert.match(await page.textContent('.err'), /refused/);
  await page.fill('#tokenInput', 'GOOD');
  await page.keyboard.press('Enter');
  await page.click('[data-action=setup-drive]');
  await page.click('.dirs button:has-text("My folder")');
  await page.click('.dirs button:has-text("01_Pictures (1-30)")');
  await page.waitForSelector('.dirs button:has-text("02_260105")');
  await page.click('.dirs button:has-text("01_260103")');
  await page.waitForSelector('text=looks like');
  await page.click('.crumbs button:has-text("01_Pictures (1-30)")');
  await page.waitForSelector('.dirs button:has-text("02_260105")');
  await page.screenshot({ path: shots + '/1-setup-folder.png' });
  await page.click('[data-action=setup-save]');
  // the app opens on the start page: nothing open, one tile per session
  await page.waitForSelector('.home .stile');
  assert.strictEqual(await page.locator('.home .stile').count(), 8);
  assert.strictEqual(await page.locator('.side .nav.sess.on').count(), 0, 'no session open');
  await page.screenshot({ path: shots + '/0-start-page.png' });
  // plain dark start page, and back
  await page.click('[data-action=home-tiles]');
  await page.waitForSelector('.home.plain');
  assert.strictEqual(await page.locator('.stile').count(), 0);
  await page.screenshot({ path: shots + '/0-start-plain.png' });
  await page.click('[data-action=home-tiles]');
  await page.waitForSelector('.home .stile');
  await page.click('.top .btn.primary[data-action=open-session]'); // ▶ Continue
  await page.waitForSelector('.card');
  assert.strictEqual(await page.locator('.side .nav.sess.on').count(), 1);
  // free space on the left = back to the start page
  const sideB = await page.locator('.side-scroll').boundingBox();
  await page.mouse.click(sideB.x + sideB.width / 2, sideB.y + sideB.height - 20);
  await page.waitForSelector('.home .stile');
  await page.click('.side .brand', { position: { x: 30, y: 30 } });
  await page.waitForSelector('.home .stile');
  await page.click('.home .stile:has-text("07_260530")');
  await page.waitForSelector('.card');
  // every shortcut in one list
  await page.keyboard.press('?');
  await page.waitForSelector('.keys-pop');
  assert.strictEqual(await page.locator('.keys-pop kbd:text-is("Shift + 0")').count(), 1, 'Shift+0 = 1×');
  assert.strictEqual(await page.locator('.keys-pop kbd:has-text("Shift + 1")').count(), 0, 'only one shortcut for 1×');
  await page.screenshot({ path: shots + '/0-shortcuts.png' });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.keys-pop'));
  // the gold name SmarTag opens the shortcuts; the space beside it does not
  const nameBox = await page.locator('.side .brand-txt b[data-action=keys-open]').boundingBox();
  const brandBox = await page.locator('.side .brand').boundingBox();
  assert.ok(nameBox.x + nameBox.width < brandBox.x + brandBox.width - 20, 'the name is only as wide as its text');
  await page.mouse.click(brandBox.x + brandBox.width - 8, nameBox.y + nameBox.height / 2);
  await page.waitForTimeout(250);
  assert.strictEqual(await page.locator('.keys-pop').count(), 0, 'beside the name opens nothing');
  await page.click('.side .brand-txt b');
  await page.waitForSelector('.keys-pop');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.keys-pop'));
  // Notes goes there and back
  await page.click('.home .stile:has-text("07_260530")').catch(() => {});
  await page.waitForSelector('.card');
  await page.click('[data-action=open-notes]');
  await page.waitForSelector('.notes-page, .snote-hit, h1:text-is("All notes")');
  await page.click('[data-action=open-notes]');
  await page.waitForSelector('.card');
  const saved = await page.evaluate(() => window.__calls.find((c) => c[0] === 'save')[1]);
  assert.deepStrictEqual(saved, { driveId: '7', driveName: 'Shahab kDrive', rootId: 100, rootPath: 'My folder / 01_Pictures (1-30)', mode: 'replace' });

  // no wall of tag buttons: the themes above the pictures do the tagging
  assert.strictEqual(await page.locator('.toolbar .tb').count(), 0, 'no wall of tag buttons any more');
  assert.strictEqual(await page.locator('[data-action=toggle-bar]').count(), 0, 'and no show/hide button for it');
  await openSession('07_260530');
  assert.match(await page.textContent('h1'), /07_260530/);

  // the themes above the pictures tag what is selected, and + theme opens the picker
  await page.locator('.card .thumb').nth(0).click();
  await page.waitForSelector('.chips .chip-btn');
  const chipName = (await page.textContent('.chips .chip-btn')).trim().split(' ')[0];
  await page.click('.chips .chip-btn[data-action=chip-theme]');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'setTheme'));
  assert.ok(chipName.length, `clicking the theme ${chipName} tags the selection`);
  assert.strictEqual(await page.locator('.chip-more').count(), 0, 'no + theme chip at the end');
  await page.keyboard.press('t');
  await page.waitForSelector('#pickerInput');
  await page.keyboard.press('Escape');
  // put it back the way it was
  await page.click('[data-action=undo]');
  await page.click('[data-action=undo-yes]').catch(() => {});
  await page.waitForTimeout(300);
  await page.click('[data-action=clear-sel]').catch(() => {});
  await page.evaluate(() => (window.__calls.length = 0));
  await page.waitForTimeout(200);

  // ★ important: the i key, the count on the folder, its own row on the left
  await page.locator('.card .thumb').nth(0).click();
  await page.keyboard.press('i');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'setStar'));
  await page.waitForSelector('.card .starb.on');
  assert.notStrictEqual((await filtText('open-star')).replace(/\D/g, ''), '0', 'the search pop-up counts the important ones');
  assert.ok(await page.locator('.side .nav.sess .st-star').count(), 'the folder shows how many are important');
  await filt('open-star');
  await page.waitForSelector('h1:has-text("Important")');
  assert.strictEqual(await page.locator('.card').count(), 1, 'only the important one is listed');
  await page.click('.card .starb.on');
  await page.waitForTimeout(400);
  assert.strictEqual((await filtText('open-star')).replace(/\D/g, ''), '0', 'unmarking brings the count back to 0');
  // inside a session: a yellow ★ chip before the tags, and ★ Important in the topics row filters
  await openSession('07_260530');
  await page.locator('.card .thumb').nth(1).click();
  await page.keyboard.press('i');
  await page.waitForSelector('.chip-star-on');
  await page.keyboard.press('Escape'); // clear the selection
  await page.waitForTimeout(250);
  await page.locator('.card .thumb').nth(3).click();
  await page.keyboard.press('i');
  await page.waitForFunction(() => document.querySelectorAll('.chip-star-on').length === 2);
  assert.strictEqual(await page.locator('.card .chip-star-on').count(), 2, 'a star chip on each important picture');
  const firstChip = await page.$eval('.card:has(.chip-star-on) .chips .chip', (e) => e.className);
  assert.ok(/chip-star-on/.test(firstChip), 'the star comes before the tags');
  assert.ok(await page.locator('.chips .chip-star').count(), 'the topics row starts with ★ Important');
  const all9 = await page.locator('.card').count();
  await page.click('[data-action=only-star]');
  await page.waitForTimeout(200);
  assert.strictEqual(await page.locator('.card').count(), 2, 'only the important ones are shown');
  await page.click('[data-action=only-star]');
  await page.waitForTimeout(200);
  assert.strictEqual(await page.locator('.card').count(), all9, 'and all again');
  // ? question: the q key, its own blue mark, its own row on the left and its own filter
  await page.keyboard.press('Escape'); // a click adds to the selection, so start empty
  await page.waitForTimeout(250);
  await page.locator('.card .thumb').nth(2).click();
  await page.keyboard.press('q');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'setAsk'));
  await page.waitForSelector('.card .askb.on');
  await page.waitForSelector('.card .chip-ask-on');
  assert.notStrictEqual((await filtText('open-ask')).replace(/\D/g, ''), '0', 'the search pop-up counts the questions');
  assert.ok(await page.locator('.chips .chip-ask').count(), 'the topics row offers ? Questions');
  await page.screenshot({ path: shots + '/45-question.png', clip: { x: 0, y: 0, width: 1440, height: 560 } });
  await page.click('[data-action=only-ask]');
  await page.waitForTimeout(200);
  assert.strictEqual(await page.locator('.card').count(), 1, 'only the question is shown');
  await page.click('[data-action=only-ask]');
  await page.waitForTimeout(200);
  assert.strictEqual(await page.locator('.card').count(), all9, 'and all again');
  await filt('open-ask');
  await page.waitForSelector('h1:has-text("Questions")');
  assert.strictEqual(await page.locator('.card').count(), 1, 'the ? page lists it');
  assert.ok(await page.locator('.card .starb').count(), 'a picture can be important and a question at the same time');
  await page.click('.card .askb.on');
  await page.waitForTimeout(400);
  assert.strictEqual((await filtText('open-ask')).replace(/\D/g, ''), '0', 'unmarking brings the ? count back to 0');
  await openSession('07_260530');
  // unmark them so the rest of the run is as before
  await page.locator('.card .starb.on').nth(0).click();
  await page.waitForTimeout(300);
  await page.locator('.card .starb.on').nth(0).click();
  await page.waitForTimeout(300);
  await page.click('.side .brand', { position: { x: 30, y: 30 } });
  await page.waitForTimeout(250);
  // a folder of videos looks different from a folder of pictures
  assert.ok(await page.locator('.stile.st-vid').count(), 'a video folder has its own colour');
  assert.ok(await page.locator('.side .nav.sess.is-vid').count(), 'and so does its row on the left');
  const vbar = await page.$eval('.stile.st-vid', (e) => getComputedStyle(e).borderLeftWidth);
  assert.strictEqual(vbar, '5px', 'a blue bar on the left of the tile');
  assert.ok(await page.locator('.stile.st-vid .st-play').count(), 'and a play icon before the name');
  await openSession('07_260530');
  await page.evaluate(() => (window.__calls.length = 0));

  // Dark / Light / Paper: three small buttons in Settings
  await page.click('[data-action=open-settings]');
  await page.waitForSelector('[data-action=set-look]');
  assert.strictEqual(await page.locator('[data-action=set-look]').count(), 3, 'dark, light and paper');
  assert.strictEqual(await page.getAttribute('html', 'data-look'), 'dark');
  await page.click('[data-action=set-look][data-look=light]');
  assert.strictEqual(await page.getAttribute('html', 'data-look'), 'light');
  await page.screenshot({ path: shots + '/41-light.png' });
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('look')), 'light', 'it is remembered');
  await page.click('[data-action=set-look][data-look=paper]');
  assert.strictEqual(await page.getAttribute('html', 'data-look'), 'paper');
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.body).backgroundColor), 'rgb(243, 239, 230)', 'paper is the cream #F3EFE6');
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.body).color), 'rgb(31, 27, 22)', 'with ink #1F1B16');
  await page.screenshot({ path: shots + '/55-paper-settings.png' });
  await page.click('[data-action=set-look][data-look=dark]');
  assert.strictEqual(await page.getAttribute('html', 'data-look'), 'dark');
  await openSession('07_260530');

  // paper look on the main pages (screenshots only, plus a contrast check on the cards)
  await page.evaluate(() => { localStorage.setItem('look', 'paper'); document.documentElement.setAttribute('data-look', 'paper'); });
  await page.click('.side .brand', { position: { x: 30, y: 30 } });
  await page.waitForTimeout(250);
  await page.screenshot({ path: shots + '/56-paper-home.png' });
  await openSession('01_260103');
  await page.waitForTimeout(300);
  await page.screenshot({ path: shots + '/57-paper-session.png' });
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.jump');
  await page.screenshot({ path: shots + '/58-paper-search.png' });
  await page.keyboard.press('Escape');
  await page.locator('.card .fname').first().click();
  await page.waitForSelector('.viewer');
  await page.waitForTimeout(250);
  await page.screenshot({ path: shots + '/59-paper-viewer.png' });
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.evaluate(() => { localStorage.setItem('look', 'dark'); document.documentElement.setAttribute('data-look', 'dark'); });
  await openSession('07_260530');

  // --- select + tag with keyboard ---
  const cards = page.locator('.card .thumb');
  await cards.nth(0).click();
  await cards.nth(3).click({ modifiers: ['Shift'] });
  assert.strictEqual(await page.locator('.card.sel').count(), 4);
  await page.keyboard.press('2'); // PSP
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'setTheme'));
  await page.waitForFunction(() => !document.getElementById('brandLogo') || !document.getElementById('brandLogo').classList.contains('st-busy'));
  const call = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').pop());
  assert.strictEqual(call[1], 3);
  assert.strictEqual(call[3], true);
  assert.strictEqual(call[2].length, 3, 'only pictures missing PSP are sent');
  await page.screenshot({ path: shots + '/2-session-tagged.png' });
  // pressing again removes it from all four
  await page.keyboard.press('2');
  await page.waitForFunction(() => window.__calls.filter((c) => c[0] === 'setTheme').length === 2);
  const call2 = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').pop());
  assert.strictEqual(call2[3], false);
  assert.strictEqual(call2[2].length, 4);
  await page.waitForFunction(() => !document.getElementById('brandLogo') || !document.getElementById('brandLogo').classList.contains('st-busy'));
  await page.keyboard.press('2');
  await page.waitForFunction(() => window.__calls.filter((c) => c[0] === 'setTheme').length === 3);
  await page.waitForFunction(() => !document.getElementById('brandLogo') || !document.getElementById('brandLogo').classList.contains('st-busy'));
  await page.keyboard.press('Escape');
  assert.strictEqual(await page.locator('.card.sel').count(), 0);

  // --- search by theme across sessions ---
  assert.strictEqual(await page.locator('#search').count(), 0, 'the old search bar is gone');
  await search('psp');
  await page.waitForSelector('.group-head');
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.card .fname')].every((el) => el.querySelector('small') && el.querySelector('small').textContent.trim().length > 2)), 'in a theme list every card names its folder');
  await page.locator('.card').first().screenshot({ path: shots + '/54-card-folder.png' });
  assert.match(await page.textContent('h1'), /PSP/);
  const groups = await page.locator('.group-head').count();
  assert.ok(groups >= 2, 'PSP pictures from several sessions');
  assert.strictEqual(await page.locator('#jumpInput').count(), 0, 'pop-up closes after Enter');
  await page.screenshot({ path: shots + '/3-search-psp.png' });

  // combine themes
  await search('psp + smt');
  await page.waitForTimeout(50);
  assert.match(await page.textContent('h1'), /PSP.*SMT/);

  // --- viewer ---
  await search('psp');
  await page.locator('.card .fname').first().click();
  await page.waitForSelector('.viewer');
  assert.match(await page.textContent('.v-top'), /1 of/);
  await page.keyboard.press('ArrowRight');
  assert.match(await page.textContent('.v-top'), /2 of/);
  await page.keyboard.press('1'); // SMT on this picture
  await page.waitForFunction(() => window.__calls.filter((c) => c[0] === 'setTheme').length === 4);
  await page.waitForSelector('.v-side .tb:not([disabled])');
  // in the viewer the chips read A-Z, and each badge still shows that theme's own number
  // the panel: tags on this picture (big), takeaway line, find a tag, all tags (folded), notes
  assert.ok(await page.locator('.v-side .tbfind').count(), 'the find box is there');
  assert.ok(await page.locator('.v-side .v-applied .tb.big').count() >= 1, 'the tags on this picture are shown large at the top');
  assert.ok(await page.locator('.v-side #takeBox').count(), 'the takeaway line is there');
  assert.ok(await page.locator('.v-side #noteBox').count(), 'and the notes box stays');
  assert.strictEqual(await page.locator('.v-side .v-themes:not(.v-find)').count(), 0, 'the full tag list is folded away at first');
  assert.ok(await page.locator('.v-find .tb').count() <= 8, 'a short row of your usual tags');
  await page.click('[data-action="toggle-alltags"]');
  await page.waitForSelector('.v-themes:not(.v-find) .tb');
  const allTb = await page.locator('.v-themes:not(.v-find) .tb').count();
  assert.ok(allTb >= 3, 'All tags opens the whole list');
  await page.fill('.v-side .tbfind', 'smt');
  await page.waitForTimeout(150);
  const someTb = await page.locator('.v-find .tb').count();
  assert.ok(someTb > 0 && someTb < allTb, 'typing narrows the tags down');
  assert.ok((await page.textContent('.v-find')).toLowerCase().includes('smt'), 'and keeps the ones that match');
  await page.click('.tbfind-x');
  await page.waitForTimeout(150);
  assert.match(await page.textContent('.v-side'), /Your usual/, 'the x brings the usual row back');
  await page.fill('.v-side .tbfind', 'fvg');
  await page.waitForTimeout(120);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  assert.strictEqual(await page.inputValue('.v-side .tbfind'), '', 'Escape empties the box');
  assert.ok(await page.locator('.viewer').count(), 'and leaves the picture open');
  // Enter puts the tag on the picture, empties the box and keeps the cursor there for the next tag
  const smtOn = () => page.evaluate(() => { const b = [...document.querySelectorAll('.v-applied .tb, .v-themes:not(.v-find) .tb')].find((x) => /smt/i.test(x.textContent)); return !!b && /background/.test(b.getAttribute('style') || ''); });
  const smtBefore = await smtOn();
  await page.focus('.v-side .tbfind');
  await page.fill('.v-side .tbfind', 'smt');
  await page.keyboard.press('Enter');
  await page.waitForFunction(() => document.getElementById('tbFind') && document.getElementById('tbFind').value === '');
  await page.waitForTimeout(200);
  assert.notStrictEqual(await smtOn(), smtBefore, 'Enter applied (or removed) the tag');
  assert.ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'tbFind'), 'the cursor stays in the box');
  assert.ok(await page.locator('.viewer').count(), 'and the picture stays open');
  await page.fill('.v-side .tbfind', 'smt');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(250);
  assert.strictEqual(await smtOn(), smtBefore, 'a second Enter on the same tag takes it off again');
  // the takeaway line: saved after a short pause, kept, shown on the card, found by search
  await page.fill('#takeBox', 'FVG failed with PSP, SMT worked');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'setTake' && /SMT worked/.test(c[2])));
  await page.waitForTimeout(150);
  assert.strictEqual(await page.inputValue('#takeBox'), 'FVG failed with PSP, SMT worked', 'the takeaway stays in the box after saving');
  await page.screenshot({ path: shots + '/61-viewer-panel.png' });
  // one scale in the panel: only 10 (badges), 11 (headings) and 13 px text; chips all the same height; the two boxes alike
  const scale = await page.evaluate(() => {
    const sizes = {};
    document.querySelectorAll('.v-side *').forEach((el) => {
      if (!el.childNodes.length || ![...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim())) return;
      const fs = getComputedStyle(el).fontSize;
      (sizes[fs] = sizes[fs] || []).push(el.className || el.tagName);
    });
    const h = (sel) => [...new Set([...document.querySelectorAll(sel)].map((e) => Math.round(e.getBoundingClientRect().height)))];
    return { sizes, chipH: h('.v-side .tb'), boxH: [...h('#takeBox'), ...h('#tbFind')] };
  });
  const bad = Object.keys(scale.sizes).filter((k) => !['10px', '11px', '13px'].includes(k));
  assert.deepStrictEqual(bad, [], 'panel text sizes: ' + JSON.stringify(scale.sizes));
  assert.strictEqual(scale.chipH.length, 1, 'all chips the same height: ' + scale.chipH);
  assert.strictEqual(new Set(scale.boxH).size, 1, 'takeaway and find boxes the same height: ' + scale.boxH);
  // related pictures: link another picture (search), jump to it, come back; a picture from the Mac
  const here = await page.textContent('.v-top .t');
  await page.click('[data-action="link-open"]');
  await page.waitForSelector('#lpInput');
  await page.fill('#lpLabel', 'same setup');
  await page.fill('#lpInput', '0');
  await page.waitForSelector('.lp-row');
  const target = (await page.textContent('.lp-row .rel-n')).trim();
  await page.keyboard.press('Enter');
  await page.waitForSelector('.rel-row');
  assert.match(await page.textContent('.rel-list'), new RegExp(target.replace('.', '\\.')), 'the linked picture is listed');
  assert.match(await page.textContent('.rel-list'), /same setup/, 'with its label');
  await page.click('.rel-go');
  await page.waitForFunction((n) => document.querySelector('.v-top .t').textContent.trim() === n, target);
  assert.ok(await page.locator('[data-action="viewer-back"]').count(), 'a Back button after the jump');
  assert.match(await page.textContent('.rel-list'), new RegExp(here.trim().replace('.', '\\.')), 'and the connection shows on the other picture too');
  await page.click('[data-action="viewer-back"]');
  await page.waitForFunction((n) => document.querySelector('.v-top .t').textContent.trim() === n, here.trim());
  await page.click('[data-action="att-ask"]');
  await page.click('[data-mode="copy"]');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'addAtt' && c[2] === 'copy'));
  await page.waitForFunction(() => document.querySelectorAll('.rel-row').length >= 2);
  await page.screenshot({ path: shots + '/63-related.png' });
  await page.click('[data-action="att-del"]');
  await page.click('[data-action="link-del"]');
  await page.waitForFunction(() => !document.querySelector('.rel-row'));
  // browse the folders to find the picture to link
  await page.click('[data-action="link-open"]');
  await page.waitForSelector('[data-action="lp-folder"]');
  assert.ok((await page.locator('[data-action="lp-folder"]').count()) >= 2, 'the folders are listed when nothing is typed');
  await page.click('[data-action="lp-folder"] >> nth=0');
  await page.waitForSelector('.lp-cell');
  assert.ok(await page.locator('[data-action="lp-up"]').count(), 'a way back to all folders');
  await page.click('[data-action="lp-up"]');
  await page.waitForSelector('[data-action="lp-folder"]');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.lp-cell');
  await page.screenshot({ path: shots + '/64-link-browse.png' });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.rel-row');
  await page.click('[data-action="link-del"]');
  await page.waitForFunction(() => !document.querySelector('.rel-row'));
  await page.keyboard.press('Enter');
  assert.ok(await page.locator('.viewer').count(), 'Enter in the takeaway line does not close the picture');
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  await page.keyboard.press('Escape');
  await page.waitForSelector('.card .take-line');
  assert.match(await page.textContent('.card .take-line'), /SMT worked/, 'the card shows the takeaway');
  await page.locator('.card .fname').first().click();
  await page.waitForSelector('.viewer');
  const tbs = await page.evaluate(() => [...document.querySelectorAll('.v-themes.tb-chips:not(.v-find) .tb')].map((b) => [b.querySelector('.k').textContent.trim(), b.textContent.replace(/^\s*\d+\s*/, '').trim()]));
  if (tbs.length) {
    const vNames = tbs.map((x) => x[1]);
    assert.deepStrictEqual(vNames, vNames.slice().sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true })), 'viewer chips are A to Z');
    assert.notDeepStrictEqual(tbs.map((x) => x[0]), tbs.map((_, i) => String(i + 1)), 'the badges are the real numbers, not 1,2,3 down the list');
  }
  // Persian letters come out in Vazirmatn, in the notes box and in the page text
  await page.evaluate(async () => {
    const d = document.createElement('div');
    d.id = 'fontProbe';
    d.style.cssText = 'position:fixed;left:20px;top:20px;z-index:99999;background:#1a1b1e;padding:10px;width:360px';
    d.innerHTML = '<textarea id="fpT" style="width:340px;height:70px">عدم ایجاد افیوجی در - مانند اسامتی فیل ۱۲۳ ABC abc</textarea><p id="fpP" style="margin:8px 0 0;color:#e8e9eb">یادداشت‌های شما · Notes</p>';
    document.body.appendChild(d);
    await document.fonts.load('14px Vazirmatn', 'م');
  });
  assert.ok(await page.evaluate(() => document.fonts.check('14px Vazirmatn', 'م')), 'Vazirmatn is loaded');
  assert.ok(await page.evaluate(() => /Vazirmatn/.test(getComputedStyle(document.getElementById('fpT')).fontFamily) && /Vazirmatn/.test(getComputedStyle(document.getElementById('fpP')).fontFamily)), 'the notes box and the page text both list Vazirmatn');
  await page.locator('#fontProbe').screenshot({ path: shots + '/60-persian-font.png' });
  await page.evaluate(() => document.getElementById('fontProbe').remove());
  await page.screenshot({ path: shots + '/4-viewer.png' });
  await page.keyboard.press('Escape'); // the cursor is still in the find box: this first Escape leaves it
  await page.waitForTimeout(100);
  await page.keyboard.press('Escape');
  assert.strictEqual(await page.locator('.viewer').count(), 0);

  // --- manage themes ---
  await tools();
  await page.click('[data-action=open-manage]');
  assert.strictEqual(await page.locator('.panel:not(.pal-ed) .sw').count(), 15, '15 theme colours');
  const lay = await page.evaluate(() => { const a = document.querySelector('.mg-list').getBoundingClientRect(); const b = document.querySelector('.mg-side').getBoundingClientRect(); return { listX: a.x, sideX: b.x, listR: a.right }; });
  assert.ok(lay.sideX >= lay.listR, 'new theme + colours sit on the right of the list');
  const cols = await page.evaluate(() => getComputedStyle(document.querySelector('.tgrid')).gridTemplateColumns.split(' ').length);
  assert.strictEqual(cols, 3, 'three theme columns');
  await page.fill('#newName', 'FVG');
  await page.click('[data-action=add-theme]');
  await page.waitForSelector('.nav:has-text("FVG")');
  await page.fill('#newName', 'fvg');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.err');
  assert.match(await page.textContent('.panel .err'), /already exists/);
  // rename SMT
  const smt = page.locator('input.rename[value="SMT"]');
  await smt.fill('SMT divergence');
  await smt.press('Enter');
  await page.waitForSelector('.nav:has-text("SMT divergence")');
  // hide / show a theme (app only)
  await page.locator('.theme-row:has(input[value="PSP"])').hover();
  await page.locator('.theme-row:has(input[value="PSP"]) [data-action=toggle-vis]').click();
  await page.waitForFunction(() => ![...document.querySelectorAll('.side .nav')].some((n) => n.textContent.includes('PSP')));
  await page.locator('.theme-row:has(input[value="PSP"])').hover();
  await page.locator('.theme-row:has(input[value="PSP"]) [data-action=toggle-vis]').click();
  await page.waitForSelector('.nav:has-text("PSP")');
  // colours: change a theme colour from the palette, hide one, add my own
  await page.locator('.theme-row:has(input[value="SMT divergence"]) [data-action=pick-color]').click();
  await page.locator('.tc-pick .sw').nth(3).click();
  await page.waitForFunction(() => !document.querySelector('.tc-pick'));
  await page.locator('details.pal-ed summary').click();
  await page.locator('.pal-ed .swx-x').first().click();
  await page.waitForFunction(() => document.querySelectorAll('.pal-ed .swx').length === 14);
  assert.strictEqual(await page.locator('.pal-ed .sw.dim').count(), 1, 'hidden colour can be brought back');
  await page.fill('#palHex', '#d4a017');
  await page.click('[data-action=add-color]');
  await page.waitForFunction(() => document.querySelectorAll('.pal-ed .swx').length === 15);
  await page.fill('#palHex', 'zzz');
  await page.click('[data-action=add-color]');
  await page.waitForSelector('.pal-ed .err');
  await page.locator('.pal-ed .sw.dim').click();
  await page.waitForFunction(() => document.querySelectorAll('.pal-ed .swx').length === 16);
  const pcalls = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setPalette'));
  assert.ok(pcalls.length >= 3, 'palette saved');
  // delete with confirm
  await page.locator('.theme-row:has(input[value="FVG"])').hover();
  await page.locator('.theme-row:has(input[value="FVG"]) [data-action=delete-ask]').click();
  await page.waitForSelector('.tc-ask');
  await page.mouse.move(5, 5);
  await page.screenshot({ path: shots + '/5-manage.png' });
  await page.click('[data-action=delete-yes]');
  await page.waitForFunction(() => !document.querySelector('.side').textContent.includes('FVG'));

  // --- many themes: two-digit keys and find-by-name ---
  await tools();
  await page.click('[data-action=open-manage]');
  for (let k = 4; k <= 13; k++) {
    await page.fill('#newName', 'Theme ' + k);
    await page.keyboard.press('Enter');
    await page.waitForSelector(`.nav:has-text("Theme ${k}")`);
  }
  await openSession('03_260216');
  await page.locator('.card .thumb').nth(0).click();
  const ids = await page.evaluate(() => {
    const m = {};
    document.querySelectorAll('.side .nav[data-action=open-theme]').forEach((n) => (m[n.querySelector('.grow').textContent.trim()] = Number(n.dataset.id)));
    return m;
  });
  // two-column buttons count top to bottom, then continue in the next column
  await tools();
  await page.click('.side [data-action=set-layout][data-layout=cols]');
  const pos = await page.evaluate(() => [...document.querySelectorAll('.side-themes .nav')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
  assert.ok(pos.length >= 8);
  assert.strictEqual(pos[1][0], pos[0][0], 'theme 2 is under theme 1');
  assert.ok(pos[1][1] > pos[0][1]);
  const half = Math.ceil(pos.length / 2);
  assert.ok(pos[half][0] > pos[0][0] && pos[half][1] === pos[0][1], 'next column starts at the top');
  await tools();
  await page.click('.side [data-action=set-layout][data-layout=chips]');
  // chips read A-Z, and every theme keeps the number it already had
  assert.strictEqual(await page.locator('.tbfind').count(), 0, 'no find box in the left column');
  const names = await page.evaluate(() => [...document.querySelectorAll('.side-themes .nav .grow')].map((e) => e.textContent.trim()));
  const sorted = names.slice().sort((a, b) => a.localeCompare(b, undefined, { sensitivity: 'base', numeric: true }));
  assert.deepStrictEqual(names, sorted, 'the chips layout lists the themes A to Z');
  await tools();
  await page.click('.side [data-action=set-layout][data-layout=cols]');
  const colNames = await page.evaluate(() => [...document.querySelectorAll('.side-themes .nav .grow')].map((e) => e.textContent.trim()));
  assert.notDeepStrictEqual(colNames, sorted, 'the other layouts keep your own order');
  await tools();
  await page.click('.side [data-action=set-layout][data-layout=chips]');
  const lastCall = () => page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').pop());
  const nCalls = () => page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').length);
  let before = await nCalls();
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before);
  assert.strictEqual((await lastCall())[1], ids['Theme 12'], '1 then 2 = theme 12');
  await page.waitForFunction(() => !document.getElementById('brandLogo') || !document.getElementById('brandLogo').classList.contains('st-busy'));
  // "1" alone waits, then applies theme 1
  before = await nCalls();
  await page.keyboard.press('1');
  await page.waitForSelector('#keybox');
  assert.match(await page.textContent('#keybox'), /^1 → SMT divergence/);
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before);
  assert.strictEqual((await lastCall())[1], ids['SMT divergence'], '1 alone = theme 1 after a short wait');
  assert.strictEqual(await page.locator('#keybox').count(), 0);
  await page.waitForFunction(() => !document.getElementById('brandLogo') || !document.getElementById('brandLogo').classList.contains('st-busy'));
  // "5" cannot start a two-digit number with 13 themes -> applied at once
  before = await nCalls();
  await page.keyboard.press('5');
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before, { timeout: 300 });
  assert.strictEqual((await lastCall())[1], ids['Theme 5']);
  await page.waitForFunction(() => !document.getElementById('brandLogo') || !document.getElementById('brandLogo').classList.contains('st-busy'));
  // T = find by name
  await page.keyboard.press('t');
  await page.waitForSelector('#pickerInput');
  await page.keyboard.type('daily');
  assert.match(await page.textContent('.pk-item.first'), /Daily profile/);
  await page.screenshot({ path: shots + '/8-picker.png' });
  before = await nCalls();
  await page.keyboard.press('Enter');
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before);
  assert.strictEqual((await lastCall())[1], ids['Daily profile']);
  assert.strictEqual(await page.locator('.picker').count(), 0);
  await page.screenshot({ path: shots + '/9-many-tagged.png' });

  // --- undo (⌘Z) ---
  before = await nCalls();
  await page.keyboard.press('Meta+z');
  await page.waitForSelector('.undo-ask');
  assert.strictEqual(await nCalls(), before, 'nothing undone before Yes');
  await page.click('[data-action=undo-no]');
  assert.strictEqual(await page.locator('.undo-ask').count(), 0);
  await page.keyboard.press('Meta+z');
  await page.click('[data-action=undo-yes]');
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before);
  const undoCall = await lastCall();
  assert.strictEqual(undoCall[1], ids['Daily profile']);
  assert.strictEqual(undoCall[3], false, 'undo removes what was just added');
  await page.waitForFunction(() => !document.getElementById('brandLogo') || !document.getElementById('brandLogo').classList.contains('st-busy'));

  // --- hidden tag bar still allows keys, and shows Undo ---

  before = await nCalls();
  await page.keyboard.press('5');
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before);
  const action = await lastCall();
  await page.waitForSelector('.toast [data-action=undo]');
  await page.click('.toast [data-action=undo]');
  await page.click('[data-action=undo-yes]');
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b + 1, before);
  const undone = await lastCall();
  assert.strictEqual(undone[1], action[1]);
  assert.strictEqual(undone[3], !action[3], 'undo does the opposite');
  assert.deepStrictEqual(undone[2], action[2]);
  await page.keyboard.press('Escape');

  // --- number keys can be switched off ---
  await page.locator('.card .thumb').nth(2).click();
  await page.click('[data-action=toggle-keys]');
  assert.match(await page.textContent('.keys-toggle'), /OFF/);
  before = await nCalls();
  await page.keyboard.press('3');
  await page.waitForTimeout(600);
  assert.strictEqual(await nCalls(), before, 'keys off: nothing tagged');
  await page.click('[data-action=toggle-keys]');
  assert.match(await page.textContent('.keys-toggle'), /ON/);
  await page.keyboard.press('Escape');

  // clicking the grey area opens, clicking the picture selects
  await page.locator('.card .chips').first().click();
  await page.waitForSelector('.viewer');
  await page.keyboard.press('Escape');
  assert.strictEqual(await page.locator('.card.sel').count(), 0, 'opening did not select');

  // --- videos: player, notes with time marks, tagging keeps the video playing ---
  await openSession('02_Videos');
  await page.waitForSelector('.vbadge');
  assert.match(await page.textContent('.sub'), /2 videos/);
  await page.locator('.card .fname').first().click();
  await page.waitForSelector('#player');
  assert.strictEqual(await page.getAttribute('#player', 'src'), 'kvid://v/501?t=video%2Fmp4');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').muted), true, 'videos start muted');
  await page.click('[data-action=speed][data-rate="1.5"]');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').playbackRate), 1.5);
  await page.keyboard.press('Shift+Digit3');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').playbackRate), 2);
  await page.keyboard.press('s');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').playbackRate), 1, 'S cycles back to 1×');
  await page.keyboard.press('Shift+Digit2');
  await page.keyboard.press('Shift+Digit0');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').playbackRate), 1, 'Shift+0 = 1×');
  await page.keyboard.press('Shift+Digit2');
  await page.keyboard.press('Shift+Digit1');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').playbackRate), 1.5, 'Shift+1 no longer changes the speed');
  await page.keyboard.press('Shift+Digit0');
  // undo question appears in the viewer's top bar, next to Undo
  await page.click('.v-top [data-action=undo]');
  await page.waitForSelector('.v-top .undo-ask');
  await page.click('.v-top [data-action=undo-no]');
  await page.evaluate(() => (window.__vidEl = document.getElementById('player')));
  await page.fill('#noteBox', '01:28:00 SMT explained\n02:12 PSP example');
  await page.waitForSelector('.mark');
  assert.strictEqual(await page.locator('.mark').count(), 2);
  assert.match(await page.textContent('.mark >> nth=0'), /01:28:00 SMT explained/);
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'setNote' && c[1] === 501));
  await page.waitForTimeout(100);
  assert.strictEqual(await page.inputValue('#noteBox'), '01:28:00 SMT explained\n02:12 PSP example', 'typed text kept after save');
  await page.click('.mark >> nth=1');
  await page.click('.mark-x >> nth=1');
  await page.waitForSelector('.mark-row.confirm');
  assert.strictEqual(await page.inputValue('#noteBox'), '01:28:00 SMT explained\n02:12 PSP example', 'nothing removed before Yes');
  await page.click('[data-action=del-mark-no]');
  assert.strictEqual(await page.locator('.mark-row.confirm').count(), 0);
  await page.click('.mark-x >> nth=1');
  await page.click('[data-action=del-mark-yes]');
  assert.strictEqual(await page.inputValue('#noteBox'), '01:28:00 SMT explained', 'Yes removes that line');
  assert.strictEqual(await page.locator('.mark').count(), 1);
  await page.fill('#noteBox', '01:28:00 SMT explained\n02:12 PSP example');
  await page.click('[data-action=add-time]');
  assert.match(await page.inputValue('#noteBox'), /\n\d\d:\d\d $/, 'current time inserted on a new line');
  // the videos folder holds its own videos: its name is shown once in the sidebar
  assert.strictEqual(await page.locator('.side .root-head:has-text("02_Videos")').count(), 0);
  await page.locator('#noteBox').blur();
  before = await nCalls();
  await page.keyboard.press('2'); // tag the video
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before);
  await page.waitForSelector('.v-side .tb:not([disabled])');
  assert.ok(await page.evaluate(() => document.getElementById('player') === window.__vidEl), 'same video element after tagging');
  await page.keyboard.press('Shift+ArrowRight');
  assert.strictEqual(await page.getAttribute('#player', 'src'), 'kvid://v/502?t=video%2Fmp4', '.mov plays as mp4');
  await page.screenshot({ path: shots + '/10-video.png' });
  await page.keyboard.press('Escape');
  await page.waitForSelector('.note-line');

  // --- all notes ---
  await page.click('[data-action=open-notes]');
  await page.waitForSelector('h1:has-text("All notes")');
  assert.ok((await page.textContent('.nblock')).includes('Lesson 01.mp4'));
  assert.ok(await page.locator('.nblock.is-vid').count(), 'a video card carries the blue arc');
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.querySelector('.ngrid')).gridTemplateColumns.split(' ').length), 3, 'three columns of notes');
  assert.strictEqual(await page.locator('.kpill').count(), 3, 'All / Videos / Pictures pills');
  await page.click('.kpill[data-kind=image]');
  assert.strictEqual(await page.locator('.nblock:has-text("Lesson 01.mp4")').count(), 0, 'pictures only hides videos');
  await page.click('.kpill[data-kind=video]');
  assert.ok(await page.locator('.nblock:has-text("Lesson 01.mp4")').count(), 'videos only keeps the video');
  await page.click('.kpill[data-kind=all]');
  await page.click('.nblock [data-action=open-at][data-t="5280"]');
  await page.waitForSelector('#player');
  assert.strictEqual(await page.getAttribute('#player', 'src'), 'kvid://v/501?t=video%2Fmp4', 'time link opens that video');
  await page.evaluate(() => { document.getElementById('player').volume = 0.5; });
  await page.keyboard.press('ArrowUp');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').volume), 0.6, '↑ raises the volume by a tenth');
  assert.ok((await page.textContent('#volBadge')).includes('60%'), 'the volume percentage shows in the middle of the video');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').controls), false, 'own player bar, not the native one');
  assert.ok(await page.locator('#vbar #vseek').count(), 'the player bar is there');
  await page.click('[data-action=zoom-in]');
  assert.strictEqual((await page.textContent('#zoomPct')).trim(), '150%', 'videos zoom like pictures');
  assert.ok((await page.getAttribute('#zoomwrap', 'style')).includes('scale(1.5)'), 'the video is inside the zoom layer');
  await page.click('[data-action=zoom-fit]');
  await page.dblclick('#zoombox');
  assert.strictEqual((await page.textContent('#zoomPct')).trim(), '250%', 'double-click zooms the video (and does not leave it playing)');
  await page.click('[data-action=zoom-fit]');
  assert.strictEqual((await page.textContent('#zoomPct')).trim(), '100%', 'back to fit');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowDown');
  assert.strictEqual(await page.evaluate(() => document.getElementById('player').volume), 0.4, '↓ lowers it');
  await page.screenshot({ path: shots + '/14-from-notes.png' });
  await page.keyboard.press('Escape');
  await page.screenshot({ path: shots + '/15-all-notes.png' });

  // --- search in notes ---
  await search('explained');
  await page.waitForSelector('h1:has-text("in notes")');
  assert.strictEqual(await page.locator('.card').count(), 1);

  // --- the left column keeps its scroll position when the window is redrawn ---
  await page.setViewportSize({ width: 1440, height: 520 });
  await page.evaluate(() => (document.querySelector('.side-scroll').scrollTop = 9999));
  const sideTop = await page.evaluate(() => document.querySelector('.side-scroll').scrollTop);
  assert.ok(sideTop > 50, 'left column can scroll');
  await page.click('[data-action=open-settings]'); // redraws everything
  await page.waitForSelector('.stabs');
  assert.strictEqual(await page.evaluate(() => document.querySelector('.side-scroll').scrollTop), sideTop, 'left column did not jump to the top');
  // the mouse over the footer (Refresh / Settings) also scrolls the list
  await page.evaluate(() => (document.querySelector('.side-scroll').scrollTop = 0));
  const foot = await page.locator('.side-foot, .side > :last-child').last().boundingBox();
  await page.mouse.move(foot.x + 20, foot.y + 6);
  await page.mouse.wheel(0, 120);
  await page.waitForFunction(() => document.querySelector('.side-scroll').scrollTop > 20);
  // a burst of progress messages redraws at most a few times
  await page.evaluate(() => { window.__renders = 0; const o = Object.getOwnPropertyDescriptor(Element.prototype, 'innerHTML'); new MutationObserver(() => window.__renders++).observe(document.getElementById('root'), { childList: true }); });
  await page.evaluate(async () => { for (let i = 0; i < 40; i++) { window.__emitProgress && window.__emitProgress({ step: 'pictures', name: 'x' + i, done: i, total: 40 }); await new Promise((r) => setTimeout(r, 10)); } });
  assert.ok((await page.evaluate(() => window.__renders)) < 8, 'progress does not redraw 40 times');
  // while it reads, the dot is blue and a line says what it reads
  assert.ok(await page.locator('#brandLogo.st-busy').count(), 'a busy dot while reading');
  assert.match(await page.textContent('#footMsg'), /Reading/, 'with the line that says what');
  await page.evaluate(() => window.__emitProgress({ step: 'done' }));
  await page.waitForFunction(() => document.getElementById('brandLogo').classList.contains('st-ok'));
  // a problem is never hidden in a tooltip: red dot and the words above the row
  await page.evaluate(() => window.__emitSync({ state: 'error', text: 'Could not reach kDrive — will try again' }));
  await page.waitForFunction(() => document.getElementById('brandLogo').classList.contains('st-err'));
  assert.match(await page.textContent('#footMsg'), /Could not reach kDrive/);
  assert.ok(await page.locator('#footMsg.on').count(), 'the line is shown');
  await page.locator('.side-foot').screenshot({ path: shots + '/42-foot-error.png' });
  await page.evaluate(() => window.__emitSync({ state: 'ok', text: 'Themes saved in kDrive' }));
  await page.waitForFunction(() => document.getElementById('brandLogo').classList.contains('st-ok'));
  assert.strictEqual(await page.locator('#footMsg.on').count(), 0, 'gone again when all is saved');
  await page.screenshot({ path: shots + '/34-scrollbar.png', clip: { x: 0, y: 0, width: 300, height: 520 } });
  assert.strictEqual(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), 'dark');
  await page.setViewportSize({ width: 1440, height: 900 });
  await openSession('03_260216');

  // --- notes for a session: right-click in the left column ---
  await page.click('.side .nav.sess[title^="03_260216"]', { button: 'right' });
  await page.waitForSelector('.snote-pop .note-read.nr-empty:has-text("No note yet")');
  assert.strictEqual(await page.locator('.snote-pop [data-action=open-session]').count(), 0, 'no Open session button');
  await page.screenshot({ path: shots + '/37-note-empty.png', clip: { x: 0, y: 140, width: 620, height: 160 } });
  assert.strictEqual(await page.locator('#sessNoteBox').count(), 0, 'opens locked: reading, nothing to type into');
  await page.click('.snote-pop .nlock');
  await page.waitForSelector('.snote-pop .nlock.unlocked');
  assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'sessNoteBox', 'unlocked: cursor is in the note');
  await page.keyboard.type('London liquidity sweeps');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Homework: 5 examples');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'setSessionNote' && /Homework: 5 examples$/.test(c[2])));
  await page.waitForSelector('#snoteState:has-text("Saved")');
  assert.strictEqual(await page.evaluate(() => document.activeElement.id), 'sessNoteBox', 'still typing after the save');
  await page.waitForSelector('.side .nav.sess[title^="03_260216"] .snmark');
  await page.screenshot({ path: shots + '/35-session-note-pop.png' });
  // typing digits in the note does not tag anything
  const tagsBefore = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').length);
  await page.keyboard.type(' 12');
  assert.strictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').length), tagsBefore);
  // lock again: plain text to read
  await page.click('.snote-pop .nlock');
  await page.waitForSelector('.snote-pop .note-read:has-text("Homework: 5 examples 12")');
  assert.strictEqual(await page.locator('#sessNoteBox').count(), 0);
  await page.screenshot({ path: shots + '/36-session-note-locked.png' });
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.snote-pop'));
  // reopening: locked again
  await page.click('.side .nav.sess[title^="03_260216"]', { button: 'right' });
  await page.waitForSelector('.snote-pop .note-read:has-text("London liquidity sweeps")');
  // right-click the NEXT session while this note is open: switches straight to its note (no Esc needed)
  await page.click('.side .nav.sess[title^="04_260221"]', { button: 'right', force: true });
  await page.waitForSelector('.snote-pop .snote-head:has-text("04_260221")');
  await page.waitForSelector('.snote-pop .nr-empty');
  await page.click('.side .nav.sess[title^="03_260216"]', { button: 'right', force: true });
  await page.waitForSelector('.snote-pop .snote-head:has-text("03_260216")');
  await page.keyboard.press('Escape');
  // the session page has no note box at the top (notes: right-click only)
  await openSession('03_260216');
  assert.strictEqual(await page.locator('.snote-inline').count(), 0);
  // start page tile shows the first line; search finds it; All notes lists it
  await page.click('.side .brand', { position: { x: 30, y: 30 } });
  await page.waitForSelector('.stile:has-text("03_260216") .st-note:has-text("London liquidity sweeps")');
  await search('homework');
  await page.waitForSelector('.snote-hit:has-text("03_260216")');
  await page.click('[data-action=open-notes]');
  await page.waitForSelector('.snote-hit:has-text("London liquidity sweeps")');
  await openSession('03_260216');

  // the themes and Untagged stay at the bottom, out of the scrolling list
  assert.ok(await page.locator('.side .side-foot .notes-fbtn').count(), 'Notes sits in the bottom row');
  assert.strictEqual(await page.locator('.filt-btn, .filt-pop').count(), 0, 'the old filter symbol is gone');
  assert.strictEqual(await page.locator('.search-row, #search').count(), 0, 'and so is the top row with the wide search bar');
  assert.ok(await page.locator('.brand .brand-search').count(), 'a small search button sits beside the name');
  assert.strictEqual(await page.locator('.brand-txt > span').count(), 0, 'no line under the name');
  assert.ok(await page.evaluate(() => { const c = getComputedStyle(document.querySelector('.brand-search')); return c.borderTopWidth === '0px' && c.backgroundColor === 'rgba(0, 0, 0, 0)'; }), 'no frame around the search button');
  assert.strictEqual((await page.textContent('.brand .brand-search')).trim(), '⌘K', 'the shortcut is written beside the magnifier');
  assert.ok(await page.evaluate(() => { const b = document.querySelector('.brand'); return b.scrollWidth <= b.clientWidth + 1 && document.querySelector('.brand-txt b').getBoundingClientRect().right <= document.querySelector('.brand-search').getBoundingClientRect().left; }), 'name and search button fit in one row without overlapping');
  assert.strictEqual(await page.evaluate(() => Math.round(document.querySelector('.brand .brand-logo').getBoundingClientRect().width)), 52, 'the logo is one step smaller');
  await page.locator('.side-foot').screenshot({ path: shots + '/46-foot.png' });
  await page.locator('.brand').screenshot({ path: shots + '/48-brand.png' });
  assert.ok(await page.evaluate(() => { const r = document.querySelector('.foot-row.one'); return r.scrollWidth <= r.clientWidth + 1; }), 'the bottom row still fits with no squeezing');
  assert.ok(await page.evaluate(() => [...document.querySelectorAll('.foot-row.one > *')].every((e) => e.getBoundingClientRect().width > 20)), 'and nothing got squashed to nothing');
  // reading or saving paints the logo dot red, a failure paints the tag red too
  await page.evaluate(() => document.getElementById('brandLogo').setAttribute('class', 'logo brand-logo st-busy'));
  await page.locator('.brand').screenshot({ path: shots + '/49-brand-busy.png' });
  await page.evaluate(() => document.getElementById('brandLogo').setAttribute('class', 'logo brand-logo st-err'));
  await page.locator('.brand').screenshot({ path: shots + '/50-brand-err.png' });
  assert.ok(await page.evaluate(() => getComputedStyle(document.querySelector('#brandLogo .logo-tag')).stroke !== 'rgb(244, 238, 223)'), 'a failure also reddens the tag');
  await page.evaluate(() => document.getElementById('brandLogo').setAttribute('class', 'logo brand-logo st-ok'));

  // --- search pop-up (⌘K) ---
  await page.click('[data-action=open-jump]');
  await page.waitForSelector('.jump #jumpInput');
  assert.ok(await page.evaluate(() => document.activeElement && document.activeElement.id === 'jumpInput'), 'the box is ready to type');
  assert.ok((await page.locator('.jp-gh').allTextContents()).join(',').match(/THEMES.*SESSIONS.*VIEWS/i), 'themes, sessions and views, in that order');
  await page.locator('.jump').screenshot({ path: shots + '/51-jump-empty.png' });
  assert.strictEqual(await page.locator('.jp-pill').count(), 4, 'All, Themes, Sessions, Views');
  await page.click('.jp-pill:has-text("Sessions")');
  assert.strictEqual(await page.locator('.jp-gh').count(), 1, 'one kind at a time when a pill is chosen');
  await page.keyboard.press('Tab');
  assert.match(await page.textContent('.jp-pill.on'), /Views/, 'Tab moves to the next pill');
  await page.keyboard.press('Shift+Tab');
  await page.keyboard.press('Shift+Tab');
  assert.match(await page.textContent('.jp-pill.on'), /Themes/, 'Shift+Tab goes back');
  await page.locator('.jump').screenshot({ path: shots + '/53-jump-themes-pill.png' });
  await page.click('.jp-pill:has-text("All")');
  await page.fill('#jumpInput', 'psp + smt');
  await page.waitForSelector('.jp-row.is-q');
  assert.match(await page.textContent('.jp-row.is-q'), /Pictures with PSP \+ SMT/, 'a combined theme search is the first row');
  assert.ok((await page.locator('.jp-row.is-q').count()) === 2, 'and a notes search row comes last');
  assert.match(await page.locator('.jp-row').last().textContent(), /Notes containing/, 'the notes row is the last one');
  await page.locator('.jump').screenshot({ path: shots + '/52-jump-psp-smt.png' });
  await page.fill('#jumpInput', 'london');
  assert.match(await page.textContent('.jp-row.sel'), /Notes containing/, 'a word that is no theme goes to notes');
  await page.fill('#jumpInput', 'zzzzqq');
  assert.match(await page.textContent('.jp-list'), /Nothing found|Notes containing/);
  await page.fill('#jumpInput', '03_');
  assert.ok(await page.locator('.jp-row:has-text("03_260216")').count(), 'sessions are found by name');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  assert.ok(await page.locator('.jp-row.sel').count() === 1, 'arrow keys keep exactly one row selected');
  await page.keyboard.press('Escape');
  assert.strictEqual(await page.locator('.jump').count(), 0, 'Esc closes the pop-up');
  await page.keyboard.press('Control+k');
  await page.waitForSelector('.jump');
  await page.keyboard.press('Control+k');
  assert.strictEqual(await page.locator('.jump').count(), 0, 'the shortcut also closes it');
  await page.keyboard.press('Control+k');
  await page.fill('#jumpInput', 'important');
  assert.match(await page.textContent('.jp-row.sel'), /Important/, 'Enter would open the view, not a notes search');
  await page.click('.jp-row:not(.is-q):has-text("Important")');
  await page.waitForSelector('.jump', { state: 'detached' });
  assert.match(await page.textContent('h1'), /Important|★/, 'a view row opens that view');
  await page.keyboard.press('Control+k');
  await page.fill('#jumpInput', '03_26');
  await page.click('.jp-row:has-text("03_260216")');
  await page.waitForSelector('h1:has-text("03_260216")');
  await page.keyboard.press('Control+k');
  await page.fill('#jumpInput', 'start');
  await page.keyboard.press('Enter');
  await page.waitForSelector('.home');
  await page.click('.jump-back', { force: true }).catch(() => {});
  assert.strictEqual(await page.locator('.side-scroll [data-action=open-untagged]').count(), 0, 'and not in the scrolling part');
  // Notes in the bottom row opens the notes page and wears the gold border while you are there
  await page.click('.notes-fbtn');
  await page.waitForSelector('.notes-fbtn.on');
  await page.click('.notes-fbtn');
  assert.strictEqual(await page.locator('.notes-fbtn.on').count(), 0, 'pressing it again leaves the notes page');
  await filt('open-untagged');
  await filt('filt-all');
  // the light is the gold dot of the logo
  assert.strictEqual(await page.locator('#footDot').count(), 0, 'no separate dot in the row any more');
  assert.ok(await page.locator('#brandLogo .logo-dot').count(), 'the logo carries it');
  // easier to hit
  assert.ok(await page.evaluate(() => { const w = (s) => document.querySelector(s).getBoundingClientRect().width; return Math.abs(w('[data-action=fold-themes]') - 2 * w('[data-action=refresh]')) < 2; }), 'the fold button is twice the width of a plain one');
  assert.ok(await page.evaluate(() => +document.querySelector('[data-action=open-settings] svg').getAttribute('width') >= 17), 'a bigger gear in the same box');
  // the toolbar is a card that the tag symbol opens: closed it takes no room
  assert.strictEqual(await page.locator('.side .tools-pop').count(), 0, 'closed by default');
  assert.strictEqual(await page.locator('.side .sec-head [data-action=open-manage]').count(), 0, 'no toolbar row in the column any more');
  await page.click('.tools-btn');
  await page.waitForSelector('.tools-pop');
  assert.ok(await page.locator('.tools-pop .lock-btn').count(), 'the lock is in the card');
  assert.strictEqual(await page.locator('.tools-pop [data-action=set-layout]').count(), 3, 'the layouts too');
  assert.strictEqual(await page.locator('.tools-pop [data-action=fold-themes]').count(), 0, 'the fold button lives in the bottom row now');
  assert.ok(await page.locator('.side-foot .foot-row [data-action=fold-themes]').count(), 'between the tag symbol and the dot');
  assert.ok(await page.evaluate(() => { const r = document.querySelector('.foot-row'); const k = [...r.children].map((e) => e.className + e.dataset.action); const i = k.findIndex((x) => x.includes('open-notes')); return k[i + 1].includes('toggle-tools') && k[i + 2].includes('fold-themes'); }), 'order: notes, tag symbol, fold');
  assert.ok(await page.locator('.tools-pop [data-action=open-manage]').count(), 'and + New / Edit');
  await page.locator('.tools-pop').screenshot({ path: shots + '/43-tools-card.png' });
  await page.click('.tools-pop .lock-btn');
  await page.waitForSelector('.tools-pop .lock-btn.on');
  assert.ok(await page.locator('.tools-pop').count(), 'clicking inside keeps it open');
  await page.click('.tools-pop .lock-btn');
  await page.waitForSelector('.tools-pop .lock-btn:not(.on)');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.tools-pop'));
  await page.click('.tools-btn');
  await page.waitForSelector('.tools-pop');
  await page.evaluate(() => document.body.click());
  await page.waitForFunction(() => !document.querySelector('.tools-pop'));
  // locked: the symbol says so even when the card is closed
  await page.click('.tools-btn');
  await page.click('.tools-pop .lock-btn');
  await page.waitForSelector('.tools-pop .lock-btn.on');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.tools-pop'));
  assert.ok(await page.locator('.tools-btn .tools-lock').count(), 'a lock on the symbol while tags are locked');
  await page.click('.tools-btn');
  await page.click('.tools-pop .lock-btn');
  await page.waitForSelector('.tools-pop .lock-btn:not(.on)');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.tools-pop'));
  assert.strictEqual(await page.locator('.tools-btn .tools-lock').count(), 0, 'and gone again');
  // the whole bottom is ONE row: pills, dot, refresh, gear, fold
  const rowTops = await page.$$eval('.side-foot .foot-row.one > *', (els) => els.map((e) => Math.round(e.getBoundingClientRect().top + e.getBoundingClientRect().height / 2)));
  assert.ok(rowTops.length >= 5 && rowTops.every((y) => Math.abs(y - rowTops[0]) <= 4), `one row (${rowTops})`);
  assert.ok(await page.locator('#brandLogo .logo-dot').count(), 'the status is the dot in the logo');
  assert.match(await page.textContent('#brandLogo title'), /Themes saved in kDrive/, 'the dot tells the whole story on hover');
  assert.ok(await page.locator('.side-foot [data-action=open-settings] svg').count(), 'Settings is a gear');
  // the shortcut page knows the new key
  await page.keyboard.press('?');
  await page.waitForSelector('.keys-pop');
  assert.ok(await page.locator('.keys-pop kbd:text-is("I")').count(), 'I is in the shortcut list');
  assert.ok(await page.locator('.keys-pop .help-fa:has-text("I")').count(), 'and in the Persian help');
  await page.keyboard.press('Escape');

  // --- the left column is grouped by your folders ---
  const heads0 = await page.$$eval('.side .ghead .grow', (els) => els.map((e) => e.textContent));
  assert.ok(heads0.some((t) => /Level|Pictures|Videos/.test(t)), `folders are the groups (${heads0.join(' | ')})`);
  await page.click('[data-action=open-settings]');
  await page.waitForSelector('.stab.on[data-tab=library]');
  assert.strictEqual(await page.locator('[data-action=grp-add]').count(), 0, 'no rules panel any more');
  assert.ok(await page.locator('.fold-head[data-key=cats]:has-text("Your bags")').count(), 'the box is called Your bags');

  // bags: you make them, name them, fill them by dragging; the left column follows
  await page.click('[data-action=bag-new]');
  await page.waitForSelector('.bagname');
  await page.fill('.bagname >> nth=0', 'Sessions 3');
  await page.locator('.bagname').first().press('Tab');
  await page.waitForTimeout(250);
  const dragTo = async (from, to) => {
    await page.locator(from).hover();
    await page.mouse.down();
    await page.locator(to).hover();
    await page.locator(to).hover();
    await page.mouse.up();
    await page.waitForTimeout(250);
  };
  await dragTo('.bag-pool .bg-folder >> nth=0', '.bag-card .bag-drop >> nth=0');
  await page.waitForSelector('.side .chead:has-text("Sessions 3")');
  assert.strictEqual(await page.locator('.side .chead:has-text("Other"), .side .chead:has-text("New group"), .side .ghead:has-text("Folders")').count(), 0, 'nothing invented in between');
  // a bag inside a bag
  await page.click('.bag-card [data-action=bag-new-inside] >> nth=0');
  await page.waitForTimeout(250);
  assert.ok((await page.locator('.bag-card .bag-card').count()) >= 1, 'a bag can hold a bag');
  await page.fill('.bag-card .bag-card .bagname', 'Pictures');
  await page.locator('.bag-card .bag-card .bagname').press('Tab');
  await page.waitForTimeout(250);
  await dragTo('.bag-pool .bg-it >> nth=0', '.bag-card .bag-card .bag-drop');
  await page.waitForSelector('.side .chead:has-text("Pictures")');
  await page.screenshot({ path: shots + '/30-bags.png', fullPage: true });
  // removing a bag puts its folders back, never deletes anything
  const looseBefore = await page.locator('.bag-pool .bg-it').count();
  await page.click('.bag-card .bag-card [data-action=bag-del]');
  await page.waitForTimeout(300);
  assert.ok((await page.locator('.bag-pool .bg-it').count()) > looseBefore, 'the folders came back to the left');

  // what you leave out of every bag is not shown in the left column
  assert.strictEqual(await page.locator('.side .sec-head:has-text("NOT IN A BAG")').count(), 0, 'nothing called NOT IN A BAG');
  const sideNames0 = await page.$$eval('.side .nav.sess .grow', (els) => els.map((e) => e.textContent));
  const poolNames = await page.$$eval('.bag-pool .bg-it .tr-name', (els) => els.map((e) => e.textContent));
  assert.ok(poolNames.length, 'there are folders left in the pool');
  assert.ok(!sideNames0.some((n) => poolNames.includes(n)), `folders in no bag stay out of the left column (${sideNames0.join(' | ')})`);

  // bags are reordered by dragging one onto the strip between two bags
  await page.click('[data-action=bag-new]');
  await page.waitForTimeout(200);
  await page.fill('.bag-card .bagname >> nth=1', 'Second bag');
  await page.locator('.bag-card .bagname').nth(1).press('Tab');
  await page.waitForTimeout(250);
  const bagOrder = () => page.$$eval('.bags .bag-card > .row > .bagname', (els) => els.map((e) => e.value));
  assert.deepStrictEqual(await bagOrder(), ['Sessions 3', 'Second bag'], 'two bags, in the order they were made');
  await dragTo('.bag-card >> nth=1', '.bag-gap >> nth=0');
  assert.deepStrictEqual(await bagOrder(), ['Second bag', 'Sessions 3'], 'the second bag moved to the top');
  // ⌘Z takes it back
  await page.keyboard.press('Meta+z');
  await page.waitForTimeout(250);
  assert.deepStrictEqual(await bagOrder(), ['Sessions 3', 'Second bag'], '⌘Z undoes the move');
  // folding makes a bag one row
  const tall = (await page.locator('.bag-card').first().boundingBox()).height;
  await page.click('[data-action=bag-fold-all]');
  await page.waitForTimeout(250);
  const short = (await page.locator('.bag-card').first().boundingBox()).height;
  assert.ok(short < tall / 2, `a folded bag is one row (${short} vs ${tall})`);
  await page.click('[data-action=bag-fold-all]');
  await page.waitForTimeout(250);
  await page.click('.bag-card >> nth=1 >> [data-action=bag-del]');
  await page.waitForTimeout(250);

  // a line inside a bag: it keeps the folders under it together and folds them away
  await page.click('.bag-card [data-action=bag-new-line] >> nth=0');
  await page.waitForSelector('.bag-card.line-card');
  await page.fill('.line-card .bagname', 'February');
  await page.locator('.line-card .bagname').press('Tab');
  await page.waitForTimeout(250);
  await dragTo('.bag-pool .bg-it >> nth=0', '.line-card .bag-drop');
  await page.waitForSelector('.side .bline:has-text("February")');
  assert.ok(await page.locator('.side .bline .bl-rule').count(), 'the line is drawn as a rule with the name in it');
  const withLine = await page.locator('.side .nav.sess').count();
  await page.click('.side .bline:has-text("February")');
  await page.waitForTimeout(250);
  assert.ok((await page.locator('.side .nav.sess').count()) < withLine, 'the line hides the folders under it');
  await page.click('.side .bline:has-text("February")');
  await page.waitForTimeout(250);
  await page.screenshot({ path: shots + '/30b-bag-line.png', fullPage: true });
  // removing the line keeps its folders in the bag
  const inBag = await page.locator('.side .nav.sess').count();
  await page.click('.line-card [data-action=bag-del]');
  await page.waitForTimeout(300);
  assert.strictEqual(await page.locator('.side .bline').count(), 0, 'the line is gone');
  assert.strictEqual(await page.locator('.side .nav.sess').count(), inBag, 'its folders stay in the bag');
  // a bag has a note, and the left column and the start page show it
  await page.click('.bag-card .bag-note-add >> nth=0');
  await page.fill('.bag-card textarea[data-field=note] >> nth=0', 'Level 02-B · Jan–Mar 2026');
  await page.click('.bag-card .cnote-wrap .nlock >> nth=0');
  await page.waitForSelector('.bag-card .note-read:has-text("Level 02-B")');
  await page.waitForSelector('.side .chead:has-text("Sessions 3") .snmark');
  // fold a bag in the left column
  const openCount = await page.locator('.side .nav.sess').count();
  await page.click('.side .chead:has-text("Sessions 3")');
  await page.waitForTimeout(250);
  assert.ok((await page.locator('.side .nav.sess').count()) < openCount, 'a bag folds');
  await page.click('.side .chead:has-text("Sessions 3")');
  await page.waitForTimeout(250);
  // the start page shows the bags, with the sessions as tiles side by side
  await page.click('.side .brand', { position: { x: 30, y: 30 } });
  await page.waitForSelector('.hc-head:has-text("Sessions 3")');
  assert.ok(await page.locator('.home .stiles .stile').count(), 'the start page shows tiles in a grid');
  const perRow = await page.evaluate(() => {
    const t = [...document.querySelectorAll('.home .stiles')].map((g) => {
      const tops = [...g.querySelectorAll('.stile')].map((e) => Math.round(e.getBoundingClientRect().top));
      return tops.length ? tops.filter((x) => x === tops[0]).length : 0;
    });
    return Math.max(0, ...t);
  });
  assert.ok(perRow > 1 || (await page.locator('.home .stile').count()) < 2, 'tiles sit beside each other, not one per row');
  await page.screenshot({ path: shots + '/31-start-bags.png' });
  await page.click('[data-action=open-settings]');
  await page.click('.bag-card [data-action=bag-del] >> nth=0');
  await page.waitForTimeout(300);

  // --- wider left column by dragging its edge ---
  const sideBox = await page.locator('aside.side').boundingBox();
  const grip = await page.locator('#sideGrip').boundingBox();
  await page.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2);
  await page.mouse.down();
  await page.mouse.move(grip.x + 120, grip.y + grip.height / 2, { steps: 5 });
  await page.mouse.up();
  const wider = await page.locator('aside.side').boundingBox();
  assert.ok(wider.width > sideBox.width + 100, 'column got wider');
  assert.strictEqual(await page.evaluate(() => localStorage.getItem('sideWidth')), String(Math.round(wider.width)));

  // --- zoom a picture, hide the right panel ---
  await openSession('03_260216');
  await page.locator('.card .fname').nth(1).click();
  await page.waitForSelector('#zoombox');
  await page.click('[data-action=zoom-in]');
  assert.match(await page.getAttribute('#zoomwrap', 'style'), /scale\(1\.5\)/);
  assert.strictEqual(await page.textContent('#zoomPct'), '150%');
  const zb = await page.locator('#zoombox').boundingBox();
  await page.mouse.move(zb.x + zb.width / 3, zb.y + zb.height / 3);
  await page.mouse.wheel(0, -300);
  const sc = await page.evaluate(() => /scale\(([\d.]+)\)/.exec(document.getElementById('zoomwrap').style.transform)[1]);
  assert.ok(Number(sc) > 1.5, 'wheel zooms in');
  // drag moves the zoomed picture
  const before0 = await page.getAttribute('#zoomwrap', 'style');
  await page.mouse.down();
  await page.mouse.move(zb.x + zb.width / 3 + 80, zb.y + zb.height / 3 + 40, { steps: 4 });
  await page.mouse.up();
  assert.notStrictEqual(await page.getAttribute('#zoomwrap', 'style'), before0, 'drag moves');
  await page.screenshot({ path: shots + '/27-zoom.png' });
  await page.keyboard.press('0');
  assert.strictEqual(await page.textContent('#zoomPct'), '100%');
  await page.click('[data-action=toggle-vside]');
  await page.waitForSelector('.vside-rail');
  assert.strictEqual(await page.locator('.v-side').count(), 0);
  await page.click('.vside-rail [data-action=toggle-vside]');
  await page.waitForSelector('.v-side');
  await page.keyboard.press('Escape');

  // --- tag lock ---
  await openSession('03_260216');
  await page.locator('.card .thumb').nth(4).click();
  await tools();
  await page.click('.side [data-action=toggle-lock]');
  await page.waitForSelector('.side .lock-btn.on');
  before = await nCalls();
  await page.keyboard.press('2');
  await page.keyboard.press('t');
  await page.keyboard.press('Meta+z');
  await page.waitForTimeout(600);
  assert.strictEqual(await nCalls(), before, 'locked: no tag changes at all');
  assert.strictEqual(await page.locator('.picker').count(), 0, 'locked: T does not open');
  await page.waitForSelector('.toast.bad:has-text("locked")');
  await page.screenshot({ path: shots + '/25-locked.png' });
  await tools();
  await page.click('.side [data-action=toggle-lock]');
  await page.waitForSelector('.side .lock-btn:not(.on)');
  await page.keyboard.press('Escape');

  // --- several folders at once ---
  await page.click('[data-action=open-settings]');
  if (!(await page.locator('[data-action=add-folder]').count())) await page.click('[data-action=toggle-panel][data-key=folders]');
  await page.click('[data-action=add-folder]');
  await page.waitForSelector('.dir-row:has-text("My folder")');
  await page.click('.dir-row:has-text("My folder") [data-action=setup-enter]');
  await page.waitForSelector('.dir-row:has-text("01_Pictures (1-30)")');
  await page.check('.dir-row:has-text("01_Pictures (1-30)") input[type=checkbox]');
  await page.click('.dir-row:has-text("01_Pictures (1-30)") [data-action=setup-enter]');
  await page.waitForSelector('.dir-row:has-text("03_260216")');
  await page.check('.dir-row:has-text("03_260216") input[type=checkbox]');
  await page.check('.dir-row:has-text("05_260225") input[type=checkbox]');
  await page.screenshot({ path: shots + '/24-multi.png' });
  await page.click('[data-action=add-picked]');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'addRoots'));
  const picked = await page.evaluate(() => window.__calls.find((c) => c[0] === 'addRoots')[1]);
  assert.deepStrictEqual(picked.map((x) => x.path), ['My folder / 01_Pictures (1-30)', 'My folder / 01_Pictures (1-30) / 03_260216', 'My folder / 01_Pictures (1-30) / 05_260225']);
  await page.waitForSelector('text=Your folders');
  await page.click('[data-action=add-from-mac]');
  await page.waitForSelector('.toast.bad:has-text("Added 2 folders")');

  // --- hide / show the left column ---
  await page.click('.side [data-action=toggle-side]');
  await page.waitForSelector('.side-rail');
  assert.strictEqual(await page.locator('aside.side').count(), 0);
  await page.click('.side-rail [data-action=toggle-side]');
  await page.waitForSelector('aside.side');

  // --- untagged + settings ---
  await filt('open-untagged');
  await page.waitForSelector('.group-head');
  await page.click('[data-action=open-settings]');
  await page.waitForSelector('text=Your folders');
  assert.strictEqual(await page.locator('text=12.4 MB').count(), 0, 'cache info is on the Advanced tab');
  await page.screenshot({ path: shots + '/23-settings.png', fullPage: true });
  await tab('advanced');
  await page.waitForSelector('text=12.4 MB');
  assert.match(await page.textContent('.settings'), /kDrive — 1 of 2 folders marked as picked on this Mac/);
  await tab('export');
  await page.click('.panel [data-action=import-themes]');
  await page.waitForSelector('.toast:has-text("Added: 3 files with tags or notes · 1 new theme")');
  await page.screenshot({ path: shots + '/32-export-import.png' });
  await page.click('[data-action=export-report][data-format=pdf]');
  await page.waitForSelector('.toast:has-text("SmarTag export.pdf")');
  await tab('backup');
  await page.click('[data-action=export-themes]');
  await page.waitForSelector('.toast:has-text("Saved")');
  // automatic copy outside kDrive + reconnect after a lost drive
  assert.match(await page.textContent('.settings'), /Not set up yet/);
  await page.click('[data-action=auto-choose]');
  await page.waitForSelector('.kv:has-text("/Users/me/iCloud/SmarTag")');
  await page.click('[data-action=auto-off]');
  await page.waitForSelector('text=Not set up yet');
  await page.click('[data-action=reco-check]');
  await page.waitForSelector('text=Found again by name + size');
  assert.match(await page.textContent('.settings'), /Reconnect 8 files/);
  assert.match(await page.textContent('.settings'), /gone\.png/);
  await page.screenshot({ path: shots + '/33-reconnect.png' });
  await page.click('[data-action=reco-apply]');
  await page.waitForSelector('.ok:has-text("8 tagged files reconnected")');
  // --- Google account (Accounts tab), then the backup check ---
  assert.strictEqual(await page.locator('#gClientId').count(), 0, 'Google sign-in lives in Accounts');
  await page.click('.panel [data-action=set-stab][data-tab=accounts]');
  await page.waitForSelector('.acct >> text=kDrive');
  await page.waitForSelector('#gClientId');
  await page.fill('#gClientId', 'not-a-client-id');
  await page.click('[data-action=g-save-client]');
  await page.waitForSelector('.toast.bad');
  await page.fill('#gClientId', '123-abc.apps.googleusercontent.com');
  await page.fill('#gClientSecret', 'GOCSPX-x');
  await page.click('[data-action=g-save-client]');
  await page.waitForSelector('[data-action=g-login]');
  await page.click('[data-action=g-login]');
  await page.waitForSelector('.acct:has-text("Google Drive") .chip.good');
  assert.strictEqual(await page.locator('.acct .chip.good').count(), 2, 'kDrive and Google both connected');
  // save themes to Google Drive too
  await page.check('[data-action=gsync-toggle]');
  await page.waitForSelector('.toast:has-text("saved to Google Drive too")');
  await page.waitForSelector('.acct:has-text("Themes saved in Google Drive")');
  await page.screenshot({ path: shots + '/29-accounts.png', fullPage: true });
  await tab('backup');
  await page.waitForSelector('text=Signed in to Google as');
  await page.click('[data-action=pair-add]');
  await page.waitForSelector('text=Step 1 of 2');
  await page.click('.dirs button:has-text("My folder")');
  await page.waitForSelector('.dirs button:has-text("01_Pictures (1-30)")');
  await page.click('[data-action=setup-save]');
  await page.waitForSelector('.gpick');
  await page.click('.gpick .dirs button:has-text("02_Lectures (1-30)")');
  await page.waitForSelector('.gpick button[data-action=gp-use]:has-text("02_Lectures")');
  await page.click('[data-action=gp-use]');
  await page.waitForSelector('.pair');
  const pairCall = await page.evaluate(() => window.__calls.find((c) => c[0] === 'addPair')[1]);
  assert.deepStrictEqual(pairCall, { kId: 50, kPath: 'My folder', gId: 'G1', gPath: 'My Drive / 02_Lectures (1-30)' });
  await page.screenshot({ path: shots + '/18-backup-settings.png' });
  // second pair: the same folder name is found in Google Drive automatically
  await page.click('[data-action=pair-add]');
  await page.click('.dirs button:has-text("My folder")');
  await page.waitForSelector('.dirs button:has-text("01_Pictures (1-30)")');
  await page.click('.dirs button:has-text("01_Pictures (1-30)")');
  await page.waitForSelector('.crumbs b:has-text("01_Pictures (1-30)")');
  await page.click('[data-action=setup-save]');
  await page.waitForSelector('.gpick .found');
  assert.match(await page.textContent('.gpick'), /in Backup/);
  await page.click('[data-action=gp-match]');
  await page.waitForFunction(() => window.__calls.filter((c) => c[0] === 'addPair').length === 2);
  const pair2 = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'addPair')[1][1]);
  assert.deepStrictEqual(pair2, { kId: 100, kPath: 'My folder / 01_Pictures (1-30)', gId: 'G7', gPath: 'Backup / 01_Pictures (1-30)' });
  await page.waitForSelector('.pair >> nth=1');

  // library source: switch to the Google Drive copy and back
  await page.click('[data-action=groot-from-pairs]');
  await page.waitForSelector('[data-action=groot-remove]');
  await page.click('[data-action=set-source][data-source=google]');
  await page.waitForSelector('.src-badge');
  await page.screenshot({ path: shots + '/20-google-source.png' });
  await page.click('[data-action=set-source][data-source=kdrive]');
  await page.waitForFunction(() => !document.querySelector('.src-badge'));
  assert.deepStrictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setSource').map((c) => c[1])), ['google', 'kdrive']);

  await page.click('[data-action=cmp-run] >> nth=0');
  await page.waitForSelector('.cmp-running');
  await page.waitForSelector('h1:has-text("Backup check")');
  await page.waitForSelector('.cmp-chips');
  assert.ok((await page.textContent('.content')).includes('Week 3/Lecture 05.mp4'));
  assert.match(await page.textContent('.cmp-chips'), /2\s*missing in Google Drive/);
  await page.screenshot({ path: shots + '/19-backup-result.png' });
  assert.strictEqual(await page.locator('[data-action=cmp-export]').count(), 0, 'no export in the backup check');
  await page.click('[data-action=open-settings]');
  await page.waitForSelector('.stab.on[data-tab=backup]');
  await page.waitForSelector('.chip.bad:has-text("2 missing")');
  await page.screenshot({ path: shots + '/22-backup-tab.png', fullPage: true });
  await tab('export');
  await page.click('[data-action=export-report][data-format=docx]');
  await page.waitForSelector('.toast:has-text("SmarTag export.docx")');

  // the folder list folds away, and the buttons inside it fold with it
  await tab('library');
  if (await page.locator('.folder-row').count()) await page.click('[data-action=toggle-panel][data-key=folders]');
  assert.strictEqual(await page.locator('.folder-row').count(), 0, 'folder list folded');
  assert.strictEqual(await page.locator('.add-grid').count(), 0, 'the three cards fold away too');
  assert.ok(await page.locator('.fold-head[data-key=folders] .chip:has-text("2 folders")').count());
  await page.click('[data-action=toggle-panel][data-key=folders]');
  assert.ok((await page.textContent('.panel')).includes('02_Videos'), 'folders listed');
  assert.strictEqual(await page.locator('.folder-row .chip:has-text("picked on Mac")').count(), 1);
  if (!(await page.locator('[data-action=add-folder]').count())) await page.click('[data-action=toggle-panel][data-key=folders]');
  await page.click('[data-action=add-folder]');
  await page.waitForSelector('text=Pick folders to add');
  await page.click('.dirs button:has-text("My folder")');
  await page.click('[data-action=setup-save]');
  await page.waitForFunction(() => window.__calls.filter((c) => c[0] === 'save').pop()[1].mode === 'add');
  await page.waitForSelector('.home .stile');
  await page.screenshot({ path: shots + '/6-settings.png' });

  // sessions that fit no rule are shown in their own folders, with no group called "Other"
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.evaluate(() => localStorage.setItem('sessionGroups', JSON.stringify({ mode: 'custom', groups: [{ id: 1, name: 'Nothing', type: 'name', value: 'zzzz-nothing' }] })));
  await page.click('.side .brand', { position: { x: 30, y: 30 } });
  await page.waitForTimeout(400);
  assert.strictEqual(await page.locator('.side .ghead:has-text("Other")').count(), 0, 'no group called "Other"');
  const folderHeads = await page.$$eval('.side .ghead .grow', (els) => els.map((e) => e.textContent));
  assert.ok(folderHeads.some((t) => /Level/.test(t)), `the folders are the groups (${folderHeads.join(' | ')})`);
  await page.screenshot({ path: shots + '/34-folder-groups.png', fullPage: true });
  // and each folder folds on its own
  const open0 = await page.locator('.side .nav.sess').count();
  await page.click('.side .ghead:has-text("Level") >> nth=0');
  await page.waitForTimeout(250);
  const shut = await page.locator('.side .nav.sess').count();
  assert.ok(shut < open0, `a folder can be folded (${open0} → ${shut})`);
  await page.click('.side .ghead:has-text("Level") >> nth=0');
  await page.waitForTimeout(250);
  assert.strictEqual(await page.locator('.side .nav.sess').count(), open0, 'and opened again');
  // the start page has a way back
  await page.click('.side .brand', { position: { x: 30, y: 30 } });
  await page.waitForSelector('[data-action=go-back]');
  await page.click('[data-action=go-back]');
  await page.waitForTimeout(200);
  assert.strictEqual(await page.locator('.home').count(), 0, 'back leaves the start page');

  // --- the left column has no remove cross; folders are removed in Settings ---
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  await page.hover('.side .nav.sess >> nth=0');
  assert.strictEqual(await page.locator('.side .sess-x').count(), 0, 'no × on the folders in the left column');
  const removeCalls = () => page.evaluate(() => window.__calls.filter((c) => c[0] === 'removeRoot').length);
  await page.click('[data-action=open-settings]');
  await page.click('.stab[data-tab=library]');
  await page.click('.stab[data-tab=accounts]');
  await page.click('[data-action=ask-logout]');
  await page.waitForSelector('.ask-pop:has-text("Disconnect kDrive?")');
  await page.screenshot({ path: shots + '/43-ask.png' });
  await page.click('.ask-pop [data-action=ask-no]');
  assert.strictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'logout').length), 0, 'Cancel keeps kDrive connected');
  await page.click('.stab[data-tab=library]');
  if (!(await page.locator('[data-action=root-remove]').count())) await page.click('[data-action=toggle-panel][data-key=folders]');
  await page.click('[data-action=root-remove] >> nth=0');
  await page.waitForSelector('.ask-pop:has-text("Take this folder out of SmarTag?")');
  await page.click('.ask-pop [data-action=ask-yes]');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'removeRoot'));
  // the same list of folders, with a way out, inside the kDrive folder picker — and a way back
  if (!(await page.locator('[data-action=add-folder]').count())) await page.click('[data-action=toggle-panel][data-key=folders]');
  await page.click('[data-action=add-folder]');
  await page.waitForSelector('.gpick');
  await page.screenshot({ path: shots + '/44-picker-roots.png' });
  if (await page.locator('.gpick .have-roots .wx').count()) {
    await page.click('.gpick .have-roots .wx >> nth=0');
    await page.waitForSelector('.ask-pop:has-text("Take this folder out")');
    await page.click('.ask-pop [data-action=ask-no]');
    assert.strictEqual(await page.locator('.gpick').count(), 1, 'the picker stays open after Cancel');
  }
  await page.click('.gpick [data-action=kpick-close]');
  await page.waitForTimeout(150);
  assert.strictEqual(await page.locator('.gpick').count(), 0, 'the kDrive window closes');

  // --- the left column: folders as a tree, and sessions you can drag into another order ---
  await page.click('[data-action=close-settings], [data-action=open-home]').catch(() => {});
  await page.waitForTimeout(200);
  const names0 = await page.$$eval('.side .nav.sess.sdrag', (els) => els.map((e) => e.dataset.id));
  if (names0.length > 1) {
    const a0 = '.side .nav.sess.sdrag >> nth=0';
    const b0 = '.side .nav.sess.sdrag >> nth=1';
    const second = await page.locator(b0).getAttribute('data-id');
    await page.locator(b0).hover();
    await page.mouse.down();
    await page.locator(a0).hover();
    await page.locator(a0).hover();
    await page.mouse.up();
    await page.waitForTimeout(250);
    assert.strictEqual(await page.locator('.side .nav.sess.sdrag').first().getAttribute('data-id'), second, 'the session you dragged is first now');
  }

  // --- the four theme layouts, and the reading switch only where the pictures are ---
  assert.strictEqual(await page.locator('.side [data-action=toggle-ocr]').count(), 0, 'no reading switch in the left column');
  await tools();
  assert.strictEqual(await page.locator('.side [data-action=set-layout]').count(), 3, 'three layouts');
  await tools();
  assert.strictEqual(await page.locator('.side [data-action=fold-themes]').count(), 1, 'plus the fold button (bottom row)');
  await tools();
  await page.click('.side [data-action=set-layout][data-layout=list]');
  await page.waitForSelector('.side-themes.tb-list');
  const openH = (await page.locator('.side .side-scroll').boundingBox()).height;
  // the fourth button folds the whole theme area away, like minimising a window
  await tools();
  await page.click('.side [data-action=fold-themes]');
  await page.waitForFunction(() => !document.querySelector('.side .side-themes'));
  await page.screenshot({ path: shots + '/45-folded.png' });
  // and picking a layout brings the themes back
  await tools();
  await page.click('.side [data-action=set-layout][data-layout=list]');
  await page.waitForSelector('.side .side-themes');
  assert.ok((await page.locator('.side .side-scroll').boundingBox()).height >= openH - 1, 'and they come back');

  // --- reading text in pictures: switch, suggestions (never automatic), words, search ---
  await openSession('07_260530');
  await page.evaluate(() => document.querySelector('.card .open').click());
  await page.waitForSelector('.viewer');
  await page.click('.viewer [data-action=toggle-ocr]');
  await page.waitForSelector('.viewer .scan-btn.on');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'ocrEnqueue'));
  assert.ok((await page.evaluate(() => window.__calls.find((c) => c[0] === 'ocrEnqueue')[1].length)) <= 2, 'only the open picture and the next one');
  await page.waitForSelector('.viewer .sg-b');
  const nSug = await page.locator('.viewer .sg-b').count();
  assert.ok(nSug >= 1, 'suggestions shown');
  await page.screenshot({ path: shots + '/40-suggestions.png' });
  // the panel must not move when the suggestions arrive or a picture has none
  const sideCss = await page.evaluate(() => {
    const st = getComputedStyle(document.querySelector('.v-side'));
    return { gutter: st.scrollbarGutter, overflow: st.overflowY };
  });
  // room for the scrollbar is always kept, otherwise the panel jumps sideways when it grows
  assert.ok(sideCss.gutter === 'stable' || sideCss.overflow === 'scroll', 'panel keeps room for its scrollbar');
  const panelBox = async () => JSON.stringify(await page.locator('.v-side').boundingBox());
  const boxA = await panelBox();
  await page.evaluate(() => window.__emitOcr({ status: { running: true, starting: false, done: 1, total: 9, count: 1 }, sugg: {} , replace: true }));
  await page.waitForTimeout(2200);
  assert.strictEqual(await panelBox(), boxA, 'the panel keeps its place while reading');
  await page.evaluate(() => window.__emitOcr({ sugg: { 1: [{ themeId: 3, hits: 1 }] } }));
  await page.waitForTimeout(2200);
  assert.strictEqual(await panelBox(), boxA, 'and when suggestions arrive');
  const ocrTagsBefore = await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').length);
  await page.click('.viewer .sg-x >> nth=0');
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'ocrDismiss'));
  await page.waitForFunction((n) => document.querySelectorAll('.viewer .sg-b').length === n, nSug - 1);
  assert.strictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').length), ocrTagsBefore, 'dismiss tags nothing');
  if (nSug > 1) {
    await page.click('.viewer .sg-b');
    await page.waitForFunction((n) => window.__calls.filter((c) => c[0] === 'setTheme').length === n + 1, ocrTagsBefore);
  }
  assert.strictEqual(await page.locator('#vwWord, .wd, [data-action=vw-text]').count(), 0, 'no extra word boxes in the picture view');
  await page.click('.viewer [data-action=ocr-again]');
  await page.waitForSelector('.toast');
  await page.keyboard.press('Escape');
  // word editor on the theme card
  await tools();
  await page.click('[data-action=open-manage]');
  await page.hover('.tcard >> nth=0');
  await page.click('.tcard >> nth=0 >> [data-action=words-open]');
  await page.waitForSelector('.wordInput');
  await page.fill('.wordInput >> nth=0', 'TDO2, TNY ، TMSO');
  await page.press('.wordInput >> nth=0', 'Enter');
  await page.waitForSelector('.wchip:has-text("TMSO")');
  assert.strictEqual(await page.locator('.wchip:has-text("TNY")').count(), 1);
  await page.screenshot({ path: shots + '/41-words.png' });
  await page.click('[data-action=open-settings]');
  await page.click('.stab[data-tab=brain]');
  await page.waitForSelector('.brain-row:has-text("PSP") >> text=پی اس پی');
  await page.fill('.brain-row:has-text("PSP") .wordInput', 'psp2');
  await page.press('.brain-row:has-text("PSP") .wordInput', 'Enter');
  await page.waitForSelector('.brain-row:has-text("PSP") .wchip:has-text("psp2")');
  // a wrong automatic spelling can be taken away and brought back
  await page.click('.brain-row:has-text("PSP") .autosp .wx');
  await page.waitForSelector('.brain-row:has-text("PSP") [data-action=spell-on]');
  await page.click('.brain-row:has-text("PSP") [data-action=spell-on]');
  await page.waitForSelector('.brain-row:has-text("PSP") .autosp');
  await page.screenshot({ path: shots + '/42-brain.png', fullPage: true });
  // the switch can be pressed again and again without losing a click
  await page.click('[data-action=set-stab][data-tab=library]').catch(() => {});
  await openSession('07_260530');
  await page.evaluate(() => document.querySelector('.card .open').click());
  await page.waitForSelector('.viewer .scan-btn');
  for (let k = 0; k < 4; k++) await page.click('.viewer [data-action=toggle-ocr]');
  assert.strictEqual(await page.locator('.viewer .scan-btn.on').count(), 1, 'the switch answers every click');
  // a reader update while the mouse is down must not swallow the click
  await page.evaluate(() => window.__emitOcr({ status: { running: true, done: 1, total: 9, count: 1 }, sugg: { 5: [{ themeId: 3, hits: 1 }] } }));
  await page.click('.viewer [data-action=toggle-ocr]');
  assert.strictEqual(await page.locator('.viewer .scan-btn.on').count(), 0, 'a message while reading does not swallow the click');
  await page.keyboard.press('Escape');
  // every folder may be taken out, also the last one
  await page.click('[data-action=open-settings]');
  await page.click('.stab[data-tab=library]');
  if (!(await page.locator('[data-action=add-folder]').count())) await page.click('[data-action=toggle-panel][data-key=folders]');
  await page.click('[data-action=add-folder]');
  await page.waitForSelector('.gpick .have-roots .wx');
  for (let left = await page.locator('.gpick .have-roots .wx').count(); left > 0; left--) {
    await page.click('.gpick .have-roots .wx >> nth=0');
    await page.click('.ask-pop [data-action=ask-yes]');
    await page.waitForFunction((n) => document.querySelectorAll('.gpick .have-roots .wx').length === n, left - 1);
  }
  assert.strictEqual(await page.locator('.gpick .have-roots').count(), 0, 'the last folder can go too');
  assert.strictEqual(await page.evaluate(() => window.__calls.filter((c) => c[0] === 'logout').length), 0, 'and you stay signed in');
  // and there is always a way back to the app, also with no folder left
  if (await page.locator('.gpick [data-action=kpick-close]').count()) await page.click('.gpick [data-action=kpick-close]');
  await page.waitForTimeout(200);
  assert.strictEqual(await page.locator('.gpick').count(), 0, 'the folder window closes');
  assert.strictEqual(await page.locator('.side .nav.sess').count(), 0, 'and the sessions of the removed folders are gone');
  assert.ok(await page.locator('.empty-folders, .settings').count(), 'Settings is where you land');

  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('ui tests passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
