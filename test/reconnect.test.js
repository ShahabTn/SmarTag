// node test/reconnect.test.js — lost drive: tags and notes are found again by folder + name, or name + size.
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { ThemeStore, cleanPalette } = require('../src/main/themes');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rc-'));
const store = new ThemeStore({ file: path.join(dir, 't.json'), backupDir: path.join(dir, 'b') }).load();
store.create('PSP', '#f5b942');
store.create('SMT', '#5b9cf5');
const [psp, smt] = store.themes.map((t) => t.id);
// old drive: ids 1..6, sizes known
const old = [
  { id: 1, name: '0101.png', session: 'S1', size: 111 },
  { id: 2, name: '0102.png', session: 'S1', size: 222 },
  { id: 3, name: '0201.png', session: 'S2', size: 333 }, // folder will be renamed
  { id: 4, name: 'dup.png', session: 'S3', size: 444 }, // two files with this name and size later
  { id: 5, name: 'gone.png', session: 'S3', size: 555 }, // not in the new drive
  { id: 6, name: 'sub/x.png', session: 'S1', size: 666 },
];
store.set(psp, old.slice(0, 5), true);
store.set(smt, [old[5]], true);
store.setNote(old[0], '00:10 note stays');
assert.strictEqual(store.data.pictures[1].size, 111, 'size is stored with the tag');
const entries = Object.keys(store.data.pictures).length;

// the new drive: all ids different
const fresh = [
  { id: 101, name: '0101.png', session: 'S1', size: 111 }, // same folder + name
  { id: 102, name: '0102.png', session: 'S1', size: 222 },
  { id: 103, name: '0201.png', session: 'S2-renamed', size: 333 }, // other folder, same name + size
  { id: 104, name: 'dup.png', session: 'S3', size: 444 }, // same folder + name
  { id: 106, name: 'sub/x.png', session: 'S1', size: 666 },
  { id: 107, name: 'other.png', session: 'S9', size: 1 },
];
// look only
let r = store.reconnect(fresh, false);
assert.deepStrictEqual({ total: r.total, live: r.live, byPath: r.byPath, bySize: r.bySize }, { total: entries, live: 0, byPath: 4, bySize: 1 });
assert.deepStrictEqual(r.missing.map((x) => x.name), ['gone.png']);
assert.ok(store.data.pictures[1], 'report changes nothing');
// apply
r = store.reconnect(fresh, true);
assert.strictEqual(r.byPath + r.bySize, 5);
const tags = (id) => (store.data.pictures[id] || { themes: [] }).themes;
assert.deepStrictEqual(tags(101), [psp]);
assert.deepStrictEqual(tags(103), [psp], 'found by name + size in a renamed folder');
assert.deepStrictEqual(tags(106), [smt]);
assert.strictEqual(store.data.pictures[101].note, '00:10 note stays');
assert.ok(store.data.pictures[5], 'a file that is not found keeps its tags');
assert.strictEqual(store.data.pictures[1], undefined);
assert.ok(fs.readdirSync(path.join(dir, 'b')).some((n) => /before-reconnect/.test(n)), 'copy saved before applying');
// again: everything is live now, nothing to do
r = store.reconnect(fresh, false);
assert.strictEqual(r.byPath + r.bySize, 0);
assert.strictEqual(r.missing.length, 1);

// two candidates with the same name and size in other folders = unclear, not guessed
const s2 = new ThemeStore({ file: path.join(dir, 't2.json'), backupDir: path.join(dir, 'b2') }).load();
s2.create('PSP', '#f5b942');
s2.set(s2.themes[0].id, [{ id: 1, name: 'a.png', session: 'X', size: 10 }], true);
r = s2.reconnect([{ id: 7, name: 'a.png', session: 'Y', size: 10 }, { id: 8, name: 'a.png', session: 'Z', size: 10 }], true);
assert.strictEqual(r.unclear.length, 1);
assert.ok(s2.data.pictures[1], 'unclear entries stay as they are');

// palette is saved, cleaned and joined
assert.deepStrictEqual(cleanPalette({ custom: ['D4A017', '#d4a017', 'nope'], hidden: ['#8B1E1E'] }), { custom: ['#d4a017'], hidden: ['#8b1e1e'] });
s2.setPalette({ custom: ['#112233'], hidden: ['#8b1e1e'] });
assert.deepStrictEqual(JSON.parse(s2.exportJson()).palette, { custom: ['#112233'], hidden: ['#8b1e1e'] });
const s3 = new ThemeStore({ file: path.join(dir, 't3.json'), backupDir: path.join(dir, 'b3') }).load();
s3.setPalette({ custom: ['#445566'], hidden: [] });
s3.mergeJson(s2.exportJson());
assert.deepStrictEqual(s3.palette, { custom: ['#445566', '#112233'], hidden: ['#8b1e1e'] });
console.log('reconnect tests passed');
