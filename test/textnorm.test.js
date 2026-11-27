// node test/textnorm.test.js — matching of text read in pictures against the dictionary
const assert = require('assert');
const { findHits, key, textHas, persianSpelling, candidateWords, near } = require('../src/main/textnorm');

// the same Persian word, written in different ways, is one word
const psp = key('پی اس پی');
assert.strictEqual(key('پی‌اس‌پی'), psp, 'half-space');
assert.strictEqual(key('پیاس‌پی'), psp, 'no spaces');
assert.strictEqual(key('ﭖﻱ ﺍﺱ ﭖﻱ'), psp, 'presentation forms');
assert.strictEqual(key('يىاسيى'), psp, 'text reading often drops the dots of پ and ی');
assert.strictEqual(key('۲۰۲۶'), '2026', 'Persian digits');
assert.strictEqual(key('مَنیپولیشن'), key('منیپولیشن'), 'vowel marks');
assert.strictEqual(key('Order-Flow'), key('order flow'));
assert.strictEqual(key('Manip.'), 'manip');

const dict = [
  { themeId: 1, word: 'PSP' }, { themeId: 1, word: 'پی اس پی' },
  { themeId: 2, word: 'TOB' }, { themeId: 2, word: 'تی او بی' },
  { themeId: 3, word: 'Order-Flow' },
  { themeId: 4, word: 'CISD' }, { themeId: 4, word: 'سی ای اس دی' },
  { themeId: 5, word: 'Session', n: 2 },
  { themeId: 6, word: 'کانسالیدیشن' },
  { themeId: 7, word: 'TDO' }, { themeId: 7, word: 'TNY' }, // two labels, one theme (True-Open)
];
const ids = (t) => findHits(t, dict).map((h) => h.themeId);

// text as the reader returned it for your pictures (Arabic reader: پ and ی are damaged)
assert.deepStrictEqual(ids('در تريد بر اساس ILA روى ارزى تريد م ىكنيم كه در يىاسيى صعودى يىاسيى نزولى'), [1]);
assert.strictEqual(findHits('در تريد يىاسيى و يىاسيى', dict)[0].hits, 2, 'hits are counted');
assert.deepStrictEqual(ids('TOB / 1st Candle inside-bar\nTOB'), [2]);
assert.deepStrictEqual(ids('cl أس دى\nCISD\nلك'), [4]);
assert.deepStrictEqual(ids('سایکل بعدی: ایجاد کانساليديشن و مَنیپولیشن'), [6], 'one letter wrong in a long word still matches');
assert.deepStrictEqual(ids('تی او بی'), [2], 'Persian letter names');
assert.deepStrictEqual(ids('the order flow is clear'), [3], 'words apart');
assert.deepStrictEqual(ids('TNY and TDO lines'), [7]);
assert.strictEqual(findHits('TNY and TDO lines', dict)[0].hits, 2);

// nothing else counts
assert.deepStrictEqual(ids('بررسی تایم فریم ۵ دقیقه در اسلاید بعدی'), []);
assert.deepStrictEqual(ids('ATH Gold Spot / U.S. Dollar 1h FXCM 4,445.84'), []);
assert.deepStrictEqual(ids('pspx topb xpsp'), [], 'only whole words');
assert.deepStrictEqual(ids('Session one'), [], 'a weak word needs two hits');
assert.deepStrictEqual(ids('Session one, session two'), [5]);
assert.deepStrictEqual(findHits('', dict), []);
assert.deepStrictEqual(ids('P S P'), [], 'single letters are not a word');

// strongest first
assert.deepStrictEqual(ids('TOB TOB TOB PSP'), [2, 1]);

assert.ok(near('abcdefgh', 'abcdefgx') && near('abcdefgh', 'abcdfgh') && !near('abcdefgh', 'abcxxfgh'));

// Persian spelling guess for abbreviations (checked against your pictures: TOB, CISD, FVG)
assert.strictEqual(persianSpelling('TOB'), 'تی او بی');
assert.strictEqual(persianSpelling('CISD'), 'سی ای اس دی');
assert.strictEqual(persianSpelling('FVG'), 'اف وی جی');
assert.strictEqual(persianSpelling('PSP'), 'پی اس پی');
assert.strictEqual(persianSpelling('Order-Flow'), '');
assert.strictEqual(persianSpelling('C2C'), '');

// searching the text of pictures
assert.ok(textHas('در تريد يىاسيى صعودى', 'پی اس پی'));
assert.ok(textHas('TOB / 1st Candle inside-bar', 'inside bar'));
assert.ok(!textHas('abc', 'a'));

// words you could add to the dictionary
assert.deepStrictEqual(candidateWords('نقدینگی نقدینگی اسمارت 12 ab PSP', ['PSP']), ['نقدینگی', 'اسمارت']);

// only abbreviations in capitals get an automatic spelling
assert.strictEqual(persianSpelling('Manip.'), '', 'a shortened word is not spelled out');
assert.strictEqual(persianSpelling('True-Open'), '');
assert.strictEqual(persianSpelling('SMT-Fill'), '');
assert.ok(persianSpelling('CISD').length > 0);
assert.ok(persianSpelling('TOB').length > 0);

console.log('textnorm tests passed');
