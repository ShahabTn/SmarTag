// node test/links.test.js — connections between pictures and pictures from this Mac live only in the themes file.
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { ThemeStore } = require('../src/main/themes');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'links-'));
const file = path.join(dir, 't.json');
const mk = () => new ThemeStore({ file, backupDir: path.join(dir, 'b') }).load();
const store = mk();
const A = { id: 1, name: 'a.png', session: 's1', size: 10 };
const B = { id: 2, name: 'b.png', session: 's2', size: 10 };

store.addLink(A, B, '  same   setup ');
assert.deepStrictEqual(store.linksOf(1), [{ to: 2, label: 'same setup' }], 'A links to B, label tidied');
assert.deepStrictEqual(store.linksOf(2), [{ to: 1, label: 'same setup' }], 'and B links back to A');
store.addLink(A, A, 'self');
assert.strictEqual(store.linksOf(1).length, 1, 'a picture is never linked to itself');
store.addLink(B, A, 'again');
assert.deepStrictEqual(store.linksOf(1), [{ to: 2, label: 'again' }], 'linking twice keeps one link, newest label');

store.addAtt(A, { name: 'x.png', label: '', path: '/Users/me/x.png' });
store.addAtt(A, { name: 'y.png', label: '', copy: 'data:image/jpeg;base64,AAAA' });
assert.strictEqual(store.attsOf(1).length, 2);

const again = mk(); // saved and loaded back
assert.strictEqual(again.linksOf(2)[0].to, 1, 'links survive saving');
assert.strictEqual(again.attsOf(1)[1].copy, 'data:image/jpeg;base64,AAAA', 'the small copy survives saving');
again.data.pictures[1].atts.push({ name: 'bad', copy: 'javascript:alert(1)' });
const text = JSON.parse(again.toText());
assert.ok(text.pictures[1].atts.length >= 2);

store.removeAtt(1, 0);
assert.strictEqual(store.attsOf(1).length, 1);
store.removeLink(2, 1);
assert.deepStrictEqual([store.linksOf(1), store.linksOf(2)], [[], []], 'removing a link removes it on both pictures');
store.removeAtt(1, 0);
assert.strictEqual(store.data.pictures[1], undefined, 'a picture with nothing left is dropped from the file');

// Drive-proof links: switching kDrive -> Mac / Google Drive remaps IDs AND links[].to symmetrically
const { buildRows, toCsv, toHtml, toSpec } = require('../src/main/report');
const { Library } = require('../src/main/library');
const s2 = new ThemeStore({ file: path.join(dir, 't2.json'), backupDir: path.join(dir, 'b2') }).load();
const v1 = { id: 100, name: 'lec1.mp4', session: 'videos', path: 'chapter 1/videos/lec1.mp4', size: 5000 };
const c1 = { id: 200, name: '0105.png', session: 'folder 1.1', path: 'chapter 1/pictures/folder 1.1/0105.png', size: 900 };
s2.addLink(v1, c1, '01:57:43');
s2.setTake(c1, 'CISD + FVG entry');
assert.strictEqual(s2.linksOf(100)[0].toPath, 'chapter 1/pictures/folder 1.1/0105.png', 'toPath is saved on link');

// Simulate switching to Google Drive / Mac where both files get brand-new IDs
const newFiles = [
  { id: 9001, name: 'lec1.mp4', session: 'videos', path: 'chapter 1/videos/lec1.mp4', size: 5000, kind: 'video' },
  { id: 9002, name: '0105.png', session: 'folder 1.1', path: 'chapter 1/pictures/folder 1.1/0105.png', size: 900, kind: 'image' },
];
const rep = s2.reconnect(newFiles, true);
assert.strictEqual(rep.byPath, 2, 'both video and chart matched by path');
assert.strictEqual(s2.linksOf(9001)[0].to, 9002, 'video link target remapped to new chart ID');
assert.strictEqual(s2.linksOf(9002)[0].to, 9001, 'chart link target remapped to new video ID');
assert.strictEqual(s2.takeOf(9002), 'CISD + FVG entry', 'takeaway preserved');

