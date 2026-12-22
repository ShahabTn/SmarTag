// Keeps the themes on this Mac and the themes file in kDrive (and, if switched on, Google Drive) the same.
// The drive file is ALWAYS read before it is written. If another computer changed it, both sets of
// changes are combined (merge.js). "base" is the version this computer last shared with the drive.
// After each change: saves to kDrive a few seconds later (several quick changes = one save).

const fs = require('fs');
const { normalize } = require('./themes');
const { merge3, sameContent, descends } = require('./merge');

class RemoteSync {
  constructor({ kd, store, folderId, getFileInfo, setFileInfo, onStatus = () => {}, delayMs = 3000, retryMs = 30000, label = 'kDrive', baseFile = null }) {
    this.kd = kd;
    this.label = label;
    this.store = store;
    this.folderId = folderId; // the main folder you picked: the themes file lives there and nowhere else
    this.getFileInfo = getFileInfo; // () => { id, parentId } | null   (remembered between runs)
    this.setFileInfo = setFileInfo;
    this.onStatus = onStatus;
    this.delayMs = delayMs;
    this.retryMs = retryMs;
    this.timer = null;
    this.saving = null;
    this.dirty = false;
    this.status = { state: 'idle', text: '' };
    this.baseFile = baseFile;
    this.base = null;
    this.onMerged = null; // the themes on this Mac changed because of the drive
    // a name for this computer in the file's history
    this.computer = Math.random().toString(36).slice(2, 10);
    try {
      if (baseFile) this.computer = fs.readFileSync(baseFile + '.id', 'utf8').trim() || this.computer;
    } catch (e) {
      try {
        fs.writeFileSync(baseFile + '.id', this.computer);
      } catch (e2) {
        /* a new name each start works too */
      }
    }
    try {
      if (baseFile) this.base = normalize(JSON.parse(fs.readFileSync(baseFile, 'utf8')));
    } catch (e) {
      /* nothing shared yet */
    }
    // the file on this Mac was damaged: what was last shared with the drive is usually newer than any backup
    if (this.base && store.damaged && (this.base.updatedAt || 0) >= (store.data.updatedAt || 0)) store.restoreShared(this.base);
  }

  _setBase(text) {
    this.base = normalize(JSON.parse(text));
    if (!this.baseFile) return;
    try {
      fs.writeFileSync(this.baseFile + '.tmp', text);
      fs.renameSync(this.baseFile + '.tmp', this.baseFile);
    } catch (e) {
      /* without it the next combination only adds, never removes */
    }
  }

  // may removals be trusted? only if both versions were made from the one last shared
  _trusted(remote) {
    return !!(this.base && descends(remote, this.base) && descends(this.store.data, this.base));
  }

  // bring what is in the drive file into the themes of this Mac; true if anything changed here
  _combine(remote) {
    const merged = normalize(merge3(this._trusted(remote) ? this.base : null, this.store.data, remote));
    if (sameContent(merged, this.store.data)) return false;
    this.store.applyMerged(merged);
    if (this.onMerged) this.onMerged();
    return true;
  }

  _status(state, text) {
    this.status = { state, text, at: Date.now() };
    this.onStatus(this.status);
  }

  async _findRemote() {
    const info = this.getFileInfo();
    if (info && info.id) {
      try {
        return { info, text: await this.kd.downloadText(info.id) };
      } catch (e) {
        if (e.status === 0) throw e; // offline
        // gone or moved somewhere we can't reach: look for it again
      }
    }
    const found = await this.kd.findThemesFile(this.folderId);
    if (!found) return null;
    // an older copy somewhere else: read it, then save it in the main folder from now on
    if (this.folderId && found.parentId && String(found.parentId) !== String(this.folderId)) this.movedHome = true;
    const fi = { id: found.id, parentId: found.parentId || this.folderId };
    this.setFileInfo(fi);
    return { info: fi, text: await this.kd.downloadText(found.id) };
  }

