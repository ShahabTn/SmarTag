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
const { buildRows, toCsv, toHtml } = require('../src/main/report');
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

console.log('links tests passed');
