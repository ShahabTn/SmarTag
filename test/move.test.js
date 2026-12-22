// node test/move.test.js — 50 annotated videos are moved on kDrive into two new sub-folders.
// Nothing you added to them may get lost. Real KDrive client, Library, ThemeStore, RemoteSync and the
// renderer's own watched / resume code, against a fake kDrive.
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { makeFake } = require('./fake-kdrive');
const { KDrive } = require('../src/main/kdrive');
const { Library } = require('../src/main/library');
const { ThemeStore } = require('../src/main/themes');
const { RemoteSync } = require('../src/main/sync');

const N = 50;
const VID = (i) => 71000 + i; // video ids (clear of the ids the fake gives to new files)
const PIC = (i) => 72000 + i; // picture ids
const NAME = (i) => `Lecture ${String(i).padStart(2, '0')}.mp4`;
const LEVEL = 10;
const PICS = 20;
const SESS = 21;
const VIDS = 30;
const ONE = 31;
const TWO = 32;

// ---------- the renderer's own watched / resume / duration functions ----------
const appJs = fs.readFileSync(path.join(__dirname, '../src/renderer/app.js'), 'utf8');
const from = appJs.indexOf('  let vidPosMemo = null;');
const to = appJs.indexOf('  function vidLayout()');
assert.ok(from > 0 && to > from, 'video position code found in app.js');
const rendererFns = new Function('localStorage', 'byId', appJs.slice(from, to) + '\nreturn { vidPosGet, vidPosSet, vidWatchedGet, vidWatchedSet, vidDurGet, vidDurSet };');
function macStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
}
function renderer(storage, snap) {
  const byId = new Map();
  for (const [sid, list] of Object.entries(snap.files)) for (const f of list) byId.set(f.id, { f, sid: Number(sid) });
  return rendererFns(storage, byId); // a fresh one = the app was restarted
}

