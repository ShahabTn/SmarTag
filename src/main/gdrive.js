// Google Drive client. Reads your files; the ONLY thing it can ever write is SmarTag's own themes file.
// Permissions asked from Google:
//   drive.readonly = "see and download your files" (always)
//   drive.file     = "only files this app created" (only if you switch on "Save themes to Google Drive").
//                    Google itself blocks this permission from touching any file SmarTag did not create.
// On top of that, this client only ever sends:
//   GET   https://www.googleapis.com/drive/v3/...              (listing, file content for previews/videos)
//   GET   https://*.googleusercontent.com/...                  (Google's own small thumbnails)
//   POST  https://oauth2.googleapis.com/token                   (sign-in / keep signed in)
//   POST  .../drive/v3/files                                    (create the folder "SmarTag" — nothing else)
//   POST  .../upload/drive/v3/files                             (create _SmarTag-themes.json — nothing else)
//   PATCH .../upload/drive/v3/files/<id>                        (update that same themes file — no other id)
// Anything else is refused here before it leaves the Mac.

const http = require('http');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { DiskCache } = require('./cache');

const SCOPE = 'https://www.googleapis.com/auth/drive.readonly';
const WRITE_SCOPE = 'https://www.googleapis.com/auth/drive.file';
const THEMES_NAME = '_SmarTag-themes.json';
const APP_FOLDER = 'SmarTag';
const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|heic|heif|tiff?)$/i;
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv|avi)$/i;

// Google file IDs are text; the app works with numbers. A stable negative number per Google file
// keeps them apart from kDrive IDs (which are positive).
function numId(gid) {
  return -parseInt(crypto.createHash('sha1').update(String(gid)).digest('hex').slice(0, 12), 16);
}
const FOLDER = 'application/vnd.google-apps.folder';

const b64url = (buf) => buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

class GDrive {
  constructor({
    clientId,
    clientSecret,
    tokens = null,
    onTokens = () => {},
    fetchImpl,
    authUrl = 'https://accounts.google.com/o/oauth2/v2/auth',
    tokenUrl = 'https://oauth2.googleapis.com/token',
    apiBase = 'https://www.googleapis.com',
    thumbHosts = /^https:\/\/[a-z0-9-]+\.googleusercontent\.com\//,
    cacheDir = null,
    cacheLimitMB = 500,
    resize = null, // (buffer, width) => jpeg buffer; Electron's nativeImage in the app
    disk = null, // the shared picture cache (cache.js)
  } = {}) {
    this.clientId = clientId;
    this.clientSecret = clientSecret;
    this.tokens = tokens;
    this.onTokens = onTokens;
    this.fetch = fetchImpl || globalThis.fetch;
    this.authUrl = authUrl;
    this.tokenUrl = tokenUrl;
    this.apiBase = apiBase.replace(/\/$/, '');
    this.thumbHosts = thumbHosts;
    this.cacheDir = cacheDir;
    this.disk = disk || (cacheDir ? new DiskCache(cacheDir, cacheLimitMB) : null);
    this.resize = resize;
    this.driveId = 'google';
    this.idmap = new Map(); // number -> { gid, thumb }
    this.inflight = new Map();
    this.queue = { onChange: null }; // same shape the app expects from the kDrive client
    this.ownFiles = new Set(); // ids of SmarTag's own themes files: the only files that may be updated
  }

  // ---------- the write lock ----------
  async _send(url, init = {}) {
    const method = (init.method || 'GET').toUpperCase();
    const okGet = method === 'GET' && (url.startsWith(this.apiBase + '/drive/v3/') || this.thumbHosts.test(url));
    const okToken = method === 'POST' && url === this.tokenUrl;
    const okWrite = init.smartagWrite === true && this._writeAllowed(method, url, init.body);
    if (!okGet && !okToken && !okWrite) throw new Error('Blocked: SmarTag only reads from Google Drive (except its own themes file).');
    const { smartagWrite, ...clean } = init;
    return this.fetch(url, clean);
  }

