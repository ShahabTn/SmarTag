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
console.log('links tests passed');
