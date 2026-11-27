// node test/ocr.test.js — reading text in pictures: queue, suggestions, dismissing, search (with a stand-in reader)
const assert = require('assert');
const os = require('os');
const fs = require('fs');
const path = require('path');
const { OcrStore, OcrManager } = require('../src/main/ocr');

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ocr-'));
const file = path.join(dir, 'ocr.json');
const texts = {
  1: 'در تريد بر اساس يىاسيى صعودى\nTOB',
  2: 'بررسی تایم فریم ۵ دقیقه در اسلاید بعدی',
  3: 'FVG and TDO and TNY',
  4: 'نقدینگی نقدینگی اسمارت',
};
let reads = 0;
const themes = [
  { id: 1, name: 'PSP' },
  { id: 2, name: 'TOB' },
  { id: 3, name: 'FVG' },
  { id: 4, name: 'True-Open', words: [{ w: 'TDO', n: 1 }, { w: 'TNY', n: 1 }] },
];
const updates = [];
const mk = (engine) =>
  new OcrManager({
    store: new OcrStore(file).load(),
    getImage: async (id) => Buffer.from(String(id)),
    getThemes: () => themes,
    onUpdate: (p) => updates.push(p),
    makeEngine: async () => engine,
  });
const engine = { label: 'stand-in', recognize: async (b) => (reads++, texts[Number(b.toString())] || '') };
const idle = async (m) => {
  while (m.running || m.queue.length) await new Promise((r) => setTimeout(r, 5));
};

(async () => {
  const m = mk(engine);
  m.enqueue([1, 2, 3, 4]);
  m.enqueue([1, 2]); // already queued: not read twice
  await idle(m);
  assert.strictEqual(reads, 4);
  assert.strictEqual(m.status().count, 4);
  assert.strictEqual(m.status().engine, 'stand-in');

  // the dictionary = theme names + words you added + a Persian spelling guess for abbreviations
  const sg = (id) => m.suggest(id).map((h) => h.themeId).sort();
  assert.deepStrictEqual(sg(1), [1, 2], 'PSP (Persian, damaged) and TOB');
  assert.deepStrictEqual(sg(2), [], 'normal words suggest nothing');
  assert.deepStrictEqual(sg(3), [3, 4], 'FVG, and TDO + TNY are both True-Open');
  assert.strictEqual(m.suggest(3).find((h) => h.themeId === 4).hits, 2);
  assert.deepStrictEqual(sg(4), []);

  // dismissing a suggestion removes it for that picture only
  m.store.dismiss(1, 2);
  assert.deepStrictEqual(sg(1), [1]);
  assert.deepStrictEqual(m.suggest(3).length, 2);

  // everything at once (what the window shows after a dictionary change)
  const all = m.allSuggestions();
  assert.deepStrictEqual(Object.keys(all).sort(), ['1', '3']);

  // a word you add later makes old pictures match, without reading them again
  themes[0].words = [{ w: 'نقدینگی', n: 1 }];
  assert.deepStrictEqual(Object.keys(m.allSuggestions()).sort(), ['1', '3', '4']);

  // words from a picture that you could add to the dictionary
  assert.deepStrictEqual(m.candidates(4, 10), ['اسمارت']);

  // search in the text of pictures
  assert.deepStrictEqual(m.search('پی اس پی').sort(), ['1']);
  assert.deepStrictEqual(m.search('inside').length, 0);
  assert.deepStrictEqual(m.search('tdo'), ['3']);

  // the text stays on this Mac: a new session loads it again
  m.store.flush();
  const again = mk(engine);
  assert.strictEqual(again.store.count(), 4);
  assert.deepStrictEqual(again.store.dismissed(1), [2]);
  assert.ok(updates.length > 0 && updates[updates.length - 1].status);

  // read now, also when it was read before
  const before = reads;
  assert.strictEqual(await m.readNow(2), texts[2]);
  assert.strictEqual(reads, before + 1);

  // no reader installed: a clear message, nothing stuck
  const none = new OcrManager({ store: new OcrStore(path.join(dir, 'x.json')), getImage: async () => Buffer.from('1'), getThemes: () => themes, onUpdate: () => {}, makeEngine: async () => { throw new Error('no reader'); } });
  none.enqueue([9]);
  await idle(none);
  assert.strictEqual(none.status().error, 'no reader');
  assert.strictEqual(none.running, false);
  assert.strictEqual(none.queue.length, 0);

  // a picture that fails does not stop the others
  let n = 0;
  const flaky = mk({ label: 'flaky', recognize: async (b) => { if (++n === 1) throw new Error('bad picture'); return 'TOB'; } });
  flaky.store.clear();
  flaky.enqueue([11, 12, 13]);
  await idle(flaky);
  assert.strictEqual(flaky.store.count(), 2);

  // cancel empties the queue
  const slow = mk({ label: 's', recognize: async () => new Promise((r) => setTimeout(() => r('x'), 30)) });
  slow.store.clear();
  slow.enqueue([21, 22, 23, 24, 25]);
  slow.cancel();
  await idle(slow);
  assert.ok(slow.store.count() < 5);

  // clear
  m.store.clear();
  assert.strictEqual(m.store.count(), 0);
  console.log('ocr tests passed');
  process.exit(0);
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
