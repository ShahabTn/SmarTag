// Combines two versions of the themes data that started from the same one ("base"), so that
// work done on two computers is kept. Whatever only one side changed is taken from that side.
// When both changed the same text, both texts are kept. With an empty base nothing is removed.

const EMPTY = () => ({ themes: [], pictures: {}, sessions: {}, palette: { custom: [], hidden: [] }, seen: {}, nextId: 1 });

// key order and the save time do not make two versions different
function canon(v) {
  if (Array.isArray(v)) return '[' + v.map(canon).join(',') + ']';
  if (v && typeof v === 'object') {
    return '{' + Object.keys(v).filter((k) => v[k] !== undefined).sort().map((k) => JSON.stringify(k) + ':' + canon(v[k])).join(',') + '}';
  }
  return JSON.stringify(v === undefined ? null : v);
}
const equal = (a, b) => canon(a) === canon(b);
// (the order of the tags on a picture does not matter either)
const byTheme = (pictures) => Object.fromEntries(Object.entries(pictures).map(([id, p]) => [id, Object.assign({}, p, { themes: [...(p.themes || [])].sort() })]));
const sameContent = (a, b) =>
  equal([a.themes, byTheme(a.pictures), a.sessions || {}, a.palette || null], [b.themes, byTheme(b.pictures), b.sessions || {}, b.palette || null]);

// was version x made from version "base" (or is it that version)? It must contain every save that
// base contains. (An older SmarTag drops this history: then nothing is ever removed because of it.)
function descends(x, base) {
  const mine = x.seen || {};
  const need = Object.entries(base.seen || {});
  return need.length ? need.every(([k, v]) => mine[k] >= v) : !Object.keys(mine).length;
}

const empty = (v) => v === undefined || v === null || v === '' || v === false;
// one value: the side that changed it wins; both changed: this computer's
function pick(b, m, t) {
  if (equal(m, t)) return m;
  if (equal(m, b) || (empty(m) && empty(b))) return t;
  return m;
}

// a list used as a set: added on either side stays, removed on either side goes
function set3(b, m, t, key = (x) => canon(x)) {
  const B = new Map((b || []).map((x) => [key(x), x]));
  const M = new Map((m || []).map((x) => [key(x), x]));
  const T = new Map((t || []).map((x) => [key(x), x]));
  const out = [];
  for (const [k, x] of M) {
    if (!T.has(k)) {
      if (!B.has(k) || !equal(x, B.get(k))) out.push(x); // new here, or changed here
    } else out.push(pick(B.get(k), x, T.get(k)));
  }
  for (const [k, x] of T) if (!M.has(k) && (!B.has(k) || !equal(x, B.get(k)))) out.push(x);
  return out;
}

// free text: if both sides changed it, no line is lost
function text3(b, m, t) {
  b = b || '';
  m = m || '';
  t = t || '';
  if (m === t || t === b) return m;
  if (m === b) return t;
  if (!t) return m;
  if (!m) return t;
  if (m.includes(t)) return m;
  if (t.includes(m)) return t;
  const formatted = /<[a-z]/i.test(m + t);
  const split = (s) => (formatted ? [s] : s.split('\n'));
  const have = new Set(split(m).concat(split(b)));
  const add = split(t).filter((l) => l.trim() && !have.has(l));
  return add.length ? m + (formatted ? '<br>' : '\n') + add.join('\n') : m;
}

// the one-line takeaway: if both sides changed it, both are kept, side by side
function line3(b, m, t) {
  b = b || '';
  m = m || '';
  t = t || '';
  if (m === t || t === b || !t) return m === b && !t ? t : m;
  if (m === b || !m) return t;
  const have = m.split(' · ');
  const add = t.split(' · ').filter((x) => !have.includes(x));
  return add.length ? have.concat(add).join(' · ') : m;
}

const prune = (o) => {
  for (const k of Object.keys(o)) if (o[k] === undefined || o[k] === '' || o[k] === false) delete o[k];
  return o;
};

