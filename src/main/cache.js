// The picture cache on this Mac (previews from kDrive and Google Drive), shared by both clients.
// Keeps a running total, so the folder is only scanned when it is really over its limit
// (scanning thousands of files after every few pictures made the app heavy).
const fs = require('fs');
const path = require('path');

const KINDS = ['thumb', 'grid', 'preview', 'g-grid', 'g-preview'];

class DiskCache {
  constructor(dir, limitMB = 500) {
    this.dir = dir;
    this.limit = limitMB * 1024 * 1024;
    this.bytes = null; // unknown until the first scan
    this.pruning = null;
  }

  setLimitMB(mb) {
    this.limit = mb * 1024 * 1024;
  }

  // call after a picture was written
  noteWrite(size) {
    if (this.bytes === null) {
      this.prune().catch(() => {}); // first time: one scan to know where we are
      return;
    }
    this.bytes += size || 0;
    if (this.bytes > this.limit) this.prune().catch(() => {});
  }

  async _scan() {
    const files = [];
    for (const kind of KINDS) {
      let names = [];
      try {
        names = await fs.promises.readdir(path.join(this.dir, kind));
      } catch (e) {
        continue;
      }
      for (const n of names) {
        const full = path.join(this.dir, kind, n);
        try {
          const st = await fs.promises.stat(full);
          files.push({ full, size: st.size, t: st.mtimeMs });
        } catch (e) {
          /* gone */
        }
      }
    }
    return files;
  }

  // remove the oldest pictures until the cache fits its limit; returns the size in bytes
  prune() {
    if (this.pruning) return this.pruning;
    this.pruning = (async () => {
      const files = await this._scan();
      let total = files.reduce((a, f) => a + f.size, 0);
      if (total > this.limit) {
        files.sort((a, b) => a.t - b.t);
        const target = this.limit * 0.9; // a little room, so it does not run again right away
        for (const f of files) {
          if (total <= target) break;
          await fs.promises.unlink(f.full).catch(() => {});
          total -= f.size;
        }
      }
      this.bytes = total;
      return total;
    })().finally(() => (this.pruning = null));
    return this.pruning;
  }

  async size() {
    const files = await this._scan();
    this.bytes = files.reduce((a, f) => a + f.size, 0);
    return this.bytes;
  }

  async clear() {
    for (const kind of KINDS) await fs.promises.rm(path.join(this.dir, kind), { recursive: true, force: true });
    this.bytes = 0;
  }
}

module.exports = { DiskCache, KINDS };
