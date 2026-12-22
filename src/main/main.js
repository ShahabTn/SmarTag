// Electron main process: window, settings, and the bridge to kDrive.
// kDrive is read-only here, except the app's own themes file (see kdrive.js write lock).
const { app, BrowserWindow, ipcMain, protocol, safeStorage, shell, dialog, nativeImage } = require('electron');
const fs = require('fs');
const path = require('path');
const { KDrive } = require('./kdrive');
const { Library } = require('./library');
const { ThemeStore } = require('./themes');
const { RemoteSync, SyncSet } = require('./sync');
const report = require('./report');
const docs = require('./docs');
const { GDrive, numId } = require('./gdrive');
const compare = require('./compare');
const { DiskCache } = require('./cache');

protocol.registerSchemesAsPrivileged([
  { scheme: 'kimg', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
  { scheme: 'kvid', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true } },
]);

const { persianSpelling } = require('./textnorm');
const { isDark, invert } = require('./imgprep');
const { OcrStore, OcrManager, CliEngine, JsEngine } = require('./ocr');
const lastPart = (p) => {
  const parts = String(p || '').split(' / ');
  return parts[parts.length - 1] || 'Folder';
};

const userDir = () => app.getPath('userData');
const configFile = () => path.join(userDir(), 'config.json');

let win = null;
let config = {};
let kd = null;
let lib = null;
let store = null;
let sync = null;
let src = null; // where pictures come from right now: kd (kDrive) or the Google Drive client
let prefetchGen = 0;
let quitting = false;
let pendingToken = null;
const backupDir = () => path.join(userDir(), 'Backups');
let diskCache = null; // the picture cache, shared by the kDrive and Google clients
let ocr = null; // reads the text in pictures (on this Mac) for the current library
const disk = () => diskCache || (diskCache = new DiskCache(path.join(userDir(), 'cache'), config.cacheLimitMB || 500));

// ---------- settings ----------

function loadConfig() {
  try {
    config = JSON.parse(fs.readFileSync(configFile(), 'utf8'));
  } catch (e) {
    config = {};
    if (e.code !== 'ENOENT') {
      try {
        fs.copyFileSync(configFile(), configFile() + '.damaged');
      } catch (e2) {
        /* nothing to keep */
      }
    }
  }
  // one library folder (older versions) -> list of library folders
  if (!Array.isArray(config.roots) && config.rootId) {
    config.roots = [{ id: Number(config.rootId), path: config.rootPath || '' }];
  }
  if (!Array.isArray(config.roots)) config.roots = [];
}

function saveConfig() {
  fs.mkdirSync(userDir(), { recursive: true });
  const tmp = configFile() + '.tmp';
  fs.writeFileSync(tmp, JSON.stringify(config, null, 2));
  fs.renameSync(tmp, configFile());
}

function encryptToken(token) {
  if (safeStorage.isEncryptionAvailable()) return { enc: safeStorage.encryptString(token).toString('base64') };
  return { plain: token };
}

function readToken() {
  if (!config.token) return null;
  try {
    if (config.token.enc) return safeStorage.decryptString(Buffer.from(config.token.enc, 'base64'));
    return config.token.plain || null;
  } catch (e) {
    // e.g. saved by the old "Session Library" app, whose Keychain key SmarTag can't use: ask again
    delete config.token;
    saveConfig();
    return null;
  }
}

function makeClient(token, driveId) {
  const client = new KDrive({
    token,
    driveId,
    cacheDir: path.join(userDir(), 'cache'),
    cacheLimitMB: config.cacheLimitMB || 500,
    disk: disk(),
  });
  let last = -1;
  client.queue.onChange = (n) => {
    if (n !== last && win && !win.isDestroyed()) win.webContents.send('net:queue', n);
    last = n;
  };
  return client;
}

function startLibrary() {
  if (config.source === 'google') return startGoogleLibrary();
  const token = readToken();
  if (!token || !config.driveId || !config.roots.length) {
    kd = null;
    lib = null;
    src = null;
    return false;
  }
  kd = makeClient(token, config.driveId);
  src = kd;
  store = new ThemeStore({ file: path.join(userDir(), `themes-${config.driveId}.json`), backupDir: backupDir() }).load();
  const ksync = new RemoteSync({
    kd,
    store,
    folderId: config.roots[0].id,
    baseFile: path.join(userDir(), `syncbase-kdrive-${config.driveId}.json`),
    getFileInfo: () => (config.themesFile && config.themesFile.driveId === config.driveId ? config.themesFile : null),
    setFileInfo: (fi) => {
      config.themesFile = Object.assign({ driveId: config.driveId }, fi);
      saveConfig();
    },
    onStatus: (st) => win && !win.isDestroyed() && win.webContents.send('sync:status', st),
  });
  sync = new SyncSet(ksync, makeGoogleSync());
  sync.onMerged = themesChanged;
  store.onChange = () => sync.schedule();
  store.onWrite = scheduleAutoBackup;
  lib = new Library({
    kd,
    store,
    roots: config.roots.map((r) => ({ id: r.id, name: lastPart(r.path), path: r.path })),
    indexFile: path.join(userDir(), `index-${config.driveId}.json`),
  });
  lib.load();
  copyBeforeUpgrade(path.join(userDir(), `themes-${config.driveId}.json`));
  makeOcr();
  return true;
}

// the stored list of files of a library we no longer have (the tags themselves are never touched)
function forgetIndex() {
  try {
    if (lib) lib.data = { sessions: [], files: {}, updatedAt: 0 };
    for (const f of [`index-${config.driveId}.json`, 'index-google.json']) {
      const p = path.join(userDir(), f);
      if (fs.existsSync(p)) fs.unlinkSync(p);
    }
  } catch (e) {
    /* not important */
  }
}

// a copy of your themes file from before this version first touched it (to go back to an older version safely)
function copyBeforeUpgrade(file) {
  try {
    const copy = file.replace(/\.json$/, '.before-0.17.json');
    if (fs.existsSync(file) && !fs.existsSync(copy)) fs.copyFileSync(file, copy);
  } catch (e) {
    /* not important */
  }
}

// ---------- reading the text in pictures (only on this Mac; nothing is written to kDrive) ----------
const isPicture = (name) => /\.(png|jpe?g|webp|gif|bmp|tiff?|heic)$/i.test(String(name || ''));

