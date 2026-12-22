// Pretend window.api for UI tests in a plain browser (no Electron, no kDrive).
(function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));
  const BIG = !!window.__MOCK_BIG; // performance test: a library the size of a real one (or bigger)
  const NS = typeof window.__MOCK_BIG === 'object' ? window.__MOCK_BIG.sessions : 54;
  const PER = typeof window.__MOCK_BIG === 'object' ? window.__MOCK_BIG.per : 35;
  const names = BIG ? Array.from({ length: NS }, (_, i) => String(i + 1).padStart(3, '0') + '_26' + String(1001 + i * 3).slice(-4)) : ['01_260103', '02_260105', '03_260216', '04_260221', '05_260225', '06_260227', '07_260530'];
  let configured = false;
  let nextId = 1000;
  const cats = [
    { id: 2, name: 'SMT', color: '#5b9cf5', predefined: false },
    { id: 3, name: 'PSP', color: '#f5b942', predefined: false },
    { id: 4, name: 'Daily profile', color: '#5fd17a', predefined: false },
  ];
  let nextCat = 10;
  if (BIG) for (let k = 5; k <= 16; k++) cats.push({ id: k, name: 'Theme ' + k, color: '#c58af9', predefined: false });
  const sessions = names.map((n, i) => ({ id: 200 + i, name: n, modified: 1 }));
  const files = {};
  sessions.forEach((s, si) => {
    files[s.id] = [];
    for (let k = 1; k <= (BIG ? PER : 9); k++) {
      const id = nextId++;
      const c = [];
      if (k % 3 === 0) c.push(2 + (si % 3));
      if (k === 4) c.push(3);
      files[s.id].push({ id, name: s.name.slice(0, 2) + String(k).padStart(2, '0') + '.png', type: 'file', mime: 'image/png', kind: 'image', modified: 1, categories: c, sub: k === 9 ? 'extra' : '' });
    }
  });
  // a videos folder with two lessons
  const vroot = { id: 500, name: '02_Videos', modified: 1, rootId: 500 };
  sessions.push(vroot);
  files[500] = [
    { id: 501, name: 'Lesson 01.mp4', type: 'file', mime: 'video/mp4', kind: 'video', modified: 1, categories: [], sub: '' },
    { id: 502, name: 'Lesson 02.mov', type: 'file', mime: 'video/quicktime', kind: 'video', modified: 1, categories: [], sub: '' },
  ];
  sessions.forEach((s) => { if (!s.rootId) s.rootId = 100; });
  // where each session sits, like the real library (level / pictures folder / session)
  sessions.forEach((s) => {
    if (s.path) return;
    if (s.rootId === 500) s.path = 'My folder/02_Videos/' + s.name;
    else {
      // like the real library: levels, then a pictures folder, then the session folder
      const level = Number(String(s.name).slice(0, 2)) <= 3 ? 'Level 01' : 'Level 02-B';
      s.path = 'My folder/01_Pictures (1-30)/' + level + '/01_Pictures (1-60)/' + s.name;
    }
  });
  const palette = { custom: [], hidden: [] };
  const notes = {};
  const takes = {};
  const links = {};
  const atts = {};
  const sessNotes = {};
  const snap = () => ({
    roots: [{ id: 100, name: '01_Pictures (1-30)' }, { id: 500, name: '02_Videos' }],
    sessions: sessions.map((s) => Object.assign({}, s, { count: files[s.id].length, videos: files[s.id].filter((f) => f.kind === 'video').length, note: sessNotes[s.id] || '', stars: files[s.id].filter((f) => stars.has(f.id)).length, asks: files[s.id].filter((f) => asks.has(f.id)).length })),
    files: JSON.parse(JSON.stringify(Object.fromEntries(Object.entries(files).map(([k, l]) => [k, l.map((f) => Object.assign({}, f, { note: notes[f.id] || '', take: takes[f.id] || '', links: links[f.id] || [], atts: atts[f.id] || [], star: stars.has(f.id), ask: asks.has(f.id) }))])))),
    categories: JSON.parse(JSON.stringify(cats)),
    palette: JSON.parse(JSON.stringify(palette)),
    updatedAt: Date.now(),
  });
  const stars = new Set();
  const asks = new Set();
  const each = (ids, fn) => Object.values(files).forEach((l) => l.forEach((f) => ids.includes(f.id) && fn(f)));
  let progressCb = () => {};
  let cmpCb = () => {};
  const roots = [{ id: 100, path: 'My folder / 01_Pictures (1-30)', mac: '/Users/me/kDrive/My folder/01_Pictures (1-30)' }, { id: 500, path: 'My folder / 02_Videos' }];
  const G = { clientId: '', connected: false, pairs: [], results: {}, source: 'kdrive', groots: [] };
  window.__calls = [];
  window.api = {
    status: async () => ({ configured, source: G.source, groots: G.groots, hasToken: configured, driveId: 7, driveName: 'Shahab kDrive', rootId: roots[0] ? roots[0].id : null, rootPath: roots[0] ? roots[0].path : '', roots, secureToken: true }),
    connect: async (t) => {
      await wait(50);
      if (t !== 'GOOD') throw new Error('kDrive refused this token. Check that it has the "drive" scope.');
      return { drives: [{ id: 7, name: 'Shahab kDrive' }] };
    },
    checkDrive: async (id) => ({ id: Number(id), name: 'Drive ' + id }),
    browse: async (driveId, folderId) => {
      await wait(30);
      if (folderId === 1) return { dirs: [{ id: 50, name: 'My folder' }, { id: 51, name: 'Common documents' }] };
      if (folderId === 50) return { dirs: [{ id: 100, name: '01_Pictures (1-30)' }] };
      if (folderId === 100) return { dirs: sessions.map((s) => ({ id: s.id, name: s.name })), images: 0 };
      if (folderId >= 200 && folderId < 300) return { dirs: [], images: 9 };
      return { dirs: [], images: 0 };
    },
    saveSetup: async (s) => {
      window.__calls.push(['save', s]);
      configured = true;
      return true;
    },
    logout: async () => {
      window.__calls.push(['logout']);
      configured = false;
      return true;
    },
    load: async () => snap(),
    refresh: async () => {
      progressCb({ step: 'pictures', name: '03_260216', done: 2, total: 7 });
      await wait(80);
      progressCb({ step: 'done' });
      return snap();
    },
    refreshSession: async () => snap(),
    setSessionNote: async (id, text) => {
      window.__calls.push(['setSessionNote', id, text]);
      sessNotes[id] = text.trim() ? text : '';
      return snap();
    },
    setSessionNoteNow: (id, text) => ((sessNotes[id] = text), true),
    setSessionSummaryNow: (id, sum) => (window.__calls.push(['setSessionSummaryNow', id, sum]), true),
    setNoteNow: (id, text) => ((notes[id] = text), true),
    setTakeNow: (id, text) => ((takes[id] = text), true),
    addLink: async (a, b, label) => {
      window.__calls.push(['addLink', a, b, label]);
      links[a] = (links[a] || []).filter((l) => l.to !== b).concat([{ to: b, label: label || '' }]);
      links[b] = (links[b] || []).filter((l) => l.to !== a).concat([{ to: a, label: label || '' }]);
      return snap();
    },
    removeLink: async (a, b) => {
      links[a] = (links[a] || []).filter((l) => l.to !== b);
      links[b] = (links[b] || []).filter((l) => l.to !== a);
      return snap();
    },
    addAtt: async (id, mode) => {
      window.__calls.push(['addAtt', id, mode]);
      atts[id] = (atts[id] || []).concat([mode === 'copy' ? { name: 'shot.png', label: '', copy: 'data:image/jpeg;base64,/9j/4AAQ' } : { name: 'shot.png', label: '', path: '/Users/x/shot.png' }]);
      return snap();
    },
    removeAtt: async (id, i) => {
      atts[id] = (atts[id] || []).filter((_, k) => k !== i);
      return snap();
    },
    localImage: async () => null,
    setTake: async (id, text) => {
      window.__calls.push(['setTake', id, text]);
      takes[id] = String(text || '').replace(/\s+/g, ' ').trim();
      return snap();
    },
    setNote: async (id, text) => {
      window.__calls.push(['setNote', id, text]);
      notes[id] = text;
      return snap();
    },
    removeRoot: async (id) => {
      window.__calls.push(['removeRoot', id]);
      const i = roots.findIndex((r) => r.id === id);
      if (i >= 0) roots.splice(i, 1);
      if (!roots.length) configured = false; // no folder left: the library is empty
      return true;
    },
    addRoots: async (items) => (window.__calls.push(['addRoots', items]), true),
    addRootFromMac: async () => ({ added: [{ id: 800, path: 'Private / 02_Lectures (1-30)' }, { id: 801, path: 'Private / 01_Pictures (1-30)' }], failed: [{ path: '/Users/me/Desktop/random', error: 'not found' }] }),
    setTheme: async (cid, ids, on) => {
      window.__calls.push(['setTheme', cid, ids.slice(), on]);
      await wait(30);
      each(ids, (f) => {
        if (on && !f.categories.includes(cid)) f.categories.push(cid);
        if (!on) f.categories = f.categories.filter((c) => c !== cid);
      });
      return snap();
    },
    setStar: async (ids, on) => {
      window.__calls.push(['setStar', ids.slice(), on]);
      await wait(20);
      ids.forEach((id) => (on ? stars.add(id) : stars.delete(id)));
      return snap();
    },
    setAsk: async (ids, on) => {
      window.__calls.push(['setAsk', ids.slice(), on]);
      await wait(20);
      ids.forEach((id) => (on ? asks.add(id) : asks.delete(id)));
      return snap();
    },
    setSessionStar: async (id, on) => (window.__calls.push(['setSessionStar', id, on]), snap()),
    createTheme: async (name, color) => {
      cats.push({ id: nextCat++, name, color, predefined: false });
      return snap();
    },
    autoBackupGet: async () => ({ dir: window.__autoDir || '', last: 0, error: '' }),
    autoBackupChoose: async () => ((window.__autoDir = '/Users/me/iCloud/SmarTag'), { dir: window.__autoDir, last: 0, error: '' }),
    autoBackupOff: async () => ((window.__autoDir = ''), { dir: '', last: 0, error: '' }),
    reconnectTags: async (apply) => {
      window.__calls.push(['reconnectTags', apply]);
      return { snap: snap(), report: { total: 40, live: 30, byPath: 6, bySize: 2, unclear: [{ id: 9, name: 'a.png', session: 'S1' }], missing: [{ id: 8, name: 'gone.png', session: 'S2' }], unclearN: 1, missingN: 1 } };
    },
    ocrState: async () => ({ on: !!window.__ocrOn, status: { running: false, done: 0, total: 0, count: 0, engine: 'mock', error: '' }, sugg: window.__ocrOn ? Object.fromEntries(Object.values(files).flat().map((f) => [f.id, [{ themeId: 3, hits: 2 }, { themeId: 2, hits: 1 }]])) : {} }),
    ocrToggle: async (on) => ((window.__ocrOn = !!on), { on: !!on }),
    ocrEnqueue: async (ids, first) => (window.__calls.push(['ocrEnqueue', ids.slice(0, 3), !!first]), { running: false, done: 0, total: 0, count: 0 }),
    ocrReadAll: async () => ({ running: true, done: 0, total: 5, count: 0 }),
    ocrCancel: async () => ({ running: false, done: 0, total: 0, count: 0 }),
    ocrInfo: async (id) => ({ text: 'x', words: ['اسمارت', 'TDO'], sugg: [{ themeId: 3, hits: 2 }, { themeId: 2, hits: 1 }] }),
    ocrDismiss: async (id, themeId) => (window.__calls.push(['ocrDismiss', id, themeId]), [{ themeId: 3, hits: 2 }]),
    ocrSpellings: async () => ({ 3: 'پی اس پی' }),
    setThemeNoSpell: async (id, off) => {
      window.__calls.push(['setThemeNoSpell', id, off]);
      cats.find((c) => c.id === id).noSpell = off;
      return snap();
    },
    ocrSearch: async (q) => (q === 'tdo' ? [2] : []),
    ocrClear: async () => ({ running: false, done: 0, total: 0, count: 0 }),
    ocrTest: async () => ({ text: 'TOB پی اس پی', engine: 'mock' }),
    onOcr: (cb) => (window.__emitOcr = cb),
    setThemeWords: async (id, words) => {
      window.__calls.push(['setThemeWords', id, words]);
      cats.find((c) => c.id === id).words = words;
      return snap();
    },
    setPalette: async (custom, hidden) => {
      window.__calls.push(['setPalette', custom, hidden]);
      palette.custom = custom;
      palette.hidden = hidden;
      return snap();
    },
    updateTheme: async (id, name, color) => {
      const c = cats.find((x) => x.id === id);
      c.name = name;
      c.color = color;
      return snap();
    },
    deleteTheme: async (id) => {
      cats.splice(cats.findIndex((c) => c.id === id), 1);
      Object.values(files).forEach((l) => l.forEach((f) => (f.categories = f.categories.filter((c) => c !== id))));
      return snap();
    },
    cacheInfo: async () => ({ bytes: 12.4 * 1048576, limitMB: 500, prefetch: true }),
    clearCache: async () => true,
    setCacheLimit: async (mb) => Number(mb),
    openWeb: async () => true,
    exportThemes: async () => '/Users/me/Documents/SmarTag themes.json',
    exportReport: async (f) => '/Users/me/Documents/SmarTag export.' + f,
    importThemes: async () => ({ snap: snap(), result: { mode: 'merge', files: 3, themesAdded: 1, relinked: 0 } }),
    openBackups: async () => true,
    syncStart: async () => ({ result: 'same', snap: snap(), status: { state: 'ok', text: 'Themes saved in kDrive' } }),
    syncStatus: async () => ({ state: 'ok', text: 'Themes saved in kDrive' }),
    syncNow: async () => ({ state: 'ok', text: 'Themes saved in kDrive' }),
    setPrefetch: async (on) => on,
    onSync: (cb) => (window.__emitSync = cb),
    onGsync: () => {},
    googleSync: async (on) => {
      G.syncOn = !!on;
      G.canWrite = G.canWrite || !!on;
      return on ? { state: 'ok', text: 'Themes saved in Google Drive' } : null;
    },
    googleSyncNow: async () => ({ state: 'ok', text: 'Themes saved in Google Drive' }),
    // --- Google / backup check ---
    googleStatus: async () => ({ hasClient: !!G.clientId, clientId: G.clientId, connected: G.connected, email: G.connected ? 'me@gmail.com' : '', canWrite: !!G.canWrite, syncOn: !!G.syncOn, pairs: G.pairs.map((p) => Object.assign({}, p, { last: G.results[p.id] ? { at: G.results[p.id].at, counts: G.results[p.id].counts } : null })) }),
    googleSetClient: async (id) => {
      if (!/\.apps\.googleusercontent\.com$/.test(id)) throw new Error('That does not look like a Google client ID');
      G.clientId = id;
      return true;
    },
    googleLogin: async () => {
      G.connected = true;
      return { email: 'me@gmail.com' };
    },
    googleLogout: async () => ((G.connected = false), true),
    googleForget: async () => ((G.clientId = ''), (G.connected = false), true),
    googleFindFolder: async (name) => (name === '01_Pictures (1-30)' ? [{ id: 'G7', name, parent: 'Backup' }] : []),
    setSource: async (src) => {
      window.__calls.push(['setSource', src]);
      G.source = src;
      return { ok: true };
    },
    addGRoot: async (gid, path) => {
      G.groots.push({ gid, path });
      return true;
    },
    removeGRoot: async (gid) => ((G.groots = G.groots.filter((r) => r.gid !== gid)), true),
    googleBrowse: async (id) => ({ dirs: id === 'root' ? [{ id: 'G1', name: '02_Lectures (1-30)' }, { id: 'G9', name: 'Other' }] : [] }),
    addPair: async (p) => {
      window.__calls.push(['addPair', p]);
      G.pairs.push(Object.assign({ id: 'p1' }, p));
      return 'p1';
    },
    removePair: async (id) => ((G.pairs = G.pairs.filter((p) => p.id !== id)), true),
    runCompare: async (id) => {
      cmpCb({ side: 'kDrive', folder: 'Week 2' });
      await wait(50);
      const r = { at: Date.now(), counts: { kFiles: 10, gFiles: 9, ok: 7, missing: 2, sizeDiff: 1, onlyInGoogle: 1, missingDirs: 1, dupes: 0 },
        missing: [{ path: 'Week 2/Lecture 04.mp4', size: 400 }, { path: 'Week 3/Lecture 05.mp4', size: 500 }],
        sizeDiff: [{ path: 'Lecture 02.mp4', kSize: 60, gSize: 50 }], onlyInGoogle: [{ path: 'old.mp4', size: 7 }], missingDirs: ['Week 3'], dupes: [] };
      G.results[id] = r;
      return r;
    },
    compareResult: async (id) => G.results[id] || null,
    exportCompare: async (id, f) => '/Users/me/Documents/SmarTag backup check.' + f,
    onCompareProgress: (cb) => (cmpCb = cb),
    onProgress: (cb) => ((progressCb = cb), (window.__emitProgress = cb)),
    onQueue: () => {},
  };
})();
