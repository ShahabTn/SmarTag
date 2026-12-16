// node test/ui/stress.test.js — the window with 10,000 pictures in 200 sessions (needs Playwright):
// speed of common actions, select all + tag all + undo, progressive cards, large view, scroll positions,
// and no errors on the page. Fails if anything breaks or gets too slow.
const { chromium } = require('playwright');
const assert = require('assert');
(async () => {
  const b = await chromium.launch();
  const page = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && !/kimg|ERR_UNKNOWN_URL_SCHEME|Failed to load/.test(m.text()) && errors.push(m.text()));
  await page.addInitScript(() => { window.__MOCK_BIG = { sessions: 200, per: 50 }; });
  await page.goto('file://' + require('path').join(__dirname, 'harness.html'));
  await page.fill('#tokenInput', 'GOOD'); await page.keyboard.press('Enter');
  await page.click('[data-action=setup-drive]');
  await page.click('.dirs button:has-text("My folder")');
  await page.click('.dirs button:has-text("01_Pictures (1-30)")');
  await page.waitForSelector('.dirs button');
  const t0 = Date.now();
  await page.click('[data-action=setup-save]');
  await page.waitForSelector('.home .stile');
  console.log('start page shown'.padEnd(36), Date.now() - t0, 'ms');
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
  const time = async (label, fn, limit) => {
    const t = await page.evaluate(() => performance.now());
    await fn();
    const [ms, nodes] = await page.evaluate(async (t0) => { await new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0))); return [performance.now() - t0, document.getElementsByTagName('*').length]; }, t);
    console.log(label.padEnd(36), String(Math.round(ms)).padStart(5), 'ms  DOM', nodes);
    assert.ok(ms < limit, label + ' too slow: ' + Math.round(ms));
  };
  await time('start page again', () => page.click('.side .brand', { position: { x: 30, y: 30 } }), 1500);
  await time('open a session', () => page.click('.side .nav.sess >> nth=3'), 800);
  await time('select a picture', () => page.click('.card .thumb >> nth=0', { position: { x: 20, y: 20 } }), 500);
  await time('tag (key 2)', () => page.keyboard.press('2'), 800);
  await page.waitForTimeout(700);
  await time('open Untagged (~10,000)', () => filt('open-untagged'), 1500);
  const total = await page.textContent('#moreSentinel');
  await time('select all (⌘A)', () => page.keyboard.press('Control+a'), 1500);
  const selText = (await page.textContent('.toolbar')).replace(/\s+/g, ' ');
  console.log('   ', total.trim(), '|', (selText.match(/\d+ items selected/) || ['?'])[0]);
  await time('tag ALL with key 3', () => page.keyboard.press('3'), 3000);
  await page.waitForTimeout(1500);
  const nowUntagged = ((await filtText('open-untagged').catch(() => '?')) || '?').replace(/[^\d?]/g, '');
  console.log('    Untagged count after tagging all:', nowUntagged);
  await time('undo (⌘Z + Enter)', async () => { await page.keyboard.press('Control+z'); await page.keyboard.press('Enter'); }, 3000);
  await page.waitForTimeout(1500);
  const backCount = (await filtText('open-untagged')).replace(/\D/g, '');
  console.log('    Untagged after undo:', backCount);
  assert.strictEqual(backCount, total.match(/of (\d+)/)[1], 'undo brings every picture back to Untagged');
  await time('open theme view (search)', async () => { await search('psp'); }, 2000);
  for (let i = 0; i < 8; i++) { await page.evaluate(() => (document.getElementById('content').scrollTop = 1e9)); await page.waitForTimeout(120); }
  console.log('    cards after scrolling theme view:', await page.locator('.card').count());
  await time('open large view', () => page.click('.card .fname >> nth=0'), 800);
  await time('100× → in large view', async () => { for (let i = 0; i < 100; i++) await page.keyboard.press('ArrowRight'); }, 4000);
  await page.keyboard.press('Escape');
  await time('right-click note', () => page.click('.side .nav.sess >> nth=5', { button: 'right' }), 800);
  await page.keyboard.press('Escape');
  await time('open settings', () => page.click('[data-action=open-settings]'), 1500);
  await time('all notes view', () => page.click('[data-action=open-notes]'), 1500);

  // closing the large view returns to the same place in a long list
  await filt('open-untagged');
  await page.waitForSelector('.card');
  for (let i = 0; i < 3; i++) { await page.evaluate(() => (document.getElementById('content').scrollTop = 1e9)); await page.waitForTimeout(150); }
  await page.evaluate(() => (document.getElementById('content').scrollTop = 5000));
  await page.evaluate(() => { const c = document.getElementById('content'); const r = c.getBoundingClientRect(); const el = [...document.querySelectorAll('.card')].find((x) => { const q = x.getBoundingClientRect(); return q.top > r.top + 50 && q.bottom < r.bottom; }); el.querySelector('.fname').click(); });
  await page.waitForSelector('.viewer');
  assert.strictEqual(await page.locator('#content[data-hidden]').count(), 1, 'the grid is not rebuilt behind the large view');
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.querySelector('.viewer'));
  const back = await page.evaluate(() => document.getElementById('content').scrollTop);
  console.log('    list position before / after the large view: 5000 /', back);
  assert.strictEqual(back, 5000, 'same place in the list after the large view');
  const mem = await page.evaluate(() => (performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : 0));
  console.log('    JS memory used:', mem, 'MB');
  console.log('    page errors:', errors.length ? errors : 'none');
  // the search pop-up lists every theme, not only the first few
  await page.keyboard.press('Control+k');
  await page.waitForSelector('#jumpInput');
  await page.click('.jp-pill:has-text("Themes")');
  const themeRows = await page.locator('.jp-row').count();
  assert.ok(themeRows > 10, 'more than 10 themes are listed in the pop-up, got ' + themeRows);
  assert.strictEqual(await page.locator('.jp-gh').count(), 1, 'the Themes pill shows only themes');
  await page.keyboard.press('Tab');
  assert.match(await page.textContent('.jp-pill.on'), /Sessions/, 'Tab moves to the next pill');
  await page.keyboard.press('Escape');
  assert.strictEqual(errors.length, 0, 'no page errors after the pop-up either');
  await b.close();
  console.log('ui stress tests passed');
})().catch((e) => { console.error(e.message); process.exit(1); });