function makeOcr() {
  if (ocr) {
    ocr.cancel();
    ocr.store.flush();
    ocr.close().catch(() => {});
  }
  if (!lib) {
    ocr = null;
    return;
  }
  const me = lib;
  const tessDir = path.join(userDir(), 'tessdata');
  ocr = new OcrManager({
    store: new OcrStore(path.join(userDir(), `ocr-${config.driveId || 'google'}.json`)).load(),
    getImage: async (id) => {
      const f = me.fileInfo(Number(id));
      const img = await src.image('preview', Number(id), (f && f.modified) || 0);
      // a dark chart is turned around first: white letters on black are hard to read
      try {
        const im = nativeImage.createFromBuffer(img.buffer);
        const px = im.toBitmap();
        if (!isDark(px)) return img.buffer;
        const size = im.getSize();
        return nativeImage.createFromBitmap(invert(px), { width: size.width, height: size.height }).toPNG();
      } catch (e) {
        return img.buffer;
      }
    },
    // never slow the window down: wait while it is loading pictures
    isBusy: () => imgBusy > 0 || Date.now() - lastImg < 1200,
    getThemes: () => (store ? store.data.themes : []),
    onUpdate: (p) => win && !win.isDestroyed() && win.webContents.send('ocr:update', p),
    makeEngine: async () => {
      let why = '';
      const fast = await CliEngine.detect(); // native Tesseract: much faster than the built-in one
      if (fast) return fast;
      if (JsEngine.available()) {
        const e = new JsEngine(tessDir);
        try {
          await e._init();
          return e;
        } catch (err) {
          why = err.message;
          await e.close().catch(() => {});
        }
      }
      throw new Error('The text reader could not start' + (why ? ' (' + why + ')' : '') + '. It needs the internet once to load the Persian language file.');
    },
  });
}

let imgBusy = 0; // pictures the window is loading right now
let lastImg = 0;
let ocrTimer = null;
// the dictionary or the themes changed: suggestions are recalculated from the text already read
function ocrRecompute() {
  if (!ocr) return;
  clearTimeout(ocrTimer);
  ocrTimer = setTimeout(() => {
    if (ocr && win && !win.isDestroyed()) win.webContents.send('ocr:update', { status: ocr.status(), sugg: ocr.allSuggestions(), replace: true });
  }, 300);
}

// another computer's changes arrived with a save or a check: let the screen show them
function themesChanged() {
  if (win && !win.isDestroyed()) win.webContents.send('themes:changed');
}

// say it openly if the themes file on this Mac was damaged
function tellIfDamaged() {
  const d = store && store.damaged;
  if (!d || d.told) return;
  d.told = true;
  dialog.showMessageBox(win, {
    type: 'warning',
    message: 'Your themes file on this Mac was damaged.',
    detail: (d.restored ? `SmarTag restored ${d.restored}. ` : 'No backup could be read. ') +
      `The damaged file was kept here:\n${d.kept}\n\nNewer changes are taken from your drive when it is reachable.`,
  });
}

// Restart the library after folders changed: finish pending saves of the old one first,
// and stop its background preview loading, so nothing old runs next to the new one.
async function restartLibrary() {
  if (sync) await sync.flush();
  prefetchGen++;
  return startLibrary();
}

// Google Drive as the library (e.g. if kDrive is not available). Same themes and notes:
// files are matched by session folder + file name. Changes stay on this Mac and are
// uploaded to kDrive the next time you switch back.
function startGoogleLibrary() {
  const g = googleClient({ forLibrary: true });
  const groots = config.groots || [];
  if (!g || !g.tokens || !groots.length) {
    lib = null;
    src = null;
    return false;
  }
  const ktoken = readToken();
  kd = ktoken && config.driveId ? makeClient(ktoken, config.driveId) : null; // still needed for the backup check
  src = g;
  store = new ThemeStore({ file: path.join(userDir(), `themes-${config.driveId || 'google'}.json`), backupDir: backupDir() }).load();
  const gs = makeGoogleSync();
  sync = gs ? new SyncSet(null, gs) : null;
  if (sync) sync.onMerged = themesChanged;
  store.onChange = sync ? () => sync.schedule() : null; // without Google sync: stays on this Mac until kDrive is used again
  store.onWrite = scheduleAutoBackup;
  const roots = groots.map((r) => {
    const id = numId(r.gid);
    g.idmap.set(id, { gid: r.gid });
    return { id, gid: r.gid, name: lastPart(r.path), path: r.path };
  });
  lib = new Library({ kd: g, store, roots, matchByName: true, indexFile: path.join(userDir(), 'index-google.json') });
  lib.load();
  copyBeforeUpgrade(path.join(userDir(), `themes-${config.driveId || 'google'}.json`));
  makeOcr();
  return true;
}

// ---------- Google Drive (read-only: backup check and library) ----------

function encStr(v) {
  if (v === undefined || v === null) return null;
  const t = typeof v === 'string' ? v : JSON.stringify(v);
  if (safeStorage.isEncryptionAvailable()) return { enc: safeStorage.encryptString(t).toString('base64') };
  return { plain: t };
}
function decStr(o) {
  if (!o) return null;
  try {
    return o.enc ? safeStorage.decryptString(Buffer.from(o.enc, 'base64')) : o.plain;
  } catch (e) {
    return null;
  }
}

function googleClient({ forLibrary = false } = {}) {
  const g = config.google || {};
  if (!g.clientId) return null;
  let tokens = null;
  try {
    tokens = JSON.parse(decStr(g.tokens) || 'null');
  } catch (e) {
    tokens = null;
  }
  return new GDrive({
    clientId: g.clientId,
    clientSecret: decStr(g.clientSecret) || '',
    tokens,
    onTokens: (t) => {
      config.google.tokens = encStr(t);
      saveConfig();
    },
    cacheDir: forLibrary ? path.join(userDir(), 'cache') : null,
    disk: forLibrary ? disk() : null,
    cacheLimitMB: config.cacheLimitMB || 500,
    resize: (buf, width) => {
      const im = nativeImage.createFromBuffer(buf);
      if (im.isEmpty()) return null;
      const sz = im.getSize();
      return (sz.width > width ? im.resize({ width, quality: 'good' }) : im).toJPEG(78);
    },
  });
}

