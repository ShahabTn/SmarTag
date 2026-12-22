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
  // notes for session folders: saved, found by folder name (Google Drive copy), exported + imported
  const st = new ThemeStore({ file: path.join(dir, 's.json'), backupDir: path.join(dir, 'sb') }).load();
  assert.ok(st.isEmpty);
  st.setSessionNote({ id: 202, name: '02_260105' }, 'London sweeps\nHomework');
  assert.ok(!st.isEmpty, 'a session note alone is worth saving');
  assert.strictEqual(st.sessionNote({ id: 202, name: '02_260105' }), 'London sweeps\nHomework');
  assert.strictEqual(st.sessionNote({ id: -55, name: '02_260105' }), 'London sweeps\nHomework', 'Google copy: found by folder name');
  st.setSessionNote({ id: -55, name: '02_260105' }, 'Edited in the Google copy');
  assert.deepStrictEqual(Object.keys(st.data.sessions), ['202'], 'edits the same note, no duplicate');
  const st2 = new ThemeStore({ file: path.join(dir, 's.json'), backupDir: path.join(dir, 'sb') }).load();
  assert.strictEqual(st2.sessionNote({ id: 202, name: 'x' }), 'Edited in the Google copy', 'kept after restart');
  const exp = st2.exportJson();
  assert.strictEqual(JSON.parse(exp).sessions['202'].note, 'Edited in the Google copy', 'in the JSON export');
  st2.setSessionNote({ id: 202, name: '02_260105' }, '');
  assert.strictEqual(st2.sessionNote({ id: 202, name: '02_260105' }), '', 'empty text deletes it');
  st2.mergeJson(exp);
  assert.strictEqual(st2.sessionNote({ id: 202, name: '02_260105' }), 'Edited in the Google copy', 'JSON import (add) brings it back');
  st2.setSessionNote({ id: 202, name: '02_260105' }, 'Mine');
  st2.mergeJson(exp);
  assert.strictEqual(st2.sessionNote({ id: 202, name: '02_260105' }), 'Mine\nEdited in the Google copy', 'different note added below');

  console.log('sync start-up + session note tests passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

// the themes file belongs in the main folder, even when an old copy sits deep inside the library
(async () => {
  const { RemoteSync } = require('../src/main/sync');
  const { ThemeStore } = require('../src/main/themes');
  const saves = [];
  const home = require('fs').mkdtempSync(require('path').join(require('os').tmpdir(), 'home-'));
  const store = new ThemeStore({ file: require('path').join(home, 't.json'), backupDir: require('path').join(home, 'b') });
  store.data = { updatedAt: 2000, themes: [{ id: 1, name: 'PSP', color: '#fff', words: [] }], pictures: {}, sessions: {} };
  const kd = {
    findThemesFile: async () => ({ id: 77, parentId: 9999 }), // an old copy in a session folder
    downloadText: async () => JSON.stringify({ updatedAt: 1000, themes: [], pictures: {}, sessions: {} }),
    saveThemesFile: async (folder, text) => {
      saves.push(folder);
      return { id: 78 };
    },
  };
  let info = null;
  const sync = new RemoteSync({
    kd,
    store,
    folderId: 5, // the main folder
    getFileInfo: () => info,
    setFileInfo: (x) => (info = x),
    delayMs: 5,
  });
  await sync.start();
  const assert = require('assert');
  assert.deepStrictEqual(saves, [5], 'saved in the main folder, not in the session folder it was found in');
  assert.strictEqual(info.parentId, 5, 'and it remembers the main folder');
  console.log('themes file saved in the main folder — ok');
})();