// Databook PDF/CSV export includes links & takeaways
const rows = buildRows({
  sessions: [{ id: 1, name: 'videos', rootId: 1 }, { id: 2, name: 'folder 1.1', rootId: 2 }],
  files: { 1: [newFiles[0]], 2: [newFiles[1]] },
  roots: [{ id: 1, path: 'chapter 1 / videos' }, { id: 2, path: 'chapter 1 / pictures / folder 1.1' }],
  store: s2,
});
assert.strictEqual(rows.length, 2, 'both linked video and chart appear in Databook');
assert.ok(toCsv(rows).includes('01:57:43 ->'), 'CSV includes linked file timestamp & path');
assert.ok(toHtml(rows).includes('CISD + FVG entry'), 'HTML/PDF Databook includes takeaway');

// --- Regression Tests for Findings 1-10 ---

// 1. Finding 1: Disconnected chapter link is NEVER hijacked by another chapter's same folder/name
{
  const s3 = new ThemeStore({ file: path.join(dir, 't3.json'), backupDir: path.join(dir, 'b3') }).load();
  const ch1Vid = { id: 501, name: 'lec1.mp4', session: 'videos', path: 'chapter 1/videos/lec1.mp4', size: 1000 };
  const ch1Pic = { id: 502, name: '0101.png', session: 'folder 1.1', path: 'chapter 1/pictures/folder 1.1/0101.png', size: 200 };
  const ch2Vid = { id: 601, name: 'lec1.mp4', session: 'videos', path: 'chapter 2/videos/lec1.mp4', size: 1000 };
  s3.addLink(ch1Pic, ch1Vid, '00:15:00');
  s3.relink([ch1Pic, ch2Vid]); // chapter 1/videos is disconnected; only chapter 2/videos/lec1.mp4 is present
  assert.strictEqual(s3.linksOf(502)[0].to, 501, 'disconnected target ID is preserved, never hijacked to chapter 2');
  assert.strictEqual(s3.linksOf(502)[0].toPath, 'chapter 1/videos/lec1.mp4', 'original toPath stays intact');
}

// 2. Finding 2: Re-uploading chapter 1's video does NOT merge into chapter 2's same-named video
{
  const s4 = new ThemeStore({ file: path.join(dir, 't4.json'), backupDir: path.join(dir, 'b4') }).load();
  s4.create('SMT', '#5b9cf5');
  s4.create('FVG', '#e8b94a');
  const [smt, fvg] = s4.themes.map((t) => t.id);
  const v1old = { id: 501, name: 'lec1.mp4', session: 'videos', path: 'chapter 1/videos/lec1.mp4', size: 100 };
  const v2 = { id: 601, name: 'lec1.mp4', session: 'videos', path: 'chapter 2/videos/lec1.mp4', size: 100 };
  s4.set(smt, [v1old], true);
  s4.setNote(v1old, 'chapter 1 only');
  s4.set(fvg, [v2], true);
  s4.setNote(v2, 'chapter 2 only');

  const v1new = { id: 599, name: 'lec1.mp4', session: 'videos', path: 'chapter 1/videos/lec1.mp4', size: 100 };
  const moved = s4.relink([v1new, v2]);
  assert.strictEqual(moved, 1, 'exactly 1 re-uploaded entry moved');
  assert.deepStrictEqual(s4.tagsOf(599), [smt], 'new ch1 video receives ch1 tags');
  assert.strictEqual(s4.noteOf(599), 'chapter 1 only', 'new ch1 video receives ch1 note');
  assert.deepStrictEqual(s4.tagsOf(601), [fvg], 'ch2 video keeps ONLY ch2 tags');
  assert.strictEqual(s4.noteOf(601), 'chapter 2 only', 'ch2 video keeps ONLY ch2 note');
}