// Optional: keep SmarTag's own themes file in Google Drive too (My Drive / SmarTag / _SmarTag-themes.json)
let gsyncStatus = null;
function sendGsync(st) {
  gsyncStatus = st;
  if (win && !win.isDestroyed()) win.webContents.send('gsync:status', st);
}
function makeGoogleSync() {
  if (!config.googleSync || !store) return null;
  const g = googleClient();
  if (!g || !g.canWrite()) {
    sendGsync({ state: 'error', text: 'Google Drive: sign in again to allow saving', at: Date.now() });
    return null;
  }
  return new RemoteSync({
    kd: g,
    store,
    folderId: null, // SmarTag's own folder in My Drive (made on first save)
    label: 'Google Drive',
    baseFile: path.join(userDir(), `syncbase-google-${config.driveId || 'google'}.json`),
    getFileInfo: () => (config.gthemesFile && config.gthemesFile.email === (config.google || {}).email ? config.gthemesFile : null),
    setFileInfo: (fi) => {
      config.gthemesFile = Object.assign({ email: (config.google || {}).email }, fi);
      saveConfig();
    },
    onStatus: sendGsync,
  });
}
// switch it on or off while the app runs
async function restartGoogleSync() {
  if (sync && sync.google) await sync.google.flush();
  const gs = makeGoogleSync();
  if (!gs) {
    if (!config.googleSync) sendGsync(null);
  }
  if (!store) return null;
  if (sync) sync.google = gs;
  else if (gs) sync = new SyncSet(null, gs);
  if (sync && !sync.list.length) sync = null;
  if (sync) {
    sync.onMerged = themesChanged;
    sync.link();
  }
  store.onChange = sync ? () => sync.schedule() : null;
  if (gs) {
    const r = await gs.start();
    if (r === 'downloaded' && sync.main) await sync.main.saveNow().catch(() => {});
  }
  return gs ? gs.status : gsyncStatus;
}

const resultFile = (id) => path.join(userDir(), `backup-check-${id}.json`);
function lastResult(id) {
  try {
    return JSON.parse(fs.readFileSync(resultFile(id), 'utf8'));
  } catch (e) {
    return null;
  }
}

// ---------- IPC ----------

function handle(name, fn) {
  ipcMain.handle(name, async (_e, arg) => {
    try {
      return { ok: true, data: await fn(arg) };
    } catch (err) {
      console.error(`[SmarTag] ${name} failed:`, err && err.stack ? err.stack : err); // visible in iTerm
      return { ok: false, error: err.message || String(err), status: err.status || 0 };
    }
  });
}

function needLib() {
  if (!lib) throw new Error('Not connected to kDrive yet.');
  return lib;
}

handle('setup:status', async () => ({
  source: config.source === 'google' ? 'google' : 'kdrive',
  groots: config.groots || [],
  configured: !!lib,
  hasToken: !!readToken(), // still signed in, even with no folder added
  driveId: config.driveId || null,
  driveName: config.driveName || '',
  rootId: config.roots[0] ? config.roots[0].id : null,
  rootPath: config.roots[0] ? config.roots[0].path : '',
  roots: config.roots,
  cacheLimitMB: config.cacheLimitMB || 500,
  prefetch: config.prefetch !== false,
  secureToken: safeStorage.isEncryptionAvailable(),
}));

handle('setup:connect', async ({ token }) => {
  const t = (token || '').trim() || readToken();
  if (!t) throw new Error('Paste your API token first.');
  const probe = makeClient(t, null);
  let drives = [];
  try {
    drives = await probe.listDrives();
  } catch (e) {
    if (e.status === 401 || e.status === 403) throw new Error('kDrive refused this token. Check that it has the "drive" scope.');
    throw e;
  }
  pendingToken = t;
  return { drives };
});

handle('setup:checkDrive', async ({ driveId }) => {
  const probe = makeClient(pendingToken || readToken(), Number(driveId));
  return probe.getDrive();
});

handle('setup:browse', async ({ driveId, folderId }) => {
  const probe = makeClient(pendingToken || readToken(), Number(driveId));
  const kids = await probe.listChildren(folderId);
  const dirs = kids.filter((k) => k.type === 'dir');
  dirs.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  return { dirs: dirs.map((d) => ({ id: d.id, name: d.name })), images: kids.filter(KDrive.isMedia).length };
});

handle('setup:save', async ({ driveId, driveName, rootId, rootPath, mode }) => {
  const token = pendingToken || readToken();
  if (!token) throw new Error('Missing token.');
  if (sync) await sync.flush();
  prefetchGen++;
  config.token = encryptToken(token);
  const sameDrive = Number(driveId) === Number(config.driveId);
  config.driveId = Number(driveId);
  config.driveName = driveName || '';
  const root = { id: Number(rootId), path: rootPath || '' };
  if (mode === 'add' && sameDrive) {
    if (!config.roots.some((r) => r.id === root.id)) config.roots.push(root);
  } else {
    config.roots = [root];
  }
  delete config.rootId;
  delete config.rootPath;
  saveConfig();
  pendingToken = null;
  startLibrary();
  return true;
});

// Pick a folder in Finder (e.g. inside the kDrive desktop-sync folder). SmarTag then uses the SAME folder
// in kDrive — same files, same kDrive IDs, so tags stay intact — and nothing is read from the Mac.
handle('roots:addFromMac', async () => {
  if (!kd) throw new Error('“On my Mac” finds the same folder in kDrive, so connect kDrive first (Accounts tab). To use the Google Drive copy, choose “In Google Drive”.');
  const home = app.getPath('home');
  const guess = [path.join(home, 'kDrive'), path.join(home, 'Library', 'CloudStorage')].find((p) => fs.existsSync(p)) || home;
  const r = await dialog.showOpenDialog(win, {
    title: 'Choose folders synced with kDrive (⌘-click to pick several)',
    defaultPath: guess,
    properties: ['openDirectory', 'multiSelections'],
  });
  if (r.canceled || !r.filePaths.length) return null;
  const added = [];
  const failed = [];
  for (const p of r.filePaths) {
    try {
      const found = await kd.findFolderForLocalPath(p);
      const have = config.roots.find((x) => x.id === Number(found.id));
      if (have) have.mac = p; // same kDrive folder: just remember it was also picked on the Mac
      else config.roots.push({ id: Number(found.id), path: found.path, mac: p }); // mac = where you picked it; files are still read from kDrive
      added.push(found);
    } catch (e) {
      failed.push({ path: p, error: e.message });
    }
  }
  saveConfig();
  await restartLibrary();
  return { added, failed };
});

