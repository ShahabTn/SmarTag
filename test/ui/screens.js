// node test/ui/screens.js <outDir> — screenshots for the README, with made-up chart pictures (no real data).
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const out = process.argv[2] || path.join(__dirname, '../../docs/screenshots');
fs.mkdirSync(out, { recursive: true });

// fills every kimg:// picture with a generated candlestick chart (same picture for the same file id)
function fakeCharts() {
  const cache = new Map();
  function chart(id, w, h) {
    let seed = (Number(id) * 9301 + 49297) % 233280;
    const rnd = () => ((seed = (seed * 9301 + 49297) % 233280) / 233280);
    const n = 46;
    const cw = (w - 70) / n;
    let p = 100 + rnd() * 20;
    const c = [];
    const drift = (rnd() - 0.5) * 0.9;
    for (let i = 0; i < n; i++) {
      const o = p;
      p = p + drift + (rnd() - 0.5) * 4;
      c.push({ o, c: p, h: Math.max(o, p) + rnd() * 2, l: Math.min(o, p) - rnd() * 2 });
    }
    const hi = Math.max(...c.map((x) => x.h));
    const lo = Math.min(...c.map((x) => x.l));
    const y = (v) => 18 + ((hi - v) / (hi - lo)) * (h - 46);
    let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><rect width="100%" height="100%" fill="#ffffff"/>`;
    for (let g = 1; g < 6; g++) s += `<line x1="0" x2="${w - 60}" y1="${(g * h) / 6}" y2="${(g * h) / 6}" stroke="#eef0f3"/>`;
    s += `<line x1="${w - 60}" x2="${w - 60}" y1="0" y2="${h}" stroke="#d8dbe0"/>`;
    for (let g = 0; g < 6; g++) s += `<text x="${w - 54}" y="${22 + (g * (h - 40)) / 5}" font-size="9" fill="#8a8f98" font-family="Arial">${(hi - (g * (hi - lo)) / 5).toFixed(1)}</text>`;
    const zi = Math.floor(rnd() * (n - 14)) + 4;
    const z = c[zi];
    const kind = Math.floor(rnd() * 3);
    if (kind === 0) s += `<rect x="${8 + zi * cw}" y="${y(z.h + 1)}" width="${cw * 12}" height="${Math.abs(y(z.l - 1) - y(z.h + 1))}" fill="#5b9cf5" opacity=".18"/>`;
    if (kind === 1) s += `<rect x="${8 + zi * cw}" y="0" width="${cw * 6}" height="${h}" fill="#f5b942" opacity=".16"/>`;
    if (kind === 2) s += `<line x1="0" x2="${w - 60}" y1="${y(z.h)}" y2="${y(z.h)}" stroke="#e5534b" stroke-dasharray="5 4"/>`;
    c.forEach((k, i) => {
      const x = 8 + i * cw + cw / 2;
      const up = k.c >= k.o;
      const col = up ? '#26a69a' : '#ef5350';
      s += `<line x1="${x}" x2="${x}" y1="${y(k.h)}" y2="${y(k.l)}" stroke="${col}"/>`;
      s += `<rect x="${x - cw * 0.32}" y="${y(Math.max(k.o, k.c))}" width="${cw * 0.64}" height="${Math.max(1, Math.abs(y(k.o) - y(k.c)))}" fill="${col}"/>`;
    });
    s += `<text x="10" y="${h - 8}" font-size="10" fill="#9aa0a6" font-family="Arial">XAUUSD · 15m</text></svg>`;
    return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s);
  }
  const fix = (img) => {
    const m = /^kimg:\/\/(\w+)\/(\d+)/.exec(img.getAttribute('src') || '');
    if (!m) return;
    const big = m[1] === 'preview';
    const key = m[2] + (big ? 'b' : 's');
    if (!cache.has(key)) cache.set(key, chart(m[2], big ? 1400 : 480, big ? 860 : 300));
    img.src = cache.get(key);
  };
  const logo = () => document.querySelectorAll('img[src="logo.svg"]').forEach((i) => (i.src = '../../src/renderer/logo.svg'));
  new MutationObserver(() => (document.querySelectorAll('img[src^="kimg:"]').forEach(fix), logo())).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ['src'] });
}

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
  await page.addInitScript(fakeCharts);
  await page.goto('file://' + path.join(__dirname, 'harness.html'));
  const shot = async (name) => {
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(out, name + '.png') });
    console.log('  ' + name + '.png');
  };
  const openSession = async (name) => {
    if (!(await page.locator(`.side .nav.sess[title^="${name}"]`).count())) await page.click('.side .ghead:not(.gopen)');
    await page.click(`.side .nav.sess[title^="${name}"]`);
  };

  // connect + pick the folder
  await page.fill('#tokenInput', 'GOOD');
  await page.keyboard.press('Enter');
  await page.click('[data-action=setup-drive]');
  await page.click('.dirs button:has-text("My folder")');
  await page.click('.dirs button:has-text("01_Pictures (1-30)")');
  await page.waitForSelector('.dirs button:has-text("02_260105")');
  await page.click('[data-action=setup-save]');
  await page.waitForSelector('.home .stile');
  await shot('01-start-page');

  // a session with tagged pictures
  await openSession('03_260216');
  await page.waitForSelector('.card');
  await page.click('.card img >> nth=0');
  await page.click('.card img >> nth=4', { modifiers: ['Shift'] });
  await shot('02-session');
  await page.keyboard.press('Escape');

  // large view: zoom + themes + note
  await page.locator('.card .fname').nth(3).click();
  await page.waitForSelector('#zoombox');
  await page.fill('.v-side textarea', 'London open: sweep of Asia high, then FVG retest.\n01:28 entry after the PSP confirmation.');
  await page.click('[data-action=zoom-in]');
  await shot('03-large-view');
  await page.keyboard.press('Escape');

  // one theme everywhere
  await page.click('.side .nav:has-text("PSP")');
  await page.waitForSelector('.card');
  await shot('04-theme');

  // shortcuts
  await page.keyboard.press('?');
  await page.waitForSelector('.keys-pop');
  await shot('05-shortcuts');
  await page.keyboard.press('Escape');

  // settings: categories + groups
  await page.click('[data-action=open-settings]');
  await page.click('[data-action=cat-add]');
  await page.fill('.crule input[data-field=name]', 'Sessions 3');
  await page.press('.crule input[data-field=name]', 'Enter');
  await page.check('.gpicklist input[data-action=cat-toggle-root][data-id="100"]');
  await page.click('[data-action=cat-pick]');
  await page.click('[data-action=cat-add]');
  await page.fill('.crule >> nth=1 >> input[data-field=name]', 'Lessons');
  await page.press('.crule >> nth=1 >> input[data-field=name]', 'Enter');
  await page.check('.crule >> nth=1 >> input[data-action=cat-toggle-root][data-id="500"]');
  await page.click('.crule >> nth=1 >> [data-action=cat-pick]');
  await shot('06-settings-library');

  // accounts: kDrive + Google Drive
  await page.click('.stab[data-tab=accounts]');
  await page.fill('#gClientId', '123-abc.apps.googleusercontent.com');
  await page.fill('#gClientSecret', 'GOCSPX-x');
  await page.click('[data-action=g-save-client]');
  await page.click('[data-action=g-login]');
  await page.waitForSelector('.acct:has-text("Google Drive") .chip.good');
  await page.check('[data-action=gsync-toggle]');
  await page.waitForSelector('.acct:has-text("Themes saved in Google Drive")');
  await page.waitForTimeout(3500); // let the toast go
  await shot('07-accounts');

  await page.click('.stab[data-tab=export]');
  await shot('08-export-import');

  await page.click('.side .brand-logo');
  await page.waitForSelector('.hc-head');
  await shot('09-start-categories');

  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
