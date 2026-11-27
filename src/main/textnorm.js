// Text matching for pictures: turns what was read in a picture into theme suggestions.
// Only words from the dictionary count (theme names + the words you added); every other word is ignored.
//
// Persian text is written in many ways (پی اس پی / پی‌اس‌پی / پیاس‌پی) and text reading often garbles the dots
// of letters. So both the dictionary and the text are reduced to their basic letter shapes before they are compared.

const ZW = /[‌‍‎‏‪-‮⁦-⁩﻿]/g; // half-space and invisible marks
const MARKS = /[ً-ٰٟۖ-ۭـ]/g; // vowel marks, tatweel

// letters that look the same without their dots end up as one shape
const SHAPES = {
  ٮ: 'بپتثنیيىئٮٻپٹ',
  ح: 'جچحخ',
  د: 'دذ',
  ر: 'رزژ',
  س: 'سش',
  ص: 'صض',
  ط: 'طظ',
  ع: 'عغ',
  ف: 'فق',
  ك: 'کكگ',
  ه: 'هة',
  و: 'وؤ',
  ا: 'اآأإٱ',
};
const SHAPE = {};
for (const [to, from] of Object.entries(SHAPES)) for (const c of from) SHAPE[c] = to;

function digits(s) {
  return s.replace(/[۰-۹]/g, (c) => String(c.charCodeAt(0) - 0x06f0)).replace(/[٠-٩]/g, (c) => String(c.charCodeAt(0) - 0x0660));
}

// one piece of text -> lower case, no marks, basic letter shapes
function fold(s) {
  s = digits(String(s || '').normalize('NFKC'))
    .replace(ZW, ' ')
    .replace(MARKS, '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, ''); // é -> e (Latin accents only; Arabic marks are already gone)
  let out = '';
  for (const c of s) out += SHAPE[c] || c;
  return out;
}

// words of a text, in order, each folded
function tokens(text) {
  return fold(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

// The dictionary word as it is compared: letters and digits only, folded, no spaces.
function key(word) {
  return tokens(word).join('');
}

// letter names as Persian text writes them (TOB = تی او بی); used for a first guess of Persian spellings
const LETTER = {
  a: 'ای', b: 'بی', c: 'سی', d: 'دی', e: 'ای', f: 'اف', g: 'جی', h: 'اچ', i: 'ای', j: 'جی', k: 'کی', l: 'ال', m: 'ام',
  n: 'ان', o: 'او', p: 'پی', q: 'کیو', r: 'آر', s: 'اس', t: 'تی', u: 'یو', v: 'وی', w: 'دبلیو', x: 'اکس', y: 'وای', z: 'زد',
};
// 'PSP' -> 'پی اس پی'; only for names made of 2 to 6 plain Latin letters (with - or . between allowed)
function persianSpelling(name) {
  const letters = String(name || '').replace(/[-.\s]/g, '');
  // only for abbreviations written in capitals (TOB, PSP, CISD) — not for shortened words like "Manip."
  if (!/^[A-Z]{2,6}$/.test(letters)) return '';
  return [...letters.toLowerCase()].map((c) => LETTER[c]).join(' ');
}

// edit distance of at most 1 (one letter wrong, missing or extra)
function near(a, b) {
  if (a === b) return true;
  const d = a.length - b.length;
  if (d > 1 || d < -1) return false;
  let i = 0;
  let j = 0;
  let miss = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      i++;
      j++;
      continue;
    }
    if (++miss > 1) return false;
    if (a.length > b.length) i++;
    else if (a.length < b.length) j++;
    else {
      i++;
      j++;
    }
  }
  return miss + (a.length - i) + (b.length - j) <= 1;
}

// words = [{ themeId, word, n }] — n = how many times the word must appear before it counts (1 or 2)
// returns [{ themeId, hits, words }] strongest first
function findHits(text, words) {
  const toks = tokens(text);
  if (!toks.length || !words.length) return [];
  const entries = words
    .map((w) => ({ themeId: w.themeId, word: w.word, n: w.n === 2 ? 2 : 1, k: key(w.word), t: tokens(w.word) }))
    .filter((e) => e.k.length >= 2);
  for (const e of entries) e.latin = /[a-z]/.test(e.k);
  const count = new Map(); // entry -> times found
  for (let i = 0; i < toks.length; i++) {
    for (const e of entries) {
      let ok = false;
      if (e.latin) {
        // Latin words: the same words in the same order (order-flow = order flow = orderflow), never loose letters
        ok = toks[i] === e.k || (e.t.length > 1 && e.t.every((t, j) => toks[i + j] === t)) || (e.k.length >= 7 && near(e.k, toks[i]));
      } else {
        // Persian words may be split anywhere (پی اس پی = پی‌اس‌پی = پیاس‌پی), so up to 5 pieces are joined
        let joined = '';
        for (let len = 1; len <= 5 && i + len <= toks.length && !ok; len++) {
          joined += toks[i + len - 1];
          ok = e.k === joined || (e.k.length >= 7 && joined.length >= 7 && near(e.k, joined));
        }
      }
      if (ok) count.set(e, (count.get(e) || 0) + 1);
    }
  }
  const byTheme = new Map();
  for (const [e, c] of count) {
    if (c < e.n) continue;
    const cur = byTheme.get(e.themeId) || { themeId: e.themeId, hits: 0, words: [] };
    cur.hits += c;
    if (cur.words.indexOf(e.word) < 0) cur.words.push(e.word);
    byTheme.set(e.themeId, cur);
  }
  return [...byTheme.values()].sort((a, b) => b.hits - a.hits);
}

// does the text of a picture contain what was typed in the search box?
function textHas(text, query) {
  const q = key(query);
  if (q.length < 2) return false;
  return tokens(text).join(' ').replace(/ /g, '').includes(q);
}

// words read in a picture that could be added to the dictionary: new, 3+ letters, not numbers, most frequent first
function candidateWords(text, known, limit) {
  const have = new Set(known.map(key));
  const seen = new Map();
  for (const raw of String(text || '').normalize('NFKC').replace(ZW, ' ').split(/[^\p{L}\p{N}]+/u)) {
    const k = key(raw);
    if (k.length < 3 || /^\d+$/.test(k) || have.has(k)) continue;
    const cur = seen.get(k) || { word: raw.replace(MARKS, ''), n: 0 };
    cur.n++;
    seen.set(k, cur);
  }
  return [...seen.values()].sort((a, b) => b.n - a.n).slice(0, limit || 40).map((x) => x.word);
}

module.exports = { fold, tokens, key, findHits, textHas, persianSpelling, candidateWords, near };