function mergePicture(b = {}, m = {}, t = {}) {
  const who = (k) => pick(b[k], m[k], t[k]) || m[k] || t[k] || b[k];
  const out = {
    themes: set3(b.themes, m.themes, t.themes),
    name: who('name') || '',
    session: who('session') || '',
    size: who('size'),
    path: who('path'),
    prev: who('prev'),
    star: pick(!!b.star, !!m.star, !!t.star),
    ask: pick(!!b.ask, !!m.ask, !!t.ask),
    note: text3(b.note, m.note, t.note),
    take: line3(b.take, m.take, t.take),
    links: set3(b.links, m.links, t.links, (l) => String(l.to)),
    atts: set3(b.atts, m.atts, t.atts, (a) => a.name + '|' + (a.path || '')),
  };
  if (!out.links.length) delete out.links;
  if (!out.atts.length) delete out.atts;
  return prune(out);
}

function mergeSummary(b, m, t) {
  if (!b && !m) return t;
  if (!b && !t) return m;
  if (b && (!m || !t)) {
    const left = m || t; // deleted on one side: gone, unless the other side changed it meanwhile
    return left && !equal(left, b) ? left : undefined;
  }
  b = b || {};
  m = m || {};
  t = t || {};
  const bp = b.poster || {};
  const mp = m.poster || {};
  const tp = t.poster || {};
  const pins = set3(b.pins, m.pins, t.pins);
  const cards = set3(b.cards, m.cards, t.cards, (c) => String(c.id));
  const videoId = pick(b.videoId === undefined ? null : b.videoId, m.videoId === undefined ? null : m.videoId, t.videoId === undefined ? null : t.videoId);
  const allPaths = Object.assign({}, b.pinPaths || {}, t.pinPaths || {}, m.pinPaths || {});
  const keepIds = new Set([...pins, ...cards.flatMap((c) => c.pins || [])].map(String));
  const pinPaths = {};
  for (const [k, v] of Object.entries(allPaths)) if (keepIds.has(String(k)) && v) pinPaths[k] = v;
  const videoPath = videoId === null ? ''
    : (videoId === m.videoId && m.videoPath) ? m.videoPath
    : (videoId === t.videoId && t.videoPath) ? t.videoPath
    : (videoId === b.videoId && b.videoPath) ? b.videoPath : '';
  const out = {
    main: text3(b.main, m.main, t.main),
    setups: text3(b.setups, m.setups, t.setups),
    rules: text3(b.rules, m.rules, t.rules),
    practice: text3(b.practice, m.practice, t.practice),
    pins,
    cards,
    poster: { headline: pick(bp.headline || '', mp.headline || '', tp.headline || ''), remember: text3(bp.remember, mp.remember, tp.remember), week: text3(bp.week, mp.week, tp.week) },
    videoId,
    updatedAt: [m.updatedAt || '', t.updatedAt || ''].sort()[1],
  };
  if (Object.keys(pinPaths).length) out.pinPaths = pinPaths;
  if (videoPath) out.videoPath = videoPath;
  return out;
}

function mergeSession(b = {}, m = {}, t = {}) {
  const who = (k) => pick(b[k], m[k], t[k]) || m[k] || t[k] || b[k];
  return prune({
    name: who('name') || '',
    path: who('path'),
    note: text3(b.note, m.note, t.note),
    star: pick(!!b.star, !!m.star, !!t.star),
    summary: mergeSummary(b.summary, m.summary, t.summary),
  });
}

// Two computers can each make a new theme with the same number. Theirs then gets a free one.
function mergeThemes(base, mine, theirs) {
  const byId = (d) => new Map(d.themes.map((x) => [x.id, x]));
  const B = byId(base);
  const M = byId(mine);
  const T = byId(theirs);
  const low = (x) => String(x.name || '').trim().toLowerCase();
  const out = [];
  const map = new Map(); // theirs id -> id in the result (null: deleted)
  for (const x of mine.themes) {
    if (B.has(x.id) && !T.has(x.id)) continue; // deleted on the other computer
    out.push(Object.assign({}, x));
  }
  let next = Math.max(1, mine.nextId || 1, theirs.nextId || 1, ...base.themes.concat(mine.themes, theirs.themes).map((x) => x.id + 1));
  for (const x of theirs.themes) {
    const b = B.get(x.id);
    if (b) {
      const i = out.findIndex((o) => o.id === x.id);
      if (i < 0) {
        map.set(x.id, null); // deleted on this computer
        continue;
      }
      const m = M.get(x.id);
      const merged = { id: x.id, name: pick(b.name, m.name, x.name), color: pick(b.color, m.color, x.color) };
      const words = set3(b.words, m.words, x.words, (w) => String(w.w).toLowerCase());
      if (words.length) merged.words = words;
      if (pick(!!b.noSpell, !!m.noSpell, !!x.noSpell)) merged.noSpell = true;
      out[i] = merged;
      map.set(x.id, x.id);
      continue;
    }
    const same = out.find((o) => low(o) === low(x));
    if (same) {
      const words = set3([], same.words, x.words, (w) => String(w.w).toLowerCase());
      if (words.length) same.words = words;
      map.set(x.id, same.id);
      continue;
    }
    const id = out.some((o) => o.id === x.id) || B.has(x.id) ? next++ : x.id;
    out.push(Object.assign({}, x, { id }));
    map.set(x.id, id);
  }
  out.sort((a, b) => a.id - b.id); // same order everywhere (number keys pick themes by position)
  return { themes: out, map, nextId: Math.max(next, ...out.map((x) => x.id + 1)) };
}