// 3. Findings 3, 4, 5, 6, 10: Google Drive matchByName mode with duplicate videos/lec1.mp4 across chapters
{
  const s5 = new ThemeStore({ file: path.join(dir, 't5.json'), backupDir: path.join(dir, 'b5') }).load();
  s5.create('SMT', '#5b9cf5');
  s5.create('CISD', '#4ade80');
  const [smt, cisd] = s5.themes.map((t) => t.id);
  const kv1 = { id: 1001, name: 'lec1.mp4', session: 'videos', path: 'trading/chapter 1/videos/lec1.mp4', size: 100 };
  const kv2 = { id: 1002, name: 'lec1.mp4', session: 'videos', path: 'trading/chapter 2/videos/lec1.mp4', size: 100 };
  const kp1 = { id: 1003, name: '0105.png', session: 'folder 1.1', path: 'trading/chapter 1/pictures/folder 1.1/0105.png', size: 50 };
  s5.set(smt, [kv1], true);
  s5.set(cisd, [kv2], true);
  s5.addLink(kv1, kp1, '01:57:43');
  s5.setSessionNote({ id: 701, name: 'videos', path: 'trading/chapter 1/videos' }, 'Ch1 session note');
  s5.setSessionNote({ id: 702, name: 'videos', path: 'trading/chapter 2/videos' }, 'Ch2 session note');

  const glib = new Library({
    kd: { driveId: 'g1' },
    store: s5,
    indexFile: path.join(dir, 'g-idx.json'),
    roots: [{ id: 1, name: 'My Drive', path: 'My Drive' }],
    matchByName: true,
  });
  glib.data = {
    driveId: 'g1',
    sessions: [
      { id: 7001, name: 'videos', rootId: 1, path: 'My Drive/chapter 1/videos' },
      { id: 7002, name: 'videos', rootId: 1, path: 'My Drive/chapter 2/videos' },
      { id: 7003, name: 'folder 1.1', rootId: 1, path: 'My Drive/chapter 1/pictures/folder 1.1' },
    ],
    files: {
      7001: [{ id: 8001, name: 'lec1.mp4', sub: '', kind: 'video', size: 100 }],
      7002: [{ id: 8002, name: 'lec1.mp4', sub: '', kind: 'video', size: 100 }],
      7003: [{ id: 8003, name: '0105.png', sub: '', kind: 'image', size: 50 }],
    },
    updatedAt: Date.now(),
  };
  const snap = glib.snapshot();
  const gf1 = snap.files[7001][0];
  const gf2 = snap.files[7002][0];
  const gf3 = snap.files[7003][0];

  assert.strictEqual(gf1.path, 'My Drive/chapter 1/videos/lec1.mp4', 'Finding 4: snapshot includes full file path');
  assert.deepStrictEqual(gf1.categories, [smt], 'Finding 5: Google ch1 video resolves to ch1 tags only');
  assert.deepStrictEqual(gf2.categories, [cisd], 'Finding 5: Google ch2 video resolves to ch2 tags only');
  assert.strictEqual(gf1.links[0].to, 8003, 'Finding 3: video link target translated to Google ID 8003');
  assert.strictEqual(gf3.links[0].to, 8001, 'Finding 3: chart link target translated to Google ID 8001');
  assert.strictEqual(snap.sessions[0].note, 'Ch1 session note', 'Finding 6: ch1 session note isolated');
  assert.strictEqual(snap.sessions[1].note, 'Ch2 session note', 'Finding 6: ch2 session note isolated');

  // Tagging in Google mode keeps stored kDrive path intact (Finding 10)
  glib.setTake(8001, 'New takeaway from Google');
  assert.strictEqual(s5.data.pictures[1001].path, 'trading/chapter 1/videos/lec1.mp4', 'Finding 10: stored kDrive path not overwritten');
  // Removing a broken/missing link never throws (Finding 10)
  glib.removeLink(8001, 999999);
}

