// kDrive API client — runs in Electron's main process (never in the window).
// WRITE LOCK: the client only reads from kDrive. The ONE exception is saving the app's own
// themes file (THEMES_FILE_NAME) as a new version of itself. Every other change — to pictures,
// folders, comments or categories — is refused here, before anything leaves the Mac.
// Docs: https://developer.infomaniak.com  (base: https://api.infomaniak.com)

const fs = require('fs');
const path = require('path');

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|heic|heif|tiff?)$/i;
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;
const THEMES_FILE_NAME = '_SmarTag-themes.json';

class ApiError extends Error {
  constructor(message, status, code) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

// Request queue with three lanes: high (listing, big preview, saving), low (grid pictures,
// newest first so the screen you look at loads first) and idle (background preloading).
// The speed adapts: it starts fast and slows down whenever kDrive answers "too many requests".
class RateQueue {
  constructor({ perMinute = 240, minPerMinute = 30, concurrency = 6 } = {}) {
    this.perMinute = perMinute;
    this.maxPerMinute = perMinute;
    this.minPerMinute = minPerMinute;
    this.concurrency = concurrency;
    this.high = [];
    this.low = [];
    this.idle = [];
    this.running = 0;
    this.stamps = [];
    this.timer = null;
    this.pausedUntil = 0;
    this.last429 = 0;
    this.onChange = null;
  }
  push(fn, priority = 'high') {
    return new Promise((resolve, reject) => {
      const job = { fn, resolve, reject };
      if (priority === 'low') this.low.push(job);
      else if (priority === 'idle') this.idle.push(job);
      else this.high.push(job);
      this._emit();
      this._pump();
    });
  }
  throttled(ms) {
    this.pausedUntil = Math.max(this.pausedUntil, Date.now() + ms);
    this.last429 = Date.now();
    this.perMinute = Math.max(this.minPerMinute, Math.floor(this.perMinute * 0.6));
  }
  get waiting() {
    return this.high.length + this.low.length + this.running; // idle preloading is not shown as "loading"
  }
  _emit() {
    if (this.onChange) this.onChange(this.waiting);
  }
  _next() {
    if (this.high.length) return this.high.shift();
    if (this.low.length) return this.low.pop(); // newest first
    if (this.idle.length && this.running < 2) return this.idle.shift();
    return null;
  }
  _pump() {
    if (this.timer) return;
    const now = Date.now();
    // recover speed slowly after a quiet minute
    if (this.perMinute < this.maxPerMinute && now - this.last429 > 60000) {
      this.perMinute = Math.min(this.maxPerMinute, this.perMinute + 20);
      this.last429 = now - 30000;
    }
    this.stamps = this.stamps.filter((t) => now - t < 60000);
    while (this.running < this.concurrency && (this.high.length || this.low.length || this.idle.length)) {
      if (now < this.pausedUntil) return this._later(this.pausedUntil - now);
      if (this.stamps.length >= this.perMinute) return this._later(60000 - (now - this.stamps[0]) + 50);
      const job = this._next();
      if (!job) return;
      this.stamps.push(Date.now());
      this.running++;
      Promise.resolve()
        .then(job.fn)
        .then(job.resolve, job.reject)
        .finally(() => {
          this.running--;
          this._emit();
          this._pump();
        });
    }
  }
  _later(ms) {
    this.timer = setTimeout(() => {
      this.timer = null;
      this._pump();
    }, Math.max(ms, 20));
  }
}

class KDrive {
  constructor({ token, driveId, baseUrl = 'https://api.infomaniak.com', cacheDir, cacheLimitMB = 500, perMinute = 240, fetchImpl } = {}) {
    this.token = token;
    this.driveId = driveId;
    this.baseUrl = baseUrl.replace(/\/$/, '');
    this.cacheDir = cacheDir;
    this.cacheLimit = cacheLimitMB * 1024 * 1024;
    this.fetch = fetchImpl || globalThis.fetch;
    this.queue = new RateQueue({ perMinute });
    this.inflight = new Map();
    this.writesSincePrune = 0;
    this.limitSupported = true;
  }

  // ---------- low level ----------

  _url(p, query) {
    const u = new URL(this.baseUrl + p);
    if (query) {
      for (const [k, v] of Object.entries(query)) {
        if (v === undefined || v === null || v === '') continue;
        if (Array.isArray(v)) v.forEach((x) => u.searchParams.append(k, x));
        else u.searchParams.set(k, String(v));
      }
    }
    return u.toString();
  }