// several kDrive folders at once (picked with checkboxes)
handle('roots:addMany', async ({ items }) => {
  for (const it of items || []) {
    if (!config.roots.some((x) => x.id === Number(it.id))) config.roots.push({ id: Number(it.id), path: it.path || '' });
  }
  saveConfig();
  await restartLibrary();
  return true;
});

handle('roots:remove', async ({ id }) => {
  config.roots = config.roots.filter((r) => r.id !== Number(id));
  saveConfig();
  if (!config.roots.length) forgetIndex(); // nothing left to show: drop the stored file list
  await restartLibrary();
  return true;
});

handle('setup:logout', async () => {
  if (sync) await sync.flush();
  prefetchGen++;
  // automatic backup, Google sign-in and the other settings stay
  for (const k of ['token', 'driveId', 'driveName', 'rootId', 'rootPath', 'source']) delete config[k];
  config.roots = [];
  saveConfig();
  kd = null;
  lib = null;
  store = null; // the themes stay on this Mac and in kDrive
  sync = null;
  return true;
});

handle('lib:load', async () => {
  const snap = needLib().snapshot();
  tellIfDamaged();
  return snap;
});

handle('sync:start', async () => {
  needLib();
  if (!sync) return { result: 'none', snap: lib.snapshot(), status: { state: 'pending', text: 'Google Drive mode — saved on this Mac' } };
  const result = await sync.start();
  const status = sync.main ? sync.main.status : { state: 'pending', text: 'Google Drive mode — saved on this Mac' };
  return { result, snap: lib.snapshot(), status, gstatus: gsyncStatus };
});
handle('sync:status', async () => (sync && sync.main ? sync.main.status : null));
handle('sync:now', async () => {
  if (!sync || !sync.main) return null;
  await sync.main.saveNow().catch(() => {});
  return sync.main.status;
});

// Load sharp grid pictures for every session in the background, one at a time,
// so opening any session later is instant. Stops when a newer refresh starts.
async function prefetchAll(firstSessionId) {
  if (config.prefetch === false || !lib || !src) return;
  const gen = ++prefetchGen;
  const snap = lib.data;
  const order = snap.sessions.map((s) => s.id).reverse();
  if (firstSessionId) order.sort((a, b) => (a === firstSessionId ? -1 : b === firstSessionId ? 1 : 0));
  for (const sid of order) {
    for (const f of snap.files[sid] || []) {
      if (gen !== prefetchGen || !src) return;
      try {
        const imgKind = src === kd && f.kind === 'video' ? 'thumb' : 'grid';
        await src.image(imgKind, f.id, f.modified || 0, { priority: 'idle' });
      } catch (e) {
        if (e.status === 0) return; // offline
      }
    }
  }
}

// A folder you added can be renamed on kDrive (e.g. "(1-30)" -> "(1-33)"). The name was only saved when the folder
// was added, so look it up again on every refresh. Read-only on kDrive; only SmarTag's own settings change.
async function syncRootNames(mine) {
  if (config.source === 'google' || !kd || mine !== lib) return;
  let changed = false;
  for (const r of config.roots) {
    try {
      const info = await kd.getFile(r.id);
      const now = info && info.name;
      if (!now || now === lastPart(r.path)) continue;
      const parts = String(r.path || '').split(' / ');
      parts[parts.length - 1] = now;
      r.path = parts.join(' / ');
      const lr = mine.roots.find((x) => String(x.id) === String(r.id));
      if (lr) {
        lr.name = now;
        lr.path = r.path;
      }
      changed = true;
    } catch (e) {
      /* offline or folder gone: keep the old name */
    }
  }
  if (changed) saveConfig();
}

handle('lib:refresh', async ({ current } = {}) => {
  const mine = needLib();
  await syncRootNames(mine);
  const snap = await mine.refresh({
    onProgress: (p) => win && !win.isDestroyed() && win.webContents.send('lib:progress', p),
  });
  // folders were added/removed while this was reading: its result is outdated
  if (mine !== lib) return lib ? lib.snapshot() : snap;
  prefetchAll(current).catch(() => {});
  return snap;
});

handle('prefetch:set', async ({ on }) => {
  config.prefetch = !!on;
  saveConfig();
  if (on) prefetchAll().catch(() => {});
  else prefetchGen++;
  return config.prefetch;
});

handle('lib:refreshSession', async ({ id }) => {
  const mine = needLib();
  const snap = await mine.refreshSession(id);
  return mine !== lib && lib ? lib.snapshot() : snap;
});