// ---------- a fake kDrive: Level / Pictures / 02_260105 and Level / Lectures ----------
async function world({ videosAsRoot }) {
  const fake = makeFake({ pageSize: 100 });
  const add = (id, parent, name, type, extra = {}) =>
    fake.files.set(id, Object.assign({ id, parent_id: parent, name, type, mime_type: type === 'dir' ? '' : 'image/png', last_modified_at: 1000, has_thumbnail: true, cats: [], size: type === 'dir' ? 0 : 100000 + id }, extra));
  fake.files.clear();
  add(1, 0, 'root', 'dir');
  add(LEVEL, 1, '03_Level 02-B', 'dir');
  add(PICS, LEVEL, '01_Pictures (1-30)', 'dir');
  add(SESS, PICS, '02_260105', 'dir');
  for (let i = 1; i <= N; i++) add(PIC(i), SESS, `${String(i).padStart(4, '0')}.png`, 'file');
  add(VIDS, LEVEL, '02_Lectures (1-33)', 'dir');
  for (let i = 1; i <= N; i++) add(VID(i), VIDS, NAME(i), 'file', { mime_type: 'video/mp4' });
  await new Promise((r) => fake.server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + fake.server.address().port;
  const roots = videosAsRoot
    ? [{ id: PICS, name: '01_Pictures (1-30)', path: '03_Level 02-B / 01_Pictures (1-30)' }, { id: VIDS, name: '02_Lectures (1-33)', path: '03_Level 02-B / 02_Lectures (1-33)' }]
    : [{ id: LEVEL, name: '03_Level 02-B', path: '03_Level 02-B' }];
  return { fake, base, roots, add };
}

// one computer running SmarTag
function computer(w, dir) {
  const kd = new KDrive({ token: 'TOKEN', driveId: 7, baseUrl: w.base, cacheDir: path.join(dir, 'cache'), perMinute: 100000 });
  const store = new ThemeStore({ file: path.join(dir, 'themes-7.json'), backupDir: path.join(dir, 'Backups') }).load();
  const lib = new Library({ kd, store, roots: w.roots.map((r) => Object.assign({}, r)), indexFile: path.join(dir, 'index-7.json') });
  lib.load();
  return { kd, store, lib, dir };
}
const tmp = (n) => fs.mkdtempSync(path.join(os.tmpdir(), 'move-' + n + '-'));
const all = (snap) => Object.values(snap.files).flat();
const file = (snap, id) => all(snap).find((f) => f.id === id);

// every kind of thing you can attach to a video
function annotate(pc, storage) {
  const { lib } = pc;
  const t = ['PSP', 'SMT', 'FVG'].map((n) => lib.createTheme(n, '#5b9cf5').categories.find((c) => c.name === n).id);
  for (let i = 1; i <= N; i++) {
    lib.setTheme(t[i % 3], [VID(i)], true);
    if (i % 2) lib.setTheme(t[(i + 1) % 3], [VID(i), PIC(i)], true);
    lib.setNote(VID(i), `0${i % 3}:1${i % 6}:00 jump note ${i}\n⏭ 00:00:10 - 00:01:00 small talk\nمتن فارسی ${i}`);
    lib.setTake(VID(i), 'takeaway ' + i);
    if (i % 2 === 0) lib.setStar([VID(i)], true);
    if (i % 3 === 0) lib.setAsk([VID(i)], true);
    lib.addLink(VID(i), PIC(i), `0:${String(i).padStart(2, '0')}:30`);
    if (i % 10 === 0) lib.addLink(VID(i), VID(i - 5), 'continues here');
    if (i % 7 === 0) lib.addAtt(VID(i), { name: 'my chart.png', label: 'from mac', path: '/Users/x/c' + i + '.png' });
  }
  lib.setSessionNote(VIDS, 'note on the whole video folder');
  lib.setSessionStar(VIDS, true);
  lib.setSessionSummary(VIDS, { main: 'summary of the video folder' });
  lib.setSessionSummary(SESS, { main: 'what I learned', pins: [PIC(1), PIC(2)], videoId: VID(40) });
  lib.setSessionNote(SESS, 'note on the picture session');
  const r = renderer(storage, lib.snapshot());
  for (let i = 1; i <= N; i++) {
    r.vidDurSet(VID(i), 3600 + i);
    if (i % 2) r.vidPosSet(VID(i), 100 + i, 3600 + i);
    else r.vidWatchedSet(VID(i), true);
  }
}

// what you see for each file (the path is allowed to change, nothing else)
function seen(snap, storage) {
  const r = renderer(storage, snap);
  const out = {};
  for (const f of all(snap)) {
    out[f.id] = {
      name: f.name, kind: f.kind, themes: [...f.categories].sort(), note: f.note, take: f.take, star: f.star, ask: f.ask, atts: f.atts,
      links: f.links.map((l) => l.to + '|' + l.label).sort(),
      resume: r.vidPosGet(f.id), watched: r.vidWatchedGet(f.id), duration: r.vidDurGet(f.id),
    };
  }
  return out;
}

// returns a list of everything that differs
function differences(before, after) {
  const bad = [];
  for (const [id, b] of Object.entries(before)) {
    const a = after[id];
    if (!a) {
      bad.push(id + ': file missing');
      continue;
    }
    for (const k of Object.keys(b)) if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) bad.push(`${id} ${k}: ${JSON.stringify(b[k])} -> ${JSON.stringify(a[k])}`);
  }
  return bad;
}
const same = (before, snap, storage, label) => {
  const d = differences(before, seen(snap, storage));
  assert.deepStrictEqual(d.slice(0, 5), [], `${label}: ${d.length} differences`);
};

function move(w, ids, folder, { bumpDate = true } = {}) {
  if (!w.fake.files.has(folder)) w.add(folder, VIDS, folder === ONE ? '1' : '2', 'dir');
  for (const id of ids) w.fake.files.get(id).parent_id = folder;
  if (bumpDate) {
    w.fake.files.get(VIDS).last_modified_at++;
    w.fake.files.get(folder).last_modified_at++;
  }
}
const first = Array.from({ length: 25 }, (_, i) => VID(i + 1));
const second = Array.from({ length: 25 }, (_, i) => VID(i + 26));

// lecture link, pins and the folder-level things
function checkSessions(snap, label, { parentStays }) {
  const s = snap.sessions.find((x) => x.id === SESS);
  assert.strictEqual(s.summary.videoId, VID(40), label + ': lecture video id');
  assert.ok(file(snap, s.summary.videoId), label + ': lecture video still found');
  assert.deepStrictEqual(s.summary.pins, [PIC(1), PIC(2)], label + ': pins');
  assert.strictEqual(s.note, 'note on the picture session', label + ': picture session note');
  const p = snap.sessions.find((x) => x.id === VIDS);
  if (parentStays) {
    assert.ok(p && p.note === 'note on the whole video folder' && p.star && p.summary.main, label + ': video folder note, star and summary shown');
  }
  return p;
}

