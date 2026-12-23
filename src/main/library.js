// The library index: your library folders (e.g. a pictures folder and a videos folder),
// the sessions inside them and their pictures/videos (read from kDrive),
// plus your themes and notes (ThemeStore). Nothing here writes to kDrive.

const fs = require('fs');
const path = require('path');
const { KDrive } = require('./kdrive');

const byName = (a, b) => (a.sub + '/' + a.name).localeCompare(b.sub + '/' + b.name, undefined, { numeric: true });

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let i = 0;
  const run = async () => {
    while (i < items.length) {
      const idx = i++;
      out[idx] = await fn(items[idx], idx);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return out;
}

class Library {
  // roots: [{ id, name }]
  // matchByName: browsing a copy (Google Drive) — themes are found by session folder + file name
  constructor({ kd, store, indexFile, roots, matchByName = false }) {
    this.kd = kd;
    this.matchByName = matchByName;
    this.store = store;
    this.indexFile = indexFile;
    this.roots = roots;
    this.data = { driveId: kd.driveId, sessions: [], files: {}, updatedAt: 0 };
  }

  load() {
    try {
      const d = JSON.parse(fs.readFileSync(this.indexFile, 'utf8'));
      if (d.driveId === this.kd.driveId && Array.isArray(d.sessions)) {
        const keep = new Set(this.roots.map((r) => r.id));
        d.sessions = d.sessions.filter((s) => keep.has(s.rootId));
        const files = {};
        d.sessions.forEach((s) => (files[s.id] = (d.files || {})[s.id] || []));
        this.data = { driveId: d.driveId, sessions: d.sessions, files, updatedAt: d.updatedAt || 0 };
        if (this.kd.rememberIds) {
          this.kd.rememberIds(d.sessions);
          Object.values(files).forEach((l) => this.kd.rememberIds(l));
        }
      }
    } catch (e) {
      /* first run */
    }
    this._tellStore();
    if (!this.matchByName && this.data.sessions.length) this.store.fillSessionPaths(this.data.sessions);
    return this.snapshot();
  }

  save() {
    fs.mkdirSync(path.dirname(this.indexFile), { recursive: true });
    const tmp = this.indexFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.indexFile);
  }

  _key(f, sessionName, filePath, dupName = false) {
    return { id: f.id, name: f.sub ? f.sub + '/' + f.name : f.name, session: sessionName, path: filePath || f.path || '', dupName };
  }

  // the store needs to know what is there, to keep look-alike folders and files apart
  _tellStore() {
    const paths = this._sessPaths();
    this.store.setLive(
      this.data.sessions.map((s) => ({ id: s.id, path: paths.get(String(s.id)) })),
      this.allFiles()
    );
  }

  _liveNameCounts() {
    const counts = new Map();
    const names = new Map(this.data.sessions.map((s) => [String(s.id), s.name]));
    for (const [sid, list] of Object.entries(this.data.files)) {
      const sname = (names.get(sid) || '').trim().toLowerCase();
      for (const f of list) {
        const rel = (f.sub ? f.sub + '/' + f.name : f.name).trim().toLowerCase();
        const k = sname + '/' + rel;
        counts.set(k, (counts.get(k) || 0) + 1);
      }
    }
    return counts;
  }

  _sessPaths() {
    const rootPath = new Map(this.roots.map((r) => [String(r.id), r.path || r.name || '']));
    return new Map(
      this.data.sessions.map((s) => [
        String(s.id),
        s.path || [rootPath.get(String(s.rootId)) || '', String(s.id) === String(s.rootId) ? '' : s.name].filter(Boolean).join('/'),
      ])
    );
  }

  setSessionNote(sessionId, text) {
    const s = this.data.sessions.find((x) => Number(x.id) === Number(sessionId));
    if (!s) throw new Error('This session is no longer in the library.');
    const dupName = this.matchByName && this.data.sessions.filter((x) => x.name === s.name).length > 1;
    this.store.setSessionNote({ id: s.id, name: s.name, path: s.path || '', keepPath: this.matchByName, dupName }, text);
    return this.snapshot();
  }

  setSessionSummary(sessionId, summary) {
    const s = this.data.sessions.find((x) => Number(x.id) === Number(sessionId));
    if (!s) throw new Error('This session is no longer in the library.');
    const dupName = this.matchByName && this.data.sessions.filter((x) => x.name === s.name).length > 1;
    const sArg = { id: s.id, name: s.name, path: s.path || '', keepPath: this.matchByName, dupName };
    let enriched = summary;
    if (summary && typeof summary === 'object') {
      const prev = this.store.sessionSummary(sArg) || {};
      const prevPaths = (prev.pinPaths && typeof prev.pinPaths === 'object') ? prev.pinPaths : {};
      const all = this.allFiles();
      const liveById = new Map(all.map((f) => [String(f.id), f]));
      const pinPaths = Object.assign({}, prevPaths);
      const normRef = (rawId, oldPath) => {
        if (rawId === null || rawId === undefined || rawId === '' || !Number.isFinite(Number(rawId))) return { id: null, path: '' };
        let id = Number(rawId);
        const live = liveById.get(String(id));
        if (live && this.matchByName) {
          const resolved = this._files([id])[0];
          if (resolved) id = Number(resolved.id);
        }
        const storedPic = this.store.data && this.store.data.pictures && this.store.data.pictures[id];
        if (storedPic) return { id, path: '' };
        const path = (this.matchByName && oldPath)
          ? oldPath
          : ((live && live.path) || oldPath || '');
        return { id, path };
      };
      const mapPins = (arr) => {
        if (!Array.isArray(arr)) return [];
        const out = [];
        for (const pid of arr) {
          const r = normRef(pid, prevPaths[String(pid)]);
          if (r.id !== null && !out.includes(r.id)) {
            out.push(r.id);
            if (r.path) pinPaths[String(r.id)] = r.path;
          }
        }
        return out;
      };
      const nextPins = mapPins(summary.pins);
      const nextCards = Array.isArray(summary.cards)
        ? summary.cards.map((c) => Object.assign({}, c, { pins: mapPins(c && c.pins) }))
        : [];
      const vr = normRef(summary.videoId, summary.videoPath || (String(summary.videoId) === String(prev.videoId) ? prev.videoPath : ''));
      enriched = Object.assign({}, summary, {
        pins: nextPins,
        cards: nextCards,
        pinPaths,
        videoId: vr.id,
        videoPath: vr.path,
      });
    }
    this.store.setSessionSummary(sArg, enriched);
    return this.snapshot();
  }

  snapshot() {
    this._tellStore();
    const files = {};
    const names = new Map(this.data.sessions.map((s) => [String(s.id), s.name]));
    const under = this._sessPaths();
    const filePathOf = (sid, f) => {
      const top = under.get(String(sid)) || '';
      const rel = f.sub ? f.sub + '/' + f.name : f.name;
      return [top, rel].filter(Boolean).join('/');
    };
    const shown = new Map();
    const nameCounts = this.matchByName ? this._liveNameCounts() : null;
    const isDup = (sname, f) => {
      if (!nameCounts) return false;
      const rel = (f.sub ? f.sub + '/' + f.name : f.name).trim().toLowerCase();
      return (nameCounts.get((sname || '').trim().toLowerCase() + '/' + rel) || 0) > 1;
    };
    const sessNameCounts = new Map();
    for (const s of this.data.sessions) sessNameCounts.set(s.name, (sessNameCounts.get(s.name) || 0) + 1);
    let remapSummaryForView = (sum) => sum;
    if (this.matchByName) {
      const { parts: splitParts } = require('./pathmatch');
      const byFullPath = new Map();
      const byEnd = new Map();
      for (const [sid, list] of Object.entries(this.data.files)) {
        const sname = names.get(sid) || '';
        for (const f of list) {
          const fp = filePathOf(sid, f);
          const rid = this.store.resolveId(this._key(f, sname, fp, isDup(sname, f)));
          shown.set(String(rid), f.id);
          const p = splitParts(fp || (sname + '/' + f.name));
          if (p.length) {
            const full = p.join('/');
            const twice = (m, key) => m.has(key) && (m.get(key) === null || m.get(key) !== f.id);
            byFullPath.set(full, twice(byFullPath, full) ? null : f.id);
            for (let k = 3; k <= Math.min(6, p.length); k++) {
              const suf = p.slice(p.length - k).join('/');
              byEnd.set(suf, twice(byEnd, suf) ? null : f.id);
            }
          }
        }
      }
      const resolveViewId = (storedId, storedPath) => {
        if (storedId === null || storedId === undefined) return null;
        if (shown.has(String(storedId))) return shown.get(String(storedId));
        const p = splitParts(storedPath || ((this.store.data && this.store.data.pictures && this.store.data.pictures[storedId] && this.store.data.pictures[storedId].path) || ''));
        if (p.length) {
          const full = p.join('/');
          if (byFullPath.get(full)) return byFullPath.get(full);
          for (let k = Math.min(6, p.length); k >= 3; k--) {
            const suf = p.slice(p.length - k).join('/');
            if (byEnd.get(suf)) return byEnd.get(suf);
          }
        }
        return storedId;
      };
      remapSummaryForView = (sum) => {
        if (!sum || typeof sum !== 'object') return sum;
        const pp = (sum.pinPaths && typeof sum.pinPaths === 'object') ? sum.pinPaths : {};
        const mapArr = (arr) => Array.isArray(arr) ? [...new Set(arr.map((pid) => resolveViewId(pid, pp[String(pid)])))].filter((x) => x !== null) : [];
        return Object.assign({}, sum, {
          pins: mapArr(sum.pins),
          cards: Array.isArray(sum.cards) ? sum.cards.map((c) => Object.assign({}, c, { pins: mapArr(c.pins) })) : [],
          videoId: sum.videoId !== null && sum.videoId !== undefined ? resolveViewId(sum.videoId, sum.videoPath) : null,
        });
      };
    }
    for (const [sid, list] of Object.entries(this.data.files)) {
      const sname = names.get(sid) || '';
      files[sid] = list.map((f) => {
        const fp = filePathOf(sid, f);
        const id = this.matchByName ? this.store.resolveId(this._key(f, sname, fp, isDup(sname, f))) : f.id;
        const rawLinks = this.store.linksOf(id);
        const links = this.matchByName
          ? rawLinks.map((l) => Object.assign({}, l, { to: shown.has(String(l.to)) ? shown.get(String(l.to)) : l.to }))
          : rawLinks;
        return Object.assign({}, f, { path: fp, kind: f.kind || 'image', categories: this.store.tagsOf(id), note: this.store.noteOf(id), take: this.store.takeOf(id), links, atts: this.store.attsOf(id), star: this.store.starOf(id), ask: this.store.askOf(id) });
      });
    }
    return {
      roots: this.roots.map((r) => ({ id: r.id, name: r.name })),
      sessions: this.data.sessions.map((s) => {
        const list = this.data.files[s.id] || [];
        const sArg = this.matchByName ? Object.assign({}, s, { dupName: (sessNameCounts.get(s.name) || 0) > 1 }) : s;
        return Object.assign({}, s, {
          count: list.length,
          videos: list.filter((f) => f.kind === 'video').length,
          note: this.store.sessionNote(sArg),
          summary: remapSummaryForView(this.store.sessionSummary(sArg)),
          star: this.store.sessionStar(sArg),
          stars: list.filter((f) => this.store.starOf(this.matchByName ? this.store.resolveId(this._key(f, s.name, filePathOf(s.id, f), isDup(s.name, f))) : f.id)).length,
          asks: list.filter((f) => this.store.askOf(this.matchByName ? this.store.resolveId(this._key(f, s.name, filePathOf(s.id, f), isDup(s.name, f))) : f.id)).length,
        });
      }),
      files,
      categories: this.store.themes,
      palette: this.store.palette,
      updatedAt: this.data.updatedAt,
    };
  }

  // A session is a folder that holds pictures or videos ITSELF, however deep it sits under the
  // folder you added. So you can add one session folder, a level folder or the whole library and
  // your folders keep their shape instead of being thrown together.
  async refresh({ onProgress = () => {} } = {}) {
    const sessions = [];
    const files = {};
    let seen = 0;

    for (const root of this.roots) {
      onProgress({ step: 'sessions', name: root.name, done: 0, total: 1 });

      const walk = async (dir, depth, trail) => {
        const here = trail.concat(dir.fullName || dir.name).filter(Boolean);
        // Every folder is read every time. A drive does not reliably change a folder's date when files
        // are moved, added or removed, so a remembered list showed a moved video twice, or hid new pictures.
        onProgress({ step: 'pictures', name: dir.name, done: seen, total: seen + 1 });
        const { media, dirs } = await this.kd.listOne(dir.id);
        seen++;
        const mine = [];
        const subSessions = [];
        if (media.length) {
          subSessions.push({ id: dir.id, name: dir.name, modified: dir.modified || 0, rootId: root.id, gid: dir.gid, path: here.join('/') });
          files[dir.id] = media.sort(byName);
          mine.push(dir.id);
        }
        if (depth < 6 && dirs.length) {
          dirs.sort((a, b) => String(a.name).localeCompare(String(b.name), undefined, { numeric: true }));
          const kids = await mapLimit(dirs, 6, (d) => walk(d, depth + 1, here));
          for (const k of kids) {
            mine.push(...k.ids);
            subSessions.push(...k.sessions);
          }
        }
        return { ids: mine, sessions: subSessions };
      };

      const res = await walk({ id: root.id, name: root.name, fullName: root.path || root.name, modified: 0, gid: root.gid }, 0, []);
      sessions.push(...res.sessions);
    }

    this.data.sessions = sessions;
    this.data.files = files;
    this.data.updatedAt = Date.now();
    this.save();
    this._tellStore();
    if (!this.matchByName) this.store.fillSessionPaths(this.data.sessions);
    const relinked = this.matchByName ? 0 : this.relink();
    onProgress({ step: 'done', done: 1, total: 1 });
    return Object.assign(this.snapshot(), { relinked });
  }

  async refreshSession(sessionId) {
    if (this.roots.some((r) => r.id === sessionId)) return this.refresh();
    this.data.files[sessionId] = (await this.kd.listOne(sessionId)).media.sort(byName);
    this.save();
    return this.snapshot();
  }

  // every file with the info used to find it again: { id, name, session }
  allFiles() {
    const names = new Map(this.data.sessions.map((s) => [String(s.id), s.name]));
    // where each session sits, so a file can be found again on any drive
    const rootPath = new Map(this.roots.map((r) => [String(r.id), r.path || r.name || '']));
    const under = new Map(
      this.data.sessions.map((s) => [
        String(s.id),
        s.path || [rootPath.get(String(s.rootId)) || '', String(s.id) === String(s.rootId) ? '' : s.name].filter(Boolean).join('/'),
      ])
    );
    const out = [];
    for (const [sid, list] of Object.entries(this.data.files)) {
      const session = names.get(sid) || '';
      const top = under.get(sid) || '';
      for (const f of list) {
        const name = f.sub ? f.sub + '/' + f.name : f.name;
        const path = [top, name].filter(Boolean).join('/');
        out.push({ id: f.id, name, session, size: Number(f.size) || 0, path });
      }
    }
    return out;
  }

  // the entry of one file (id, name, modified, ...) or null
  fileInfo(id) {
    if (!this._fmap || this._fmapFor !== this.data.files || !this._fmap.has(id)) {
      this._fmap = new Map();
      this._fmapFor = this.data.files;
      for (const list of Object.values(this.data.files)) for (const f of list) this._fmap.set(f.id, f);
    }
    return this._fmap.get(id) || null;
  }

  relink() {
    return this.store.relink(this.allFiles());
  }

  // after a lost drive: find the files of your tags again (apply=false = only look)
  reconnect(apply) {
    if (this.matchByName) throw new Error('Switch the library source back to kDrive first (Settings → Accounts).');
    return this.store.reconnect(this.allFiles(), apply);
  }

  // ----- themes and notes (ThemeStore: this Mac + the themes file in kDrive) -----

  _files(ids) {
    const want = new Set(ids);
    const list = this.allFiles().filter((f) => want.has(f.id));
    if (!this.matchByName) return list;
    const nameCounts = this._liveNameCounts();
    // on the Google copy, write to the entry that already holds this file's themes (if any), keeping stored kDrive path
    return list.map((f) => {
      const k = (f.session || '').trim().toLowerCase() + '/' + (f.name || '').trim().toLowerCase();
      const dupName = (nameCounts.get(k) || 0) > 1;
      return Object.assign({}, f, { id: this.store.resolveId(Object.assign({}, f, { dupName })), keepPath: true, dupName });
    });
  }

  setTheme(themeId, fileIds, on) {
    this.store.set(themeId, this._files(fileIds), on);
    return this.snapshot();
  }

  setStar(fileIds, on) {
    const files = this._files(fileIds);
    if (!files.length) throw new Error('File not found');
    this.store.setStar(files, on);
    return this.snapshot();
  }

  setAsk(fileIds, on) {
    const files = this._files(fileIds);
    if (!files.length) throw new Error('File not found');
    this.store.setAsk(files, on);
    return this.snapshot();
  }

  setSessionStar(sessionId, on) {
    const s = this.data.sessions.find((x) => Number(x.id) === Number(sessionId));
    if (!s) throw new Error('This session is no longer in the library.');
    const dupName = this.matchByName && this.data.sessions.filter((x) => x.name === s.name).length > 1;
    this.store.setSessionStar({ id: s.id, name: s.name, path: s.path || '', keepPath: this.matchByName, dupName }, on);
    return this.snapshot();
  }

  setNote(fileId, text) {
    const f = this._files([fileId])[0];
    if (!f) throw new Error('File not found');
    this.store.setNote(f, text);
    return this.snapshot();
  }

  setTake(fileId, text) {
    const f = this._files([fileId])[0];
    if (!f) throw new Error('File not found');
    this.store.setTake(f, text);
    return this.snapshot();
  }

  addLink(fileId, toId, label) {
    const [a, b] = [this._files([fileId])[0], this._files([toId])[0]];
    if (!a || !b) throw new Error('File not found');
    this.store.addLink(a, b, label);
    return this.snapshot();
  }

  removeLink(fileId, toId) {
    const a = this._files([fileId])[0];
    const b = this._files([toId])[0];
    this.store.removeLink(a ? a.id : fileId, b ? b.id : toId);
    return this.snapshot();
  }

  addAtt(fileId, att) {
    const f = this._files([fileId])[0];
    if (!f) throw new Error('File not found');
    this.store.addAtt(f, att);
    return this.snapshot();
  }

  removeAtt(fileId, index) {
    const f = this._files([fileId])[0];
    if (f) this.store.removeAtt(f.id, index);
    return this.snapshot();
  }

  createTheme(name, color) {
    this.store.create(name, color);
    return this.snapshot();
  }

  updateTheme(id, patch) {
    this.store.update(id, patch);
    return this.snapshot();
  }

  setPalette(p) {
    this.store.setPalette(p);
    return this.snapshot();
  }

  deleteTheme(id) {
    this.store.remove(id);
    return this.snapshot();
  }
}

module.exports = { Library, KDrive };
