// node test/client.test.js — kDrive client, write lock, local themes and kDrive themes file, against a fake kDrive.
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { makeFake } = require('./fake-kdrive');
const { KDrive, THEMES_FILE_NAME } = require('../src/main/kdrive');
const { Library } = require('../src/main/library');
const { ThemeStore } = require('../src/main/themes');
const { RemoteSync } = require('../src/main/sync');

(async () => {
  const fake = makeFake();
  await new Promise((r) => fake.server.listen(0, r));
  const base = 'http://127.0.0.1:' + fake.server.address().port;
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'sl-'));
  const sent = [];
  const spyFetch = (url, init) => {
    sent.push(((init && init.method) || 'GET') + ' ' + new URL(url).pathname);
    return fetch(url, init);
  };
  const kd = new KDrive({ token: 'TOKEN', driveId: 7, baseUrl: base, cacheDir: path.join(tmp, 'cache'), fetchImpl: spyFetch });

  // ---- write lock ----
  for (const m of ['addCategory', 'removeCategory', 'createCategory', 'updateCategory', 'deleteCategory']) assert.strictEqual(typeof kd[m], 'undefined');
  const blocked = /never changes anything in kDrive/;
  for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) await assert.rejects(kd.request(m, '/2/drive/7/categories/1'), blocked);
  await assert.rejects(kd.request('GET', '/2/drive/7', { body: { x: 1 } }), blocked);
  const buf = Buffer.from('x');
  const up = (q, p = '/3/drive/7/upload', b = buf) => kd.request('POST', p, { query: q, upload: b });
  await assert.rejects(up({ directory_id: 201, file_name: '0101.png', total_size: 1, conflict: 'version' }), blocked, 'cannot overwrite a picture');
  await assert.rejects(up({ directory_id: 201, file_name: THEMES_FILE_NAME, total_size: 1, conflict: 'rename' }), blocked, 'only as new version');
  await assert.rejects(up({ directory_id: 201, file_name: THEMES_FILE_NAME, total_size: 1 }), blocked);
  await assert.rejects(up({ directory_id: 201, file_name: THEMES_FILE_NAME, total_size: 1, conflict: 'version', extra: 1 }), blocked);
  await assert.rejects(up({ directory_id: 201, file_name: THEMES_FILE_NAME, total_size: 1, conflict: 'version' }, '/3/drive/8/upload'), blocked, 'other drive');
  await assert.rejects(up({ directory_id: 201, file_name: THEMES_FILE_NAME, total_size: 1, conflict: 'version' }, '/3/drive/7/upload', 'text'), blocked);
  assert.strictEqual(sent.length, 0, 'nothing blocked reached the network');

  // ---- library + themes ----
  const mk = (dir) => new ThemeStore({ file: path.join(dir, 'themes.json'), backupDir: path.join(dir, 'Backups') }).load();
  const store = mk(tmp);
  const lib = new Library({ kd, store, indexFile: path.join(tmp, 'index.json'), roots: [{ id: 100, name: '01_Pictures (1-30)' }, { id: 600, name: '02_Videos' }] });
  let snap = await lib.refresh();
  // a folder inside a session folder is a session of its own: your folders keep their shape
  assert.deepStrictEqual(snap.sessions.map((s) => s.name), ['01_260103', '02_260105', '06_260227', 'extra', '02_Videos']);
  assert.strictEqual(snap.files[201].length, 5);
  assert.deepStrictEqual(snap.files[202].map((f) => f.name + ':' + f.kind), ['0201.png:image', '0202.png:image', '0203.png:image', 'lesson.mp4:video'], 'videos listed, text file skipped');
  assert.deepStrictEqual(snap.files[600].map((f) => f.kind), ['video'], 'videos folder: its own videos = one session');
  assert.strictEqual(snap.sessions.find((x) => x.id === 202).videos, 1);
  assert.strictEqual(snap.sessions.find((x) => x.id === 600).rootId, 600);
  // a single session folder picked as library folder
  const lib3 = new Library({ kd, store: mk(fs.mkdtempSync(path.join(os.tmpdir(), 'sl5-'))), indexFile: path.join(tmp, 'index3.json'), roots: [{ id: 201, name: '01_260103' }] });
  assert.deepStrictEqual((await lib3.refresh()).sessions.map((s) => s.name), ['01_260103']);
  const fileCatsBefore = JSON.stringify([...fake.files.values()].map((f) => f.cats));

  let fileInfo = null;
  const sync = new RemoteSync({ kd, store, folderId: 100, getFileInfo: () => fileInfo, setFileInfo: (fi) => (fileInfo = fi), delayMs: 30, retryMs: 50 });
  store.onChange = () => sync.schedule();
  assert.strictEqual(await sync.start(), 'none', 'nothing anywhere yet');

  snap = lib.createTheme('PSP', '#f5b942');
  const psp = snap.categories[0];
  lib.createTheme('SMT Fill', '#5b9cf5');
  snap = lib.setTheme(psp.id, [301, 332], true);
  await sync.flush();
  const remote = [...fake.files.values()].find((f) => f.name === THEMES_FILE_NAME);
  assert.ok(remote && remote.parent_id === 100, 'themes file created in the session folder');
  const rj = JSON.parse(remote.content);
  assert.strictEqual(rj.pictures['301'].name, '0101.png');
  assert.strictEqual(rj.pictures['301'].session, '01_260103');
  assert.strictEqual(rj.pictures['332'].name, '0602.jpg');
  assert.strictEqual(rj.pictures['332'].session, 'extra');
  assert.strictEqual(rj.themes.length, 2);

  // quick changes -> one upload
  const uploads = () => sent.filter((x) => x.startsWith('POST')).length;
  const u0 = uploads();
  lib.setTheme(psp.id, [302], true);
  lib.setTheme(psp.id, [303], true);
  lib.setTheme(psp.id, [304], true);
  await sync.flush();
  assert.strictEqual(uploads() - u0, 1, 'debounced into one save');
  assert.ok(remote.versions >= 1, 'saved as a new version of the same file');

  // ---- notes ----
  snap = lib.setNote(321, '01:28:00 SMT explained\n02:12 PSP');
  assert.strictEqual(snap.files[202].find((f) => f.id === 321).note, '01:28:00 SMT explained\n02:12 PSP');
  lib.setNote(601, 'intro');
  lib.setNote(601, '   ');
  assert.strictEqual(store.noteOf(601), '', 'empty note removed');
  await sync.flush();
  assert.strictEqual(JSON.parse(remote.content).pictures['321'].note, '01:28:00 SMT explained\n02:12 PSP', 'note saved in kDrive file');
  assert.strictEqual(JSON.parse(remote.content).pictures['321'].session, '02_260105');

  // ---- folder picked on the Mac -> the same folder in kDrive (read-only) ----
  fake.add(800, 1, 'Private', 'dir');
  fake.add(801, 800, '01_XAUUSD_Trade', 'dir');
  fake.add(802, 801, '02_Lectures (1-30)', 'dir');
  let found = await kd.findFolderForLocalPath('/Users/shahab/kDrive/Private/01_XAUUSD_Trade/02_Lectures (1-30)');
  assert.deepStrictEqual(found, { id: 802, path: 'Private / 01_XAUUSD_Trade / 02_Lectures (1-30)' });
  found = await kd.findFolderForLocalPath('/Users/shahab/kDrive/01_XAUUSD_Trade/02_Lectures (1-30)');
  assert.deepStrictEqual(found, { id: 802, path: 'Private / 01_XAUUSD_Trade / 02_Lectures (1-30)' }, 'sync folder = Private');
  found = await kd.findFolderForLocalPath('/Users/shahab/Library/CloudStorage/kDrive-shahab/Elsewhere/02_Lectures (1-30)');
  assert.strictEqual(found.id, 802, 'found by search');
  await assert.rejects(kd.findFolderForLocalPath('/Users/shahab/kDrive/Nope/Missing'), /not found in your kDrive/);
  await assert.rejects(kd.findFolderForLocalPath('/Users/shahab/kDrive'), /inside your kDrive folder/);

  // ---- export list (PDF / CSV) ----
  const report = require('../src/main/report');
  const rows = report.buildRows({ sessions: lib.data.sessions, files: lib.data.files, roots: [{ id: 100, path: 'My folder / 01_Pictures (1-30)' }, { id: 600, path: 'My folder / 02_Videos' }], store });
  const r301 = rows.find((r) => r.id === 301);
  assert.strictEqual(r301.folder, 'My folder / 01_Pictures (1-30) / 01_260103');
  assert.strictEqual(r301.name, '0101.png');
  assert.deepStrictEqual(r301.themes, ['PSP']);
  const r321 = rows.find((r) => r.id === 321);
  assert.strictEqual(r321.type, 'Video');
  assert.ok(r321.note.includes('01:28:00'));
  assert.ok(!rows.some((r) => r.id === 305), 'untagged files without notes are left out');
  const csv = report.toCsv(rows);
  assert.ok(csv.startsWith('\ufeff"Folder","File","Type","Flags","Themes","Takeaway","Notes","Linked Files","ID"'));
  assert.ok(csv.includes('"01:28:00 SMT explained\n02:12 PSP"'), 'multi-line notes kept inside one cell');
  const html = report.toHtml(rows, { themes: store.themes });
  assert.ok(html.includes('0101.png') && html.includes('📁 My folder / 01_Pictures (1-30) / 01_260103'));

  // ---- video streaming is a plain GET with Range ----
  const vr = await kd.streamVideo(321, 'bytes=2-5');
  assert.strictEqual(vr.status, 206);
  assert.strictEqual(await vr.text(), '2345');

  // ---- a new Mac: empty local store gets everything back ----
  const tmp2 = fs.mkdtempSync(path.join(os.tmpdir(), 'sl2-'));
  const store2 = mk(tmp2);
  let fi2 = null;
  const sync2 = new RemoteSync({ kd, store: store2, folderId: 100, getFileInfo: () => fi2, setFileInfo: (fi) => (fi2 = fi) });
  assert.strictEqual(await sync2.start(), 'downloaded');
  assert.deepStrictEqual(store2.tagsOf(301), [psp.id]);
  assert.strictEqual(store2.themes.length, 2);
  assert.strictEqual(store2.noteOf(321), '01:28:00 SMT explained\n02:12 PSP', 'notes come back on a new Mac');
  // the other folder was chosen this time: still found through search
  const store3 = mk(fs.mkdtempSync(path.join(os.tmpdir(), 'sl3-')));
  const sync3 = new RemoteSync({ kd, store: store3, folderId: 202, getFileInfo: () => null, setFileInfo: () => {} });
  assert.strictEqual(await sync3.start(), 'downloaded', 'found by search');

  // ---- newer local wins and is uploaded; older local is replaced (and backed up) ----
  store2.create('Journal', '#f78fc4');
  store2.onChange = null;
  const sync2b = new RemoteSync({ kd, store: store2, folderId: 100, getFileInfo: () => fi2, setFileInfo: (fi) => (fi2 = fi) });
  assert.strictEqual(await sync2b.start(), 'uploaded');
  assert.strictEqual(await sync.start(), 'downloaded', 'first Mac gets the newer themes');
  assert.ok(store.themes.some((t) => t.name === 'Journal'));
  assert.ok(fs.readdirSync(path.join(tmp, 'Backups')).some((n) => n.startsWith('themes-before-download-')), 'backup before replacing');

  // ---- picture re-uploaded with a new ID: found again by session + name ----
  const old = fake.files.get(303);
  fake.files.delete(303);
  fake.files.set(399, Object.assign({}, old, { id: 399 }));
  fake.files.get(201).last_modified_at = 2000;
  snap = await lib.refresh();
  assert.strictEqual(snap.relinked, 1);
  assert.deepStrictEqual(store.tagsOf(399), [psp.id]);
  assert.deepStrictEqual(store.tagsOf(303), []);

  // ---- offline: change stays on this Mac, saved later ----
  const offline = new KDrive({ token: 'TOKEN', driveId: 7, baseUrl: 'http://127.0.0.1:1', cacheDir: tmp });
  const syncOff = new RemoteSync({ kd: offline, store: mk(fs.mkdtempSync(path.join(os.tmpdir(), 'sl4-'))), folderId: 100, getFileInfo: () => null, setFileInfo: () => {} });
  assert.strictEqual(await syncOff.start(), 'offline');

  // ---- pictures: sharp grid preview + cache ----
  const g = await kd.image('grid', 301, 1000);
  assert.strictEqual(g.buffer.toString(), 'preview:301');
  const n = fake.log.length;
  await kd.image('grid', 301, 1000);
  assert.strictEqual(fake.log.length, n, 'cached');

  // ---- nothing else in kDrive changed ----
  void fileCatsBefore;
  assert.ok([...fake.files.values()].every((f) => f.cats.length === 0), 'no categories were added to any file');
  const writes = fake.log.filter((l) => !l.startsWith('GET '));
  assert.ok(writes.length > 0 && writes.every((l) => l.startsWith('POST /3/drive/7/upload?') && l.includes('file_name=' + encodeURIComponent(THEMES_FILE_NAME).replace(/%20/g, '+')) && l.includes('conflict=version')), 'only writes: the themes file');

  fake.server.closeAllConnections();
  fake.server.close();
  console.log(`client tests passed — ${sent.length} requests, ${writes.length} writes (all to ${THEMES_FILE_NAME})`);
  process.exit(0); // stop leftover timers (retry/debounce) in the test run
})().catch((e) => {
  console.error(e);
  process.exit(1);
});

