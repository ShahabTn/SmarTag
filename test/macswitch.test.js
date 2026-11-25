// node test/macswitch.test.js — tags survive when your folders are re-chosen "on my Mac" instead of "in kDrive",
// and a JSON backup can be imported again (replace, or added to what you have).
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { makeFake } = require('./fake-kdrive');
const { KDrive } = require('../src/main/kdrive');
const { Library } = require('../src/main/library');
const { ThemeStore } = require('../src/main/themes');

(async () => {
  const fake = makeFake();
  await new Promise((r) => fake.server.listen(0, r));
  const base = 'http://127.0.0.1:' + fake.server.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'macswitch-'));
  const kd = new KDrive({ token: 'TOKEN', driveId: 7, baseUrl: base, cacheDir: path.join(tmp, 'cache') });
  const store = new ThemeStore({ file: path.join(tmp, 'themes.json'), backupDir: path.join(tmp, 'Backups') }).load();
  const tagsOf = (snap) => {
    const out = {};
    for (const list of Object.values(snap.files)) for (const f of list) if (f.categories.length || f.note) out[f.name] = { themes: f.categories.slice().sort(), note: f.note || '' };
    return out;
  };

  // 1) folders chosen IN KDRIVE: the pictures folder + one session folder on its own, tag a few files
  const rootsKdrive = [{ id: 100, name: '01_Pictures (1-30)' }, { id: 600, name: '02_Videos' }];
  const lib1 = new Library({ kd, store, indexFile: path.join(tmp, 'i1.json'), roots: rootsKdrive });
  await lib1.refresh();
  lib1.createTheme('PSP', '#f5b942');
  lib1.createTheme('SMT', '#5b9cf5');
  const [psp, smt] = store.themes.map((t) => t.id);
  lib1.setTheme(psp, [301, 302, 332], true);
  lib1.setTheme(smt, [302, 601, 312], true);
  lib1.setNote(321, '01:28:00 SMT starts');
  const before = tagsOf(lib1.snapshot());
  assert.strictEqual(Object.keys(before).length, 6, 'tagged: 0101, 0102, 0202, 0602, Lesson 01, lesson.mp4 (note)');
  const fileCats = JSON.stringify([...fake.files.values()].map((f) => f.cats));

  // 2) the same folders chosen ON THE MAC (kDrive app sync folder) — old and new macOS places
  const macPaths = [
    '/Users/shahab/kDrive/01_Pictures (1-30)',
    '/Users/shahab/Library/CloudStorage/kDrive-shahab.tanhaei/02_Videos',
    '/Users/shahab/kDrive/01_Pictures (1-30)/02_260105', // one session folder on its own
  ];
  const found = [];
  for (const p of macPaths) found.push(await kd.findFolderForLocalPath(p));
  assert.deepStrictEqual(found.map((f) => Number(f.id)), [100, 600, 202], 'Mac folders = the very same kDrive folders (same ids)');

  // 3) a fresh library from the Mac-chosen folders, same themes store → every tag and note is still there
  const rootsMac = found.slice(0, 2).map((f) => ({ id: Number(f.id), name: f.path.split(' / ').pop() }));
  const lib2 = new Library({ kd, store, indexFile: path.join(tmp, 'i2.json'), roots: rootsMac });
  const snap2 = await lib2.refresh();
  assert.strictEqual(snap2.relinked, 0, 'nothing had to be matched again: the ids are identical');
  assert.deepStrictEqual(tagsOf(snap2), before, 'all tags and notes intact after switching to Mac folders');

  // a single session folder chosen on the Mac keeps its tags too
  const lib3 = new Library({ kd, store, indexFile: path.join(tmp, 'i3.json'), roots: [{ id: 202, name: '02_260105' }] });
  const t3 = tagsOf(await lib3.refresh());
  assert.deepStrictEqual(t3['0202.png'], before['0202.png']);
  assert.strictEqual(t3['0102.png'], undefined, 'other session not in this folder');
  assert.deepStrictEqual(t3['lesson.mp4'], before['lesson.mp4']);

  // removing a folder and adding it again: tags come back (they are never deleted with the folder)
  const lib4 = new Library({ kd, store, indexFile: path.join(tmp, 'i4.json'), roots: [{ id: 600, name: '02_Videos' }] });
  await lib4.refresh();
  const lib5 = new Library({ kd, store, indexFile: path.join(tmp, 'i5.json'), roots: rootsMac });
  assert.deepStrictEqual(tagsOf(await lib5.refresh()), before);

  // a folder that is NOT synced from kDrive is refused, not guessed
  await assert.rejects(kd.findFolderForLocalPath('/Users/shahab/Desktop/random stuff'));
  assert.strictEqual(JSON.stringify([...fake.files.values()].map((f) => f.cats)), fileCats, 'kDrive categories untouched');

  // 4) JSON backup: export, wipe, import (replace) → everything back
  const backup = store.exportJson();
  const parsed = JSON.parse(backup);
  assert.ok(parsed.themes.length === 2 && Object.keys(parsed.pictures).length === 6, 'backup holds themes + tagged files + notes');
  assert.strictEqual(parsed.pictures['301'].name, '0101.png');
  assert.strictEqual(parsed.pictures['301'].session, '01_260103', 'folder + file name kept, to find files again');
  lib5.setTheme(psp, [301, 302, 332], false);
  lib5.setTheme(smt, [302, 601, 312], false);
  lib5.setNote(321, '');
  assert.deepStrictEqual(tagsOf(lib5.snapshot()), {});
  store.importJson(backup);
  assert.deepStrictEqual(tagsOf(lib5.snapshot()), before, 'replace: back exactly');

  // 5) import ADDED to current tags: same theme names are joined, new ones added, nothing removed
  store.importJson(backup);
  lib5.createTheme('Order block', '#4fc6c9');
  const ob = store.themes.find((t) => t.name === 'Order block').id;
  lib5.setTheme(ob, [303], true);
  lib5.setTheme(psp, [301], false); // removed here, still in the backup
  const other = JSON.parse(backup);
  other.themes.push({ id: 9, name: 'London open', color: '#f78fc4' });
  other.pictures['311'] = { themes: [9], name: '0201.png', session: '02_260105' };
  other.pictures['321'].note = 'second note';
  const r = store.mergeJson(JSON.stringify(other));
  assert.deepStrictEqual(r, { themesAdded: 1, files: 7 });
  const merged = tagsOf(lib5.snapshot());
  const name = (id) => store.themes.find((t) => t.id === id).name;
  assert.deepStrictEqual(merged['0101.png'].themes.map(name), ['PSP'], 'PSP came back from the backup');
  assert.deepStrictEqual(merged['0103.png'].themes.map(name), ['Order block'], 'own new tag kept');
  assert.deepStrictEqual(merged['0201.png'].themes.map(name), ['London open'], 'new theme from the backup');
  assert.strictEqual(merged['lesson.mp4'].note, '01:28:00 SMT starts\nsecond note', 'notes kept, the other one added');
  assert.strictEqual(store.themes.filter((t) => t.name === 'PSP').length, 1, 'no duplicate theme');

  // 6) import into a library where the files got NEW ids (e.g. re-uploaded): found again by folder + file name
  const moved = JSON.parse(backup);
  moved.pictures = { 999301: moved.pictures['301'] };
  const st2 = new ThemeStore({ file: path.join(tmp, 't2.json'), backupDir: path.join(tmp, 'B2') }).load();
  st2.importJson(JSON.stringify(moved));
  const lib6 = new Library({ kd, store: st2, indexFile: path.join(tmp, 'i6.json'), roots: rootsMac });
  await lib6.refresh();
  assert.strictEqual(lib6.relink(), 0);
  assert.deepStrictEqual(tagsOf(lib6.snapshot())['0101.png'].themes.map((id) => st2.themes.find((t) => t.id === id).name), ['PSP'], 'relinked by folder + name');

  fake.server.close();
  console.log('mac-switch + json import tests passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