// 4. Finding 7: mergeJson preserves star, ask, links, atts, and session star
{
  const s6 = new ThemeStore({ file: path.join(dir, 't6.json'), backupDir: path.join(dir, 'b6') }).load();
  const p1 = { id: 10, name: 'x.png', session: 'S1', size: 10 };
  const p2 = { id: 11, name: 'y.png', session: 'S1', size: 10 };
  s6.setStar([p1], true);
  s6.setAsk([p1], true);
  s6.addLink(p1, p2, '00:10');
  s6.addAtt(p1, { name: 'att.png', label: '', path: '/tmp/att.png' });
  s6.setSessionStar({ id: 55, name: 'S1', path: 'chapter 1/S1' }, true);

  const s7 = new ThemeStore({ file: path.join(dir, 't7.json'), backupDir: path.join(dir, 'b7') }).load();
  s7.mergeJson(s6.exportJson());
  assert.strictEqual(s7.starOf(10), true, 'mergeJson keeps star');
  assert.strictEqual(s7.askOf(10), true, 'mergeJson keeps ask');
  assert.strictEqual(s7.linksOf(10).length, 1, 'mergeJson keeps links');
  assert.strictEqual(s7.attsOf(10).length, 1, 'mergeJson keeps atts');
  assert.strictEqual(s7.sessionStar({ id: 55, name: 'S1', path: 'chapter 1/S1' }), true, 'mergeJson keeps session star');
}

// 5. Finding 8: reconnect takes backup snapshot even when only links are remapped
{
  const bdir8 = path.join(dir, 'b8');
  const s8 = new ThemeStore({ file: path.join(dir, 't8.json'), backupDir: bdir8 }).load();
  const vid = { id: 9001, name: 'lec1.mp4', session: 'videos', path: 'chapter 1/videos/lec1.mp4', size: 5000 };
  const picOld = { id: 200, name: '0105.png', session: 'folder 1.1', path: 'chapter 1/pictures/folder 1.1/0105.png', size: 900 };
  s8.addLink(vid, picOld, '01:57:43');
  delete s8.data.pictures[200]; // leave only vid (already live ID 9001) with orphan link to old ID 200
  const picNew = { id: 9002, name: '0105.png', session: 'folder 1.1', path: 'chapter 1/pictures/folder 1.1/0105.png', size: 900 };
  s8.reconnect([vid, picNew], true);
  assert.strictEqual(s8.linksOf(9001)[0].to, 9002, 'orphan link remapped via toPath');
  assert.ok(fs.readdirSync(bdir8).some((n) => /before-reconnect/.test(n)), 'snapshot written before link-only reconnect');
}

// 6. Findings 9 & 10: toCsv formula guard, toHtml dir="auto" on links, and 4-column toSpec
{
  const r2 = [{
    folder: 'chapter 1',
    name: '0105.png',
    type: 'Picture',
    themes: ['SMT'],
    take: '=SUM(A1:A2)',
    note: 'توضیح فارسی',
    star: true,
    ask: false,
    links: [{ label: '01:57:43', target: 'chapter 1 / lec1.mp4' }],
    id: 1,
  }];
  const csv2 = toCsv(r2);
  assert.ok(csv2.includes(`"'=SUM(A1:A2)"`), 'CSV neutralizes leading formula character');
  const html2 = toHtml(r2);
  assert.ok(html2.includes('<div dir="auto">↔'), 'HTML link line uses dir="auto"');
  const spec = toSpec(r2);
  assert.deepStrictEqual(spec.sections[0].columns, ['File', 'Themes', 'Takeaway & Notes', 'Linked Files']);
  assert.ok(spec.sections[0].rows[0][0].includes('★'), 'Word row includes star flag');
  assert.ok(spec.sections[0].rows[0][2].includes('=SUM(A1:A2)'), 'Word row includes takeaway');
  assert.ok(spec.sections[0].rows[0][3].includes('01:57:43'), 'Word row includes links');
}