handle('theme:set', async ({ categoryId, fileIds, on }) => needLib().setTheme(categoryId, fileIds, on));
handle('star:set', async ({ fileIds, on }) => needLib().setStar(fileIds, on));
handle('star:session', async ({ id, on }) => needLib().setSessionStar(id, on));
handle('ask:set', async ({ fileIds, on }) => needLib().setAsk(fileIds, on));
handle('note:set', async ({ fileId, text }) => needLib().setNote(fileId, text));
handle('link:add', async ({ fileId, toId, label }) => needLib().addLink(fileId, toId, label));
handle('link:remove', async ({ fileId, toId }) => needLib().removeLink(fileId, toId));
handle('att:remove', async ({ fileId, index }) => needLib().removeAtt(fileId, index));
handle('att:addCopy', async ({ fileId, name, label, rect, copy }) => {
  let jpegUrl = copy ? String(copy) : '';
  if (!jpegUrl && rect && win && !win.isDestroyed()) {
    const r = {
      x: Math.max(0, Math.round(Number(rect.x) || 0)),
      y: Math.max(0, Math.round(Number(rect.y) || 0)),
      width: Math.max(1, Math.round(Number(rect.width) || 1)),
      height: Math.max(1, Math.round(Number(rect.height) || 1)),
    };
    const img = await win.webContents.capturePage(r);
    if (img.isEmpty()) throw new Error('Could not capture video frame.');
    const sz = img.getSize();
    const small = sz.width > 640 ? img.resize({ width: 640, quality: 'good' }) : img;
    jpegUrl = 'data:image/jpeg;base64,' + small.toJPEG(80).toString('base64');
  }
  if (!jpegUrl || !jpegUrl.startsWith('data:image/')) throw new Error('Invalid snapshot image.');
  return needLib().addAtt(fileId, { name: String(name || 'snapshot.jpg').slice(0, 80), label: String(label || '').slice(0, 120), copy: jpegUrl });
});
// a picture from this Mac: remember where it is, or keep a small copy (inside the themes file only)
handle('att:add', async ({ fileId, mode }) => {
  const r = await dialog.showOpenDialog(win, { title: 'Pick a picture from this Mac', properties: ['openFile'], filters: [{ name: 'Pictures', extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'heic', 'bmp'] }] });
  if (r.canceled || !r.filePaths.length) return null;
  const file = r.filePaths[0];
  const att = { name: path.basename(file), label: '' };
  if (mode === 'copy') {
    const im = nativeImage.createFromPath(file);
    if (im.isEmpty()) throw new Error('That picture could not be read');
    const sz = im.getSize();
    const small = sz.width > 600 ? im.resize({ width: 600, quality: 'good' }) : im;
    att.copy = 'data:image/jpeg;base64,' + small.toJPEG(80).toString('base64');
  } else att.path = file;
  return needLib().addAtt(fileId, att);
});
handle('local:image', async ({ path: p, max }) => {
  try {
    const im = nativeImage.createFromPath(String(p || ''));
    if (im.isEmpty()) return null;
    const w = Math.min(Number(max) || 160, 2000);
    const sz = im.getSize();
    return 'data:image/jpeg;base64,' + (sz.width > w ? im.resize({ width: w, quality: 'good' }) : im).toJPEG(82).toString('base64');
  } catch (e) {
    return null;
  }
});
handle('take:set', async ({ fileId, text }) => needLib().setTake(fileId, text));
handle('session:note', async ({ id, text }) => needLib().setSessionNote(id, text));
handle('session:summary', async ({ id, summary }) => needLib().setSessionSummary(id, summary));
// the window is closing with a note still being typed: save it right away (synchronous)
ipcMain.on('note:setNow', (e, { fileId, text, session, take, summary }) => {
  try {
    if (lib && summary) lib.setSessionSummary(fileId, summary);
    else if (lib && session) lib.setSessionNote(fileId, text);
    else if (lib && take) lib.setTake(fileId, text);
    else if (lib) lib.setNote(fileId, text);
    e.returnValue = true;
  } catch (err) {
    console.error('[SmarTag] note:setNow', err);
    e.returnValue = false;
  }
});
handle('theme:create', async ({ name, color }) => {
  const r = needLib().createTheme(name, color);
  ocrRecompute();
  return r;
});
handle('palette:set', async (p) => needLib().setPalette(p));
handle('theme:update', async ({ id, name, color }) => {
  const r = needLib().updateTheme(id, { name, color });
  if (name) ocrRecompute();
  return r;
});
handle('theme:nospell', async ({ id, off }) => {
  const r = needLib().updateTheme(Number(id), { noSpell: !!off });
  ocrRecompute();
  return r;
});
handle('theme:words', async ({ id, words }) => {
  const r = needLib().updateTheme(id, { words });
  ocrRecompute();
  return r;
});
handle('theme:delete', async ({ id }) => {
  const r = needLib().deleteTheme(id);
  ocrRecompute();
  return r;
});
// ----- reading text in pictures -----
const ocrSugg = (list) => list.map((h) => ({ themeId: h.themeId, hits: h.hits }));
handle('ocr:state', async () => ({ on: !!config.ocrOn, status: ocr ? ocr.status() : null, sugg: ocr ? ocr.allSuggestions() : {} }));
handle('ocr:toggle', async ({ on }) => {
  config.ocrOn = !!on;
  saveConfig();
  if (!config.ocrOn && ocr) ocr.cancel(); // switched off: stop reading and give the Mac back to you
  return { on: config.ocrOn };
});
handle('ocr:enqueue', async ({ ids, first }) => {
  if (!ocr) throw new Error('Not connected yet.');
  const ok = (Array.isArray(ids) ? ids : []).filter((id) => {
    const f = lib && lib.fileInfo(Number(id));
    return f && isPicture(f.name);
  });
  ocr.enqueue(ok, !!first);
  return ocr.status();
});
handle('ocr:readAll', async () => {
  if (!ocr || !lib) throw new Error('Not connected yet.');
  const ids = [];
  for (const list of Object.values(lib.data.files)) for (const f of list) if (isPicture(f.name)) ids.push(f.id);
  ocr.enqueue(ids, false);
  return ocr.status();
});
handle('ocr:cancel', async () => {
  if (ocr) ocr.cancel();
  return ocr ? ocr.status() : null;
});
handle('ocr:info', async ({ id }) => {
  if (!ocr) return { text: '', words: [], sugg: [] };
  return { text: ocr.store.text(id), words: ocr.candidates(id, 30), sugg: ocrSugg(ocr.suggest(id)) };
});
handle('ocr:dismiss', async ({ id, themeId }) => {
  if (!ocr) return [];
  ocr.store.dismiss(id, themeId);
  return ocrSugg(ocr.suggest(id));
});
handle('ocr:spellings', async () => Object.fromEntries((store ? store.data.themes : []).map((t) => [t.id, persianSpelling(t.name)]).filter((x) => x[1])));
handle('ocr:search', async ({ q }) => (ocr ? ocr.search(q).map(Number) : []));
handle('ocr:clear', async () => {
  if (ocr) {
    ocr.cancel();
    ocr.store.clear();
  }
  ocrRecompute();
  return ocr ? ocr.status() : null;
});
handle('ocr:test', async ({ id }) => {
  if (!ocr) throw new Error('Not connected yet.');
  const text = await ocr.readNow(id);
  return { text, engine: ocr.status().engine };
});


handle('cache:info', async () => ({ bytes: await disk().size(), limitMB: config.cacheLimitMB || 500, prefetch: config.prefetch !== false }));
handle('cache:clear', async () => {
  await disk().clear();
  return true;
});
handle('cache:setLimit', async ({ mb }) => {
  config.cacheLimitMB = Math.max(50, Math.min(5000, Number(mb) || 500));
  saveConfig();
  disk().setLimitMB(config.cacheLimitMB);
  await disk().prune();
  return config.cacheLimitMB;
});

