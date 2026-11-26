// node test/scale.test.js — a much bigger library than today's (≈12,500 files in 201 sessions, one
// session with 2,500 pictures): reading kDrive, tagging, notes, saving, sync, JSON, exports, backup check.
// Fails if anything breaks or gets too slow, so every future version is checked against it.
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { makeFake } = require('./fake-kdrive');
const { KDrive } = require('../src/main/kdrive');
const { Library } = require('../src/main/library');
const { ThemeStore } = require('../src/main/themes');
const { RemoteSync } = require('../src/main/sync');
const report = require('../src/main/report');
const docs = require('../src/main/docs');
const compare = require('../src/main/compare');

const SESSIONS = 200;
const PER = 50;
const BIG = 2500;
const times = [];
async function timed(label, limitMs, fn) {
  const t = Date.now();
  const r = await fn();
  const ms = Date.now() - t;
  times.push([label, ms, limitMs]);
  assert.ok(ms <= limitMs, `${label} took ${ms} ms (limit ${limitMs} ms)`);
  return r;
}

(async () => {
  let nextId = 100000;
  const fake = makeFake({
    pageSize: 200,
    build: (add) => {
      for (let s = 1; s <= SESSIONS; s++) {
        const sid = nextId++;
        add(sid, 100, `${String(s).padStart(3, '0')}_2601${String(s % 28 + 1).padStart(2, '0')}`, 'dir', { last_modified_at: 1000 + s });
        for (let k = 1; k <= PER; k++) add(nextId++, sid, `${String(s).padStart(3, '0')}${String(k).padStart(2, '0')}.png`, 'file');
        if (s % 20 === 0) add(nextId++, sid, `lesson ${s}.mp4`, 'file', { mime_type: 'video/mp4' });
      }
      const big = nextId++;
      add(big, 100, '999_huge_session', 'dir', { last_modified_at: 5000 });
      for (let k = 1; k <= BIG; k++) add(nextId++, big, `huge_${String(k).padStart(4, '0')}.png`, 'file');
    },
  });
  await new Promise((r) => fake.server.listen(0, r));
  const base = 'http://127.0.0.1:' + fake.server.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'scale-'));
  const kd = new KDrive({ token: 'TOKEN', driveId: 7, baseUrl: base, cacheDir: path.join(tmp, 'cache'), perMinute: 1e6 });
  const store = new ThemeStore({ file: path.join(tmp, 'themes.json'), backupDir: path.join(tmp, 'Backups') }).load();
  const lib = new Library({ kd, store, indexFile: path.join(tmp, 'index.json'), roots: [{ id: 100, name: '01_Pictures (1-30)' }] });

  // 1) read everything from kDrive (paged listings)
  const snap = await timed('first read of the library', 60000, () => lib.refresh());
  const total = Object.values(snap.files).reduce((a, l) => a + l.length, 0);
  const expected = 5 + 3 + 1 + 2 + SESSIONS * PER + SESSIONS / 20 + BIG; // + the small sessions of the fake
  assert.strictEqual(total, expected, 'every picture and video found');
  const huge = snap.sessions.find((s) => s.name === '999_huge_session');
  assert.strictEqual(snap.files[huge.id].length, BIG, 'a 2,500-picture session is read completely (many pages)');
  assert.strictEqual(new Set(snap.sessions.map((s) => s.id)).size, snap.sessions.length, 'no session twice');
  const reqs1 = fake.log.length;
  await timed('second read (nothing changed)', 15000, () => lib.refresh());
  assert.ok(fake.log.length - reqs1 <= 5, 'unchanged sessions are not read again (' + (fake.log.length - reqs1) + ' requests)');

  // 2) tagging lots at once, notes
  const allIds = Object.values(snap.files).flat().map((f) => f.id);
  lib.createTheme('PSP', '#f5b942');
  lib.createTheme('SMT', '#5b9cf5');
  const [psp, smt] = store.themes.map((t) => t.id);
  let s2 = await timed('tag 5,000 pictures at once', 3000, () => lib.setTheme(psp, allIds.slice(0, 5000), true));
  s2 = await timed('tag all ' + allIds.length + ' pictures', 5000, () => lib.setTheme(smt, allIds, true));
  const tagged = Object.values(s2.files).flat().filter((f) => f.categories.includes(smt)).length;
  assert.strictEqual(tagged, allIds.length, 'every picture got the theme');
  await timed('100 single taggings', 20000, async () => {
    for (let i = 0; i < 100; i++) lib.setTheme(psp, [allIds[6000 + i]], true);
  });
  await timed('50 notes', 20000, async () => {
    for (let i = 0; i < 50; i++) lib.setNote(allIds[i * 17], `note ${i}: London sweep, PSP\n01:${String(i).padStart(2, '0')}:00 entry`);
  });
  lib.setSessionNote(huge.id, 'The big one');
  const snap3 = await timed('build the window data (snapshot)', 1500, () => lib.snapshot());
  const bytes = Buffer.byteLength(JSON.stringify(snap3));
  times.push(['  window data size', Math.round(bytes / 1024) + ' KB', '']);
  assert.ok(bytes < 12 * 1024 * 1024, 'window data stays reasonable');
  assert.strictEqual(snap3.sessions.find((s) => s.id === huge.id).note, 'The big one');

  // 3) the themes file: saved, reloaded, synced to kDrive (several MB), exported + imported
  const fileBytes = fs.statSync(path.join(tmp, 'themes.json')).size;
  times.push(['  themes file size', Math.round(fileBytes / 1024) + ' KB', '']);
  const reload = await timed('reload the themes file', 2000, () => new ThemeStore({ file: path.join(tmp, 'themes.json'), backupDir: path.join(tmp, 'Backups') }).load());
  assert.strictEqual(Object.keys(reload.data.pictures).length, Object.keys(store.data.pictures).length);
  let info = null;
  const sync = new RemoteSync({ kd, store, folderId: 100, getFileInfo: () => info, setFileInfo: (fi) => (info = fi), delayMs: 10 });
  await timed('save the big themes file to kDrive', 15000, () => sync.saveNow());
  assert.strictEqual(sync.status.state, 'ok', 'saved: ' + (sync.status.text || ''));
  const store2 = new ThemeStore({ file: path.join(tmp, 't2.json'), backupDir: path.join(tmp, 'B2') }).load();
  const sync2 = new RemoteSync({ kd, store: store2, folderId: 100, getFileInfo: () => info, setFileInfo: () => {} });
  assert.strictEqual(await timed('another Mac loads it from kDrive', 15000, () => sync2.start()), 'downloaded');
  assert.strictEqual(Object.keys(store2.data.pictures).length, Object.keys(store.data.pictures).length, 'all tags arrived');
  const json = store.exportJson();
  await timed('JSON import (replace)', 3000, () => store2.importJson(json));
  await timed('JSON import (add to my tags)', 5000, () => store2.mergeJson(json));
  assert.strictEqual(store2.themes.length, 2, 'no duplicate themes after adding the same file');

  // 4) files got new ids (e.g. re-uploaded): found again by folder + name
  const moved = JSON.parse(json);
  const fresh = {};
  for (const [id, p] of Object.entries(moved.pictures)) fresh[String(Number(id) + 10000000)] = p;
  moved.pictures = fresh;
  const store3 = new ThemeStore({ file: path.join(tmp, 't3.json'), backupDir: path.join(tmp, 'B3') }).load();
  store3.importJson(JSON.stringify(moved));
  const lib3 = new Library({ kd, store: store3, indexFile: path.join(tmp, 'index.json'), roots: [{ id: 100, name: '01_Pictures (1-30)' }] });
  await lib3.refresh();
  const after = Object.values(lib3.snapshot().files).flat().filter((f) => f.categories.length).length;
  assert.strictEqual(after, allIds.length, 'every tag found again by folder + file name');

  // 5) exports
  const rows = await timed('export list (rows)', 3000, () => report.buildRows({ sessions: lib.data.sessions, files: lib.snapshot().files, roots: [{ id: 100, path: 'Private / 01_Pictures (1-30)' }], store }));
  assert.strictEqual(rows.length, allIds.length);
  await timed('Excel / CSV export', 3000, () => report.toCsv(rows));
  await timed('PDF page (HTML) export', 5000, () => report.toHtml(rows, {}));
  const docx = await timed('Word export', 60000, () => docs.makeDocx(report.toSpec(rows, {})));
  assert.ok(docx.length > 10000, 'Word file made');

  // 6) backup check with 12,500 files on each side
  const kFiles = Object.values(lib.data.files).flat().map((f, i) => ({ path: 'S/' + f.name, size: 1000 + (i % 7) }));
  const gFiles = kFiles.filter((_, i) => i % 97 !== 0).map((f, i) => (i % 501 === 0 ? Object.assign({}, f, { size: f.size + 1 }) : f));
  const r = await timed('backup check (compare)', 3000, () => compare.compareTrees({ files: kFiles, dirs: [] }, { files: gFiles, dirs: [] }));
  assert.strictEqual(r.missing.length, kFiles.filter((_, i) => i % 97 === 0).length, 'missing files found exactly');

  fake.server.close();
  for (const [l, ms, lim] of times) console.log('  ' + l.padEnd(42) + String(ms).padStart(8) + (typeof ms === 'number' ? ' ms' : '') + (lim ? '   (limit ' + lim + ')' : ''));
  console.log('scale tests passed — ' + allIds.length + ' files, ' + snap.sessions.length + ' sessions');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