  // The write lock. Returns true only for: POST /3/drive/{id}/upload of THEMES_FILE_NAME,
  // saved as a new version (never rename/replace anything else), body = raw bytes.
  _writeAllowed(method, p, query, upload) {
    return (
      method === 'POST' &&
      p === `/3/drive/${this.driveId}/upload` &&
      !!query &&
      query.file_name === THEMES_FILE_NAME &&
      query.conflict === 'version' &&
      Number(query.directory_id) > 0 &&
      Buffer.isBuffer(upload) &&
      Object.keys(query).every((k) => ['file_name', 'conflict', 'directory_id', 'total_size'].includes(k))
    );
  }

  async request(method, p, { query, body, upload, raw = false, priority = 'high', retries = 3 } = {}) {
    if (body !== undefined || (method !== 'GET' && !this._writeAllowed(method, p, query, upload)) || (method === 'GET' && upload !== undefined)) {
      throw new ApiError('Blocked: SmarTag never changes anything in kDrive (except its own themes file).', 0, 'read_only');
    }
    return this.queue.push(async () => {
      const headers = { Authorization: 'Bearer ' + this.token };
      const init = { method, headers };
      if (upload !== undefined) {
        headers['Content-Type'] = 'application/octet-stream';
        init.body = new Uint8Array(upload);
      }
      let res;
      try {
        res = await this.fetch(this._url(p, query), init);
      } catch (e) {
        throw new ApiError('No connection to kDrive (' + e.message + ')', 0, 'network');
      }
      if (res.status === 429 && retries > 0) {
        const wait = (parseInt(res.headers.get('retry-after'), 10) || 10) * 1000;
        this.queue.throttled(wait);
        return { __retry: true };
      }
      if (raw) {
        if (!res.ok) throw new ApiError('kDrive returned ' + res.status, res.status, 'http');
        const buf = Buffer.from(await res.arrayBuffer());
        return { buffer: buf, type: res.headers.get('content-type') || 'image/jpeg' };
      }
      let json = null;
      try {
        json = await res.json();
      } catch (e) {
        json = null;
      }
      if (!res.ok || !json || json.result === 'error') {
        const err = json && json.error;
        const msg = (err && (err.description || err.code)) || 'kDrive returned ' + res.status;
        throw new ApiError(msg, res.status, err && err.code);
      }
      return json;
    }, priority).then((r) => {
      if (r && r.__retry) return this.request(method, p, { query, body, upload, raw, priority, retries: retries - 1 });
      return r;
    });
  }

  // ---------- account / drive ----------

  async listDrives() {
    const json = await this.request('GET', '/2/drive/init', { query: { with: 'drives' } });
    const d = json.data || {};
    const list = Array.isArray(d.drives) ? d.drives : Array.isArray(d) ? d : [];
    return list.map((x) => ({ id: x.id, name: x.name || 'kDrive ' + x.id }));
  }

  async getDrive(driveId = this.driveId) {
    const json = await this.request('GET', '/2/drive/' + driveId);
    return { id: json.data.id, name: json.data.name };
  }

  // ---------- files ----------

  static normalize(f) {
    return {
      id: f.id,
      name: f.name,
      type: f.type === 'dir' ? 'dir' : 'file',
      mime: f.mime_type || '',
      size: f.size || 0,
      modified: f.last_modified_at || f.updated_at || 0,
      hasThumb: f.has_thumbnail !== false,
    };
  }

  static isImage(f) {
    return f.type === 'file' && ((f.mime || '').startsWith('image/') || IMAGE_EXT.test(f.name));
  }

  static isVideo(f) {
    return f.type === 'file' && ((f.mime || '').startsWith('video/') || VIDEO_EXT.test(f.name));
  }

  static isMedia(f) {
    return KDrive.isImage(f) || KDrive.isVideo(f);
  }

  async listChildren(folderId, { onlyDirs = false } = {}) {
    const out = [];
    let cursor = null;
    for (let page = 0; page < 200; page++) {
      const query = { cursor };
      if (this.limitSupported) query.limit = 100;
      if (onlyDirs) query['type[]'] = 'dir';
      let json;
      try {
        json = await this.request('GET', `/3/drive/${this.driveId}/files/${folderId}/files`, { query });
      } catch (e) {
        if (this.limitSupported && e.status === 400) {
          this.limitSupported = false; // retry once without the page-size hint
          page--;
          continue;
        }
        throw e;
      }
      (json.data || []).forEach((f) => out.push(KDrive.normalize(f)));
      if (!json.has_more || !json.cursor) break;
      cursor = json.cursor;
    }
    return onlyDirs ? out.filter((f) => f.type === 'dir') : out;
  }