handle('backup:export', async () => {
  if (!store) throw new Error('Not connected yet.');
  const day = new Date().toISOString().slice(0, 10);
  const r = await dialog.showSaveDialog(win, {
    title: 'Export tags & notes (SmarTag JSON)',
    defaultPath: path.join(app.getPath('documents'), `SmarTag tags ${day}.json`),
    filters: [{ name: 'SmarTag JSON', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePath) return null;
  fs.writeFileSync(r.filePath, store.exportJson());
  return r.filePath;
});

handle('export:report', async ({ format }) => {
  if (!lib || !store) throw new Error('Not connected yet.');
  const snap = lib.snapshot(); // themes + notes already matched to each file, as shown in the window
  const roots = config.source === 'google' ? (config.groots || []).map((r) => ({ id: numId(r.gid), path: r.path })) : config.roots;
  const rows = report.buildRows({ sessions: lib.data.sessions, files: snap.files, roots, store });
  if (!rows.length) throw new Error('Nothing is tagged or noted yet.');
  const day = new Date().toISOString().slice(0, 10);
  const out = await saveDocument(format, `SmarTag export ${day}`, 'Export your tags and notes', {
    html: () => report.toHtml(rows, { themes: store.themes }),
    docx: () => docs.makeDocx(report.toSpec(rows, { themes: store.themes })),
    csv: () => report.toCsv(rows),
  });
  return out;
});

// Asks where to save, then writes a PDF (printed from HTML), a Word file or a CSV file.
const FORMATS = {
  pdf: { name: 'PDF', ext: 'pdf' },
  docx: { name: 'Word', ext: 'docx' },
  csv: { name: 'Excel / Numbers (CSV)', ext: 'csv' },
};
async function saveDocument(format, baseName, title, make) {
  const f = FORMATS[format] || FORMATS.pdf;
  const r = await dialog.showSaveDialog(win, {
    title,
    defaultPath: path.join(app.getPath('documents'), `${baseName}.${f.ext}`),
    filters: [{ name: f.name, extensions: [f.ext] }],
  });
  if (r.canceled || !r.filePath) return null;
  if (format === 'csv') {
    fs.writeFileSync(r.filePath, make.csv(), 'utf8');
  } else if (format === 'docx') {
    fs.writeFileSync(r.filePath, await make.docx());
  } else {
    const tmp = path.join(app.getPath('temp'), `smartag-export-${Date.now()}.html`);
    fs.writeFileSync(tmp, make.html(), 'utf8');
    const pw = new BrowserWindow({ show: false, webPreferences: { javascript: false, sandbox: true } });
    try {
      await pw.loadFile(tmp);
      const pdf = await pw.webContents.printToPDF({ pageSize: 'A4', printBackground: true, margins: { marginType: 'default' } });
      fs.writeFileSync(r.filePath, pdf);
    } finally {
      pw.destroy();
      fs.unlink(tmp, () => {});
    }
  }
  return r.filePath;
}

handle('google:status', async () => {
  const g = config.google || {};
  return {
    hasClient: !!g.clientId,
    clientId: g.clientId || '',
    connected: !!(g.tokens && googleClient() && googleClient().tokens),
    email: g.email || '',
    canWrite: !!(googleClient() && googleClient().canWrite()),
    syncOn: !!config.googleSync,
    syncStatus: gsyncStatus,
    pairs: (config.pairs || []).map((p) => {
      const r = lastResult(p.id);
      return Object.assign({}, p, { last: r ? { at: r.at, counts: r.counts } : null });
    }),
  };
});

handle('google:setClient', async ({ clientId, clientSecret }) => {
  clientId = String(clientId || '').trim();
  if (!/\.apps\.googleusercontent\.com$/.test(clientId)) throw new Error('That does not look like a Google client ID (it ends with .apps.googleusercontent.com).');
  config.google = { clientId, clientSecret: encStr(String(clientSecret || '').trim()), tokens: null, email: '' };
  saveConfig();
  return true;
});

handle('google:login', async () => {
  const g = googleClient();
  if (!g) throw new Error('Add your Google client ID first.');
  const me = await g.login((url) => shell.openExternal(url));
  config.google.email = me.email || '';
  saveConfig();
  if (win && !win.isDestroyed()) win.focus();
  return me;
});

handle('google:sync', async ({ on }) => {
  if (on) {
    let g = googleClient();
    if (!g) throw new Error('Connect Google Drive first (Settings → Backup check).');
    if (!g.canWrite()) {
      const me = await g.login((url) => shell.openExternal(url), { write: true });
      config.google.email = me.email || config.google.email || '';
      if (win && !win.isDestroyed()) win.focus();
      g = googleClient();
      if (!g.canWrite()) throw new Error('Google did not give the permission to save the themes file. Tick the box on Google’s page and try again.');
    }
  }
  config.googleSync = !!on;
  saveConfig();
  return restartGoogleSync();
});

handle('google:syncNow', async () => {
  if (!sync || !sync.google) return gsyncStatus;
  await sync.google.saveNow().catch(() => {});
  return sync.google.status;
});

handle('google:logout', async () => {
  if (config.google) {
    if (config.googleSync) {
      config.googleSync = false;
      await restartGoogleSync().catch(() => {});
    }
    config.google.tokens = null;
    config.google.email = '';
    saveConfig();
  }
  return true;
});

handle('google:forget', async () => {
  if (config.googleSync) {
    config.googleSync = false;
    await restartGoogleSync().catch(() => {});
  }
  delete config.google;
  saveConfig();
  return true;
});

handle('google:findFolder', async ({ name }) => {
  const g = googleClient();
  if (!g) throw new Error('Not connected to Google Drive.');
  return g.findFolders(name);
});

handle('google:browse', async ({ folderId }) => {
  const g = googleClient();
  if (!g) throw new Error('Not connected to Google Drive.');
  const dirs = await g.listChildren(folderId || 'root', { onlyDirs: true });
  return { dirs: dirs.map((d) => ({ id: d.gid, name: d.name })) }; // Google's real folder ID
});

handle('source:set', async ({ source }) => {
  if (sync) await sync.flush();
  if (source === 'google') {
    const g = googleClient();
    if (g && g.tokens) await repairGoogleIds(g).catch(() => {});
  }
  prefetchGen++;
  config.source = source === 'google' ? 'google' : 'kdrive';
  saveConfig();
  const ok = startLibrary();
  return { ok };
});

handle('groots:add', async ({ gid, path: p }) => {
  config.groots = config.groots || [];
  if (!config.groots.some((r) => r.gid === gid)) config.groots.push({ gid, path: p });
  saveConfig();
  if (config.source === 'google') await restartLibrary();
  return true;
});

handle('groots:remove', async ({ gid }) => {
  config.groots = (config.groots || []).filter((r) => r.gid !== gid);
  saveConfig();
  if (config.source === 'google') await restartLibrary();
  return true;
});

handle('pairs:add', async ({ kId, kPath, gId, gPath }) => {
  config.pairs = config.pairs || [];
  const id = 'p' + Date.now();
  config.pairs.push({ id, kId: Number(kId), kPath, gId, gPath });
  saveConfig();
  return id;
});

handle('pairs:remove', async ({ id }) => {
  config.pairs = (config.pairs || []).filter((p) => p.id !== id);
  saveConfig();
  fs.unlink(resultFile(id), () => {});
  return true;
});

// Version 0.5.0 saved app-internal numbers instead of Google folder IDs when you browsed.
// Find such folders again by their path ("My Drive / A / B").
const looksBroken = (gid) => /^-?\d+$/.test(String(gid));
const resolveGooglePath = (g, gPath) => g.resolvePath(gPath);
async function repairGoogleIds(g) {
  let changed = false;
  for (const p of config.pairs || []) {
    if (looksBroken(p.gId)) {
      p.gId = await resolveGooglePath(g, p.gPath);
      changed = true;
    }
  }
  for (const r of config.groots || []) {
    if (looksBroken(r.gid)) {
      try {
        r.gid = await resolveGooglePath(g, r.path);
        changed = true;
      } catch (e) {
        /* leave it; shown when used */
      }
    }
  }
  if (changed) saveConfig();
}

handle('compare:run', async ({ id }) => {
  const pair = (config.pairs || []).find((p) => p.id === id);
  if (!pair) throw new Error('Pair not found.');
  // the backup check always needs kDrive, whatever the library source is
  let kdc = kd;
  if (!kdc) {
    const t = readToken();
    if (t && config.driveId) kdc = makeClient(t, config.driveId);
  }
  if (!kdc) throw new Error('Not connected to kDrive — connect it in Settings first.');
  const g = googleClient();
  if (!g || !g.tokens) throw new Error('Sign in to Google Drive first.');
  await repairGoogleIds(g);
  const send = (p) => win && !win.isDestroyed() && win.webContents.send('compare:progress', p);
  send({ side: 'kDrive', folder: pair.kPath });
  const k = await compare.walkKDrive(kdc, pair.kId, (f) => send({ side: 'kDrive', folder: f }));
  send({ side: 'Google Drive', folder: pair.gPath });
  const gt = await g.walk(pair.gId, (f) => send({ side: 'Google Drive', folder: f }));
  const r = compare.compareTrees(k, gt);
  fs.writeFileSync(resultFile(id), JSON.stringify(r));
  send({ done: true });
  return r;
});

handle('compare:result', async ({ id }) => lastResult(id));

handle('compare:export', async ({ id, format }) => {
  const pair = (config.pairs || []).find((p) => p.id === id);
  const r = lastResult(id);
  if (!pair || !r) throw new Error('Run the check first.');
  const spec = compare.toSpec(pair, r);
  const day = new Date(r.at).toISOString().slice(0, 10);
  return saveDocument(format, `SmarTag backup check ${day}`, 'Export the backup check', {
    html: () => docs.makeHtml(spec),
    docx: () => docs.makeDocx(spec),
    csv: () => docs.makeCsv(spec),
  });
});

handle('backup:import', async ({ from } = {}) => {
  if (!store) throw new Error('Not connected yet.');
  const r = await dialog.showOpenDialog(win, {
    title: 'Import tags & notes (SmarTag JSON)',
    defaultPath: from === 'backups' ? backupDir() : app.getPath('documents'),
    properties: ['openFile'],
    filters: [{ name: 'SmarTag JSON', extensions: ['json'] }],
  });
  if (r.canceled || !r.filePaths.length) return null;
  const text = fs.readFileSync(r.filePaths[0], 'utf8');
  let info;
  try {
    info = ThemeStore.describe(text);
  } catch (e) {
    throw new Error('This is not a SmarTag JSON file (' + e.message + ')');
  }
  const when = info.updatedAt ? new Date(info.updatedAt).toLocaleString() : 'unknown date';
  const ok = await dialog.showMessageBox(win, {
    type: 'question',
    buttons: ['Add to my tags', 'Replace everything', 'Cancel'],
    defaultId: 0,
    cancelId: 2,
    message: `Import ${path.basename(r.filePaths[0])}?`,
    detail:
      `This file: ${info.themes} themes · ${info.tagged} tagged pictures/videos · ${info.notes} notes · last change ${when}.\n\n` +
      'Add to my tags: keeps everything you have and adds what is in the file (same theme names are joined, nothing is removed).\n' +
      'Replace everything: your tags and notes become exactly the file.\n\n' +
      'Either way a copy of your current state is saved first. Pictures and kDrive tags are never touched.',
  });
  if (ok.response === 2) return null;
  let result;
  if (ok.response === 0) result = Object.assign({ mode: 'merge' }, store.mergeJson(text));
  else {
    store.importJson(text);
    result = { mode: 'replace', themes: info.themes, files: info.tagged };
  }
  // files that got new ids (re-uploaded, other drive) are found again by folder + file name
  result.relinked = lib && !lib.matchByName ? lib.relink() : 0;
  return { snap: lib.snapshot(), result };
});

handle('tags:reconnect', async ({ apply }) => {
  if (!lib || !store) throw new Error('Not connected yet.');
  const r = lib.reconnect(!!apply);
  const cut = (l) => l.slice(0, 60);
  return { report: Object.assign({}, r, { unclear: cut(r.unclear), missing: cut(r.missing), unclearN: r.unclear.length, missingN: r.missing.length }), snap: lib.snapshot() };
});

// ----- automatic copy of your tags outside kDrive (a folder you choose: iCloud, disk, ...) -----
let autoTimer = null;
let autoInfo = { last: 0, error: '' };
function writeAutoBackup() {
  if (!store || !config.autoBackupDir) return;
  try {
    fs.mkdirSync(config.autoBackupDir, { recursive: true });
    const json = store.exportJson();
    fs.writeFileSync(path.join(config.autoBackupDir, 'SmarTag-tags-latest.json'), json);
    const dated = path.join(config.autoBackupDir, `SmarTag-tags-${new Date().toISOString().slice(0, 10)}.json`);
    if (!fs.existsSync(dated)) fs.writeFileSync(dated, json);
    const old = fs.readdirSync(config.autoBackupDir).filter((n) => /^SmarTag-tags-\d{4}-\d\d-\d\d\.json$/.test(n)).sort();
    while (old.length > 30) fs.unlinkSync(path.join(config.autoBackupDir, old.shift()));
    autoInfo = { last: Date.now(), error: '' };
  } catch (e) {
    autoInfo = { last: autoInfo.last, error: e.message };
  }
}
function scheduleAutoBackup() {
  if (!config.autoBackupDir) return;
  clearTimeout(autoTimer);
  autoTimer = setTimeout(writeAutoBackup, 2000);
}
const autoState = () => ({ dir: config.autoBackupDir || '', last: autoInfo.last, error: autoInfo.error });
handle('autobackup:get', async () => autoState());
handle('autobackup:choose', async () => {
  const r = await dialog.showOpenDialog(win, { title: 'Folder for the automatic copy of your tags', properties: ['openDirectory', 'createDirectory'] });
  if (r.canceled || !r.filePaths.length) return autoState();
  config.autoBackupDir = r.filePaths[0];
  saveConfig();
  writeAutoBackup();
  return autoState();
});
handle('autobackup:off', async () => {
  delete config.autoBackupDir;
  saveConfig();
  return autoState();
});

handle('backup:open', async () => {
  fs.mkdirSync(backupDir(), { recursive: true });
  await shell.openPath(backupDir());
  return true;
});

handle('app:openWeb', async () => {
  await shell.openExternal('https://ksuite.infomaniak.com/kdrive');
  return true;
});

// ---------- window ----------

function createWindow() {
  win = new BrowserWindow({
    width: 1440,
    height: 920,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#131416',
    title: 'SmarTag',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  win.loadFile(path.join(__dirname, '..', 'renderer', 'index.html'));
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
}

// The app used to be called "Session Library": bring its settings, token and themes over once.
function migrateOldName() {
  try {
    const oldDir = path.join(app.getPath('appData'), 'Session Library');
    if (!fs.existsSync(oldDir) || fs.existsSync(configFile())) return;
    fs.mkdirSync(userDir(), { recursive: true });
    for (const n of fs.readdirSync(oldDir)) {
      if (n === 'config.json' || /^themes-.*\.json$/.test(n) || /^index-.*\.json$/.test(n) || n === 'Backups') {
        fs.cpSync(path.join(oldDir, n), path.join(userDir(), n), { recursive: true });
      }
    }
    const cfg = JSON.parse(fs.readFileSync(configFile(), 'utf8'));
    delete cfg.token; // encrypted for the old app name: paste the token once more
    fs.writeFileSync(configFile(), JSON.stringify(cfg, null, 2));
  } catch (e) {
    /* start fresh */
  }
}

app.whenReady().then(() => {
  migrateOldName();
  if (process.platform === 'darwin' && app.dock) {
    try {
      app.dock.setIcon(path.join(__dirname, '..', '..', 'build', 'icon.png'));
    } catch (e) {
      /* packaged app uses its own icon */
    }
  }
  loadConfig();
  try {
    startLibrary();
  } catch (e) {
    kd = null;
    lib = null;
  }

  // kimg://thumb/<fileId>?v=<modified>   kimg://preview/<fileId>?v=<modified>
  protocol.handle('kimg', async (request) => {
    imgBusy++;
    try {
      if (!src) throw new Error('offline');
      const u = new URL(request.url);
      const kind = ['preview', 'grid', 'thumb'].includes(u.hostname) ? u.hostname : 'thumb';
      const id = parseInt(u.pathname.replace(/\//g, ''), 10);
      const v = u.searchParams.get('v') || 0;
      let img;
      const info = lib && lib.fileInfo ? lib.fileInfo(id) : null;
      const reqKind = kind === 'grid' && src === kd && info && info.kind === 'video' ? 'thumb' : kind;
      try {
        img = await src.image(reqKind, id, v);
      } catch (e) {
        if (reqKind === 'grid' && src === kd) img = await kd.image('thumb', id, v); // no preview for this file: use kDrive's thumbnail
        else throw e;
      }
      return new Response(img.buffer, { headers: { 'content-type': img.type, 'cache-control': 'max-age=86400' } });
    } catch (e) {
      return new Response('', { status: 404 });
    } finally {
      imgBusy--;
      lastImg = Date.now();
    }
  });

  // kvid://v/<fileId>?t=<video mime>  — streams a video from kDrive for the player (GET only)
  protocol.handle('kvid', async (request) => {
    try {
      if (!src) throw new Error('offline');
      const u = new URL(request.url);
      const id = parseInt(u.pathname.replace(/\//g, ''), 10); // negative = Google Drive file
      const res = await src.streamVideo(id, request.headers.get('range'));
      const headers = new Headers();
      for (const h of ['content-length', 'content-range', 'accept-ranges']) {
        const v = res.headers.get(h);
        if (v) headers.set(h, v);
      }
      const t = res.headers.get('content-type') || '';
      headers.set('content-type', t.startsWith('video/') && t !== 'video/quicktime' ? t : u.searchParams.get('t') || 'video/mp4');
      if (!headers.has('accept-ranges')) headers.set('accept-ranges', 'bytes');
      return new Response(res.body, { status: res.status, headers });
    } catch (e) {
      return new Response('', { status: 404 });
    }
  });

  createWindow();
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

// Save themes to kDrive before quitting (they are always safe on this Mac anyway).
app.on('before-quit', (e) => {
  if (ocr) ocr.store.flush();
  if (quitting || !sync || !(sync.dirty || sync.timer || sync.saving)) return;
  e.preventDefault();
  quitting = true;
  const done = () => app.quit();
  Promise.race([sync.flush(), new Promise((r) => setTimeout(r, 8000))]).then(done, done);
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
