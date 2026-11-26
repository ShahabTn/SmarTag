// node test/sync.test.js — start-up check: tags made WHILE SmarTag compares with kDrive are never lost.
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { RemoteSync } = require('../src/main/sync');
const { ThemeStore } = require('../src/main/themes');

(async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'sync-'));
  const store = new ThemeStore({ file: path.join(dir, 't.json'), backupDir: path.join(dir, 'b') }).load();
  store.create('PSP', '#f5b942');
  const psp = store.themes[0].id;
  store.data.updatedAt = 1000;
  // kDrive has a NEWER file from another Mac: PSP on picture 1 and a new theme SMT on picture 2
  const remote = JSON.parse(store.toText());
  remote.updatedAt = 5000;
  remote.themes.push({ id: 7, name: 'SMT', color: '#5b9cf5' });
  remote.pictures = { 1: { themes: [psp], name: 'a.png', session: 's1' }, 2: { themes: [7], name: 'b.png', session: 's1' } };
  let uploaded = null;
  let release;
  const slow = new Promise((r) => (release = r));
  const kd = {
    downloadText: async () => {
      await slow; // kDrive is slow to answer…
      return JSON.stringify(remote);
    },
    findThemesFile: async () => ({ id: 99, parentId: 5 }),
    saveThemesFile: async (folder, text) => ((uploaded = JSON.parse(text)), { id: 99 }),
  };
  const sync = new RemoteSync({ kd, store, folderId: 5, getFileInfo: () => ({ id: 99, parentId: 5 }), setFileInfo: () => {}, delayMs: 10 });
  const started = sync.start();
  // …and meanwhile you tag picture 3 with PSP
  const cur = { themes: [psp], name: 'c.png', session: 's1' };
  store.data.pictures[3] = cur;
  store.save();
  release();
  assert.strictEqual(await started, 'downloaded');
  const names = (id) => (store.data.pictures[id] || { themes: [] }).themes.map((t) => store.data.themes.find((x) => x.id === t).name);
  assert.deepStrictEqual(names(3), ['PSP'], 'the tag you made during the check is kept');
  assert.deepStrictEqual(names(2), ['SMT'], 'the other Mac’s tags arrived too');
  assert.deepStrictEqual(names(1), ['PSP']);
  assert.ok(uploaded && uploaded.pictures['3'] && uploaded.pictures['2'], 'the combined themes went back to kDrive');
  assert.strictEqual(sync.status.text, 'Themes combined with kDrive');

  // normal case still: nothing changed locally, remote newer → loaded as is
  const store2 = new ThemeStore({ file: path.join(dir, 't2.json'), backupDir: path.join(dir, 'b2') }).load();
  store2.create('X', '#fff');
  store2.data.updatedAt = 1000;
  const kd2 = { downloadText: async () => JSON.stringify(remote), findThemesFile: async () => null, saveThemesFile: async () => ({ id: 1 }) };
  const s2 = new RemoteSync({ kd: kd2, store: store2, folderId: 5, getFileInfo: () => ({ id: 99 }), setFileInfo: () => {} });
  assert.strictEqual(await s2.start(), 'downloaded');
  assert.strictEqual(store2.data.updatedAt, 5000, 'replaced by the newer kDrive file');
  assert.ok(!store2.data.themes.some((t) => t.name === 'X'));
  console.log('sync start-up tests passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