// 7. Legacy Issues A & B: pre-commit pathless session notes & tags never leak/overwrite across chapters on Google Drive
{
  const s9 = new ThemeStore({ file: path.join(dir, 't9.json'), backupDir: path.join(dir, 'b9') }).load();
  s9.create('SMT', '#5b9cf5');
  const smtId = s9.themes[0].id;
  // Saved BEFORE path tracking existed (no path on either picture entry or session note)
  s9.set(smtId, [{ id: 1001, name: 'lec1.mp4', session: 'videos' }], true);
  s9.setSessionNote({ id: 701, name: 'videos' }, 'Legacy Ch1 note');

  const glib2 = new Library({
    kd: { driveId: 'g2' },
    store: s9,
    indexFile: path.join(dir, 'g2-idx.json'),
    roots: [{ id: 1, name: 'My Drive', path: 'My Drive' }],
    matchByName: true,
  });
  glib2.data = {
    driveId: 'g2',
    sessions: [
      { id: 7001, name: 'videos', rootId: 1, path: 'My Drive/chapter 1/videos' },
      { id: 7002, name: 'videos', rootId: 1, path: 'My Drive/chapter 2/videos' },
    ],
    files: {
      7001: [{ id: 8001, name: 'lec1.mp4', sub: '', kind: 'video', size: 100 }],
      7002: [{ id: 8002, name: 'lec1.mp4', sub: '', kind: 'video', size: 100 }],
    },
    updatedAt: Date.now(),
  };

  // Issue B: Duplicate live session/name skips legacy fallback so ch2 doesn't steal ch1's legacy tags
  const snapBefore = glib2.snapshot();
  assert.deepStrictEqual(snapBefore.files[7001][0].categories, [], 'ambiguous legacy pathless file does not guess ch1');
  assert.deepStrictEqual(snapBefore.files[7002][0].categories, [], 'ambiguous legacy pathless file does not bleed to ch2');

  // Issue A: Editing ch2 session note on Google copy creates 7002 entry and NEVER overwrites legacy 701
  assert.strictEqual(snapBefore.sessions[0].note, '', 'ambiguous legacy session note is not guessed');
  assert.strictEqual(snapBefore.sessions[1].note, '', 'ambiguous legacy session note does not bleed to ch2');
  glib2.setSessionNote(7002, 'Ch2 new note');
  assert.strictEqual(s9.data.sessions[701].note, 'Legacy Ch1 note', 'legacy Ch1 note stays untouched');
  assert.strictEqual(s9.data.sessions[7002].note, 'Ch2 new note', 'Ch2 note saved under its own ID');

  // After one kDrive refresh/load, fillSessionPaths stamps path onto 701 so Ch1 resolves cleanly on Google Drive
  const filled = s9.fillSessionPaths([{ id: 701, name: 'videos', path: 'trading/chapter 1/videos' }]);
  assert.strictEqual(filled, 1, 'legacy session note path filled');
  const snapAfter = glib2.snapshot();
  assert.strictEqual(snapAfter.sessions[0].note, 'Legacy Ch1 note', 'Ch1 legacy note now resolves cleanly by path');
  assert.strictEqual(snapAfter.sessions[1].note, 'Ch2 new note', 'Ch2 keeps its own separate note');
}