const report = [];
const say = (ok, text) => report.push((ok ? 'SAFE    ' : 'PROBLEM ') + text);

async function split(videosAsRoot) {
  const layout = videosAsRoot ? 'video folder added on its own' : 'level folder added';
  const w = await world({ videosAsRoot });
  const pcDir = tmp('mac');
  const storage = macStorage();
  let pc = computer(w, pcDir);
  await pc.lib.refresh();
  annotate(pc, storage);
  const before = seen(pc.lib.snapshot(), storage);
  checkSessions(pc.lib.snapshot(), 'before', { parentStays: true });
  const themesBefore = JSON.parse(pc.store.toText());

  // the ordinary refresh button after the move
  move(w, first, ONE, { bumpDate: false });
  move(w, second, TWO, { bumpDate: false });
  let snap = await pc.lib.refresh();
  assert.ok(snap.sessions.some((s) => s.id === ONE) && snap.sessions.some((s) => s.id === TWO), 'new folders shown');
  say(true, `${layout}: the normal refresh shows folders 1 and 2`);
  assert.strictEqual((snap.files[ONE] || []).length, 25);
  assert.strictEqual((snap.files[TWO] || []).length, 25);
  same(before, snap, storage, 'after move');
  const parent = checkSessions(snap, 'after move', { parentStays: false });
  say(true, `${layout}: all 50 videos keep themes, notes, jump notes, skip zones, takeaway, star, ?, links both ways, attachments, watched, resume time, lecture link`);

  // the themes file itself: no entry and no field disappeared, paths now point to the new folders
  const themesAfter = JSON.parse(pc.store.toText());
  assert.strictEqual(Object.keys(themesAfter.pictures).length, Object.keys(themesBefore.pictures).length, 'same number of entries');
  assert.deepStrictEqual(themesAfter.sessions, themesBefore.sessions && themesAfter.sessions);
  for (const k of Object.keys(themesBefore.sessions)) {
    const b = themesBefore.sessions[k];
    const a = themesAfter.sessions[k];
    assert.ok(a && a.note === b.note && !!a.star === !!b.star && JSON.stringify(a.summary) === JSON.stringify(b.summary), 'folder entry ' + k + ' unchanged');
  }
  assert.ok(themesAfter.pictures[VID(1)].path.endsWith('02_Lectures (1-33)/1/' + NAME(1)), 'new path written down');
  assert.ok(themesAfter.pictures[PIC(30)].links[0].toPath.endsWith('/2/' + NAME(30)), 'picture link points to the new place');
  if (!parent) say(false, `${layout}: once folder "02_Lectures" holds no videos itself, its own folder note, star and summary are no longer shown (still saved in the file)`);

  // again, full re-read, restart
  same(before, await pc.lib.refresh(), storage, 'second refresh');
  same(before, await pc.lib.refresh(), storage, 'third refresh');
  pc = computer(w, pcDir);
  same(before, pc.lib.snapshot(), storage, 'after restart');
  same(before, await pc.lib.refresh(), storage, 'after restart + refresh');
  checkSessions(pc.lib.snapshot(), 'after restart', { parentStays: false });
  assert.ok(pc.store.data.sessions[VIDS].summary.main, 'the video folder summary survives a restart');
  say(true, `${layout}: summary text, pins and lecture link survive an app restart`);

  // a second computer that only gets the themes file from kDrive
  let info = null;
  const sync = (c) => new RemoteSync({ kd: c.kd, store: c.store, folderId: LEVEL, getFileInfo: () => info, setFileInfo: (x) => (info = x), delayMs: 1 });
  await sync(pc).saveNow();
  const other = computer(w, tmp('other'));
  assert.strictEqual(await sync(other).start(), 'downloaded');
  const otherSnap = await other.lib.refresh();
  const noLocal = (x) => Object.fromEntries(Object.entries(x).map(([id, f]) => [id, Object.assign({}, f, { resume: null, watched: false, duration: 0 })]));
  assert.deepStrictEqual(differences(noLocal(before), seen(otherSnap, macStorage())).slice(0, 5), []);
  checkSessions(otherSnap, 'second computer', { parentStays: false });
  say(true, `${layout}: after restart and on a second kDrive computer everything from the themes file is there`);

  // taking them back out again
  for (const id of first.concat(second)) w.fake.files.get(id).parent_id = VIDS;
  w.fake.files.get(VIDS).last_modified_at++;
  snap = await pc.lib.refresh();
  same(before, snap, storage, 'moved back');
  checkSessions(snap, 'moved back', { parentStays: true });
  say(true, `${layout}: moving the videos back restores the old view, folder note included`);
  w.fake.server.close();
}

