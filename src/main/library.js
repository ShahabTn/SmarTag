// The library index: your library folders (e.g. a pictures folder and a videos folder),
// the sessions inside them and their pictures/videos (read from kDrive),
// plus your themes and notes (ThemeStore). Nothing here writes to kDrive.

const fs = require('fs');
const path = require('path');
const { KDrive } = require('./kdrive');

const byName = (a, b) => (a.sub + '/' + a.name).localeCompare(b.sub + '/' + b.name, undefined, { numeric: true });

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
    return this.snapshot();
  }

  save() {
    fs.mkdirSync(path.dirname(this.indexFile), { recursive: true });
    const tmp = this.indexFile + '.tmp';
    fs.writeFileSync(tmp, JSON.stringify(this.data));
    fs.renameSync(tmp, this.indexFile);
  }

  _key(f, sessionName) {
    return { id: f.id, name: f.sub ? f.sub + '/' + f.name : f.name, session: sessionName };
  }

  setSessionNote(sessionId, text) {
    const s = this.data.sessions.find((x) => Number(x.id) === Number(sessionId));
    if (!s) throw new Error('This session is no longer in the library.');
    this.store.setSessionNote({ id: s.id, name: s.name }, text);
    return this.snapshot();
  }

  snapshot() {
    const files = {};
    const names = new Map(this.data.sessions.map((s) => [String(s.id), s.name]));
    for (const [sid, list] of Object.entries(this.data.files)) {
      files[sid] = list.map((f) => {
        const id = this.matchByName ? this.store.resolveId(this._key(f, names.get(sid) || '')) : f.id;
        return Object.assign({}, f, { kind: f.kind || 'image', categories: this.store.tagsOf(id), note: this.store.noteOf(id) });
      });
    }
    return {
      roots: this.roots.map((r) => ({ id: r.id, name: r.name })),
      sessions: this.data.sessions.map((s) => {
        const list = this.data.files[s.id] || [];
        return Object.assign({}, s, { count: list.length, videos: list.filter((f) => f.kind === 'video').length, note: this.store.sessionNote(s) });
      }),
      files,
      categories: this.store.themes,
      palette: this.store.palette,
      updatedAt: this.data.updatedAt,
    };
  }

  // full=false: only re-read sessions whose folder changed since last time.
  async refresh({ full = false, onProgress = () => {} } = {}) {
    const old = new Map(this.data.sessions.map((s) => [s.id, s]));
    const sessions = [];
    const files = {};
    for (const root of this.roots) {
      onProgress({ step: 'sessions', name: root.name, done: 0, total: 1 });
      const kids = await this.kd.listChildren(root.id);
      const dirs = kids.filter((k) => k.type === 'dir');
      dirs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      // media lying directly in the library folder = one session named like the folder
      const direct = kids.filter(KDrive.isMedia).map((f) => KDrive.tagKind(f, ''));
      if (direct.length) {
        sessions.push({ id: root.id, name: root.name, modified: 0, rootId: root.id, gid: root.gid });
        files[root.id] = direct.sort(byName);
      }
      let i = 0;
      for (const d of dirs) {
        const prev = old.get(d.id);
        if (!full && prev && prev.modified === d.modified && this.data.files[d.id]) {
          files[d.id] = this.data.files[d.id];
        } else {
          onProgress({ step: 'pictures', name: d.name, done: i, total: dirs.length });
          files[d.id] = (await this.kd.listMediaDeep(d.id)).sort(byName);
        }
        sessions.push({ id: d.id, name: d.name, modified: d.modified, rootId: root.id, gid: d.gid });
        i++;
      }
    }
    this.data.sessions = sessions;
    this.data.files = files;
    this.data.updatedAt = Date.now();
    this.save();
    const relinked = this.matchByName ? 0 : this.relink();
    onProgress({ step: 'done', done: 1, total: 1 });
    return Object.assign(this.snapshot(), { relinked });
  }

  async refreshSession(sessionId) {
    if (this.roots.some((r) => r.id === sessionId)) return this.refresh();
    this.data.files[sessionId] = (await this.kd.listMediaDeep(sessionId)).sort(byName);
    this.save();
    return this.snapshot();
  }

  // every file with the info used to find it again: { id, name, session }
  allFiles() {
    const names = new Map(this.data.sessions.map((s) => [String(s.id), s.name]));
    const out = [];
    for (const [sid, list] of Object.entries(this.data.files)) {
      for (const f of list) out.push({ id: f.id, name: f.sub ? f.sub + '/' + f.name : f.name, session: names.get(sid) || '', size: Number(f.size) || 0 });
    }
    return out;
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
    // on the Google copy, write to the entry that already holds this file's themes (if any)
    return this.matchByName ? list.map((f) => Object.assign({}, f, { id: this.store.resolveId(f) })) : list;
  }

  setTheme(themeId, fileIds, on) {
    this.store.set(themeId, this._files(fileIds), on);
    return this.snapshot();
  }

  setNote(fileId, text) {
    const f = this._files([fileId])[0];
    if (!f) throw new Error('File not found');
    this.store.setNote(f, text);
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