  async getFile(fileId) {
    const json = await this.request('GET', `/3/drive/${this.driveId}/files/${fileId}`, { query: { with: 'path' } });
    return Object.assign(KDrive.normalize(json.data), { path: json.data.path || '' });
  }

  static tagKind(f, prefix) {
    return Object.assign(f, { sub: prefix || '', kind: KDrive.isVideo(f) ? 'video' : 'image' });
  }

  // All pictures and videos inside a folder, also from sub-folders (up to 3 levels).
  async listMediaDeep(folderId, depth = 0, prefix = '') {
    const kids = await this.listChildren(folderId);
    let out = kids.filter(KDrive.isMedia).map((f) => KDrive.tagKind(f, prefix));
    if (depth < 3) {
      for (const d of kids.filter((k) => k.type === 'dir')) {
        out = out.concat(await this.listMediaDeep(d.id, depth + 1, prefix ? prefix + '/' + d.name : d.name));
      }
    }
    return out;
  }

  // Video streaming for the player: GET only, passes the player's Range header through,
  // bypasses the queue (a video needs a few quick range requests when you seek).
  async streamVideo(fileId, rangeHeader) {
    const headers = { Authorization: 'Bearer ' + this.token };
    if (rangeHeader) headers.Range = rangeHeader;
    return this.fetch(this._url(`/2/drive/${this.driveId}/files/${fileId}/download`), { method: 'GET', headers });
  }

  // ---------- a folder picked on the Mac (kDrive desktop sync) -> the same folder in kDrive ----------
  // Only reads. Returns { id, path: 'Private / A / B' } or throws a friendly error.
  async findFolderForLocalPath(localPath) {
    const segs = String(localPath).split('/').filter(Boolean);
    // part after the kDrive sync folder, e.g. ~/kDrive/… or ~/Library/CloudStorage/kDrive-…/…
    let start = -1;
    segs.forEach((x, i) => {
      if (/^kdrive([ _-].*|\d+)?$/i.test(x)) start = i;
    });
    const rel = start >= 0 ? segs.slice(start + 1) : segs;
    if (!rel.length) throw new Error('Pick a folder inside your kDrive folder, not the kDrive folder itself.');

    // 1) walk the same names down from the top of kDrive (or from one level below it, e.g. "Private")
    const walk = async (baseId, names) => {
      let cur = baseId;
      for (const n of names) {
        const next = (await this.listChildren(cur, { onlyDirs: true })).find((d) => d.name.normalize('NFC') === n.normalize('NFC'));
        if (!next) return null;
        cur = next.id;
      }
      return cur;
    };
    const top = await this.listChildren(1, { onlyDirs: true });
    let id = await walk(1, rel);
    if (id) return { id, path: rel.join(' / ') };
    for (const base of top) {
      id = await walk(base.id, rel);
      if (id) return { id, path: [base.name].concat(rel).join(' / ') };
    }

    // 2) search the folder name and pick the one whose path ends like the Mac path
    const leaf = rel[rel.length - 1];
    let hits = [];
    try {
      const json = await this.request('GET', `/3/drive/${this.driveId}/files/search`, { query: { query: leaf, limit: 30 } });
      hits = (json.data || []).filter((f) => f.type === 'dir' && f.name === leaf);
    } catch (e) {
      if (e.status === 0) throw e;
    }
    let best = null;
    for (const h of hits) {
      const f = await this.getFile(h.id);
      const kp = String(f.path || '').split('/').filter(Boolean);
      let n = 0;
      while (n < kp.length && n < segs.length && kp[kp.length - 1 - n].normalize('NFC') === segs[segs.length - 1 - n].normalize('NFC')) n++;
      if (!best || n > best.n) best = { n, id: h.id, path: kp.join(' / ') };
    }
    if (best && (best.n >= 2 || hits.length === 1)) return { id: best.id, path: best.path };
    throw new Error(`“${leaf}” was not found in your kDrive. Pick a folder that is synced with kDrive.`);
  }

  // ---------- the app's own themes file ----------

