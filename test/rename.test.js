// node test/rename.test.js — a folder renamed on the drive (e.g. "(1-30)" -> "(1-33)") shows its new
// name after a refresh, also when that folder did not change (incremental refresh).
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { Library } = require('../src/main/library');
const { ThemeStore } = require('../src/main/themes');

(async () => {
  const state = { 1: { name: 'Pictures (1-30)', dirs: [2] }, 2: { name: '31_a', media: ['a.png'] } };
  const kd = {
    async listOne(id) {
      const f = state[id];
      return {
        media: (f.media || []).map((n, i) => ({ id: id * 100 + i, name: n, type: 'file', kind: 'image', sub: '', modified: 1 })),
        dirs: (f.dirs || []).map((d) => ({ id: d, name: state[d].name, type: 'dir', modified: 5 })),
      };
    },
  };
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ren-'));
  const store = new ThemeStore({ file: path.join(tmp, 't.json'), backupDir: path.join(tmp, 'b') }).load();
  const lib = new Library({ kd, store, roots: [{ id: 1, name: 'Pictures (1-30)', path: 'Pictures (1-30)' }], indexFile: path.join(tmp, 'i.json') });
  await lib.refresh();
  assert.ok(lib.data.sessions.some((s) => s.name === '31_a'));
  state[2].name = '31_b'; // same date: only the name changed
  await lib.refresh();
  assert.ok(lib.data.sessions.some((s) => s.name === '31_b'), 'renamed leaf folder shows its new name');
  lib.roots[0].name = lib.roots[0].path = 'Pictures (1-33)';
  await lib.refresh();
  assert.ok(lib.data.sessions.every((s) => !String(s.path).includes('1-30') && String(s.path).includes('1-33')), 'paths carry the new root name');
  console.log('rename test passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
