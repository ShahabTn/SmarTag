// node test/safety.test.js — the themes never get lost: two computers, offline start, a damaged
// file, look-alike folders in several chapters.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { ThemeStore } = require('../src/main/themes');
const { RemoteSync } = require('../src/main/sync');
const { Library } = require('../src/main/library');

const dir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'safe-'));
const open = (d) => new ThemeStore({ file: path.join(d, 't.json'), backupDir: path.join(d, 'b') }).load();
const file = (id, name = 'f' + id) => ({ id, name, session: 's', path: 'C/chapter/pictures/' + name });

// one drive file shared by several computers
function cloud() {
  const c = { text: null, offline: false, writes: 0 };
  const off = () => {
    if (c.offline) throw Object.assign(new Error('offline'), { status: 0 });
  };
  c.kd = {
    async saveThemesFile(folder, text) {
      off();
      c.text = text;
      c.writes++;
      return { id: 9, parentId: folder };
    },
    async downloadText() {
      off();
      return c.text;
    },
    async findThemesFile() {
      off();
      return c.text ? { id: 9, parentId: 5 } : null;
    },
  };
  c.data = () => JSON.parse(c.text);
  return c;
}
function computer(c, d = dir()) {
  const store = open(d);
  const sync = new RemoteSync({ kd: c.kd, store, folderId: 5, getFileInfo: () => null, setFileInfo() {}, baseFile: path.join(d, 'base.json'), delayMs: 1e7, retryMs: 1e7 });
  return { d, store, sync };
}
const notes = (data) => Object.values(data.pictures).map((p) => p.note).sort();
const names = (data) => data.themes.map((t) => t.name).sort();

