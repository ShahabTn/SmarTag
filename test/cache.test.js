// node test/cache.test.js — the picture cache: counts kDrive AND Google pictures, stays under its limit,
// and only scans the folder when needed.
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { DiskCache } = require('../src/main/cache');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cache-'));
  const c = new DiskCache(dir, 1); // 1 MB limit
  let scans = 0;
  const realScan = c._scan.bind(c);
  c._scan = async () => (scans++, realScan());
  const put = async (kind, name, kb, age) => {
    fs.mkdirSync(path.join(dir, kind), { recursive: true });
    const f = path.join(dir, kind, name);
    fs.writeFileSync(f, Buffer.alloc(kb * 1024));
    const t = new Date(Date.now() - age * 1000);
    fs.utimesSync(f, t, t);
    c.noteWrite(kb * 1024);
    await (c.pruning || Promise.resolve());
  };
  await put('grid', 'a.img', 200, 50); // first write: one scan to know the size
  assert.strictEqual(scans, 1);
  for (let i = 0; i < 3; i++) await put('grid', 'k' + i + '.img', 100, 40 - i);
  await put('g-grid', 'g1.img', 150, 30); // a Google Drive picture
  assert.strictEqual(scans, 1, 'no scanning while under the limit');
  assert.strictEqual(await c.size(), (200 + 300 + 150) * 1024, 'Google pictures are counted too');
  scans = 0;
  await put('preview', 'big.img', 600, 1); // now over 1 MB
  assert.strictEqual(scans, 1, 'over the limit: one scan + clean-up');
  const left = await c.size();
  assert.ok(left <= 1024 * 1024 * 0.9, 'back under the limit (with some room)');
  assert.ok(!fs.existsSync(path.join(dir, 'grid', 'a.img')), 'the oldest picture went first');
  assert.ok(fs.existsSync(path.join(dir, 'preview', 'big.img')), 'the newest stays');
  await c.clear();
  assert.strictEqual(await c.size(), 0);
  assert.ok(!fs.existsSync(path.join(dir, 'g-grid')), 'Clear also removes Google pictures');
  console.log('picture cache tests passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