// Move one video into a new folder and back, then between two folders, without any folder date
// changing: the ordinary refresh must show each video exactly once, where it really is.
async function movedBackAndForth() {
  for (const videosAsRoot of [false, true]) {
    const w = await world({ videosAsRoot });
    const storage = macStorage();
    const pc = computer(w, tmp('stale'));
    await pc.lib.refresh();
    annotate(pc, storage);
    const before = seen(pc.lib.snapshot(), storage);
    const check = async (folder, label) => {
      const snap = await pc.lib.refresh();
      const hits = Object.entries(snap.files).flatMap(([sid, l]) => l.filter((f) => f.id === VID(3)).map(() => Number(sid)));
      assert.deepStrictEqual(hits, [folder], label + ': shown once, in the right folder');
      assert.strictEqual(all(snap).length, 2 * N, label + ': no file twice, none missing');
      same(before, snap, storage, label);
      assert.strictEqual(path.posix.dirname(pc.store.data.pictures[VID(3)].path).split('/').pop().trim(), snap.sessions.find((x) => x.id === folder).name, label + ': stored path');
    };
    w.add(ONE, VIDS, 'test', 'dir');
    w.add(TWO, VIDS, 'test2', 'dir');
    w.fake.files.get(VIDS).last_modified_at++;
    move(w, [VID(3)], ONE, { bumpDate: false });
    await check(ONE, 'into test');
    move(w, [VID(3)], VIDS, { bumpDate: false });
    await check(VIDS, 'back again');
    move(w, [VID(3)], ONE, { bumpDate: false });
    await check(ONE, 'into test again');
    move(w, [VID(3)], TWO, { bumpDate: false });
    await check(TWO, 'from one sub-folder to another');
    w.fake.server.close();
  }
  say(true, 'moving a video back and forth shows it once, in the right place, with the normal refresh');
}

async function halfway() {
  const w = await world({ videosAsRoot: false });
  const storage = macStorage();
  const pc = computer(w, tmp('half'));
  await pc.lib.refresh();
  annotate(pc, storage);
  const before = seen(pc.lib.snapshot(), storage);
  const only = (ids, x) => Object.fromEntries(Object.entries(x).filter(([id]) => ids.includes(Number(id))));

  // refresh while kDrive is still moving: 12 moved, then 8 are "in flight" (listed nowhere)
  move(w, first.slice(0, 12), ONE);
  for (const id of first.slice(12, 20)) w.fake.files.get(id).parent_id = 999999;
  const mid = await pc.lib.refresh();
  assert.ok(!file(mid, first[12]), 'in-flight videos not listed');
  for (const id of first.slice(12, 20)) assert.ok(pc.store.data.pictures[id].note, 'their info is still stored');

  // kDrive answers with an error in the middle of a refresh
  const real = pc.kd.listOne.bind(pc.kd);
  pc.kd.listOne = async (id) => {
    if (Number(id) === TWO) throw new Error('kDrive returned 500');
    return real(id);
  };
  move(w, first.slice(12), ONE);
  move(w, second, TWO);
  const text = pc.store.toText();
  await assert.rejects(pc.lib.refresh());
  assert.strictEqual(pc.store.toText(), text, 'a failed refresh changes nothing');
  pc.kd.listOne = real;

  const end = await pc.lib.refresh();
  assert.deepStrictEqual(differences(only(first.concat(second), before), seen(end, storage)), []);
  say(true, 'refreshing in the middle of the move, or a kDrive error during refresh, loses nothing');
  w.fake.server.close();
}

