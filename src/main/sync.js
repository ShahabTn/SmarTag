// Keeps the themes on this Mac and the themes file in kDrive the same.
// On start: whichever is newer wins (the other side is backed up first).
// After each change: saves to kDrive a few seconds later (several quick changes = one save).

const { normalize } = require('./themes');

class RemoteSync {
  constructor({ kd, store, folderId, getFileInfo, setFileInfo, onStatus = () => {}, delayMs = 3000, retryMs = 30000 }) {
    this.kd = kd;
    this.store = store;
    this.folderId = folderId; // the chosen library folder: where a new themes file goes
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
    const fi = { id: found.id, parentId: found.parentId || this.folderId };
    this.setFileInfo(fi);
    return { info: fi, text: await this.kd.downloadText(found.id) };
  }

  // returns 'downloaded' | 'uploaded' | 'same' | 'none' | 'offline'
  async start() {
    this._status('syncing', 'Checking themes in kDrive…');
    let remote;
    try {
      remote = await this._findRemote();
    } catch (e) {
      this._status('error', e.status === 0 ? 'Offline — themes saved on this Mac' : 'Could not read themes from kDrive: ' + e.message);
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
      this._status('error', 'The themes file in kDrive is damaged — kept the copy on this Mac');
      return 'none';
    }
    const local = this.store.data.updatedAt || 0;
    if (rd.updatedAt > local || (this.store.isEmpty && local === 0)) {
      this.store.replaceWith(remote.text, 'download');
      this._status('ok', 'Themes loaded from kDrive');
      return 'downloaded';
    }
    if (local > rd.updatedAt) {
      await this.saveNow();
      return 'uploaded';
    }
    this._status('ok', 'Themes saved in kDrive');
    return 'same';
  }

  // call after every change
  schedule() {
    this.dirty = true;
    this._status('pending', 'Saving themes to kDrive…');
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
    this._status('saving', 'Saving themes to kDrive…');
    this.saving = (async () => {
      const info = this.getFileInfo();
      const folder = (info && info.parentId) || this.folderId;
      const r = await this.kd.saveThemesFile(folder, this.store.toText());
      if (r.id) this.setFileInfo({ id: r.id, parentId: folder });
      this._status('ok', 'Themes saved in kDrive');
    })();
    try {
      await this.saving;
    } catch (e) {
      this.dirty = true;
      this._status('error', (e.status === 0 ? 'Offline' : 'Not saved to kDrive (' + e.message + ')') + ' — will retry. Safe on this Mac.');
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

module.exports = { RemoteSync };