  // returns 'downloaded' | 'uploaded' | 'same' | 'none' | 'offline'
  async start() {
    this._status('syncing', `Checking themes in ${this.label}…`);
    const before = this.store.data.updatedAt || 0; // to notice tags you make while this check runs
    let remote;
    try {
      remote = await this._findRemote();
    } catch (e) {
      this._status('error', e.status === 0 ? 'Offline — themes saved on this Mac' : `Could not read themes from ${this.label}: ` + e.message);
      return 'offline';
    }
    if (!remote) {
      if (this.store.isEmpty) {
        this._status('ok', 'No themes yet');
        return 'none';
      }
      await this.saveNow().catch(() => {});
      return 'uploaded';
    }
    let rd;
    try {
      rd = normalize(JSON.parse(remote.text));
    } catch (e) {
      this._status('error', `The themes file in ${this.label} is damaged — kept the copy on this Mac`);
      return 'none';
    }
    const local = this.store.data.updatedAt || 0;
    const load = () => {
      this.store.replaceWith(remote.text, 'download');
      this._setBase(remote.text);
      if (this.onMerged) this.onMerged();
      this._status('ok', `Themes loaded from ${this.label}`);
      return 'downloaded';
    };
    if (sameContent(rd, this.store.data)) {
      this.store.noteSeen(rd.seen);
      this._setBase(remote.text);
      this._status('ok', `Themes saved in ${this.label}`);
      return 'same';
    }
    if (this._trusted(rd)) {
      // only the drive changed: take it as it is
      if (sameContent(this.store.data, this.base)) return load();
    } else if (this.store.isEmpty && local === 0) {
      return load(); // a new computer
    } else if (!this.base && !Object.keys(rd.seen).length && local === before && rd.updatedAt > local) {
      // both still from the older SmarTag: as it did, the newer file wins (a copy is kept)
      return load();
    }
    // combine both and send the result back
    const mine = this.store.toText();
    await this.saveNow().catch(() => {});
    const changed = !sameContent(normalize(JSON.parse(mine)), this.store.data);
    if (changed && this.status.state === 'ok') this._status('ok', `Themes combined with ${this.label}`);
    return changed ? 'downloaded' : 'uploaded';
  }

  // call after every change
  schedule() {
    this.dirty = true;
    this._status('pending', `Saving themes to ${this.label}…`);
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.saveNow().catch(() => {}), this.delayMs);
  }

  async saveNow() {
    clearTimeout(this.timer);
    this.timer = null;
    if (this.saving) {
      await this.saving.catch(() => {});
      if (!this.dirty) return;
    }
    this.dirty = false;
    this._status('saving', `Saving themes to ${this.label}…`);
    this.saving = (async () => {
      // read first: if it cannot be read (offline), nothing is written over it
      const remote = await this._findRemote();
      let rd = null;
      try {
        if (remote) rd = normalize(JSON.parse(remote.text));
      } catch (e) {
        /* damaged: the drive keeps it as an older version, ours takes its place */
      }
      if (rd) this._combine(rd);
      this.store.stampSave(this.computer, rd ? rd.seen : {});
      const text = this.store.toText();
      const info = this.getFileInfo();
      // always the main folder of the library, never a session folder deep inside it
      const folder = this.folderId || (info && info.parentId);
      const r = await this.kd.saveThemesFile(folder, text, info);
      if (r.id) this.setFileInfo({ id: r.id, parentId: r.parentId || folder });
      this._setBase(text);
      if (this.movedHome) {
        this.movedHome = false;
        this._status('ok', `Themes now saved in your main folder (${this.label})`);
      } else this._status('ok', `Themes saved in ${this.label}`);
    })();
    try {
      await this.saving;
    } catch (e) {
      this.dirty = true;
      this._status('error', (e.status === 0 ? 'Offline' : `Not saved to ${this.label} (` + e.message + ')') + ' — will retry. Safe on this Mac.');
      clearTimeout(this.timer);
      this.timer = setTimeout(() => this.saveNow().catch(() => {}), this.retryMs);
      throw e;
    } finally {
      this.saving = null;
    }
  }

  // before quitting
  async flush() {
    if (this.dirty || this.timer) {
      try {
        await this.saveNow();
      } catch (e) {
        /* stays on this Mac; next start uploads it */
      }
    } else if (this.saving) {
      await this.saving.catch(() => {});
    }
  }
}

// The kDrive sync plus the optional Google Drive sync, used as one.
class SyncSet {
  constructor(main, google = null) {
    this.main = main; // kDrive (null in Google-library mode)
    this.google = google;
    this.onMerged = null; // the themes on this Mac changed: the screen should read them again
    this.link();
  }
  // what one drive brought in is also saved to the other (call again after replacing one)
  link() {
    for (const s of this.list) {
      s.onMerged = () => {
        for (const o of this.list) if (o !== s) o.schedule();
        if (this.onMerged) this.onMerged();
      };
    }
  }
  get list() {
    return [this.main, this.google].filter(Boolean);
  }
  get status() {
    return (this.main || this.google || { status: null }).status;
  }
  get dirty() {
    return this.list.some((s) => s.dirty);
  }
  get timer() {
    return this.list.find((s) => s.timer) ? 1 : null;
  }
  get saving() {
    return this.list.find((s) => s.saving) ? 1 : null;
  }
  async start() {
    let r = 'none';
    if (this.main) r = await this.main.start();
    if (this.google) {
      const g = await this.google.start();
      if (g === 'downloaded' && this.main) await this.main.saveNow().catch(() => {}); // Google had newer themes: give them to kDrive too
      if (!this.main) r = g;
    }
    return r;
  }
  schedule() {
    this.list.forEach((s) => s.schedule());
  }
  async saveNow() {
    let err = null;
    for (const s of this.list) await s.saveNow().catch((e) => (err = err || e));
    if (err) throw err;
  }
  async flush() {
    for (const s of this.list) await s.flush();
  }
}

module.exports = { RemoteSync, SyncSet };