// ★ important: your own mark, kept in the same file, not a theme
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartag-star-'));
  const mkStore = () => new ThemeStore({ file: path.join(dir, 'themes.json'), backupDir: path.join(dir, 'Backups') }).load();
  const st = mkStore();
  st.create('PSP', '#f5b942');
  const f = { id: 7, name: '0101.png', session: '01_260103' };
  assert.strictEqual(st.starOf(7), false);
  st.setStar([f], true);
  assert.strictEqual(st.starOf(7), true);
  assert.deepStrictEqual(st.tagsOf(7), [], 'important is not a theme');
  assert.strictEqual(mkStore().starOf(7), true, 'it survives a restart');
  st.setStar([f], false);
  assert.strictEqual(mkStore().data.pictures[7], undefined, 'unmarking leaves nothing behind');
  st.setSessionStar({ id: 3, name: '01_260103' }, true);
  assert.strictEqual(mkStore().sessionStar({ id: 3, name: '01_260103' }), true, 'a whole folder can be important too');
  console.log('important mark — ok');
}

// ? question: a second mark of your own, side by side with ★ important
{
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'smartag-ask-'));
  const mkStore = () => new ThemeStore({ file: path.join(dir, 'themes.json'), backupDir: path.join(dir, 'Backups') }).load();
  const st = mkStore();
  st.create('PSP', '#f5b942');
  const f = { id: 9, name: '0102.png', session: '01_260103' };
  assert.strictEqual(st.askOf(9), false);
  st.setAsk([f], true);
  assert.strictEqual(st.askOf(9), true);
  assert.deepStrictEqual(st.tagsOf(9), [], 'a question is not a theme');
  assert.strictEqual(st.starOf(9), false, 'and not the star either');
  assert.strictEqual(mkStore().askOf(9), true, 'it survives a restart');
  st.setStar([f], true);
  assert.ok(mkStore().askOf(9) && mkStore().starOf(9), 'one picture can be both');
  st.setStar([f], false);
  assert.strictEqual(mkStore().askOf(9), true, 'removing the star keeps the question');
  st.setAsk([f], false);
  assert.strictEqual(mkStore().data.pictures[9], undefined, 'unmarking leaves nothing behind');
  console.log('question mark — ok');
}