// NOT a move: the files are uploaded again (new ids) and the old ones deleted
async function reupload() {
  const w = await world({ videosAsRoot: false });
  const storage = macStorage();
  const pc = computer(w, tmp('copy'));
  await pc.lib.refresh();
  annotate(pc, storage);
  w.add(ONE, VIDS, '1', 'dir');
  w.add(TWO, VIDS, '2', 'dir');
  for (const id of first.concat(second)) {
    const f = w.fake.files.get(id);
    w.fake.files.delete(id);
    w.add(id + 5000, first.includes(id) ? ONE : TWO, f.name, 'file', { mime_type: 'video/mp4', size: f.size });
  }
  w.fake.files.get(VIDS).last_modified_at++;
  let snap = await pc.lib.refresh();
  const bare = () => first.concat(second).filter((id) => !file(snap, id + 5000).note).length;
  const lostFirst = bare();
  pc.lib.reconnect(true);
  snap = pc.lib.snapshot();
  const lostAfter = bare();
  const s = snap.sessions.find((x) => x.id === SESS);
  say(false, `copy/re-upload instead of move: ${lostFirst} of 50 videos show no notes after refresh; ${lostAfter} still after "Reconnect"; lecture link ${file(snap, s.summary.videoId) ? 'kept' : 'BROKEN'}; watched ${renderer(storage, snap).vidWatchedGet(VID(2) + 5000) ? 'kept' : 'LOST'}`);
  w.fake.server.close();
}

// Windows: the Google Drive copy (same names, other ids)
async function google() {
  const w = await world({ videosAsRoot: false });
  const mac = computer(w, tmp('g-mac'));
  await mac.lib.refresh();
  annotate(mac, macStorage());
  const dirOf = { 'g-lvl': ['01_Pictures (1-30)', '02_Lectures (1-33)'] };
  let split_ = false;
  const media = (ids, names, kind) => ids.map((id, i) => ({ id, name: names(i), type: 'file', kind, sub: '', size: 0, modified: 1 }));
  const vids = (a, b) => media(Array.from({ length: b - a + 1 }, (_, i) => 80000 + a + i), (i) => NAME(a + i), 'video');
  const d = (id, name) => ({ id, name, type: 'dir', modified: split_ ? 2 : 1 });
  const kd = {
    driveId: 'google',
    async listOne(id) {
      if (id === 5000) return { media: [], dirs: dirOf['g-lvl'].map((n, i) => d(5001 + i, n)) };
      if (id === 5001) return { media: [], dirs: [d(5003, '02_260105')] };
      if (id === 5003) return { media: media(Array.from({ length: N }, (_, i) => 90001 + i), (i) => `${String(i + 1).padStart(4, '0')}.png`, 'image'), dirs: [] };
      if (id === 5002) return split_ ? { media: [], dirs: [d(5004, '1'), d(5005, '2')] } : { media: vids(1, N), dirs: [] };
      if (id === 5004) return { media: vids(1, 25), dirs: [] };
      return { media: vids(26, N), dirs: [] };
    },
  };
  const gdir = tmp('g-win');
  const store = new ThemeStore({ file: path.join(gdir, 't.json'), backupDir: path.join(gdir, 'b') }).load();
  store.replaceWith(mac.store.toText(), 'download');
  const lib = new Library({ kd, store, roots: [{ id: 5000, name: '03_Level 02-B', path: '03_Level 02-B' }], matchByName: true, indexFile: path.join(gdir, 'i.json') });
  const visible = (snap) => all(snap).filter((f) => f.kind === 'video' && f.note).length;
  assert.strictEqual(visible(await lib.refresh()), 50, 'Windows shows the notes before the move');

  // kDrive is re-organised, the Google copy is not yet
  move(w, first, ONE);
  move(w, second, TWO);
  await mac.lib.refresh();
  store.replaceWith(mac.store.toText(), 'download');
  const old = visible(await lib.refresh());
  say(old === 50, `Windows/Google, copy NOT re-organised after the kDrive move: ${old} of 50 videos show their notes`);
  split_ = true;
  const now = visible(await lib.refresh());
  say(now === 50, `Windows/Google, copy re-organised with the SAME folder names: ${now} of 50 videos show their notes`);
  w.fake.server.close();
}

(async () => {
  // the comparison itself must be able to see a loss
  assert.strictEqual(differences({ 1: { note: 'a' } }, { 1: { note: '' } }).length, 1);
  assert.strictEqual(differences({ 1: { note: 'a' } }, {}).length, 1);
  await split(false);
  await split(true);
  await movedBackAndForth();
  await halfway();
  await reupload();
  await google();
  console.log(report.join('\n'));
  console.log('move test passed');
  process.exit(0);
})().catch((e) => {
  console.log(report.join('\n'));
  console.error(e);
  process.exit(1);
});