  // Find the themes file: first in the given folder, else anywhere in the drive.
  async findThemesFile(folderId) {
    if (folderId) {
      const kids = await this.listChildren(folderId);
      const hit = kids.find((k) => k.type === 'file' && k.name === THEMES_FILE_NAME);
      if (hit) return Object.assign(hit, { parentId: folderId });
    }
    let json;
    try {
      json = await this.request('GET', `/3/drive/${this.driveId}/files/search`, { query: { query: THEMES_FILE_NAME, limit: 20 } });
    } catch (e) {
      if (e.status === 0) throw e; // offline: let the caller know
      return null; // search not available: behave as "not found"
    }
    const hits = (json.data || []).filter((f) => f.name === THEMES_FILE_NAME && f.type !== 'dir');
    hits.sort((a, b) => (b.last_modified_at || 0) - (a.last_modified_at || 0));
    if (!hits.length) return null;
    return Object.assign(KDrive.normalize(hits[0]), { parentId: hits[0].parent_id || null });
  }

  async downloadText(fileId) {
    const r = await this.request('GET', `/2/drive/${this.driveId}/files/${fileId}/download`, { raw: true });
    return r.buffer.toString('utf8');
  }

  async saveThemesFile(folderId, text) {
    const buf = Buffer.from(text, 'utf8');
    const json = await this.request('POST', `/3/drive/${this.driveId}/upload`, {
      query: { directory_id: folderId, file_name: THEMES_FILE_NAME, total_size: buf.length, conflict: 'version' },
      upload: buf,
    });
    const d = json.data || {};
    return { id: d.id || (d.file && d.file.id) || null };
  }

  // ---------- pictures (thumbnail / big preview), cached on disk ----------

  _cachePath(kind, fileId, version) {
    return path.join(this.cacheDir, kind, `${fileId}_${version || 0}.img`);
  }

  async image(kind, fileId, version, opts = {}) {
    const file = this._cachePath(kind, fileId, version);
    try {
      const buf = await fs.promises.readFile(file);
      const now = new Date();
      fs.promises.utimes(file, now, now).catch(() => {});
      return { buffer: buf, type: 'image/jpeg' };
    } catch (e) {
      /* not cached */
    }
    const key = kind + ':' + fileId + ':' + version;
    if (this.inflight.has(key)) return this.inflight.get(key);
    const p = (async () => {
      const routes = {
        // big picture for the viewer
        preview: { p: `/2/drive/${this.driveId}/files/${fileId}/preview`, q: { width: 2500, height: 1500, quality: 80 }, pr: 'high' },
        // sharp but small picture for the grid
        grid: { p: `/2/drive/${this.driveId}/files/${fileId}/preview`, q: { width: 640, height: 400, quality: 75 }, pr: opts.priority || 'low' },
        // kDrive's own tiny thumbnail (fallback)
        thumb: { p: `/2/drive/${this.driveId}/files/${fileId}/thumbnail`, q: { t: version || undefined }, pr: opts.priority || 'low' },
      };
      const route = routes[kind] || routes.thumb;
      const r = await this.request('GET', route.p, { query: route.q, raw: true, priority: route.pr });
      await fs.promises.mkdir(path.dirname(file), { recursive: true });
      await fs.promises.writeFile(file, r.buffer);
      if (++this.writesSincePrune >= 25) {
        this.writesSincePrune = 0;
        this.pruneCache().catch(() => {});
      }
      return r;
    })().finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  async pruneCache() {
    const files = [];
    for (const kind of ['thumb', 'grid', 'preview']) {
      const dir = path.join(this.cacheDir, kind);
      let names = [];
      try {
        names = await fs.promises.readdir(dir);
      } catch (e) {
        continue;
      }
      for (const n of names) {
        const full = path.join(dir, n);
        try {
          const st = await fs.promises.stat(full);
          files.push({ full, size: st.size, t: st.mtimeMs });
        } catch (e) {
          /* gone */
        }
      }
    }
    let total = files.reduce((a, f) => a + f.size, 0);
    files.sort((a, b) => a.t - b.t);
    for (const f of files) {
      if (total <= this.cacheLimit) break;
      await fs.promises.unlink(f.full).catch(() => {});
      total -= f.size;
    }
    return total;
  }

  async cacheSize() {
    let total = 0;
    for (const kind of ['thumb', 'grid', 'preview']) {
      const dir = path.join(this.cacheDir, kind);
      let names = [];
      try {
        names = await fs.promises.readdir(dir);
      } catch (e) {
        continue;
      }
      for (const n of names) {
        try {
          total += (await fs.promises.stat(path.join(dir, n))).size;
        } catch (e) {
          /* gone */
        }
      }
    }
    return total;
  }

  async clearCache() {
    for (const kind of ['thumb', 'grid', 'preview']) {
      await fs.promises.rm(path.join(this.cacheDir, kind), { recursive: true, force: true });
    }
  }
}

module.exports = { KDrive, RateQueue, ApiError, THEMES_FILE_NAME, VIDEO_EXT };