const newest = (a = {}, b = {}) => {
  const out = Object.assign({}, a);
  for (const [k, v] of Object.entries(b)) out[k] = Math.max(out[k] || 0, v);
  return out;
};

// The same theme made on two computers has two numbers. One number (the older) is used everywhere
// before comparing, so that it is not mistaken for one theme deleted and another one added.
function oneNumberPerName(sets) {
  const has = sets.map((d) => new Set(d.themes.map((t) => t.id)));
  const together = (x, y) => has.some((s) => s.has(x) && s.has(y));
  const byName = new Map();
  for (const d of sets) {
    for (const t of d.themes) {
      const k = String(t.name || '').trim().toLowerCase();
      if (!byName.has(k)) byName.set(k, new Set());
      byName.get(k).add(t.id);
    }
  }
  const to = new Map();
  const root = (id) => (to.has(id) ? root(to.get(id)) : id);
  for (const ids of byName.values()) {
    const list = [...ids].sort((a, b) => a - b);
    for (const id of list.slice(1)) {
      const x = root(list[0]);
      const y = root(id);
      if (x !== y && !together(x, y)) to.set(Math.max(x, y), Math.min(x, y));
    }
  }
  if (!to.size) return sets;
  return sets.map((d) => {
    const themes = [];
    for (const t of d.themes) if (!themes.some((o) => o.id === root(t.id))) themes.push(Object.assign({}, t, { id: root(t.id) }));
    const pictures = {};
    for (const [fid, p] of Object.entries(d.pictures)) pictures[fid] = Object.assign({}, p, { themes: [...new Set((p.themes || []).map(root))] });
    return Object.assign({}, d, { themes, pictures });
  });
}

// base, mine, theirs: normalized themes data. base may be null.
function merge3(base, mine, theirs) {
  let b;
  [b, mine, theirs] = oneNumberPerName([base || EMPTY(), mine, theirs]);
  const { themes, map, nextId } = mergeThemes(b, mine, theirs);
  const live = new Set(themes.map((t) => t.id));
  const remap = (p) => (p ? Object.assign({}, p, { themes: (p.themes || []).map((x) => (map.has(x) ? map.get(x) : x)).filter((x) => x !== null) }) : p);
  const pictures = {};
  for (const id of new Set([...Object.keys(mine.pictures), ...Object.keys(theirs.pictures)])) {
    const p = mergePicture(b.pictures[id], mine.pictures[id], remap(theirs.pictures[id]));
    p.themes = p.themes.filter((x) => live.has(x));
    pictures[id] = p;
  }
  const sessions = {};
  const bs = b.sessions || {};
  const ms = mine.sessions || {};
  const ts = theirs.sessions || {};
  for (const id of new Set([...Object.keys(ms), ...Object.keys(ts)])) sessions[id] = mergeSession(bs[id], ms[id], ts[id]);
  const col = (k) => set3((b.palette || {})[k], (mine.palette || {})[k], (theirs.palette || {})[k]);
  return {
    version: 2,
    updatedAt: Math.max(mine.updatedAt || 0, theirs.updatedAt || 0),
    nextId,
    themes,
    pictures,
    sessions,
    palette: { custom: col('custom'), hidden: col('hidden') },
    seen: newest(mine.seen, theirs.seen),
  };
}

module.exports = { merge3, sameContent, descends };
