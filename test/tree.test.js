// node test/tree.test.js — your folders keep their shape, whatever you add as a library folder
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { Library } = require('../src/main/library');
const { ThemeStore } = require('../src/main/themes');

// a small copy of the real library: levels, picture folders, session folders, lecture folders
const TREE = {
  '01_Learning Materials': {
    '01_Level 01': {
      '01_Pictures (1-60)': {
        '01_Pictures (1-20)': ['0000.png', '0201.png', '0202.png'],
        '02_Pictures (21-40)': ['2101.png', '2102.png'],
        '17': ['1700.png'],
      },
      '02_Lectures (1-60)': { '01_Lectures (1-20)': ['01_140401.m4a', '02 150401.mp4'] },
      '03_Summary': ['2-6.pdf'], // no pictures or videos: not a session
    },
    '03_Level 02-B': {
      '01_Pictures  (1-30)': {
        '01_260103': ['0101.png', '0102.png'],
        '02_260105': ['0201.png'],
        '25_260817_Team_01': [], // empty folder: not a session
      },
      '02_Lectures (1-30)': ['01_260103.mp4', '02_260105.mp4'], // media straight in the folder
    },
  },
};

let next = 1;
const byId = new Map();
const build = (name, node) => {
  const dir = { id: next++, name, type: 'dir', modified: 1, kids: [] };
  byId.set(dir.id, dir);
  if (Array.isArray(node)) dir.kids = node.map((n) => ({ id: next++, name: n, type: 'file', size: 1000 + next, modified: 1 }));
  else for (const [k, v] of Object.entries(node)) dir.kids.push(build(k, v));
  return dir;
};
const top = build('01_Learning Materials', TREE['01_Learning Materials']);
const isMedia = (f) => /\.(png|jpg|mp4|m4a)$/i.test(f.name);
const kd = {
  calls: 0,
  async listOne(id) {
    this.calls++;
    const d = byId.get(Number(id));
    return {
      media: (d.kids || []).filter((k) => k.type === 'file' && isMedia(k)).map((f) => ({ ...f, kind: /\.(mp4|m4a)$/i.test(f.name) ? 'video' : 'image' })),
      dirs: (d.kids || []).filter((k) => k.type === 'dir'),
    };
  },
};

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tree-'));
const store = new ThemeStore({ file: path.join(dir, 't.json') }).load();
const lib = new Library({ kd, store, roots: [{ id: top.id, name: top.name, path: 'Private/01_Learning Materials' }], indexFile: path.join(dir, 'i.json') });
lib.load();

(async () => {
  await lib.refresh({});
  const names = lib.data.sessions.map((s) => s.name).sort();
  assert.deepStrictEqual(
    names,
    ['01_260103', '01_Lectures (1-20)', '01_Pictures (1-20)', '02_260105', '02_Lectures (1-30)', '02_Pictures (21-40)', '17'].sort(),
    'one session per folder that holds media itself'
  );
  // nothing is thrown together: each session keeps only its own files
  const by = (n) => lib.data.files[lib.data.sessions.find((s) => s.name === n).id];
  assert.strictEqual(by('01_Pictures (1-20)').length, 3);
  assert.strictEqual(by('17').length, 1);
  assert.strictEqual(by('01_260103').length, 2);
  assert.strictEqual(by('02_Lectures (1-30)').length, 2, 'media lying straight in a folder is that folder');
  assert.ok(!names.includes('03_Summary'), 'a folder with only PDFs is no session');
  assert.ok(!names.includes('25_260817_Team_01'), 'an empty folder is no session');
  assert.ok(!names.includes('01_Pictures (1-60)'), 'a folder that only holds other folders is no session');

  // every file knows where it lives, for finding it again on another drive
  const f = lib.allFiles().find((x) => x.name === '1700.png');
  assert.strictEqual(f.path, 'Private/01_Learning Materials/01_Level 01/01_Pictures (1-60)/17/1700.png');
  assert.strictEqual(f.session, '17');

  // reading again asks for every folder: remembered lists went stale when files were moved
  const first = kd.calls;
  await lib.refresh({});
  assert.strictEqual(kd.calls - first, first, 'every folder is read again');
  assert.strictEqual(lib.data.sessions.length, 7, 'and the sessions are still all there');

  // a changed folder is read again, with its new pictures
  const s17 = byId.get(lib.data.sessions.find((s) => s.name === '17').id);
  s17.kids.push({ id: next++, name: '1701.png', type: 'file', size: 55, modified: 1 });
  s17.modified = 2;
  await lib.refresh({});
  assert.strictEqual(by('17').length, 2, 'the new picture is found');
  assert.strictEqual(lib.data.sessions.length, 7);

  // a picture added while the folder keeps its date is found too
  s17.kids.push({ id: next++, name: '1702.png', type: 'file', size: 56, modified: 1 });
  await lib.refresh({});
  assert.strictEqual(by('17').length, 3, 'found without a new folder date');
  console.log('folder tree tests passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