  _writeAllowed(method, url, body) {
    const api = this.apiBase + '/drive/v3/files?';
    const up = this.apiBase + '/upload/drive/v3/files';
    if (method === 'POST' && url.startsWith(api)) {
      // only: make the folder "SmarTag"
      try {
        const m = JSON.parse(body);
        return m.name === APP_FOLDER && m.mimeType === FOLDER && Object.keys(m).every((k) => ['name', 'mimeType', 'appProperties'].includes(k));
      } catch (e) {
        return false;
      }
    }
    if (method === 'POST' && url.startsWith(up + '?uploadType=multipart')) {
      return typeof body === 'string' && body.includes(`"name":"${THEMES_NAME}"`);
    }
    if (method === 'PATCH' && url.startsWith(up + '/')) {
      const id = decodeURIComponent(url.slice(up.length + 1).split('?')[0]);
      return this.ownFiles.has(id);
    }
    return false;
  }

  // ---------- sign in (opens the browser; Google sends you back to this Mac) ----------
  async login(openBrowser, { timeoutMs = 5 * 60 * 1000, write = false } = {}) {
    if (!this.clientId) throw new Error('Add your Google client ID first.');
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const state = b64url(crypto.randomBytes(16));
    const { code, redirectUri } = await new Promise((resolve, reject) => {
      const server = http.createServer((req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname !== '/') {
          res.writeHead(404);
          return res.end();
        }
        const err = u.searchParams.get('error');
        const c = u.searchParams.get('code');
        const okState = u.searchParams.get('state') === state;
        res.writeHead(200, { 'content-type': 'text/html; charset=utf-8' });
        res.end(`<html><body style="font:16px -apple-system,sans-serif;background:#131416;color:#e8e9eb;display:flex;height:100vh;align-items:center;justify-content:center">
          <div>${c && okState ? '✓ SmarTag is connected to Google Drive. You can close this tab.' : 'Sign-in was cancelled. You can close this tab.'}</div></body></html>`);
        clearTimeout(timer);
        server.close();
        if (c && okState) resolve({ code: c, redirectUri: `http://127.0.0.1:${port}` });
        else reject(new Error(err === 'access_denied' ? 'Google sign-in was cancelled.' : 'Google sign-in failed.'));
      });
      let port = 0;
      const timer = setTimeout(() => {
        server.close();
        reject(new Error('Google sign-in timed out.'));
      }, timeoutMs);
      server.listen(0, '127.0.0.1', () => {
        port = server.address().port;
        const q = new URLSearchParams({
          client_id: this.clientId,
          redirect_uri: `http://127.0.0.1:${port}`,
          response_type: 'code',
          scope: write ? SCOPE + ' ' + WRITE_SCOPE : SCOPE,
          code_challenge: challenge,
          code_challenge_method: 'S256',
          access_type: 'offline',
          prompt: 'consent',
          state,
        });
        Promise.resolve(openBrowser(`${this.authUrl}?${q}`)).catch(reject);
      });
    });
    const tok = await this._token({ code, client_id: this.clientId, client_secret: this.clientSecret || '', redirect_uri: redirectUri, grant_type: 'authorization_code', code_verifier: verifier });
    if (!tok.refresh_token) throw new Error('Google did not give a long-lasting sign-in. Remove SmarTag at myaccount.google.com → Security → Third-party access, then try again.');
    this._setTokens(tok);
    return this.whoAmI();
  }

  async _token(form) {
    const res = await this._send(this.tokenUrl, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams(form).toString() });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) {
      const e = new Error(j.error === 'invalid_grant' ? 'Google sign-in expired — please sign in again (Settings → Backup check).' : 'Google refused the sign-in (' + (j.error_description || j.error || res.status) + ').');
      e.code = j.error;
      throw e;
    }
    return j;
  }

  _setTokens(tok) {
    this.tokens = {
      access_token: tok.access_token,
      refresh_token: tok.refresh_token || (this.tokens && this.tokens.refresh_token),
      expiry: Date.now() + ((tok.expires_in || 3600) - 60) * 1000,
      scope: tok.scope || (this.tokens && this.tokens.scope) || '',
    };
    this.onTokens(this.tokens);
  }

  async accessToken() {
    if (!this.tokens || !this.tokens.refresh_token) throw new Error('Not signed in to Google Drive.');
    if (this.tokens.access_token && Date.now() < this.tokens.expiry) return this.tokens.access_token;
    const tok = await this._token({ client_id: this.clientId, client_secret: this.clientSecret || '', refresh_token: this.tokens.refresh_token, grant_type: 'refresh_token' });
    this._setTokens(tok);
    return this.tokens.access_token;
  }

  // ---------- reading ----------
  async get(p, query = {}, tries = 4) {
    const u = new URL(this.apiBase + p);
    for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null) u.searchParams.set(k, String(v));
    const res = await this._send(u.toString(), { headers: { Authorization: 'Bearer ' + (await this.accessToken()) } });
    if ((res.status === 429 || res.status === 403 || res.status >= 500) && tries > 0) {
      const body = await res.text();
      if (res.status !== 403 || /rate|quota|limit/i.test(body)) {
        await new Promise((r) => setTimeout(r, (5 - tries) * 1500));
        return this.get(p, query, tries - 1);
      }
      throw new Error('Google Drive refused: ' + body.slice(0, 200));
    }
    if (res.status === 401 && tries > 0) {
      this.tokens.expiry = 0;
      return this.get(p, query, tries - 1);
    }
    const j = await res.json().catch(() => null);
    if (!res.ok || !j) throw new Error('Google Drive answered ' + res.status + (j && j.error ? ': ' + j.error.message : ''));
    return j;
  }

  // ---------- SmarTag's own themes file (needs drive.file) ----------
  canWrite() {
    return !!(this.tokens && this.tokens.refresh_token && String(this.tokens.scope || '').split(' ').includes(WRITE_SCOPE));
  }

  async _write(method, url, headers, body) {
    if (!this.canWrite()) throw new Error('Sign in to Google again and allow SmarTag to save its themes file.');
    const res = await this._send(url, { method, headers: Object.assign({ Authorization: 'Bearer ' + (await this.accessToken()) }, headers), body, smartagWrite: true });
    const j = await res.json().catch(() => null);
    if (!res.ok) {
      const e = new Error('Google Drive answered ' + res.status + (j && j.error ? ': ' + j.error.message : ''));
      e.status = res.status;
      throw e;
    }
    return j || {};
  }

  async _findOwn(kind) {
    const j = await this.get('/drive/v3/files', {
      q: `appProperties has { key='smartag' and value='${kind}' } and trashed = false`,
      fields: 'files(id, parents, modifiedTime)',
      orderBy: 'modifiedTime desc',
      pageSize: 10,
      spaces: 'drive',
    });
    return (j.files || [])[0] || null;
  }

  // same shape as the kDrive client: { id, parentId } | null
  async findThemesFile() {
    const f = await this._findOwn('themes');
    if (!f) return null;
    this.ownFiles.add(f.id);
    return { id: f.id, parentId: (f.parents || [])[0] || null };
  }

  async downloadText(id) {
    const res = await this._send(`${this.apiBase}/drive/v3/files/${encodeURIComponent(id)}?alt=media`, { headers: { Authorization: 'Bearer ' + (await this.accessToken()) } });
    if (!res.ok) {
      const e = new Error('Google Drive answered ' + res.status);
      e.status = res.status;
      throw e;
    }
    return res.text();
  }

  async _appFolder() {
    const f = await this._findOwn('folder');
    if (f) return f.id;
    const made = await this._write('POST', this.apiBase + '/drive/v3/files?fields=id', { 'content-type': 'application/json' }, JSON.stringify({ name: APP_FOLDER, mimeType: FOLDER, appProperties: { smartag: 'folder' } }));
    return made.id;
  }

  // info = what was remembered last time ({ id, parentId }); returns { id, parentId }
  async saveThemesFile(folderId, text, info) {
    if (info && info.id) {
      this.ownFiles.add(info.id);
      try {
        await this._write('PATCH', `${this.apiBase}/upload/drive/v3/files/${encodeURIComponent(info.id)}?uploadType=media&fields=id`, { 'content-type': 'application/json' }, text);
        return { id: info.id, parentId: info.parentId || folderId };
      } catch (e) {
        if (e.status !== 403 && e.status !== 404) throw e;
        this.ownFiles.delete(info.id); // gone, or made by another sign-in: start a fresh one
      }
    }
    const parent = folderId || (await this._appFolder());
    const b = 'smartag' + crypto.randomBytes(8).toString('hex');
    const meta = { name: THEMES_NAME, mimeType: 'application/json', parents: [parent], appProperties: { smartag: 'themes' } };
    const body = `--${b}\r\ncontent-type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${b}\r\ncontent-type: application/json\r\n\r\n${text}\r\n--${b}--`;
    const made = await this._write('POST', `${this.apiBase}/upload/drive/v3/files?uploadType=multipart&fields=id`, { 'content-type': 'multipart/related; boundary=' + b }, body);
    this.ownFiles.add(made.id);
    return { id: made.id, parentId: parent };
  }

  async whoAmI() {
    const j = await this.get('/drive/v3/about', { fields: 'user(emailAddress,displayName)' });
    return { email: j.user && j.user.emailAddress, name: j.user && j.user.displayName };
  }

  async listChildren(folderId, { onlyDirs = false } = {}) {
    folderId = this._gid(folderId);
    const out = [];
    let pageToken;
    const q = `'${String(folderId).replace(/'/g, "\\'")}' in parents and trashed = false` + (onlyDirs ? ` and mimeType = '${FOLDER}'` : '');
    for (let i = 0; i < 500; i++) {
      const j = await this.get('/drive/v3/files', {
        q,
        fields: 'nextPageToken, files(id, name, mimeType, size, md5Checksum, modifiedTime, thumbnailLink, hasThumbnail)',
        pageSize: 1000,
        pageToken,
        supportsAllDrives: true,
        includeItemsFromAllDrives: true,
        orderBy: 'name',
      });
      for (const f of j.files || []) {
        const n = numId(f.id);
        this.idmap.set(n, { gid: f.id, thumb: f.thumbnailLink || null });
        out.push({
          id: n,
          gid: f.id,
          name: f.name,
          isDir: f.mimeType === FOLDER,
          type: f.mimeType === FOLDER ? 'dir' : 'file',
          size: f.size !== undefined ? Number(f.size) : null,
          md5: f.md5Checksum || null,
          mime: f.mimeType,
          modified: f.modifiedTime ? Date.parse(f.modifiedTime) : 0,
          thumb: f.thumbnailLink || null,
        });
      }
      if (!j.nextPageToken) break;
      pageToken = j.nextPageToken;
    }
    return out;
  }

  // Folders with exactly this name anywhere in Google Drive, with the name of the folder they are in.
  async findFolders(name) {
    const safe = String(name).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    const j = await this.get('/drive/v3/files', {
      q: `name = '${safe}' and mimeType = '${FOLDER}' and trashed = false`,
      fields: 'files(id, name, parents)',
      pageSize: 20,
      supportsAllDrives: true,
      includeItemsFromAllDrives: true,
    });
    const out = [];
    for (const f of j.files || []) {
      let parent = '';
      const pid = f.parents && f.parents[0];
      if (pid) {
        try {
          const pj = await this.get('/drive/v3/files/' + encodeURIComponent(pid), { fields: 'name', supportsAllDrives: true });
          parent = pj.name || '';
        } catch (e) {
          parent = '';
        }
      }
      out.push({ id: f.id, name: f.name, parent });
    }
    return out;
  }

  // "My Drive / A / B" -> Google folder ID of B
  async resolvePath(gPath) {
    const parts = String(gPath).split(' / ');
    if (parts[0] !== 'My Drive') throw new Error(`Please remove this pair and add it again (folder “${gPath}”).`);
    let cur = 'root';
    for (const name of parts.slice(1)) {
      const next = (await this.listChildren(cur, { onlyDirs: true })).find((d) => d.name === name);
      if (!next) throw new Error(`The Google Drive folder “${gPath}” was not found. Remove the pair and add it again.`);
      cur = next.gid;
    }
    return cur;
  }

  // ---------- library source (same shape as the kDrive client) ----------

  static isMedia(f) {
    return f.type === 'file' && (/^(image|video)\//.test(f.mime || '') || IMAGE_EXT.test(f.name) || VIDEO_EXT.test(f.name));
  }

  rememberIds(files) {
    for (const f of files) if (f.gid) this.idmap.set(f.id, { gid: f.gid, thumb: f.thumb || null });
  }

  // what lies directly in one folder: its media and its sub-folders
  async listOne(folderId) {
    const kids = await this.listChildren(this._gid(folderId));
    return {
      media: kids
        .filter(GDrive.isMedia)
        .map((f) => Object.assign(f, { sub: '', kind: /^video\//.test(f.mime) || VIDEO_EXT.test(f.name) ? 'video' : 'image' })),
      dirs: kids.filter((k) => k.type === 'dir'),
    };
  }

  async listMediaDeep(folderId, depth = 0, prefix = '') {
    const kids = await this.listChildren(this._gid(folderId));
    let out = kids
      .filter(GDrive.isMedia)
      .map((f) => Object.assign(f, { sub: prefix, kind: /^video\//.test(f.mime) || VIDEO_EXT.test(f.name) ? 'video' : 'image' }));
    if (depth < 3) {
      for (const d of kids.filter((k) => k.type === 'dir')) {
        out = out.concat(await this.listMediaDeep(d.gid, depth + 1, prefix ? prefix + '/' + d.name : d.name));
      }
    }
    return out;
  }

  _gid(id) {
    if (typeof id === 'number' && id < 0) {
      const e = this.idmap.get(id);
      if (!e) throw new Error('Unknown Google file — press Refresh.');
      return e.gid;
    }
    return id;
  }

  async _download(gid, range) {
    const headers = { Authorization: 'Bearer ' + (await this.accessToken()) };
    if (range) headers.Range = range;
    return this._send(`${this.apiBase}/drive/v3/files/${encodeURIComponent(gid)}?alt=media&supportsAllDrives=true`, { headers });
  }

  streamVideo(id, range) {
    return this._download(this._gid(id), range);
  }

  // kind: 'grid' (small) | 'thumb' | 'preview' (big); cached on disk like kDrive previews
  async image(kind, id, version) {
    const e = this.idmap.get(id);
    if (!e) throw new Error('unknown');
    const file = this.cacheDir ? path.join(this.cacheDir, 'g-' + (kind === 'preview' ? 'preview' : 'grid'), `${e.gid}_${version || 0}.img`) : null;
    if (file) {
      try {
        return { buffer: await fs.promises.readFile(file), type: 'image/jpeg' };
      } catch (err) {
        /* not cached */
      }
    }
    const key = kind + ':' + id;
    if (this.inflight.has(key)) return this.inflight.get(key);
    const p = (async () => {
      let buf = null;
      if (kind !== 'preview' && e.thumb) {
        // Google's own thumbnail, asked at 640 px
        try {
          const url = e.thumb.replace(/=s\d+$/, '=s640');
          const r = await this._send(url, { headers: { Authorization: 'Bearer ' + (await this.accessToken()) } });
          if (r.ok) buf = Buffer.from(await r.arrayBuffer());
        } catch (err) {
          buf = null;
        }
      }
      if (!buf) {
        const r = await this._download(e.gid);
        if (!r.ok) throw new Error('Google Drive answered ' + r.status);
        buf = Buffer.from(await r.arrayBuffer());
        if (kind !== 'preview' && this.resize) {
          try {
            buf = this.resize(buf, 640) || buf;
          } catch (err) {
            /* keep original */
          }
        }
      }
      if (file) {
        await fs.promises.mkdir(path.dirname(file), { recursive: true });
        await fs.promises.writeFile(file + '.part', buf);
        await fs.promises.rename(file + '.part', file);
        if (this.disk) this.disk.noteWrite(buf.length);
      }
      return { buffer: buf, type: 'image/jpeg' };
    })().finally(() => this.inflight.delete(key));
    this.inflight.set(key, p);
    return p;
  }

  // every file below a folder, with its path relative to that folder
  async walk(folderId, onProgress = () => {}, prefix = '', acc = { files: [], dirs: [] }) {
    const kids = await this.listChildren(folderId);
    for (const k of kids) {
      const p = prefix ? prefix + '/' + k.name : k.name;
      if (k.isDir) {
        acc.dirs.push(p);
        onProgress(p);
        await this.walk(k.id, onProgress, p, acc);
      } else acc.files.push({ path: p, size: k.size, mime: k.mime });
    }
    return acc;
  }
}

module.exports = { GDrive, SCOPE, WRITE_SCOPE, numId };