// 8. Startup rescan cache: Library.load() preserves `tree` so unchanged leaf folders are skipped after restart
(async () => {
  const s10 = new ThemeStore({ file: path.join(dir, 't10.json'), backupDir: path.join(dir, 'b10') }).load();
  const calls = [];
  const fakeKd = {
    driveId: 'd10',
    async listOne(id) {
      calls.push(id);
      if (id === 1) return { media: [], dirs: [{ id: 2, name: '01_260103', modified: 12345 }, { id: 3, name: '02_260105', modified: 67890 }] };
      if (id === 2) return { media: [{ id: 21, name: 'a.png', sub: '', kind: 'image', size: 10 }], dirs: [] };
      if (id === 3) return { media: [{ id: 31, name: 'b.png', sub: '', kind: 'image', size: 10 }], dirs: [] };
      return { media: [], dirs: [] };
    },
  };
  const idxFile = path.join(dir, 'idx10.json');
  const lib1 = new Library({ kd: fakeKd, store: s10, indexFile: idxFile, roots: [{ id: 1, name: 'Root', path: 'Root' }] });
  await lib1.refresh();
  assert.deepStrictEqual(calls.slice().sort((a, b) => a - b), [1, 2, 3], 'first scan lists root and both leaf sessions');

  // Simulate app restart: new Library instance loads index.json, then refreshes
  calls.length = 0;
  const lib2 = new Library({ kd: fakeKd, store: s10, indexFile: idxFile, roots: [{ id: 1, name: 'Root', path: 'Root' }] });
  lib2.load();
  await lib2.refresh();
  assert.deepStrictEqual(calls, [1], 'after restart, unchanged leaf sessions 2 & 3 are skipped (0 API calls)');
  assert.strictEqual(lib2.data.sessions.length, 2, 'both sessions preserved from cache');

  // 9. Renaming/moving a folder inside kDrive immediately updates and saves file paths, link toPath, and session note path
  const s11 = new ThemeStore({ file: path.join(dir, 't11.json'), backupDir: path.join(dir, 'b11') }).load();
  let saveCalls = 0;
  s11.onChange = () => { saveCalls++; };
  const t11 = s11.create('SMT', '#5fd17a');
  const pic11 = { id: 801, name: 'chart.png', session: '01', path: 'Trading / LEVEL-02-A / 01 / chart.png' };
  const vid11 = { id: 802, name: 'lec.mp4', session: 'Videos', path: 'Trading / LEVEL-02-A / Videos / lec.mp4' };
  s11.set(t11.id, [pic11], true);
  s11.addLink(vid11, pic11, '12:34');
  s11.setSessionNote({ id: 901, name: '01', path: 'Trading / LEVEL-02-A / 01' }, 'Folder 01 note');
  saveCalls = 0;

  // Rename folder 01 -> 01_261210 inside kDrive (same IDs 801 & 901)
  const pic11Renamed = { id: 801, name: 'chart.png', session: '01_261210', path: 'Trading / LEVEL-02-A / 01_261210 / chart.png' };
  s11.relink([pic11Renamed, vid11]);
  assert.strictEqual(saveCalls, 1, 'real rename/move in kDrive triggers save() immediately');
  assert.strictEqual(s11.data.pictures[801].path, 'Trading / LEVEL-02-A / 01_261210 / chart.png');
  assert.strictEqual(s11.data.pictures[801].prev, 'Trading / LEVEL-02-A / 01 / chart.png');
  assert.strictEqual(s11.data.pictures[802].links[0].toPath, 'Trading / LEVEL-02-A / 01_261210 / chart.png');

  // Subsequent unchanged refresh triggers 0 saves
  saveCalls = 0;
  s11.relink([pic11Renamed, vid11]);
  assert.strictEqual(saveCalls, 0, 'unchanged refresh triggers 0 saves');

  // Session note path updates on rename too
  const sessChanged = s11.fillSessionPaths([{ id: 901, name: '01_261210', path: 'Trading / LEVEL-02-A / 01_261210' }]);
  assert.strictEqual(sessChanged, 1, 'renamed session note path & name updated');
  assert.strictEqual(s11.data.sessions[901].path, 'Trading / LEVEL-02-A / 01_261210');
  assert.strictEqual(s11.data.sessions[901].name, '01_261210');
  assert.strictEqual(saveCalls, 1, 'renamed session note triggers save()');

  console.log('links tests passed');
})().catch((err) => { console.error(err); process.exit(1); });
