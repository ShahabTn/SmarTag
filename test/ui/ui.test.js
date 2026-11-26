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
  // the gold name SmarTag opens the shortcuts too
  await page.click('.side .brand-txt b');
  await page.waitForSelector('.keys-pop');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.keys-pop'));
  const saved = await page.evaluate(() => window.__calls.find((c) => c[0] === 'save')[1]);
  assert.deepStrictEqual(saved, { driveId: '7', driveName: 'Shahab kDrive', rootId: 100, rootPath: 'My folder / 01_Pictures (1-30)', mode: 'replace' });

  // tag bar is hidden by default; show it for the button-based checks below
  assert.strictEqual(await page.locator('.toolbar .tb').count(), 0, 'tag buttons hidden by default');
  await openSession('07_260530');
  assert.match(await page.textContent('h1'), /07_260530/);
  await page.click('[data-action=toggle-bar]');
  await page.waitForSelector('.toolbar .tb');

  // --- select + tag with keyboard ---
  const cards = page.locator('.card .thumb');
  await cards.nth(0).click();
  await cards.nth(3).click({ modifiers: ['Shift'] });
  assert.strictEqual(await page.locator('.card.sel').count(), 4);
  await page.keyboard.press('2'); // PSP
  await page.waitForFunction(() => window.__calls.some((c) => c[0] === 'setTheme'));
  await page.waitForSelector('.tb:not([disabled])');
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
  await page.waitForSelector('.tb:not([disabled])');
  await page.keyboard.press('2');
  await page.waitForFunction(() => window.__calls.filter((c) => c[0] === 'setTheme').length === 3);
  await page.waitForSelector('.tb:not([disabled])');
  await page.keyboard.press('Escape');
  assert.strictEqual(await page.locator('.card.sel').count(), 0);

  // --- search by theme across sessions ---
  await page.fill('#search', 'psp');
  await page.waitForSelector('.group-head');
  assert.match(await page.textContent('h1'), /PSP/);
  const groups = await page.locator('.group-head').count();
  assert.ok(groups >= 2, 'PSP pictures from several sessions');
  assert.strictEqual(await page.inputValue('#search'), 'psp', 'search text kept while typing');
  await page.screenshot({ path: shots + '/3-search-psp.png' });

  // combine themes
  await page.fill('#search', 'psp + smt');
  await page.waitForTimeout(50);
  assert.match(await page.textContent('h1'), /PSP.*SMT/);

  // --- viewer ---
  await page.fill('#search', 'psp');
  await page.locator('.card .fname').first().click();
  await page.waitForSelector('.viewer');
  assert.match(await page.textContent('.v-top'), /1 of/);
  await page.keyboard.press('ArrowRight');
  assert.match(await page.textContent('.v-top'), /2 of/);
  await page.keyboard.press('1'); // SMT on this picture
  await page.waitForFunction(() => window.__calls.filter((c) => c[0] === 'setTheme').length === 4);
  await page.waitForSelector('.v-side .tb:not([disabled])');
  await page.screenshot({ path: shots + '/4-viewer.png' });
  await page.keyboard.press('Escape');
  assert.strictEqual(await page.locator('.viewer').count(), 0);

  // --- manage themes ---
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
  await page.click('.side [data-action=set-layout][data-layout=cols]');
  const pos = await page.evaluate(() => [...document.querySelectorAll('.side-themes .nav')].map((b) => { const r = b.getBoundingClientRect(); return [Math.round(r.x), Math.round(r.y)]; }));
  assert.ok(pos.length >= 8);
  assert.strictEqual(pos[1][0], pos[0][0], 'theme 2 is under theme 1');
  assert.ok(pos[1][1] > pos[0][1]);
  const half = Math.ceil(pos.length / 2);
  assert.ok(pos[half][0] > pos[0][0] && pos[half][1] === pos[0][1], 'next column starts at the top');
  await page.click('.side [data-action=set-layout][data-layout=chips]');
  const lastCall = () => page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').pop());
  const nCalls = () => page.evaluate(() => window.__calls.filter((c) => c[0] === 'setTheme').length);
  let before = await nCalls();
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before);
  assert.strictEqual((await lastCall())[1], ids['Theme 12'], '1 then 2 = theme 12');
  await page.waitForSelector('.tb:not([disabled])');
  // "1" alone waits, then applies theme 1
  before = await nCalls();
  await page.keyboard.press('1');
  await page.waitForSelector('#keybox');
  assert.match(await page.textContent('#keybox'), /^1 → SMT divergence/);
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before);
  assert.strictEqual((await lastCall())[1], ids['SMT divergence'], '1 alone = theme 1 after a short wait');
  assert.strictEqual(await page.locator('#keybox').count(), 0);
  await page.waitForSelector('.tb:not([disabled])');
  // "5" cannot start a two-digit number with 13 themes -> applied at once
  before = await nCalls();
  await page.keyboard.press('5');
  await page.waitForFunction((b) => window.__calls.filter((c) => c[0] === 'setTheme').length > b, before, { timeout: 300 });
  assert.strictEqual((await lastCall())[1], ids['Theme 5']);
  await page.waitForSelector('.tb:not([disabled])');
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
  await page.waitForSelector('.tb:not([disabled])');

  // --- hidden tag bar still allows keys, and shows Undo ---
  await page.click('[data-action=toggle-bar]');
  assert.strictEqual(await page.locator('.toolbar .tb').count(), 0);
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
  await page.click('.nblock [data-action=open-at][data-t="5280"]');
  await page.waitForSelector('#player');
  assert.strictEqual(await page.getAttribute('#player', 'src'), 'kvid://v/501?t=video%2Fmp4', 'time link opens that video');
  await page.screenshot({ path: shots + '/14-from-notes.png' });
  await page.keyboard.press('Escape');
  await page.screenshot({ path: shots + '/15-all-notes.png' });

  // --- search in notes ---
  await page.fill('#search', 'explained');
  await page.waitForSelector('h1:has-text("in notes")');
  assert.strictEqual(await page.locator('.card').count(), 1);
  await page.fill('#search', '');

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
  await page.fill('#search', 'homework');
  await page.waitForSelector('.snote-hit:has-text("03_260216")');
  await page.fill('#search', '');
  await page.click('[data-action=open-notes]');
  await page.waitForSelector('.snote-hit:has-text("London liquidity sweeps")');
  await openSession('03_260216');

  // --- session groups in the left column ---
  assert.deepStrictEqual(await page.$$eval('.side .ghead .grow', (els) => els.map((e) => e.textContent)), ['Sessions 01–10', 'Videos'], 'automatic groups of 10');
  await page.click('.ghead:has-text("Sessions 01–10")');
  await page.waitForFunction(() => !document.querySelector('.side .nav.sess[title^="03_260216"]'));
  await page.click('.ghead:has-text("Sessions 01–10")');
  await page.waitForSelector('.side .nav.sess[title^="03_260216"]');
  // rules in Settings
  await page.click('[data-action=open-settings]');
  await page.waitForSelector('.stab.on[data-tab=library]');
  await page.click('[data-action=grp-edit-tens]');
  await page.waitForSelector('.grule');
  await page.click('[data-action=grp-add]');
  const lastRule = page.locator('.grule').last();
  await lastRule.locator('select[data-field=type]').selectOption('contains');
  await lastRule.locator('input[data-field=text]').fill('_2602');
  await lastRule.locator('input[data-field=text]').press('Enter');
  await lastRule.locator('input[data-field=name]').fill('February');
  await lastRule.locator('input[data-field=name]').press('Tab');
  await page.waitForSelector('.side .ghead:has-text("February")');
  // move "February" to the top so it wins over the number groups
  for (let k = 0; k < 3; k++) {
    const up = page.locator('.grule').last().locator('[data-action=grp-move][data-dir="-1"]');
    if (await up.isEnabled()) await up.click();
  }
  await page.screenshot({ path: shots + '/26-groups-settings.png' });
  const names = await page.$$eval('.side .ghead .grow', (els) => els.map((e) => e.textContent));
  assert.ok(names.includes('February'), 'custom group shows in the left column');
  // top categories: each holds its own folders, groups are made inside each one
  await page.click('[data-action=cat-add]');
  await page.waitForSelector('.crule input[data-field=name]');
  await page.fill('.crule input[data-field=name]', 'Sessions 3');
  await page.press('.crule input[data-field=name]', 'Enter');
  await page.check('.gpicklist input[data-action=cat-toggle-root][data-id="100"]');
  await page.waitForSelector('.side .chead:has-text("Sessions 3")');
  await page.waitForSelector('.side .chead:has-text("Not in a category")');
  assert.strictEqual(await page.locator('.crule textarea[data-field=note]').count(), 0, 'category note locked');
  await page.click('.crule .cnote-wrap .nlock');
  await page.fill('.crule textarea[data-field=note]', 'Level 02-B · Jan–Mar 2026');
  await page.click('.crule .cnote-wrap .nlock'); // lock = saved, reading
  await page.waitForSelector('.crule .note-read:has-text("Level 02-B")');
  await page.waitForSelector('.side .chead:has-text("Sessions 3") .snmark');
  assert.strictEqual(await page.textContent('.side .chead:has-text("Sessions 3") .n'), '7');
  await page.click('[data-action=cat-add]');
  await page.check('.crule >> nth=1 >> input[data-action=cat-toggle-root][data-id="500"]');
  await page.waitForFunction(() => !document.querySelector('.side .chead[data-id=none]'));
  await page.screenshot({ path: shots + '/30-categories.png', fullPage: true });
  // fold the categories box: the header still tells what is inside
  await page.click('[data-action=toggle-panel][data-key=cats]');
  await page.waitForFunction(() => !document.querySelector('.crule'));
  assert.match(await page.textContent('.fold-head[data-key=cats]'), /Sessions 3 · 1 folder · 7 sessions/);
  await page.click('[data-action=toggle-panel][data-key=groups]');
  await page.waitForFunction(() => !document.querySelector('.grule'));
  await page.screenshot({ path: shots + '/33-folded-boxes.png' });
  await page.click('[data-action=toggle-panel][data-key=groups]');
  await page.click('[data-action=toggle-panel][data-key=cats]');
  await page.waitForSelector('.crule');
  // fold a category in the left column
  await page.click('.side .chead:has-text("Sessions 3")');
  await page.waitForFunction(() => !document.querySelector('.side .nav.sess[title^="01_260103"]') && !document.querySelector('.side .ghead[data-key^="c1:"]'));
  await page.click('.side .chead:has-text("Sessions 3")');
  // start page shows the categories
  await page.click('.side .brand', { position: { x: 30, y: 30 } });
  await page.waitForSelector('.hc-head:has-text("Sessions 3")');
  await page.waitForSelector('.hc-note:has-text("Level 02-B")');
  await page.screenshot({ path: shots + '/31-start-categories.png' });
  await page.click('[data-action=open-settings]');
  await page.click('.crule >> nth=1 >> [data-action=cat-del]');
  await page.click('[data-action=cat-del]');
  await page.waitForSelector('.side .sec-head:has-text("SESSIONS")');

  // a new group straight from folders picked on the Mac (e.g. later folders with other names)
  await page.click('.row [data-action=grp-add-folders]');
  await page.waitForSelector('.toast:has-text("2 folders in group")');
  await page.waitForSelector('.grule >> nth=0');
  assert.strictEqual(await page.locator('.grule').first().locator('.gfolder').count(), 2, 'both folders listed in the new group');
  assert.strictEqual(await page.locator('.grule').first().locator('select[data-field=type]').inputValue(), 'manual');
  await page.click('.grule >> nth=0 >> [data-action=grp-drop-folder] >> nth=0');
  assert.strictEqual(await page.locator('.grule').first().locator('.gfolder').count(), 1);
  await page.screenshot({ path: shots + '/28-groups-folders.png', fullPage: true });
  await page.click('[data-action=grp-auto]');
  await page.waitForFunction(() => [...document.querySelectorAll('.side .ghead .grow')].map((e) => e.textContent).join() === 'Sessions 01–10,Videos');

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
  await page.click('.side [data-action=toggle-lock]');
  await page.waitForSelector('.side .lock-btn:not(.on)');
  await page.keyboard.press('Escape');

  // --- several folders at once ---
  await page.click('[data-action=open-settings]');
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
  await page.click('[data-action=open-untagged]');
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

  // the folder list folds away (closed by default), the buttons stay
  await tab('library');
  assert.strictEqual(await page.locator('.folder-row').count(), 0, 'folder list folded');
  assert.ok(await page.locator('.fold-head[data-key=folders] .chip:has-text("2 folders")').count());
  await page.click('[data-action=toggle-panel][data-key=folders]');
  assert.ok((await page.textContent('.panel')).includes('02_Videos'), 'folders listed');
  assert.strictEqual(await page.locator('.folder-row .chip:has-text("picked on Mac")').count(), 1);
  await page.click('[data-action=add-folder]');
  await page.waitForSelector('text=Pick folders to add');
  await page.click('.dirs button:has-text("My folder")');
  await page.click('[data-action=setup-save]');
  await page.waitForFunction(() => window.__calls.filter((c) => c[0] === 'save').pop()[1].mode === 'add');
  await page.waitForSelector('.home .stile');
  await page.screenshot({ path: shots + '/6-settings.png' });

  assert.deepStrictEqual(errors, []);
  await browser.close();
  console.log('ui tests passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