(async () => {
  // ----- two computers open at the same time -----
  {
    const c = cloud();
    const mac = computer(c);
    mac.store.create('PSP', '#fff');
    mac.store.setNote(file(1), 'old note');
    mac.store.setNote(file(9), 'will be deleted on Windows');
    await mac.sync.saveNow();
    const win = computer(c);
    await win.sync.start();
    assert.deepStrictEqual(names(win.store.data), ['PSP']);

    mac.store.setNote(file(2), 'written on the Mac');
    const smt = mac.store.create('SMT', '#000');
    await new Promise((r) => setTimeout(r, 5));
    mac.store.set(smt.id, [file(1)], true);
    await mac.sync.saveNow();
    win.store.setNote(file(3), 'written on Windows');
    const fvg = win.store.create('FVG', '#111');
    assert.notStrictEqual(fvg.id, smt.id, 'themes made on two computers never share a number');
    win.store.set(fvg.id, [file(1)], true);
    win.store.setNote(file(9), '');
    await win.sync.saveNow();

    assert.deepStrictEqual(notes(c.data()), ['old note', 'written on Windows', 'written on the Mac'], 'both computers’ notes are there, the deletion too');
    assert.deepStrictEqual(names(c.data()), ['FVG', 'PSP', 'SMT'], 'both new themes');
    const tagsOf1 = c.data().pictures[1].themes.map((id) => c.data().themes.find((t) => t.id === id).name).sort();
    assert.deepStrictEqual(tagsOf1, ['FVG', 'SMT'], 'each tag kept its own theme');

    // the Mac saves again: it takes over the Windows changes, nothing flips back
    mac.store.setStar([file(2)], true);
    await mac.sync.saveNow();
    assert.deepStrictEqual(notes(mac.store.data), ['old note', 'written on Windows', 'written on the Mac']);
    assert.strictEqual(mac.store.starOf(2), true);

    // the same note changed on both: both texts stay
    await win.sync.start();
    mac.store.setNote(file(1), 'old note\nfrom the Mac');
    await mac.sync.saveNow();
    win.store.setNote(file(1), 'old note\nfrom Windows');
    await win.sync.saveNow();
    const n = c.data().pictures[1].note.split('\n').sort();
    assert.deepStrictEqual(n, ['from Windows', 'from the Mac', 'old note']);

    // a theme deleted on one computer disappears on the other, the rest stays
    await mac.sync.start();
    mac.store.remove(smt.id);
    await mac.sync.saveNow();
    await win.sync.start();
    assert.deepStrictEqual(names(win.store.data), ['FVG', 'PSP']);
    // computers that already gave two themes the same number (old version) still keep both
    const { merge3 } = require('../src/main/merge');
    const base = { themes: [], pictures: {}, sessions: {}, palette: {} };
    const pic = (id) => ({ themes: [5], name: 'p' + id, session: 's' });
    const m = merge3(base, { themes: [{ id: 5, name: 'A', color: '#111111' }], pictures: { 1: pic(1) }, sessions: {} }, { themes: [{ id: 5, name: 'B', color: '#222222' }], pictures: { 2: pic(2) }, sessions: {} });
    const of = (p) => m.themes.find((t) => t.id === m.pictures[p].themes[0]).name;
    assert.deepStrictEqual([of(1), of(2)], ['A', 'B']);
    // many saves on one computer: the other still learns about a deletion
    mac.store.setNote(file(50), 'soon gone');
    await mac.sync.saveNow();
    await win.sync.start();
    mac.store.setNote(file(50), '');
    for (let i = 0; i < 200; i++) await mac.sync.saveNow();
    await win.sync.start();
    assert.strictEqual(win.store.noteOf(50), '');

    // Mac saves to kDrive AND Google: the two files end up the same
    const k = cloud();
    const g = cloud();
    const d = dir();
    const both = open(d);
    const { SyncSet } = require('../src/main/sync');
    const mkSync = (c, name) => new RemoteSync({ kd: c.kd, store: both, folderId: 5, getFileInfo: () => null, setFileInfo() {}, baseFile: path.join(d, name), delayMs: 5 });
    const other = computer(g);
    other.store.setNote(file(1), 'from Windows');
    await other.sync.saveNow();
    both.setNote(file(2), 'from the Mac');
    const set = new SyncSet(mkSync(k, 'k.json'), mkSync(g, 'g.json'));
    await set.start();
    await new Promise((r) => setTimeout(r, 100));
    assert.deepStrictEqual(notes(k.data()), ['from Windows', 'from the Mac']);
    assert.deepStrictEqual(notes(g.data()), ['from Windows', 'from the Mac']);
    const writes = k.writes + g.writes;
    await new Promise((r) => setTimeout(r, 100));
    assert.strictEqual(k.writes + g.writes, writes, 'and then it rests');
    console.log('two computers: nothing is overwritten — ok');
  }

  // ----- started offline, the internet comes back later -----
  {
    const c = cloud();
    const mac = computer(c);
    for (let i = 1; i <= 50; i++) mac.store.setNote(file(i), 'note ' + i);
    await mac.sync.saveNow();
    const other = computer(c);
    c.offline = true;
    assert.strictEqual(await other.sync.start(), 'offline');
    other.store.create('SMT', '#000');
    await assert.rejects(other.sync.saveNow());
    c.offline = false;
    await other.sync.saveNow();
    assert.strictEqual(Object.keys(c.data().pictures).length, 50);
    assert.strictEqual(Object.keys(other.store.data.pictures).length, 50);
    assert.deepStrictEqual(names(c.data()), ['SMT']);
    other.sync.flush();
    clearTimeout(other.sync.timer);
    console.log('offline start: the drive file is read before it is written — ok');
  }

  // ----- the other computer still runs the old version and overwrites the file -----
  {
    const c = cloud();
    const mac = computer(c);
    mac.store.setNote(file(1), 'one');
    await mac.sync.saveNow();
    const older = JSON.parse(c.text);
    delete older.seen;
    older.pictures = { 7: { themes: [], name: 'g', session: 's', note: 'from the old app' } };
    older.updatedAt += 1000;
    c.text = JSON.stringify(older);
    mac.store.setNote(file(2), 'two');
    await mac.sync.saveNow();
    assert.deepStrictEqual(notes(c.data()), ['from the old app', 'one', 'two'], 'nothing disappears');
    c.text = JSON.stringify(Object.assign(older, { updatedAt: Date.now() + 5000 }));
    const reopened = computer(c, mac.d);
    await reopened.sync.start();
    assert.deepStrictEqual(notes(reopened.store.data), ['from the old app', 'one', 'two'], 'also not at the next start');
    console.log('old app on the other computer cannot erase notes — ok');
  }

  // ----- damaged themes file -----
  {
    const c = cloud();
    const mac = computer(c);
    mac.store.create('PSP', '#fff');
    mac.store.setNote(file(1), 'weeks of notes');
    await mac.sync.saveNow();
    const whole = fs.readFileSync(path.join(mac.d, 't.json'), 'utf8');
    fs.writeFileSync(path.join(mac.d, 't.json'), whole.slice(0, whole.length / 2));
    const again = computer(c, mac.d);
    assert.ok(again.store.damaged && fs.existsSync(again.store.damaged.kept), 'the damaged file is kept and reported');
    again.store.create('NEW', '#000');
    await again.sync.start();
    assert.deepStrictEqual(notes(c.data()), ['weeks of notes'], 'the drive copy keeps everything');
    assert.deepStrictEqual(notes(again.store.data), ['weeks of notes'], 'and it comes back to the Mac');
    // a tag removed after the last backup must not come back
    const psp = again.store.data.themes.find((t) => t.name === 'PSP');
    again.store.set(psp.id, [file(1)], true);
    again.store.applyMerged(again.store.data); // makes the hourly backup, with the tag in it
    again.store.set(psp.id, [file(1)], false);
    await again.sync.saveNow();
    fs.writeFileSync(path.join(mac.d, 't.json'), '{"half');
    const third = computer(c, mac.d);
    await third.sync.start();
    assert.deepStrictEqual(third.store.data.pictures[1].themes, [], 'the removed tag stays removed');
    assert.deepStrictEqual(c.data().pictures[1].themes, []);
    assert.deepStrictEqual(notes(third.store.data), ['weeks of notes']);
    console.log('damaged file: kept, reported, nothing lost — ok');
  }

  // ----- the same takeaway written differently on two computers -----
  {
    const c = cloud();
    const mac = computer(c);
    mac.store.setNote(file(1), 'n');
    await mac.sync.saveNow();
    const win = computer(c);
    await win.sync.start();
    mac.store.setTake(file(1), 'from the Mac');
    await mac.sync.saveNow();
    win.store.setTake(file(1), 'from Windows');
    await win.sync.saveNow();
    await mac.sync.saveNow();
    assert.strictEqual(c.data().pictures[1].take, 'from Windows · from the Mac');
    assert.strictEqual(mac.store.data.pictures[1].take, c.data().pictures[1].take);
    mac.store.setTake(file(1), '');
    await mac.sync.saveNow();
    await win.sync.saveNow();
    assert.ok(!c.data().pictures[1].take, 'a removed takeaway stays removed');
    console.log('takeaway edited on both computers: both kept — ok');
  }

  // ----- the same folder and file names in three chapters -----
  {
    const vid = (id, name) => ({ id, name, kind: 'video', type: 'file', sub: '', size: id, modified: 1 });
    const tree = { 2: { dirs: [] } };
    for (const n of [1, 2, 3]) {
      tree[2].dirs.push({ id: n * 10, name: 'chapter ' + n });
      tree[n * 10] = { dirs: [{ id: n * 10 + 1, name: 'videos' }] };
      tree[n * 10 + 1] = { dirs: [{ id: n * 10 + 2, name: '1' }] };
      tree[n * 10 + 2] = { media: [vid(n * 100, 'intro.mp4')] };
    }
    const kd = { driveId: 7, async listOne(id) { const x = tree[id] || {}; return { dirs: JSON.parse(JSON.stringify(x.dirs || [])), media: JSON.parse(JSON.stringify(x.media || [])) }; } };
    const d = dir();
    const store = open(d);
    const lib = new Library({ kd, store, roots: [{ id: 2, name: 'Course', path: 'Course' }], indexFile: path.join(d, 'i.json') });
    await lib.refresh();
    lib.setSessionNote(12, 'chapter one');
    let s = lib.snapshot().sessions;
    assert.strictEqual(s.find((x) => x.id === 22).note, '', 'chapter 2 does not borrow the note');
    lib.setSessionNote(22, 'chapter two');
    lib.setSessionStar(32, true);
    s = lib.snapshot().sessions;
    assert.strictEqual(s.find((x) => x.id === 12).note, 'chapter one');
    assert.strictEqual(s.find((x) => x.id === 22).note, 'chapter two');
    assert.strictEqual(s.find((x) => x.id === 12).star, false);
    lib.setNote(100, 'intro of chapter one');
    await lib.refresh(); // used to stop with an error here
    assert.strictEqual(lib.snapshot().files[22][0].note, '');

    // the chapter-1 video is deleted: its note must not move to a look-alike
    tree[12] = { media: [] };
    await lib.refresh();
    assert.strictEqual(lib.snapshot().files[22][0].note, '');
    assert.strictEqual(lib.snapshot().files[32][0].note, '');
    assert.strictEqual(store.noteOf(100), 'intro of chapter one', 'still stored');

    // Google Drive copy of the same tree: other numbers, matched by path
    const gtree = JSON.parse(JSON.stringify(tree));
    gtree[12] = { media: [vid(100, 'intro.mp4')] };
    const g = {};
    for (const [id, x] of Object.entries(gtree)) {
      g[-id] = { dirs: (x.dirs || []).map((k) => ({ id: -k.id, name: k.name })), media: (x.media || []).map((f) => Object.assign(f, { id: -f.id })) };
    }
    const gkd = { driveId: 'g', async listOne(id) { const x = g[id] || {}; return { dirs: JSON.parse(JSON.stringify(x.dirs || [])), media: JSON.parse(JSON.stringify(x.media || [])) }; } };
    const glib = new Library({ kd: gkd, store, matchByName: true, roots: [{ id: -2, name: 'Course', path: 'My Drive/Course' }], indexFile: path.join(d, 'g.json') });
    const gs = await glib.refresh();
    assert.strictEqual(gs.files[-12][0].note, 'intro of chapter one', 'the right chapter shows it');
    assert.strictEqual(gs.files[-22][0].note, '');
    assert.strictEqual(gs.files[-32][0].note, '');
    assert.strictEqual(gs.sessions.find((x) => x.id === -12).note, 'chapter one');
    assert.strictEqual(gs.sessions.find((x) => x.id === -22).note, 'chapter two');
    assert.strictEqual(gs.sessions.find((x) => x.id === -32).note, '');
    console.log('look-alike folders in several chapters stay apart — ok');
  }
  console.log('safety tests passed');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
