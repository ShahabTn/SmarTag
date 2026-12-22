// The only bridge between the window and the main process.
const { contextBridge, ipcRenderer } = require('electron');

async function call(channel, arg) {
  const r = await ipcRenderer.invoke(channel, arg);
  if (!r.ok) {
    const err = new Error(r.error);
    err.status = r.status;
    throw err;
  }
  return r.data;
}

contextBridge.exposeInMainWorld('api', {
  status: () => call('setup:status'),
  connect: (token) => call('setup:connect', { token }),
  checkDrive: (driveId) => call('setup:checkDrive', { driveId }),
  browse: (driveId, folderId) => call('setup:browse', { driveId, folderId }),
  saveSetup: (s) => call('setup:save', s),
  logout: () => call('setup:logout'),

  load: () => call('lib:load'),
  refresh: (full, current) => call('lib:refresh', { full, current }),
  syncStart: () => call('sync:start'),
  syncStatus: () => call('sync:status'),
  syncNow: () => call('sync:now'),
  googleSync: (on) => call('google:sync', { on }),
  googleSyncNow: () => call('google:syncNow'),
  setPrefetch: (on) => call('prefetch:set', { on }),
  refreshSession: (id) => call('lib:refreshSession', { id }),

  setTheme: (categoryId, fileIds, on) => call('theme:set', { categoryId, fileIds, on }),
  setStar: (fileIds, on) => call('star:set', { fileIds, on }),
  setSessionStar: (id, on) => call('star:session', { id, on }),
  setAsk: (fileIds, on) => call('ask:set', { fileIds, on }),
  setNote: (fileId, text) => call('note:set', { fileId, text }),
  setNoteNow: (fileId, text) => ipcRenderer.sendSync('note:setNow', { fileId, text }),
  addLink: (fileId, toId, label) => call('link:add', { fileId, toId, label }),
  removeLink: (fileId, toId) => call('link:remove', { fileId, toId }),
  addAtt: (fileId, mode) => call('att:add', { fileId, mode }),
  addAttCopy: (fileId, name, label, rect) => call('att:addCopy', { fileId, name, label, rect }),
  removeAtt: (fileId, index) => call('att:remove', { fileId, index }),
  localImage: (path, max) => call('local:image', { path, max }),
  setTake: (fileId, text) => call('take:set', { fileId, text }),
  setTakeNow: (fileId, text) => ipcRenderer.sendSync('note:setNow', { fileId, text, take: true }),
  setSessionNote: (id, text) => call('session:note', { id, text }),
  setSessionSummary: (id, summary) => call('session:summary', { id, summary }),
  setSessionSummaryNow: (id, summary) => ipcRenderer.sendSync('note:setNow', { fileId: id, summary }),
  setSessionNoteNow: (id, text) => ipcRenderer.sendSync('note:setNow', { fileId: id, text, session: true }),
  removeRoot: (id) => call('roots:remove', { id }),
  addRootFromMac: () => call('roots:addFromMac'),
  addRoots: (items) => call('roots:addMany', { items }),
  createTheme: (name, color) => call('theme:create', { name, color }),
  reconnectTags: (apply) => call('tags:reconnect', { apply }),
  autoBackupGet: () => call('autobackup:get'),
  autoBackupChoose: () => call('autobackup:choose'),
  autoBackupOff: () => call('autobackup:off'),
  setPalette: (custom, hidden) => call('palette:set', { custom, hidden }),
  updateTheme: (id, name, color) => call('theme:update', { id, name, color }),
  setThemeWords: (id, words) => call('theme:words', { id, words }),
  deleteTheme: (id) => call('theme:delete', { id }),

  cacheInfo: () => call('cache:info'),
  clearCache: () => call('cache:clear'),
  setCacheLimit: (mb) => call('cache:setLimit', { mb }),
  openWeb: () => call('app:openWeb'),
  exportThemes: () => call('backup:export'),
  exportReport: (format) => call('export:report', { format }),
  googleStatus: () => call('google:status'),
  googleSetClient: (clientId, clientSecret) => call('google:setClient', { clientId, clientSecret }),
  googleLogin: () => call('google:login'),
  googleLogout: () => call('google:logout'),
  googleForget: () => call('google:forget'),
  googleBrowse: (folderId) => call('google:browse', { folderId }),
  setSource: (source) => call('source:set', { source }),
  addGRoot: (gid, path) => call('groots:add', { gid, path }),
  removeGRoot: (gid) => call('groots:remove', { gid }),
  importThemes: (from) => call('backup:import', { from }),
  openBackups: () => call('backup:open'),

  onProgress: (cb) => ipcRenderer.on('lib:progress', (_e, p) => cb(p)),
  onQueue: (cb) => ipcRenderer.on('net:queue', (_e, n) => cb(n)),
  ocrState: () => call('ocr:state'),
  ocrToggle: (on) => call('ocr:toggle', { on }),
  ocrEnqueue: (ids, first) => call('ocr:enqueue', { ids, first }),
  ocrReadAll: () => call('ocr:readAll'),
  ocrCancel: () => call('ocr:cancel'),
  ocrInfo: (id) => call('ocr:info', { id }),
  ocrDismiss: (id, themeId) => call('ocr:dismiss', { id, themeId }),
  setThemeNoSpell: (id, off) => call('theme:nospell', { id, off }),
  ocrSpellings: () => call('ocr:spellings'),
  ocrSearch: (q) => call('ocr:search', { q }),
  ocrClear: () => call('ocr:clear'),
  ocrTest: (id) => call('ocr:test', { id }),
  onOcr: (cb) => ipcRenderer.on('ocr:update', (_e, p) => cb(p)),
  onSync: (cb) => ipcRenderer.on('sync:status', (_e, s) => cb(s)),
  onThemesChanged: (cb) => ipcRenderer.on('themes:changed', () => cb()),
  onGsync: (cb) => ipcRenderer.on('gsync:status', (_e, s) => cb(s)),
});
