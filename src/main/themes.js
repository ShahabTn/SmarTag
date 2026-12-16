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
const { match: matchPaths } = require('./pathmatch');
const path = require('path');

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
    if (note.trim() || x.star) {
      sessions[sid] = { name: String(x.name || ''), note: note.trim() ? note : '' };
      if (x.star) sessions[sid].star = true;
    }
  }
  const maxId = themes.reduce((m, t) => Math.max(m, t.id || 0), 0);
  return { version: 2, updatedAt: Number(d.updatedAt) || 0, nextId: Math.max(Number(d.nextId) || 1, maxId + 1), themes, pictures: clean, sessions, palette: cleanPalette(d.palette) };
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
    this.data = { version: 2, updatedAt: 0, nextId: 1, themes: [], pictures: {}, sessions: {}, palette: { custom: [], hidden: [] } };
    this.onChange = null; // called after every change (used to save to kDrive)
  }

  load() {
    try {
      this.data = normalize(JSON.parse(fs.readFileSync(this.file, 'utf8')));
    } catch (e) {
      /* first run */
    }
    return this;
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
    fs.writeFileSync(tmp, json);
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

  // Which stored entry belongs to this file? Same ID first, else same session folder + file name.
  // Used when browsing the Google Drive copy: its files have other IDs but the same names.
  resolveId(file) {
    if (this.data.pictures[file.id]) return file.id;
    if (!this._keyIndex) {
      this._keyIndex = new Map();
      for (const [id, p] of Object.entries(this.data.pictures)) if (p.name) this._keyIndex.set(p.session + '/' + p.name, Number(id));
    }
    const hit = this._keyIndex.get(file.session + '/' + file.name);
    return hit !== undefined ? hit : file.id;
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
    if (file.path) cur.path = String(file.path);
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
      if (y.path) lk.toPath = String(y.path);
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
      const cur = this.data.pictures[file.id] || { themes: [], name: file.name || '', session: file.session || '' };
      if (!!cur.ask === !!on) continue;
      cur.name = file.name || cur.name;
      cur.session = file.session || cur.session;
      if (file.size > 0) cur.size = file.size;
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
      const cur = this.data.pictures[file.id] || { themes: [], name: file.name || '', session: file.session || '' };
      if (!!cur.star === !!on) continue;
      cur.name = file.name || cur.name;
      cur.session = file.session || cur.session;
      if (file.size > 0) cur.size = file.size;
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
    const key = this._sessionKey(sess);
    const cur = this.data.sessions[key] || { name: sess.name || '', note: '' };
    if (!!cur.star === !!on) return false;
    cur.name = sess.name || cur.name;
    if (on) cur.star = true;
    else delete cur.star;
    if (cur.star || (cur.note && cur.note.trim())) this.data.sessions[key] = cur;
    else delete this.data.sessions[key];
    this.save();
    return true;
  }

  _keepOrDrop(id, p) {
    if (p.themes.length || (p.note && p.note.trim()) || p.take || (p.links && p.links.length) || (p.atts && p.atts.length) || p.star || p.ask) this.data.pictures[id] = p;
    else delete this.data.pictures[id];
  }

  // ----- notes for session folders -----
  // the stored key for this session: same id, else same folder name (Google Drive copy has other ids)
  _sessionKey(sess) {
    const all = this.data.sessions || (this.data.sessions = {});
    if (all[sess.id]) return String(sess.id);
    const byName = Object.keys(all).find((k) => sess.name && all[k].name === sess.name);
    return byName || String(sess.id);
  }

  sessionNote(sess) {
    const x = (this.data.sessions || {})[this._sessionKey(sess)];
    return (x && x.note) || '';
  }

  // sess: { id, name }
  setSessionNote(sess, text) {
    text = String(text || '');
    if ((text.trim() ? text : '') === this.sessionNote(sess)) return; // nothing changed
    const key = this._sessionKey(sess);
    if (text.trim()) this.data.sessions[key] = { name: sess.name || (this.data.sessions[key] || {}).name || '', note: text };
    else delete this.data.sessions[key];
    this.save();
  }

  // file: { id, name, session }
  setNote(file, text) {
    text = String(text || '');
    const before = this.noteOf(file.id);
    if ((text.trim() ? text : '') === before) return; // nothing changed
    const cur = this.data.pictures[file.id] || { themes: [], name: file.name || '', session: file.session || '' };
    cur.name = file.name || cur.name;
    cur.session = file.session || cur.session;
    if (file.size > 0) cur.size = file.size;
    if (text.trim()) cur.note = text;
    else delete cur.note;
    this._keepOrDrop(file.id, cur);
    this.save();
  }

  // the one-line takeaway of a picture
  setTake(file, text) {
    text = String(text || '').replace(/\s+/g, ' ').trim().slice(0, 240);
    if (text === this.takeOf(file.id)) return; // nothing changed
    const cur = this.data.pictures[file.id] || { themes: [], name: file.name || '', session: file.session || '' };
    cur.name = file.name || cur.name;
    cur.session = file.session || cur.session;
    if (file.size > 0) cur.size = file.size;
    if (text) cur.take = text;
    else delete cur.take;
    this._keepOrDrop(file.id, cur);
    this.save();
  }

  create(name, color) {
    name = String(name || '').trim();
    if (!name) throw new Error('Type a name first.');
    if (this.data.themes.some((t) => t.name.toLowerCase() === name.toLowerCase())) throw new Error('“' + name + '” already exists.');
    const t = { id: this.data.nextId++, name, color: color || '#5b9cf5' };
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
      const cur = this.data.pictures[f.id] || { themes: [], name: f.name || '', session: f.session || '' };
      cur.name = f.name || cur.name;
      cur.session = f.session || cur.session;
      if (f.size > 0) cur.size = f.size;
      if (on && cur.themes.indexOf(themeId) < 0) cur.themes = cur.themes.concat([themeId]);
      if (!on) cur.themes = cur.themes.filter((x) => x !== themeId);
      this._keepOrDrop(f.id, cur);
    }
    this.save();
  }

  // After reading kDrive: pictures whose ID is gone (copied / re-uploaded) are found again
  // by session folder + file name. Also refreshes stored names. Returns how many were reconnected.
  relink(allFiles) {
    const byId = new Map(allFiles.map((f) => [String(f.id), f]));
    const byKey = new Map();
    for (const f of allFiles) byKey.set(f.session + '/' + f.name, f);
    let moved = 0;
    let touched = false;
    const idMap = new Map();
    for (const [fid, p] of Object.entries(this.data.pictures)) {
      const live = byId.get(fid);
      if (live) {
        // the path is written down every time we see the file, so renaming a folder costs nothing
        if (live.path && live.path !== p.path) {
          if (p.path) p.prev = p.path;
          p.path = live.path;
          touched = true;
        }
        if (live.name !== p.name || live.session !== p.session || (live.size > 0 && live.size !== p.size)) {
          p.name = live.name;
          p.session = live.session;
          if (live.size > 0) p.size = live.size;
          touched = true;
        }
        continue;
      }
      const match = p.name && byKey.get(p.session + '/' + p.name);
      if (match && String(match.id) !== fid) {
        this._moveEntry(fid, match);
        idMap.set(String(fid), String(match.id));
        const now = this.data.pictures[match.id];
        if (now && match.path) now.path = match.path;
        moved++;
      }
    }
    const linkRes = this._remapLinks(idMap, allFiles);
    if (moved || linkRes.remapped) this.save();
    else if (touched || linkRes.stamped) this._write(); // names only: no new timestamp, no upload needed
    return moved;
  }

  _remapLinks(idMap, allFiles) {
    const norm = (s) => String(s || '').split(/[\\/]+/).map((x) => x.trim().replace(/\s+/g, ' ').toLowerCase()).filter(Boolean).join('/');
    const liveById = new Map(allFiles.map((f) => [String(f.id), f]));
    const byFullPath = new Map();
    const bySuffix = new Map();
    for (const f of allFiles) {
      const fp = norm(f.path || ((f.session || '') + '/' + (f.name || '')));
      if (fp) {
        if (!byFullPath.has(fp)) byFullPath.set(fp, []);
        byFullPath.get(fp).push(f);
        const parts = fp.split('/');
        for (let k = 2; k <= Math.min(6, parts.length); k++) {
          const suf = parts.slice(parts.length - k).join('/');
          if (!bySuffix.has(suf)) bySuffix.set(suf, []);
          bySuffix.get(suf).push(f);
        }
      }
    }
    const resolveByPath = (toPath) => {
      const np = norm(toPath);
      if (!np) return null;
      const exact = byFullPath.get(np);
      if (exact && exact.length === 1) return exact[0];
      const parts = np.split('/');
      for (let k = Math.min(6, parts.length); k >= 2; k--) {
        const suf = parts.slice(parts.length - k).join('/');
        const hits = bySuffix.get(suf);
        if (hits && hits.length === 1) return hits[0];
      }
      return null;
    };
    let remapped = false;
    let stamped = false;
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
          const hit = resolveByPath(toPath);
          if (hit && String(hit.id) !== String(to)) {
            to = Number(hit.id);
            remapped = true;
          }
        }
        if (String(to) === String(fid)) { remapped = true; continue; }
        const liveTarget = liveById.get(String(to));
        if (liveTarget && liveTarget.path && liveTarget.path !== toPath) {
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
      p.links = next;
    }
    return { remapped, stamped };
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
    const { plan, report } = matchPaths(Object.entries(this.data.pictures), allFiles);
    if (apply && (plan.length || allFiles.length)) {
      const idMap = new Map(plan.map(([fid, live]) => [String(fid), String(live.id)]));
      if (plan.length) this.snapshot('reconnect');
      for (const [fid, live] of plan) {
        this._moveEntry(fid, live);
        const p = this.data.pictures[live.id];
        if (p && live.path) {
          if (p.path && p.path !== live.path) p.prev = p.path;
          p.path = live.path;
        }
      }
      const linkRes = this._remapLinks(idMap, allFiles);
      if (plan.length || linkRes.remapped) this.save();
      else if (linkRes.stamped) this._write();
    }
    return report;
  }


  toText() {
    return JSON.stringify(this.data, null, 1);
  }

  // Replace everything with data from kDrive or a backup file (a copy of the current state is kept).
  replaceWith(text, label, { keepTimestamp = true } = {}) {
    const d = normalize(JSON.parse(text));
    this.snapshot(label);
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
        const id = this.data.nextId++;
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
      if (!cur.name) cur.name = p.name || '';
      if (!cur.session) cur.session = p.session || '';
      if (cur.themes.length || (cur.note && cur.note.trim()) || cur.take) {
        this.data.pictures[fid] = cur;
        files++;
      }
    }
    for (const [sid, x] of Object.entries(d.sessions || {})) {
      const key = this._sessionKey({ id: sid, name: x.name });
      const cur = (this.data.sessions[key] || {}).note || '';
      if (!cur.trim()) this.data.sessions[key] = { name: x.name, note: x.note };
      else if (cur.indexOf(x.note) < 0) this.data.sessions[key] = { name: x.name || this.data.sessions[key].name, note: cur + '\n' + x.note };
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
