// node test/reload.test.js — everything you can save must still be there after the app restarts,
// after the themes file travels to another computer, and after "Add to my tags".
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ThemeStore, normalize } = require('../src/main/themes');
const { RemoteSync } = require('../src/main/sync');
const { Library } = require('../src/main/library');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'reload-'));
const open = (d) => new ThemeStore({ file: path.join(d, 't.json'), backupDir: path.join(d, 'b') }).load();
const copy = (x) => JSON.parse(JSON.stringify(x));

const d = dir();
const s = open(d);
const t = s.create('PSP', '#f5b942');
s.update(t.id, { words: [{ w: 'psp', n: 2 }], noSpell: true });
s.setPalette({ custom: ['#112233'], hidden: ['#445566'] });
const a = { id: 1, name: 'a.mp4', session: 'videos', path: 'ch/videos/a.mp4', size: 10 };
const b = { id: 2, name: 'b.png', session: '02_x', path: 'ch/pictures/02_x/b.png', size: 20 };
s.set(t.id, [a, b], true);
s.setNote(a, '00:10 note\nمتن');
s.setTake(a, 'one line');
s.setStar([a], true);
s.setAsk([a], true);
s.addLink(a, b, '0:10');
s.addAtt(a, { name: 'm.png', label: 'mac', path: '/x/m.png' });
s.addAtt(b, { name: 'c.png', label: '', copy: 'data:image/jpeg;base64,AAAA' });
const sheet = {
  main: '<b>my text</b>', setups: 'setups', rules: 'rules', practice: 'practice', pins: [2], videoId: 1,
  cards: [{ id: 'c1', title: 'OTE', text: 'x', idea: 'i', entry: 'e', stop: 's', mistake: 'm', pins: [2] }],
  poster: { headline: 'h', remember: 'r', week: 'w' },
};
const only = { id: 100, name: 'only-summary', path: 'ch/pictures/only-summary' };
const full = { id: 101, name: 'everything', path: 'ch/pictures/everything' };
const starred = { id: 102, name: 'starred', path: 'ch/pictures/starred' };
s.setSessionSummary(only, sheet);
s.setSessionNote(full, 'folder note');
s.setSessionStar(full, true);
s.setSessionSummary(full, sheet);
s.setSessionStar(starred, true);
const want = copy(s.data);
assert.ok(want.sessions[100].summary.main && want.sessions[101].summary.videoId === 1);

// restart, and restart again after a later change
assert.deepStrictEqual(copy(open(d).data), want, 'restart loses nothing');
const r = open(d);
r.setNote(b, 'later');
r.setNote(b, '');
const again = open(d);
for (const k of ['themes', 'pictures', 'sessions', 'palette']) assert.deepStrictEqual(copy(again.data[k]), want[k], k + ' after a later change');

(async () => {
  // through the themes file on the drive to a second computer
  let remote = null;
  const kd = {
    async saveThemesFile(folder, text) { remote = text; return { id: 9, parentId: folder }; },
    async downloadText() { return remote; },
    async findThemesFile() { return remote ? { id: 9, parentId: 5 } : null; },
  };
  const sync = (store) => new RemoteSync({ kd, store, folderId: 5, getFileInfo: () => null, setFileInfo: () => {} });
  await sync(again).saveNow();
  const d2 = dir();
  assert.strictEqual(await sync(open(d2)).start(), 'downloaded');
  assert.deepStrictEqual(copy(open(d2).data.sessions), want.sessions, 'second computer');

  // "Add to my tags" into an empty library, then twice (no doubles)
  const m = open(dir());
  m.mergeJson(s.exportJson());
  m.mergeJson(s.exportJson());
  assert.deepStrictEqual(copy(m.data.sessions), want.sessions, 'import');

  // import into a library that already has its own text: both are kept
  const mine = open(dir());
  mine.setSessionSummary(only, { main: 'mine', pins: [7], videoId: 3 });
  mine.mergeJson(s.exportJson());
  const got = mine.sessionSummary(only);
  assert.ok(got.main.startsWith('mine<br>') && got.main.includes('my text'), 'both texts kept');
  assert.deepStrictEqual(got.pins, [7, 2]);
  assert.strictEqual(got.videoId, 3);

  // Summary pins (including untagged pictures) & videoId survive Google Drive copy (matchByName) and kDrive relink
  const d3 = dir();
  const st3 = open(d3);
  let gen = 0;
  const kd3 = {
    async listOne(id) {
      if (id === 1) return { dirs: [{ id: 10, name: '01_260103' }, { id: 20, name: '02_Lectures' }], media: [] };
      if (id === 10) return { dirs: [], media: [{ id: gen ? 501 : 101, name: '0101.png', size: 10, kind: 'image' }, { id: gen ? 502 : 102, name: '0102.png', size: 10, kind: 'image' }] };
      if (id === 20) return { dirs: [], media: [{ id: gen ? 601 : 201, name: '01_260103.mp4', size: 100, kind: 'video' }] };
      return { dirs: [], media: [] };
    },
  };
  const gd3 = {
    async listOne(id) {
      if (id === 9001) return { dirs: [{ id: 9010, name: '01_260103' }, { id: 9020, name: '02_Lectures' }], media: [] };
      if (id === 9010) return { dirs: [], media: [{ id: 9101, name: '0101.png', size: 10, kind: 'image' }, { id: 9102, name: '0102.png', size: 10, kind: 'image' }] };
      if (id === 9020) return { dirs: [], media: [{ id: 9201, name: '01_260103.mp4', size: 100, kind: 'video' }] };
      return { dirs: [], media: [] };
    },
  };
  const klib3 = new Library({ kd: kd3, store: st3, roots: [{ id: 1, name: 'Root' }], indexFile: path.join(d3, 'idx-k.json') });
  await klib3.refresh(true);
  const t3 = st3.create('CISD', '#5fd17a');
  klib3.setTheme(t3.id, [102, 201], true); // 101 left untagged on purpose
  klib3.setSessionSummary(10, { main: 'Hello', pins: [101, 102], videoId: 201, updatedAt: '2026-12-23T00:00:00Z' });
  const glib3 = new Library({ kd: gd3, store: st3, roots: [{ id: 9001, name: 'Root' }], matchByName: true, indexFile: path.join(d3, 'idx-g.json') });
  const gsnap3 = await glib3.refresh(true);
  const gs3 = gsnap3.sessions.find((x) => x.name === '01_260103');
  assert.deepStrictEqual(gs3.summary.pins, [9101, 9102], 'Google Drive pins remapped (tagged + untagged)');
  assert.strictEqual(gs3.summary.videoId, 9201, 'Google Drive Matching Lecture remapped');
  gen = 1;
  const ksnap3 = await klib3.refresh(true);
  const ks3 = ksnap3.sessions.find((x) => x.id === 10);
  assert.deepStrictEqual(ks3.summary.pins, [501, 502], 'kDrive relink remaps pins');
  assert.strictEqual(ks3.summary.videoId, 601, 'kDrive relink remaps videoId');

  // Empty HTML formatting tags do not leave a ghost summary record
  const emptyNorm = normalize({ version: 2, themes: [], pictures: {}, sessions: { '99': { name: 'Empty', note: '', summary: { main: '<ul><li><br></li></ul>', setups: '&nbsp;' } } } });
  assert.strictEqual(emptyNorm.sessions['99'], undefined, 'empty HTML summary dropped');

  console.log('reload test passed');
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
