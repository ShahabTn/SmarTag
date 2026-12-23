// Your themes and which pictures have them.
// Kept on this Mac AND mirrored to one file in kDrive (_SmarTag-themes.json), so a new Mac
// or a reinstall gets everything back. Pictures, folders, comments and categories are never changed.
//
// File format (readable):
// { "version": 2, "updatedAt": 1764000000000, "nextId": 3,
//   "themes":   [ { "id": 1, "name": "PSP", "color": "#f5b942" } ],
//   "pictures": { "972": { "themes": [1], "note": "01:28:00 SMT starts", "name": "0101.png", "session": "01_260103" } } }
// ("pictures" holds videos too; "note" is your free text, optional.)
//
// Backups on this Mac: one per day (how things were before that day's first change)
// plus one right before every delete, import or download from kDrive; newest 40 kept.

const fs = require('fs');
const { match: matchPaths, parts, entryPath } = require('./pathmatch');
const path = require('path');

function _plainSumText(v) {
  return String(v || '').replace(/<[^>]*>/g, ' ').replace(/&(nbsp|#160|#xa0);/gi, ' ').trim();
}

function _hasSummary(sum) {
  if (!sum || typeof sum !== 'object') return false;
  return !!(
    _plainSumText(sum.main) ||
    _plainSumText(sum.setups) ||
    _plainSumText(sum.rules) ||
    _plainSumText(sum.practice) ||
    (Array.isArray(sum.cards) && sum.cards.length > 0) ||
    !!(sum.poster && (_plainSumText(sum.poster.headline) || _plainSumText(sum.poster.remember) || _plainSumText(sum.poster.week))) ||
    (Array.isArray(sum.pins) && sum.pins.length > 0) ||
    (sum.videoId !== undefined && sum.videoId !== null && Number.isFinite(Number(sum.videoId)))
  );
}

// the Summary tab of a folder: text, pinned charts, matching lecture
function cleanSummary(summary) {
  if (!summary || typeof summary !== 'object') return null;
  const pins = Array.isArray(summary.pins) ? summary.pins.map(Number).filter((n) => Number.isFinite(n)).slice(0, 24) : [];
  const cards = Array.isArray(summary.cards)
    ? summary.cards.slice(0, 40).map((c) => ({
        id: String((c && c.id) || '').slice(0, 24) || Math.random().toString(36).slice(2, 10),
        title: String((c && c.title) || '').slice(0, 160),
        text: String((c && c.text) || '').slice(0, 20000),
        idea: String((c && c.idea) || '').slice(0, 2000),
        entry: String((c && c.entry) || '').slice(0, 2000),
        stop: String((c && c.stop) || '').slice(0, 2000),
        mistake: String((c && c.mistake) || '').slice(0, 2000),
        pins: Array.isArray(c && c.pins) ? c.pins.map(Number).filter((n) => Number.isFinite(n)).slice(0, 24) : [],
      }))
    : [];
  const validPins = new Set([...pins, ...cards.flatMap((c) => c.pins)].map(String));
  const pinPaths = {};
  if (summary.pinPaths && typeof summary.pinPaths === 'object') {
    for (const [k, v] of Object.entries(summary.pinPaths)) {
      if (validPins.has(String(k)) && typeof v === 'string' && v.trim()) pinPaths[String(k)] = v.trim().slice(0, 500);
    }
  }
  const videoId = (summary.videoId !== undefined && summary.videoId !== null && summary.videoId !== '' && Number.isFinite(Number(summary.videoId))) ? Number(summary.videoId) : null;
  const videoPath = videoId !== null && typeof summary.videoPath === 'string' && summary.videoPath.trim() ? summary.videoPath.trim().slice(0, 500) : '';
  const out = {
    main: String(summary.main || ''),
    setups: String(summary.setups || ''),
    rules: String(summary.rules || ''),
    practice: String(summary.practice || ''),
    pins,
    cards,
    // "Summary 2" poster page: headline + two boxes
    poster: {
      headline: String((summary.poster && summary.poster.headline) || '').slice(0, 300),
      remember: String((summary.poster && summary.poster.remember) || '').slice(0, 4000),
      week: String((summary.poster && summary.poster.week) || '').slice(0, 4000),
    },
    videoId,
    updatedAt: String(summary.updatedAt || ''),
  };
  if (Object.keys(pinPaths).length) out.pinPaths = pinPaths;
  if (videoPath) out.videoPath = videoPath;
  return out;
}

// two versions of one study sheet: nothing is removed, the added text goes below yours
function mergeSummary(mine, theirs) {
  if (!_hasSummary(mine)) return theirs;
  const out = Object.assign({}, mine);
  // formatted text (from the writing box) needs <br> to start a new line
  const join = (a, b) => (!a ? b || '' : !b || a.indexOf(b) >= 0 ? a : a + (/<[a-z]/i.test(a + b) ? '<br>' : '\n') + b);
  for (const k of ['main', 'setups', 'rules', 'practice']) out[k] = join(mine[k], theirs[k]);
  out.pins = [...new Set([...(mine.pins || []), ...(theirs.pins || [])])].slice(0, 24);
  const ids = new Set((mine.cards || []).map((c) => c.id));
  out.cards = (mine.cards || []).concat((theirs.cards || []).filter((c) => !ids.has(c.id))).slice(0, 40);
  const mp = mine.poster || {};
  const tp = theirs.poster || {};
  out.poster = { headline: mp.headline || tp.headline || '', remember: join(mp.remember, tp.remember), week: join(mp.week, tp.week) };
  const mergedPinPaths = Object.assign({}, theirs.pinPaths || {}, mine.pinPaths || {});
  if (Object.keys(mergedPinPaths).length) out.pinPaths = mergedPinPaths;
  if (out.videoId === null || out.videoId === undefined) {
    out.videoId = theirs.videoId;
    if (theirs.videoPath) out.videoPath = theirs.videoPath;
  } else if (!out.videoPath && mine.videoId === theirs.videoId && theirs.videoPath) {
    out.videoPath = theirs.videoPath;
  }
  return out;
}

function normalize(d) {
  if (!d || !Array.isArray(d.themes)) throw new Error('This is not a SmarTag themes file.');
  let pictures = d.pictures;
  if (!pictures && d.tags && typeof d.tags === 'object') {
    // version 1 (tags only)
    pictures = {};
    for (const [id, t] of Object.entries(d.tags)) pictures[id] = { themes: t };
  }
  if (!pictures || typeof pictures !== 'object') throw new Error('This is not a SmarTag themes file.');
  const themes = d.themes.map((t) => {
    const o = { id: Number(t.id), name: String(t.name), color: String(t.color || '#9a9ca3') };
    const words = cleanWords(t.words);
    if (words.length) o.words = words; // the dictionary of this theme (words found in pictures that suggest it)
    if (t.noSpell) o.noSpell = true; // the automatic Persian spelling of the name is switched off
    return o;
  });
  const ids = new Set(themes.map((t) => t.id));
  const clean = {};
  for (const [fid, p] of Object.entries(pictures)) {
    const list = (Array.isArray(p.themes) ? p.themes : []).map(Number).filter((x) => ids.has(x));
    const note = typeof p.note === 'string' ? p.note : '';
    const take = typeof p.take === 'string' ? p.take.replace(/\s+/g, ' ').trim().slice(0, 240) : '';
    const links = [];
    for (const l of Array.isArray(p.links) ? p.links : []) {
      const to = Number(l && l.to);
      if (Number.isFinite(to) && String(to) !== String(fid) && !links.some((x) => x.to === to)) {
        const lk = { to, label: typeof l.label === 'string' ? l.label.replace(/\s+/g, ' ').trim().slice(0, 120) : '' };
        if (typeof l.toPath === 'string' && l.toPath.trim()) lk.toPath = l.toPath.trim().slice(0, 500);
        links.push(lk);
      }
    }
    const atts = [];
    for (const a of Array.isArray(p.atts) ? p.atts : []) {
      if (!a || typeof a.name !== 'string') continue;
      const at = { name: a.name.slice(0, 200), label: typeof a.label === 'string' ? a.label.replace(/\s+/g, ' ').trim().slice(0, 120) : '' };
      if (typeof a.path === 'string' && a.path) at.path = a.path;
      if (typeof a.copy === 'string' && a.copy.startsWith('data:image/jpeg;base64,')) at.copy = a.copy;
      if (at.path || at.copy) atts.push(at);
    }
    if (list.length || note.trim() || take || links.length || atts.length || p.star || p.ask) {
      clean[fid] = { themes: list, name: p.name || '', session: p.session || '' };
      if (p.star) clean[fid].star = true; // you marked this one important
      if (p.ask) clean[fid].ask = true; // you marked this one as a question to clear up later
      if (Number(p.size) > 0) clean[fid].size = Number(p.size);
      if (p.path) clean[fid].path = String(p.path); // where the file lives: how it is found again on another drive
      if (p.prev) clean[fid].prev = String(p.prev); // the folder it was in before you renamed something
      if (note.trim()) clean[fid].note = note;
      if (take) clean[fid].take = take; // the one-line takeaway: what matters in this picture
      if (links.length) clean[fid].links = links; // connections to other pictures of the library (both ways)
      if (atts.length) clean[fid].atts = atts; // pictures from this Mac: by place on the disk, or as a small copy
    }
  }
  // notes for whole session folders: { [sessionId]: { name, note } }
  const sessions = {};
  for (const [sid, x] of Object.entries(d.sessions && typeof d.sessions === 'object' ? d.sessions : {})) {
    if (!x) continue;
    const note = typeof x.note === 'string' ? x.note : '';
    const summary = cleanSummary(x.summary);
    if (note.trim() || x.star || _hasSummary(summary)) {
      sessions[sid] = { name: String(x.name || ''), note: note.trim() ? note : '' };
      if (x.star) sessions[sid].star = true;
      if (_hasSummary(summary)) sessions[sid].summary = summary;
      if (typeof x.path === 'string' && x.path.trim()) sessions[sid].path = x.path.trim().slice(0, 500);
    }
  }
  const maxId = themes.reduce((m, t) => Math.max(m, t.id || 0), 0);
  // which computer's save this data already contains: { computer: time of its latest save }
  const seen = {};
  for (const [k, v] of Object.entries(d.seen && typeof d.seen === 'object' ? d.seen : {})) if (Number(v) > 0) seen[k] = Number(v);
  return { version: 2, updatedAt: Number(d.updatedAt) || 0, nextId: Math.max(Number(d.nextId) || 1, maxId + 1), themes, pictures: clean, sessions, palette: cleanPalette(d.palette), seen };
}

// the words of a theme's dictionary: [{ w: 'پی اس پی', n: 1 }] (n = 2: counts only when found twice in a picture)
function cleanWords(a) {
  const out = [];
  const seen = new Set();
  for (const x of Array.isArray(a) ? a : []) {
    const w = String(x && typeof x === 'object' ? x.w : x || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (w.length < 2 || seen.has(w.toLowerCase())) continue;
    seen.add(w.toLowerCase());
    out.push({ w, n: x && x.n === 2 ? 2 : 1 });
  }
  return out;
}

// your own colour choices: colours you added and colours you hid (all as #rrggbb)
function hex(c) {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '').trim());
  return m ? '#' + m[1].toLowerCase() : '';
}
function cleanPalette(p) {
  const list = (a) => [...new Set((Array.isArray(a) ? a : []).map(hex).filter(Boolean))];
  p = p && typeof p === 'object' ? p : {};
  return { custom: list(p.custom), hidden: list(p.hidden) };
}

class ThemeStore {
  constructor({ file, backupDir }) {
    this.file = file;
    this.backupDir = backupDir;
    this.data = { version: 2, updatedAt: 0, nextId: 1, themes: [], pictures: {}, sessions: {}, palette: { custom: [], hidden: [] }, seen: {} };
    this.onChange = null; // called after every change (used to save to kDrive)
  }

  load() {
    let text;
    try {
      text = fs.readFileSync(this.file, 'utf8');
    } catch (e) {
      if (e.code !== 'ENOENT') throw e; // cannot be read: never go on as if there were no tags
      return this; // first run
    }
    try {
      this.data = normalize(JSON.parse(text));
    } catch (e) {
      this._recover();
    }
    return this;
  }

  // The file is damaged (crash, full disk). It is moved aside, never overwritten, and the newest
  // backup that can be read takes its place. this.damaged tells the app to say so.
  _recover() {
    const kept = `${this.file}.damaged-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}`;
    fs.renameSync(this.file, kept);
    this.damaged = { kept, restored: '' };
    let list = [];
    try {
      list = fs
        .readdirSync(this.backupDir)
        .filter((n) => /^themes-.*\.json$/.test(n))
        .map((n) => path.join(this.backupDir, n))
        .map((f) => ({ f, t: fs.statSync(f).mtimeMs }))
        .sort((a, b) => b.t - a.t);
    } catch (e) {
      /* no backups yet */
    }
    for (const { f } of list) {
      try {
        this.data = normalize(JSON.parse(fs.readFileSync(f, 'utf8')));
        this.damaged.restored = 'the backup ' + path.basename(f);
        this._write();
        return;
      } catch (e) {
        /* try the next older one */
      }
    }
  }

  get isEmpty() {
    return !this.data.themes.length && !Object.keys(this.data.pictures).length && !Object.keys(this.data.sessions || {}).length;
  }

  get palette() {
    return this.data.palette || (this.data.palette = { custom: [], hidden: [] });
  }

  setPalette(p) {
    const c = cleanPalette(p);
    const cur = this.palette;
    if (JSON.stringify(c) === JSON.stringify(cur)) return;
    this.data.palette = c;
    this.save();
  }

  _write() {
    this._keyIndex = null;
    if (this.onWrite) setTimeout(() => this.onWrite(), 0);
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    let prev = null;
    try {
      prev = fs.readFileSync(this.file, 'utf8');
    } catch (e) {
      /* first save */
    }
    const json = JSON.stringify(this.data, null, 1);
    const tmp = this.file + '.tmp';
    const fd = fs.openSync(tmp, 'w');
    try {
      fs.writeFileSync(fd, json);
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(tmp, this.file);
    if (prev && this.backupDir) {
      const daily = path.join(this.backupDir, `themes-${new Date().toISOString().slice(0, 10)}.json`);
      if (!fs.existsSync(daily)) this._writeBackup(daily, prev);
    }
  }

  // a user change: stamp, save, tell listeners
  save() {
    this.data.updatedAt = Date.now();
    this._write();
    if (this.onChange) this.onChange();
  }

  snapshot(label) {
    if (!this.backupDir || this.isEmpty) return;
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
    this._writeBackup(path.join(this.backupDir, `themes-before-${label}-${stamp}.json`), JSON.stringify(this.data, null, 1));
  }

  _writeBackup(file, json) {
    try {
      fs.mkdirSync(this.backupDir, { recursive: true });
      fs.writeFileSync(file, json);
      const all = fs
        .readdirSync(this.backupDir)
        .filter((n) => /^themes-.*\.json$/.test(n))
        .map((n) => ({ n, t: fs.statSync(path.join(this.backupDir, n)).mtimeMs }))
        .sort((a, b) => a.t - b.t);
      while (all.length > 40) fs.unlinkSync(path.join(this.backupDir, all.shift().n));
    } catch (e) {
      /* a failed backup must never block saving */
    }
  }

  get themes() {
    return this.data.themes.map((t) => ({ id: t.id, name: t.name, color: t.color, predefined: false, words: t.words || [], noSpell: !!t.noSpell }));
  }

  // Which stored entry belongs to this file? Same ID first, else longest unique path ending
  // (>= 3 parts), else unique legacy session/name (for entries saved before full paths existed).
  resolveId(file) {
    if (this.data.pictures[file.id]) return file.id;
    if (!this._keyIndex) {
      const byEnd = new Map();
      const byTwo = new Map();
      const bySessName = new Map();
      const deepIds = new Set();
      const put = (m, k, numId) => {
        if (!k) return;
        m.set(k, m.has(k) && m.get(k) !== numId ? null : numId);
      };
      for (const [id, p] of Object.entries(this.data.pictures)) {
        const numId = Number(id);
        const xp = parts(entryPath(p));
        if (xp.length >= 3) {
          deepIds.add(numId);
          for (let k = 3; k <= Math.min(6, xp.length); k++) put(byEnd, xp.slice(xp.length - k).join('/'), numId);
        } else if (xp.length === 2) {
          put(byTwo, xp.join('/'), numId);
        }
        if (p.name) {
          const sn = parts((p.session || '') + '/' + p.name).join('/');
          put(bySessName, sn, numId);
        }
      }
      this._keyIndex = { byEnd, byTwo, bySessName, deepIds };
    }
    const ix = this._keyIndex;
    const fp = parts(file.path || '');
    if (fp.length >= 3) {
      for (let k = Math.min(6, fp.length); k >= 3; k--) {
        const suf = fp.slice(fp.length - k).join('/');
        if (ix.byEnd.has(suf)) {
          const hit = ix.byEnd.get(suf);
          if (hit === null) return file.id;
          const owned = this._live && this.data.pictures[hit] && this._better(this._live.fileEnds, entryPath(this.data.pictures[hit]), k);
          return owned ? file.id : hit;
        }
      }
    } else if (!file.dupName && fp.length === 2) {
      const hit = ix.byTwo.get(fp.join('/'));
      if (hit !== undefined && hit !== null && !ix.deepIds.has(hit)) return hit;
    }
    if (!file.dupName) {
      const sn = file.name ? parts((file.session || '') + '/' + file.name).join('/') : '';
      const legacyHit = sn ? ix.bySessName.get(sn) : undefined;
      if (legacyHit !== undefined && legacyHit !== null && !ix.deepIds.has(legacyHit)) return legacyHit;
    }
    return file.id;
  }

  tagsOf(fileId) {
    const p = this.data.pictures[fileId];
    return p ? p.themes : [];
  }

  noteOf(fileId) {
    const p = this.data.pictures[fileId];
    return (p && p.note) || '';
  }

  linksOf(fileId) {
    const p = this.data.pictures[fileId];
    return (p && p.links) || [];
  }

  attsOf(fileId) {
    const p = this.data.pictures[fileId];
    return (p && p.atts) || [];
  }

  _rec(file) {
    const cur = this.data.pictures[file.id] || { themes: [], name: file.name || '', session: file.session || '' };
    cur.name = file.name || cur.name;
    cur.session = file.session || cur.session;
    if (file.path && (!file.keepPath || !cur.path)) cur.path = String(file.path);
    if (file.size > 0) cur.size = file.size;
    return cur;
  }

  // a connection between two pictures: it shows on both
  addLink(a, b, label) {
    label = String(label || '').replace(/\s+/g, ' ').trim().slice(0, 120);
    if (String(a.id) === String(b.id)) return;
    for (const [x, y] of [[a, b], [b, a]]) {
      const cur = this._rec(x);
      cur.links = (cur.links || []).filter((l) => String(l.to) !== String(y.id));
      const lk = { to: Number(y.id), label };
      const storedY = this.data.pictures[y.id];
      const yp = y.keepPath && storedY && storedY.path ? storedY.path : y.path;
      if (yp) lk.toPath = String(yp);
      cur.links.push(lk);
      this._keepOrDrop(x.id, cur);
    }
    this.save();
  }

  removeLink(aId, bId) {
    for (const [x, y] of [[aId, bId], [bId, aId]]) {
      const cur = this.data.pictures[x];
      if (!cur) continue;
      cur.links = (cur.links || []).filter((l) => String(l.to) !== String(y));
      if (!cur.links.length) delete cur.links;
      this._keepOrDrop(x, cur);
    }
    this.save();
  }

  addAtt(file, att) {
    const cur = this._rec(file);
    cur.atts = (cur.atts || []).concat([att]);
    this._keepOrDrop(file.id, cur);
    this.save();
  }

  removeAtt(fileId, index) {
    const cur = this.data.pictures[fileId];
    if (!cur || !cur.atts) return;
    cur.atts = cur.atts.filter((_, i) => i !== index);
    if (!cur.atts.length) delete cur.atts;
    this._keepOrDrop(fileId, cur);
    this.save();
  }

  takeOf(fileId) {
    const p = this.data.pictures[fileId];
    return (p && p.take) || '';
  }

  starOf(fileId) {
    const p = this.data.pictures[fileId];
    return !!(p && p.star);
  }

  askOf(fileId) {
    const p = this.data.pictures[fileId];
    return !!(p && p.ask);
  }

  // files: [{ id, name, session, size }] — a question is a mark of your own, like important
  setAsk(files, on) {
    let changed = false;
    for (const file of files) {
      const cur = this._rec(file);
      if (!!cur.ask === !!on) continue;
      if (on) cur.ask = true;
      else delete cur.ask;
      this._keepOrDrop(file.id, cur);
      changed = true;
    }
    if (changed) this.save();
    return changed;
  }

  // files: [{ id, name, session, size }] — important is a mark of your own, not a theme
  setStar(files, on) {
    let changed = false;
    for (const file of files) {
      const cur = this._rec(file);
      if (!!cur.star === !!on) continue;
      if (on) cur.star = true;
      else delete cur.star;
      this._keepOrDrop(file.id, cur);
      changed = true;
    }
    if (changed) this.save();
    return changed;
  }

  sessionStar(sess) {
    const x = (this.data.sessions || {})[this._sessionKey(sess)];
    return !!(x && x.star);
  }

  setSessionStar(sess, on) {
    const key = this._sessionKey(sess, { forWrite: true });
    const cur = this.data.sessions[key] || { name: sess.name || '', note: '' };
    if (!!cur.star === !!on) return false;
    cur.name = sess.name || cur.name;
    if (sess.path && (!sess.keepPath || !cur.path)) cur.path = String(sess.path);
    if (on) cur.star = true;
    else delete cur.star;
    if (cur.star || (cur.note && cur.note.trim()) || _hasSummary(cur.summary)) this.data.sessions[key] = cur;
    else delete this.data.sessions[key];
    this.save();
    return true;
  }

  _keepOrDrop(id, p) {
    if (p.themes.length || (p.note && p.note.trim()) || p.take || (p.links && p.links.length) || (p.atts && p.atts.length) || p.star || p.ask) this.data.pictures[id] = p;
    else delete this.data.pictures[id];
  }

  // ----- notes for session folders -----
  // the stored key for this session: same id, else unique path ending, else unique legacy folder name
  _sessionKey(sess, { forWrite = false } = {}) {
    const all = this.data.sessions || (this.data.sessions = {});
    if (all[sess.id]) return String(sess.id);
    const sp = parts(sess.path || '');
    const live = this._live;
    const taken = (k) => !!live && live.ids.has(k); // that folder is there itself
    if (sp.length >= 2) {
      const byEnd = new Map();
      for (const [k, x] of Object.entries(all)) {
        if (taken(k)) continue;
        const xp = parts(x && x.path ? x.path : '');
        if (xp.length < 2) continue;
        for (let len = 2; len <= Math.min(6, xp.length); len++) {
          const suf = xp.slice(xp.length - len).join('/');
          byEnd.set(suf, byEnd.has(suf) && byEnd.get(suf) !== k ? null : k);
        }
      }
      for (let len = Math.min(6, sp.length); len >= 2; len--) {
        const suf = sp.slice(sp.length - len).join('/');
        if (byEnd.has(suf)) {
          const hit = byEnd.get(suf);
          if (!hit || (live && this._better(live.sessionEnds, all[hit].path, len))) return String(sess.id);
          return hit;
        }
      }
    }
    if ((forWrite && sess.keepPath) || sess.dupName) return String(sess.id);
    const hits = Object.keys(all).filter((k) => !taken(k) && sess.name && all[k].name === sess.name);
    if (hits.length === 1 && (sp.length < 2 || parts((all[hits[0]] && all[hits[0]].path) || '').length < 2)) return hits[0];
    return String(sess.id);
  }

  fillSessionPaths(sessions) {
    let n = 0;
    for (const s of sessions || []) {
      const x = this.data.sessions && this.data.sessions[s.id];
      if (!x) continue;
      let ch = false;
      if (s.path && x.path !== String(s.path)) {
        x.path = String(s.path);
        ch = true;
      }
      if (s.name && x.name !== s.name) {
        x.name = s.name;
        ch = true;
      }
      if (ch) n++;
    }
    if (n) this.save();
    return n;
  }

  sessionNote(sess) {
    const x = (this.data.sessions || {})[this._sessionKey(sess)];
    return (x && x.note) || '';
  }

  sessionSummary(sess) {
    const x = (this.data.sessions || {})[this._sessionKey(sess)];
    return (x && x.summary && typeof x.summary === 'object') ? x.summary : null;
  }

  setSessionSummary(sess, summary) {
    const key = this._sessionKey(sess, { forWrite: true });
    const cur = Object.assign({ name: sess.name || '', note: '' }, this.data.sessions[key] || {});
    cur.name = sess.name || cur.name;
    if (sess.path && (!sess.keepPath || !cur.path)) cur.path = String(sess.path);
    const clean = cleanSummary(summary);
    if (clean && !clean.updatedAt) clean.updatedAt = new Date().toISOString();
    if (_hasSummary(clean)) cur.summary = clean;
    else delete cur.summary;
    if ((cur.note && cur.note.trim()) || cur.star || _hasSummary(cur.summary)) this.data.sessions[key] = cur;
    else delete this.data.sessions[key];
    this.save();
  }

  // sess: { id, name, path? }
  setSessionNote(sess, text) {
    text = String(text || '');
    const key = this._sessionKey(sess, { forWrite: true });
    const prev = ((this.data.sessions || {})[key] && this.data.sessions[key].note) || '';
    if ((text.trim() ? text : '') === prev) return; // nothing changed
    const cur = Object.assign({ name: sess.name || '', note: '' }, this.data.sessions[key] || {});
    cur.name = sess.name || cur.name;
    if (sess.path && (!sess.keepPath || !cur.path)) cur.path = String(sess.path);
    cur.note = text.trim() ? text : '';
    if (cur.note.trim() || cur.star || _hasSummary(cur.summary)) this.data.sessions[key] = cur;
    else delete this.data.sessions[key];
    this.save();
  }

  // file: { id, name, session }
  setNote(file, text) {
    text = String(text || '');
    const before = this.noteOf(file.id);
    if ((text.trim() ? text : '') === before) return; // nothing changed
    const cur = this._rec(file);
    if (text.trim()) cur.note = text;
    else delete cur.note;
    this._keepOrDrop(file.id, cur);
    this.save();
  }

  // the one-line takeaway of a picture
  setTake(file, text) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (text === this.takeOf(file.id)) return; // nothing changed
    const cur = this._rec(file);
    if (text) cur.take = text;
    else delete cur.take;
    this._keepOrDrop(file.id, cur);
    this.save();
  }

  // clock + chance: two computers never give different themes the same number
  _newThemeId() {
    const id = Math.max(this.data.nextId || 1, Date.now() * 1000 + Math.floor(Math.random() * 1000));
    this.data.nextId = id + 1;
    return id;
  }

  create(name, color) {
    name = String(name || '').trim();
    if (!name) throw new Error('Type a name first.');
    if (this.data.themes.some((t) => t.name.toLowerCase() === name.toLowerCase())) throw new Error('“' + name + '” already exists.');
    const t = { id: this._newThemeId(), name, color: color || '#5b9cf5' };
    this.data.themes.push(t);
    this.save();
    return t;
  }

  update(id, { name, color, words, noSpell }) {
    const t = this.data.themes.find((x) => x.id === id);
    if (!t) throw new Error('Theme not found');
    if (words !== undefined) {
      const w = cleanWords(words);
      if (w.length) t.words = w;
      else delete t.words;
    }
    if (name) {
      name = String(name).trim();
      if (this.data.themes.some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) throw new Error('“' + name + '” already exists.');
      t.name = name;
    }
    if (color) t.color = color;
    if (noSpell !== undefined) {
      if (noSpell) t.noSpell = true;
      else delete t.noSpell; // the automatic spelling comes back
    }
    this.save();
  }

  remove(id) {
    this.snapshot('delete');
    this.data.themes = this.data.themes.filter((t) => t.id !== id);
    for (const k of Object.keys(this.data.pictures)) {
      const p = this.data.pictures[k];
      p.themes = p.themes.filter((x) => x !== id);
      this._keepOrDrop(k, p);
    }
    this.save();
  }

  // files: [{ id, name, session }]
  set(themeId, files, on) {
    if (!this.data.themes.some((t) => t.id === themeId)) throw new Error('Theme not found');
    for (const f of files) {
      const cur = this._rec(f);
      if (on && cur.themes.indexOf(themeId) < 0) cur.themes = cur.themes.concat([themeId]);
      if (!on) cur.themes = cur.themes.filter((x) => x !== themeId);
      this._keepOrDrop(f.id, cur);
    }
    this.save();
  }

  // After reading kDrive: pictures whose ID is gone (copied / re-uploaded) are found again
  // strictly by unique path ending (>= 3 parts), or unique session/name when path info isn't present.
  relink(allFiles) {
    const norm = (s) => parts(s || '').join('/');
    const byId = new Map(allFiles.map((f) => [String(f.id), f]));
    const byEnd = new Map();
    const byKey = new Map();
    const nameN = new Map();
    for (const f of allFiles) {
      const fp = parts(f.path || '');
      for (let k = 3; k <= Math.min(6, fp.length); k++) {
        const suf = fp.slice(fp.length - k).join('/');
        byEnd.set(suf, byEnd.has(suf) && byEnd.get(suf) !== f ? null : f);
      }
      const n = f.session + '/' + f.name;
      nameN.set(n, (nameN.get(n) || 0) + 1);
      byKey.set(n, f);
    }
    const findLive = (p) => {
      const pp = parts(p.path || '');
      if (pp.length >= 3) {
        for (let k = Math.min(6, pp.length); k >= 3; k--) {
          const suf = pp.slice(pp.length - k).join('/');
          if (byEnd.has(suf)) {
            const hit = byEnd.get(suf);
            // only part of the path fits (another chapter or drive): it must also be the same size
            if (hit && k < pp.length && p.size > 0 && hit.size > 0 && p.size !== hit.size) return null;
            return hit;
          }
        }
      }
      const n = p.name ? p.session + '/' + p.name : '';
      if (n && nameN.get(n) === 1) {
        const cand = byKey.get(n);
        if (cand && (pp.length < 3 || !cand.path)) return cand;
      }
      return null;
    };
    let touched = false;
    let renamed = false;
    const moves = [];
    for (const [fid, p] of Object.entries(this.data.pictures)) {
      const live = byId.get(fid);
      if (live) {
        // the path is written down every time we see the file, so renaming/moving a folder costs nothing
        if (live.path && live.path !== p.path) {
          if (p.path) {
            p.prev = p.path;
            renamed = true;
          }
          p.path = live.path;
          touched = true;
        }
        if (live.name !== p.name || live.session !== p.session || (live.size > 0 && live.size !== p.size)) {
          if ((p.name && live.name !== p.name) || (p.session && live.session !== p.session)) renamed = true;
          p.name = live.name;
          p.session = live.session;
          if (live.size > 0) p.size = live.size;
          touched = true;
        }
        continue;
      }
      const match = findLive(p);
      if (match && String(match.id) !== fid) moves.push([fid, match]);
    }
    const idMap = new Map(moves.map(([fid, m]) => [String(fid), String(m.id)]));
    const linkPreview = this._remapLinks(idMap, allFiles, { dryRun: true });
    if (moves.length || linkPreview.remapped) {
      this.snapshot('relink');
      for (const [fid, match] of moves) {
        this._moveEntry(fid, match);
        const now = this.data.pictures[match.id];
        if (now && match.path) now.path = match.path;
      }
      this._remapLinks(idMap, allFiles);
      this.save();
    } else if (renamed || linkPreview.pathChanged) {
      this._remapLinks(idMap, allFiles);
      this.save(); // real rename/move inside kDrive: sync updated paths to kDrive / Google Drive right away
    } else if (touched || linkPreview.stamped) {
      this._remapLinks(idMap, allFiles);
      this._write(); // initial blank path / toPath stamp only: no new timestamp, no upload needed
    }
    return moves.length;
  }

  _remapLinks(idMap, allFiles, { dryRun = false } = {}) {
    const liveById = new Map(allFiles.map((f) => [String(f.id), f]));
    const byFullPath = new Map();
    const byEnd = new Map();
    for (const f of allFiles) {
      const fp = parts(f.path || ((f.session || '') + '/' + (f.name || '')));
      if (fp.length) {
        const full = fp.join('/');
        const twice = (m, key) => m.has(key) && (m.get(key) === null || m.get(key).id !== f.id);
        byFullPath.set(full, twice(byFullPath, full) ? null : f);
        for (let k = 3; k <= Math.min(6, fp.length); k++) {
          const suf = fp.slice(fp.length - k).join('/');
          byEnd.set(suf, twice(byEnd, suf) ? null : f);
        }
      }
    }
    const resolveTargetPath = (toPath) => {
      const tp = parts(toPath || '');
      if (!tp.length) return null;
      const full = tp.join('/');
      if (byFullPath.has(full)) return byFullPath.get(full);
      for (let k = Math.min(6, tp.length); k >= 3; k--) {
        const suf = tp.slice(tp.length - k).join('/');
        if (byEnd.has(suf)) return byEnd.get(suf);
      }
      return null;
    };
    let remapped = false;
    let stamped = false;
    let pathChanged = false;
    for (const [fid, p] of Object.entries(this.data.pictures)) {
      if (!Array.isArray(p.links) || !p.links.length) continue;
      const next = [];
      for (const l of p.links) {
        let to = Number(l.to);
        let toPath = l.toPath || '';
        const mappedId = idMap && idMap.get(String(to));
        if (mappedId && String(mappedId) !== String(to)) {
          to = Number(mappedId);
          remapped = true;
        } else if (!liveById.has(String(to)) && toPath) {
          // Strict exact path or >= 3-part unique suffix match (never guess 2-part session/file across chapters).
          // A target that still has its own entry is only followed to the very same path.
          const found = resolveTargetPath(toPath);
          const hit = found && this.data.pictures[to] && parts(found.path || '').join('/') !== parts(toPath).join('/') ? null : found;
          if (hit && String(hit.id) !== String(to)) {
            to = Number(hit.id);
            remapped = true;
          }
        }
        if (String(to) === String(fid)) { remapped = true; continue; }
        const liveTarget = liveById.get(String(to));
        if (liveTarget && liveTarget.path && liveTarget.path !== toPath) {
          if (toPath) pathChanged = true;
          toPath = String(liveTarget.path);
          stamped = true;
        }
        if (!next.some((x) => x.to === to)) {
          const nl = { to, label: l.label || '' };
          if (toPath) nl.toPath = toPath;
          next.push(nl);
        } else {
          remapped = true;
        }
      }
      if (!dryRun) p.links = next;
    }
    const remapRef = (rawId, rawPath) => {
      let to = Number(rawId);
      let toPath = rawPath || '';
      const mappedId = idMap && idMap.get(String(to));
      if (mappedId && String(mappedId) !== String(to)) {
        to = Number(mappedId);
        remapped = true;
      } else if (!liveById.has(String(to)) && toPath) {
        const found = resolveTargetPath(toPath);
        const hit = found && this.data.pictures[to] && parts(found.path || '').join('/') !== parts(toPath).join('/') ? null : found;
        if (hit && String(hit.id) !== String(to)) {
          to = Number(hit.id);
          remapped = true;
        }
      } else if (!liveById.has(String(to)) && !toPath && this.data.pictures[to] && this.data.pictures[to].path) {
        toPath = String(this.data.pictures[to].path);
        const found = resolveTargetPath(toPath);
        if (found && String(found.id) !== String(to)) {
          to = Number(found.id);
          remapped = true;
        }
      }
      const liveTarget = liveById.get(String(to));
      const inPics = !!(this.data.pictures && this.data.pictures[to]);
      if (inPics) {
        if (toPath) { toPath = ''; stamped = true; }
      } else if (liveTarget && liveTarget.path && liveTarget.path !== toPath) {
        if (toPath) pathChanged = true;
        toPath = String(liveTarget.path);
        stamped = true;
      }
      return { id: to, path: toPath };
    };
    for (const sRec of Object.values(this.data.sessions || {})) {
      const sum = sRec && sRec.summary;
      if (!sum || typeof sum !== 'object') continue;
      const oldPinPaths = (sum.pinPaths && typeof sum.pinPaths === 'object') ? sum.pinPaths : {};
      const nextPinPaths = {};
      const remapPinList = (arr) => {
        if (!Array.isArray(arr) || !arr.length) return [];
        const out = [];
        for (const pid of arr) {
          const r = remapRef(pid, oldPinPaths[String(pid)] || '');
          if (!out.includes(r.id)) out.push(r.id);
          else remapped = true;
          if (r.path) nextPinPaths[String(r.id)] = r.path;
        }
        return out;
      };
      const nextPins = remapPinList(sum.pins);
      const nextCards = Array.isArray(sum.cards)
        ? sum.cards.map((c) => Object.assign({}, c, { pins: remapPinList(c.pins) }))
        : [];
      let nextVidId = sum.videoId;
      let nextVidPath = sum.videoPath || '';
      if (nextVidId !== null && nextVidId !== undefined && Number.isFinite(Number(nextVidId))) {
        const rv = remapRef(nextVidId, nextVidPath);
        nextVidId = rv.id;
        nextVidPath = rv.path;
      }
      if (!dryRun) {
        sum.pins = nextPins;
        if (Array.isArray(sum.cards)) sum.cards = nextCards;
        if (Object.keys(nextPinPaths).length) sum.pinPaths = nextPinPaths;
        else delete sum.pinPaths;
        sum.videoId = nextVidId;
        if (nextVidPath) sum.videoPath = nextVidPath;
        else delete sum.videoPath;
      }
    }
    return { remapped, stamped, pathChanged };
  }

  // the entry for an old id now belongs to this live file
  _moveEntry(fid, live) {
    const p = this.data.pictures[fid];
    if (live.size > 0) p.size = live.size;
    const cur = this.data.pictures[live.id];
    if (!cur) this.data.pictures[live.id] = p;
    else {
      // tagged in two places (e.g. on the Google copy and on kDrive): keep both
      cur.themes = cur.themes.concat(p.themes.filter((t) => cur.themes.indexOf(t) < 0));
      if (p.note && p.note !== cur.note) cur.note = cur.note ? cur.note + '\n' + p.note : p.note;
      if (p.take && !cur.take) cur.take = p.take;
      if (p.star) cur.star = true;
      if (p.ask) cur.ask = true;
      if (Array.isArray(p.links) && p.links.length) {
        cur.links = cur.links || [];
        for (const l of p.links) {
          if (!cur.links.some((x) => String(x.to) === String(l.to))) cur.links.push(l);
        }
      }
      if (Array.isArray(p.atts) && p.atts.length) {
        cur.atts = cur.atts || [];
        for (const a of p.atts) {
          if (!cur.atts.some((x) => x.name === a.name && (x.path || '') === (a.path || ''))) cur.atts.push(a);
        }
      }
    }
    delete this.data.pictures[fid];
  }

  // Reconnect after a lost or changed drive: for every tagged file whose id is no longer in the
  // library, look for the same file (1: folder + name, 2: file name + size, only when exactly one fits).
  // apply=false only reports. Files that are not found are never removed.
  // Returns { total, live, byPath, bySize, unclear: [{id,name,session}], missing: [...] }
  // After a new drive, a Google Drive copy or the Mac: find the files of your tags again.
  // Nothing is ever deleted here, and nothing is changed until apply is true.
  reconnect(allFiles, apply) {
    const liveIds = new Set(allFiles.map((f) => String(f.id)));
    const { plan, report } = matchPaths(Object.entries(this.data.pictures), allFiles, liveIds);
    const idMap = new Map(plan.map(([fid, live]) => [String(fid), String(live.id)]));

    // Also evaluate any orphan broken link targets via pathmatch so unclear/missing targets appear in the report
    const orphanEntries = [];
    const seenOrphan = new Set();
    for (const p of Object.values(this.data.pictures)) {
      for (const l of Array.isArray(p.links) ? p.links : []) {
        const tid = String(l.to);
        if (liveIds.has(tid) || this.data.pictures[tid] || !l.toPath || seenOrphan.has(tid)) continue;
        seenOrphan.add(tid);
        const xp = parts(l.toPath);
        orphanEntries.push([tid, { path: l.toPath, name: xp[xp.length - 1] || l.toPath, session: xp.length >= 2 ? xp[xp.length - 2] : '' }]);
      }
    }
    if (orphanEntries.length) {
      const orph = matchPaths(orphanEntries, allFiles, liveIds);
      for (const [tid, live] of orph.plan) idMap.set(String(tid), String(live.id));
      for (const u of orph.report.unclear) if (!report.unclear.some((x) => String(x.id) === String(u.id))) report.unclear.push(u);
      for (const m of orph.report.missing) if (!report.missing.some((x) => String(x.id) === String(m.id))) report.missing.push(m);
    }

    if (apply && (plan.length || allFiles.length)) {
      const linkPreview = this._remapLinks(idMap, allFiles, { dryRun: true });
      if (plan.length || linkPreview.remapped) {
        this.snapshot('reconnect');
        for (const [fid, live] of plan) {
          this._moveEntry(fid, live);
          const p = this.data.pictures[live.id];
          if (p && live.path) {
            if (p.path && p.path !== live.path) p.prev = p.path;
            p.path = live.path;
          }
        }
        this._remapLinks(idMap, allFiles);
        this.save();
      } else if (linkPreview.stamped) {
        this._remapLinks(idMap, allFiles);
        this._write();
      }
    }
    return report;
  }


  toText() {
    return JSON.stringify(this.data, null, 1);
  }

  // the combination of this computer and the drive (see merge.js)
  applyMerged(d) {
    if (this.backupDir && !this.isEmpty) {
      const hour = path.join(this.backupDir, `themes-before-sync-${new Date().toISOString().slice(0, 13)}.json`);
      if (!fs.existsSync(hour)) this._writeBackup(hour, this.toText());
    }
    this.data = normalize(d);
    this._write();
  }

  // after a damaged file: take the copy last shared with the drive
  restoreShared(d) {
    this.data = normalize(JSON.parse(JSON.stringify(d)));
    this.damaged.restored = 'the copy last synced with your drive';
    this._write();
  }

  // this Mac holds exactly what the drive holds: it contains those saves too
  noteSeen(others) {
    const seen = Object.assign({}, this.data.seen);
    let changed = false;
    for (const [k, v] of Object.entries(others || {})) {
      if (seen[k] >= v) continue;
      seen[k] = v;
      changed = true;
    }
    if (!changed) return;
    this.data.seen = seen;
    this._write();
  }

  // written just before this computer uploads the themes file
  stampSave(computer, others = {}) {
    const seen = Object.assign({}, this.data.seen);
    for (const [k, v] of Object.entries(others || {})) seen[k] = Math.max(seen[k] || 0, v);
    seen[computer] = Math.max(Date.now(), (seen[computer] || 0) + 1);
    this.data.seen = seen;
    this._write();
  }

  // Which folders and files exist in the library right now. A stored note then stays with the
  // folder or file that fits it best and is never borrowed by a look-alike in another chapter.
  setLive(sessions, files) {
    const ends = (list, min) => {
      const out = new Set();
      for (const x of list) {
        const p = parts(x.path || '');
        for (let k = min; k <= p.length; k++) out.add(p.slice(p.length - k).join('/'));
      }
      return out;
    };
    this._live = { ids: new Set(sessions.map((s) => String(s.id))), sessionEnds: ends(sessions, 2), fileEnds: ends(files, 3) };
  }

  // is there something in the library that fits this stored path better than n parts?
  _better(ends, stored, n) {
    const p = parts(stored || '');
    for (let k = p.length; k > n; k--) if (ends.has(p.slice(p.length - k).join('/'))) return true;
    return false;
  }

  // Replace everything with data from kDrive or a backup file (a copy of the current state is kept).
  replaceWith(text, label, { keepTimestamp = true } = {}) {
    const d = normalize(JSON.parse(text));
    this.snapshot(label);
    if (!keepTimestamp) d.seen = this.data.seen || {};
    this.data = d;
    if (!keepTimestamp) this.data.updatedAt = Date.now();
    this._write();
    if (!keepTimestamp && this.onChange) this.onChange();
  }

  exportJson() {
    return JSON.stringify(Object.assign({ exportedAt: new Date().toISOString() }, this.data), null, 1);
  }

  importJson(text) {
    this.replaceWith(text, 'import', { keepTimestamp: false });
  }

  // Add a backup to what you have: themes with the same name are joined, new themes added,
  // tags only added (never removed), a different note is added below yours. A copy is kept first.
  mergeJson(text) {
    const d = normalize(JSON.parse(text));
    this.snapshot('import');
    const map = new Map();
    let themesAdded = 0;
    for (const t of d.themes) {
      const same = this.data.themes.find((x) => x.name.trim().toLowerCase() === t.name.trim().toLowerCase());
      if (same) {
        map.set(t.id, same.id);
        if (t.words) same.words = cleanWords((same.words || []).concat(t.words));
      } else {
        const id = this._newThemeId();
        this.data.themes.push(Object.assign({ id, name: t.name, color: t.color }, t.words ? { words: t.words } : {}, t.noSpell ? { noSpell: true } : {}));
        map.set(t.id, id);
        themesAdded++;
      }
    }
    let files = 0;
    for (const [fid, p] of Object.entries(d.pictures)) {
      const cur = this.data.pictures[fid] || { themes: [], name: p.name || '', session: p.session || '' };
      const add = p.themes.map((t) => map.get(t)).filter((t) => t && cur.themes.indexOf(t) < 0);
      cur.themes = cur.themes.concat(add);
      if (p.note && p.note.trim()) {
        if (!cur.note || !cur.note.trim()) cur.note = p.note;
        else if (cur.note.indexOf(p.note) < 0) cur.note = cur.note + '\n' + p.note;
      }
      if (p.take && !cur.take) cur.take = p.take;
      if (p.star) cur.star = true;
      if (p.ask) cur.ask = true;
      if (!cur.size && p.size > 0) cur.size = p.size;
      if (!cur.path && p.path) cur.path = p.path;
      if (!cur.name) cur.name = p.name || '';
      if (!cur.session) cur.session = p.session || '';
      if (Array.isArray(p.links) && p.links.length) {
        cur.links = cur.links || [];
        for (const l of p.links) {
          if (!cur.links.some((x) => String(x.to) === String(l.to))) cur.links.push(l);
        }
      }
      if (Array.isArray(p.atts) && p.atts.length) {
        cur.atts = cur.atts || [];
        for (const a of p.atts) {
          if (!cur.atts.some((x) => x.name === a.name && (x.path || '') === (a.path || ''))) cur.atts.push(a);
        }
      }
      this._keepOrDrop(fid, cur);
      if (this.data.pictures[fid]) files++;
    }
    for (const [sid, x] of Object.entries(d.sessions || {})) {
      const key = this._sessionKey({ id: sid, name: x.name, path: x.path });
      const prev = this.data.sessions[key] || { name: x.name || '', note: '' };
      const curNote = prev.note || '';
      const next = Object.assign({}, prev, { name: prev.name || x.name || '' });
      if (x.path && !next.path) next.path = x.path;
      if (x.star) next.star = true;
      if (x.note && x.note.trim()) {
        if (!curNote.trim()) next.note = x.note;
        else if (curNote.indexOf(x.note) < 0) next.note = curNote + '\n' + x.note;
      }
      if (x.summary) next.summary = mergeSummary(prev.summary, x.summary);
      if ((next.note || '').trim() || next.star || _hasSummary(next.summary)) this.data.sessions[key] = next;
    }
    const pal = cleanPalette(d.palette);
    this.data.palette = cleanPalette({ custom: this.palette.custom.concat(pal.custom), hidden: this.palette.hidden.concat(pal.hidden) });
    this.save();
    return { themesAdded, files };
  }

  // what a backup file holds (for the question before importing)
  static describe(text) {
    const d = normalize(JSON.parse(text));
    const ps = Object.values(d.pictures);
    return { themes: d.themes.length, tagged: ps.filter((p) => p.themes.length).length, notes: ps.filter((p) => p.note).length + Object.keys(d.sessions).length, updatedAt: d.updatedAt };
  }
}

module.exports = { ThemeStore, normalize, cleanPalette, cleanWords };
