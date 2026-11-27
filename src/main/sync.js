// Keeps the themes on this Mac and the themes file in kDrive (and, if switched on, Google Drive) the same.
// On start: whichever is newer wins (the other side is backed up first).
// After each change: saves to kDrive a few seconds later (several quick changes = one save).

const { normalize } = require('./themes');

class RemoteSync {
  constructor({ kd, store, folderId, getFileInfo, setFileInfo, onStatus = () => {}, delayMs = 3000, retryMs = 30000, label = 'kDrive' }) {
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
      await this.saveNow();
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
    if (local !== before && rd.updatedAt > before) {
      // you tagged something during the check AND the other side is newer: keep both
      // (same as "Add to my tags": nothing is removed, a copy is saved first)
      this.store.mergeJson(remote.text);
      await this.saveNow().catch(() => {});
      this._status('ok', `Themes combined with ${this.label}`);
      return 'downloaded';
    }
    if (rd.updatedAt > local || (this.store.isEmpty && local === 0)) {
      this.store.replaceWith(remote.text, 'download');
      this._status('ok', `Themes loaded from ${this.label}`);
      return 'downloaded';
    }
    if (local > rd.updatedAt) {
      await this.saveNow();
      return 'uploaded';
    }
    this._status('ok', `Themes saved in ${this.label}`);
    return 'same';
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
      const info = this.getFileInfo();
      // always the main folder of the library, never a session folder deep inside it
      const folder = this.folderId || (info && info.parentId);
      const r = await this.kd.saveThemesFile(folder, this.store.toText(), info);
      if (r.id) this.setFileInfo({ id: r.id, parentId: r.parentId || folder });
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
