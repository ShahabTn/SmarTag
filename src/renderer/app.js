/* SmarTag — window UI (plain JS, no framework). Talks to kDrive only through window.api. */
(function () {
  'use strict';

  const api = window.api;
  const root = document.getElementById('root');
  // every folder keeps its own colour, the same one every time you open the app
  const FOLDER_COLORS = ['#5b9cf5', '#c58af9', '#4fc6c9', '#f5b942', '#5fd17a', '#ff8a3d'];
  // colours you picked yourself, saved on this computer like the bags: f = folders, b = bags
  const PICK_COLORS = ['#5b9cf5', '#c58af9', '#4fc6c9', '#5fd17a', '#a3d65c', '#f5b942', '#ff8a3d', '#e5534b', '#8b8ff7', '#c3cad6'];
  const isHex = (c) => /^#[0-9a-f]{6}$/i.test(String(c || ''));
  function pickedColors() {
    try {
      const v = JSON.parse(localStorage.getItem('colours') || '{}') || {};
      return { f: v.f || {}, b: v.b || {} };
    } catch (e) {
      return { f: {}, b: {} };
    }
  }
  // a folder's own colour wins, then its bag's (the innermost coloured bag), then the automatic one
  const sessColor = (s) => {
    const picked = pickedColors();
    if (isHex(picked.f[s.id])) return picked.f[s.id];
    const fromBag = (nodes, inherited) => {
      for (const n of nodes || []) {
        const c = isHex(picked.b[n.id]) ? picked.b[n.id] : inherited;
        if ((n.sessions || []).some((id) => String(id) === String(s.id))) {
          const end = n.ownLast && (n.kids || []).some((k) => k.line) ? picked.b['end:' + n.id] : ''; // the plain line at the end
          return { c: isHex(end) ? end : c };
        }
        const deeper = fromBag(n.kids, c);
        if (deeper) return deeper;
      }
      return null;
    };
    const bag = fromBag(bagsRaw(), null);
    if (bag && bag.c) return bag.c;
    let h = 0;
    const key = String(s.name || '') + ':' + String(s.id);
    for (let i = 0; i < key.length; i++) h = (h * 31 + key.charCodeAt(i)) >>> 0;
    return FOLDER_COLORS[h % FOLDER_COLORS.length];
  };
  // the folder symbols, used on the left, on the dashboard boxes and in Settings → Bags
  const ICON_PIC = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 16l5-5 4 4 3-3 6 6"/></svg>';
  const ICON_VID = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="M10 9l5 3-5 3z" fill="currentColor"/></svg>';
  const PALETTE = [
    '#5b9cf5', '#f5b942', '#5fd17a', '#c58af9', '#f2766b', '#4fc6c9', '#c3cad6', '#f78fc4',
    '#a3d65c', '#ff9f5a', '#e5534b', '#56c8f0', '#8b8ff7', '#c8a27a', '#e36fe0', '#2dd4bf',
    '#fb7185', '#facc15', '#34d399', '#a78bfa', '#38bdf8', '#fb923c', '#94a3b8', '#d9f99d',
  ]; // 24 theme colours
  const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

  const S = {
    mode: 'loading', // loading | setup | app
    status: null,
    snap: { sessions: [], files: {}, categories: [] },
    view: 'home', // home | session | theme | untagged | star | ask | manage | settings
    onlyStar: false, // inside a session: show only the important ones
    onlyAsk: false, //  "     "      "  : show only the questions
    onlyNote: false, // on a tag page: show only what has a note
    sessTids: [], // inside a session: filter by clicked topic chip(s) in this folder only
    sid: null,
    tids: [],
    sel: new Set(),
    anchor: null,
    q: '',
    queue: 0,
    sync: null,
    picker: null,
    noteDraft: {},
    proseDraft: {}, // the Notes box of a video while you type: { [id]: { text, base: the note before } }
    takeDraft: {},
    undo: [],
    confirmMark: null,
    confirmUndo: false,
    rate: 1,
    zoom: { s: 1, x: 0, y: 0 },
    google: null,
    gpick: null,
    pendingSeek: null,
    noteQ: '',
    sessNote: null, // { id, top, left }: the small note window opened by right-clicking a session
    sessDraft: {}, // session notes being typed
    renderLimit: 240, // big views: how many cards are built (more while scrolling)
    limitKey: '',
    noteUnlock: null, // which note is open for editing ('pop-ID', 'inline-ID', 'cat-ID'); all others are locked = reading
    progress: null,
    ocr: { on: false, status: null },
    sugg: {},
    ocrAsked: new Set(),
    ocrHits: new Set(),
    ocrInfo: null,
    wordPick: null,
    ask: null, // the question window: { title, body, yes, danger, run }
    wordsFor: null,
    ocrTestOut: '',
    busy: false,
    viewer: null,
    chartPeek: null, // { id } overlay when inspecting a linked chart from Video Studio
    chartGrid: false, // All Linked Charts Grid Gallery overlay over Video Studio
    chartPin: null, // { id } chart pinned in right Video Studio Inspector parallel to video
    stripMode: 'near', // 'near' (5-chart window around playhead) | 'all'
    stripOffset: 0, // manual left/right step offset from playhead anchor in Near Now mode
    studioEdit: false, // ✎ edit mode in Video Studio: shows × unlink (no confirm) & inline Jump-Note rename
    seekMarks: (() => { try { return localStorage.getItem('smartag.seekMarks') !== '0'; } catch { return true; } })(), // show thin vertical lines on video seekbar
    stripIcons: false, // true = compact 54x34 picture icons in Study Strip
    chartFilter: { cat: null, q: '' }, // filter for Video Studio Charts tab & Grid Gallery
    skipMode: true, // Focus mode: auto-skip non-trading Skip Zones
    skipStart: null, // pending start timestamp when marking a Skip Zone (X)
    skipIgnoreEnd: null, // temporary bypass end-time after clicking "Watch anyway"
    skipToast: null, // { dur, label, start }
    abLoop: { a: null, b: null },
    mini: null, // { id, name, src } when floating mini-player is active
    plFilter: 'all', // Course Playlist filter: all | progress | unwatched | notes | star | ask
    plOpen: {}, // expanded chapter previews by file id
    sessTab: 'grid', // picture session view: grid | summary
    sumEdit: false, // Study Sheet editing mode
    sumDraft: {}, // { [sid]: { main, setups, rules, practice, pins, updatedAt } }
    sumPinOpen: false, // pin-chart modal picker open
    s2view: 'board', // Summary 2 view: 'board' | 'poster' | 'story'
    sumVidOpen: false, // lecture-video modal picker open
    sumVidQ: '', // search query inside lecture-video picker
    vidTab: 'notes', // Video Studio right panel tab: notes | skips | charts
    topicDrop: false, // searchable topics dropdown open in Video Studio
    inspId: null, // active picture id in the hidable Picture Study Inspector
    skipDraft: { from: '', to: '', label: '' },
    newName: '',
    newThemeCat: null,
    newCatName: '',
    newCatColor: '#e8b94a',
    tcatPickCol: null,
    newColor: PALETTE[0],
    formError: '',
    confirmDel: null,
    cache: null,
    toast: null,
    visibleIds: [],
    setup: { step: 1, token: '', drives: [], driveId: '', driveName: '', crumbs: [], dirs: [], error: '', loading: false },
  };

  // ---------- helpers ----------

  const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const plural = (n, w, many) => n + ' ' + (n === 1 ? w : many || w + 's');
  const isVid = (f) => f && f.kind === 'video';
  function countLabel(files) {
    const v = files.filter(isVid).length;
    const p = files.length - v;
    return [p ? plural(p, 'picture') : '', v ? plural(v, 'video') : ''].filter(Boolean).join(' · ') || '0 pictures';
  }
  const VIDEO_TYPES = { mp4: 'video/mp4', m4v: 'video/mp4', mov: 'video/mp4', webm: 'video/webm', mkv: 'video/x-matroska', avi: 'video/x-msvideo' };
  const videoType = (name) => VIDEO_TYPES[(String(name).split('.').pop() || '').toLowerCase()] || 'video/mp4';

  // "01:28:00" -> 5280, "2:12" -> 132
  function parseTime(t) {
    const p = t.split(':').map(Number);
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + p[1];
  }
  function fmtHM(sec) {
    sec = Math.max(0, Math.round(Number(sec) || 0));
    if (!sec) return '';
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    if (h > 0) return m > 0 ? `${h}h ${m}m` : `${h}h`;
    return `${Math.max(1, m)}m`;
  }
  function fmtTime(sec) {
    sec = Math.max(0, Math.floor(Number(sec) || 0));
    const h = Math.floor(sec / 3600);
    const m = Math.floor((sec % 3600) / 60);
    const s2 = sec % 60;
    const pad = (x) => String(x).padStart(2, '0');
    return h ? `${pad(h)}:${pad(m)}:${pad(s2)}` : `${pad(m)}:${pad(s2)}`;
  }
  const TIME_RE = /\b(?:\d{1,2}:)?\d{1,2}:\d{2}\b/g;
  // time marks in a note: [{ t: seconds, label: '01:28:00', text: 'rest of the line' }] (excludes `skip …` lines)
  function timeMarks(note) {
    if (window.SmarVideo) return window.SmarVideo.parseNoteMarks(note);
    const out = [];
    String(note || '').split('\n').forEach((line, i) => {
      if (/^\s*skip\s+/i.test(line)) return;
      const found = line.match(TIME_RE);
      if (!found) return;
      found.forEach((tm) => {
        const text = line.replace(TIME_RE, '').replace(/^[\s\-–:|\]\[]+/, '').trim();
        out.push({ t: parseTime(tm), label: tm, text, line: i });
      });
    });
    return out;
  }

  let byId = new Map(); // fileId -> { f, sid }
  function reindex() {
    byId = new Map();
    for (const [sid, list] of Object.entries(S.snap.files || {})) for (const f of list) byId.set(f.id, { f, sid: Number(sid) });
    rememberFolders();
    adoptBags();
  }

  // ---------- your bags follow you from drive to drive ----------
  // kDrive and Google Drive give the same folder different numbers. So the name and path of every folder is
  // remembered, and bags and colours move over to the folder that sits at the same path in the drive shown now.
  function folderInfo() {
    try {
      const v = JSON.parse(localStorage.getItem('folderInfo') || '{}');
      return v && typeof v === 'object' ? v : {};
    } catch (e) {
      return {};
    }
  }
  function addFolderInfo(list, keepOld) {
    const info = folderInfo();
    const drives = folderDrives();
    let changed = false;
    for (const x of list || []) {
      const p = String(x.path || x.name || '');
      if (x.drive && drives[x.id] !== x.drive) {
        drives[x.id] = x.drive;
        changed = true;
      }
      if (!p || (info[x.id] !== undefined && (keepOld || info[x.id] === p))) continue;
      info[x.id] = p;
      changed = true;
    }
    if (!changed) return;
    try {
      localStorage.setItem('folderInfo', JSON.stringify(info));
      localStorage.setItem('folderDrives', JSON.stringify(drives));
    } catch (e) {
      /* ignore */
    }
  }
  function folderDrives() {
    try {
      return JSON.parse(localStorage.getItem('folderDrives') || '{}') || {};
    } catch (e) {
      return {};
    }
  }
  function driveNow() {
    const st = S.status || {};
    return st.source === 'google' ? 'g' : 'k' + st.driveId;
  }
  function rememberFolders() {
    const drive = driveNow();
    addFolderInfo(((S.snap && S.snap.sessions) || []).map((x) => ({ id: x.id, name: x.name, path: x.path, drive })));
  }
  const pathBits = (p) => String(p || '').toLowerCase().split('/').map((x) => x.trim().replace(/\s+/g, ' ')).filter(Boolean);
  // finds the folder of this drive for a remembered path; null when there is none, or more than one fits equally
  function folderFinder(taken) {
    const live = ((S.snap && S.snap.sessions) || []).map((x) => ({ id: x.id, bits: pathBits(x.path || x.name) }));
    if ((S.status || {}).source === 'mac') {
      // only a part of kDrive is showing: also look among the kDrive folders that are hidden now
      const info = folderInfo();
      const drives = folderDrives();
      const have = new Set(live.map((x) => String(x.id)));
      for (const id of Object.keys(info)) if (drives[id] === driveNow() && !have.has(id)) live.push({ id: Number(id), bits: pathBits(info[id]) });
    }
    return (path) => {
      const want = pathBits(path);
      if (!want.length) return null;
      let best = null;
      let score = 0;
      let tie = false;
      for (const x of live) {
        let n = 0;
        while (n < want.length && n < x.bits.length && want[want.length - 1 - n] === x.bits[x.bits.length - 1 - n]) n++;
        if (n > score) {
          score = n;
          best = x;
          tie = false;
        } else if (n && n === score) tie = true;
      }
      return best && !tie && !(taken && taken.has(String(best.id))) ? best.id : null;
    };
  }
  function adoptBags() {
    const live = new Set(((S.snap && S.snap.sessions) || []).map((x) => String(x.id)));
    if (!live.size) return;
    let bags;
    try {
      bags = JSON.parse(localStorage.getItem('bags') || 'null');
    } catch (e) {
      return;
    }
    if (!Array.isArray(bags)) bags = [];
    const picked = pickedColors();
    const inBags = [];
    window.SmarGroups.walkTree(bags, (n) => inBags.push(...(n.sessions || []).map(String)));
    const old = [...new Set(inBags.concat(Object.keys(picked.f)))].filter((id) => !live.has(id));
    if (!old.length) return;
    const info = folderInfo();
    const drives = folderDrives();
    const taken = new Set(inBags.filter((id) => live.has(id)));
    const find = folderFinder(taken);
    const now = new Map();
    for (const id of old) {
      const to = info[id] ? find(info[id]) : null;
      if (to === null || String(to) === id) continue;
      // a folder of this same drive that is only not shown now stays what it is; only the very same path replaces it
      if (drives[id] === driveNow() && pathBits(info[id]).join('/') !== pathBits(info[to]).join('/')) continue;
      now.set(id, to);
      taken.add(String(to));
    }
    if (!now.size) return;
    window.SmarGroups.walkTree(bags, (n) => {
      n.sessions = (n.sessions || []).map((id) => (now.has(String(id)) ? now.get(String(id)) : id));
    });
    for (const [id, to] of now) {
      if (picked.f[id] === undefined) continue;
      if (picked.f[to] === undefined) picked.f[to] = picked.f[id];
      delete picked.f[id];
    }
    try {
      if (inBags.length) localStorage.setItem('bags', JSON.stringify(bags));
      localStorage.setItem('colours', JSON.stringify(picked));
    } catch (e) {
      /* ignore */
    }
  }
  // the bags as a template (Vorlage): names and paths instead of numbers, so it fits any drive
  function bagTemplate() {
    const info = folderInfo();
    const picked = pickedColors();
    const inside = new Set();
    const folder = (id) => {
      inside.add(String(id));
      return info[id] ? Object.assign({ path: info[id] }, isHex(picked.f[id]) ? { color: picked.f[id] } : {}) : null;
    };
    const pack = (n) => ({
      name: n.name || '',
      line: n.line || undefined,
      note: n.note || undefined,
      color: isHex(picked.b[n.id]) ? picked.b[n.id] : undefined,
      foldersAtEnd: n.ownLast || undefined,
      endLineColor: isHex(picked.b['end:' + n.id]) ? picked.b['end:' + n.id] : undefined,
      ownOrder: n.manual || undefined,
      closed: isShut(n.id) || undefined,
      folders: (n.sessions || []).map(folder).filter(Boolean),
      inside: (n.kids || []).map(pack),
    });
    const bags = bagsRaw().map(pack);
    const loose = Object.keys(picked.f).filter((id) => !inside.has(id)).map(folder).filter(Boolean);
    return { app: 'SmarTag', kind: 'bags', version: 1, savedAt: new Date().toISOString(), bags, folderColors: loose };
  }
  function readBagTemplate(text) {
    let t = null;
    try {
      t = JSON.parse(text);
    } catch (e) {
      /* below */
    }
    if (!t || t.kind !== 'bags' || !Array.isArray(t.bags)) throw new Error('This is not a SmarTag bags template.');
    const paths = [];
    const colours = { f: {}, b: {} };
    const shut = [];
    let nr = 0;
    const folder = (x) => {
      if (!x || !x.path) return null;
      const id = 't:' + x.path; // becomes the real folder as soon as it is there
      paths.push(String(x.path));
      if (isHex(x.color)) colours.f[id] = x.color;
      return id;
    };
    const unpack = (n) => {
      const id = (n.line ? 'l' : 'b') + Date.now() + '-' + ++nr;
      if (isHex(n.color)) colours.b[id] = n.color;
      if (isHex(n.endLineColor)) colours.b['end:' + id] = n.endLineColor;
      if (n.closed) shut.push(id);
      return { id, name: String(n.name || ''), line: n.line ? true : undefined, note: n.note ? String(n.note) : undefined, ownLast: n.foldersAtEnd ? true : undefined, manual: n.ownOrder ? true : undefined, kids: (n.inside || []).map(unpack), sessions: (n.folders || []).map(folder).filter(Boolean) };
    };
    const bags = t.bags.map(unpack);
    const inBags = paths.length;
    (t.folderColors || []).forEach(folder);
    return { bags, colours, shut, paths, inBags };
  }
  function useBagTemplate(r) {
    pushBagHist();
    addFolderInfo(r.paths.map((p) => ({ id: 't:' + p, path: p })));
    try {
      localStorage.setItem('bags', JSON.stringify(r.bags));
      localStorage.setItem('colours', JSON.stringify(r.colours));
    } catch (e) {
      /* ignore */
    }
    setShutBags(r.shut);
    adoptBags();
  }

  function visPrefs() {
    try {
      return JSON.parse(localStorage.getItem('themeVisibility') || '{}');
    } catch (e) {
      return {};
    }
  }
  function setVis(id, on) {
    const v = visPrefs();
    v[id] = on;
    try {
      localStorage.setItem('themeVisibility', JSON.stringify(v));
    } catch (e) {
      /* ignore */
    }
  }
  const isVisible = (c) => {
    const v = visPrefs()[c.id];
    return v === undefined ? !c.predefined : v;
  };
  const cats = () => S.snap.categories || [];
  const visCats = () => cats().filter(isVisible);
  // the number of a theme is its place in the list, and it never moves.
  // the chips layout puts the names in A-Z order so the eye finds them, the number rides along.
  const byName = (a, b) => String(a.c.name).localeCompare(String(b.c.name), undefined, { sensitivity: 'base', numeric: true });
  function catsInView(find) {
    const list = visCats().map((c, i) => ({ c, n: i + 1 }));
    const q = String(find || '').trim().toLowerCase();
    const out = q ? list.filter((x) => String(x.c.name).toLowerCase().includes(q) || String(x.n) === q) : list;
    return themeLayout() === 'chips' ? out.slice().sort(byName) : out;
  }
  const cat = (id) => cats().find((c) => c.id === id);
  const session = (id) => S.snap.sessions.find((s) => s.id === id);
  // on the paper look the bright theme colours are darkened when used as text, so they read on cream
  const paperTone = (hex) => {
    const m = /^#?([0-9a-f]{6})$/i.exec(hex || '');
    if (!m) return hex;
    const n = parseInt(m[1], 16);
    let r = (n >> 16) / 255, g = ((n >> 8) & 255) / 255, b = (n & 255) / 255;
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b);
    const l = (mx + mn) / 2;
    if (l <= 0.4) return hex;
    const f = 0.4 / l;
    return '#' + [r, g, b].map((v) => Math.round(v * f * 255).toString(16).padStart(2, '0')).join('');
  };
  const inkOf = (hex) => (lookNow() === 'paper' ? paperTone(hex) : hex);
  const DEFAULT_TCATS = [
    { id: 'tc-zones', name: 'Zones / PD Arrays', sub: 'Where price reacts', color: '#e8b94a', ids: [] },
    { id: 'tc-liq', name: 'Liquidity & SMT', sub: 'Sweeps & divergence', color: '#38bdf8', ids: [] },
    { id: 'tc-entry', name: 'Entries & Candles', sub: 'Execution triggers', color: '#4ade80', ids: [] },
    { id: 'tc-struct', name: 'Structure & Bias', sub: 'Context & narrative', color: '#a78bfa', ids: [] },
    { id: 'tc-time', name: 'Time & Tools', sub: 'Sessions & metrics', color: '#94a3b8', ids: [] },
  ];
  const DEFAULT_TCAT_MAP = {
    'tc-zones': ['tob', 'fvg', 'omb-block', 'void', 'ote', 'prem-disc.', 'ifvg', 'fva', 'fvgx', 'bpr', 'key-lev.', '50%', 'bag', 'gap', 'high-resis.'],
    'tc-liq': ['smt', 'ssmt', 'psp', 'inducement', 'itl-ith', 'liq.', 'smt-fill', 'manip.', 'smt-stack', 'intra-q smt', 'devil', 'eql', 'sweep/run liq.', 'relevant sw.'],
    'tc-entry': ['c2c', 'cisd', 'c3c', 'triad', 'switch strong', 'cod', 'candle-shadow', 'ohlc (candle-strc.)', 'swing-4th candle', '4th-candle-trade', 'insidebar', 'engulf', 'touch-trade', 'dfr'],
    'tc-struct': ['mark. str', 'hidden', 'efficiency', '(dis)respect', 'int-ext', 'str', 'str valid', 'expansion', 'consolidation', 'reverse', 'failure swing', 'order-flow'],
    'tc-time': ['true-open', 'indicator', 'stdev', 'smt-timing', 'cic', 'time', 'session', 'two cycle', 'ltf', 'tpd'],
  };
  function autoSortThemeCats(list, forceAll = false) {
    const all = cats();
    if (!all.length) return list;
    const alreadyDone = !forceAll && localStorage.getItem('smartag.tcatAutoV2') === '1';
    if (alreadyDone) return list;
    if (forceAll || localStorage.getItem('smartag.tcatAutoV2') !== '1') {
      for (const tc of list) {
        if (DEFAULT_TCAT_MAP[tc.id]) tc.ids = [];
      }
      for (const c of all) {
        const sid = String(c.id);
        const nm = String(c.name || '').trim().toLowerCase();
        for (const tc of list) {
          const preset = DEFAULT_TCAT_MAP[tc.id];
          if (preset && preset.includes(nm)) {
            if (!tc.ids.includes(sid)) tc.ids.push(sid);
            break;
          }
        }
      }
      saveThemeCats(list);
      try { localStorage.setItem('smartag.tcatAutoV2', '1'); } catch (e) { /* ignore */ }
    }
    return list;
  }
  function themeCats() {
    let list = DEFAULT_TCATS.map((x) => ({ ...x, ids: [] }));
    try {
      const raw = localStorage.getItem('smartag.themeCats');
      if (raw) {
        const arr = JSON.parse(raw);
        if (Array.isArray(arr) && arr.length) {
          list = arr.map((x) => ({ id: String(x.id || ('tc-' + Math.random().toString(36).slice(2, 7))), name: String(x.name || 'Category'), sub: String(x.sub || ''), color: isHex(x.color) ? x.color : '#e8b94a', ids: Array.isArray(x.ids) ? x.ids.map(String) : [] }));
        }
      }
    } catch (e) { /* ignore */ }
    return autoSortThemeCats(list, false);
  }
  function saveThemeCats(list) {
    try { localStorage.setItem('smartag.themeCats', JSON.stringify(list)); } catch (e) { /* ignore */ }
  }
  function themeCatLayout() {
    try { return localStorage.getItem('smartag.themeCatLayout') === 'cards' ? 'cards' : 'shelves'; } catch (e) { return 'shelves'; }
  }
  function themeRandOn() {
    try { return localStorage.getItem('smartag.themeRand') === '1'; } catch (e) { return false; }
  }
  function themeRandSeed() {
    try { return Number(localStorage.getItem('smartag.themeRandSeed')) || 1; } catch (e) { return 1; }
  }
  function tagCatOf(id) {
    const sid = String(id);
    for (const tc of themeCats()) {
      if (tc.ids.includes(sid)) return tc;
    }
    return null;
  }
  async function moveTagToCat(tid, targetCatId) {
    const list = themeCats();
    const sid = String(tid);
    for (const tc of list) tc.ids = tc.ids.filter((x) => x !== sid);
    const dst = targetCatId && targetCatId !== 'none' ? list.find((x) => x.id === targetCatId) : null;
    if (dst) dst.ids.push(sid);
    saveThemeCats(list);
    if (dst) {
      const tag = cats().find((c) => String(c.id) === sid);
      if (tag && String(tag.color || '').toLowerCase() !== dst.color.toLowerCase()) {
        try { S.snap = await api.updateTheme(tag.id, tag.name, dst.color); } catch (err) { toast('Could not update colour: ' + err.message, true); }
      }
    }
    render();
  }
  async function recolorThemeCat(catId, newColor) {
    if (!isHex(newColor)) return;
    const list = themeCats();
    const tc = list.find((x) => x.id === catId);
    if (!tc) return;
    tc.color = newColor;
    saveThemeCats(list);
    S.tcatPickCol = null;
    render();
    for (const sid of tc.ids) {
      const tag = cats().find((c) => String(c.id) === sid);
      if (tag && String(tag.color || '').toLowerCase() !== newColor.toLowerCase()) {
        try { S.snap = await api.updateTheme(tag.id, tag.name, newColor); } catch (e) { /* ignore */ }
      }
    }
    render();
  }
  const SINGLE_TAG_DEFAULT = '#e8b94a';
  function singleTagOn() {
    try { return localStorage.getItem('smartag.singleTag') === '1'; } catch (e) { return false; }
  }
  function singleTagColor() {
    try {
      const c = localStorage.getItem('smartag.singleTagColor');
      return isHex(c) ? c : SINGLE_TAG_DEFAULT;
    } catch (e) { return SINGLE_TAG_DEFAULT; }
  }
  const tagCol = (c) => {
    if (singleTagOn()) return singleTagColor();
    if (themeRandOn() && c) {
      const pal = PALETTE;
      const idx = Math.abs((Number(c.id) * 7 + themeRandSeed() * 3) % pal.length);
      return pal[idx];
    }
    if (c) {
      const tc = tagCatOf(c.id);
      if (tc && isHex(tc.color)) return tc.color;
    }
    return c && c.color ? c.color : SINGLE_TAG_DEFAULT;
  };
  const chipStyle = (c) => {
    const col = tagCol(c);
    return `background:${col}24;color:${inkOf(col)};border:1px solid ${col}55`;
  };

  function sessionDate(name) {
    const m = /^\d+_(\d{2})(\d{2})(\d{2})/.exec(name || '');
    if (!m) return '';
    const mo = Number(m[2]);
    if (mo < 1 || mo > 12) return '';
    return MONTHS[mo - 1] + ' ' + Number(m[3]) + ', 20' + m[1];
  }

  function noteCount() {
    let n = 0;
    byId.forEach(({ f }) => {
      if (f.note) n++;
    });
    return n;
  }

  function renderAllNotes() {
    const blocks = [];
    const withSum = S.snap.sessions.filter((s) => sessSummaryPlain(s));
    if (withSum.length) {
      blocks.push(`<div class="group-head"><b>Summaries</b><span>${plural(withSum.length, 'session')}</span></div>` +
        '<div class="sngrid">' + withSum.map((s) => {
          const txt = sessSummaryPlain(s);
          return `<button class="snote-hit" data-action="open-session-summary" data-id="${s.id}" title="${esc(txt.slice(0, 400))}"><b>${esc(s.name)}</b><span>≡ ${esc(txt.replace(/\s+/g, ' ').slice(0, 180))}</span></button>`;
        }).join('') + '</div>');
    }
    const withNote = S.snap.sessions.filter((s) => (s.note || '').trim());
    if (withNote.length) {
      blocks.push(`<div class="group-head"><b>Session notes</b><span>${plural(withNote.length, 'session')}</span></div>` +
        '<div class="sngrid">' + withNote.map((s) => `<button class="snote-hit" data-action="open-session" data-id="${s.id}" title="${esc(s.note)}"><b>${esc(s.name)}</b><span>${String(s.note).split('\n').filter((l) => l.trim()).map(esc).join(' · ')}</span></button>`).join('') + '</div>');
    }
    const ids = [];
    const cards = [];
    const kind = S.noteKind || 'all';
    let nv = 0;
    let np = 0;
    S.snap.sessions.forEach((s) => (S.snap.files[s.id] || []).forEach((f) => { if (f.note) { if ((f.kind || 'image') === 'video') nv++; else np++; } }));
    const pill = (k, label, n) => `<button class="kpill ${kind === k ? 'on' : ''}" data-action="notes-kind" data-kind="${k}" aria-pressed="${kind === k}">${label} <b>${n}</b></button>`;
    blocks.unshift(`<div class="kpills">${pill('all', 'All', nv + np)}${pill('video', 'Videos', nv)}${pill('image', 'Pictures', np)}</div>`);
    // videos first, then pictures; inside: in session order
    for (const want of ['video', 'image']) {
      for (const s of S.snap.sessions) {
        for (const f of S.snap.files[s.id] || []) {
          if (!f.note || (f.kind || 'image') !== want || (kind !== 'all' && kind !== want)) continue;
          ids.push(f.id);
          const lines = f.note.split('\n').filter((l) => l.trim());
          const body = lines
            .map((line) => {
              if (/^\s*skip\s+/i.test(line)) {
                return `<div class="note-plain note-skip">✂ ${esc(line.replace(/^\s*skip\s+/i, ''))}</div>`;
              }
              const tm = line.match(TIME_RE);
              if (tm && isVid(f)) {
                const rest = line.replace(TIME_RE, '').replace(/^[\s\-–:|\]\[]+/, '').trim();
                return `<button class="mark" data-action="open-at" data-id="${f.id}" data-t="${parseTime(tm[0])}" title="Open the video at ${esc(tm[0])}"><b>${esc(tm[0])}</b>${rest ? ' ' + esc(rest) : ''}</button>`;
              }
              return `<div class="note-plain">${esc(line)}</div>`;
            })
            .join('');
          cards.push(`
          <div class="nblock ${isVid(f) ? 'is-vid' : ''}">
            <button class="nthumb" data-action="open-at" data-id="${f.id}" aria-label="Open ${esc(f.name)}"><img loading="lazy" alt="" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}">${isVid(f) ? '<span class="vbadge"><svg width="10" height="10" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg></span>' : ''}</button>
            <div class="nbody">
              <div class="nname"><b>${esc(f.name)}</b> <span class="hint">${esc(s.name)}</span></div>
              <div class="marks">${body}</div>
            </div>
          </div>`);
        }
      }
    }
    S.visibleIds = ids;
    if (cards.length) blocks.push('<div class="ngrid">' + cards.join('') + '</div>');
    if (!cards.length) return blocks.join('') + `<div class="empty">${kind === 'video' ? 'No notes on videos yet.' : kind === 'image' ? 'No notes on pictures yet.' : 'No notes on pictures or videos yet. Open a video (click its grey area) and write in NOTES.'}</div>`;
    return blocks.length ? blocks.join('') : '<div class="empty">No notes yet. Open a video (click its grey area) and write in NOTES.</div>';
  }

  function countTheme(id) {
    let n = 0;
    byId.forEach(({ f }) => {
      if (f.categories.indexOf(id) >= 0) n++;
    });
    return n;
  }
  function starCount() {
    let n = 0;
    byId.forEach(({ f }) => {
      if (f.star) n++;
    });
    return n;
  }
  // one symbol in place of the three counts: it wears whatever you are looking at
  function askCount() {
    let n = 0;
    byId.forEach(({ f }) => {
      if (f.ask) n++;
    });
    return n;
  }
  function untaggedCount() {
    const vis = new Set(visCats().map((c) => c.id));
    let n = 0;
    byId.forEach(({ f }) => {
      if (!f.categories.some((c) => vis.has(c))) n++;
    });
    return n;
  }

  let toastTimer = null;
  function toast(msg, bad, action) {
    S.toast = { msg, bad: !!bad, action: action || null };
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      S.toast = null;
      render();
    }, bad ? 6000 : action ? 6000 : 2500);
    render();
  }

  // ---------- rendering ----------

  // Text fields: the one you are typing in survives a redraw with its text, cursor and undo history.
  const FIELDS = 'textarea, [contenteditable="true"], input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color])';
  const fieldKey = (el) =>
    [el.tagName, el.id, el.dataset.focus, el.dataset.keep, el.dataset.id, el.dataset.sid, el.dataset.field, el.dataset.cid, el.dataset.f, el.dataset.pf, el.dataset.bag, el.dataset.grp, el.dataset.gid, el.dataset.fid, el.dataset.line]
      .map((v) => v || '')
      .join('|');

  document.addEventListener('change', (e) => { e.target.committedValue = e.target.value; }, true);

  function holdField() {
    const el = document.activeElement;
    if (!el || !root.contains(el) || !el.matches(FIELDS)) return null;
    const held = { el, key: fieldKey(el) };
    if (el.isContentEditable) {
      const sel = window.getSelection();
      if (sel.rangeCount && el.contains(sel.anchorNode)) held.range = [sel.anchorNode, sel.anchorOffset, sel.focusNode, sel.focusOffset];
    } else if (typeof el.selectionStart === 'number') held.sel = [el.selectionStart, el.selectionEnd, el.selectionDirection];
    held.scroll = el.scrollTop;
    return held;
  }

  function returnField(held) {
    const fresh = [...root.querySelectorAll(FIELDS)].find((x) => fieldKey(x) === held.key);
    if (!fresh) return false;
    const old = held.el;
    // keep the old element, unless the app itself put something else into the field meanwhile
    // (stored text is trimmed, and a redraw makes the browser report a half-typed value as "changed": neither counts)
    const tidy = (v) => String(v === undefined ? '\u0000' : v).replace(/\s+/g, ' ').trim();
    const keep = old.isContentEditable || [old.defaultValue, old.value, old.committedValue].map(tidy).includes(tidy(fresh.defaultValue));
    const el = keep ? old : fresh;
    if (keep) {
      for (const a of fresh.attributes) if (a.name !== 'value') old.setAttribute(a.name, a.value);
      if (!old.isContentEditable && typeof fresh.defaultValue === 'string') old.defaultValue = fresh.defaultValue;
      fresh.replaceWith(old);
    }
    el.focus({ preventScroll: true });
    try {
      if (keep && held.range) window.getSelection().setBaseAndExtent(...held.range);
      else if (held.sel) el.setSelectionRange(...held.sel);
    } catch (e) {
      /* e.g. a number field has no cursor */
    }
    el.scrollTop = held.scroll;
    return true;
  }

  function render() {
    if (S.seeking) {
      S.deferRender = true;
      return;
    }
    const shownId = S.viewer ? S.viewer.ids[S.viewer.i] : null;
    if (shownId !== S.lastShownId) {
      S.lastShownId = shownId;
      S.abLoop = { a: null, b: null };
      S.skipStart = null;
      S.skipIgnoreEnd = null;
      S.skipToast = null;
      S.skipDraft = { from: '', to: '', label: '' };
      S.chartPin = null;
    }
    const active = document.activeElement;
    const held = holdField();
    // fields whose text exists only on screen keep it even when you have clicked somewhere else
    const kept = new Map([...root.querySelectorAll('[data-keep]')].map((x) => [x.dataset.keep, x.value]));
    for (const id of Object.keys(S.proseDraft)) {
      if (!(held && held.el.id === 'vidProseBox' && held.el.dataset.id === id)) delete S.proseDraft[id];
    }
    const focusKey = active && active.dataset ? active.dataset.focus : null;
    const selStart = active && 'selectionStart' in active ? active.selectionStart : null;
    const content = document.getElementById('content');
    const scroll = content ? content.scrollTop : 0;
    const wasHidden = !!(content && content.dataset.hidden); // the grid was left out while the large view was open
    if (S.viewer && content && !wasHidden) S.gridScroll = scroll;
    const playing = document.getElementById('player');
    const vside = document.querySelector('.v-side');
    const vsideScroll = vside ? vside.scrollTop : 0;
    // keep the scroll position of the left column and of scrollable lists across the redraw
    const keep = ['.side-scroll', '.gpicklist', '.keys-pop'].map((sel) => {
      const el = document.querySelector(sel);
      return [sel, el ? el.scrollTop : 0];
    });

    let html = '';
    if (S.mode === 'loading') html = '<div class="center-msg">Loading…</div>';
    else if (S.mode === 'setup') html = renderSetup() + (S.ask ? renderAsk() : '');
    else html = renderApp();
    if (S.toast) html += `<div class="toast ${S.toast.bad ? 'bad' : ''}" role="status">${esc(S.toast.msg)}${S.toast.action ? ` <button class="btn small" data-action="${S.toast.action}" style="margin-left:10px">↶ Undo</button>` : ''}</div>`;
    root.innerHTML = html;

    const c2 = document.getElementById('content');
    if (c2) c2.scrollTop = wasHidden && !S.viewer ? S.gridScroll || 0 : scroll;
    keep.forEach(([sel, top]) => {
      const el = top && document.querySelector(sel);
      if (el) el.scrollTop = top;
    });
    watchMore();
    ocrWatch();
    // put the same video element back (keeps playing), or create it for a new video
    const slot = document.getElementById('vidslot') || document.getElementById('minislot');
    if (slot) {
      const zw = document.getElementById('zoomwrap') || slot.querySelector('.mini-vid') || slot;
      if (playing && playing.dataset.id === slot.dataset.id) {
        zw.appendChild(playing);
        syncVbar();
      } else {
        const v = document.createElement('video');
        v.id = 'player';
        v.dataset.id = slot.dataset.id;
        v.controls = false; // SmarTag draws its own bar, so zooming never moves it
        v.autoplay = true;
        v.muted = true; // always starts muted
        try { const sv = parseFloat(localStorage.getItem('vidVolume')); if (sv >= 0 && sv <= 1) v.volume = sv; } catch (err) {}
        v.preload = 'auto';
        v.src = slot.dataset.src;
        const seekTo = S.pendingSeek && S.pendingSeek.id === Number(slot.dataset.id) ? S.pendingSeek.t : null;
        S.pendingSeek = null;
        S.pendingRangeVal = null;
        S.seekCommitted = false;
        const vid = Number(slot.dataset.id);
        let lastSaved = 0;
        let rafId = null;
        const stepLoop = () => {
          if (!v.isConnected || v.paused || v.ended) { rafId = null; return; }
          checkVideoPlayback(v, vid);
          rafId = requestAnimationFrame(stepLoop);
        };
        v.addEventListener('loadedmetadata', () => {
          v.playbackRate = S.rate;
          if (v.duration) vidDurSet(vid, v.duration);
          if (seekTo !== null) v.currentTime = seekTo;
          else {
            const pos = vidPosGet(vid);
            if (pos) {
              v.currentTime = pos.t;
              const m = document.getElementById('vidmsg');
              if (m) {
                m.textContent = 'Continuing where you stopped (' + fmtTime(pos.t) + ')';
                setTimeout(() => { const mm = document.getElementById('vidmsg'); if (mm && mm.textContent.startsWith('Continuing')) mm.textContent = ''; }, 4000);
              }
            }
          }
          syncVbar();
        });
        v.addEventListener('timeupdate', () => {
          checkVideoPlayback(v, vid);
          syncVbar();
          if (v.duration && Math.abs(v.currentTime - lastSaved) >= 3) {
            lastSaved = v.currentTime;
            vidPosSet(vid, v.currentTime, v.duration);
          }
          if (v.duration && v.currentTime / v.duration >= 0.9 && !vidWatchedGet(vid)) {
            vidWatchedSet(vid, true);
            syncWatchedBtn(vid);
          }
        });
        v.addEventListener('pause', () => {
          if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
          syncVbar();
          if (v.duration && !v.ended) vidPosSet(vid, v.currentTime, v.duration);
        });
        v.addEventListener('play', () => {
          syncVbar();
          if (!rafId) rafId = requestAnimationFrame(stepLoop);
        });
        v.addEventListener('volumechange', syncVbar);
        v.addEventListener('durationchange', syncVbar);
        v.addEventListener('seeked', () => {
          if (!S.seeking) {
            S.pendingRangeVal = null;
            S.seekCommitted = false;
          }
          syncVbar();
        });
        v.addEventListener('ended', () => {
          if (rafId) { cancelAnimationFrame(rafId); rafId = null; }
          vidPosClear(vid);
          vidWatchedSet(vid, true);
          syncWatchedBtn(vid);
          syncVbar();
        });
        v.addEventListener('ratechange', () => {
          if (v.playbackRate !== S.rate) {
            S.rate = v.playbackRate;
            syncSpeedButtons();
          }
        });
        v.addEventListener('error', () => {
          const m = document.getElementById('vidmsg');
          if (m) m.textContent = 'This video could not be played here (format not supported by the player, or no connection).';
        });
        zw.appendChild(v);
        syncVbar();
      }
    }
    const vs2 = document.querySelector('.v-side');
    if (vs2) vs2.scrollTop = vsideScroll;
    root.querySelectorAll('[data-keep]').forEach((x) => {
      if (kept.has(x.dataset.keep)) x.value = kept.get(x.dataset.keep);
    });
    if (held && returnField(held)) return;
    if (focusKey) {
      const el = root.querySelector(`[data-focus="${focusKey}"]`);
      if (el) {
        el.focus();
        if (selStart !== null && el.setSelectionRange) {
          try {
            el.setSelectionRange(selStart, selStart);
          } catch (e) {
            /* ignore */
          }
        }
      }
    }
  }

  // ----- setup -----

  // the folder picker: the same thing on the setup page and in the window over the app
  function setupStep3() {
    const st = S.setup;
    let body = '';
      const crumbs = st.crumbs.map((c, i) => (i < st.crumbs.length - 1 ? `<button data-action="setup-crumb" data-i="${i}">${esc(c.name)}</button><span class="hint">›</span>` : `<b>${esc(c.name)}</b>`)).join('');
      const dirs = st.loading
        ? '<div class="hint" style="padding:14px">Loading folders…</div>'
        : st.dirs.length
          ? st.dirs
              .map((d) =>
                st.mode === 'add'
                  ? `<div class="dir-row"><label class="dir-check" title="Add this folder"><input type="checkbox" data-action="pick-dir" data-id="${d.id}" data-name="${esc(d.name)}" ${st.picked && st.picked[d.id] ? 'checked' : ''}></label><button data-action="setup-enter" data-id="${d.id}" data-name="${esc(d.name)}">📁 ${esc(d.name)}<span class="hint" style="margin-left:auto">open ›</span></button></div>`
                  : `<button data-action="setup-enter" data-id="${d.id}" data-name="${esc(d.name)}">📁 ${esc(d.name)}</button>`
              )
              .join('')
          : '<div class="hint" style="padding:14px">No sub-folders here.</div>';
      const here = st.crumbs[st.crumbs.length - 1];
      const note = !st.loading && st.images
        ? `<div class="hint" style="color:#E8B94A">This folder holds ${plural(st.images, 'picture or video', 'pictures or videos')} itself — it looks like <b>one session</b>. To see all sessions, go one level up and use the folder that contains them (or use this one: it then shows as a single session).</div>`
        : '';
      body = `
      <div class="panel">
        <div class="field">${st.mode === 'add' ? 'Pick folders to add — e.g. your pictures folder and your videos folder' : 'Pick the folder that holds your session folders'}
          <span class="hint" style="font-weight:400">Example: <b>01_Pictures (1-30)</b> — each folder inside it (01_260103, 02_260105 …) becomes one session.</span>
        </div>
        <div class="crumbs">${crumbs}</div>
        <div class="dirs">${dirs}</div>
        ${note}
        ${st.mode === 'add' ? currentRoots('kdrive') : ''}
        ${st.mode === 'add' ? `<div class="hint">Tick the folders you want (you can open folders and tick in several places), then press <b>Add</b>.</div>` : ''}
        <div class="row">
          ${st.mode === 'add' && st.picked && Object.keys(st.picked).length ? `<button class="btn primary" data-action="add-picked">Add ${plural(Object.keys(st.picked).length, 'folder')}</button>` : ''}
          <button class="btn ${st.mode === 'add' && st.picked && Object.keys(st.picked).length ? '' : 'primary'}" data-action="setup-save" ${st.loading || st.crumbs.length < 2 ? 'disabled' : ''}>${st.mode === 'add' ? 'Add this one:' : 'Use'} “${esc(here ? here.name : '')}”</button>
          ${st.changing ? `<button class="btn small" data-action="setup-cancel">${S.snap || (S.status && S.status.hasToken) ? '← Back to SmarTag' : 'Cancel'}</button>` : '<button class="btn small" data-action="setup-back">← Back</button>'}
        </div>
        ${st.error ? `<div class="err">${esc(st.error)}</div>` : ''}
      </div>`;
    return body;
  }

  function renderSetup() {
    const st = S.setup;
    const steps = ['Token', 'Drive', 'Folder'].map((t, i) => (i + 1 === st.step ? `<b>${i + 1}. ${t}</b>` : `${i + 1}. ${t}`)).join(' · ');
    let body = '';
    if (st.step === 1) {
      body = `
      <div class="panel">
        <div class="field">Connect kDrive with an API token
          <ol class="how">
            <li><a class="tok-link" href="https://manager.infomaniak.com/v3/ng/profile/user/token/list" target="_blank" rel="noopener">Open the token page ↗</a> and sign in
              <span class="hint">(or: manager.infomaniak.com → Profile → Developer → API tokens)</span></li>
            <li>Create a token, add the scope <b>drive</b>, copy it</li>
          </ol>
        </div>
        <label class="field">API token
          <input type="password" data-focus="token" id="tokenInput" value="${esc(st.token)}" placeholder="Paste your token here" autocomplete="off">
        </label>
        <div class="row">
          <button class="btn primary" data-action="setup-connect" ${st.loading ? 'disabled' : ''}>${st.loading ? 'Checking…' : 'Connect'}</button>
          <button class="btn" data-action="open-web">Open kDrive in browser</button>
          <span class="spacer"></span>
          <button class="btn" data-action="setup-cancel">← Back to SmarTag</button>
        </div>
        ${st.error ? `<div class="err">${esc(st.error)}</div>` : ''}
        <div class="hint">The app only reads your pictures. The one thing it writes to kDrive is its own themes file (_SmarTag-themes.json) — pictures, folders, comments and categories are never changed. The token stays on this Mac, encrypted in your Keychain.</div>
      </div>`;
    } else if (st.step === 2) {
      const prev = S.status && S.status.driveId && S.status.rootId
        ? `<div class="panel" style="border-color:#E8B94A"><div class="field">Continue where you were?</div>
            <div class="hint">${esc(S.status.driveName || 'kDrive')} · ${esc(S.status.rootPath || '')}</div>
            <div class="row"><button class="btn primary" data-action="setup-previous">Use this folder again</button></div></div>`
        : '';
      const list = st.drives.length
        ? `<div class="dirs">${st.drives.map((d) => `<button data-action="setup-drive" data-id="${d.id}" data-name="${esc(d.name)}"><span class="dot" style="background:#5b9cf5"></span>${esc(d.name)} <span class="hint">#${d.id}</span></button>`).join('')}</div>`
        : `<div class="hint">No drive list came back. Type your drive number instead — it's in the kDrive web address, after <b>/drive/</b>.</div>`;
      body = `
      ${prev}
      <div class="panel">
        <div class="field">Which kDrive?</div>
        ${list}
        <div class="row">
          <input class="inp" data-focus="driveId" id="driveIdInput" placeholder="Drive number, e.g. 123456" value="${esc(st.driveId)}" style="width:240px">
          <button class="btn" data-action="setup-drive-manual" ${st.loading ? 'disabled' : ''}>Use this number</button>
        </div>
        ${st.error ? `<div class="err">${esc(st.error)}</div>` : ''}
        <div class="row"><button class="btn small" data-action="setup-back">← Back</button></div>
      </div>`;
    } else {
      body = setupStep3();
    }
    return `<div class="setup"><div class="setup-in"><h1><img src="logo.svg" alt="" class="logo big"><span class="wm">SmarTag</span></h1><div class="steps">${steps}</div>${body}</div></div>`;
  }

  // ----- main app -----

  // ----- session groups (rules saved on this Mac) -----
  function groupRules() {
    try {
      return JSON.parse(localStorage.getItem('sessionGroups') || 'null') || { mode: 'auto10' };
    } catch (e) {
      return { mode: 'auto10' };
    }
  }
  function setGroupRules(r) {
    try {
      localStorage.setItem('sessionGroups', JSON.stringify(r));
    } catch (e) {
      /* ignore */
    }
  }
  // ----- top categories (e.g. "Level 02-B"): each holds whole library folders; groups are made inside each one -----
  // ---------- your folders as groups inside groups (built from where the folders really are) ----------
  function libTreeRaw() {
    try {
      localStorage.removeItem('libTree'); // the tree is not used for the left column
    } catch (e) {
      /* ignore */
    }
    return null;
    // eslint-disable-next-line no-unreachable
    try {
      const t = JSON.parse(localStorage.getItem('libTree') || 'null');
      return Array.isArray(t) ? t : null;
    } catch (e) {
      return null;
    }
  }
  function setLibTree(t) {
    try {
      if (t) localStorage.setItem('libTree', JSON.stringify(t));
      else localStorage.removeItem('libTree');
    } catch (e) {
      /* ignore */
    }
  }
  // the saved tree, cleaned against the library: { tree, loose: [session] } or null
  function libTree() {
    const raw = libTreeRaw();
    if (!raw) return null;
    const G = window.SmarGroups;
    const r = G.cleanTree(raw, S.snap.sessions);
    const byId = new Map(S.snap.sessions.map((x) => [String(x.id), x]));
    return { tree: r.tree, loose: r.loose.map((id) => byId.get(String(id))).filter(Boolean) };
  }
  function treeSessionsOf(node) {
    const byId = new Map(S.snap.sessions.map((x) => [String(x.id), x]));
    return window.SmarGroups.treeSessions(node).map((id) => byId.get(String(id))).filter(Boolean);
  }

  function categoriesList() {
    try {
      const c = JSON.parse(localStorage.getItem('categories') || '[]');
      return Array.isArray(c) ? c : [];
    } catch (e) {
      return [];
    }
  }
  function setCategories(c) {
    try {
      localStorage.setItem('categories', JSON.stringify(c));
    } catch (e) {
      /* ignore */
    }
  }
  // [{ cat: {id,name}|null, sessions, groups:[{key,name,sessions}] }] — group keys are unique per category
  // ---------- your bags: you make them, you name them, you fill them ----------
  function bagsRaw() {
    try {
      const b = JSON.parse(localStorage.getItem('bags') || 'null');
      if (Array.isArray(b)) return b;
    } catch (e) {
      /* ignore */
    }
    // first time: whatever was in the old categories becomes a bag each
    const old = categoriesList();
    if (!old.length) return [];
    const all = S.snap.sessions || [];
    const made = old.map((c) => ({
      id: 'b' + c.id,
      name: c.name,
      kids: [],
      sessions: all
        .filter((x) => (c.sessIds || []).map(String).indexOf(String(x.id)) >= 0 || (c.rootIds || []).map(Number).indexOf(Number(x.rootId)) >= 0)
        .map((x) => x.id),
    }));
    setBags(made);
    return made;
  }
  const BAG_HIST = [];
  function pushBagHist() {
    try {
      BAG_HIST.push({ bags: localStorage.getItem('bags') || '[]', colours: localStorage.getItem('colours') || '{}' });
      if (BAG_HIST.length > 40) BAG_HIST.shift();
    } catch (e) {
      /* ignore */
    }
  }
  function bagUndo() {
    if (!BAG_HIST.length) return toast('Nothing to undo');
    const prev = BAG_HIST.pop();
    try {
      localStorage.setItem('bags', prev.bags);
      localStorage.setItem('colours', prev.colours);
    } catch (e) {
      /* ignore */
    }
    adoptBags(); // the step before may be from another drive
    toast('Undone' + (BAG_HIST.length ? ' · ⌘Z again for the one before' : ''));
    render();
  }
  function setBags(b) {
    pushBagHist();
    try {
      localStorage.setItem('bags', JSON.stringify(b || []));
    } catch (e) {
      /* ignore */
    }
  }
  // key is 'f:<folder id>' or 'b:<bag id>'; an empty colour puts it back to automatic
  function setPickedColor(key, color) {
    if (key === 'tag:single') {
      try {
        if (isHex(color)) localStorage.setItem('smartag.singleTagColor', color);
        else localStorage.removeItem('smartag.singleTagColor');
      } catch (e) { /* ignore */ }
      return;
    }
    if (key === 'panel:single') {
      try {
        if (isHex(color)) localStorage.setItem('smartag.singlePanelColor', color);
        else localStorage.removeItem('smartag.singlePanelColor');
      } catch (e) { /* ignore */ }
      applyPanelColor();
      return;
    }
    if (String(key || '').startsWith('sum:')) {
      setSumHeadColor(String(key).slice(4), color);
      return;
    }
    pushBagHist();
    const picked = pickedColors();
    const map = picked[key.slice(0, 1)];
    const id = key.slice(2);
    if (isHex(color)) map[id] = color;
    else delete map[id];
    try {
      localStorage.setItem('colours', JSON.stringify(picked));
    } catch (e) {
      /* ignore */
    }
  }
  // the bags cleaned against the library, plus the folders you have not put in a bag
  function bagsView() {
    const G = window.SmarGroups;
    const r = G.cleanTree(bagsRaw(), S.snap.sessions);
    const byId = new Map(S.snap.sessions.map((x) => [String(x.id), x]));
    // the folders of a bag or line are in order, 01, 02, 03 …, until you drag them into your own order
    const nameOf = (id) => String((byId.get(String(id)) || { name: '' }).name);
    // picture folders first, then the folders with only videos
    const isVidFolder = (id) => {
      const x = byId.get(String(id));
      return x && x.count > 0 && x.videos === x.count ? 1 : 0;
    };
    G.walkTree(r.tree, (n) => !n.manual && n.sessions.sort((a, b) => isVidFolder(a) - isVidFolder(b) || nameOf(a).localeCompare(nameOf(b), undefined, { numeric: true, sensitivity: 'base' })));
    return { tree: r.tree, loose: r.loose.map((id) => byId.get(String(id))).filter(Boolean), byId };
  }
  // where each session belongs, in the words of the left column: "Level-02-B · 1-10" (bag, then line)
  function sessPlaces() {
    const v = bagsView();
    const out = new Map();
    const walk = (nodes, above) => nodes.forEach((n) => {
      const here = n.name ? above.concat(n.name) : above;
      n.sessions.forEach((id) => out.set(String(id), here.join(' · ')));
      walk(n.kids, here);
    });
    walk(v.tree, []);
    // no bags at all: the left column shows your folders, so the folder it sits in
    if (!v.tree.length) S.snap.sessions.forEach((x) => out.set(String(x.id), String(x.path || '').split('/').map((t) => t.trim()).filter(Boolean).slice(-2, -1).join('')));
    return out;
  }
  function bagSessions(node) {
    const byId = new Map(S.snap.sessions.map((x) => [String(x.id), x]));
    return window.SmarGroups.treeSessions(node).map((id) => byId.get(String(id))).filter(Boolean);
  }
  function shutBags() {
    try {
      const v = JSON.parse(localStorage.getItem('bagShut') || '[]');
      return Array.isArray(v) ? v.map(String) : [];
    } catch (e) {
      return [];
    }
  }
  function setShutBags(list) {
    try {
      localStorage.setItem('bagShut', JSON.stringify(list.map(String)));
    } catch (e) {
      /* ignore */
    }
  }
  function isShut(id) {
    return shutBags().indexOf(String(id)) >= 0;
  }
  function bagOpen(id) {
    const m = groupOpenMap();
    return m['bag:' + id] !== undefined ? m['bag:' + id] : true;
  }


  function catIsOpen(c) {
    const m = groupOpenMap();
    return m['cat:' + c.id] !== undefined ? m['cat:' + c.id] : true;
  }

  function groupOpenMap() {
    try {
      return JSON.parse(localStorage.getItem('groupOpen') || '{}');
    } catch (e) {
      return {};
    }
  }
  function groupIsOpen(g, total, firstKey) {
    const m = groupOpenMap();
    if (m[g.key] !== undefined) return m[g.key];
    if (total === 1) return true;
    return firstKey === g.key || (S.view === 'session' && g.sessions.some((s) => s.id === S.sid)); // first group and the open session's group start open
  }

  // ----- left column width -----
  function sideWidth() {
    try {
      const w = Number(localStorage.getItem('sideWidth'));
      return w >= 200 && w <= 560 ? w : 260;
    } catch (e) {
      return 260;
    }
  }

  function sideHidden() {
    try {
      return localStorage.getItem('sideHidden') === '1';
    } catch (e) {
      return false;
    }
  }

  function renderMiniPlayer() {
    if (!S.mini) return '';
    if (S.viewer && S.viewer.ids[S.viewer.i] === S.mini.id) return '';
    return `<div class="mini-player" id="minislot" data-id="${S.mini.id}" data-src="kvid://v/${S.mini.id}?t=${encodeURIComponent(videoType(S.mini.name))}">
      <div class="mini-vid"></div>
      <div class="mini-bar">
        <button class="vb" data-action="vid-toggle" id="vbPlay" aria-label="Play or pause">▶</button>
        <span class="mini-name" title="${esc(S.mini.name)}">${esc(S.mini.name)}</span>
        <span class="mini-time" id="vbTime">00:00</span>
        <button class="mini-btn" data-action="vid-mini-expand" title="Open full player" aria-label="Open full player">⤢</button>
        <button class="mini-btn" data-action="vid-mini-close" title="Close mini-player" aria-label="Close mini-player">×</button>
      </div>
    </div>`;
  }

  function renderApp() {
    const mini = renderMiniPlayer();
    if (sideHidden()) {
      return `<div class="app"><div class="side-rail"><button class="rail-btn small" data-action="open-jump" title="Search (⌘K)" aria-label="Search"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg></button><button class="rail-btn small ${S.view === 'allnotes' ? 'on' : ''}" data-action="open-notes" title="All notes" aria-label="All notes"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg></button><button class="rail-btn" data-action="toggle-side" title="Show the left column" aria-label="Show the left column">»</button></div><main class="main">${S.viewer ? '<div class="content" id="content" data-hidden="1"></div>' : renderMain()}</main>${renderDtab()}</div>${S.viewer ? renderViewer() : ''}${mini}${S.chartPeek ? renderChartPeek() : ''}${S.chartGrid ? renderChartGrid() : ''}${S.picker ? renderPicker() : ''}${S.jump ? renderJump() : ''}${S.lp ? renderLinkPick() : ''}${S.attAsk ? renderAttAsk() : ''}${S.attView ? renderAttView() : ''}${S.gpick ? renderGPick() : ''}${S.keys ? renderKeys() : ''}${S.sessNote ? renderSessNotePop() : ''}${S.ask ? renderAsk() : ''}`;
    }
    return `<div class="app">${renderSide()}<main class="main">${S.viewer ? '<div class="content" id="content" data-hidden="1"></div>' : renderMain()}</main>${renderDtab()}</div>${S.viewer ? renderViewer() : ''}${mini}${S.chartPeek ? renderChartPeek() : ''}${S.chartGrid ? renderChartGrid() : ''}${S.picker ? renderPicker() : ''}${S.jump ? renderJump() : ''}${S.lp ? renderLinkPick() : ''}${S.attAsk ? renderAttAsk() : ''}${S.attView ? renderAttView() : ''}${S.gpick ? renderGPick() : ''}${S.keys ? renderKeys() : ''}${S.srcMenu ? renderSrcMenu() : ''}${S.sessNote ? renderSessNotePop() : ''}${S.ask ? renderAsk() : ''}${S.kpick ? renderKPick() : ''}`;
  }

  function statusText() {
    if (S.progress) {
      const p = S.progress;
      if (p.step === 'pictures') return `Reading ${p.name} (${p.done + 1}/${p.total})…`;
      if (p.step === 'sessions') return 'Reading session folders…';
      return 'Reading themes…';
    }
    if (S.busy) return 'Saving…';
    if (S.queue > 0) return `Loading ${plural(S.queue, 'picture')}…`;
    return S.snap.updatedAt ? 'Up to date' : '';
  }

  // the status dot: green all saved, blue busy, amber waiting, red a problem
  // the gold dot of the logo is the light: green saved, blue working, gold waiting, red failed
  function brandLogo() {
    return `<svg class="logo brand-logo st-${footState()}" id="brandLogo" viewBox="0 0 120 120" role="img" aria-label="${esc(footFull())}"><title>${esc(footFull())}</title><rect x="1" y="1" width="118" height="118" rx="26" fill="#0C0E12" stroke="#3a3f49" stroke-width="2"/><g transform="translate(60 60) scale(1.42) translate(-60 -58)"><path class="logo-tag" d="M62 28H90V56L58 88L30 60Z" fill="none" stroke-width="10" stroke-linecap="round" stroke-linejoin="round"/><circle class="logo-dot" cx="74" cy="44" r="8"/></g></svg>`;
  }
  function footState() {
    if ((S.sync && S.sync.state === 'error') || (S.gsync && S.gsync.state === 'error')) return 'err';
    if (S.progress || S.busy) return 'busy';
    if ((S.sync && ['saving', 'pending', 'syncing'].indexOf(S.sync.state) >= 0) || (S.gsync && ['saving', 'pending', 'syncing'].indexOf(S.gsync.state) >= 0)) return 'wait';
    if (S.sync && S.sync.state === 'local' && !S.gsync) return 'local'; // Google Drive shown, saving to Google off: gold, nothing is pending
    return 'ok';
  }
  function footFull() {
    return [statusText(), ocrOn() ? ocrStatusText() : '', syncText(), S.google && S.google.syncOn ? gsyncText() : '']
      .map((x) => String(x || '').replace(/^[✓↑↻!]\s*/, '').trim())
      .filter(Boolean)
      .join(' · ');
  }
  // only when something needs your eye: a line above the row says what
  function footAlert() {
    const st = footState();
    if (st === 'ok') return '';
    if (st === 'busy') return statusText();
    const bad = S.sync && S.sync.state === 'error' ? syncText() : S.gsync && S.gsync.state === 'error' ? gsyncText() : syncText() || gsyncText();
    return String(bad || '').replace(/^[✓↑↻!]\s*/, '');
  }
  function updateFoot() {
    const dot = document.getElementById('brandLogo');
    const msg = document.getElementById('footMsg');
    if (!dot || !msg) return;
    dot.setAttribute('class', 'logo brand-logo st-' + footState());
    const ttl = dot.querySelector('title');
    if (ttl) ttl.textContent = footFull();
    dot.setAttribute('aria-label', footFull());
    const a = footAlert();
    msg.textContent = a;
    msg.classList.toggle('on', !!a);
  }

  function syncText() {
    if (!S.sync || !S.sync.text || (S.sync.state === 'local' && S.gsync)) return '';
    const icon = { ok: '✓', saving: '↑', pending: '↑', syncing: '↻', error: '!' }[S.sync.state] || '';
    return icon + ' ' + S.sync.text;
  }

  function sideOrder() {
    try {
      const o = JSON.parse(localStorage.getItem('sideOrder') || '{}');
      return o && typeof o === 'object' ? o : {};
    } catch (e) {
      return {};
    }
  }
  function setSideOrder(o) {
    try {
      localStorage.setItem('sideOrder', JSON.stringify(o));
    } catch (e) {
      /* ignore */
    }
  }
  // put a list in the order you dragged it into; anything new stays at the end
  function inMyOrder(list, key, idOf) {
    const want = sideOrder()[key];
    if (!want || !want.length) return list;
    const pos = new Map(want.map((k, i) => [String(k), i]));
    return list.slice().sort((a, b) => {
      const pa = pos.has(String(idOf(a))) ? pos.get(String(idOf(a))) : 1e6;
      const pb = pos.has(String(idOf(b))) ? pos.get(String(idOf(b))) : 1e6;
      return pa - pb;
    });
  }
  // dropping a row on another row in the left column
  function reorderSide(key, ids, moveId, beforeId) {
    const cur = ids.map(String).filter((x) => x !== String(moveId));
    const at = beforeId === null ? cur.length : Math.max(0, cur.indexOf(String(beforeId)));
    cur.splice(at, 0, String(moveId));
    const all = sideOrder();
    all[key] = cur;
    setSideOrder(all);
    render();
  }

  function sideShellWith(sessionsBlock) {
    const themes = catsInView()
      .slice()
      .sort(byName)
      .map(({ c }) => `<button class="nav ${S.view === 'theme' && S.tids.length === 1 && S.tids[0] === c.id ? 'on' : ''}" data-action="open-theme" data-id="${c.id}"><span class="dot" style="background:${esc(tagCol(c))}"></span><span class="grow">${esc(c.name)}</span><span class="cnt" title="${plural(countTheme(c.id), 'item')} with this theme">${countTheme(c.id)}</span></button>`)
      .join('');
    const st = statusText();
    const stObj = S.status || {};
    const drvInfo = stObj.source === 'google'
      ? { key: 'gdrive', label: 'G-Drive', tip: 'Active source: Google Drive' }
      : stObj.source === 'mac'
      ? { key: 'mac', label: 'Mac', tip: 'Active source: the folders you picked on this Mac (files come from kDrive)' }
      : stObj.hasToken
      ? { key: 'kdrive', label: 'Kdrive', tip: 'Active source: kDrive' }
      : { key: 'none', label: 'No drive', tip: 'Not connected — Settings → Library' };
    return `
    <aside class="side" style="width:${sideWidth()}px">
      <div class="side-grip" id="sideGrip" title="Drag to make the column wider or narrower" aria-hidden="true"></div>
      <div class="side-scroll">
        <div class="brand src-${drvInfo.key}" title="Logo or free space: start page · SmarTag: your shortcuts">${brandLogo()}<div class="brand-txt"><b class="brand-name" data-action="keys-open" title="Your shortcuts (or press ?)"><span class="bn-smar">Smar</span><span class="bn-tag">Tag</span></b></div><div class="brand-stack"><button class="brand-drv drv-${drvInfo.key}" data-action="src-menu" title="${esc(drvInfo.tip)} — click to change" aria-haspopup="menu" aria-expanded="${!!S.srcMenu}"><span class="drv-dot"></span><span>${drvInfo.label}</span><span class="drv-car" aria-hidden="true">▾</span></button><button class="brand-jump" data-action="open-jump" title="Search tags, notes, takeaways, sessions (⌘K)" aria-label="Search (⌘K)"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><span>⌘K</span></button></div></div>
        ${sessionsBlock}
      </div>
      ${themesFolded() ? '' : `<div class="side-fixed"><div class="sec">${themes ? `<div class="side-themes tb-${themeLayout()}" style="--rows:${Math.ceil(visCats().length / 2)}">${themes}</div>` : '<div class="hint" style="padding:0 8px">No themes yet — add one</div>'}</div></div>`}
      <div class="side-foot${sideFootHidden && footAutoOn() && !S.toolsOpen ? ' autohide' : ''}">
        <div class="foot-msg ${footAlert() ? 'on' : ''}" id="footMsg" data-action="set-stab" data-tab="accounts" title="Open Settings → Library">${footAlert() ? esc(footAlert()) : ''}</div>
        <div class="foot-row one">
          <button class="fbtn notes-fbtn ${S.view === 'allnotes' ? 'on' : ''}" data-action="open-notes" title="All your notes${noteCount() ? ` (${noteCount()})` : ''}" aria-label="All notes"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H6a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9z"/><path d="M14 3v6h6M8 13h8M8 17h5"/></svg></button>
          <button class="fbtn tools-btn ${S.view === 'manage' ? 'on' : ''}" data-action="toggle-manage" aria-pressed="${S.view === 'manage'}" title="${S.view === 'manage' ? 'Back from New / Edit tags' : 'New / Edit tags'}" aria-label="New and edit tags"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 12V4h8l9 9a2 2 0 0 1 0 2.8l-5.2 5.2a2 2 0 0 1-2.8 0L3 12z"/><circle cx="7.5" cy="8.5" r="1"/></svg></button>
          <button class="fbtn wide ${themesFolded() ? 'on' : ''}" data-action="fold-themes" title="${themesFolded() ? 'Show the themes again' : 'Fold the themes away'}" aria-label="Fold the themes away" aria-pressed="${themesFolded()}">${foldSvg()}</button>
          <button class="fbtn" data-action="refresh" ${S.progress ? 'disabled' : ''} title="Refresh — check kDrive for new sessions and pictures" aria-label="Refresh"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 11a8 8 0 1 0-2.3 5.7"/><path d="M20 4v7h-7"/></svg></button>
          <button class="fbtn ${S.view === 'settings' ? 'on' : ''}" data-action="open-settings" title="Settings" aria-label="Settings"><svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3h0a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5h0a1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8v0a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
          <button class="fbtn hide-side" data-action="toggle-side" title="Hide the left column" aria-label="Hide the left column"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 17l-5-5 5-5"/><path d="M18 17l-5-5 5-5"/></svg></button>
        </div>
      </div>
    </aside>`;
  }

  function renderSide() {
    const roots = S.snap.roots || [];
    let ordKey = '';
    // one list of sessions, in the order you dragged them into
    const rowsOf = (list, key) => {
      ordKey = key;
      const out = (key.startsWith('bag:') ? list : inMyOrder(list, key, (x) => x.id)).map(navFor).join(''); // a bag keeps its own order
      ordKey = '';
      return out;
    };
    const navFor = (s) => {
      const col = sessColor(s);
      const on = S.view === 'session' && S.sid === s.id;
      const allVid = s.count > 0 && s.videos === s.count;
      const note = sessNoteText(s);
      const hasSum = sessHasSummary(s);
      const tip = note && sessNoteHoverOn() ? '' : s.name + (hasSum ? '\n≡ Has a summary' : '') + (note ? '\n✎ ' + note.split('\n').filter((l) => l.trim()).slice(0, 2).join(' · ').slice(0, 120) : '\nRight-click: note');
      const mp = [];
      if (s.asks) mp.push(`<span class="sm-q" aria-label="${s.asks} questions">?${s.asks}</span>`);
      if (s.stars) mp.push(`<span class="sm-s" aria-label="${s.stars} important">★${s.stars}</span>`);
      if (note) mp.push('<span class="sm-p" aria-label="has a note">✎</span>');
      if (hasSum) mp.push(`<span class="sm-sum" data-action="open-session-summary" data-id="${s.id}" role="button" tabindex="0" title="Open the summary" aria-label="Open the summary">≡</span>`);
      return `<button class="nav sess sdrag ${allVid ? 'is-vid' : ''} ${on ? 'on' : ''} ${S.sessNote && S.sessNote.id === s.id ? 'rc' : ''}" data-action="open-session" data-id="${s.id}" draggable="true" data-ord="${esc(ordKey)}" style="--c:${col}"${tip ? ` title="${esc(tip)}"` : ''}><span class="sicon">${allVid ? ICON_VID : ICON_PIC}</span><span class="grow">${esc(s.name)}</span>${mp.length ? `<span class="smeta-pill">${mp.join('')}</span>` : ''}<span class="n">${s.count}</span></button>`;
    };
    // the folders of a bunch of sessions, as they really sit in the drive
    const folderHtml = (list, depth) => {
      const G = window.SmarGroups;
      const nodes = G.treeFromSessions(list, G.commonDepth(S.snap.sessions));
      const placed = new Set();
      G.walkTree(nodes, (n) => n.sessions.forEach((id) => placed.add(String(id))));
      const byId = new Map(list.map((x) => [String(x.id), x]));
      const draw = (ns, d) =>
        ns
          .map((n) => {
            const mine = G.treeSessions(n).map((id) => byId.get(String(id))).filter(Boolean);
            if (!mine.length) return '';
            const key = 'f:' + n.name + ':' + mine.length;
            const map = groupOpenMap();
            const open = map[key] !== undefined ? map[key] : true;
            return `<button class="ghead ${open ? 'gopen' : ''}" data-action="toggle-group" data-key="${esc(key)}" aria-expanded="${open}" style="padding-left:${14 + d * 12}px" title="${esc(n.name)}">
                <svg class="gchev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
                <span class="grow">${esc(n.name)}</span><span class="n">${mine.length}</span></button>
              ${open ? `<div class="gbody" style="padding-left:${d * 10}px">${draw(n.kids, d + 1)}${rowsOf(n.sessions.map((id) => byId.get(String(id))).filter(Boolean), 'f:' + n.id + ':' + n.name)}</div>` : ''}`;
          })
          .join('');
      return draw(nodes, depth || 0) + list.filter((x) => !placed.has(String(x.id))).map(navFor).join('');
    };


    const bags = bagsView();
    const lineCols = pickedColors().b; // the colour you gave a line shows on the line itself
    // a bag, the bags inside it, then its folders
    const bagHtml = (nodes, depth) =>
      nodes
        .map((n) => {
          const mine = bagSessions(n);
          const open = bagOpen(n.id);
          const inner = () => {
            const list = n.sessions.map((id) => bags.byId.get(String(id))).filter(Boolean);
            const own = rowsOf(list, 'bag:' + n.id);
            const kids = bagHtml(n.kids, depth + 1);
            if (!n.kids.some((k) => k.line)) return kids + own;
            // folders that are in no line: before the lines, or at the end after a small gap
            return n.ownLast && own ? `${kids}<div class="bl-end"></div>${own}` : own + kids;
          };
          if (n.line)
            return `<div class="sec line-sec">
              <button class="bline ${open ? 'copen' : ''} ${isHex(lineCols[n.id]) ? 'has-lc' : ''}" data-action="toggle-bag" data-id="${esc(n.id)}" aria-expanded="${open}" style="padding-left:${8 + depth * 12}px${isHex(lineCols[n.id]) ? `;--lc:${lineCols[n.id]}` : ''}" title="${esc(n.name || 'Line')}">
                <i class="bl-rule"></i>
                <svg class="gchev" width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
                ${n.name ? `<span class="bl-name">${esc(n.name)}</span>` : ''}<i class="bl-rule"></i>
              </button>
              ${open ? inner() : ''}
            </div>`;
          return `<div class="sec cat">
            <button class="chead ${open ? 'copen' : ''}" data-action="toggle-bag" data-id="${esc(n.id)}" aria-expanded="${open}" style="padding-left:${8 + depth * 12}px" title="${esc(n.name)}">
              <svg class="gchev" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
              <span class="grow">${esc(n.name)}</span>${n.note ? '<span class="snmark" style="letter-spacing:0">✎</span>' : ''}<span class="n">${mine.length}</span>
            </button>
            ${open
              ? inner() +
                (n.kids.length || n.sessions.length ? '' : '<div class="hint" style="padding:0 8px 4px 26px">empty — drag folders in, in Settings</div>')
              : ''}
          </div>`;
        })
        .join('');
    // bags only: a folder you have not put in a bag is not shown here. Without any bag, your folders are the list.
    const looseBlock = bags.loose.length && !bags.tree.length
      ? `<div class="sec cat"><div class="sec-head"><span>SESSIONS</span><span>${bags.loose.length}</span></div>${folderHtml(bags.loose, 0)}</div>`
      : '';
    const sessionsBlock = (bagHtml(bags.tree, 0) + looseBlock) || '<div class="hint" style="padding:0 8px">No sessions yet</div>';
    return sideShellWith(sessionsBlock);

  }

  function currentGroups() {
    if (S.view === 'session') {
      const s = session(S.sid);
      if (!s) return [];
      const all = S.snap.files[s.id] || [];
      let list = all;
      if (S.onlyStar) {
        const starred = list.filter((f) => f.star);
        if (starred.length) list = starred; // no important ones left: show everything again
      }
      if (S.onlyAsk) {
        const asked = list.filter((f) => f.ask);
        if (asked.length) list = asked;
      }
      if (S.sessTids && S.sessTids.length) {
        list = list.filter((f) => S.sessTids.every((tid) => f.categories.includes(tid)));
      }
      return [{ head: null, files: list }];
    }
    const vis = new Set(visCats().map((c) => c.id));
    const nq = S.noteQ.toLowerCase();
    const match =
      S.view === 'star'
        ? (f) => f.star
        : S.view === 'ask'
        ? (f) => f.ask
        : S.view === 'untagged'
        ? (f) => !f.categories.some((c) => vis.has(c))
        : S.view === 'notes'
          ? (f) => hasWords(f, nq) || S.ocrHits.has(f.id)
          : (f) => S.tids.length > 0 && onlyFits(f, S) && S.tids.every((t) => f.categories.indexOf(t) >= 0);
    return S.snap.sessions
      .map((s) => {
        const files = (S.snap.files[s.id] || []).filter(match);
        const d = sessionDate(s.name);
        return { head: { sid: s.id, title: s.name, meta: (d ? d + ' · ' : '') + countLabel(files) }, files };
      })
      .filter((g) => g.files.length);
  }

  function sessTopBag(s) {
    if (!s) return '';
    const sid = String(s.id);
    const hasSid = (node) =>
      (node.sessions || []).some((id) => String(id) === sid) ||
      (node.kids || []).some(hasSid);
    for (const top of bagsRaw() || []) {
      if (!top.line && hasSid(top)) return top.name || '';
    }
    return '';
  }

  function renderMain() {
    if (S.view === 'manage') return renderTop('Your themes', 'Saved on this Mac and in one file in kDrive (_SmarTag-themes.json). Pictures, comments and categories are never changed.', '') + `<div class="content" id="content">${renderManage()}</div>`;
    if (S.view === 'settings') return renderTop('Settings', '', '') + `<div class="content" id="content">${renderSettings()}</div>`;
    if (S.view === 'home') {
      S.visibleIds = [];
      return renderHome();
    }
    if (S.view === 'allnotes') return renderTop('All notes', `${plural(noteCount(), 'video or picture', 'videos and pictures')} with notes · click a time to open the video right there`, '') + `<div class="content" id="content">${renderAllNotes()}</div>`;

    const groups = currentGroups();
    S.visibleIds = [];
    groups.forEach((g) => g.files.forEach((f) => S.visibleIds.push(f.id)));
    const total = S.visibleIds.length;

    let title = '';
    let sub = '';
    let right = '';
    let subPre = '';
    if (S.view === 'session') {
      const s = session(S.sid);
      const bagNm = s ? sessTopBag(s) : '';
      title = s ? `${bagNm ? `<span class="top-bag">${esc(bagNm)} ›</span> ` : ''}${esc(s.name)}` : 'No session';
      const d = s ? sessionDate(s.name) : '';
      sub = countLabel(s ? S.snap.files[s.id] || [] : []) + (d ? ' · ' + d : '');
      const used = new Map();
      (s ? S.snap.files[s.id] || [] : []).forEach((f) => f.categories.forEach((c) => used.set(c, (used.get(c) || 0) + 1)));
      const sel = S.sel.size;
      const starsHere = (s ? S.snap.files[s.id] || [] : []).filter((f) => f.star).length;
      const starChip = starsHere
        ? `<button class="chip chip-btn chip-star ${S.onlyStar ? 'on' : ''}" data-action="only-star" aria-pressed="${!!S.onlyStar}" title="${S.onlyStar ? 'Showing only the important ones — click to show all' : 'Show only the important ones of this session'}">★ Important <span class="ccnt">${starsHere}</span></button><span class="chip-sep" aria-hidden="true"></span>`
        : '';
      const asksHere = (s ? S.snap.files[s.id] || [] : []).filter((f) => f.ask).length;
      const askChip = asksHere
        ? `<button class="chip chip-btn chip-ask ${S.onlyAsk ? 'on' : ''}" data-action="only-ask" aria-pressed="${!!S.onlyAsk}" title="${S.onlyAsk ? 'Showing only the questions — click to show all' : 'Show only the questions of this session'}">? Questions <b>${asksHere}</b></button>`
        : '';
      const activeSessTids = new Set(S.sessTids || []);
      const chips = [...used.keys()]
        .map(cat)
        .filter((c) => c && isVisible(c))
        .map(
          (c) => {
            const on = activeSessTids.has(c.id);
            return `<button class="chip chip-btn ${on ? 'on' : ''}" style="${on ? `background:${tagCol(c)};color:#131416;border-color:${tagCol(c)}` : chipStyle(c)}" data-action="chip-theme" data-id="${c.id}" aria-pressed="${on}" title="${sel ? 'Tag the ' + plural(sel, 'selected item') + ' as ' + esc(c.name) : on ? 'Filtering this folder by ' + esc(c.name) + ' — click to clear' : 'Filter this folder by ' + esc(c.name)}">${esc(c.name)} <span class="ccnt">${used.get(c.id)}</span></button>`;
          }
        )
        .join('');
      const clearChip = activeSessTids.size ? `<button class="chip chip-btn chip-clear" data-action="sess-tids-clear" title="Clear tag filter">× All</button>` : '';
      right = chips || starChip || askChip
        ? (subPre = `<button class="topics-tog" data-action="toggle-topics" aria-expanded="${!topicsShut() || !!sel || !!activeSessTids.size}" title="${topicsShut() ? 'Show the topics' : 'Hide the topics'}"><svg class="hc-tri ${topicsShut() && !sel && !activeSessTids.size ? 'shut' : ''}" width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M1.8 3.2L5 7l3.2-3.8z"/></svg><span>${sel ? plural(sel, 'item') + ' selected:' : 'Topics'}</span></button><span class="sep">|</span>`, topicsShut() && !sel && !activeSessTids.size ? '' : `<div class="row topics-row"><div class="chips ${activeSessTids.size ? 'has-filter' : ''}">${starChip}${askChip}${chips}${clearChip}</div></div>`)
        : '';
    } else if (S.view === 'star') {
      title = '★ Important';
      sub = `${plural(total, 'item')} in ${plural(groups.length, 'session')} · press i on a picture to mark or unmark it`;
    } else if (S.view === 'ask') {
      title = '? Questions';
      sub = `${plural(total, 'item')} in ${plural(groups.length, 'session')} · press q on a picture to mark or unmark it`;
    } else if (S.view === 'untagged') {
      title = 'Untagged';
      sub = `${plural(total, 'item')} in ${plural(groups.length, 'session')} · no theme yet`;
    } else if (S.view === 'notes') {
      title = 'All results for “' + esc(S.noteQ) + '”';
      sub = (total ? `${plural(total, 'item')} from ${plural(groups.length, 'session')} · ` : '') + 'in notes, summaries, takeaways and names';
    } else {
      const cs = S.tids.map(cat).filter(Boolean);
      title = onlyNames(S).map((x) => x + ' <span class="hint">+</span> ').join('') + cs.map((c) => `<span class="dot" style="width:14px;height:14px;background:${esc(tagCol(c))}"></span>${esc(c.name)}`).join(' <span class="hint">+</span> ');
      sub = `${plural(total, 'item')} from ${plural(groups.length, 'session')} · oldest first`;
    }

    // big views (Untagged, a theme across all sessions…): build the first PAGE cards, more while scrolling.
    // Everything else (⌘A, ← → in the large view, shift-click) still works on all items.
    const viewKey = [S.view, S.sid, S.tids.join('+'), S.noteQ, S.onlyStar, S.onlyAsk, S.onlyNote].join('|');
    if (viewKey !== S.limitKey) {
      S.limitKey = viewKey;
      S.renderLimit = PAGE;
    }
    let budget = S.renderLimit;
    const shown = [];
    for (const g of groups) {
      if (budget <= 0) break;
      const part = g.files.slice(0, budget);
      budget -= part.length;
      shown.push({ head: g.head, files: part });
    }
    const hidden = total - (S.renderLimit - Math.max(0, budget));

    let body;
    const curSess = S.view === 'session' ? session(S.sid) : null;
    const isVideoOnly = !!(curSess && curSess.videos === curSess.count && curSess.count > 0);
    if (isVideoOnly) {
      const mode = vidLayout();
      const allVids = (S.snap.files[curSess.id] || []).filter(isVid);
      const counts = {
        all: allVids.length,
        progress: allVids.filter((f) => !!vidPosGet(f.id) && !vidWatchedGet(f.id)).length,
        unwatched: allVids.filter((f) => !vidWatchedGet(f.id)).length,
        notes: allVids.filter((f) => !!(f.note || '').trim()).length,
        star: allVids.filter((f) => !!f.star).length,
        ask: allVids.filter((f) => !!f.ask).length,
      };
      const plSwitch = `<span class="seg pl-switch" role="group" aria-label="Video folder layout"><button class="seg-b wide ${mode === 'playlist' ? 'on' : ''}" data-action="vid-layout" data-mode="playlist" title="Course Playlist view" aria-pressed="${mode === 'playlist'}">☰ Playlist</button><button class="seg-b wide ${mode === 'grid' ? 'on' : ''}" data-action="vid-layout" data-mode="grid" title="Thumbnail Grid view" aria-pressed="${mode === 'grid'}">▦ Grid</button><button class="seg-b wide ${mode === 'small' ? 'on' : ''}" data-action="vid-layout" data-mode="small" title="Small thumbnails, about half the size" aria-pressed="${mode === 'small'}">⊞ Small</button></span>`;
      const plPills = [
        ['all', 'All'],
        ['progress', 'In Progress'],
        ['unwatched', 'Unwatched'],
        ['notes', 'Has Notes'],
        ['star', '★ Important'],
        ['ask', '? Questions'],
      ]
        .map(([k, lbl]) => `<button class="kpill ${S.plFilter === k ? 'on' : ''}" data-action="pl-filter" data-filter="${k}" aria-pressed="${S.plFilter === k}">${lbl} <b>${counts[k]}</b></button>`)
        .join('');
      subPre = `${plSwitch}<span class="sep">|</span>` + subPre;

      if (!groups.length || !total) {
        body = `<div class="empty">Nothing in this session.</div>`;
      } else if (mode === 'playlist') {
        const filteredRows = [];
        for (const g of shown) {
          for (const f of g.files) {
            const watched = vidWatchedGet(f.id);
            const pos = vidPosGet(f.id);
            const meta = {
              inProgress: !!pos && !watched,
              watched,
              hasNotes: !!(f.note || '').trim(),
              star: !!f.star,
              ask: !!f.ask,
            };
            if (window.SmarVideo && !window.SmarVideo.matchPlaylistFilter(S.plFilter, meta)) continue;
            filteredRows.push(f);
          }
        }
        const rowsHtml = filteredRows.map((f, idx) => {
          const watched = vidWatchedGet(f.id);
          const pos = vidPosGet(f.id);
          const rawDur = (pos && pos.d) || vidDurGet(f.id) || 0;
          const note = f.note || '';
          const skips = window.SmarVideo ? window.SmarVideo.parseSkipZones(note) : [];
          const marks = timeMarks(note);
          const effDur = rawDur && skips.length && window.SmarVideo ? window.SmarVideo.effectiveDuration(rawDur, skips) : 0;
          const pct = pos && pos.d ? Math.min(100, Math.round((pos.t / pos.d) * 100)) : watched ? 100 : 0;
          const tagsHtml = f.categories
            .map(cat)
            .filter((c) => c && isVisible(c))
            .map((c) => `<span class="chip" style="${chipStyle(c)}">${esc(c.name)}</span>`)
            .join('');
          const openCh = !!S.plOpen[f.id];
          return `
          <div class="pl-row ${watched ? 'watched' : ''} ${S.sel.has(f.id) ? 'sel' : ''}" data-id="${f.id}">
            <div class="pl-main">
              <button class="pl-chk ${watched ? 'on' : ''}" data-action="pl-watched" data-id="${f.id}" title="${watched ? 'Watched (click to unmark)' : 'Mark as watched'}" aria-pressed="${watched}">${watched ? '✓' : ''}</button>
              <button class="pl-thumb" data-action="open-at" data-id="${f.id}" title="Play ${esc(f.name)}">
                <img loading="lazy" alt="" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}">
                <span class="vbadge"><svg width="10" height="10" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg></span>
              </button>
              <div class="pl-info" data-action="open-at" data-id="${f.id}">
                <div class="pl-title-row">
                  <span class="pl-idx">${String(idx + 1).padStart(2, '0')}</span>
                  <span class="pl-name">${esc(f.name)}</span>
                  ${f.star ? '<span class="pl-mark star" title="Important">★</span>' : ''}
                  ${f.ask ? '<span class="pl-mark ask" title="Question">?</span>' : ''}
                </div>
                <div class="pl-meta">
                  ${pos ? `<span class="pl-pos">⏸ ${fmtTime(pos.t)} / ${fmtTime(pos.d)}</span>` : rawDur ? `<span>${fmtTime(rawDur)}</span>` : ''}
                  ${effDur && effDur < rawDur && window.SmarVideo ? `<span class="pl-eff" title="Excluding Skip Zones">✂ ${window.SmarVideo.formatShortDur(effDur)} trading (${window.SmarVideo.formatShortDur(rawDur)} raw)</span>` : ''}
                  ${skips.length && !rawDur ? `<span class="pl-eff">✂ ${plural(skips.length, 'skip zone')}</span>` : ''}
                  ${f.take ? `<span class="pl-take">· ${esc(f.take)}</span>` : ''}
                </div>
                ${pct > 0 ? `<div class="pl-bar"><span style="width:${pct}%"></span></div>` : ''}
              </div>
              <div class="pl-right">
                <div class="pl-tags">${tagsHtml}</div>
                ${marks.length ? `<button class="btn small pl-ch-btn ${openCh ? 'on' : ''}" data-action="pl-expand" data-id="${f.id}" aria-expanded="${openCh}" title="Show timestamp notes">${openCh ? '▾' : '▸'} ${marks.length}</button>` : ''}
              </div>
            </div>
            ${openCh && marks.length ? `<div class="pl-chapters">${marks.map((m) => `<button class="mark" data-action="open-at" data-id="${f.id}" data-t="${m.t}"><b>${esc(m.label)}</b>${m.text ? ' ' + esc(m.text) : ''}</button>`).join('')}</div>` : ''}
          </div>`;
        }).join('');
        body = `<div class="kpills pl-pills">${plPills}</div>` + (rowsHtml ? `<div class="pl-list">${rowsHtml}</div>` : `<div class="empty">No videos match this filter.</div>`);
        if (hidden > 0) body += `<div class="more-sentinel" id="moreSentinel">Showing ${total - hidden} of ${total} · more appear as you scroll</div>`;
      } else {
        body = shown
          .map((g) => `<section>${g.head ? `<div class="group-head"><b>${esc(g.head.title)}</b><span>${esc(g.head.meta)}</span>${g.head.sid !== undefined ? `<button class="gh-jump" data-action="gh-open-session" data-id="${g.head.sid}" title="Open folder ${esc(g.head.title)}" aria-label="Open folder ${esc(g.head.title)}"><svg width="9" height="9" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2.5 1.5l5 3.5-5 3.5z"/></svg></button>` : ''}</div>` : ''}<div class="grid${mode === 'small' ? ' grid-small' : ''}">${g.files.map(card).join('')}</div></section>`)
          .join('');
        if (hidden > 0) body += `<div class="more-sentinel" id="moreSentinel">Showing ${total - hidden} of ${total} · more appear as you scroll</div>`;
      }
    } else if (S.view === 'session' && curSess && !isVideoOnly && S.sessTab === 'summary') {
      const hasSum = sessHasSummary(curSess);
      const sumSwitch = `${sumSwitchHtml(S.sessTab)}`;
      subPre = `${sumSwitch}<span class="sep">|</span>` + subPre;
      body = renderStudySheet(curSess, true);
    } else if (!groups.length || !total) {
      if (S.view === 'session' && curSess && !isVideoOnly) {
        const hasSum = sessHasSummary(curSess);
        subPre = `${sumSwitchHtml('grid')}<span class="sep">|</span>` + subPre;
      }
      body = `<div class="empty">${S.view === 'session' ? (S.snap.sessions.length ? 'Nothing in this session.' : 'No sessions found in this folder.<br><br><button class="btn primary" data-action="change-folder">Change folder</button>') : 'Nothing here yet.'}</div>`;
    } else {
      if (S.view === 'session' && curSess && !isVideoOnly) {
        const hasSum = sessHasSummary(curSess);
        subPre = `${sumSwitchHtml('grid')}<span class="sep">|</span>` + subPre;
      }
      const isResult = S.view !== 'session'; // a tag, Important, Questions, Untagged, words in notes
      if (isResult && total) subPre = resSwitchHtml() + '<span class="sep">|</span>' + subPre;
      const smallPics = (isResult || (curSess && !isVideoOnly)) && picLayout() === 'small';
      body = shown
        .map((g) => `<section>${g.head ? `<div class="group-head"><b>${esc(g.head.title)}</b><span>${esc(g.head.meta)}</span>${g.head.sid !== undefined ? `<button class="gh-jump" data-action="gh-open-session" data-id="${g.head.sid}" title="Open folder ${esc(g.head.title)}" aria-label="Open folder ${esc(g.head.title)}"><svg width="9" height="9" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M2.5 1.5l5 3.5-5 3.5z"/></svg></button>` : ''}</div>` : ''}<div class="grid${smallPics ? ' grid-small' : ''}">${g.files.map(card).join('')}</div></section>`)
        .join('');
      if (hidden > 0) body += `<div class="more-sentinel" id="moreSentinel">Showing ${total - hidden} of ${total} · more appear as you scroll</div>`;
    }
    if (S.view === 'notes') {
      const q = S.noteQ.toLowerCase();
      const sumHits = S.snap.sessions.filter((s) => {
        const txt = sessSummaryPlain(s);
        return txt && (!q || txt.toLowerCase().includes(q));
      });
      const hits = S.snap.sessions.filter((s) => (s.note || '').toLowerCase().includes(q) && (s.note || '').trim());
      const named = q ? S.snap.sessions.filter((s) => s.name.toLowerCase().includes(q)) : [];
      let pre = '';
      if (named.length) {
        const nlist = named.map((s) => `<button class="snote-hit" data-action="open-session" data-id="${s.id}"><b>${esc(s.name)}</b><span>${esc(countLabel(S.snap.files[s.id] || []))}</span></button>`).join('');
        pre += `<section><div class="group-head"><b>Sessions</b><span>${plural(named.length, 'session')}</span></div>${nlist}</section>`;
      }
      if (sumHits.length) {
        const slist = sumHits.map((s) => `<button class="snote-hit" data-action="open-session-summary" data-id="${s.id}"><b>${esc(s.name)}</b><span>≡ ${esc(sessSummaryPlain(s).replace(/\s+/g, ' ').slice(0, 160))}</span></button>`).join('');
        pre += `<section><div class="group-head"><b>Summaries</b><span>${plural(sumHits.length, 'session')}</span></div>${slist}</section>`;
      }
      if (hits.length) {
        const list = hits.map((s) => `<button class="snote-hit" data-action="open-session" data-id="${s.id}"><b>${esc(s.name)}</b><span>✎ ${esc((s.note || '').replace(/\s+/g, ' ').slice(0, 160))}</span></button>`).join('');
        pre += `<section><div class="group-head"><b>Session notes</b><span>${plural(hits.length, 'session')}</span></div>${list}</section>`;
      }
      if (pre) body = pre + (total ? body : '');
    }
    const backBtn = S.view === 'session' && S.searchBack
      ? `<button class="gh-jump gh-back" data-action="search-back" title="Back to ${esc(S.searchBack.label || 'search')}" aria-label="Back to ${esc(S.searchBack.label || 'search')}"><svg width="10" height="10" viewBox="0 0 10 10" fill="currentColor" aria-hidden="true"><path d="M7.5 1.5l-5 3.5 5 3.5z"/></svg></button>`
      : (S.view === 'notes' || S.view === 'untagged' || S.view === 'star' || S.view === 'ask' ? `<button class="btn small" data-action="go-home">← Back (Esc)</button>` : '');
    const mainArea = `<div class="content" id="content">${body}</div>`;
    return renderTop(title, sub, `<div class="rh-right">${backBtn}${renderToolbar()}</div>`, subPre, right) + mainArea;
  }

  // the start page: nothing open, an overview of every session (and how much of it is tagged)
  // lock the open note: save what was typed right away
  function saveBagNote(t) {
    const b = bagsRaw();
    let changed = false;
    window.SmarGroups.walkTree(b, (n) => {
      if (String(n.id) !== String(t.dataset.bag) || String(n.note || '') === String(t.value || '')) return;
      n.note = String(t.value || '');
      changed = true;
    });
    if (changed) setBags(b);
  }
  function lockNotes() {
    const k = S.noteUnlock;
    if (!k) return;
    if (k.startsWith('cat-')) {
      const t = document.querySelector(`textarea[data-cat="${k.slice(4)}"][data-field=note]`);
      if (t) saveCatNote(t);
      const b = document.querySelector(`textarea[data-bag="${CSS.escape(k.slice(4))}"][data-field=note]`);
      if (b) saveBagNote(b);
    } else {
      const id = Number(k.split('-')[1]);
      if (S.sessDraft[id] !== undefined) {
        clearTimeout(sessTimers[id]);
        saveSessNote(id);
      }
    }
    S.noteUnlock = null;
  }

  function saveCatNote(t) {
    const c = categoriesList();
    const x = c.find((k) => String(k.id) === t.dataset.cat);
    if (x) x.note = t.value.trim() ? t.value : '';
    setCategories(c);
  }

  // ----- notes for session folders -----
  function sessNoteText(s) {
    return S.sessDraft[s.id] !== undefined ? S.sessDraft[s.id] : s.note || '';
  }
  function noteRows(text, min, max) {
    return Math.max(min, Math.min(max, String(text || '').split('\n').length + 1));
  }
  const LOCK_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>';
  const UNLOCK_SVG = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 7.5-2"/></svg>';
  function noteLockBtn(key) {
    const open = S.noteUnlock === key;
    return `<button class="nlock ${open ? 'unlocked' : ''}" data-action="note-lock" data-key="${key}" aria-pressed="${open}" aria-label="${open ? 'Lock (stop editing)' : 'Unlock to edit'}" title="${open ? 'Editing — click to lock' : 'Locked — click to edit'}">${open ? UNLOCK_SVG : LOCK_SVG}</button>`;
  }
  function noteRead(text, empty) {
    return text.trim() ? `<div class="note-read">${esc(text).replace(/\n/g, '<br>')}</div>` : `<div class="note-read nr-empty">${empty}</div>`; // not "empty": that class is the big empty-page box
  }

  // the note card of a folder, the same whether you right-click it or it shows by itself on hover
  function noteCardHtml(s, editing) {
    const text = sessNoteText(s);
    const col = sessColor(s); // the header takes the folder's own colour, as on the left
    return `<div class="snote-head has-fade" data-key="pop-${s.id}" style="--ss-hc:${col}"><b>${esc(s.name)}</b>${editing ? `<span class="snote-mode" style="color:${col}">✎ Editing</span>` : ''}<button class="x" data-action="snote-close" aria-label="Close" title="Close (Esc)">×</button></div>
      ${editing
        ? `<textarea id="sessNoteBox" data-focus="snote-pop-${s.id}" data-sid="${s.id}" rows="4" dir="auto" placeholder="Anything about this session: topic, context, homework…">${esc(text)}</textarea>`
        : text.trim()
          ? `<div class="note-read" dir="auto">${esc(text)}</div>`
          : '<div class="note-read nr-empty">No note yet</div>'}
      ${editing ? `<div class="snote-foot"><button class="nlock unlocked" data-action="note-lock" data-key="pop-${s.id}">🔒 Click to lock · Esc</button></div>` : ''}`;
  }
  // next to a row on the left
  function noteCardPos(r) {
    return { top: Math.max(8, Math.min(r.top - 8, window.innerHeight - 330)), left: Math.round(r.right + 10) };
  }
  function renderSessNotePop() {
    const s = session(S.sessNote.id);
    if (!s) return '';
    return `<div class="pop-back" data-action="snote-close"></div>
    <div class="snote-pop" role="dialog" aria-label="Note for ${esc(s.name)}" style="top:${S.sessNote.top}px;left:${S.sessNote.left}px">
      ${noteCardHtml(s, S.noteUnlock === 'pop-' + s.id)}
    </div>`;
  }
  // locked = reading, unlocked = writing
  function toggleNoteLock(key) {
    if (S.noteUnlock === key) {
      lockNotes();
      return render();
    }
    lockNotes(); // only one note open for editing at a time
    S.noteUnlock = key;
    render();
    const ta = key.startsWith('pop-') ? document.getElementById('sessNoteBox') : key.startsWith('inline-') ? document.getElementById('sessNoteInline') : document.querySelector(`textarea[data-bag="${CSS.escape(key.slice(4))}"][data-field=note]`);
    if (ta) {
      ta.focus();
      ta.setSelectionRange(ta.value.length, ta.value.length);
    }
  }
  function openSessNote(id, rowEl) {
    const r = rowEl.getBoundingClientRect();
    S.sessNote = Object.assign({ id }, noteCardPos(r));
    S.noteUnlock = null; // opens locked = reading
    render();
  }
  const sessTimers = {};
  function onSessNoteInput(el) {
    const id = Number(el.dataset.sid);
    S.sessDraft[id] = el.value;
    clearTimeout(sessTimers[id]);
    sessTimers[id] = setTimeout(() => saveSessNote(id), 700);
  }
  async function saveSessNote(id) {
    const text = S.sessDraft[id];
    if (text === undefined) return;
    try {
      S.snap = await api.setSessionNote(id, text);
      reindex();
      if (S.sessDraft[id] === text) delete S.sessDraft[id];
      render(); // ✎ marks, tiles; the cursor stays where it was
    } catch (err) {
      toast('Session note not saved: ' + err.message, true);
    }
  }

  // every keyboard shortcut in one place (? or the ⌨ button)
  const KEYS = [
    ['Everywhere', [
      ['? · click SmarTag (top left)', 'Show / hide this help'],
      ['⌘K', 'Search. ↑ ↓ move, ↵ opens, Tab next group, Esc closes'],
      ['⌘Z', 'Undo the last tagging (in Settings: the last change of your bags)'],
      ['Esc', 'Close / clear the selection'],
      ['Label at the top left', 'Choose Mac, kDrive or Google Drive'],
      ['Notes (bottom left)', 'All your notes. Press again to go back'],
      ['Click free space on the left', 'Start page'],
    ]],
    ['Search (⌘K) — capital or small', [
      ['psp', 'Everything with this tag'],
      ['psp smt', 'Only what has both tags'],
      ['Shift + click', 'Pick several tags in the list, ↵ when done'],
      ['imp', '★ Important · with tags: imp psp smt'],
      ['Q', '? Questions · with tags: Q psp'],
      ['an', 'All notes · with tags: an psp (these tags and a note)'],
      ['unt', 'Untagged'],
      ['str', 'Start page'],
      ['fake smt', 'Your own words: ↵ opens a page with all results (notes, summaries, takeaways, names)'],
      ['Summaries', 'The tab with every summary you have written'],
      ['Mouse on a result', 'Its picture, small'],
      ['Shift + Enter', 'All results, also when the word is a tag'],
    ]],
    ['Folders on the left', [
      ['↑ ↓', 'Previous / next folder'],
      ['Right-click', 'The note of this folder. Double-click its header to start or stop writing'],
      ['Drag', 'Put the folder in another place inside its bag or line'],
      ['Click a line (1-10)', 'Open / close the folders under it'],
    ]],
    ['Bags (Settings → Bags)', [
      ['Drag a folder', 'Onto a line, a bag, or to the bottom of the bag (no line)'],
      ['Drag beside a folder', 'Your own order: the gold line shows where it lands'],
      ['↓ 1-9', 'Sort again: pictures first, then videos'],
      ['Double-click the header', 'Open / close the note of the bag'],
      ['●', 'Colour of the bag, line or folder'],
      ['Save / Load template', 'Keep bags, lines and colours in a file'],
    ]],
    ['Pictures grid', [
      ['Click picture', 'Select / unselect'],
      ['Shift + click', 'Select a range'],
      ['⌘A', 'Select all'],
      ['Click grey area · Enter', 'Open large'],
      ['1 – 9', 'Theme on / off for the selection (number keys ON)'],
      ['1 then 2 quickly', 'Theme 12 (two digits)'],
      ['T', 'Find a theme by name, Enter = apply'],
      ['I', 'Mark / unmark important ★'],
      ['Q', 'Mark / unmark as a question ?'],
      ['Grid · Small', 'Size of the pictures, in folders and in search results'],
    ]],
    ['Large picture', [
      ['← →', 'Previous / next item'],
      ['+  −', 'Zoom in / out'],
      ['0', 'Zoom back to fit'],
      ['Mouse wheel · pinch', 'Zoom where the pointer is'],
      ['Double-click', 'Zoom 2.5× / back'],
      ['Drag', 'Move the zoomed picture'],
      ['1 – 9 · T', 'Theme on / off · find by name'],
      ['R', 'Copy themes from the previous picture'],
      ['I · Q', 'Important ★ · question ?'],
    ]],
    ['Video', [
      ['Space · Click', 'Play / pause'],
      ['Double-click', 'Full screen on / off'],
      ['← →', '10 seconds back / forward'],
      ['Shift + ← →', '20 seconds back / forward'],
      ['↑ ↓', 'Volume up / down'],
      [',  .', 'Step back / forward 1 frame (when paused)'],
      ['Shift + 0 / 2 / 3 · S', 'Speed 1× / 1.5× / 2× · S goes through all speeds'],
      ['N · ⌘Enter', 'Pause and write a note at this time · ⌘Enter plays on'],
      ['[  ]', 'Previous / next time in your notes'],
      ['Time in a note (01:28:00)', 'Click = jump there'],
      ['X', 'Start / end of a part to skip'],
      ['A · B', 'Repeat from A to B (press again to clear)'],
      ['L', 'Link a picture to this moment'],
      ['W', 'Watched ✓ on / off'],
      ['1 – 9 · T', 'Theme on / off · find by name'],
    ]],
    ['The dot in the logo', [
      ['Blue · Green · Gold', 'Ready: Mac · kDrive · Google Drive'],
      ['Red', 'Reading or saving, wait a moment'],
      ['Whole symbol red', 'Something failed'],
    ]],
  ];
  // one question window for everything that cannot be undone
  function askThen(q) {
    S.ask = q;
    render();
  }
  function renderAsk() {
    const q = S.ask;
    return `<div class="picker-back ask-back" data-action="ask-no"></div><div class="ask-pop" role="dialog" aria-label="${esc(q.title)}">
      <b style="font-size:16px">${esc(q.title)}</b>
      <div class="hint" style="margin-top:8px">${q.body}</div>
      <div class="row" style="margin-top:14px;justify-content:flex-end">
        <button class="btn" data-action="ask-no">Cancel</button>
        <button class="btn ${q.danger ? 'danger' : 'primary'}" data-action="ask-yes">${esc(q.yes || 'Yes')}</button>
      </div>
    </div>`;
  }

  function renderKPick() {
    return `<div class="picker-back" data-action="kpick-close"></div><div class="gpick" role="dialog" aria-label="Pick a kDrive folder">
      <div class="row" style="justify-content:space-between;align-items:center"><b style="font-size:15px">📁 Add folders from kDrive</b><button class="btn small" data-action="kpick-close">Close (Esc)</button></div>
      ${setupStep3()}</div>`;
  }

  // the help window: how to use SmarTag on the left (in Persian), the shortcuts on the right
  const HELP_FA = [
    ['SmarTag برای چیست؟', [
      'عکس‌ها و ویدیوهای شما همان‌جا که هستند می‌مانند. SmarTag فقط روی آن‌ها برچسب می‌گذارد.',
      'بعداً به جای گشتن در صدها پوشه، می‌پرسید «کدام عکس‌ها FVG دارند؟» و همان لحظه جواب می‌گیرید.',
    ]],
    ['جستجو (⌘K)', [
      'کلیدهای ⌘ و K را با هم بزنید و چند حرف بنویسید. Enter اولین مورد را باز می‌کند و Esc پنجره را می‌بندد.',
      'دو برچسب با هم: psp smt. فقط چیزهایی می‌آیند که هر دو را دارند.',
      'یا Shift را نگه دارید و در فهرست روی چند برچسب کلیک کنید.',
      'کوتاه‌نویسی: imp مهم‌ها · Q سؤال‌ها · an همهٔ یادداشت‌ها · unt بدون برچسب · str صفحهٔ شروع. حرف بزرگ و کوچک فرقی ندارد.',
      'با برچسب هم کار می‌کند: imp psp smt یعنی عکس‌های مهمی که هر دو برچسب را دارند.',
      'کلمه‌های خودتان، مثلاً fake smt، و بعد Enter: صفحه‌ای با همهٔ نتیجه‌ها باز می‌شود (یادداشت‌ها، نکته‌ها و نام‌ها).',
      'زبانهٔ Summaries همهٔ خلاصه‌هایی را که نوشته‌اید نشان می‌دهد.',
      'ماوس را روی یک نتیجه نگه دارید تا عکس کوچک آن را ببینید.',
      'اگر آن کلمه نام یک برچسب هم هست، برای همهٔ نتیجه‌ها Shift + Enter بزنید.',
    ]],
    ['Mac، kDrive یا Google Drive', [
      'روی نام بالای ستون چپ کلیک کنید و یکی را انتخاب کنید.',
      'Mac آبی، kDrive سبز و Google Drive طلایی است.',
      'Mac فقط پوشه‌هایی را نشان می‌دهد که روی همین مک انتخاب کرده‌اید. فایل‌ها از kDrive می‌آیند، پس اینترنت لازم است.',
      'برچسب‌ها، یادداشت‌ها و کیف‌ها با عوض کردن منبع از بین نمی‌روند.',
      'برنامه بدون kDrive هم باز می‌شود.',
    ]],
    ['نقطهٔ روی نشان برنامه', [
      'آبی، سبز یا طلایی: آماده است و رنگ همان منبع را دارد.',
      'قرمز: در حال خواندن یا ذخیره کردن. کمی صبر کنید.',
      'اگر خودِ نشان هم قرمز شود، یعنی کاری ناموفق بوده.',
      'اگر پایین ستون چپ نوشته شد «Saved on this Mac only»، برچسب‌ها فقط روی همین مک ذخیره شده‌اند. در Settings ← Library ذخیره در گوگل را روشن کنید.',
    ]],
    ['ستون چپ', [
      'پوشه‌ها در کیف‌ها و خط‌های شما هستند. روی نام کیف یا خط کلیک کنید تا باز یا بسته شود.',
      '↑ و ↓: پوشهٔ قبلی و بعدی.',
      'کلیک راست روی پوشه: یادداشت آن. برای نوشتن روی سربرگ آن دو بار کلیک کنید.',
      'پوشه را با ماوس بکشید تا جایش عوض شود.',
      'پایین ستون: یادداشت‌ها، برچسب‌ها، جمع کردن برچسب‌ها، تازه‌سازی، تنظیمات و « برای بستن ستون.',
    ]],
    ['کیف‌ها (Settings ← Bags)', [
      'هر کیف یک کادر است و خط‌ها داخل آن هستند. پوشه را با ماوس روی خط یا کیف بگذارید.',
      'برای اینکه پوشه‌ای در هیچ خطی نباشد، آن را به پایین کیف بکشید.',
      'پوشه را کنار پوشهٔ دیگر بگذارید تا ترتیب خودتان را بسازید. خط طلایی جای آن را نشان می‌دهد.',
      '↓ 1-9 دوباره مرتب می‌کند: اول عکس‌ها، بعد ویدیوها.',
      '● رنگ را عوض می‌کند. دو بار کلیک روی سربرگ کیف، یادداشت آن را باز می‌کند.',
      'Save template همه را در یک فایل نگه می‌دارد. با Load template می‌توانید آن را روی کامپیوتر دیگر هم باز کنید.',
    ]],
    ['برچسب زدن', [
      'روی عکس کلیک کنید تا انتخاب شود. بعد شمارهٔ تم را بزنید؛ مثلاً ۱ و ۲ یعنی تم ۱۲.',
      'اگر شماره یادتان نیست، T را بزنید و بخشی از نام تم را بنویسید.',
      'Shift و کلیک: از اینجا تا آنجا. ⌘A: همه. در عکس بزرگ، R همان تم‌های عکس قبلی را می‌گذارد.',
      'وقتی قفل بسته باشد، برچسب‌ها با یک کلیک اشتباهی عوض نمی‌شوند.',
    ]],
    ['ستاره و علامت سؤال', [
      'کلید I یک عکس یا ویدیو را مهم می‌کند. دوباره I بزنید تا برداشته شود.',
      'کلید Q آن را «سؤال» می‌کند؛ یعنی هنوز برایتان روشن نیست و بعداً باید سراغش بروید.',
      'این دو جدا از تم‌ها هستند؛ یک عکس می‌تواند هم تم داشته باشد، هم مهم باشد و هم سؤال.',
      'برای دیدن همه: در جستجو imp یا Q بنویسید.',
    ]],
    ['دیدن عکس', [
      'روی فضای خاکستری کارت کلیک کنید تا باز شود.',
      '→ و ←: بعدی و قبلی. + و −: بزرگ‌نمایی. ۰: اندازهٔ اول. Esc: بستن.',
      'Grid و Small اندازهٔ عکس‌ها را عوض می‌کنند، هم در پوشه و هم در نتیجهٔ جستجو.',
    ]],
    ['دیدن ویدیو', [
      'کلیک: پخش یا توقف. دو بار کلیک: تمام‌صفحه و برگشت.',
      '→ و ←: ده ثانیه جلو و عقب. با Shift بیست ثانیه.',
      '↑ و ↓: کم و زیاد کردن صدا.',
      'N: توقف و نوشتن یادداشت با زمان همان لحظه. بعداً روی آن زمان کلیک کنید تا ویدیو از همان‌جا پخش شود.',
      'L: وصل کردن یک عکس به همین لحظه.',
      'اگر وسط ویدیو بیرون بروید، دفعهٔ بعد از همان‌جا ادامه می‌دهد.',
    ]],
    ['پشتیبان', [
      'Settings ← Backup & export: با Export JSON برچسب‌ها و یادداشت‌ها در یک فایل ذخیره می‌شوند و با Import JSON برمی‌گردند.',
      'کیف‌ها فایل خودشان را دارند: Settings ← Bags ← Save template.',
    ]],
    ['فایل‌های شما دست‌نخورده می‌مانند', [
      'SmarTag هیچ‌وقت نام، پوشه، دسته‌بندی، عکس یا ویدیوی شما را عوض نمی‌کند.',
      'تنها فایلی که می‌نویسد _SmarTag-themes.json است: برچسب‌ها و یادداشت‌های خودتان.',
    ]],
  ];

  function renderKeys() {
    const kbd = (k) => k.split(' · ').map((x) => `<kbd>${esc(x)}</kbd>`).join(' ');
    return `<div class="picker-back" data-action="keys-close"></div><div class="keys-pop keys-wide" role="dialog" aria-label="Help and shortcuts">
      <div class="row" style="justify-content:space-between"><b style="font-size:17px">راهنما · Shortcuts</b><button class="btn small" data-action="keys-close">Close (Esc)</button></div>
      <div class="keys-two">
        <div class="help-fa" dir="rtl" lang="fa">${HELP_FA.map(([h, lines]) => `<div class="sub-title">${esc(h)}</div><ul>${lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>`).join('')}</div>
        <div class="keys-grid">${KEYS.map(([h, rows]) => `<div><div class="sub-title">${esc(h)}</div><table>${rows.map(([k, d]) => `<tr><td>${kbd(k)}</td><td>${esc(d)}</td></tr>`).join('')}</table></div>`).join('')}</div>
      </div>
    </div>`;
  }


  function homeTiles() {
    try {
      return localStorage.getItem('homeTiles') !== '0';
    } catch (e) {
      return true;
    }
  }

  // start page: 'tiles' (boxes) or 'plain'
  function homeMode() {
    try {
      const m = localStorage.getItem('homeMode');
      if (m === 'tiles' || m === 'plain') return m;
    } catch (e) { /* ignore */ }
    return homeTiles() ? 'tiles' : 'plain';
  }

  function topicsShut() {
    try { return localStorage.getItem('topicsShut') === '1'; } catch (e) { return false; }
  }
  function homeShut() {
    try { return new Set(JSON.parse(localStorage.getItem('homeShut') || '[]').map(String)); } catch (e) { return new Set(); }
  }
  function renderHome() {
    const vis = new Set(visCats().map((c) => c.id));
    let items = 0;
    let tagged = 0;
    const per = new Map();
    S.snap.sessions.forEach((s) => {
      const fs = S.snap.files[s.id] || [];
      const t = fs.filter((f) => f.categories.some((c) => vis.has(c))).length;
      per.set(s.id, t);
      items += fs.length;
      tagged += t;
    });
    const last = session(S.sid);
    const bagsH = bagsView();
    // the start page follows your bags
    const tree = bagsH.tree
      .map((n) => ({ cat: { id: n.id, name: n.name }, sessions: bagSessions(n), groups: [{ key: 'bag:' + n.id, name: '', sessions: bagSessions(n) }] }))
      .concat(bagsH.loose.length ? [{ cat: bagsH.tree.length ? { id: 'none', name: 'Not in a bag' } : null, sessions: bagsH.loose, groups: [{ key: 'g:other', name: '', sessions: bagsH.loose }] }] : []);
    const groupTiles = (groups) => groups
      .map((g) => {
        const boxes = (list) => list
          .map((s) => {
            const n = s.count || 0;
            const k = per.get(s.id) || 0;
            const pct = n ? Math.round((k / n) * 100) : 0;
            const d = sessionDate(s.name);
            const vids = n > 0 && s.videos === n; // a folder of videos reads differently from a folder of pictures
            const noteLine = s.note ? s.note.split('\n').find((l) => l.trim()) || '' : '';
            return `<button class="stile ${vids ? 'st-vid vb-' + vidBoxStyle() : ''} ${last && last.id === s.id ? 'last' : ''}" data-action="open-session" data-id="${s.id}"${vids ? ` style="--c:${sessColor(s)}"` : ''} title="${esc(s.name + (d ? ' · ' + d : '') + (noteLine && !sessNoteHoverOn() ? '\n✎ ' + noteLine : ''))}">
              <span class="st-name">${esc(s.name)}${noteLine ? ' <span class="st-pen" aria-hidden="true">✎</span>' : ''}</span>
              <span class="st-meta">${vids ? `<span class="st-vi">${ICON_VID}</span> ` : ''}${s.videos && s.videos === n ? plural(n, 'video') : plural(n, 'item')} · ${k} tagged${s.stars ? ` · <b class="st-star">${s.stars} imp</b>` : ''}</span>
              <span class="st-bar" aria-hidden="true"><i style="width:${pct}%"></i></span>
            </button>`;
          })
          .join('');
        // picture folders and video folders each start on their own line
        const onlyVids = (s) => s.count > 0 && s.videos === s.count;
        const lines = [g.sessions.filter((s) => !onlyVids(s)), g.sessions.filter(onlyVids)]
          .filter((list) => list.length)
          .map((list) => `<div class="stiles">${boxes(list)}</div>`)
          .join('') || '<div class="stiles"><div class="hint">empty</div></div>';
        if (!g.name) return lines;
        return `<div class="home-group"><div class="hg-head">${esc(g.name)} <span class="hint">${plural(g.sessions.length, 'session')}</span></div>${lines}</div>`;
      })
      .join('');
    const shut = homeShut();
    const tiles = tree
      .map((x) => (x.cat ? `<div class="home-cat ${shut.has(String(x.cat.id)) ? 'is-shut' : ''}"><button class="hc-head" data-action="home-cat-toggle" data-id="${esc(x.cat.id)}" aria-expanded="${!shut.has(String(x.cat.id))}"><span class="hc-tri">▾</span>${esc(x.cat.name)} <span class="hint">${plural(x.sessions.length, 'session')}</span></button>${shut.has(String(x.cat.id)) ? '' : (x.cat.note ? `<div class="hc-note"><span class="snmark">✎</span> ${esc(x.cat.note).replace(/\n/g, '<br>')} <button class="link" data-action="cat-note-edit">Edit</button></div>` : '') + (groupTiles(x.groups) || '<div class="hint">No folders yet — add them in Settings → Library → Folder categories.</div>')}</div>` : groupTiles(x.groups)))
      .join('');
    const mode = homeMode();
    const tilesOn = mode === 'tiles';
    const segBtn = (v, label, svg) => `<button class="seg-b ${mode === v ? 'on' : ''}" data-action="home-mode" data-v="${v}" aria-pressed="${mode === v}" aria-label="${label}" title="${label}">${svg}</button>`;
    const right = `<div class="seg" role="group" aria-label="Start page look" title="Start page look">` +
      segBtn('tiles', 'Boxes', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>') +
      segBtn('plain', 'Plain page', '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>') +
      `</div>` +
      lastVidBtn() + lastPicBtn() +
      (S.back && S.back.view ? `<button class="btn" data-action="go-back">← Back</button>` : '');
    const rightBox = `<div class="home-right">${right}</div>`;
    const sub = `${plural(S.snap.sessions.length, 'session')} · ${plural(items, 'item')} · ${tagged} tagged · ${plural(noteCount(), 'note')}`;
    if (mode === 'plain') return renderTop('SmarTag', sub, rightBox) + `<div class="content home plain" id="content"></div>`;
    return renderTop('SmarTag', sub, rightBox) + `<div class="content home" id="content">${tiles || '<div class="hint">No sessions yet — add your folders in Settings.</div>'}</div>`;
  }

  function goHome() {
    if (S.view && S.view !== 'home') S.back = { view: S.view, sid: S.sid, tids: (S.tids || []).slice() };
    S.q = '';
    S.noteQ = '';
    openView('home', { tids: [] });
  }

  function renderTop(title, sub, right, subPre, below = '') {
    return `
    <div class="top top-ribbon">
      <div class="head ribbon-head">
        <div class="rh-left"><h1>${title}</h1>${sub ? `<div class="sub ${subPre ? 'subline' : ''}">${subPre || ''}${esc(sub)}</div>` : ''}</div>
        <div class="rh-actions">
          ${right || ''}
        </div>
      </div>
      ${below || ''}
    </div>`;
  }

  // how theme lists are shown: 'chips' (small pills, many per row), 'cols' (2 columns), 'list' (one per row)
  function themesFolded() {
    try {
      return localStorage.getItem('themesFolded') === '1';
    } catch (e) {
      return false;
    }
  }



  function themeLayout() {
    try {
      return localStorage.getItem('themeLayout') || 'chips';
    } catch (e) {
      return 'chips';
    }
  }

  function foldSvg() {
    return themesFolded()
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M18 15l-6-6-6 6"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg>';
  }
  function layoutSwitch(noFold, noList) {
    const cur = noList && themeLayout() === 'list' ? 'cols' : themeLayout();
    const icons = {
      chips: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="8" height="6" rx="3"/><rect x="13" y="4" width="8" height="6" rx="3"/><rect x="3" y="14" width="11" height="6" rx="3"/><rect x="16" y="14" width="5" height="6" rx="2.5"/></svg>',
      cols: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M12 4v16"/></svg>',
      fold: foldSvg(),
      list: '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 6h13M8 12h13M8 18h13M3.5 6h.01M3.5 12h.01M3.5 18h.01"/></svg>',
    };
    const labels = { chips: 'Small chips', cols: 'Two columns', list: 'List' };
    const folded = themesFolded();
    return `<span class="seg" role="group" aria-label="Theme layout">${(noList ? ['chips', 'cols'] : ['chips', 'cols', 'list'])
      .map((k) => `<button class="seg-b ${cur === k && !folded ? 'on' : ''}" data-action="set-layout" data-layout="${k}" title="${labels[k]}" aria-label="${labels[k]}" aria-pressed="${cur === k && !folded}">${icons[k]}</button>`)
      .join('')}${noFold ? '' : `<button class="seg-b ${folded ? 'on' : ''}" data-action="fold-themes" title="${folded ? 'Show the themes again' : 'Fold the themes away'}" aria-label="Fold the themes away" aria-pressed="${folded}">${icons.fold}</button>`}</span>`;
  }

  function tagsLocked() {
    try {
      return localStorage.getItem('tagsLocked') === '1';
    } catch (e) {
      return false;
    }
  }

  // ---------- reading text in pictures (on this Mac only; suggestions only, never automatic) ----------
  function ocrOn() {
    return !!(S.ocr && S.ocr.on);
  }
  function suggFor(f) {
    if (!ocrOn()) return [];
    return (S.sugg[f.id] || []).filter((h) => {
      const c = cat(h.themeId);
      return c && isVisible(c) && f.categories.indexOf(h.themeId) < 0;
    });
  }
  function ocrStatusText() {
    const st = S.ocr && S.ocr.status;
    if (!st) return '';
    if (st.error) return 'Text reading: ' + st.error;
    if (st.starting) return 'Starting the text reader…';
    if (st.running) return `Reading text… ${st.done || 0} / ${st.total || 0}`;
    return '';
  }
  function scanBtn() {
    const on = ocrOn();
    return `<button class="lock-btn scan-btn ${on ? 'on' : ''}" data-action="toggle-ocr" aria-pressed="${on}" title="${on ? 'Reading text in pictures is ON — SmarTag suggests themes. Click to turn off.' : 'Read text in pictures and suggest themes (on this Mac only)'}" aria-label="Read text in pictures"><svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8V5a1 1 0 0 1 1-1h3M16 4h3a1 1 0 0 1 1 1v3M20 16v3a1 1 0 0 1-1 1h-3M8 20H5a1 1 0 0 1-1-1v-3M8 12h8"/></svg></button>`;
  }
  async function setOcr(on) {
    S.ocr = { on: !!on, status: S.ocr && S.ocr.status };
    S.ocrInfo = null;
    render();
    try {
      const r = await api.ocrToggle(on);
      S.ocr.on = !!r.on;
      if (r.on) {
        const st = await api.ocrState();
        if (!ocrOn()) return;
        S.ocr.status = st.status;
        S.sugg = st.sugg || {};
      }
      render();
    } catch (e) {
      S.ocr.on = false;
      toast(e.message, true);
      render();
    }
  }
  // asks the Mac to read the pictures you are looking at (each only once)
  function ocrWatch() {
    if (!ocrOn()) return;
    const ids = S.viewer ? S.viewer.ids.slice(S.viewer.i, S.viewer.i + 2) : [];
    const fresh = ids.filter((id) => byId.has(id) && !isVid(byId.get(id).f) && !S.ocrAsked.has(id));
    if (!fresh.length) return;
    fresh.forEach((id) => S.ocrAsked.add(id));
    api.ocrEnqueue(fresh, !!S.viewer).catch((e) => {
      fresh.forEach((id) => S.ocrAsked.delete(id));
      S.ocr.status = Object.assign({}, S.ocr.status, { error: e.message });
    });
  }
  function loadOcrInfo(id) {
    if (S.ocrInfo && S.ocrInfo.id === id) return;
    S.ocrInfo = { id, text: '' };
    api
      .ocrInfo(id)
      .then((r) => {
        if (S.viewer && S.viewer.ids[S.viewer.i] === id && ocrOn()) {
          S.ocrInfo = { id, text: r.text || '' };
          S.sugg[id] = r.sugg || [];
          render();
        }
      })
      .catch(() => {});
  }
  function ocrBlock(f) {
    if (!ocrOn()) return '';
    setTimeout(() => loadOcrInfo(f.id), 0);
    const chips = suggFor(f)
      .map((h) => {
        const c = cat(h.themeId);
        return `<span class="sg"><button class="sg-b" style="color:${esc(inkOf(tagCol(c)))};border-color:${esc(tagCol(c))}" data-action="sugg-accept" data-id="${c.id}" ${S.busy ? 'disabled' : ''} title="Tag this picture “${esc(c.name)}”">+ ${esc(c.name)}</button><button class="sg-x" data-action="sugg-no" data-id="${c.id}" title="Not this one" aria-label="Dismiss">×</button></span>`;
      })
      .join('');
    const busyMsg = S.ocr.status && S.ocr.status.error
      ? 'Cannot read text: ' + esc(S.ocr.status.error)
      : S.ocr.status && S.ocr.status.starting
        ? 'Starting reader…'
        : S.ocr.status && S.ocr.status.running
          ? 'Reading picture…'
          : '';
    return `<div class="ocrbox" id="ocrBox"><div class="vp-h vp-row"><span>Suggested${!chips && !busyMsg ? ' <span class="vp-empty-tag">· none</span>' : ''}</span><button class="link" data-action="ocr-again" title="Read this picture again">↻ Read again</button></div>${chips ? `<div class="sg-row">${chips}</div>` : (busyMsg ? `<div class="hint" style="margin-top:4px">${busyMsg}</div>` : '')}</div>`;
  }
  // dragging folders and sessions between the category bags
  // draw, with the cursor in the name of the new bag or line
  function nameBag(id) {
    render();
    const el = document.querySelector(`.bagname[data-id="${CSS.escape(id)}"]`);
    if (el) {
      el.focus();
      el.select();
    }
  }
  function bagDrop(what, bagId, atEnd) {
    const G = window.SmarGroups;
    let b = bagsRaw();
    for (const sid of what.sids || []) b = G.moveInTree(b, { session: isNaN(Number(sid)) ? sid : Number(sid) }, bagId || '');
    if (atEnd) G.walkTree(b, (n) => {
      if (String(n.id) === String(bagId)) n.ownLast = true;
    });
    setBags(b);
    render();
  }

  function catDrop(what, bagId) {
    const cats = categoriesList().map((c) => Object.assign({}, c, { rootIds: (c.rootIds || []).slice(), sessIds: (c.sessIds || []).slice() }));
    const sids = what.sids ? what.sids.map(String) : what.sid !== undefined ? [String(what.sid)] : [];
    for (const c of cats) {
      if (what.rid !== undefined) c.rootIds = c.rootIds.filter((r) => Number(r) !== Number(what.rid));
      else c.sessIds = c.sessIds.filter((id) => sids.indexOf(String(id)) < 0);
    }
    const to = cats.find((c) => String(c.id) === String(bagId));
    if (to) {
      if (what.rid !== undefined) to.rootIds.push(Number(what.rid));
      else to.sessIds.push(...sids);
    }
    setCategories(cats);
    render();
  }

  // is the mouse on the second half of this row (up/down) or chip (left/right)?
  function afterMiddle(e, el, across) {
    const r = el.getBoundingClientRect();
    return across ? e.clientX > r.left + r.width / 2 : e.clientY > r.top + r.height / 2;
  }
  // puts one folder before or after another one; from then on this bag or line keeps your order
  function orderInBag(bagId, moveIds, nextTo, after) {
    const G = window.SmarGroups;
    const ids = [].concat(moveIds).map(String).filter((x) => x !== String(nextTo));
    if (!ids.length) return render();
    let shown = null;
    G.walkTree(bagsView().tree, (n) => {
      if (String(n.id) === String(bagId)) shown = n.sessions.map(String);
    });
    if (!shown) return;
    let b = bagsRaw();
    for (const id of ids) if (shown.indexOf(id) < 0) b = G.moveInTree(b, { session: isNaN(Number(id)) ? id : Number(id) }, bagId);
    const row = shown.filter((x) => ids.indexOf(x) < 0);
    row.splice(row.indexOf(String(nextTo)) + (after ? 1 : 0), 0, ...ids);
    const at = new Map(row.map((x, i) => [x, i]));
    G.walkTree(b, (n) => {
      if (String(n.id) !== String(bagId)) return;
      const pos = (x) => (at.has(String(x)) ? at.get(String(x)) : 1e6); // folders of another drive stay at the end
      n.sessions.sort((x, y) => pos(x) - pos(y));
      n.manual = true;
    });
    setBags(b);
    render();
  }
  let sideDrag = null;
  let tcatDragId = null;
  document.addEventListener('dragstart', (e) => {
    const tcEl = e.target.closest && e.target.closest('[data-tcat-tid]');
    if (tcEl) {
      tcatDragId = tcEl.dataset.tcatTid;
      if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; try { e.dataTransfer.setData('text/plain', tcatDragId); } catch {} }
      return;
    }
    const r = e.target.closest && e.target.closest('.nav.sess.sdrag');
    if (r && r.dataset.ord) {
      sideDrag = { id: r.dataset.id, key: r.dataset.ord };
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
    }
  });
  document.addEventListener('dragover', (e) => {
    if (tcatDragId) {
      const dz = e.target.closest && e.target.closest('[data-tcat-drop]');
      if (dz) { e.preventDefault(); dz.classList.add('tcat-over'); return; }
    }
    const r = e.target.closest && e.target.closest('.nav.sess.sdrag');
    if (r && sideDrag && r.dataset.ord === sideDrag.key) {
      e.preventDefault();
      const under = afterMiddle(e, r);
      r.classList.toggle('s-over', !under);
      r.classList.toggle('s-under', under);
    }
  });
  document.addEventListener('dragleave', (e) => {
    const r = e.target.closest && e.target.closest('.nav.sess.sdrag');
    if (r) r.classList.remove('s-over', 's-under');
  });
  document.addEventListener('dragleave', (e) => {
    const dz = e.target.closest && e.target.closest('[data-tcat-drop]');
    if (dz && (!e.relatedTarget || !dz.contains(e.relatedTarget))) dz.classList.remove('tcat-over');
  });
  document.addEventListener('drop', (e) => {
    if (tcatDragId) {
      const dz = e.target.closest && e.target.closest('[data-tcat-drop]');
      const tid = tcatDragId;
      tcatDragId = null;
      document.querySelectorAll('.tcat-over').forEach((n) => n.classList.remove('tcat-over'));
      if (dz) {
        e.preventDefault();
        moveTagToCat(tid, dz.dataset.tcatDrop);
        return;
      }
    }
    const r = e.target.closest && e.target.closest('.nav.sess.sdrag');
    if (!r || !sideDrag || r.dataset.ord !== sideDrag.key) return;
    e.preventDefault();
    r.classList.remove('s-over', 's-under');
    const row = Array.from(document.querySelectorAll(`.nav.sess.sdrag[data-ord="${CSS.escape(sideDrag.key)}"]`)).map((x) => x.dataset.id);
    const what = sideDrag.id;
    sideDrag = null;
    const after = afterMiddle(e, r);
    if (r.dataset.ord.startsWith('bag:')) return orderInBag(r.dataset.ord.slice(4), what, r.dataset.id, after);
    const next = after ? row.filter((x) => x !== what)[row.filter((x) => x !== what).indexOf(r.dataset.id) + 1] : r.dataset.id;
    reorderSide(r.dataset.ord, row, what, next === undefined ? null : next);
  });

  let dragging = null;
  document.addEventListener('dragstart', (e) => {
    const card = e.target.closest && e.target.closest('.bag-card');
    const grip = e.target.closest && e.target.closest('.ibtn');
    if (card && !e.target.closest('.bg-it') && !grip && e.target.tagName !== 'INPUT') {
      dragging = { bag: true, bagId: card.dataset.bag, line: card.classList.contains('line-card') };
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      return;
    }
    const b = e.target.closest && e.target.closest('.bg-it');
    if (b) {
      dragging = { bag: true, rid: b.dataset.rid, sid: b.dataset.sid, sids: b.dataset.sids, from: b.dataset.from };
      if (e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
      return;
    }
    const g = e.target.closest && e.target.closest('.tr-grp');
    const r = e.target.closest && e.target.closest('.tr-row');
    dragging = g ? { group: g.dataset.gid } : r ? { session: Number(r.dataset.sid) } : null;
    if (dragging && e.dataTransfer) e.dataTransfer.effectAllowed = 'move';
  });
  document.addEventListener('dragend', () => {
    dragging = null;
    clearBagOver();
  });
  function clearBagOver(except) {
    document.querySelectorAll('.c-before, .c-after').forEach((x) => x.classList.remove('c-before', 'c-after'));
    document.querySelectorAll('.bags .tr-over, .bag-pool.tr-over').forEach((x) => x !== except && x.classList.remove('tr-over'));
  }
  // the folder you would land next to. Only where the order is yours: in the same bag or line, or in one you
  // have ordered before. Dropped into a sorted line, a folder goes to its right place by itself
  function chipTarget(e, bz) {
    if (!bz || !dragging || dragging.bagId || !bz.dataset.bag) return null;
    const ch = e.target.closest('.bags .bg-it[data-sid]');
    if (!ch || ch.dataset.from !== bz.dataset.bag || ch.dataset.sid === dragging.sid) return null;
    return dragging.from === ch.dataset.from || ch.parentNode.dataset.manual ? ch : null;
  }
  // where the thing you are dragging would land in Settings → Bags (null: nowhere)
  function bagTarget(e) {
    if (!dragging || !dragging.bag || !e.target.closest) return null;
    if (!dragging.bagId) return e.target.closest('.bag-drop');
    const own = document.querySelector(`.bag-card[data-bag="${CSS.escape(dragging.bagId)}"]`);
    if (own && own.contains(e.target)) return null;
    if (dragging.line) return e.target.closest('.bags .bag-card'); // a line goes to a line's place, or into another bag
    return e.target.closest('.bags .box-card, .bx-new'); // a bag goes to a bag's place
  }
  function isLine(tree, id) {
    let line = false;
    window.SmarGroups.walkTree(tree, (n) => {
      if (String(n.id) === String(id)) line = !!n.line;
    });
    return line;
  }
  // a bag or a line takes the place of the one it is dropped on
  function moveBag(id, target) {
    const G = window.SmarGroups;
    const tree = bagsRaw();
    const list = [];
    G.walkTree(tree, (n, d, parent) => list.push({ id: String(n.id), parent: parent ? String(parent.id) : '', kids: parent ? parent.kids : tree }));
    const me = list.find((x) => x.id === String(id));
    const to = list.find((x) => x.id === String(target.dataset.bag || ''));
    if (!me) return;
    let next;
    if (!to) next = G.placeInTree(tree, id, '', ''); // on “+ New bag”: last box
    else if (isLine(tree, id) && !target.classList.contains('line-card')) next = G.placeInTree(tree, id, '', to.id);
    else {
      const at = to.kids.findIndex((n) => String(n.id) === to.id);
      const mine = to.kids.findIndex((n) => String(n.id) === me.id);
      const before = mine >= 0 && mine < at ? to.kids[at + 1] : to.kids[at]; // moving down: after it
      next = G.placeInTree(tree, id, before ? before.id : '', to.parent);
    }
    setBags(next);
    render();
  }
  function edgeScroll(e) {
    const box = document.querySelector('.content') || document.scrollingElement;
    if (!box) return;
    const top = box === document.scrollingElement ? 0 : box.getBoundingClientRect().top;
    const bottom = box === document.scrollingElement ? window.innerHeight : box.getBoundingClientRect().bottom;
    if (e.clientY < top + 70) box.scrollTop -= 22;
    else if (e.clientY > bottom - 70) box.scrollTop += 22;
  }
  document.addEventListener('dragover', (e) => {
    if (dragging) edgeScroll(e);
    const bz = bagTarget(e);
    const ch = chipTarget(e, bz);
    clearBagOver(bz);
    if (bz) {
      e.preventDefault();
      if (ch) ch.classList.add(afterMiddle(e, ch, true) ? 'c-after' : 'c-before');
      bz.classList.add('tr-over');
      return;
    }
    const z = e.target.closest && e.target.closest('.tr-drop');
    if (z && dragging) {
      e.preventDefault();
      z.classList.add('tr-over');
    }
  });
  document.addEventListener('dragleave', (e) => {
    const z = e.target.closest && e.target.closest('.tr-drop');
    if (z) z.classList.remove('tr-over');
  });
  document.addEventListener('drop', (e) => {
    const bz = bagTarget(e);
    const ch = chipTarget(e, bz);
    clearBagOver();
    if (bz) {
      e.preventDefault();
      const d = dragging;
      dragging = null;
      if (ch) return orderInBag(bz.dataset.bag, d.sids ? d.sids.split(',') : [d.sid], ch.dataset.sid, afterMiddle(e, ch, true));
      if (!d.bagId) return bagDrop({ sids: d.sids ? d.sids.split(',') : [d.sid] }, bz.dataset.bag, !!bz.dataset.end);
      return moveBag(d.bagId, bz);
    }
    const z = e.target.closest && e.target.closest('.tr-drop');
    if (!z || !dragging) return;
    e.preventDefault();
    z.classList.remove('tr-over');
    setLibTree(window.SmarGroups.moveInTree(libTreeRaw() || [], dragging, z.dataset.gid || ''));
    dragging = null;
    render();
  });
  document.addEventListener('change', (e) => {
    const t = e.target;
    if (t && t.classList && t.classList.contains('col-input')) {
      setPickedColor(t.dataset.key, t.value);
      S.pickColour = null;
      render();
      return;
    }
    if (t && t.classList && t.classList.contains('cnote') && t.dataset.bag) {
      saveBagNote(t);
      return;
    }
    if (t && t.classList && t.classList.contains('bagname')) {
      const b = bagsRaw();
      window.SmarGroups.walkTree(b, (n) => {
        if (String(n.id) === String(t.dataset.id)) n.name = String(t.value || '').trim() || n.name;
      });
      setBags(b);
      render();
      return;
    }
    if (t && t.classList && t.classList.contains('tr-title')) {
      const tree = libTreeRaw() || [];
      window.SmarGroups.walkTree(tree, (n) => {
        if (n.id === t.dataset.gid) n.name = String(t.value || '').trim() || n.name;
      });
      setLibTree(tree);
      render();
    }
  });

  let ocrRenderT = null;
  document.addEventListener('mousedown', () => (S.mouseDown = true), true);
  document.addEventListener('mouseup', () => (S.mouseDown = false), true);
  api.onOcr((p) => {
    let changed = false;
    if (p.sugg) {
      if (p.replace) S.sugg = p.sugg;
      else Object.assign(S.sugg, p.sugg);
      changed = true;
    }
    if (p.status) {
      const was = S.ocr.status && S.ocr.status.running;
      S.ocr.status = p.status;
      if (was && !p.status.running) changed = true;
    }
    updateFoot();
    const el = document.getElementById('ocrStatus');
    if (el) el.textContent = ocrStatusText();
    const el2 = document.getElementById('ocrCount');
    if (el2 && p.status) el2.textContent = p.status.count;
    if (changed && ocrOn()) {
      if (S.viewer) S.ocrInfo = null;
      clearTimeout(ocrRenderT);
      const later = () => {
        const t = document.activeElement;
        if (S.mouseDown || (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable))) ocrRenderT = setTimeout(later, 500);
        else render();
      };
      ocrRenderT = setTimeout(later, 1500);
    }
  });
  async function saveWords(cid, words) {
    try {
      S.snap = await api.setThemeWords(cid, words);
      reindex();
      render();
    } catch (e) {
      toast('Could not save: ' + e.message, true);
    }
  }
  // one or several words at once, separated by commas or new lines
  function addWordTo(cid, text) {
    const c = cat(cid);
    if (!c) return;
    const cur = c.words || [];
    const seen = new Set(cur.map((x) => x.w.toLowerCase()));
    const add = [];
    for (const w of String(text || '').split(/[,،;\n]+/).map((x) => x.trim()).filter(Boolean)) {
      if (seen.has(w.toLowerCase())) continue;
      seen.add(w.toLowerCase());
      add.push({ w, n: 1 });
    }
    if (!add.length) return toast('Nothing new to add');
    return saveWords(cid, cur.concat(add));
  }

  function lockBtn() {
    const on = tagsLocked();
    const icon = on
      ? '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/></svg>'
      : '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 7.5-2"/></svg>';
    return `<button class="lock-btn ${on ? 'on' : ''}" data-action="toggle-lock" aria-pressed="${on}" title="${on ? 'Tags are locked — nothing can be tagged or untagged. Click to unlock.' : 'Lock tags (stops accidental tagging/untagging)'}" aria-label="${on ? 'Unlock tags' : 'Lock tags'}">${icon}</button>`;
  }
  function lockedToast() {
    toast('Tags are locked 🔒 — click the yellow lock to unlock', true);
  }

  function keysOn() {
    try {
      return localStorage.getItem('numberKeys') !== '0';
    } catch (e) {
      return true;
    }
  }

  function keysToggle() {
    const on = keysOn();
    return `<button class="keys-toggle ${on ? 'on' : ''}" data-action="toggle-keys" aria-pressed="${on}" title="${on ? 'Number keys tag the selected pictures. Click to turn off.' : 'Number keys are off. Click to turn on.'}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="2" y="6" width="20" height="12" rx="2"/><path d="M6 10h.01M10 10h.01M14 10h.01M18 10h.01M7 14h10"/></svg>Keys <b>${on ? 'ON' : 'OFF'}</b></button>`;
  }


  // how the video folder boxes on the start page show their colour: a thin arc, or a soft fade
  function vidBoxStyle() {
    try {
      return localStorage.getItem('vidBox') === 'fade' ? 'fade' : 'arc';
    } catch (e) {
      return 'arc';
    }
  }

  // ---- side tab (test branch): opens when a picture is selected --------------------------------
  function sideTabStyle() {
    try {
      const v = localStorage.getItem('sideTab');
      return v === 'docked' || v === 'off' ? v : 'float';
    } catch (e) {
      return 'float';
    }
  }
  function sideTabShown() {
    return sideTabStyle() !== 'off' && !!S.tabOpen && !S.viewer && S.mode === 'app' && S.sel.size > 0 && S.view !== 'home' && S.view !== 'settings';
  }
  function dtabHtml() {
    const ids = [...S.sel].filter((i) => byId.has(i));
    if (!ids.length) return '';
    const fs = ids.map((i) => byId.get(i).f);
    const one = fs.length === 1 ? fs[0] : null;
    const enOne = one ? byId.get(one.id) : null;
    const allHave = (cid) => fs.every((f) => (f.categories || []).indexOf(cid) >= 0);
    const tb = ({ c, n }) => {
      const on = allHave(c.id);
      const col = tagCol(c);
      const style = on ? `background:${col};color:#131416;border:1px solid ${col}` : `color:${inkOf(col)};border:1px solid ${col}66`;
      return `<button class="tb" style="${style}" data-action="dtab-apply" data-id="${c.id}" ${S.busy ? 'disabled' : ''}><span class="k">${n}</span>${esc(c.name)}</button>`;
    };
    const applied = visCats().map((c, i) => ({ c, n: i + 1 })).filter((x) => allHave(x.c.id)).map(tb).join('');
    const skip = new Set(visCats().filter((c) => allHave(c.id)).map((c) => c.id));
    const q = (S.tabFind || '').trim();
    const list = (q ? catsInView(S.tabFind) : usualCats(skip, 8)).map(tb).join('');
    const style = sideTabStyle();
    const sw = (v, label) => `<button class="link ${style === v ? 'on' : ''}" data-action="dtab-style" data-v="${v}">${label}</button>`;
    const head = one
      ? `<div class="dt-title"><b title="${esc(one.name)}">${esc(one.name)}</b><span>${esc(enOne && session(enOne.sid) ? session(enOne.sid).name : '')}${one.sub ? ' / ' + esc(one.sub) : ''}</span></div>
         <button class="btn small" data-action="view" data-id="${one.id}" title="Open the large view" aria-label="Open the large view">⤢</button>`
      : `<div class="dt-title"><b>${plural(fs.length, 'item')} selected</b><span>Tags go on all of them</span></div>
         <button class="btn small" data-action="clear-sel" title="Clear the selection">Clear</button>`;
    const single = one
      ? `<div class="dt-pic"><img alt="" src="kimg://grid/${one.id}?v=${encodeURIComponent(one.modified || 0)}" data-action="view" data-id="${one.id}" title="Open the large view"></div>
         <div class="dt-acts"><button class="btn small ${one.star ? 'primary' : ''}" data-action="star-toggle" data-id="${one.id}" aria-pressed="${!!one.star}">★ Important</button><button class="btn small ${one.ask ? 'primary' : ''}" data-action="ask-toggle" data-id="${one.id}" aria-pressed="${!!one.ask}">? Question</button></div>`
      : '';
    const takeNote = one
      ? `<div class="dt-h lbl-take">Takeaway</div>
         <input class="take-box" id="takeBox" type="text" data-focus="take-${one.id}" data-id="${one.id}" maxlength="240" value="${esc(takeText(one))}" placeholder="One-line takeaway…" autocomplete="off">
         <div class="dt-h lbl-note">Notes</div>
         <textarea id="noteBox" data-focus="note-${one.id}" data-id="${one.id}" class="note-box" placeholder="Longer notes about this picture…">${esc(noteText(one))}</textarea>`
      : '';
    return `<aside class="dtab ${style === 'float' ? 'float' : ''}" aria-label="Picture details">
      <div class="dt-head">${head}<button class="btn small" data-action="dtab-close" title="Hide this tab" aria-label="Hide this tab">»</button></div>
      <div class="dt-body">
        ${single}
        <div class="dt-h">${one ? 'On this picture' : 'On all selected'}</div>
        <div class="dt-chips">${applied || '<span class="hint">No tag yet</span>'}</div>
        <div class="dt-h lbl-tag">${one ? 'Add a tag' : 'Tag all ' + fs.length}</div>
        <input class="tbfind" type="search" id="dtFind" data-focus="dtfind" value="${esc(S.tabFind || '')}" placeholder="Find a tag…" aria-label="Find a tag" autocomplete="off" spellcheck="false">
        <div class="dt-chips" id="dtTags">${list}</div>
        ${takeNote}
      </div>
      <div class="dt-foot">Side tab: ${sw('docked', 'Docked')} · ${sw('float', 'Floating')} · ${sw('off', 'Off')}</div>
    </aside>${style === 'float' ? '<div class="dt-dim" data-action="dtab-close"></div>' : ''}`;
  }
  function refreshDtabTags(box) {
    const html = dtabHtml();
    const m = html.match(/<div class="dt-chips" id="dtTags">([\s\S]*?)<\/div>/);
    if (m) box.innerHTML = m[1];
  }
  function renderDtab() {
    return `<div id="dtabWrap" class="dtab-wrap">${sideTabShown() ? dtabHtml() : ''}</div>`;
  }
  function refreshDtab() {
    const w = document.getElementById('dtabWrap');
    if (!w) return;
    const body = w.querySelector('.dt-body');
    const top = body ? body.scrollTop : 0;
    const had = !!w.firstElementChild;
    w.innerHTML = sideTabShown() ? dtabHtml() : '';
    const nt = w.querySelector('.dtab');
    if (nt && !had) nt.classList.add('enter');
    const b2 = w.querySelector('.dt-body');
    if (b2) b2.scrollTop = top;
  }

  function renderToolbar() {
    const n = S.sel.size;
    return `<div class="tr-tools ${tagsLocked() ? 'is-locked' : ''}" id="tbwrap">
      ${tagsLocked() ? '<span class="tr-lbl on">🔒 Locked</span>' : n ? `<span class="tr-lbl on">${plural(n, 'selected')} · T</span>` : ''}
      ${lockBtn()}${keysToggle()}${undoControl()}
      <button class="btn small" data-action="select-all">Select all</button>
      ${n ? '<button class="btn small" data-action="clear-sel">Clear</button>' : ''}
    </div>`;
  }

  function card(f) {
    // in a list that mixes sessions (a theme, ★, ?, untagged, notes) each card also names its folder
    const en = S.view !== 'session' ? byId.get(f.id) : null;
    const sn = en && session(en.sid) ? session(en.sid).name : '';
    const where = [sn, f.sub].filter(Boolean).join(' / ');
    const sel = S.sel.has(f.id);
    const chips = (f.star ? '<span class="chip chip-star-on" title="Important" aria-label="Important">★</span>' : '') + (f.ask ? '<span class="chip chip-ask-on" title="Question — to clear up later" aria-label="Question">?</span>' : '') + f.categories
      .map(cat)
      .filter((c) => c && isVisible(c))
      .map((c) => `<span class="chip" style="${chipStyle(c)}">${esc(c.name)}</span>`)
      .join('');
    return `
    <div class="card ${sel ? 'sel' : ''}" data-action="card" data-id="${f.id}" tabindex="0" aria-label="${esc(f.name)} — click the picture to select, the grey area to open">
      <div class="thumb" role="checkbox" aria-checked="${sel}" title="Click to select">
        <div class="ph">${esc(f.name)}</div>
        <img loading="lazy" decoding="async" draggable="false" alt="" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}">
        ${suggFor(f).length ? `<span class="sgb" title="Suggested themes from the text in this picture">✦${suggFor(f).length}</span>` : ''}
        <button class="starb ${f.star ? 'on' : ''}" data-action="star-toggle" data-id="${f.id}" title="${f.star ? 'Important — click to unmark (i)' : 'Mark important (i)'}" aria-pressed="${!!f.star}">★</button>
        <button class="askb ${f.ask ? 'on' : ''}" data-action="ask-toggle" data-id="${f.id}" title="${f.ask ? 'Question — click to unmark (q)' : 'Mark as a question to clear up later (q)'}" aria-pressed="${!!f.ask}">?</button>
        ${isVid(f) ? (() => {
          const vp = vidPosGet(f.id);
          const vdur = (vp && vp.d) || vidDurGet(f.id) || 0;
          const hm = fmtHM(vdur);
          return `<span class="vbadge" aria-label="Video${hm ? ' ' + hm : ''}"><svg width="12" height="12" viewBox="0 0 24 24" fill="#fff" aria-hidden="true"><path d="M7 4l13 8-13 8z"/></svg>VIDEO${hm ? `<span class="vbadge-dur">· ${hm}</span>` : ''}</span>`;
        })() : (() => {
          const lv = findLinkedVideo(f);
          if (!lv) return '';
          const lbl = lv.parsed ? `▶ ${lv.parsed.timeLabel}` : '▶ Video';
          return `<button class="vlink-badge" data-action="open-linked-vid" data-id="${lv.f.id}" data-t="${lv.parsed ? lv.parsed.t : ''}" title="Open ${esc(lv.f.name)}${lv.parsed ? ' at ' + lv.parsed.timeLabel : ''}">${esc(lbl)}</button>`;
        })()}
        ${sideTabStyle() !== 'off' ? '' : '<span class="check"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#131416" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12l5 5 9-10"/></svg></span>'}
        <button class="open" data-action="view" data-id="${f.id}" aria-label="Open large"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M14 4h6v6M10 20H4v-6M20 4l-7 7M4 20l7-7"/></svg></button>
      </div>
      <div class="fname" title="${esc(where ? f.name + ' · ' + where : f.name)}">${esc(f.name)}${where ? ` <small>· ${esc(where)}</small>` : ''}</div>
      ${isVid(f) && vidPosGet(f.id) ? `<div class="stopped">⏸ stopped at <b>${fmtTime(vidPosGet(f.id).t)}</b> / ${fmtTime(vidPosGet(f.id).d)}</div>` : ''}
      <div class="chips">${chips || '<span class="chip none">No theme</span>'}</div>
      ${f.take ? `<div class="take-line" title="${esc(f.take)}">${esc(f.take)}</div>` : ''}
      ${f.note && !f.take ? `<div class="note-line" title="${esc(f.note)}"><svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/></svg>${esc(f.note.split('\n')[0].slice(0, 60))}</div>` : ''}
    </div>`;
  }

  // colours you can pick from: the built-in ones plus yours, without the ones you hid
  function activePalette() {
    const pal = (S.snap && S.snap.palette) || { custom: [], hidden: [] };
    const hid = new Set((pal.hidden || []).map((c) => c.toLowerCase()));
    const all = PALETTE.concat(pal.custom || []).filter((c, i, a) => a.indexOf(c) === i);
    const list = all.filter((c) => !hid.has(c.toLowerCase()));
    return list.length ? list : [PALETTE[0]];
  }
  const swatches = (list, cur, action, extra) => list.map((c, i) => `<button class="sw ${String(cur || '').toLowerCase() === c.toLowerCase() ? 'on' : ''}" style="background:${c}" data-action="${action}" data-color="${c}" ${extra || ''} aria-label="Color ${i + 1}"></button>`).join('');

  function renderPaletteEditor() {
    const pal = (S.snap && S.snap.palette) || { custom: [], hidden: [] };
    const hidden = new Set((pal.hidden || []).map((c) => c.toLowerCase()));
    const shown = activePalette();
    const sw = shown.map((c) => `<span class="swx"><button class="sw" style="background:${c}" data-action="new-color" data-color="${c}" aria-label="Use this colour"></button><button class="swx-x" data-action="hide-color" data-color="${c}" title="Hide this colour" aria-label="Hide colour">×</button></span>`).join('');
    const hid = PALETTE.concat(pal.custom || []).filter((c, i, a) => a.indexOf(c) === i && hidden.has(c.toLowerCase()));
    return `
    <details class="panel pal-ed" ${S.palOpen ? 'open' : ''}>
      <summary>Theme colours <span class="hint">· hide colours you don't want, add your own</span></summary>
      <div class="row" style="margin-top:12px">${sw}</div>
      ${hid.length ? `<div class="hint" style="margin-top:12px">Hidden · click to bring back</div><div class="row">${hid.map((c) => `<button class="sw dim" style="background:${c}" data-action="show-color" data-color="${c}" aria-label="Bring back colour"></button>`).join('')}</div>` : ''}
      <div class="row" style="margin-top:12px"><input type="color" id="palNew" value="${esc(S.palNew || '#d4a017')}" aria-label="Pick a colour"><input id="palHex" class="inp" style="width:110px;height:34px" value="${esc(S.palNew || '#d4a017')}" maxlength="7" aria-label="Colour code"><button class="btn small" data-action="add-color">Add colour</button>${S.palErr ? `<span class="err">${esc(S.palErr)}</span>` : ''}</div>
    </details>`;
  }

  function renderAutoPanel() {
    const a = S.auto || { dir: '', last: 0, error: '' };
    return `
    <div class="panel">
      <div class="p-head"><span class="p-title">Copy outside kDrive</span>${tip(`If kDrive is ever lost, your tags and notes are still safe. SmarTag saves one small file after every change into a folder you choose (iCloud Drive, an external disk, …) and keeps the last 30 days.`)}<span class="spacer"></span>${a.dir ? (a.error ? '' : '<span class="chip good">on</span>') : '<span class="chip none">not set up</span>'}</div>
      ${a.dir ? `<div class="kv"><span>Folder</span><span>${esc(a.dir)}</span><span>Last copy</span><span>${a.last ? esc(new Date(a.last).toLocaleString()) : 'after your next change'}</span></div>${a.error ? `<div class="err">${esc(a.error)}</div>` : ''}
      <div class="row"><button class="btn small" data-action="auto-choose">Change folder…</button><button class="btn small" data-action="auto-off">Turn off</button></div>`
        : `<div class="row"><button class="btn small primary" data-action="auto-choose">Choose a folder…</button></div>`}
    </div>`;
  }

  function renderReconnectPanel() {
    const r = S.reco;
    const list = (arr, n) => (arr && arr.length ? `<div class="hint" style="margin-top:6px">${arr.map((x) => esc((x.session ? x.session + ' / ' : '') + x.name)).join('<br>')}${n > arr.length ? `<br>… and ${n - arr.length} more` : ''}</div>` : '');
    let res = '';
    if (r) {
      const found = r.byPath + r.bySize + (r.byRename || 0);
      res = `<div class="kv" style="margin-top:10px">
        <span>Tagged files</span><span>${r.total}</span>
        <span>Already in this library</span><span>${r.live}</span>
        <span>Found again by their folder path</span><span>${r.byPath}</span>
        <span>Found again by name + size</span><span>${r.bySize}</span>
        ${r.byRename ? `<span>Found in a renamed folder</span><span>${r.byRename}</span>` : ''}
        <span>Unclear (several fit)</span><span>${r.unclearN}</span>
        <span>Not found</span><span>${r.missingN}</span>
      </div>
      ${(r.renames || []).length ? `<div class="hint" style="margin-top:6px">Renamed folders: ${r.renames.map((x) => esc(x.from.split('/').pop() + ' → ' + x.to.split('/').pop())).join(' · ')}</div>` : ''}
      ${list(r.unclear, r.unclearN)}${list(r.missing, r.missingN)}
      ${r.applied ? `<div class="ok" style="margin-top:8px">Done — ${found} tagged files reconnected. A copy of your previous tags was saved first.</div>`
        : found ? `<div class="row" style="margin-top:10px"><button class="btn primary" data-action="reco-apply">Reconnect ${found} files</button><span class="hint">A copy of your tags is saved first. Unclear and missing files keep their tags.</span></div>`
        : `<div class="hint" style="margin-top:8px">Nothing to reconnect.</div>`}`;
    }
    return `
    <div class="panel">
      <div class="p-head"><span class="p-title">Reconnect tags after a lost or new drive</span>${tip(`If you moved to a new kDrive or restored your pictures somewhere else, the files have new internal numbers. SmarTag finds each tagged file again by its folder and name (or by name and size) and moves its themes and notes to it. Nothing is applied until you press the button.`)}</div>
      <div class="row"><button class="btn small" data-action="reco-check" ${S.recoBusy ? 'disabled' : ''}>${S.recoBusy ? 'Checking…' : 'Check my tags'}</button></div>
      ${res}
    </div>`;
  }

  function wordsBody(c, extra, short) {
    const ws = (c.words || [])
      .map((w, i) => `<span class="wchip"><span dir="auto">${esc(w.w)}</span><button class="wx" data-action="word-del" data-id="${c.id}" data-i="${i}" aria-label="Remove">×</button></span>`)
      .join('');
    return `<div class="wchips">${ws}${extra || ''}${ws || extra ? '' : '<span class="hint">No words yet.</span>'}</div>
      <div class="row"><input class="inp wordInput" data-focus="wordInput-${c.id}" data-id="${c.id}" placeholder="${short ? 'Add words' : 'Add words (Persian or English) — several with commas'}" title="Persian or English, several with commas" autocomplete="off" dir="auto" style="height:30px;flex:1"><button class="btn small primary" data-action="word-new" data-id="${c.id}">Add</button></div>`;
  }
  function wordsEditor(c) {
    return `<div class="tc-words-box"><div class="hint">Words that suggest “${esc(c.name)}” when found in a picture:</div>${wordsBody(c)}</div>`;
  }
  function renderBrain() {
    const own = cats().reduce((n, c) => n + (c.words || []).length, 0);
    const head = `<div class="p-head"><span class="p-title">Brain · the words SmarTag knows</span>${tip(`SmarTag suggests a theme <b>only</b> when it finds one of that theme's words in a picture. Every theme already knows its own name and, for abbreviations, its Persian letter spelling (grey). Add every spelling you see, in Persian or English, several at once, separated by commas (for example for PSP: <span dir="rtl">پی اس پی، پی‌اس‌پی، بی‌پی‌اس</span>). Spaces, half-spaces and look-alike letters (پ/ب, ی/ي) are treated the same. New words work at once, also for pictures already read.`)}<span class="spacer"></span><span class="hint">${plural(cats().length, 'theme')} · ${plural(own, 'own word')}</span><button class="btn small" data-action="brain-fold" aria-expanded="${!!S.brainOpen}">${S.brainOpen ? 'Close' : 'Open'}</button></div>`;
    if (!S.brainOpen) return `<div class="panel">${head}</div>`;
    if (!S.spell) {
      S.spell = {};
      api.ocrSpellings().then((r) => {
        S.spell = r || {};
        if (S.view === 'settings') render();
      }).catch(() => {});
    }
    const rows = cats()
      .map((c) => {
        const auto = c.noSpell
          ? `<button class="btn small" data-action="spell-on" data-id="${c.id}" title="Use the automatic Persian spelling of this name again">+ auto spelling</button>`
          : S.spell[c.id]
            ? `<span class="chip none autosp" dir="rtl" title="Found automatically: the Persian letter spelling of this name">${esc(S.spell[c.id])}<button class="wx" data-action="spell-off" data-id="${c.id}" aria-label="Remove the automatic spelling" title="Wrong? Remove it and add your own words">×</button></span>`
            : '';
        return `<div class="brain-row"><div class="br-h"><span class="dot" style="background:${esc(c.color)}"></span><b>${esc(c.name)}</b><span class="spacer"></span><span class="hint">${(c.words || []).length}</span></div>${wordsBody(c, auto, true)}</div>`;
      })
      .join('');
    return `<div class="panel">${head}
      <div class="brain-grid">${rows || '<div class="hint">No themes yet.</div>'}</div></div>`;
  }
  // Your themes: the right side (new theme, colours) can be folded away; the list then has five columns
  function mgSideHidden() {
    try { return localStorage.getItem('smartag.mgSide') === 'off'; } catch (e) { return false; }
  }
  function renderManage() {
    const wide = mgSideHidden();
    const nums = new Map(visCats().map((c, i) => [c.id, i + 1])); // the same numbers as the keys 1-9 and the left column
    const pal = activePalette();
    const sw = swatches(pal, S.newColor, 'new-color');
    const catSw = swatches(pal, S.newCatColor || '#e8b94a', 'tcat-new-col');
    const all = cats();
    const q = (S.mgFind || '').trim().toLowerCase();
    const shown = q
      ? all.filter((c) => c.name.toLowerCase().includes(q) || (c.words || []).some((w) => String(w).toLowerCase().includes(q)) || String(nums.get(c.id)) === q)
      : all;
    const rand = themeRandOn();
    const layout = themeCatLayout();

    const renderTagCard = (c, draggable = false) => {
      const confirming = S.confirmDel === c.id;
      const vis = isVisible(c);
      const open = S.pickFor === c.id || confirming || S.wordsFor === c.id;
      const col = tagCol(c);
      return `
        <div class="theme-row tcard ${vis ? '' : 'off'} ${open ? 'tc-open' : ''}"${draggable ? ` draggable="true" data-tcat-tid="${c.id}"` : ''} style="--tc:${esc(col)}">
          <div class="tc-top">
            <button class="dotbtn" data-action="pick-color" data-id="${c.id}" aria-label="Change color" title="Change colour"><span style="background:${esc(col)}"></span></button>
            <span class="tc-num" title="Number of this theme on the keyboard">${nums.get(c.id) || ''}</span>
            <input class="rename" data-id="${c.id}" data-focus="rename-${c.id}" value="${esc(c.name)}" aria-label="Theme name">
            <span class="tc-count" title="${plural(countTheme(c.id), 'picture')}">${countTheme(c.id)}</span>
            <span class="tc-act">
              <button class="ibtn tc-words" data-action="words-open" data-id="${c.id}" aria-label="Words for reading pictures" title="Words that suggest this theme when found in a picture (${(c.words || []).length})"><b style="font-size:12px">Aa</b></button>
              <button class="ibtn tc-eye" data-action="toggle-vis" data-id="${c.id}" aria-pressed="${vis}" aria-label="${vis ? 'Hide theme' : 'Show theme'}" title="${vis ? 'Shown · click to hide' : 'Hidden · click to show'}"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${vis ? '<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>' : '<path d="M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c6.5 0 10 7 10 7a17 17 0 0 1-3.2 4M6.6 6.6A17 17 0 0 0 2 12s3.5 7 10 7a9.7 9.7 0 0 0 4.4-1"/>'}</svg></button>
              <button class="ibtn danger" data-action="delete-ask" data-id="${c.id}" aria-label="Delete theme" title="Delete theme"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12h10l1-12M9 7V4h6v3"/></svg></button>
            </span>
          </div>
          ${S.wordsFor === c.id ? wordsEditor(c) : ''}
          ${S.pickFor === c.id ? `<div class="row tc-pick">${swatches(pal, c.color, 'set-color', `data-id="${c.id}"`)}</div>` : ''}
          ${confirming ? `<div class="tc-ask"><span class="err">Delete “${esc(c.name)}” from the app? (${plural(countTheme(c.id), 'picture')} lose it)</span><button class="btn small danger" data-action="delete-yes" data-id="${c.id}">Yes</button><button class="btn small" data-action="delete-no">No</button></div>` : ''}
        </div>`;
    };

    let mainBody = '';
    if (rand) {
      const cards = shown.map((c) => renderTagCard(c, false)).join('');
      mainBody = cards ? `<div class="tgrid">${cards}</div>` : `<div class="hint">${q ? `No tags match “${esc(S.mgFind)}”.` : 'No themes yet.'}</div>`;
    } else {
      const tcats = themeCats();
      const placed = new Set();
      const catBoxes = tcats.map((tc) => {
        const items = shown.filter((c) => tc.ids.includes(String(c.id)));
        items.forEach((c) => placed.add(String(c.id)));
        const pickOpen = S.tcatPickCol === tc.id;
        return `
        <div class="tcat-box ${layout === 'shelves' ? 'is-shelf' : 'is-card'}" data-tcat-drop="${esc(tc.id)}" style="--c:${esc(tc.color)}">
          <div class="tcat-head">
            <div class="tcat-hl">
              <button class="dotbtn tcat-dot" data-action="tcat-col-open" data-id="${esc(tc.id)}" title="Change category colour" aria-label="Change category colour"><span style="background:${esc(tc.color)}"></span></button>
              <div class="tcat-titles">
                <input class="tcat-name" data-tcat-id="${esc(tc.id)}" data-focus="tcat-${esc(tc.id)}" value="${esc(tc.name)}" aria-label="Category name">
                <div class="tcat-subrow">
                  <input class="tcat-sub" data-tcat-sub="${esc(tc.id)}" data-focus="tcatsub-${esc(tc.id)}" value="${esc(tc.sub || '')}" placeholder="Description…" aria-label="Category description">
                  <span class="tcat-cnt">${items.length}</span>
                </div>
              </div>
            </div>
            <button class="ibtn tcat-del" data-action="tcat-del" data-id="${esc(tc.id)}" title="Remove category (tags stay safe)" aria-label="Remove category">×</button>
          </div>
          ${pickOpen ? `<div class="row tcat-pick">${swatches(pal, tc.color, 'tcat-col-set', `data-id="${esc(tc.id)}"`)}</div>` : ''}
          <div class="tcat-body">
            ${items.length ? items.map((c) => renderTagCard(c, true)).join('') : '<span class="tcat-empty">Drag tags here…</span>'}
          </div>
        </div>`;
      }).join('');

      const loose = shown.filter((c) => !placed.has(String(c.id)));
      const looseBox = `
        <div class="tcat-box tcat-loose ${layout === 'shelves' ? 'is-shelf' : 'is-card'}" data-tcat-drop="none" style="--c:#8b8f98">
          <div class="tcat-head">
            <div class="tcat-hl">
              <div class="tcat-titles">
                <b class="tcat-loose-t">Uncategorized</b>
                <span class="tcat-meta">Drag any tag into a category above · ${loose.length}</span>
              </div>
            </div>
          </div>
          <div class="tcat-body">
            ${loose.length ? loose.map((c) => renderTagCard(c, true)).join('') : '<span class="tcat-empty">All tags are organized!</span>'}
          </div>
        </div>`;

      mainBody = `<div class="tcat-wrap ${layout === 'shelves' ? 'is-shelves' : 'is-cards'}">${catBoxes}${looseBox}</div>`;
    }

    const tcatsList = rand ? [] : themeCats();
    const selCat = !rand && S.newThemeCat ? tcatsList.find((x) => x.id === S.newThemeCat) : null;
    const newThemeColorHtml = !rand && tcatsList.length
      ? `<div class="tcat-sug-wrap">
          <div class="hint" style="font-size:11px;margin-bottom:5px">Category colour</div>
          <div class="tcat-sugs">${tcatsList.map((tc) => {
            const on = selCat ? selCat.id === tc.id : String(S.newColor || '').toLowerCase() === tc.color.toLowerCase();
            return `<button class="tcat-sug ${on ? 'on' : ''}" data-action="new-theme-cat" data-id="${esc(tc.id)}" style="--c:${esc(tc.color)}" title="${esc(tc.name)}"><i style="background:${esc(tc.color)}"></i><span>${esc(tc.name.split(/[\/\s]+/)[0])}</span></button>`;
          }).join('')}</div>
          <details class="tcat-more-col"><summary>Custom colour</summary><div class="row" style="margin-top:6px">${sw}</div></details>
        </div>`
      : `<div class="row"><span class="hint" style="margin-right:4px">Color</span>${sw}</div>`;
    return `
    <div class="mg${wide ? ' mg-wide' : ''}">
      <div class="mg-list">
        <div class="sec-head mg-head" style="padding:0">
          <span>YOUR THEMES · ${q ? `${shown.length} / ${all.length}` : all.length}</span>
          <div class="mg-tools">
            ${!rand ? `<div class="opt-seg mg-lay" role="group" aria-label="Category layout"><button class="${layout === 'shelves' ? 'on' : ''}" data-action="tcat-layout" data-v="shelves">Shelves</button><button class="${layout === 'cards' ? 'on' : ''}" data-action="tcat-layout" data-v="cards">Cards</button></div>` : `<button class="btn small" data-action="tcat-rand-shuffle" title="Roll new random colours">↻ Shuffle</button>`}
            <label class="mg-rand-chk" title="Hide categories and give every tag a random colour"><input type="checkbox" data-action="tcat-rand-toggle" ${rand ? 'checked' : ''}><span>Random</span></label>
            <div class="mg-search">
              <input id="mgFind" data-focus="mgFind" value="${esc(S.mgFind || '')}" placeholder="Search tags…" autocomplete="off" aria-label="Search tags">
              ${S.mgFind ? '<button class="mg-search-x" data-action="mgfind-clear" title="Clear search" aria-label="Clear search">×</button>' : ''}
            </div>
            <button class="mg-fold" data-action="mg-side" aria-expanded="${!wide}" title="${wide ? 'Show the right side (new theme, colours)' : 'Hide the right side'}" aria-label="${wide ? 'Show the right side' : 'Hide the right side'}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${wide ? '<path d="M11 17l-5-5 5-5"/><path d="M18 17l-5-5 5-5"/>' : '<path d="M13 17l5-5-5-5"/><path d="M6 17l5-5-5-5"/>'}</svg></button>
          </div>
        </div>
        ${mainBody}
        <div class="hint">The eye (shown when you point at a theme) hides a theme without deleting it. Delete removes the theme from the app and your themes file (a backup is saved first, and kDrive keeps older versions of the file). Your pictures and kDrive categories are never touched.</div>
      </div>
      ${wide ? '' : `<aside class="mg-side">
        <div class="panel">
          <label class="field">New theme name
            <input id="newName" data-focus="newName" value="${esc(S.newName)}" placeholder="e.g. FVG, Order block, London open" autocomplete="off">
          </label>
          ${newThemeColorHtml}
          <div class="row"><button class="btn primary" data-action="add-theme" ${S.busy ? 'disabled' : ''}>Add theme</button>${S.formError ? `<span class="err">${esc(S.formError)}</span>` : ''}</div>
        </div>
        ${!rand ? `<div class="panel">
          <label class="field">New category
            <input id="newCatName" data-focus="newCatName" value="${esc(S.newCatName || '')}" placeholder="e.g. Zones, Liquidity, Entries" autocomplete="off">
          </label>
          <div class="row"><span class="hint" style="margin-right:4px">Color</span>${catSw}</div>
          <div class="row"><button class="btn primary" data-action="tcat-add">Add category</button></div>
        </div>` : ''}
        ${renderPaletteEditor()}
      </aside>`}
    </div>`;
  }

  function gsyncText() {
    const g = S.gsync;
    if (!g || !g.text) return '';
    const icon = { ok: '✓', saving: '↑', pending: '↑', syncing: '↻', error: '!' }[g.state] || '';
    return icon + ' ' + g.text;
  }
  function renderGsyncRow() {
    const g = S.google || {};
    if (!g.connected) return `<div class="row"><label class="toggle" style="font-size:13px;opacity:.6"><input type="checkbox" disabled> Also save to Google Drive</label><span class="hint">Sign in to Google first.</span></div>`;
    return `<label class="toggle" style="font-size:14px"><input type="checkbox" data-action="gsync-toggle" ${g.syncOn ? 'checked' : ''} ${S.gsyncBusy ? 'disabled' : ''}> Also save themes &amp; notes to Google Drive ${tip('File: My Drive / SmarTag / _SmarTag-themes.json')}</label>
    ${g.syncOn ? `<div class="row"><button class="btn small" data-action="gsync-now">Save to Google Drive now</button></div>` : ''}
    ${g.syncOn ? '' : `<div class="hint">Switching on asks Google once for one more permission: “files created by SmarTag”. Google only lets that permission touch SmarTag's own file — your pictures and videos stay read-only.</div>`}`;
  }

  // fold-away panels in Settings (remembered)
  const ALWAYS_OPEN = new Set(['backup', 'advanced']);
  const OPEN_BY_DEFAULT = new Set(['cats', 'groups']); // foldable, open until you fold them // these now live open in their own Settings tab
  function panelOpen(key) {
    if (ALWAYS_OPEN.has(key)) return true;
    try {
      const v = localStorage.getItem('panel:' + key);
      if (v === null) return OPEN_BY_DEFAULT.has(key);
      return v === '1';
    } catch (e) {
      return false;
    }
  }
  function foldHead(key, title, summary) {
    if (ALWAYS_OPEN.has(key)) return `<div class="p-head"><span class="p-title">${title}</span>${summary ? `<span class="fold-sum">${summary}</span>` : ''}</div>`;
    const open = panelOpen(key);
    return `<button class="fold-head" data-action="toggle-panel" data-key="${key}" aria-expanded="${open}">
      <svg class="chev ${open ? 'tc-open' : ''}" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>
      <span class="fold-title">${title}</span>
      ${summary ? `<span class="fold-sum">${summary}</span>` : ''}
      <span class="fold-hint">${open ? 'Hide' : 'Show'}</span>
    </button>`;
  }

  function manualSummary(g) {
    const roots = S.snap.roots || [];
    const fs = (g.rootIds || []).map((rid) => {
      const r = roots.find((x) => Number(x.id) === Number(rid));
      const nm = r ? r.name : (g.rootNames || {})[rid] || 'folder';
      return `<span class="chip none gfolder" title="Everything inside this folder">📁 ${esc(nm)}<button class="x" data-action="grp-drop-folder" data-grp="${g.id}" data-id="${rid}" aria-label="Take out of this group">×</button></span>`;
    });
    const n = (g.ids || []).length;
    return fs.join('') + (n ? `<span class="hint">+ ${plural(n, 'session')} chosen</span>` : '');
  }

  // ---------- Settings: your folders as a tree you can drag ----------
  function renderTreePanel() {
    const lt = libTree();
    const sess = (id) => S.snap.sessions.find((x) => String(x.id) === String(id));
    const row = (sObj, depth) =>
      sObj
        ? `<div class="tr-row" draggable="true" data-sid="${sObj.id}" style="margin-left:${depth * 16}px">
            <span class="tr-grip" aria-hidden="true">⠿</span>
            <span class="tr-ic">${sObj.videos === sObj.count && sObj.count ? '🎬' : '🖼'}</span>
            <span class="tr-name">${esc(sObj.name)}</span><span class="hint">${sObj.count}</span>
          </div>`
        : '';
    const node = (n, depth) => `
      <div class="tr-node" data-gid="${esc(n.id)}">
        <div class="tr-grp" draggable="true" data-gid="${esc(n.id)}" style="margin-left:${depth * 16}px">
          <span class="tr-grip" aria-hidden="true">⠿</span>
          <input class="tr-title" value="${esc(n.name)}" data-gid="${esc(n.id)}" data-focus="g-${esc(n.id)}" aria-label="Group name">
          <span class="hint">${plural(treeSessionsOf(n).length, 'session')}</span>
          <button class="ibtn" data-action="tree-add-sub" data-gid="${esc(n.id)}" title="New group inside this one">+</button>
          <button class="ibtn" data-action="tree-del" data-gid="${esc(n.id)}" title="Remove this group (its sessions go to “Not in a group”)">🗑</button>
        </div>
        <div class="tr-drop" data-gid="${esc(n.id)}" style="margin-left:${depth * 16}px">
          ${n.kids.map((k) => node(k, depth + 1)).join('')}
          ${n.sessions.map((id) => row(sess(id), depth + 1)).join('')}
        </div>
      </div>`;
    const body = lt
      ? `<div class="tr-wrap">
          <div class="tr-main">${lt.tree.map((n) => node(n, 0)).join('') || '<div class="hint">No groups yet — press “Use my folder structure”.</div>'}</div>
          <div class="tr-side">
            <div class="hint">Not in a group</div>
            <div class="tr-drop tr-loose" data-gid="">${lt.loose.map((x) => row(x, 0)).join('') || '<div class="hint" style="padding:6px">Everything is in a group.</div>'}</div>
          </div>
        </div>
        <div class="row" style="margin-top:10px">
          <button class="btn small" data-action="tree-add">+ New group</button>
          <button class="btn small" data-action="tree-build">↻ Use my folder structure</button>
          <span class="spacer"></span>
          <button class="link quiet" data-action="tree-off">Use rules instead</button>
        </div>`
      : `<div class="empty-folders"><span class="src-ic">🗂</span><b>Keep your folder shape</b>
          <span class="hint">One group per folder, groups inside groups, and you drag sessions where you want them. Nothing in kDrive changes.</span>
          <button class="btn primary" data-action="tree-build" style="margin-top:8px">Use my folder structure</button></div>`;
    return `<div class="panel fold">
      ${foldHead('tree', '🗂 Your groups', `<span class="chip none">${lt ? plural(lt.tree.length, 'group') + (lt.loose.length ? ' · ' + lt.loose.length + ' not in a group' : '') : 'from rules'}</span>`)}
      ${panelOpen('tree') ? `<div class="hint">Drag a session into a group, drag a group into another group, click a name to rename it. The left column follows this.</div>${body}` : ''}
    </div>`;
  }

  function renderCategoriesPanel() {
    const v = bagsView();
    const G = window.SmarGroups;
    const picked = pickedColors();
    const swatches = (key, current, depth) =>
      S.pickColour !== key
        ? ''
        : `<div class="col-pick" style="margin-left:${depth * 18 + 30}px">
            ${PICK_COLORS.map((c) => `<button class="col-sw ${c === current ? 'on' : ''}" data-action="colour-set" data-key="${esc(key)}" data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}
            <label class="col-own" title="Pick your own colour">+ own<input type="color" class="col-input" data-key="${esc(key)}" value="${isHex(current) ? current : '#5b9cf5'}"></label>
            <button class="btn small" data-action="colour-set" data-key="${esc(key)}" data-c="" title="Back to the automatic colour">auto</button>
          </div>`;
    const symbolBtn = (key, color, icon, what) =>
      `<button class="col-sym ${color ? '' : 'none'} ${S.pickColour === key ? 'picking' : ''}" data-action="colour-open" data-key="${esc(key)}"${color ? ` style="--c:${color}"` : ''} title="Colour of this ${what}" aria-label="Colour of this ${what}">${icon}</button>`;
    // one folder; drag it onto a line, a bag, or the strip on top
    const chip = (x, from) =>
      `<div class="bg-it" draggable="true" data-sid="${x.id}" data-from="${esc(String(from))}" title="${esc(x.name)} · ${plural(x.count, 'file')}">
        ${symbolBtn('f:' + x.id, sessColor(x), x.videos === x.count && x.count ? ICON_VID : ICON_PIC, 'folder')}<span class="tr-name">${esc(x.name)}</span>
      </div>${swatches('f:' + x.id, picked.f[x.id], 0)}`;
    const sortBtn = (n) => (n.manual && n.sessions.length > 1 ? `<button class="bx-addline" data-action="bag-sort" data-id="${esc(n.id)}" title="You have your own order here. Click to sort it again: pictures first, then videos, each 01, 02, 03 …">↓ 1-9</button>` : '');
    const chipsOf = (n) => `<div class="bx-fs"${n.manual ? ' data-manual="1"' : ''}>${n.sessions.map((id) => v.byId.get(String(id))).filter(Boolean).map((x) => chip(x, n.id)).join('')}</div>`;
    const nameInput = (n, ph) => `<input class="bagname" draggable="false" data-id="${esc(n.id)}" value="${esc(n.name)}" placeholder="${ph}" title="Click to rename" aria-label="${n.line ? 'Line' : 'Bag'} name">`;
    const svg = (d) => `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
    const DOT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="12" cy="12" r="8"/></svg>';
    const PLUS = svg('<path d="M12 5v14M5 12h14"/>');
    const BIN = svg('<path d="M4 7h16M9 7V4h6v3M6.5 7l1 13h9l1-13M10 11v5M14 11v5"/>');
    const delBtn = (n) => `<button class="ibtn" data-action="bag-del" data-id="${esc(n.id)}" title="${n.line ? 'Remove this line — its folders stay in the bag' : 'Remove this bag — its folders go back to the top'}" aria-label="Remove ${n.line ? 'line' : 'bag'}">${BIN}</button>`;

    // a line inside a bag: click the rule or the arrow to open or close it
    const lineHtml = (n) => {
      const shut = isShut(n.id);
      const fold = `data-action="bag-fold" data-id="${esc(n.id)}"`;
      return `<div class="bag-card line-card bag-drop ${shut ? 'shut' : ''} ${isHex(picked.b[n.id]) ? 'has-lc' : ''}" draggable="true" data-bag="${esc(n.id)}"${isHex(picked.b[n.id]) ? ` style="--lc:${picked.b[n.id]}"` : ''}>
          <div class="bx-ln"><i class="bx-rule" ${fold}></i>
            <button class="ibtn" ${fold} aria-expanded="${!shut}" aria-label="${shut ? 'Open' : 'Close'} line">${shut ? '▸' : '▾'}</button>${nameInput(n, 'name')}<span class="hint">${bagSessions(n).length}</span>${sortBtn(n)}
            <i class="bx-rule" ${fold}></i>
            <span class="bx-tools">${symbolBtn('b:' + n.id, picked.b[n.id], DOT, 'line')}${delBtn(n)}</span>
          </div>
          ${swatches('b:' + n.id, picked.b[n.id], 0)}
          ${shut ? '' : (n.kids || []).map(node).join('') + (bagSessions(n).length ? chipsOf(n) : '<div class="bx-empty">Drag folders here</div>')}
        </div>`;
    };
    // a bag is a box: its name, its lines, its folders
    const boxHtml = (n) => {
      const key = 'cat-' + n.id;
      const note = S.noteUnlock === key
        ? `<div class="cnote-wrap editing"><textarea class="inp cnote" data-bag="${esc(n.id)}" data-field="note" data-focus="cnote-${esc(n.id)}" rows="${noteRows(n.note, 2, 8)}" placeholder="A note about this bag…">${esc(n.note || '')}</textarea></div>`
        : (n.note || '').trim()
          ? `<div class="cnote-wrap" data-key="${esc(key)}" title="Double-click to edit">${noteRead(n.note || '', '')}</div>`
          : '';
      return `<div class="bag-card box-card bag-drop" draggable="true" data-bag="${esc(n.id)}" style="--c:${picked.b[n.id] || 'var(--accent)'}">
        <div class="bx-head" data-key="${esc(key)}" title="Double-click: open or close the note">${nameInput(n, 'Name of the bag')}<span class="hint">${plural(bagSessions(n).length, 'folder')}</span><span class="spacer"></span>
          <span class="bx-tools">${symbolBtn('b:' + n.id, picked.b[n.id], DOT, 'bag')}<button class="ibtn" data-action="bag-new-inside" data-id="${esc(n.id)}" title="New bag inside this one" aria-label="New bag inside this one">${PLUS}</button>${delBtn(n)}</span>
        </div>
        ${swatches('b:' + n.id, picked.b[n.id], 0)}${note}
        ${bodyOf(n)}
      </div>`;
    };
    const node = (n) => (n.line ? lineHtml(n) : boxHtml(n));
    // the inside of a box. Folders that are in no line stay on top, or all together at the end
    const bodyOf = (n) => {
      const kids = (n.kids || []).map(node).join('');
      const add = `<button class="bx-addline" data-action="bag-new-line" data-id="${esc(n.id)}">+ line</button>`;
      if (!(n.kids || []).some((k) => k.line)) return `${kids}${chipsOf(n)}<div class="bx-foot">${sortBtn(n)}${add}</div>`;
      const has = n.sessions.some((id) => v.byId.has(String(id)));
      const last = has && n.ownLast;
      const move = has ? `<button class="bx-addline" data-action="bag-own-last" data-id="${esc(n.id)}" title="Folders that are in no line">${last ? '↑ to the top' : '↓ to the end'}</button>${sortBtn(n)}` : '';
      const ek = 'end:' + n.id;
      const ec = isHex(picked.b[ek]) ? picked.b[ek] : '';
      const endCol = last ? `<span class="bx-endcol">${symbolBtn('b:' + ek, ec, DOT, 'group')}</span>` : ''; // one colour for the folders at the end
      return `${last ? '' : `${chipsOf(n)}<div class="bx-foot">${move}</div>`}${kids}
        <div class="bx-end bag-drop" data-bag="${esc(n.id)}" data-end="1">${last ? chipsOf(n) + swatches('b:' + ek, ec, 0) : '<div class="bx-fs"></div>'}<div class="bx-foot">${last ? endCol + move : ''}${add}</div></div>`;
    };

    // two columns; each box goes where there is more room
    const rows = (n) => 3 + (n.line && isShut(n.id) ? 0 : Math.ceil(n.sessions.length / 2) + (n.kids || []).reduce((t, k) => t + rows(k), 0));
    const cols = [{ h: 0, html: '' }, { h: 0, html: '' }];
    const put = (h, html) => {
      const c = cols[1].h < cols[0].h ? cols[1] : cols[0];
      c.h += h;
      c.html += html;
    };
    v.tree.forEach((n) => put(rows(n), boxHtml(n)));
    put(3, '<button class="bx-new" data-action="bag-new">+ New bag</button>');

    // whole drive folders can be dragged in one go
    const groups = [];
    G.walkTree(G.treeFromSessions(v.loose), (n) => n.sessions.length > 1 && groups.push(n));
    const groupChip = (n) => `<div class="bg-it bg-folder" draggable="true" data-sids="${n.sessions.join(',')}" data-from="" title="Drag all ${n.sessions.length} folders of ${esc(n.name)}"><span class="bg-ic">📂</span><span class="tr-name">${esc(n.name)}</span><span class="hint">all ${n.sessions.length}</span></div>`;

    return `<div class="bx-page">
      <div class="bx-top"><button class="btn small" data-action="bag-save-tpl" title="Save bags, lines, notes and colours as a JSON file">Save template</button><button class="btn small" data-action="bag-load-tpl" title="Use a saved JSON file, also in another drive">Load template</button><button class="btn small" data-action="bag-undo" title="Take back the last change (⌘Z)">↶ Undo</button><button class="btn small" data-action="bag-build">↻ Build from my folders</button></div>
      <div class="bag-drop bag-pool" data-bag=""><span class="bx-lbl">Not in a bag</span>${v.loose.length ? groups.map(groupChip).join('') + v.loose.map((x) => chip(x, '')).join('') : '<span class="hint">Everything is in a bag. Drag a folder here to take it out.</span>'}</div>
      <div class="bags"><div>${cols[0].html}</div><div>${cols[1].html}</div></div>
    </div>`;
  }



  function renderGroupsPanel() {
    const G = window.SmarGroups;
    const rules = groupRules();
    const roots = S.snap.roots || [];
    const built = G.buildGroups(S.snap.sessions, rules);
    const sum = `<span class="chip none">${rules.mode === 'custom' ? plural((rules.groups || []).length, 'group') + ' (your rules)' : 'Automatic: groups of 10'}</span>` +
      (rules.mode === 'custom' ? ' ' + (rules.groups || []).slice(0, 6).map((g) => `<span class="chip none">${esc(g.name)}</span>`).join(' ') + ((rules.groups || []).length > 6 ? ' <span class="hint">…</span>' : '') : '');
    if (!panelOpen('groups')) return `<div class="panel fold">${foldHead('groups', '🗂 Session groups', sum)}</div>`;
    let body;
    if (rules.mode !== 'custom') {
      body = `
        <div class="hint">Now: <b>automatic</b> — sessions 01–10, 11–20, … by the number at the start of the folder name. Video folders go to “Videos”, folders without a number to “Other”.</div>
        <div class="row"><button class="btn primary" data-action="grp-edit-tens">Change these groups…</button><button class="btn" data-action="grp-add-folders">+ New group from folders…</button><button class="btn" data-action="grp-per-folder">One group per library folder</button><button class="btn" data-action="grp-add">+ Add my own group</button></div>`;
    } else {
      const counts = new Map(built.map((b) => [b.key, b.sessions.length]));
      const rows = (rules.groups || [])
        .map((g, i) => {
          const n = counts.get('g:' + g.id) || 0;
          const params =
            g.type === 'range'
              ? `<span class="hint">from</span><input class="inp gnum" type="number" min="0" data-grp="${g.id}" data-field="from" value="${esc(g.from)}"><span class="hint">to</span><input class="inp gnum" type="number" min="0" data-grp="${g.id}" data-field="to" value="${esc(g.to)}">`
              : g.type === 'contains'
                ? `<input class="inp" style="width:170px" data-grp="${g.id}" data-field="text" value="${esc(g.text || '')}" placeholder="Lectures">`
                : g.type === 'root'
                  ? `<select class="inp" data-grp="${g.id}" data-field="rootId">${roots.map((r) => `<option value="${r.id}" ${Number(r.id) === Number(g.rootId) ? 'selected' : ''}>${esc(r.name)}</option>`).join('')}</select>`
                  : `${manualSummary(g)}<button class="btn small" data-action="grp-pick" data-grp="${g.id}">${S.pickGroup === g.id ? 'Done' : 'Choose sessions…'}</button><button class="btn small" data-action="grp-add-folders" data-grp="${g.id}" title="Pick folders on your Mac: they are added to SmarTag and everything in them goes into this group">+ Add folders…</button>`;
          const pickList =
            g.type === 'manual' && S.pickGroup === g.id
              ? `<div class="gpicklist">${S.snap.sessions
                  .map((x) => `<label><input type="checkbox" data-action="grp-toggle-session" data-grp="${g.id}" data-id="${x.id}" ${(g.ids || []).map(Number).indexOf(Number(x.id)) >= 0 ? 'checked' : ''}> ${esc(x.name)}</label>`)
                  .join('')}</div>`
              : '';
          return `
          <div class="grule">
            <input class="inp gname" data-grp="${g.id}" data-field="name" value="${esc(g.name)}" aria-label="Group name">
            <select class="inp gtype" data-grp="${g.id}" data-field="type" aria-label="Rule">
              <option value="range" ${g.type === 'range' ? 'selected' : ''}>Session number</option>
              <option value="contains" ${g.type === 'contains' ? 'selected' : ''}>Name contains</option>
              <option value="manual" ${g.type === 'manual' ? 'selected' : ''}>Chosen folders</option>
              <option value="root" ${g.type === 'root' ? 'selected' : ''}>Library folder</option>
            </select>
            <div class="gparams">${params}</div>
            <span class="chip none gcount">${plural(n, 'session')}</span>
            <div class="gbtns">
              <button class="btn small" data-action="grp-move" data-grp="${g.id}" data-dir="-1" ${i === 0 ? 'disabled' : ''} aria-label="Move up" title="Move up">↑</button>
              <button class="btn small" data-action="grp-move" data-grp="${g.id}" data-dir="1" ${i === rules.groups.length - 1 ? 'disabled' : ''} aria-label="Move down" title="Move down">↓</button>
              <button class="btn small danger" data-action="grp-del" data-grp="${g.id}" aria-label="Delete group" title="Delete group">Delete</button>
            </div>
          </div>${pickList}`;
        })
        .join('');
      const rest = counts.get('g:other') || 0;
      body = `
        <div class="hint">A session goes into the <b>first</b> group whose rule fits (↑ ↓ change the order). Sessions that fit none go to “Other”${rest ? ` — now ${plural(rest, 'session')}` : ''}.</div>
        ${rows || '<div class="hint">No groups yet.</div>'}
        <div class="row"><button class="btn primary" data-action="grp-add">+ Add group</button><button class="btn" data-action="grp-add-folders" title="Pick folders on your Mac (e.g. new ones with other names): they become one new group">+ New group from folders…</button><button class="btn" data-action="grp-per-folder">One group per library folder</button><button class="btn" data-action="grp-auto">Back to automatic (groups of 10)</button></div>
        <div class="hint">Tip: folders you add later with other names (e.g. “…_Team_02”) land in a group by itself if its rule is <b>Name contains</b> “Team” — put that group above the number groups.</div>`;
    }
    return `
    <div class="panel fold">
      ${foldHead('groups', '🗂 Session groups', sum)}
      <div class="hint">Groups fold open and closed in the left column, so a long list of sessions stays short.</div>
      ${body}
    </div>`;
  }

  // Settings → Library, on top: which drive the library is shown from
  // the menu under the label at the top left: Mac, kDrive or Google Drive
  function renderSrcMenu() {
    const st = S.status || {};
    const gOk = S.google && S.google.connected;
    const now = st.source || 'kdrive';
    const item = (v, name, off) => `<button class="src-it sc-${v} ${now === v && !(off && v !== 'google') ? 'on' : ''}" role="menuitemradio" aria-checked="${now === v}" data-action="src-pick" data-source="${v}" ${off && now !== v ? 'disabled' : ''} title="${off}"><i></i><span>${name}</span><em aria-hidden="true">✓</em></button>`;
    const noK = st.hasToken ? '' : 'Connect kDrive first (Settings → Library)';
    return `<div class="pop-back" data-action="src-close"></div>
      <div class="src-menu" role="menu" aria-label="Show my library from" style="top:${S.srcMenu.top}px;left:${S.srcMenu.left}px">${item('mac', 'Mac', noK)}${item('kdrive', 'kDrive', noK)}${item('google', 'Google Drive', gOk ? '' : 'Sign in to Google first (Settings → Library)')}</div>`;
  }
  function sourceSwitch() {
    const st = S.status || {};
    const now = st.source || 'kdrive';
    const gOk = S.google && S.google.connected;
    const noK = st.hasToken ? '' : 'Connect kDrive first (below)';
    const btn = (v, label, tip, off) => `<button class="seg-b wide sc-${v} ${now === v ? 'on' : ''}" data-action="set-source" data-source="${v}" aria-pressed="${now === v}" title="${off || tip}" ${off && now !== v ? 'disabled' : ''}>${label}</button>`;
    return `<div class="opt-row src-switch">
        <div class="opt-info"><b>Show my library from</b>${tip('Your tags and notes stay the same, whichever you choose.')}</div>
        <div class="seg big" role="group" aria-label="Show my library from">
          ${btn('mac', 'Mac', 'Only the folders you picked on this Mac', noK)}${btn('kdrive', 'kDrive', 'All your kDrive folders', noK)}${btn('google', 'Google Drive', 'Your Google Drive folders', gOk ? '' : 'Sign in to Google first (below)')}
        </div>
      </div>`;
  }

  function renderGPick() {
    const g = S.gpick;
    const here = g.crumbs[g.crumbs.length - 1];
    const crumbs = g.crumbs.map((c, i) => (i < g.crumbs.length - 1 ? `<button data-action="gp-crumb" data-i="${i}">${esc(c.name)}</button><span class="hint">›</span>` : `<b>${esc(c.name)}</b>`)).join('');
    const dirs = g.loading
      ? '<div class="hint" style="padding:14px">Loading folders…</div>'
      : g.dirs.length
        ? g.dirs.map((d) => `<button data-action="gp-enter" data-gid="${esc(d.id)}" data-name="${esc(d.name)}">📁 ${esc(d.name)}</button>`).join('')
        : '<div class="hint" style="padding:14px">No sub-folders here.</div>';
    return `
    <div class="picker-back"></div>
    <div class="gpick" role="dialog" aria-label="Pick Google Drive folder">
      <div class="field">Pick a <b>Google Drive</b> folder for your library</div><div class="hint">Use the copy of a kDrive library folder (same name), e.g. 02_Lectures (1-30).</div>
      <div class="crumbs">${crumbs}</div>
      <div class="dirs">${dirs}</div>
      ${g.error ? `<div class="err">${esc(g.error)}</div>` : ''}
      ${currentRoots('google')}
      <div class="row"><button class="btn primary" data-action="gp-use" ${g.crumbs.length < 2 || g.loading ? 'disabled' : ''}>Use “${esc(here.name)}”</button><button class="btn" data-action="gp-cancel">Cancel</button></div>
    </div>`;
  }

  // the folders this source already has, each with a way to take it out again.
  // Taking a folder out never signs you out: the token and the tags stay.
  function currentRoots(kind) {
    const st = S.status || {};
    const list = kind === 'google' ? st.groots || [] : st.roots || [];
    if (!list.length) return '';
    return `<div class="have-roots"><div class="hint">Already in SmarTag — the × only takes the folder out of the app, your ${kind === 'google' ? 'Google Drive' : 'kDrive'} connection and your tags stay:</div>
      <div class="row" style="flex-wrap:wrap">${list
        .map((r) => `<span class="rchip">📁 ${esc(r.path || r.name || '')}<button class="wx" data-action="${kind === 'google' ? 'groot-remove' : 'root-remove'}" data-id="${r.id}" data-gid="${esc(r.gid || '')}" aria-label="Take this folder out" title="Take this folder out of SmarTag">×</button></span>`)
        .join('')}</div></div>`;
  }

  // after switching source or changing Google folders: reload everything, stay in Settings
  // Finder: pick folders inside the kDrive folder of this Mac, then show them
  async function pickOnMac(show) {
    try {
      const r = await api.addRootFromMac();
      if (!r) return;
      const msg = [];
      if (r.added.length) msg.push(`Added ${plural(r.added.length, 'folder')}`);
      if (r.failed.length) msg.push(`${r.failed.length} not found in kDrive: ${r.failed.map((x) => x.path.split('/').pop()).join(', ')}`);
      toast(msg.join(' · '), r.failed.length > 0);
      // kDrive shows all folders, so the new one is there already; from Google Drive we go to the Mac folders
      if (r.added.length && (show || (S.status || {}).source === 'google')) await api.setSource('mac');
      return reloadAfterSource();
    } catch (err) {
      return toast(err.message, true);
    }
  }
  // kDrive folders were added. While something else is showing you would not see them, so ask
  async function kdriveAdded(n) {
    const src = (S.status || {}).source;
    if (src !== 'google' && src !== 'mac') return reloadAfterSource();
    S.status = await api.status();
    return askThen({
      title: 'Show kDrive now?',
      body: `${plural(n, 'folder')} added from kDrive. You see ${src === 'google' ? 'Google Drive' : 'only your Mac folders'} at the moment, so ${n === 1 ? 'it does' : 'they do'} not show yet. Your tags, notes and bags stay the same.`,
      yes: 'Show kDrive',
      run: async () => {
        await api.setSource('kdrive');
        return reloadAfterSource();
      },
    });
  }
  async function afterLogout() {
    S.status = await api.status();
    toast('kDrive disconnected');
    return S.status.configured ? reloadAfterSource() : openEmpty('accounts'); // Google Drive goes on without kDrive
  }
  async function reloadAfterSource() {
    S.kpick = false; // the folder window is done
    S.status = await api.status();
    await loadGoogle();
    if (S.status.configured) {
      try {
        S.snap = await api.load();
      } catch (e) {
        S.snap = { sessions: [], files: {}, categories: [] };
      }
      reindex();
      S.sid = S.snap.sessions.length ? S.snap.sessions[S.snap.sessions.length - 1].id : null;
      render();
      try {
        const r = await api.syncStart();
        S.sync = r.status;
        if (r.result === 'downloaded') {
          S.snap = r.snap;
          reindex();
        }
      } catch (e) {
        /* stays local */
      }
      await refresh(false);
    } else {
      // no folder left: show an empty library instead of the folders that were there before
      S.snap = { sessions: [], files: {}, categories: (S.snap && S.snap.categories) || [] };
      S.sid = null;
      S.sel = new Set();
      S.viewer = null;
      reindex();
      if (S.mode === 'app') S.view = 'settings';
    }
    render();
  }

  async function loadGoogle() {
    try {
      S.google = await api.googleStatus();
    } catch (e) {
      S.google = { hasClient: false, connected: false };
    }
  }

  async function gpBrowse() {
    const g = S.gpick;
    g.loading = true;
    g.error = '';
    render();
    try {
      g.dirs = (await api.googleBrowse(g.crumbs[g.crumbs.length - 1].id)).dirs;
    } catch (e) {
      g.dirs = [];
      g.error = e.message;
    }
    g.loading = false;
    render();
  }

  // settings sections: [key, label, icon, icon colour, one line about it]
  const STABS = [
    ['library', 'Library', '▤', '#e8b94a', 'Where your pictures and videos are read from.'],
    ['tags', 'Bags', '◫', '#6fcf8e', 'Group your session folders into bags.'],
    ['look', 'Look', '◐', '#a78bfa', 'How SmarTag looks on this Mac.'],
    ['backup', 'Backup & more', '⛨', '#4fb3a9', 'Your tags and notes kept safe, the words SmarTag knows, this Mac.'],
  ];
  // the small i: the explanation shows when the mouse (or the keyboard) is on it
  const tip = (html) => `<span class="i-tip" tabindex="0" aria-label="What is this?">i<span class="i-pop" role="tooltip">${html}</span></span>`;
  function settingsTab() {
    let t = null;
    try {
      t = localStorage.getItem('settingsTab');
    } catch (e) {}
    if (t === 'look-old') t = 'look';
    if (t === 'accounts') t = 'library'; // folders and accounts are one tab now
    if (t === 'export' || t === 'brain' || t === 'advanced') t = 'backup';
    return STABS.some((x) => x[0] === t) ? t : 'library';
  }

  function renderKdriveCard(st, folders) {
    const rows = folders || '';
    if (!st.hasToken)
      return `
    <div class="panel acct">
      <div class="p-head"><span class="p-title">kDrive</span>${tip('You can use SmarTag without it. Connect it when you want your kDrive folders here.')}<span class="spacer"></span><span class="chip none">not connected</span></div>
      ${rows}
      <div class="row"><button class="btn small primary" data-action="connect-kdrive">Connect kDrive</button></div>
    </div>`;
    const drv = `Drive: <b>${esc(st.driveName || '')} #${esc(st.driveId)}</b><br>Reads your files, writes only <b>_SmarTag-themes.json</b>.<br>${st.secureToken ? 'Sign-in: token encrypted in macOS Keychain.' : 'Sign-in: token not encrypted on this system.'}`;
    return `
    <div class="panel acct">
      <div class="p-head"><span class="p-title">kDrive</span>${tip(drv)}<span class="spacer"></span><span class="chip good">connected</span></div>
      ${rows || '<div class="empty-folders"><b>No folders yet</b><span class="hint">Add your pictures folder and your videos folder. Your tags and notes are already saved and come back with them.</span></div>'}
      <div class="row">
        <button class="btn small ${rows ? '' : 'primary'}" data-action="add-folder">+ Folder in kDrive</button>
        <button class="btn small" data-action="add-from-mac">+ Folder on my Mac</button>
        ${tip('Each folder inside these becomes one session in the left column.<br><b>On my Mac:</b> pick a folder synced by the kDrive app. SmarTag uses the same folder in kDrive, so your tags stay exactly as they are.')}
      </div>
      <div class="set-line"><b>Tags and notes</b><span class="spacer"></span><span class="hint">${esc(syncText()) || '—'}</span></div>
      <div class="row">
        <button class="btn small" data-action="sync-now">Save to kDrive now</button>
        <span class="spacer"></span>
        <button class="btn small danger" data-action="ask-logout">Disconnect kDrive…</button>
      </div>
    </div>`;
  }

  function renderGoogleCard(groots) {
    const G = S.google;
    const info = 'SmarTag only <b>reads</b> your pictures and videos there. It never changes or deletes them.';
    const rows = groots || '';
    let body;
    let chip = '<span class="chip none">not set up</span>';
    if (!G) body = '<div class="hint">Loading…</div>';
    else if (!G.hasClient) {
      body = `
      <div class="set-line"><b>One-time setup</b>${tip('Create a free Google “client ID” (about 5 minutes, the steps are in README.md, section <b>Google Drive</b>), then paste it here.')}</div>
      <label class="field">Client ID<input id="gClientId" data-focus="gClientId" data-keep="gClientId" placeholder="…apps.googleusercontent.com" autocomplete="off"></label>
      <label class="field">Client secret<input id="gClientSecret" data-focus="gClientSecret" data-keep="gClientSecret" type="password" placeholder="GOCSPX-…" autocomplete="off"></label>
      <div class="row"><button class="btn small primary" data-action="g-save-client">Save</button></div>`;
    } else if (!G.connected) {
      chip = '<span class="chip warn">signed out</span>';
      body = `
      <div class="row"><button class="btn small primary" data-action="g-login">Sign in with Google</button>${tip('Opens your browser. SmarTag asks for <b>read-only</b> access (it can view your files, never change or delete them).')}<span class="spacer"></span><button class="btn small" data-action="g-forget">Change client ID</button></div>`;
    } else {
      chip = '<span class="chip good">connected</span>';
      body = `
      <div class="row"><button class="btn small ${rows ? '' : 'primary'}" data-action="groot-add">+ Folder in Google Drive</button>${tip('Only adds a folder. To show it, choose Google Drive at the top of this page.')}</div>
      <div class="set-line"><b>Tags and notes</b><span class="spacer"></span><span class="hint">${G.syncOn ? esc(gsyncText()) || '—' : 'not saved here'}</span></div>
      ${renderGsyncRow()}
      <div class="row">
        <span class="spacer"></span>
        <button class="btn small" data-action="g-forget">Change client ID</button>
        <button class="btn small danger" data-action="ask-glogout">Sign out of Google…</button>
      </div>`;
    }
    return `
    <div class="panel acct">
      <div class="p-head"><span class="p-title">Google Drive</span>${tip(G && G.connected ? `Account: <b>${esc(G.email || '…')}</b><br>${G.canWrite ? 'Reads your files, writes only SmarTag’s own <b>_SmarTag-themes.json</b>.' : 'Read only.'}` : info)}<span class="spacer"></span>${chip}</div>
      ${rows}
      ${body}
    </div>`;
  }

  function renderOcrPanel() {
    const st = (S.ocr && S.ocr.status) || {};
    return `<div class="panel">
        <div class="p-title">Reading text in pictures</div>
        <div class="hint">Pictures are read one at a time, and reading always waits while the app is loading pictures for you, so it never slows you down. Only the picture you open is read; use the button below to read a whole library in the background. Everything happens on this Mac — pictures are never sent anywhere, and nothing in kDrive changes. SmarTag only <b>suggests</b> themes (you click to accept), using your theme names, the words you add (Aa on a theme card) and the Persian spelling of abbreviations.</div>
        <label class="toggle" style="font-size:13px"><input type="checkbox" data-action="ocr-toggle" ${ocrOn() ? 'checked' : ''}> Suggest themes from text in pictures</label>
        <div class="kv"><span>Reader</span><span>${esc(st.engine || 'starts when needed')}${/this Mac/.test(st.engine || '') ? '' : ' — for a much faster reader, install it once in Terminal: brew install tesseract tesseract-lang'}</span><span>Pictures read</span><span id="ocrCount">${st.count || 0}</span></div>
        <div class="row">
          <button class="btn small" data-action="ocr-test">Test on a picture</button>
          <button class="btn small" data-action="ocr-all" ${ocrOn() ? '' : 'disabled'}>Read all pictures now</button>
          <button class="btn small" data-action="ocr-cancel">Stop</button>
          <button class="btn small danger" data-action="ocr-clear">Forget stored text</button>
        </div>
        ${S.ocrTestOut ? `<pre class="ocr-out" dir="auto">${esc(S.ocrTestOut)}</pre>` : ''}
      </div>`;
  }
  // Settings → Look, right side: a small SmarTag built from the app's own pieces, so it shows exactly what you choose
  function lookPreview() {
    const names = visCats();
    const t = (i) => names[i % Math.max(1, names.length)] || { id: -1 - i, name: ['SMT', 'PSP', 'FVG', 'TOB', 'C2C'][i % 5], color: PALETTE[i % PALETTE.length] };
    const pics = [];
    for (const x of S.snap.sessions) {
      for (const f of S.snap.files[x.id] || []) if (!isVid(f) && pics.length < 4) pics.push(f);
      if (pics.length >= 4) break;
    }
    const src = (f) => (f ? `kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}` : '');
    const chip = (c) => `<span class="chip" style="${chipStyle(c)}">${esc(c.name)}</span>`;
    const pic = (i) => `<div class="card ${i === 0 ? 'sel' : ''}"><div class="thumb">${pics[i] ? `<img alt="" src="${src(pics[i])}">` : ''}${sideTabStyle() === 'off' && i === 0 ? '<span class="check"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#131416" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12l5 5 9-10"/></svg></span>' : ''}</div><div class="fname">${esc(pics[i] ? pics[i].name : '030' + (i + 5) + '.png')}</div><div class="chips">${chip(t(i))}${chip(t(i + 1))}</div></div>`;
    const tb = (c, n, on) => {
      const col = tagCol(c);
      return `<span class="tb" style="${on ? `background:${col};color:#131416;border:1px solid ${col}` : `color:${inkOf(col)};border:1px solid ${col}66`}"><span class="k">${n}</span>${esc(c.name)}</span>`;
    };
    const st = sideTabStyle();
    const side = st === 'off' ? '' : `<div class="dtab ${st === 'float' ? 'float' : ''}"><div class="dt-body">
        <div class="dt-pic">${pics[0] ? `<img alt="" src="${src(pics[0])}">` : ''}</div>
        <div class="dt-h">On this picture</div><div class="dt-chips">${tb(t(0), 1, true)}${tb(t(1), 2, true)}</div>
        <div class="dt-h lbl-tag">Add a tag</div><input class="tbfind" placeholder="Find a tag…" readonly>
        <div class="dt-chips">${tb(t(2), 3)}${tb(t(3), 4)}</div>
        <div class="dt-h lbl-take">Takeaway</div><input class="take-box" value="Wait for the close" readonly>
        <div class="dt-h lbl-note">Notes</div><textarea class="note-box" readonly>Fake SMT</textarea>
      </div></div>`;
    const vid = (name, col) => `<div class="stile st-vid vb-${vidBoxStyle()}" style="--c:${col}"><span class="st-name">${name}</span><span class="st-meta"><span class="st-vi">${ICON_VID}</span> 28 videos</span></div>`;
    const shc = sumHeadColors();
    const bar = (mode, label) => {
      const col = shc[mode];
      const on = col && col !== 'none';
      return `<div class="ss-paper-head is-${mode}${on ? ' has-fade' : ''}"${on ? ` style="--ss-hc:${col}"` : ''}><div class="ss-ph-l"><h2>Summary · ${label}</h2></div></div>`;
    };
    const cols = ['#5b9cf5', '#5fd17a', '#e8b94a', '#4fc6c9'];
    return `<div class="look-r"><div class="panel look-p">
        <div class="p-head"><span class="p-title">This is how it looks</span></div>
        <div class="lp-stage ${st}" inert aria-hidden="true">
          <div class="lp-side">
            <div class="lp-brand"><span class="bn-smar">Smar</span><span class="bn-tag">Tag</span></div>
            ${['01_260103', '02_260105', '03_260216', '04_260221'].map((n, i) => `<div class="lp-nav ${i === 1 ? 'on' : ''}"><span style="color:${cols[i]}">${ICON_PIC}</span>${n}</div>`).join('')}
            ${sessNoteHoverOn() ? '<div class="lp-note"><b>02_260105</b>✎ Note of this folder</div>' : ''}
            <div class="lp-foot ${footAutoOn() ? 'gone' : ''}"><i></i><i></i><i></i><i></i></div>
          </div>
          <div class="lp-main">
            <div class="grid">${[0, 1, 2, 3].map(pic).join('')}</div>
            <div class="stiles">${vid('01-24', cols[1])}${vid('25-28', cols[0])}</div>
            ${bar('read', 'Saved')}${bar('edit', 'Edit')}
          </div>
          ${side}
        </div>
      </div></div>`;
  }

  function renderSettings() {
    const st = S.status || {};
    const c = S.cache;
    const mb = c ? (c.bytes / 1048576).toFixed(1) : '…';
    const roots = st.roots || [];
    const tab = settingsTab();
    const folders = roots
      .map((r) => {
        const parts = String(r.path || r.id).split(' / ');
        const name = parts.pop();
        return `<div class="folder-row"><span class="fr-icon">📁</span><span class="fr-text"><b>${esc(name)}</b><span class="hint">${esc(parts.join(' / '))}</span></span>${r.mac ? `<span class="chip none" title="Picked on this Mac: ${esc(r.mac)} — read from the same folder in kDrive">💻 picked on Mac</span>` : ''}<button class="btn small" data-action="root-remove" data-id="${r.id}">Remove</button></div>`;
      })
      .join('');
    const tabs = `<nav class="stabs" role="tablist" aria-label="Settings">${STABS.map(([k, label, ic, col]) => `<button class="stab ${tab === k ? 'on' : ''}" role="tab" aria-selected="${tab === k}" data-action="set-stab" data-tab="${k}"><span class="st-ic" style="background:${col}" aria-hidden="true">${ic}</span><span class="st-l">${esc(label)}</span></button>`).join('')}</nav>`;
    const cur = STABS.find((x) => x[0] === tab) || STABS[0];
    let body = '';
    if (tab === 'library') {
      const groots = (st.groots || []).map((r) => `<div class="folder-row"><span class="fr-icon">☁</span><span class="fr-text"><b>${esc(String(r.path).split(' / ').pop())}</b><span class="hint">${esc(String(r.path).split(' / ').slice(0, -1).join(' / '))}</span></span><button class="btn small" data-action="groot-remove" data-gid="${esc(r.gid)}">Remove</button></div>`).join('');
      body = `
      <div class="panel src-panel">${sourceSwitch()}</div>
      <div class="set-2">${renderKdriveCard(st, folders)}${renderGoogleCard(groots)}</div>
      <div class="panel set-one"><b>Your library</b>${tip(`Shown from ${st.source === 'google' ? 'Google Drive' : st.source === 'mac' ? 'the folders you picked on this Mac' : 'kDrive'}.<br>Folders picked on the Mac are only used to find the same folder in kDrive. Pictures and videos are always read from kDrive, and your tags belong to the kDrive files, so they are the same either way.`)}<span class="hint">${plural(S.snap.sessions.length, 'session')} · ${byId.size} pictures and videos</span><span class="spacer"></span><button class="btn small" data-action="refresh-full" ${S.progress ? 'disabled' : ''}>↻ Re-read all folders</button></div>`;
    } else if (tab === 'tags') {
      body = renderCategoriesPanel();
    } else if (tab === 'look') {
      const cur = skinNow();
      const renderSkinBtn = (sk) => `<button class="skin-btn ${cur === sk.id ? 'on' : ''}" data-action="set-skin" data-skin="${sk.id}" aria-pressed="${cur === sk.id}" title="${esc(sk.name)} (${sk.base})"><span class="skin-dots"><span class="skin-dot" style="background:${sk.background}"></span><span class="skin-dot" style="background:${sk.accent}"></span></span><span class="skin-name">${esc(sk.name)}</span></button>`;
      const darkSkins = SKINS.filter((s) => s.base === 'dark').map(renderSkinBtn).join('');
      const lightSkins = SKINS.filter((s) => s.base === 'light').map(renderSkinBtn).join('');
      const shc = sumHeadColors();
      const sumPickKey = S.pickColour === 'sum:read' || S.pickColour === 'sum:edit' ? S.pickColour : null;
      const sumPickMode = sumPickKey ? sumPickKey.slice(4) : null;
      const sumPickCur = sumPickMode ? shc[sumPickMode] : '';
      const sumColBtn = (mode, label) => {
        const col = shc[mode];
        const on = col && col !== 'none';
        return `<button class="col-sym sum-col-btn ${S.pickColour === 'sum:' + mode ? 'picking' : ''}" data-action="colour-open" data-key="sum:${mode}"${on ? ` style="--c:${col}"` : ''} title="Pick Summary ${label} header colour" aria-label="Pick Summary ${label} header colour"><i class="sum-col-dot" style="background:${on ? col : 'transparent'};border-color:${on ? col : 'var(--border)'}"></i><span>${label}</span></button>`;
      };
      const sumPickBar = !sumPickKey ? '' : `<div class="col-pick sum-col-pick">
        <span class="hint" style="font-size:11px;margin-right:2px">${sumPickMode === 'edit' ? 'Edit:' : 'Saved:'}</span>
        ${PICK_COLORS.map((c) => `<button class="col-sw ${c.toLowerCase() === String(sumPickCur).toLowerCase() ? 'on' : ''}" data-action="colour-set" data-key="${sumPickKey}" data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}
        <label class="col-own" title="Pick your own colour">+ own<input type="color" class="col-input" data-key="${sumPickKey}" value="${isHex(sumPickCur) ? sumPickCur : SUM_HEAD_DEFAULTS[sumPickMode]}"></label>
        <button class="btn small" data-action="colour-set" data-key="${sumPickKey}" data-c="none" title="Turn off colour fade">off</button>
        <button class="btn small" data-action="colour-set" data-key="${sumPickKey}" data-c="" title="Reset to default colour">default</button>
      </div>`;
      body = `<div class="look-2"><div class="look-l">
      <div class="panel">
        <div class="p-title">Skin</div>
        <div class="skin-group-lbl">Dark</div>
        <div class="skin-grid">${darkSkins}</div>
        <div class="skin-group-lbl">Light</div>
        <div class="skin-grid">${lightSkins}</div>
      </div>
      <div class="panel opt-panel">
        <div class="p-title">How it behaves</div>
        <div class="opt-row">
          <div class="opt-info">
            <b>Side tab</b>${tip(`Click a picture to open details; grey area opens large view.`)}
          </div>
          <div class="opt-seg" role="group" aria-label="Side tab">${[['docked', 'Docked'], ['float', 'Floating'], ['off', 'Off']].map(([v, l]) => `<button class="${sideTabStyle() === v ? 'on' : ''}" data-action="dtab-style" data-v="${v}" aria-pressed="${sideTabStyle() === v}">${l}</button>`).join('')}</div>
        </div>
        <div class="opt-row">
          <div class="opt-info">
            <b>Video boxes</b>${tip(`How the folder colour shows on the video boxes of the start page.`)}
          </div>
          <div class="opt-seg" role="group" aria-label="Video boxes">${[['arc', 'Thin arc'], ['fade', 'Colour fade']].map(([v, l]) => `<button class="${vidBoxStyle() === v ? 'on' : ''}" data-action="vidbox-style" data-v="${v}" aria-pressed="${vidBoxStyle() === v}">${l}</button>`).join('')}</div>
        </div>
        <div class="opt-row">
          <div class="opt-info">
            <b>Summary header fade</b>${tip(`Left-to-right colour fade on the Summary top bar for Saved and Edit mode.`)}
          </div>
          <div class="sum-col-pair">${sumColBtn('read', 'Saved')}${sumColBtn('edit', 'Edit')}</div>
        </div>${sumPickBar}
        <div class="opt-row">
          <div class="opt-info">
            <b>Takeaway &amp; tag boxes</b>${tip(`Differentiate Takeaway from Add a tag in the picture panel.`)}
          </div>
          <div class="opt-seg" role="group" aria-label="Takeaway and tag box style">${[['fade', 'Colour fade'], ['dashed', 'Dashed tag'], ['off', 'Off']].map(([v, l]) => `<button class="${fieldStyle() === v ? 'on' : ''}" data-action="field-style" data-v="${v}" aria-pressed="${fieldStyle() === v}">${l}</button>`).join('')}</div>
        </div>
        <div class="opt-row">
          <div class="opt-info">
            <b>Tag shortcut numbers</b>${tip(`Style of the shortcut number shown inside tag chips.`)}
          </div>
          <div class="opt-seg" role="group" aria-label="Tag shortcut number style">${[['cap', 'Split cap'], ['sup', 'Superscript']].map(([v, l]) => `<button class="${keyStyle() === v ? 'on' : ''}" data-action="key-style" data-v="${v}" aria-pressed="${keyStyle() === v}">${l}</button>`).join('')}</div>
        </div>
        <div class="opt-row">
          <div class="opt-info">
            <b>Single tag colour</b>${tip(`Show all tags in one colour. Off = each tag keeps its own colour.`)}
          </div>
          <div class="sum-col-pair">
            ${singleTagOn() ? `<button class="col-sym sum-col-btn ${S.pickColour === 'tag:single' ? 'picking' : ''}" data-action="colour-open" data-key="tag:single" style="--c:${singleTagColor()}" title="Pick single tag colour" aria-label="Pick single tag colour"><i class="sum-col-dot" style="background:${singleTagColor()};border-color:${singleTagColor()}"></i><span>Colour</span></button>` : ''}
            <label class="opt-switch" aria-label="Use a single colour for all tags">
              <input type="checkbox" data-action="toggle-single-tag" ${singleTagOn() ? 'checked' : ''}>
              <span class="opt-slider"></span>
            </label>
          </div>
        </div>${S.pickColour === 'tag:single' && singleTagOn() ? `<div class="col-pick sum-col-pick">
          <span class="hint" style="font-size:11px;margin-right:2px">Tag colour:</span>
          ${PICK_COLORS.map((c) => `<button class="col-sw ${c.toLowerCase() === singleTagColor().toLowerCase() ? 'on' : ''}" data-action="colour-set" data-key="tag:single" data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}
          <label class="col-own" title="Pick your own colour">+ own<input type="color" class="col-input" data-key="tag:single" value="${singleTagColor()}"></label>
          <button class="btn small" data-action="colour-set" data-key="tag:single" data-c="" title="Reset to default gold">default</button>
        </div>` : ''}
        <div class="opt-row">
          <div class="opt-info">
            <b>Single panel colour</b>${tip(`Use one colour for panel labels, boxes &amp; buttons (tags stay separate).`)}
          </div>
          <div class="sum-col-pair">
            ${singlePanelOn() ? `<button class="col-sym sum-col-btn ${S.pickColour === 'panel:single' ? 'picking' : ''}" data-action="colour-open" data-key="panel:single" style="--c:${singlePanelColor()}" title="Pick single panel colour" aria-label="Pick single panel colour"><i class="sum-col-dot" style="background:${singlePanelColor()};border-color:${singlePanelColor()}"></i><span>Colour</span></button>` : ''}
            <label class="opt-switch" aria-label="Use a single colour for panel controls">
              <input type="checkbox" data-action="toggle-single-panel" ${singlePanelOn() ? 'checked' : ''}>
              <span class="opt-slider"></span>
            </label>
          </div>
        </div>${S.pickColour === 'panel:single' && singlePanelOn() ? `<div class="col-pick sum-col-pick">
          <span class="hint" style="font-size:11px;margin-right:2px">Panel colour:</span>
          ${PICK_COLORS.map((c) => `<button class="col-sw ${c.toLowerCase() === singlePanelColor().toLowerCase() ? 'on' : ''}" data-action="colour-set" data-key="panel:single" data-c="${c}" style="background:${c}" aria-label="Colour ${c}"></button>`).join('')}
          <label class="col-own" title="Pick your own colour">+ own<input type="color" class="col-input" data-key="panel:single" value="${singlePanelColor()}"></label>
          <button class="btn small" data-action="colour-set" data-key="panel:single" data-c="" title="Reset to default gold">default</button>
        </div>` : ''}
        <div class="opt-row">
          <div class="opt-info">
            <b>Session note popup</b>${tip(`Show a preview card when hovering a folder (left list or start-page box) with a note.`)}
          </div>
          <label class="opt-switch" aria-label="Show session note popup on hover">
            <input type="checkbox" data-action="toggle-snote-hover" ${sessNoteHoverOn() ? 'checked' : ''}>
            <span class="opt-slider"></span>
          </label>
        </div>
        <div class="opt-row">
          <div class="opt-info">
            <b>Hide the bottom bar</b>${tip(`The bar with the buttons at the bottom left fades after 5 seconds and returns when the mouse goes near it. Off = always visible.`)}
          </div>
          <label class="opt-switch" aria-label="Hide the bottom bar after 5 seconds">
            <input type="checkbox" data-action="toggle-foot-auto" ${footAutoOn() ? 'checked' : ''}>
            <span class="opt-slider"></span>
          </label>
        </div>
      </div>
      </div>${lookPreview()}</div>`;
    } else {
      body = `
      <div class="set-2">
        <div class="set-col">
          <div class="panel">
            <div class="p-head"><span class="p-title">Your tags and notes</span>${tip(`Saved on this Mac and in kDrive as <b>_SmarTag-themes.json</b>${S.google && S.google.syncOn ? ', and in Google Drive (My Drive / SmarTag)' : ''}. On a new Mac just connect and they come back. This Mac also keeps a backup every day and before every delete.<br><b>Export</b> saves everything in one file: themes, tags and notes, with folder and file names. <b>Import</b> and <b>Restore</b> ask first: add to your tags, or replace everything. A copy of your current state is saved before either.`)}</div>
            <div class="set-line"><b>kDrive</b><span class="spacer"></span><span class="hint">${esc(syncText()) || '—'}</span></div>
            <div class="set-line"><b>Google Drive</b><span class="spacer"></span><span class="hint">${S.google && S.google.syncOn ? esc(gsyncText()) || '—' : `off · <button class="link" data-action="set-stab" data-tab="library">switch on in Library</button>`}</span></div>
            <div class="row">
              <button class="btn small primary" data-action="export-themes">Export…</button>
              <button class="btn small" data-action="import-themes">Import…</button>
              <button class="btn small" data-action="import-themes" data-from="backups">Restore from backup…</button>
              <button class="btn small" data-action="open-backups">Open backups folder</button>
            </div>
          </div>
          ${renderAutoPanel()}
        </div>
        <div class="set-col">
          <div class="panel">
            <div class="p-head"><span class="p-title">List to read or print</span>${tip('Every tagged picture and video: folder, file name, themes and notes. For reading only. To bring tags back, use Import.')}</div>
            <div class="row">
              <button class="btn small" data-action="export-report" data-format="pdf">PDF…</button>
              <button class="btn small" data-action="export-report" data-format="docx">Word…</button>
              <button class="btn small" data-action="export-report" data-format="csv">Excel / Numbers…</button>
            </div>
          </div>
          ${renderReconnectPanel()}
          <div class="panel">
            <div class="p-head"><span class="p-title">Previews on this Mac</span>${tip('Small copies of your pictures, so the app opens them at once. Clear only removes these copies, never your pictures.')}<span class="spacer"></span><span class="hint">${mb}${c ? ' of ' + c.limitMB : ''} MB</span></div>
            <label class="toggle"><input type="checkbox" data-action="toggle-prefetch" ${c && c.prefetch === false ? '' : 'checked'}> Load previews of all sessions in the background</label>
            <div class="row">
              <span class="hint">Limit</span>
              <input class="inp" id="cacheLimit" data-focus="cacheLimit" style="width:80px;height:28px" value="${c ? c.limitMB : ''}"> <span class="hint">MB</span>
              <button class="btn small" data-action="cache-limit">Save</button>
              <span class="spacer"></span>
              <button class="btn small" data-action="cache-clear">Clear</button>
            </div>
          </div>
        </div>
      </div>
      ${renderBrain()}`;
    }
    // Bags keeps its own page exactly as it is
    if (tab !== 'tags') return `<div class="settings">${tabs}<div class="set-main set-new">${body}</div></div>`;
    return `<div class="settings">${tabs}<div class="set-main"><div class="set-head"><span class="st-ic big" style="background:${cur[3]}" aria-hidden="true">${cur[2]}</span><span><h2>${esc(cur[1])}</h2><span class="hint">${esc(cur[4])}</span></span></div>${body}</div></div>`;
  }

  // load the next and previous big picture while you look at this one
  function preloadAround(v) {
    [v.i + 1, v.i - 1, v.i + 2].forEach((i) => {
      const e = byId.get(v.ids[i]);
      if (!e) return;
      const im = new Image();
      im.src = `kimg://preview/${e.f.id}?v=${encodeURIComponent(e.f.modified || 0)}`;
    });
  }

  function takeText(f) {
    return S.takeDraft[f.id] !== undefined ? S.takeDraft[f.id] : f.take || '';
  }
  function allTagsOpen() {
    try {
      return localStorage.getItem('tagsAll') === '1';
    } catch (e) {
      return false;
    }
  }
  // the tags you use most (counted over all pictures), for the "Your usual" row
  let usualMemo = null;
  function usualCats(skip, max) {
    if (!usualMemo || usualMemo.snap !== S.snap) {
      const cnt = new Map();
      for (const sid of Object.keys(S.snap.files || {})) for (const f of S.snap.files[sid]) for (const c of f.categories || []) cnt.set(c, (cnt.get(c) || 0) + 1);
      usualMemo = { snap: S.snap, cnt };
    }
    const cnt = usualMemo.cnt;
    return catsInView('')
      .filter((x) => !skip.has(x.c.id) && cnt.get(x.c.id) > 0)
      .sort((a, b) => cnt.get(b.c.id) - cnt.get(a.c.id) || a.n - b.n)
      .slice(0, max);
  }

  function noteText(f) {
    return S.noteDraft[f.id] !== undefined ? S.noteDraft[f.id] : f.note || '';
  }

  // ----- zoom for pictures -----
  const ZMIN = 1;
  const ZMAX = 8;
  function zoomButtons() {
    return `<span class="seg zoom" role="group" aria-label="Zoom">
      <button class="seg-b" data-action="zoom-out" title="Zoom out (−)" aria-label="Zoom out"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5M7.5 10.5h6"/></svg></button>
      <button class="seg-b wide" data-action="zoom-fit" title="Fit to window (0)" id="zoomPct">${Math.round(S.zoom.s * 100)}%</button>
      <button class="seg-b" data-action="zoom-in" title="Zoom in (+) — or use the mouse wheel / pinch" aria-label="Zoom in"><svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="M20 20l-4.5-4.5M7.5 10.5h6M10.5 7.5v6"/></svg></button>
    </span>`;
  }
  function applyZoom() {
    const w = document.getElementById('zoomwrap');
    if (w) w.style.transform = `translate(${S.zoom.x}px,${S.zoom.y}px) scale(${S.zoom.s})`;
    const b = document.getElementById('zoombox');
    if (b) b.classList.toggle('zoomed', S.zoom.s > 1);
    const p = document.getElementById('zoomPct');
    if (p) p.textContent = Math.round(S.zoom.s * 100) + '%';
  }
  function zoomStep(dir) {
    const cur = Math.round(S.zoom.s * 4) / 4;
    zoomTo(Math.round((cur + dir * 0.25) * 100) / 100);
  }
  // zoom to scale s, keeping the point (cx, cy) inside the box where it is
  function zoomTo(s, cx, cy) {
    const box = document.getElementById('zoombox');
    if (!box) return;
    s = Math.max(ZMIN, Math.min(ZMAX, s));
    if (cx === undefined) {
      cx = box.clientWidth / 2;
      cy = box.clientHeight / 2;
    }
    const z = S.zoom;
    z.x = cx - ((cx - z.x) * s) / z.s;
    z.y = cy - ((cy - z.y) * s) / z.s;
    z.s = s;
    if (s === 1) {
      z.x = 0;
      z.y = 0;
    }
    clampZoom();
    applyZoom();
  }
  function clampZoom() {
    const box = document.getElementById('zoombox');
    if (!box) return;
    const z = S.zoom;
    const w = box.clientWidth;
    const h = box.clientHeight;
    z.x = Math.min(0, Math.max(w - w * z.s, z.x));
    z.y = Math.min(0, Math.max(h - h * z.s, z.y));
  }

  // ----- video: where you stopped (this Mac only), custom player bar, volume badge -----
  let vidPosMemo = null; // parsed once; every video card asks for it on each redraw
  function vidPosAll() {
    if (!vidPosMemo) {
      try { vidPosMemo = JSON.parse(localStorage.getItem('vidPos') || '{}') || {}; } catch (e) { vidPosMemo = {}; }
    }
    return vidPosMemo;
  }
  // The path is only a second way to find a video (new ID after a re-upload, Google copy).
  // It is never used when two videos of the library would get the same one.
  const twinKeys = new WeakMap(); // per file list: path keys that more than one file has
  function vidPathKey(id) {
    const key = pathKeyOf(id);
    if (!key) return null;
    let twins = twinKeys.get(byId);
    if (!twins) {
      const seen = new Set();
      twins = new Set();
      for (const other of byId.keys()) {
        const k = pathKeyOf(other);
        if (k && seen.has(k)) twins.add(k);
        if (k) seen.add(k);
      }
      twinKeys.set(byId, twins);
    }
    return twins.has(key) ? null : key;
  }
  function pathKeyOf(id) {
    const en = byId.get(id);
    if (!en || !en.f || !en.f.path) return null;
    const segs = String(en.f.path).split(/[\\/]+/).map((s) => s.trim().replace(/\s+/g, ' ').toLowerCase()).filter(Boolean);
    if (segs.length >= 3) return 'p:' + segs.slice(-3).join('/');
    if (segs.length === 2) return 'p:' + segs.join('/');
    return null;
  }
  function vidPosGet(id) {
    const all = vidPosAll();
    const pk = vidPathKey(id);
    if (pk && !all[pk] && all[id]) {
      all[pk] = all[id];
      try { localStorage.setItem('vidPos', JSON.stringify(all)); } catch (e) { /* ignore */ }
    }
    const r = all[id] || (pk && all[pk]);
    return r && r[0] > 5 && r[1] > 0 && r[0] < r[1] - 10 ? { t: r[0], d: r[1] } : null;
  }
  function vidPosSet(id, t, d) {
    try {
      const all = vidPosAll();
      const val = [Math.floor(t), Math.floor(d || 0)];
      all[id] = val;
      const pk = vidPathKey(id);
      if (pk) all[pk] = val;
      localStorage.setItem('vidPos', JSON.stringify(all));
    } catch (e) { /* ignore */ }
  }
  function vidPosClear(id) {
    try {
      const all = vidPosAll();
      delete all[id];
      const pk = vidPathKey(id);
      if (pk) delete all[pk];
      localStorage.setItem('vidPos', JSON.stringify(all));
    } catch (e) { /* ignore */ }
  }
  let vidWatchedMemo = null;
  function vidWatchedAll() {
    if (!vidWatchedMemo) {
      try { vidWatchedMemo = JSON.parse(localStorage.getItem('vidWatched') || '{}') || {}; } catch (e) { vidWatchedMemo = {}; }
    }
    return vidWatchedMemo;
  }
  function vidWatchedGet(id) {
    const all = vidWatchedAll();
    const pk = vidPathKey(id);
    if (pk && !all[pk] && all[id]) {
      all[pk] = all[id];
      try { localStorage.setItem('vidWatched', JSON.stringify(all)); } catch (e) { /* ignore */ }
    }
    return !!(all[id] || (pk && all[pk]));
  }
  function vidWatchedSet(id, on) {
    try {
      const all = vidWatchedAll();
      const pk = vidPathKey(id);
      if (on) {
        all[id] = 1;
        if (pk) all[pk] = 1;
      } else {
        delete all[id];
        if (pk) delete all[pk];
      }
      localStorage.setItem('vidWatched', JSON.stringify(all));
    } catch (e) { /* ignore */ }
  }
  function vidWatchedToggle(id) {
    const next = !vidWatchedGet(id);
    vidWatchedSet(id, next);
    return next;
  }
  let vidDurMemo = null;
  function vidDurAll() {
    if (!vidDurMemo) {
      try { vidDurMemo = JSON.parse(localStorage.getItem('vidDur') || '{}') || {}; } catch (e) { vidDurMemo = {}; }
    }
    return vidDurMemo;
  }
  function vidDurGet(id) {
    const all = vidDurAll();
    const pk = vidPathKey(id);
    if (pk && !all[pk] && all[id]) {
      all[pk] = all[id];
      try { localStorage.setItem('vidDur', JSON.stringify(all)); } catch (e) { /* ignore */ }
    }
    return Number(all[id] || (pk && all[pk])) || 0;
  }
  function vidDurSet(id, d) {
    const sec = Math.floor(Number(d) || 0);
    if (sec <= 0) return;
    try {
      const all = vidDurAll();
      const pk = vidPathKey(id);
      if (all[id] === sec && (!pk || all[pk] === sec)) return;
      all[id] = sec;
      if (pk) all[pk] = sec;
      localStorage.setItem('vidDur', JSON.stringify(all));
    } catch (e) { /* ignore */ }
  }
  function vidLayout() {
    try { const m = localStorage.getItem('vidLayout'); return m === 'grid' || m === 'small' ? m : 'playlist'; } catch (e) { return 'playlist'; }
  }
  function setVidLayout(mode) {
    try { localStorage.setItem('vidLayout', mode === 'grid' || mode === 'small' ? mode : 'playlist'); } catch (e) {}
  }
  function vidTimelineOpen() {
    try { return localStorage.getItem('vidTimelineOpen') !== '0'; } catch (e) { return true; }
  }
  function setVidTimelineOpen(on) {
    try { localStorage.setItem('vidTimelineOpen', on ? '1' : '0'); } catch (e) {}
  }
  function picInspOpen() {
    try { return localStorage.getItem('picInspOpen') === '1'; } catch (e) { return false; }
  }
  function setPicInspOpen(on) {
    try { localStorage.setItem('picInspOpen', on ? '1' : '0'); } catch (e) {}
  }
  function findLinkedVideo(f) {
    if (!f || !Array.isArray(f.links)) return null;
    for (const l of f.links) {
      const en = byId.get(l.to);
      if (en && isVid(en.f)) {
        const parsed = window.SmarVideo ? window.SmarVideo.parseLinkTime(l.label) : null;
        return { f: en.f, link: l, parsed };
      }
    }
    return null;
  }
  function renderPicInspector(f) {
    const lv = findLinkedVideo(f);
    const chips = f.categories
      .map(cat)
      .filter((c) => c && isVisible(c))
      .map((c) => `<span class="chip" style="${chipStyle(c)}">${esc(c.name)}</span>`)
      .join('');
    const prose = window.SmarVideo ? window.SmarVideo.extractProse(noteText(f)) : noteText(f);
    const vidMarks = lv ? timeMarks(noteText(lv.f)) : [];
    const targetT = lv && lv.parsed ? lv.parsed.t : null;
    const vidPos = lv ? vidPosGet(lv.f.id) : null;
    const playT = targetT !== null ? targetT : vidPos ? vidPos.t : 0;

    return `
    <aside class="pic-insp" aria-label="Study Inspector">
      <div class="pi-head">
        <span class="pi-title" title="${esc(f.name)}">${esc(f.name)}</span>
        <button class="btn small" data-action="toggle-pic-insp" title="Hide Study Inspector">»</button>
      </div>
      <div class="pi-body">
        <div class="pi-thumb-wrap">
          <img alt="${esc(f.name)}" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}" data-action="view" data-id="${f.id}">
          ${lv ? `<button class="pi-play-ov" data-action="open-linked-vid" data-id="${lv.f.id}" data-t="${playT}" title="Watch ${esc(lv.f.name)} at ${fmtTime(playT)}">▶ ${lv.parsed ? lv.parsed.timeLabel : 'Play'}</button>` : ''}
        </div>
        ${f.take ? `<div class="pi-take">${esc(f.take)}</div>` : ''}
        <div class="pi-sec">
          <div class="vp-h">TAGS</div>
          <div class="chips">${chips || '<span class="chip none">No theme</span>'}</div>
        </div>
        ${prose ? `<div class="pi-sec"><div class="vp-h">NOTES</div><div class="pi-note">${esc(prose)}</div></div>` : ''}
        <div class="pi-sec">
          <div class="vp-h vp-row"><span>LINKED VIDEO</span><button class="link" data-action="link-open-pic" data-id="${f.id}">+ Link Video</button></div>
          ${lv ? `
            <div class="pi-vid-card">
              <div class="pi-vid-name" title="${esc(lv.f.name)}">🎬 ${esc(lv.f.name)}</div>
              <div class="pi-vid-acts">
                <button class="btn primary small" data-action="open-linked-vid" data-id="${lv.f.id}" data-t="${playT}">▶ Open at ${fmtTime(playT)}</button>
                <button class="btn small" data-action="open-linked-mini" data-id="${lv.f.id}" data-t="${playT}" title="Watch in floating corner window">📌 Mini</button>
              </div>
              ${vidMarks.length ? `<div class="pi-vmarks">${vidMarks.map((m) => `<button class="pi-vm ${targetT !== null && Math.abs(m.t - targetT) <= 2 ? 'on' : ''}" data-action="open-linked-vid" data-id="${lv.f.id}" data-t="${m.t}"><b>${esc(m.label)}</b><span>${esc(m.text || 'Bookmark')}</span></button>`).join('')}</div>` : ''}
            </div>
          ` : `<div class="vi-empty">No video linked yet. Click <b>+ Link Video</b> to connect a lecture.</div>`}
        </div>
      </div>
    </aside>`;
  }

  let skipToastTimer = null;
  function showSkipToast(zone) {
    const dur = Math.max(1, Math.round(zone.end - zone.start));
    const lbl = zone.label ? zone.label : 'Skip zone';
    S.skipToast = { dur, label: lbl, start: zone.start, end: zone.end };
    const el = document.getElementById('skipToast');
    if (el) {
      el.innerHTML = `<span>✂ Skipped ${fmtTime(dur)} · ${esc(lbl)}</span><button class="btn small" data-action="vid-watch-anyway">Watch anyway</button>`;
      el.classList.add('on');
    }
    clearTimeout(skipToastTimer);
    skipToastTimer = setTimeout(() => {
      S.skipToast = null;
      const el2 = document.getElementById('skipToast');
      if (el2) el2.classList.remove('on');
    }, 3500);
  }

  function checkVideoPlayback(v, vid) {
    if (!v || !v.duration || S.seeking || v.seeking) return;
    if (S.pendingRangeVal !== null && S.pendingRangeVal !== undefined && Date.now() - (S.seekAt || 0) < 1200) return;
    const t = v.currentTime;
    if (S.abLoop.a !== null && S.abLoop.b !== null && S.abLoop.b > S.abLoop.a && t >= S.abLoop.b) {
      v.currentTime = S.abLoop.a;
      return;
    }
    if (S.skipIgnoreEnd !== null && (t >= S.skipIgnoreEnd || t < S.skipIgnoreEnd - 3600)) {
      S.skipIgnoreEnd = null;
    }
    if (!S.skipMode || !window.SmarVideo) return;
    const entry = byId.get(vid);
    if (!entry) return;
    const zones = window.SmarVideo.parseSkipZones(noteText(entry.f));
    if (!zones.length) return;
    const hit = window.SmarVideo.findSkipTarget(t, zones, S.skipIgnoreEnd);
    if (hit) {
      v.currentTime = Math.min(v.duration - 0.1, hit.jumpTo);
      showSkipToast(hit.zone);
    }
  }

  function syncWatchedBtn(vid) {
    const b = document.getElementById('vbWatched');
    if (!b) return;
    const on = vidWatchedGet(vid);
    b.classList.toggle('on', on);
    b.setAttribute('aria-pressed', String(on));
    b.textContent = on ? '✓ Watched' : 'Watched';
  }

  function syncSeekOverlay(p) {
    const box = document.getElementById('vseekMarks');
    if (!box || !p) return;
    const vid = Number(p.dataset.id);
    const dur = p.duration && Number.isFinite(p.duration) ? p.duration : (vidDurGet(vid) || 0);
    if (!dur) return;
    const entry = byId.get(vid);
    const note = entry ? noteText(entry.f) : '';
    const abKey = `${S.abLoop.a ?? ''}:${S.abLoop.b ?? ''}`;
    const linksKey = (entry && entry.f.links ? entry.f.links : []).map((l) => l.to + ':' + (l.label || '')).join(',');
    const key = `${vid}|${Math.round(dur)}|${note}|${abKey}|${S.skipMode ? 1 : 0}|${S.seekMarks ? 1 : 0}|${linksKey}`;
    if (box.dataset.key === key) return;
    box.dataset.key = key;

    const skips = window.SmarVideo ? window.SmarVideo.parseSkipZones(note) : [];
    const marks = timeMarks(note);
    let html = '';
    for (const z of skips) {
      const l = Math.max(0, Math.min(100, (z.start / dur) * 100));
      const r = Math.max(0, Math.min(100, (z.end / dur) * 100));
      if (r > l) {
        html += `<span class="vs-skip ${S.skipMode ? '' : 'off'}" style="left:${l.toFixed(2)}%;width:${Math.max(0.35, r - l).toFixed(2)}%"></span>`;
      }
    }
    if (S.abLoop.a !== null) {
      const la = Math.max(0, Math.min(100, (S.abLoop.a / dur) * 100));
      const lb = S.abLoop.b !== null && S.abLoop.b > S.abLoop.a ? Math.max(0, Math.min(100, (S.abLoop.b / dur) * 100)) : la;
      html += `<span class="vs-loop" style="left:${la.toFixed(2)}%;width:${Math.max(0.6, lb - la).toFixed(2)}%" title="A–B Loop"></span>`;
    }
    if (S.seekMarks) {
      for (const m of marks) {
        const pos = Math.max(0, Math.min(100, (m.t / dur) * 100));
        html += `<span class="vs-tick note" data-kind="note" data-time="${esc(m.label)}" data-title="${esc(m.text || 'Bookmark')}" style="left:${pos.toFixed(2)}%"></span>`;
      }
      const chartPts = [];
      for (const l of (entry && entry.f.links ? entry.f.links : [])) {
        const en = byId.get(l.to);
        if (!en || isVid(en.f)) continue;
        const parsed = window.SmarVideo ? window.SmarVideo.parseLinkTime(l.label) : null;
        if (!parsed) continue;
        const pos = Math.max(0, Math.min(100, (parsed.t / dur) * 100));
        chartPts.push({ pos, t: parsed.t, timeLabel: parsed.timeLabel, f: en.f });
      }
      chartPts.sort((a, b) => a.t - b.t);
      const clusters = [];
      for (const pt of chartPts) {
        const prev = clusters[clusters.length - 1];
        if (prev && Math.abs(pt.pos - prev.pos) < 0.35) {
          prev.items.push(pt);
        } else {
          clusters.push({ pos: pt.pos, t: pt.t, items: [pt] });
        }
      }
      for (const cl of clusters) {
        const first = cl.items[0];
        const cnt = cl.items.length;
        const title = cnt > 1 ? `${first.f.take || first.f.name} (+${cnt - 1} more)` : (first.f.take || first.f.name);
        html += `<span class="vs-tick chart ${cnt > 1 ? 'cluster' : ''}" data-kind="chart" data-cid="${first.f.id}" data-cmod="${encodeURIComponent(first.f.modified || 0)}" data-cnt="${cnt}" data-time="${esc(first.timeLabel)}" data-title="${esc(title)}" style="left:${cl.pos.toFixed(2)}%"></span>`;
      }
    }
    box.innerHTML = html;
  }

  function vbarHtml(f) {
    const abOn = S.abLoop.a !== null;
    const abText = S.abLoop.b !== null ? `A–B ${fmtTime(S.abLoop.a)}–${fmtTime(S.abLoop.b)} ×` : S.abLoop.a !== null ? `A ${fmtTime(S.abLoop.a)}–… ×` : '';
    const pl = document.getElementById('player');
    const dur = pl && pl.duration && Number.isFinite(pl.duration) ? pl.duration : (f ? vidDurGet(f.id) || 0 : 0);
    const initVal = S.pendingRangeVal !== null && S.pendingRangeVal !== undefined
      ? S.pendingRangeVal
      : (pl && dur && Number(pl.dataset.id) === (f && f.id) ? Math.round(((pl.currentTime || 0) / dur) * 1000) : 0);
    const ICON_FS = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
    const ICON_FS_EXIT = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>';
    const isFs = !!document.fullscreenElement;
    return `<div class="vbar" id="vbar"><button class="vb" data-action="vid-toggle" id="vbPlay" aria-label="Play or pause">▶</button><button class="vb vb-sm" data-action="vid-jump-back20" title="Back 20s (Shift+←)">↺20</button><button class="vb vb-sm" data-action="vid-jump-back" title="Back 10s (←)">↺10</button><button class="vb vb-sm" data-action="vid-jump-fwd" title="Forward 10s (→)">10↻</button><button class="vb vb-sm" data-action="vid-jump-fwd20" title="Forward 20s (Shift+→)">20↻</button><span class="vb-time" id="vbTime">00:00 / 00:00</span><div class="vseek-wrap"><div class="vseek-track" id="vseekMarks"></div><input id="vseek" type="range" min="0" max="1000" step="1" value="${initVal}" aria-label="Seek"></div>${abOn ? `<button class="vb-pill on" data-action="vid-ab-clear" title="Clear A–B loop">${abText}</button>` : ''}<button class="vb" data-action="vid-mute" id="vbMute" aria-label="Mute or unmute">🔊</button><span class="vb-time vb-vol" id="vbVol">100%</span><button class="vb vb-fs" data-action="vid-fullscreen" id="vbFs" title="${isFs ? 'Exit full screen (Esc)' : 'Full screen'}" aria-label="${isFs ? 'Exit full screen' : 'Full screen'}">${isFs ? ICON_FS_EXIT : ICON_FS}</button></div><div class="vol-badge" id="volBadge" aria-live="polite"></div>`;
  }
  function syncActiveJumpNote(p, overrideT) {
    const t = overrideT !== undefined ? overrideT : (p.currentTime || 0);
    const rows = document.querySelectorAll('.vi-jump-row[data-t]');
    let activeIdx = -1;
    rows.forEach((r, i) => {
      if (Number(r.dataset.t) <= t + 0.5) activeIdx = i;
    });
    rows.forEach((r, i) => r.classList.toggle('active', i === activeIdx));

    const cards = document.querySelectorAll('.vt-card.note[data-t]');
    let activeCard = -1;
    cards.forEach((c, i) => {
      if (Number(c.dataset.t) <= t + 0.5) activeCard = i;
    });
    cards.forEach((c, i) => c.classList.toggle('active', i === activeCard));

    const lcharts = document.querySelectorAll('.vi-lchart[data-t], .vt-lchart[data-t]');
    let activeChartT = null;
    lcharts.forEach((c) => {
      const ct = Number(c.dataset.t);
      if (ct <= t + 2 && (activeChartT === null || ct >= activeChartT)) activeChartT = ct;
    });
    lcharts.forEach((c) => c.classList.toggle('active', activeChartT !== null && Number(c.dataset.t) === activeChartT));
    const stripEl = document.querySelector('.vt-strip');
    if (stripEl) stripEl.classList.toggle('has-active', activeChartT !== null);
    if (S.stripMode === 'near') {
      const stripCharts = document.querySelectorAll('.vt-strip .vt-lchart');
      if (stripCharts.length > 6) {
        let anchorIdx = 0;
        stripCharts.forEach((el, i) => {
          const ct = el.dataset.t !== undefined ? Number(el.dataset.t) : NaN;
          if (!Number.isNaN(ct) && ct <= t + 2) anchorIdx = i;
        });
        const shifted = Math.max(0, Math.min(stripCharts.length - 1, anchorIdx + (S.stripOffset || 0)));
        const win = nearChartWindow(stripCharts.length, shifted, 5);
        stripCharts.forEach((el, i) => el.classList.toggle('vt-far', i < win.start || i > win.end));
      }
    }

    const lbl = document.getElementById('vtPlayTime');
    if (lbl) lbl.textContent = fmtTime(t);
    const qbtn = document.getElementById('quickNoteTime');
    if (qbtn) qbtn.textContent = fmtTime(t);
  }
  function syncVbar() {
    const p = document.getElementById('player');
    if (!p) return;
    const vid = Number(p.dataset.id);
    const dur = p.duration && Number.isFinite(p.duration) ? p.duration : (vidDurGet(vid) || 0);
    if (!S.seeking && S.pendingRangeVal !== null && S.pendingRangeVal !== undefined && !p.seeking && Date.now() - (S.seekAt || 0) > 1500) {
      S.pendingRangeVal = null;
      S.seekCommitted = false;
    }
    const hold = S.seeking || (S.pendingRangeVal !== null && S.pendingRangeVal !== undefined && (p.seeking || Date.now() - (S.seekAt || 0) < 1500) && Date.now() - (S.seekAt || 0) < 5000);
    const shownT = hold && dur && S.pendingRangeVal !== null && S.pendingRangeVal !== undefined
      ? (Number(S.pendingRangeVal) / 1000) * dur
      : (p.currentTime || 0);
    const set = (id, fn) => { const el = document.getElementById(id); if (el) fn(el); };
    set('vbPlay', (el) => { el.textContent = p.paused ? '▶' : '❚❚'; });
    set('vbTime', (el) => {
      const mini = !!document.getElementById('minislot');
      el.textContent = mini ? fmtTime(shownT) : fmtTime(shownT) + ' / ' + fmtTime(dur);
    });
    set('vseek', (el) => {
      if (S.seeking) return;
      if (hold && S.pendingRangeVal !== null && S.pendingRangeVal !== undefined) {
        el.value = String(S.pendingRangeVal);
      } else if (dur) {
        el.value = String(Math.round(((p.currentTime || 0) / dur) * 1000));
      }
    });
    set('vbMute', (el) => { el.textContent = p.muted || p.volume === 0 ? '🔇' : '🔊'; });
    set('vbVol', (el) => { el.textContent = p.muted ? 'muted' : Math.round(p.volume * 100) + '%'; });
    syncSeekOverlay(p);
    syncActiveJumpNote(p, shownT);
  }
  let volTimer = null;
  function showVol(p) {
    const b = document.getElementById('volBadge');
    if (!b) return;
    b.textContent = p.muted || p.volume === 0 ? '🔇 0%' : '🔊 ' + Math.round(p.volume * 100) + '%';
    b.classList.add('on');
    clearTimeout(volTimer);
    volTimer = setTimeout(() => b.classList.remove('on'), 1100);
    syncVbar();
  }
  const RATES = [1, 1.25, 1.5, 1.75, 2];
  function speedButtons() {
    return `<span class="seg speed" role="group" aria-label="Playback speed">${RATES.map(
      (r) => `<button class="seg-b wide ${S.rate === r ? 'on' : ''}" data-action="speed" data-rate="${r}" title="Speed ${r}× (S cycles)" aria-pressed="${S.rate === r}">${r}×</button>`
    ).join('')}</span>`;
  }
  function setRate(r) {
    S.rate = r;
    const pl = document.getElementById('player');
    if (pl) pl.playbackRate = r;
    syncSpeedButtons();
  }
  function syncSpeedButtons() {
    document.querySelectorAll('.speed .seg-b').forEach((b) => {
      const on = Number(b.dataset.rate) === S.rate;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function renderMarks(f) {
    if (!isVid(f)) return '';
    const note = noteText(f);
    const marks = timeMarks(note).slice().sort((a, b) => a.t - b.t);
    const skips = window.SmarVideo ? window.SmarVideo.parseSkipLines(note) : [];
    if (!marks.length && !skips.length) return '';
    const markRows = marks.map((m) =>
      S.confirmMark && S.confirmMark.id === f.id && S.confirmMark.line === m.line
        ? `<div class="mark-row confirm"><span class="mark-q">Delete <b>${esc(m.label)}</b>${m.text ? ' ' + esc(m.text) : ''}?</span><button class="btn small danger" data-action="del-mark-yes" data-line="${m.line}">Yes</button><button class="btn small" data-action="del-mark-no">No</button></div>`
        : `<div class="mark-row"><button class="mark" data-action="seek" data-t="${m.t}" title="Jump to ${esc(m.label)}"><b>${esc(m.label)}</b>${m.text ? ' ' + esc(m.text) : ''}</button><button class="mark-x" data-action="del-mark" data-line="${m.line}" aria-label="Delete this line" title="Delete this line">×</button></div>`
    );
    const skipRows = skips.map((z) =>
      S.confirmMark && S.confirmMark.id === f.id && S.confirmMark.line === z.line
        ? `<div class="mark-row confirm"><span class="mark-q">Delete skip <b>${esc(z.startLabel)}–${esc(z.endLabel)}</b>?</span><button class="btn small danger" data-action="del-mark-yes" data-line="${z.line}">Yes</button><button class="btn small" data-action="del-mark-no">No</button></div>`
        : `<div class="mark-row"><button class="mark mark-skip" data-action="seek" data-t="${z.start}" title="Jump to start of skip zone (${esc(z.startLabel)}–${esc(z.endLabel)})"><b>✂ ${esc(z.startLabel)}–${esc(z.endLabel)}</b>${z.label ? ' ' + esc(z.label) : ''}</button><button class="mark-x" data-action="del-mark" data-line="${z.line}" aria-label="Delete this skip zone" title="Delete this skip zone">×</button></div>`
    );
    return `<div class="marks">${markRows.concat(skipRows).join('')}</div>`;
  }

  function vsideHidden() {
    try {
      return localStorage.getItem('vsideHidden') === '1';
    } catch (e) {
      return false;
    }
  }

  function renderVideoStudio(v, f, s) {
    const note = noteText(f);
    const marks = timeMarks(note).slice().sort((a, b) => a.t - b.t);
    const skips = window.SmarVideo ? window.SmarVideo.parseSkipLines(note) : [];
    const mergedSkips = window.SmarVideo ? window.SmarVideo.parseSkipZones(note) : [];
    const pos = vidPosGet(f.id);
    const rawDur = (pos && pos.d) || vidDurGet(f.id) || 0;
    const effDur = rawDur && mergedSkips.length && window.SmarVideo ? window.SmarVideo.effectiveDuration(rawDur, mergedSkips) : rawDur;
    const skippedSec = rawDur && effDur ? Math.max(0, rawDur - effDur) : 0;
    const watched = vidWatchedGet(f.id);
    const tab = S.vidTab === 'skips' ? 'skips' : S.vidTab === 'charts' ? 'charts' : 'notes';
    const tlOpen = vidTimelineOpen();
    const linkedList = (f.links || [])
      .map((l) => {
        const en = byId.get(l.to);
        if (!en) return null;
        const parsed = window.SmarVideo ? window.SmarVideo.parseLinkTime(l.label) : null;
        return { l, en, parsed };
      })
      .filter(Boolean)
      .sort((a, b) => {
        const ta = a.parsed ? a.parsed.t : Infinity;
        const tb = b.parsed ? b.parsed.t : Infinity;
        if (ta !== tb) return ta - tb;
        return a.en.f.name.localeCompare(b.en.f.name);
      });

    // Applied topics (clean pills with × remove)
    const appliedChips = f.categories
      .map(cat)
      .filter(Boolean)
      .map((c) => `<span class="vi-topic" style="border-color:${tagCol(c)}66"><span class="dot" style="background:${tagCol(c)}"></span><span>${esc(c.name)}</span><button class="vi-topic-x" data-action="viewer-apply" data-id="${c.id}" title="Remove ${esc(c.name)}" aria-label="Remove ${esc(c.name)}">×</button></span>`)
      .join('');
    const findQ = (S.tbFind || '').trim();
    const dropList = S.topicDrop || findQ ? catsInView(S.tbFind || '') : [];
    const matchHtml = S.topicDrop || findQ
      ? `<div class="vi-dropdown" role="listbox">${dropList.length ? dropList.map(({ c, n }) => {
          const on = f.categories.indexOf(c.id) >= 0;
          return `<button class="vi-match ${on ? 'on' : ''}" data-action="viewer-apply" data-id="${c.id}"><span class="dot" style="background:${tagCol(c)}"></span><span class="vi-mk">${n}</span><span class="vi-mname">${esc(c.name)}</span><span class="vi-mchk">${on ? '✓' : '+'}</span></button>`;
        }).join('') : `<div class="vi-empty">No tags match “${esc(findQ)}”.</div>`}</div>`
      : '';

    // Synchronized Jump-Notes list
    const plEl = document.querySelector('#vidslot #player');
    const curT = plEl ? plEl.currentTime || 0 : pos ? pos.t : 0;
    let activeMarkIdx = -1;
    marks.forEach((m, idx) => { if (m.t <= curT + 0.5) activeMarkIdx = idx; });

    const jumpListHtml = marks.length
      ? `<div class="vi-jump-list">${marks.map((m, idx) => {
          if (S.studioEdit) {
            return `<div class="vi-jump-row edit ${idx === activeMarkIdx ? 'active' : ''}" data-t="${m.t}">
              <button class="vi-jtime-btn" data-action="seek" data-t="${m.t}" title="Jump to ${esc(m.label)}">${esc(m.label)}</button>
              <input class="vi-jedit" type="text" data-fid="${f.id}" data-line="${m.line}" value="${esc(m.text || '')}" placeholder="Bookmark…" autocomplete="off">
              <button class="vi-jdel on" data-action="del-mark-yes" data-line="${m.line}" title="Delete jump-note" aria-label="Delete jump-note">×</button>
            </div>`;
          }
          return `<div class="vi-jump-row ${idx === activeMarkIdx ? 'active' : ''}" data-t="${m.t}">
            <button class="vi-jump-go" data-action="seek" data-t="${m.t}" title="Jump to ${esc(m.label)}">
              <span class="vi-jdot"></span>
              <span class="vi-jtime">${esc(m.label)}</span>
              <span class="vi-jtxt">${esc(m.text || 'Bookmark')}</span>
            </button>
          </div>`;
        }).join('')}</div>`
      : `<div class="vi-empty">No jump-notes yet. Type below or press <b>N</b> while watching.</div>`;

    // Tab 2: Easy Skip Zones Editor
    const skipRowsHtml = skips.length
      ? `<div class="vi-skip-list">${skips.map((z) => {
          if (S.confirmMark && S.confirmMark.id === f.id && S.confirmMark.line === z.line) {
            return `<div class="mark-row confirm"><span class="mark-q">Delete skip <b>${esc(z.startLabel)}–${esc(z.endLabel)}</b>?</span><button class="btn small danger" data-action="del-mark-yes" data-line="${z.line}">Yes</button><button class="btn small" data-action="del-mark-no">No</button></div>`;
          }
          return `<div class="vi-skip-row">
            <button class="vi-skip-go" data-action="seek" data-t="${z.start}" title="Jump to ${esc(z.startLabel)}">
              <span class="vi-skip-ic">✂</span>
              <span class="vi-skip-rng">${esc(z.startLabel)} – ${esc(z.endLabel)}</span>
              <span class="vi-skip-lbl">${esc(z.label || 'Off-topic')}</span>
            </button>
            <button class="vi-jdel" data-action="del-mark" data-line="${z.line}" title="Remove skip zone" aria-label="Remove skip zone">×</button>
          </div>`;
        }).join('')}</div>`
      : `<div class="vi-empty">No Skip Zones yet. Use <b>From / To</b> below or press <b>X</b> twice while watching.</div>`;

    const skipsTabHtml = `
      <div class="vi-sec">
        <div class="vi-skip-mode-card">
          <div>
            <div class="vi-sm-title">Auto-Skip Non-Trading Parts</div>
            <div class="vi-sm-sub">${skippedSec > 0 && window.SmarVideo ? `Skipping ${window.SmarVideo.formatShortDur(skippedSec)} · ${window.SmarVideo.formatShortDur(effDur)} trading` : skips.length ? `${plural(skips.length, 'skip zone')} active` : 'Mark intro chat or off-topic Q&A'}</div>
          </div>
          <button class="vi-switch ${S.skipMode ? 'on' : ''}" data-action="vid-skip-mode" aria-pressed="${S.skipMode}">${S.skipMode ? 'Focus ON' : 'Full Video'}</button>
        </div>
      </div>
      <div class="vi-sec">
        <div class="vp-h">ADD SKIP ZONE (EASY)</div>
        <div class="vi-skip-form">
          <div class="vi-sf-row">
            <label>From</label>
            <input id="skipFrom" class="inp vi-sinp" type="text" value="${esc(S.skipDraft.from || '')}" placeholder="00:00">
            <button class="btn small" data-action="skip-set-from" title="Use current video time">Now</button>
          </div>
          <div class="vi-sf-row">
            <label>To</label>
            <input id="skipTo" class="inp vi-sinp" type="text" value="${esc(S.skipDraft.to || '')}" placeholder="05:00">
            <button class="btn small" data-action="skip-set-to" title="Use current video time">Now</button>
            <button class="btn small" data-action="skip-add-to" data-sec="60" title="Add 1 minute to From">+1m</button>
            <button class="btn small" data-action="skip-add-to" data-sec="300" title="Add 5 minutes to From">+5m</button>
          </div>
          <div class="vi-sf-row">
            <label>Note</label>
            <input id="skipLabel" class="inp vi-sinp" type="text" value="${esc(S.skipDraft.label || '')}" placeholder="Off-topic, intro, break…">
          </div>
          <button class="btn primary small vi-skip-add" data-action="skip-add-form">✂ Add Skip Zone</button>
        </div>
      </div>
      <div class="vi-sec">
        <div class="vp-h">SKIPPED SEGMENTS (${skips.length})</div>
        ${skipRowsHtml}
      </div>`;

    // Tab 3: Inline Lecture Playlist
    const playlistTabHtml = `
      <div class="vi-sec">
        <div class="vp-h">IN THIS SESSION (${v.ids.length})</div>
        <div class="vi-pl">
          ${v.ids.map((vidId, idx) => {
            const en = byId.get(vidId);
            if (!en) return '';
            const vf = en.f;
            const w = vidWatchedGet(vf.id);
            const p = vidPosGet(vf.id);
            return `<button class="vi-pl-row ${idx === v.i ? 'on' : ''}" data-action="vid-jump-idx" data-idx="${idx}">
              <span class="vi-pl-idx">${w ? '✓' : String(idx + 1).padStart(2, '0')}</span>
              <span class="vi-pl-name">${esc(vf.name)}</span>
              ${p ? `<span class="vi-pl-pos">${fmtTime(p.t)}</span>` : ''}
            </button>`;
          }).join('')}
        </div>
      </div>`;

    // Notes tab body
    const modMs = f.modified ? (Number(f.modified) < 1e12 ? Number(f.modified) * 1000 : Number(f.modified)) : 0;
    const dateStr = modMs ? new Date(modMs).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
    const sizeStr = f.size ? (f.size >= 1073741824 ? (f.size / 1073741824).toFixed(1) + ' GB' : Math.round(f.size / 1048576) + ' MB') : '—';
    let lenStr = '—';
    if (rawDur && window.SmarVideo) {
      if (skippedSec > 0) {
        const effShort = window.SmarVideo.formatShortDur(effDur);
        const rawShort = window.SmarVideo.formatShortDur(rawDur);
        lenStr = effShort !== rawShort
          ? `${effShort} trading (${rawShort} raw)`
          : `${fmtTime(effDur)} trading (−${fmtTime(skippedSec)})`;
      } else {
        lenStr = fmtTime(rawDur);
      }
    }

    const notesTabHtml = `
      <div class="vi-sec">
        <div class="vp-h lbl-take">SUMMARY</div>
        <input class="take-box" id="takeBox" type="text" data-focus="take-${f.id}" data-id="${f.id}" maxlength="240" value="${esc(takeText(f))}" placeholder="One-line takeaway for this lecture…" autocomplete="off" spellcheck="false">
      </div>
      <div class="vi-sec">
        <div class="vp-h vp-row lbl-tag"><span>TOPICS</span><span class="hint">${f.categories.length} tagged</span></div>
        ${appliedChips ? `<div class="vi-topics">${appliedChips}</div>` : ''}
        <div class="vi-topic-drop-wrap">
          <div class="tbfind-wrap vi-drop-inp">
            <input class="tbfind" type="search" data-focus="tbfind" id="tbFind" value="${esc(S.tbFind || '')}" placeholder="Search or pick a tag…" aria-label="Search or pick a tag" autocomplete="off" spellcheck="false">
            ${S.tbFind ? '<button class="tbfind-x" data-action="tbfind-clear" title="Clear" aria-label="Clear">×</button>' : ''}
            <button class="vi-drop-btn" data-action="vid-topic-drop" title="Show all tags" aria-label="Show all tags" aria-expanded="${!!S.topicDrop}">${S.topicDrop ? '▴' : '▾'}</button>
          </div>
          ${matchHtml}
        </div>
      </div>
      <div class="vi-sec">
        <div class="vp-h">STUDY STATUS</div>
        <div class="vi-seg" role="group" aria-label="Study status">
          <button class="vi-seg-b ${f.star ? 'on star' : ''}" data-action="vid-toggle-star" aria-pressed="${!!f.star}">★ Key Ref</button>
          <button class="vi-seg-b ${watched ? 'on ok' : ''}" id="vbWatched" data-action="vid-watched" aria-pressed="${watched}">✓ Reviewed</button>
          <button class="vi-seg-b ${f.ask ? 'on ask' : ''}" data-action="vid-toggle-ask" aria-pressed="${!!f.ask}">? Question</button>
        </div>
      </div>
      <div class="vi-sec">
        <div class="vp-h vp-row">
          <span>JUMP-NOTES (${marks.length})</span>
        </div>
        ${jumpListHtml}
        <div class="vi-quick-add">
          <span class="vi-qa-time" id="quickNoteTime">${fmtTime(curT)}</span>
          <input id="quickNoteInput" data-keep="qn-${f.id}" data-id="${f.id}" class="vi-qa-inp" type="text" placeholder="Add jump-note at current time (Enter)…" autocomplete="off">
        </div>
      </div>
      <div class="vi-sec">
        <div class="vp-h lbl-note">NOTES</div>
        <textarea id="vidProseBox" data-focus="vprose-${f.id}" data-id="${f.id}" class="note-box vi-note-box" placeholder="Write your explanation of this video…">${esc(S.proseDraft[f.id] ? S.proseDraft[f.id].text : window.SmarVideo ? window.SmarVideo.extractProse(note) : note)}</textarea>
      </div>
      <div class="vi-meta">
        <div><span>File</span><b>${esc(f.name)}</b></div>
        <div><span>Folder</span><b>${esc(s ? s.name : '—')}${f.sub ? ' / ' + esc(f.sub) : ''}</b></div>
        <div><span>Trading Length</span><b>${esc(lenStr)}</b></div>
        <div><span>Size · Date</span><b>${esc(sizeStr)} · ${esc(dateStr)}</b></div>
      </div>`;

    // Bottom Study Strip — unified chronological timeline (Jump-Notes + Skip Zones + Linked Charts sorted by time)
    const stripItems = [];
    marks.forEach((m, idx) => {
      stripItems.push({
        t: m.t,
        ord: 0,
        html: `<button class="vt-card note ${idx === activeMarkIdx ? 'active' : ''}" data-action="seek" data-t="${m.t}" data-tip="⚑ ${esc(m.label)}${m.text ? ' · ' + esc(m.text) : ''}" aria-label="Jump to ${esc(m.label)}"><b>⚑</b><i></i></button>`,
      });
    });
    mergedSkips.forEach((z) => {
      const durSec = Math.max(0, Math.round(z.end - z.start));
      const durLbl = durSec >= 3600 ? Math.round(durSec / 3600) + 'h' : durSec >= 60 ? Math.round(durSec / 60) + 'm' : durSec + 's';
      stripItems.push({
        t: z.start,
        ord: 1,
        html: `<button class="vt-card skip ${S.skipMode ? '' : 'off'}" data-action="seek" data-t="${z.start}" data-tip="✂ ${fmtTime(z.start)}–${fmtTime(z.end)}${z.label ? ' · ' + esc(z.label) : ''}"><i>✂</i><span>${durLbl}</span></button>`,
      });
    });

    let anchorChartIdx = 0;
    linkedList.forEach(({ parsed }, idx) => {
      if (parsed && parsed.t <= curT + 2) anchorChartIdx = idx;
    });
    const useNear = S.stripMode === 'near' && linkedList.length > 6;
    const shiftedAnchor = linkedList.length ? Math.max(0, Math.min(linkedList.length - 1, anchorChartIdx + (S.stripOffset || 0))) : 0;
    const nearWin = useNear ? nearChartWindow(linkedList.length, shiftedAnchor, 5) : { start: 0, end: linkedList.length - 1 };

    linkedList.forEach(({ l, en, parsed }, idx) => {
      const cf = en.f;
      const tAttr = parsed ? `data-t="${parsed.t}"` : '';
      const isAct = parsed && parsed.t <= curT + 2 && idx === anchorChartIdx;
      const isFar = useNear && (idx < nearWin.start || idx > nearWin.end);
      const firstCat = cf.categories.map(cat).filter(Boolean)[0];
      stripItems.push({
        t: parsed ? parsed.t : Infinity,
        ord: 2,
        html: `<div class="vt-lchart ${isAct ? 'active' : ''} ${isFar ? 'vt-far' : ''}" data-idx="${idx}" ${tAttr}>
        <img class="vt-lc-img" alt="" loading="lazy" src="kimg://grid/${cf.id}?v=${encodeURIComponent(cf.modified || 0)}">
        <span class="vt-lc-now">● NOW</span>
        ${firstCat ? `<span class="vt-lc-tag" style="color:${tagCol(firstCat)}">${esc(firstCat.name)}</span>` : ''}
        ${parsed ? `<span class="vt-lc-badge">${esc(parsed.timeLabel)}</span>` : `<span class="vt-lc-badge muted">Chart</span>`}
        <div class="vt-lc-split">
          ${parsed ? `<button class="vt-lc-half vtime" data-action="seek" data-t="${parsed.t}" title="Jump video to ${esc(parsed.timeLabel)}"><b>▶</b><span>Time</span></button>
          <button class="vt-lc-half vfull" data-action="link-go" data-id="${cf.id}" title="Full Peek: ${esc(cf.take || cf.name)}"><b>⛶</b><span>Full</span></button>
          <button class="vt-lc-half vpin" data-action="chart-pin" data-id="${cf.id}" title="Pin in right panel parallel to video"><b>◫</b><span>Side</span></button>` : `<button class="vt-lc-half vfull full-top" data-action="link-go" data-id="${cf.id}" title="Full Peek: ${esc(cf.take || cf.name)}"><b>⛶</b><span>Full</span></button>
          <button class="vt-lc-half vpin full-bot" data-action="chart-pin" data-id="${cf.id}" title="Pin in right panel parallel to video"><b>◫</b><span>Side</span></button>`}
        </div>
        ${S.studioEdit ? `<button class="vt-lc-x" data-action="link-del" data-id="${cf.id}" title="Unlink immediately" aria-label="Unlink">×</button>` : ''}
      </div>`,
      });
    });
    stripItems.sort((a, b) => (a.t !== b.t ? a.t - b.t : a.ord - b.ord));
    const stripHtml = stripItems.map((x) => x.html).join('');

    const catCounts = new Map();
    linkedList.forEach(({ en }) => {
      (en.f.categories || []).forEach((cid) => {
        if (cat(cid)) catCounts.set(cid, (catCounts.get(cid) || 0) + 1);
      });
    });
    const cq = (S.chartFilter.q || '').trim().toLowerCase();
    const filteredCharts = linkedList.filter(({ en }) => {
      const cf = en.f;
      if (S.chartFilter.cat !== null && !(cf.categories || []).includes(S.chartFilter.cat)) return false;
      if (!cq) return true;
      const hay = `${cf.name} ${cf.take || ''} ${(cf.categories || []).map((cid) => (cat(cid) || {}).name || '').join(' ')}`.toLowerCase();
      return hay.includes(cq);
    });
    const chartFilterPills = catCounts.size
      ? `<div class="vi-cf-pills">
          <button class="vi-cf-pill ${S.chartFilter.cat === null ? 'on' : ''}" data-action="chart-filter-cat" data-id="">All (${linkedList.length})</button>
          ${Array.from(catCounts.entries()).map(([cid, cnt]) => {
            const c = cat(cid);
            const on = S.chartFilter.cat === cid;
            return `<button class="vi-cf-pill ${on ? 'on' : ''}" data-action="chart-filter-cat" data-id="${cid}" style="--pc:${tagCol(c)}"><span class="dot" style="background:${tagCol(c)}"></span>${esc(c.name)} (${cnt})</button>`;
          }).join('')}
        </div>`
      : '';

    const chartsTabHtml = `
      <div class="vi-sec vi-charts-top">
        <button class="btn primary small vi-skip-add" data-action="link-open">+ Link chart at ${fmtTime(curT)} (L)</button>
        ${linkedList.length ? `<button class="btn small" data-action="chart-grid-open" title="Browse all linked charts in a grid">⊞ Grid</button>` : ''}
      </div>
      ${linkedList.length ? `<div class="vi-sec vi-chart-filters">
        <input id="viChartSearch" data-focus="vichart-q" class="vi-qa-inp" type="search" placeholder="Filter ${linkedList.length} charts…" value="${esc(S.chartFilter.q || '')}">
        ${chartFilterPills}
      </div>` : ''}
      <div class="vi-sec">
        <div class="vp-h">LINKED CHARTS (${filteredCharts.length}${filteredCharts.length !== linkedList.length ? ' / ' + linkedList.length : ''})</div>
        ${filteredCharts.length ? `<div class="vi-charts-list">${filteredCharts.map(({ l, en, parsed }) => {
          const cf = en.f;
          const tAttr = parsed ? `data-t="${parsed.t}"` : '';
          const cTags = cf.categories.map(cat).filter(Boolean).slice(0, 3).map((c) => `<span class="chip" style="${chipStyle(c)}">${esc(c.name)}</span>`).join('');
          return `<div class="vi-lchart" ${tAttr}>
            <div class="vi-lc-head">
              ${parsed ? `<button class="vt-lc-time" data-action="seek" data-t="${parsed.t}" title="Jump video to ${esc(parsed.timeLabel)}">▶ ${esc(parsed.timeLabel)}</button>` : `<span class="vt-lc-time muted">Linked</span>`}
              <span class="vi-lc-fname">${esc(cf.name)}</span>
              <button class="vi-jdel" data-action="link-del" data-id="${cf.id}" title="Unlink chart" aria-label="Unlink chart">×</button>
            </div>
            <button class="vi-lc-body" data-action="link-go" data-id="${cf.id}" title="Open ${esc(cf.name)}">
              <img alt="" loading="lazy" src="kimg://grid/${cf.id}?v=${encodeURIComponent(cf.modified || 0)}">
              <div class="vi-lc-info">
                ${cf.take ? `<div class="vi-lc-take">${esc(cf.take)}</div>` : ''}
                ${cTags ? `<div class="chips">${cTags}</div>` : ''}
              </div>
            </button>
          </div>`;
        }).join('')}</div>` : `<div class="vi-empty">${linkedList.length ? 'No linked charts match the current filter.' : 'No charts linked yet. Click <b>+ Link chart</b> (or press <b>L</b>) at any timestamp — it links both ways!'}</div>`}
      </div>`;

    return `
    <div class="viewer vid-studio" role="dialog" aria-label="Video Study Studio">
      <div class="vid-studio-top">
        <div class="v-main">
          <div class="v-top">
            <span class="t">${esc(f.name)}</span><span class="s">${esc(s ? s.name : '')}${f.sub ? ' / ' + esc(f.sub) : ''} · ${v.i + 1} of ${v.ids.length}</span>
            <span class="spacer"></span>
            ${v.from && v.from.ids[v.from.i] && byId.get(v.from.ids[v.from.i]) ? `<button class="btn small" data-action="viewer-back">↩ Back</button>` : ''}
            ${undoControl()}
            ${speedButtons() + zoomButtons()}
            <button class="btn small" data-action="vid-mini" title="Keep playing in a floating corner window">Mini</button>
            <button class="btn small" data-action="viewer-close">Close (Esc)</button>
          </div>
          <div class="v-stage video">
            <div id="vidslot" data-id="${f.id}" data-src="kvid://v/${f.id}?t=${encodeURIComponent(videoType(f.name))}">
              <div class="zoombox vidbox ${S.zoom.s > 1 ? 'zoomed' : ''}" id="zoombox">
                <div class="zoomwrap" id="zoomwrap" style="transform:translate(${S.zoom.x}px,${S.zoom.y}px) scale(${S.zoom.s})"></div>
              </div>
              ${vbarHtml(f)}
              <div class="skip-toast ${S.skipToast ? 'on' : ''}" id="skipToast" role="status">${S.skipToast ? `<span>✂ Skipped ${fmtTime(S.skipToast.dur)} · ${esc(S.skipToast.label)}</span><button class="btn small" data-action="vid-watch-anyway">Watch anyway</button>` : ''}</div>
            </div>
            <div id="vidmsg" class="hint"></div>
          </div>
        </div>
        ${vsideHidden() ? '<div class="vside-rail vid-rail"><button class="rail-btn" data-action="toggle-vside" title="Show Lecture Inspector" aria-label="Show Lecture Inspector">«</button></div>' : `
        <div class="v-side vid-insp">
          <div class="vi-tabs-row">
            <div class="vi-tabs" role="tablist">
              <button class="vi-tab ${tab === 'notes' ? 'on' : ''}" data-action="vid-tab" data-tab="notes">Jump-Notes</button>
              <button class="vi-tab ${tab === 'skips' ? 'on' : ''}" data-action="vid-tab" data-tab="skips">✂ Skip (${skips.length})</button>
              <button class="vi-tab ${tab === 'charts' ? 'on' : ''}" data-action="vid-tab" data-tab="charts">🖼 Charts (${linkedList.length})</button>
            </div>
            <button class="vi-hide-btn" data-action="toggle-vside" title="Hide Synchronized Jump-Notes & Inspector" aria-label="Hide panel">»</button>
          </div>
          ${(() => {
            if (!S.chartPin) return '';
            const pEn = byId.get(S.chartPin.id);
            if (!pEn || isVid(pEn.f)) return '';
            const pf = pEn.f;
            const pv = encodeURIComponent(pf.modified || 0);
            const multiPin = linkedList.filter((x) => !isVid(x.en.f)).length > 1;
            return `<div class="vi-pin-chart">
              <div class="vi-pin-head">
                <span class="vi-pin-title" title="${esc(pf.name)}">◫ ${esc(pf.name)}</span>
                ${multiPin ? `<button class="vi-pin-btn" data-action="chart-pin-nav" data-dir="-1" title="Previous chart">‹</button><button class="vi-pin-btn" data-action="chart-pin-nav" data-dir="1" title="Next chart">›</button>` : ''}
                <button class="vi-pin-btn" data-action="chart-pin-full" data-id="${pf.id}" title="Expand to Full Peek">⛶</button>
                <button class="vi-pin-btn" data-action="chart-pin-close" title="Close parallel chart">×</button>
              </div>
              <button class="vi-pin-img" data-action="chart-pin-full" data-id="${pf.id}" title="Click to expand Full Peek">
                <img alt="${esc(pf.name)}" src="kimg://preview/${pf.id}?v=${pv}" draggable="false">
              </button>
              ${pf.take ? `<div class="vi-pin-take" title="${esc(pf.take)}">${esc(pf.take)}</div>` : ''}
            </div>`;
          })()}
          <div class="vi-body">
            ${tab === 'skips' ? skipsTabHtml : tab === 'charts' ? chartsTabHtml : notesTabHtml}
          </div>
        </div>`}
      </div>

      <div class="v-timeline ${tlOpen ? 'vt-open' : 'vt-shut'}">
        <div class="vt-head">
          <button class="vt-tog" data-action="vid-timeline-toggle" aria-expanded="${tlOpen}">${tlOpen ? '▾' : '▸'} Study Strip</button>
          <span class="vt-now" id="vtPlayTime">${fmtTime(curT)}</span>
          <span class="vt-stat">${plural(marks.length, 'jump-note')} · ${plural(mergedSkips.length, 'skip zone')}${linkedList.length ? ` · ${plural(linkedList.length, 'chart')}` : ''}</span>
          <span class="spacer"></span>
          <button class="vt-pill vt-edit-btn vt-marks-btn ${S.seekMarks ? 'on' : ''}" data-action="seek-marks-toggle" title="${S.seekMarks ? 'Hide vertical markers on seekbar' : 'Show vertical markers on seekbar'}" aria-pressed="${S.seekMarks}"><svg width="14" height="12" viewBox="0 0 14 12" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"><line x1="1" y1="6" x2="13" y2="6" opacity=".45"/><line x1="4" y1="2.5" x2="4" y2="9.5"/><line x1="7.5" y1="2" x2="7.5" y2="10"/><line x1="10.5" y1="3" x2="10.5" y2="9"/></svg></button>
          <button class="vt-pill vt-edit-btn ${S.studioEdit ? 'on' : ''}" data-action="studio-edit-toggle" title="${S.studioEdit ? 'Done editing (hide × and lock Jump-Note names)' : 'Edit mode: rename Jump-Notes & quick-remove linked charts (no confirmation)'}" aria-pressed="${S.studioEdit}">✎</button>
          ${linkedList.length > 0 ? `<div class="vt-seg vt-arrows" role="group" aria-label="Scroll linked charts"><button class="vt-seg-b" data-action="strip-step" data-dir="-1" title="Previous charts">‹</button><button class="vt-seg-b" data-action="strip-step" data-dir="1" title="Next charts">›</button></div>` : ''}
          ${linkedList.length > 6 ? `<div class="vt-seg" role="group" aria-label="Study strip range"><button class="vt-seg-b ${S.stripMode === 'near' ? 'on' : ''}" data-action="strip-mode-set" data-mode="near" title="Show 5 charts nearest to current playhead">Near Now</button><button class="vt-seg-b ${S.stripMode === 'all' ? 'on' : ''}" data-action="strip-mode-set" data-mode="all" title="Show all ${linkedList.length} linked charts as compact icons">All (${linkedList.length})</button></div>` : ''}
          ${linkedList.length ? `<button class="vt-pill" data-action="chart-grid-open" title="Browse all linked charts in a grid">⊞ Grid (${linkedList.length})</button>` : ''}
          <button class="link" data-action="link-open">+ Link chart</button>
        </div>
        ${tlOpen ? `
        <div class="vt-strip ${S.stripMode === 'all' && linkedList.length > 6 ? 'vt-icons' : ''} ${linkedList.some(({ parsed }) => parsed && parsed.t <= curT + 2) ? 'has-active' : ''}">
          ${stripHtml || '<span class="vt-empty">No jump-notes, skip zones, or linked charts yet — press <b>N</b> to stamp a jump-note.</span>'}
        </div>` : ''}
      </div>
    </div>`;
  }

  // "where I stopped" for videos: the last video opened, with its saved position
  function lastVidBtn() {
    let lv = null;
    try { lv = JSON.parse(localStorage.getItem('lastVid') || 'null'); } catch (_) {}
    const en = lv && byId.get(lv.id);
    if (!en || !isVid(en.f)) return '';
    const pos = vidPosGet(lv.id);
    const nm = String(en.f.name || '').replace(/\.[a-z0-9]{2,4}$/i, '');
    return `<button class="btn lastvid" data-action="open-linked-vid" data-id="${esc(lv.id)}" data-t="${pos ? pos.t : ''}" title="${esc('Last video: ' + nm + (pos ? ' · resumes at ' + fmtTime(pos.t) : ''))}"><svg width="13" height="13" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" style="flex:none;margin-right:5px"><path d="M7 4l13 8-13 8z"/></svg><span class="lv-lbl">Last video: ${esc(nm)}${pos ? ' · ' + fmtTime(pos.t) : ''}</span></button>`;
  }

  // "where I stopped" for pictures: the last picture opened in the viewer
  function lastPicBtn() {
    let lp = null;
    try { lp = JSON.parse(localStorage.getItem('lastPic') || 'null'); } catch (_) {}
    const en = lp && byId.get(lp.id);
    if (!en || isVid(en.f)) return '';
    const fs = S.snap.files[en.sid] || [];
    const n = fs.findIndex((x) => x.id === lp.id) + 1;
    const ss = session(en.sid);
    return `<button class="btn lastpic" data-action="open-last-pic" data-id="${esc(lp.id)}" title="Open the last picture you looked at"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" style="flex:none;margin-right:5px"><rect x="3" y="4" width="18" height="16" rx="2"/><circle cx="9" cy="10" r="1.6"/><path d="M21 16l-5-5-9 9"/></svg><span class="lv-lbl">Last picture: ${esc(ss ? ss.name : '')}${n ? ' · pic ' + n : ''}</span></button>`;
  }

  function renderViewer() {
    const v = S.viewer;
    setTimeout(() => preloadAround(v), 300);
    const id = v.ids[v.i];
    const e = byId.get(id);
    if (!e) return '';
    const f = e.f;
    const s = session(e.sid);
    if (isVid(f)) {
      try { localStorage.setItem('lastVid', JSON.stringify({ id, sid: e.sid })); } catch (_) {}
      return renderVideoStudio(v, f, s);
    }
    try { localStorage.setItem('lastPic', JSON.stringify({ id, sid: e.sid })); } catch (_) {}
    const tbBtn = ({ c, n }, big) => {
      const on = f.categories.indexOf(c.id) >= 0;
      const col = tagCol(c);
      const style = on ? `background:${col};color:#131416;border:1px solid ${col}` : `color:${inkOf(col)};border:1px solid ${col}66`;
      return `<button class="tb ${big ? 'big' : ''}" style="${style}" data-action="viewer-apply" data-id="${c.id}" ${S.busy ? 'disabled' : ''}><span class="k">${n}</span>${esc(c.name)}</button>`;
    };
    const numOf = new Map(visCats().map((c, i) => [c.id, i + 1]));
    const appliedHtml = f.categories
      .filter((cid) => numOf.has(cid) && cat(cid))
      .map((cid) => tbBtn({ c: cat(cid), n: numOf.get(cid) }, true))
      .join('');
    const skipSet = new Set(f.categories);
    const findQ = (S.tbFind || '').trim();
    const findList = findQ ? catsInView(S.tbFind) : usualCats(skipSet, 8);
    const findHtml = findList.map((x) => tbBtn(x, false)).join('');
    const btns = catsInView('').map((x) => tbBtn(x, false)).join('');
    const v_ = encodeURIComponent(f.modified || 0);
    return `
    <div class="viewer" role="dialog" aria-label="${isVid(f) ? 'Video player' : 'Picture viewer'}">
      <div class="v-main">
        <div class="v-top">
          <span class="t">${esc(f.name)}</span><span class="s">${esc(s ? s.name : '')}${f.sub ? ' / ' + esc(f.sub) : ''} · ${v.i + 1} of ${v.ids.length}</span>
          <span class="spacer"></span>
          ${v.from && v.from.ids[v.from.i] && byId.get(v.from.ids[v.from.i]) ? `<button class="btn small" data-action="viewer-back" title="Back to the picture you came from">↩ Back to ${esc(byId.get(v.from.ids[v.from.i]).f.name)}</button>` : ''}
          ${undoControl()}
          ${isVid(f) ? speedButtons() + zoomButtons() + `<button class="btn small" data-action="vid-mini" title="Keep playing in a floating corner window">Mini</button>` : zoomButtons()}
          <button class="btn small" data-action="viewer-close">Close (Esc)</button>
        </div>
        ${isVid(f) ? `<div class="v-stage video"><div id="vidslot" data-id="${f.id}" data-src="kvid://v/${f.id}?t=${encodeURIComponent(videoType(f.name))}"><div class="zoombox vidbox ${S.zoom.s > 1 ? 'zoomed' : ''}" id="zoombox"><div class="zoomwrap" id="zoomwrap" style="transform:translate(${S.zoom.x}px,${S.zoom.y}px) scale(${S.zoom.s})"></div></div>${vbarHtml(f)}<div class="skip-toast ${S.skipToast ? 'on' : ''}" id="skipToast" role="status">${S.skipToast ? `<span>✂ Skipped ${fmtTime(S.skipToast.dur)} · ${esc(S.skipToast.label)}</span><button class="btn small" data-action="vid-watch-anyway">Watch anyway</button>` : ''}</div></div><div id="vidmsg" class="hint"></div>
          ${v.i > 0 ? '<button class="v-nav l" data-action="viewer-prev" aria-label="Previous">‹</button>' : ''}
          ${v.i < v.ids.length - 1 ? '<button class="v-nav r" data-action="viewer-next" aria-label="Next">›</button>' : ''}
        </div>` : `<div class="v-stage">
          <div class="zoombox ${S.zoom.s > 1 ? 'zoomed' : ''}" id="zoombox">
            <div class="zoomwrap" id="zoomwrap" style="transform:translate(${S.zoom.x}px,${S.zoom.y}px) scale(${S.zoom.s})">
              <img class="low" alt="" src="kimg://grid/${f.id}?v=${v_}" draggable="false">
              <img alt="${esc(f.name)}" src="kimg://preview/${f.id}?v=${v_}" draggable="false">
            </div>
          </div>
          ${v.i > 0 ? '<button class="v-nav l" data-action="viewer-prev" aria-label="Previous">‹</button>' : ''}
          ${v.i < v.ids.length - 1 ? '<button class="v-nav r" data-action="viewer-next" aria-label="Next">›</button>' : ''}
        </div>`}
      </div>
      ${vsideHidden() ? '<div class="vside-rail"><button class="rail-btn" data-action="toggle-vside" title="Show themes and notes" aria-label="Show themes and notes">«</button></div>' : `<div class="v-side">
        ${(() => {
          const open = allTagsOpen();
          const head = `<div class="sec-head vp-top"><span class="row" style="gap:6px;flex-wrap:nowrap">${lockBtn()}${isVid(f) ? '' : scanBtn()}</span><span class="row" style="gap:6px;flex-wrap:nowrap">${keysToggle()}<button class="vp-hide" data-action="toggle-vside" title="Hide this panel" aria-label="Hide this panel">»</button></span></div>`;
          const applied = `<div class="vp-h">On this ${isVid(f) ? 'video' : 'picture'}</div><div class="v-applied ${tagsLocked() ? 'is-locked' : ''}">${appliedHtml || '<span class="hint">No tag yet. Type below to add one.</span>'}</div>`;
          const take = `<div class="vp-h lbl-take">Takeaway</div><input class="take-box" id="takeBox" type="text" data-focus="take-${f.id}" data-id="${f.id}" maxlength="240" value="${esc(takeText(f))}" placeholder="One line: what matters in this ${isVid(f) ? 'video' : 'picture'}" autocomplete="off" spellcheck="false">`;
          const add = `<div class="vp-h lbl-tag">Add a tag</div><div class="tbfind-wrap"><input class="tbfind" type="search" data-focus="tbfind" id="tbFind" value="${esc(S.tbFind || '')}" placeholder="Find a tag…" aria-label="Find a tag by name or number" autocomplete="off" spellcheck="false">${S.tbFind ? '<button class="tbfind-x" data-action="tbfind-clear" title="Clear" aria-label="Clear">×</button>' : ''}</div>
          <div class="vp-h vp-s">${findQ ? 'Matches' : 'Your usual'}</div>
          <div class="v-themes tb-chips v-find ${tagsLocked() ? 'is-locked' : ''}">${findHtml || `<span class="hint">${findQ ? 'No tag matches “' + esc(findQ) + '”.' : 'Tags you use will show here.'}</span>`}</div>
          <div class="vp-all"><button class="link-row" data-action="toggle-alltags" aria-expanded="${open}"><span class="tri">${open ? '▾' : '▸'}</span> All tags (${visCats().length})</button>${open ? layoutSwitch(true, true) : ''}</div>
          ${open ? `<div class="v-themes tb-${themeLayout() === 'list' ? 'cols' : themeLayout()} ${tagsLocked() ? 'is-locked' : ''}" style="--rows:${Math.ceil(visCats().length / 2)}">${btns || '<span class="hint">No themes yet.</span>'}</div>` : ''}`;
          const notes = `<div class="vp-h vp-row lbl-note"><span>Notes</span>${isVid(f) ? '<button class="link" data-action="add-time" title="Insert the current video time">+ Add current time</button>' : ''}</div>
        <textarea id="noteBox" data-focus="note-${f.id}" data-id="${f.id}" class="note-box" placeholder="${isVid(f) ? 'e.g.\n01:28:00 SMT explained\n02:12:30 PSP example' : 'Longer notes about this picture…'}">${esc(noteText(f))}</textarea>
        <div id="marks">${renderMarks(f)}</div>`;
          return head + applied + take + add + (isVid(f) ? '' : ocrBlock(f)) + relatedHtml(f) + notes;
        })()}
      </div>`}
    </div>`;
  }

  // ---------- actions ----------

  // opts.force: true = add, false = remove (used by undo); otherwise toggle
  // ★ important: your own mark, not a theme
  async function toggleStar(ids) {
    if (tagsLocked()) return lockedToast();
    const list = (ids && ids.length ? ids : keyTargets()).filter((id) => byId.has(id));
    if (!list.length) return toast('Select pictures first');
    if (S.busy) return;
    const on = !list.every((id) => byId.get(id).f.star);
    S.busy = true;
    render();
    try {
      S.snap = await api.setStar(list, on);
      reindex();
      toast(`${on ? 'Marked' : 'Unmarked'} ${plural(list.length, 'item')} important`);
    } catch (e) {
      toast('Could not save: ' + e.message, true);
    }
    S.busy = false;
    render();
  }

  // ? question: your own mark too, for a slide you want to come back to
  async function toggleAsk(ids) {
    if (tagsLocked()) return lockedToast();
    const list = (ids && ids.length ? ids : keyTargets()).filter((id) => byId.has(id));
    if (!list.length) return toast('Select pictures first');
    if (S.busy) return;
    const on = !list.every((id) => byId.get(id).f.ask);
    S.busy = true;
    render();
    try {
      S.snap = await api.setAsk(list, on);
      reindex();
      toast(`${on ? 'Marked' : 'Unmarked'} ${plural(list.length, 'item')} as a question`);
    } catch (e) {
      toast('Could not save: ' + e.message, true);
    }
    S.busy = false;
    render();
  }

  async function applyTheme(cid, ids, opts = {}) {
    if (tagsLocked()) return lockedToast();
    ids = ids.filter((id) => byId.has(id));
    if (!ids.length || S.busy) return;
    const all = opts.force === undefined ? ids.every((id) => byId.get(id).f.categories.indexOf(cid) >= 0) : !opts.force;
    const target = all ? ids : ids.filter((id) => byId.get(id).f.categories.indexOf(cid) < 0);
    S.busy = true;
    render();
    try {
      S.snap = await api.setTheme(cid, target, !all);
      reindex();
      if (!opts.isUndo) {
        const cc = cat(cid);
        S.undo.push({ cid, ids: target, on: !all, desc: `${!all ? 'tag' : 'untag'} “${cc ? cc.name : ''}” on ${plural(target.length, 'item')}` });
        if (S.undo.length > 50) S.undo.shift();
        const c = cat(cid);
        S.busy = false;
        return toast(`${!all ? 'Tagged' : 'Removed'} “${c ? c.name : ''}” ${!all ? 'on' : 'from'} ${plural(target.length, 'item')}`, false, 'undo');
      }
    } catch (e) {
      toast('Could not save: ' + e.message, true);
    }
    S.busy = false;
    render();
  }

  function askUndo() {
    if (tagsLocked()) return lockedToast();
    if (!S.undo.length || S.busy) return;
    S.toast = null;
    S.confirmUndo = true;
    // in the grid the tag bar holds the question; make sure it is visible
    const tb = document.getElementById('tbwrap');
    render();
    if (tb) {
      const t2 = document.getElementById('tbwrap');
      if (t2) t2.scrollIntoView({ block: 'nearest' });
    }
  }

  // the Undo button, or — after clicking it — the question right in its place
  function undoControl() {
    const last = S.undo[S.undo.length - 1];
    if (!last) return '';
    if (S.confirmUndo) {
      return `<span class="undo-ask" role="alertdialog" aria-label="Confirm undo">Undo: ${esc(last.desc)}?<button class="btn small primary" data-action="undo-yes">Yes</button><button class="btn small" data-action="undo-no">No</button></span>`;
    }
    return '<button class="btn small" data-action="undo" title="Undo the last tag change (⌘Z)">↶ Undo</button>';
  }

  async function undoLast() {
    S.confirmUndo = false;
    const last = S.undo.pop();
    if (!last || S.busy) return render();
    for (const cid of last.cids || [last.cid]) await applyTheme(cid, last.ids, { isUndo: true, force: !last.on });
    toast('Undone');
  }

  async function copyPrevThemes() {
    if (tagsLocked()) return lockedToast();
    const v = S.viewer;
    if (!v || v.i === 0) return;
    const cur = byId.get(v.ids[v.i]).f;
    const prev = byId.get(v.ids[v.i - 1]).f;
    const vis = new Set(visCats().map((c) => c.id));
    const add = prev.categories.filter((c) => vis.has(c) && cur.categories.indexOf(c) < 0);
    if (!add.length) return toast('Nothing to copy');
    S.busy = true;
    render();
    try {
      const done = [];
      for (const c of add) {
        S.snap = await api.setTheme(c, [cur.id], true);
        done.push(c);
      }
      reindex();
      S.undo.push({ cids: done, ids: [cur.id], on: true, desc: `copy ${plural(done.length, 'theme')} from the previous item` });
      if (S.undo.length > 50) S.undo.shift();
    } catch (e) {
      toast('Could not save: ' + e.message, true);
    }
    S.busy = false;
    render();
  }

  let refreshGen = 0;
  async function refresh(full) {
    if (!(S.status && S.status.configured)) return; // no folder yet: nothing to read
    const gen = ++refreshGen;
    try {
      S.progress = { step: 'themes' };
      render();
      const snap = await api.refresh(!!full, S.sid);
      if (gen !== refreshGen) return; // a newer refresh (e.g. after changing folders) is running
      S.snap = snap;
      reindex();
      if (S.snap.relinked) toast(`Found ${plural(S.snap.relinked, 'picture')} again by name and kept their themes`);
      if (!session(S.sid) && S.snap.sessions.length) S.sid = S.snap.sessions[0].id;
    } catch (e) {
      if (gen !== refreshGen) return;
      toast('Refresh failed: ' + e.message, true);
    }
    S.progress = null;
    render();
  }

  function openView(view, extra) {
    const keepBack = extra && extra._keepSearchBack;
    if (extra && extra._keepSearchBack) { extra = Object.assign({}, extra); delete extra._keepSearchBack; }
    if (!keepBack) S.searchBack = null;
    if (view !== 'session' || (extra && extra.sid !== undefined && extra.sid !== S.sid)) {
      S.onlyStar = S.onlyAsk = S.onlyNote = false; // another place starts unfiltered
      S.sessTids = [];
    }
    S.view = view;
    Object.assign(S, extra || {});
    S.sel = new Set();
    S.anchor = null;
    S.confirmDel = null;
    if (view !== 'theme') S.q = '';
    render();
    const c = document.getElementById('content');
    if (c) c.scrollTop = 0;
  }

  // "psp + smt" or "psp smt fvg": several themes at once. A part that is not a theme name is split at its spaces
  // (so a theme with two words, like "Switch Strong", still works as one).
  function themeTermsFor(q) {
    const list = visCats();
    const one = (t) => list.find((x) => x.name.toLowerCase() === t) || list.find((x) => x.name.toLowerCase().startsWith(t)) || list.find((x) => x.name.toLowerCase().includes(t));
    const found = [];
    const parts = q.split('+').map((t) => t.trim().toLowerCase()).filter(Boolean);
    if (!parts.length) return null;
    for (const part of parts) {
      const words = one(part) ? [part] : part.split(/\s+/).filter(Boolean);
      for (const w of words) {
        const c = one(w);
        if (!c) return null;
        if (found.indexOf(c.id) < 0) found.push(c.id);
      }
    }
    return found;
  }

  function onSearch(q) {
    S.q = q;
    if (q.split('+').some((t) => t.trim())) {
      const found = themeTermsFor(q);
      if (!found) {
        // no theme with this name: search notes and file names instead
        runNotesSearch(q);
        return;
      }
      S.view = 'theme';
      S.onlyStar = S.onlyAsk = S.onlyNote = false;
      S.tids = found;
      S.sel = new Set();
    }
    render();
  }

  function runNotesSearch(q, force) {
    const terms = q.split('+').map((t) => t.trim()).filter(Boolean);
    if (force || (terms.length === 1 && terms[0].length >= 2)) {
      lockNotes();
      S.sessNote = null;
      S.searchBack = null;
      S.onlyStar = S.onlyAsk = S.onlyNote = false;
      const c = document.getElementById('content');
      if (c) c.scrollTop = 0;
      S.view = 'notes';
      S.noteQ = q.trim();
      S.sel = new Set();
      S.ocrHits = new Set();
      const qq = S.noteQ;
      if (qq.length < 2) return render();
      api.ocrSearch(qq).then((ids) => {
        if (S.noteQ === qq && ids.length) {
          S.ocrHits = new Set(ids);
          render();
        }
      }).catch(() => {});
    }
    render();
  }

  // the search pop-up (⌘K): themes, sessions and views in one box
  function themeIdsFor(q) {
    return themeTermsFor(q);
  }

  // Important, Questions and notes can narrow a tag page; the search box keeps the same three switches
  const ONLY = [
    { key: 'onlyStar', re: /^(imp|important|★)$/i, name: '★ Important', ic: '★', fits: (f) => !!f.star, view: () => openView('star') },
    { key: 'onlyAsk', re: /^(q|questions?|\?)$/i, name: '? Questions', ic: '?', fits: (f) => !!f.ask, view: () => openView('ask') },
    { key: 'onlyNote', re: /^an$/i, name: '✎ Notes', ic: '✎', fits: (f) => !!(f.note || '').trim(), view: () => openAllNotes() },
  ];
  const onlyOf = (o) => ({ onlyStar: !!o.onlyStar, onlyAsk: !!o.onlyAsk, onlyNote: !!o.onlyNote });
  const onlyFits = (f, o) => ONLY.every((x) => !o[x.key] || x.fits(f));
  const onlyNames = (o) => ONLY.filter((x) => o[x.key]).map((x) => x.name);
  function openAllNotes() {
    if (S.view && S.view !== 'allnotes') S.back = { view: S.view, sid: S.sid, tids: (S.tids || []).slice() };
    openView('allnotes');
  }
  // what the picked themes would show, also when only the important ones count
  function jumpFiles(ids) {
    const files = [];
    S.snap.sessions.forEach((s) => (S.snap.files[s.id] || []).forEach((f) => onlyFits(f, S.jump) && ids.every((t) => f.categories.indexOf(t) >= 0) && files.push(f)));
    return files;
  }
  // the words are in the note, the takeaway or the name of the picture / video
  const hasWords = (f, lq) => (f.note || '').toLowerCase().includes(lq) || (f.take || '').toLowerCase().includes(lq) || f.name.toLowerCase().includes(lq);
  function jumpItems() {
    // "imp psp smt", "q psp", "an psp smt" (capital or small): the short forms of the views, in front of or between tags
    const typed = S.jump ? S.jump.q : '';
    const words = typed.trim().split(/[\s+]+/).filter(Boolean);
    const isTheme = (w) => visCats().some((c) => c.name.toLowerCase() === w.toLowerCase());
    const modOf = (w) => (isTheme(w) ? null : ONLY.find((x) => x.re.test(w)));
    let rest = words.filter((w) => !modOf(w));
    let mods = words.map(modOf).filter(Boolean);
    // "an" is also an ordinary word: it counts as a short form only together with real tags
    if (mods.some((m) => m.key === 'onlyNote') && !(rest.length && themeIdsFor(rest.join(' ')))) {
      const plain = (w) => !modOf(w) || modOf(w).key === 'onlyNote';
      rest = words.filter(plain);
      mods = mods.filter((m) => m.key !== 'onlyNote');
    }
    const star = mods.length > 0 && (words.length > 1 || /\s$/.test(typed));
    if (S.jump) Object.assign(S.jump, onlyOf({}), star ? Object.fromEntries(mods.map((m) => [m.key, true])) : {});
    const only = onlyOf(S.jump || {});
    const modIc = star ? mods[0].ic : '▦';
    const modName = onlyNames(only).map((x) => x.slice(2)).join(' + ');
    const q = star ? rest.join(' ') : typed.trim();
    const lq = q.toLowerCase();
    // "imp psp sm": psp is complete, sm is still being typed
    const before = star && q.includes(' ') ? themeIdsFor(q.slice(0, q.lastIndexOf(' '))) || [] : [];
    const part = star ? lq.split(' ').pop() : lq;
    const out = [];
    if (star && !q && mods.length === 1) out.push({ g: 'Search', ic: modIc, label: modName, hint: countLabel(jumpFiles([])), q: true, run: mods[0].view });
    if (q) {
      const ids = themeIdsFor(q);
      if (ids) {
        const names = ids.map((id) => (visCats().find((c) => c.id === id) || { name: '?' }).name);
        out.push({ g: 'Search', ic: modIc, label: (star ? modName + ' with ' : 'Pictures with ') + names.join(' + '), hint: star ? countLabel(jumpFiles(ids)) : 'themes', q: true, run: star ? () => openView('theme', Object.assign({ tids: ids }, only)) : () => onSearch(q) });
      }
    }
    const f = S.jump.f || 'All';
    if (f === 'All' || f === 'Themes') {
      // every theme, in the same order as the left column (A→Z in the chips layout), each with its own number
      catsInView('').forEach((x) => {
        const c = x.c;
        if (star && before.includes(c.id)) return;
        const with_ = before.concat([c.id]);
        if (!part || String(x.n) === part || c.name.toLowerCase().includes(lq) || (star && c.name.toLowerCase().includes(part))) out.push({ g: 'Themes', tid: c.id, ic: String(x.n), dot: tagCol(c), label: c.name, hint: star ? modIc + ' ' + jumpFiles(with_).length : 'show its pictures', run: () => openView('theme', Object.assign({ tids: with_ }, only)) });
      });
    }
    const sess = [];
    const places = f === 'All' || f === 'Sessions' ? sessPlaces() : null;
    if (places) S.snap.sessions.forEach((x) => {
      if (!lq || x.name.toLowerCase().includes(lq)) sess.push({ g: 'Sessions', ic: '▤', label: x.name, place: places.get(String(x.id)) || '', hint: countLabel(S.snap.files[x.id] || []), run: () => { lockNotes(); S.sessNote = null; openView('session', { sid: x.id }); } });
    });
    sess.forEach((x) => out.push(x));
    if (f === 'Summaries' || (f === 'All' && lq)) {
      // every folder with a written summary
      const sums = S.snap.sessions.map((x) => ({ x, txt: sessSummaryPlain(x) })).filter((o) => o.txt && (!lq || o.txt.toLowerCase().includes(lq) || (f === 'Summaries' && o.x.name.toLowerCase().includes(lq))));
      sums.slice(0, f === 'Summaries' ? 200 : 20).forEach((o) => out.push({
        g: 'Summaries',
        ic: '≡',
        label: o.txt.replace(/\s+/g, ' ').slice(0, 90),
        hint: o.x.name,
        run: () => { lockNotes(); flushSumSave(); S.sessNote = null; S.sessTab = 'summary'; S.sumEdit = false; openView('session', { sid: o.x.id }); },
      }));
    }
    if (f === 'Takeaways' || (f === 'All' && lq)) {
      const cap = f === 'Takeaways' ? 80 : 20;
      let added = 0;
      for (const s of S.snap.sessions) {
        if (added >= cap) break;
        for (const file of S.snap.files[s.id] || []) {
          if (added >= cap) break;
          const tk = (file.take || '').trim();
          if (!tk) continue;
          if (!lq || tk.toLowerCase().includes(lq) || (f === 'Takeaways' && (file.name.toLowerCase().includes(lq) || s.name.toLowerCase().includes(lq)))) {
            out.push({
              g: 'Takeaways',
              ic: isVid(file) ? '▶' : '💡',
              label: tk,
              hint: s.name + ' · ' + file.name,
              pic: file,
              run: () => {
                lockNotes();
                S.sessNote = null;
                openView('session', { sid: s.id });
                openViewer(file.id);
              },
            });
            added++;
          }
        }
      }
    }
    const views = [
      { ic: '★', ab: 'imp', label: 'Important', words: 'star', hint: String(starCount()), run: () => openView('star') },
      { ic: '?', ab: 'Q', label: 'Questions', words: '', hint: String(askCount()), run: () => openView('ask') },
      { ic: '◌', ab: 'unt', label: 'Untagged', words: '', hint: String(untaggedCount()), run: () => openView('untagged') },
      { ic: '✎', ab: 'an', label: 'All notes', words: '', hint: plural(noteCount(), 'note'), run: () => openAllNotes() },
      { ic: '⌂', ab: 'str', label: 'Start page', words: 'home', hint: '', run: () => goHome() },
    ];
    const viewRow = (v) => ({ g: 'Views', ic: v.ic, label: `${v.label} (${v.ab})`, hint: v.hint, run: v.run });
    const short = !star && views.find((v) => v.ab.toLowerCase() === lq && !isTheme(lq));
    if (short) out.unshift(viewRow(short)); // its short form typed exactly: first, so Enter opens it
    else if (f === 'All' || f === 'Views') views.forEach((v) => {
      if (!lq || (v.label + ' ' + v.words).toLowerCase().includes(lq)) out.push(viewRow(v));
    });
    if (f === 'Notes' || (f === 'All' && lq)) {
      const cap = f === 'Notes' ? 80 : 20;
      let added = 0;
      for (const s of S.snap.sessions) {
        if (added >= cap) break;
        const sn = (s.note || '').trim();
        if (sn && (!lq || sn.toLowerCase().includes(lq) || s.name.toLowerCase().includes(lq))) {
          out.push({
            g: 'Notes',
            ic: '✎',
            label: sn.replace(/\s+/g, ' ').slice(0, 90),
            hint: 'Session note · ' + s.name,
            run: () => { lockNotes(); S.sessNote = null; openView('session', { sid: s.id }); },
          });
          added++;
        }
        for (const file of S.snap.files[s.id] || []) {
          if (added >= cap) break;
          const nt = (file.note || '').trim();
          if (!nt) continue;
          if (!lq || nt.toLowerCase().includes(lq) || (f === 'Notes' && (file.name.toLowerCase().includes(lq) || s.name.toLowerCase().includes(lq)))) {
            out.push({
              g: 'Notes',
              ic: isVid(file) ? '▶' : '✎',
              label: nt.replace(/\s+/g, ' ').slice(0, 90),
              hint: s.name + ' · ' + file.name,
              pic: file,
              run: () => {
                lockNotes();
                S.sessNote = null;
                openView('session', { sid: s.id });
                openViewer(file.id);
              },
            });
            added++;
          }
        }
      }
    }
    // the page with everything that has these words. It is the first row (so Enter opens it), except when the words are
    // a theme, a view or one single session: then Enter opens that, and ⇧↵ always opens this page
    if (q.length >= 2) {
      const files = [];
      S.snap.sessions.forEach((x) => (S.snap.files[x.id] || []).forEach((y) => hasWords(y, lq) && files.push(y)));
      const other = S.snap.sessions.some((x) => (x.note || '').toLowerCase().includes(lq) || (sessSummaryPlain(x) || '').toLowerCase().includes(lq));
      const all = { g: 'Search', ic: '▦', label: 'All results for “' + q + '”', hint: files.length ? countLabel(files) : 'notes, summaries, takeaways', q: true, all: true, run: () => runNotesSearch(q, true) };
      const words_ = f === 'Notes' || f === 'Takeaways' || f === 'Summaries';
      const view = short || views.some((v) => v.label.toLowerCase() === lq);
      const first = words_ || (!themeIdsFor(q) && !view && sess.length !== 1 && (files.length > 0 || other || sess.length > 1));
      if (first) out.unshift(all);
      else out.push(all);
    }
    S.jump.items = out;
    if (S.jump.sel >= out.length) S.jump.sel = Math.max(0, out.length - 1);
    return out;
  }

  const JUMP_PILLS = ['All', 'Themes', 'Sessions', 'Summaries', 'Takeaways', 'Notes', 'Views'];
  function jumpPillsHtml() {
    return JUMP_PILLS.map((p) => `<button class="jp-pill ${p === (S.jump.f || 'All') ? 'on' : ''}" data-action="jump-pill" data-p="${p}" tabindex="-1">${p}</button>`).join('');
  }

  function jumpListHtml() {
    const items = jumpItems();
    if (!items.length && S.jump.f === 'Summaries' && !S.jump.q.trim()) return '<div class="jp-none">No summary written yet. Open a picture folder and click ≡ Summary at the top to write one.</div>';
    if (!items.length) return '<div class="jp-none">Nothing found. Try a shorter word.</div>';
    let last = '';
    return items
      .map((x, i) => {
        const head = x.g !== last ? `<div class="jp-gh">${x.g}</div>` : '';
        last = x.g;
        const on = x.tid !== undefined && (S.jump.picked || []).indexOf(x.tid) >= 0;
        return `${head}<button class="jp-row ${i === S.jump.sel ? 'sel' : ''} ${x.q ? 'is-q' : ''} ${on ? 'picked' : ''}" data-action="jump-pick" data-id="${i}" role="option"${x.pic ? ` data-pic="kimg://grid/${x.pic.id}?v=${encodeURIComponent(x.pic.modified || 0)}"` : ''}><span class="jp-ic" ${x.dot ? `style="color:${esc(inkOf(x.dot))}"` : ''}>${esc(x.ic)}</span><span class="jp-t${x.place ? ' has-pl' : ''}">${esc(x.label)}</span>${x.place ? `<span class="jp-pl" title="${esc(x.place)}">${esc(x.place)}</span>` : ''}<span class="jp-h">${esc(x.hint)}</span><span class="jp-e">${on ? '✓' : i === S.jump.sel ? '↵' : ''}</span></button>`;
      })
      .join('');
  }

  function renderJump() {
    return `
    <div class="jump-back" data-action="jump-close"></div>
    <div class="jump" role="dialog" aria-label="Search">
      <div class="jp-in"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="jumpInput" data-focus="jump" value="${esc(S.jump.q)}" placeholder="Theme (psp smt), session, or your own words" autocomplete="off" spellcheck="false"><kbd>esc</kbd></div>
      <div class="jp-pills" id="jumpPills">${jumpPillsHtml()}</div>
      <div class="jp-list" id="jumpList" role="listbox">${jumpListHtml()}</div>
      <div class="jp-ft">${jumpFootHtml()}</div>
    </div>`;
  }

  // the mouse on a search result: its picture, small, beside the search box
  let peekEl = null;
  let peekAt = '';
  function hidePeek() {
    if (peekEl) peekEl.remove();
    peekEl = null;
  }
  document.addEventListener('mouseover', (e) => {
    const row = S.jump && e.target.closest ? e.target.closest('.jp-row[data-pic]') : null;
    if (!row) return hidePeek();
    const at = e.clientX + ',' + e.clientY;
    if (at === peekAt) return; // the list moved (↑ ↓), not the mouse
    peekAt = at;
    if (peekEl && peekEl.dataset.src === row.dataset.pic) return;
    hidePeek();
    const box = row.closest('.jump').getBoundingClientRect();
    const r = row.getBoundingClientRect();
    const w = Math.min(320, Math.max(200, window.innerWidth - box.right - 24));
    const h = Math.round(w * 0.6);
    peekEl = document.createElement('div');
    peekEl.className = 'jp-peek';
    peekEl.dataset.src = row.dataset.pic;
    peekEl.style.width = w + 'px';
    peekEl.style.height = h + 'px';
    peekEl.style.left = Math.min(box.right + 12, window.innerWidth - w - 12) + 'px';
    peekEl.style.top = Math.max(12, Math.min(r.top + r.height / 2 - h / 2, window.innerHeight - h - 12)) + 'px';
    const img = document.createElement('img');
    img.alt = '';
    img.src = row.dataset.pic;
    peekEl.appendChild(img);
    document.body.appendChild(peekEl);
  });

  function refreshJump() {
    hidePeek();
    const l = document.getElementById('jumpList');
    if (!l) return;
    const pl = document.getElementById('jumpPills');
    if (pl) pl.innerHTML = jumpPillsHtml();
    l.innerHTML = jumpListHtml();
    const s = l.querySelector('.jp-row.sel');
    if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' });
  }

  // ---- related pictures: connections between pictures, and pictures from this Mac ----
  const localThumbs = {};
  function localThumb(pathStr) {
    if (localThumbs[pathStr] !== undefined) return localThumbs[pathStr];
    localThumbs[pathStr] = null;
    api.localImage(pathStr, 160).then((src) => {
      localThumbs[pathStr] = src || false;
      if (S.viewer) render();
    });
    return null;
  }
  function whereOf(en) {
    const sn = session(en.sid) ? session(en.sid).name : '';
    return [sn, en.f.sub].filter(Boolean).join(' / ');
  }
  function relatedHtml(f) {
    const rows = [];
    for (const l of f.links || []) {
      const en = byId.get(l.to);
      if (!en) continue;
      rows.push(`<div class="rel-row"><button class="rel-go" data-action="link-go" data-id="${en.f.id}" title="Open this picture"><span class="rel-img"><img alt="" loading="lazy" src="kimg://grid/${en.f.id}?v=${encodeURIComponent(en.f.modified || 0)}"></span><span class="rel-t"><span class="rel-f">${esc(whereOf(en))}</span><span class="rel-n">${esc(en.f.name)}</span>${l.label ? `<span class="rel-l">${esc(l.label)}</span>` : ''}</span></button><button class="rel-x" data-action="link-del" data-id="${en.f.id}" title="Remove this connection" aria-label="Remove this connection">×</button></div>`);
    }
    (f.atts || []).forEach((a, i) => {
      const src = a.copy || (a.path ? localThumb(a.path) : null);
      const img = src ? `<img alt="" src="${esc(src)}">` : `<span class="rel-none">?</span>`;
      rows.push(`<div class="rel-row"><button class="rel-go" data-action="att-view" data-i="${i}" title="Show it large"><span class="rel-img">${img}</span><span class="rel-t"><span class="rel-f">${a.copy ? 'Copy kept in SmarTag' : src === false ? 'Not found on this Mac' : 'On this Mac'}</span><span class="rel-n">${esc(a.name)}</span>${a.label ? `<span class="rel-l">${esc(a.label)}</span>` : ''}</span></button><button class="rel-x" data-action="att-del" data-i="${i}" title="Remove it from here" aria-label="Remove it from here">×</button></div>`);
    });
    return `<div class="relbox"><div class="vp-h vp-row"><span>Related${rows.length ? '' : ' <span class="vp-empty-tag">· none</span>'}</span><span class="vp-acts"><button class="link" data-action="link-open">+ Link</button><button class="link" data-action="att-ask">+ Mac</button></span></div>${rows.length ? `<div class="rel-list">${rows.join('')}</div>` : ''}</div>`;
  }
  function linkMatches() {
    const cur = S.viewer ? byId.get(S.viewer.ids[S.viewer.i]) : null;
    const have = new Set(cur ? (cur.f.links || []).map((l) => l.to) : []);
    const toks = String(S.lp.q || '').toLowerCase().split(/[\s+]+/).filter(Boolean);
    if (!toks.length) return [];
    const out = [];
    for (const en of byId.values()) {
      if (cur && en.f.id === cur.f.id) continue;
      if (have.has(en.f.id)) continue;
      const hay = [en.f.name, whereOf(en), en.f.take || '', en.f.note || '', (en.f.categories || []).map((c) => (cat(c) ? cat(c).name : '')).join(' ')].join(' ').toLowerCase();
      if (toks.every((t) => hay.includes(t))) out.push(en);
      if (out.length >= 40) break;
    }
    return out;
  }
  function linkFolderFiles(sid) {
    const cur = S.viewer ? S.viewer.ids[S.viewer.i] : null;
    const have = new Set((cur && byId.get(cur) ? byId.get(cur).f.links || [] : []).map((l) => l.to));
    return (S.snap.files[sid] || []).filter((f) => f.id !== cur && !have.has(f.id));
  }
  function linkListHtml() {
    const lp = S.lp;
    const searching = (lp.q || '').trim() !== '';
    const thumb = (f) => `<span class="rel-img"><img alt="" loading="lazy" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}"></span>`;
    if (!searching && lp.browse === null) {
      lp.mode = 'folders';
      const sess = (S.snap.sessions || []).filter((x) => (S.snap.files[x.id] || []).length);
      lp.items = sess.map((x) => x.id);
      if (lp.sel >= sess.length) lp.sel = Math.max(0, sess.length - 1);
      if (!sess.length) return '<div class="jp-empty">No folders yet.</div>';
      return sess
        .map((x, i) => `<button class="lp-row ${i === lp.sel ? 'sel' : ''}" data-action="lp-folder" data-sid="${x.id}" role="option"><span class="rel-t"><span class="rel-n">${esc(x.name)}</span></span><span class="lp-n">${(S.snap.files[x.id] || []).length}</span><span class="lp-go">›</span></button>`)
        .join('');
    }
    if (!searching) {
      lp.mode = 'grid';
      const sn = session(lp.browse);
      const list = linkFolderFiles(lp.browse);
      lp.items = list.map((f) => f.id);
      if (lp.sel >= list.length) lp.sel = Math.max(0, list.length - 1);
      const head = `<div class="lp-crumb"><button class="link" data-action="lp-up">‹ All folders</button><span>${esc(sn ? sn.name : '')}</span></div>`;
      if (!list.length) return head + '<div class="jp-empty">Nothing left to link in this folder.</div>';
      return head + `<div class="lp-grid">${list
        .map((f, i) => `<button class="lp-cell ${i === lp.sel ? 'sel' : ''}" data-action="link-pick" data-id="${f.id}" role="option" title="${esc(f.name)}"><img alt="" loading="lazy" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}"><span>${esc(f.name)}</span></button>`)
        .join('')}</div>`;
    }
    lp.mode = 'search';
    const list = linkMatches();
    lp.items = list.map((en) => en.f.id);
    if (lp.sel >= list.length) lp.sel = Math.max(0, list.length - 1);
    if (!list.length) return '<div class="jp-empty">No picture matches.</div>';
    return list
      .map((en, i) => {
        const tags = (en.f.categories || []).map((c) => (cat(c) ? cat(c).name : '')).filter(Boolean).slice(0, 4).join(' · ');
        return `<button class="lp-row ${i === lp.sel ? 'sel' : ''}" data-action="link-pick" data-id="${en.f.id}" role="option">${thumb(en.f)}<span class="rel-t"><span class="rel-f">${esc(whereOf(en))}</span><span class="rel-n">${esc(en.f.name)}</span>${tags ? `<span class="rel-l">${esc(tags)}</span>` : ''}</span></button>`;
      })
      .join('');
  }
  function renderLinkPick() {
    const prevHtml = (() => {
      if (!S.lp || !S.lp.preview) return '';
      const en = byId.get(S.lp.preview);
      if (!en) return '';
      const pf = en.f;
      const pv = encodeURIComponent(pf.modified || 0);
      const cats = (pf.categories || []).map(cat).filter(Boolean);
      const items = (S.lp.items || []).filter((x) => { const e = byId.get(x); return e && !isVid(e.f); });
      const idx = items.indexOf(pf.id);
      const multi = items.length > 1 && idx >= 0;
      return `<div class="cpeek-back lp-prev-back" data-action="lp-prev-close"></div>
      <div class="cpeek-box lp-prev-box" role="dialog" aria-label="${esc(pf.name)}">
        <div class="cpeek-head">
          <button class="btn primary small" data-action="lp-prev-pick" data-id="${pf.id}">+ Link this chart (↵)</button>
          <div class="cpeek-title">
            <b>${esc(pf.name)}</b>
            <span>${esc(whereOf(en))}${multi ? ` · ${idx + 1} / ${items.length}` : ''}</span>
          </div>
          <button class="btn small" data-action="lp-prev-close">← Back to picker (Esc)</button>
        </div>
        <div class="cpeek-stage">
          ${multi ? `<button class="cpeek-nav prev" data-action="lp-prev-nav" data-dir="-1" title="Previous picture (←)" aria-label="Previous picture">‹</button>` : ''}
          <div class="cpeek-img-wrap">
            <img alt="${esc(pf.name)}" src="kimg://preview/${pf.id}?v=${pv}" draggable="false">
          </div>
          ${multi ? `<button class="cpeek-nav next" data-action="lp-prev-nav" data-dir="1" title="Next picture (→)" aria-label="Next picture">›</button>` : ''}
        </div>
        ${(pf.take || cats.length || pf.note) ? `<div class="cpeek-foot">
          ${pf.take ? `<div class="cpeek-take">${esc(pf.take)}</div>` : ''}
          ${cats.length ? `<div class="cpeek-cats">${cats.map((c) => `<span class="vpill" style="color:${tagCol(c)};border-color:${tagCol(c)}44">${esc(c.name)}</span>`).join('')}</div>` : ''}
          ${pf.note ? `<div class="cpeek-note">${esc(pf.note)}</div>` : ''}
        </div>` : ''}
      </div>`;
    })();
    return `
    <div class="jump-back" data-action="link-close"></div>
    <div class="jump lp-wide" role="dialog" aria-label="Link a picture">
      <div class="jp-in"><svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/></svg><input id="lpInput" data-focus="lp" value="${esc(S.lp.q)}" placeholder="Find a picture: tag, folder, file name, takeaway. Or browse the folders below." autocomplete="off" spellcheck="false"><kbd>esc</kbd></div>
      <div class="lp-label"><input id="lpLabel" data-focus="lplabel" value="${esc(S.lp.label || '')}" maxlength="120" placeholder="Short label (optional), for example: same setup, FVG held" autocomplete="off" spellcheck="false"></div>
      <div class="jp-list" id="lpList" role="listbox">${linkListHtml()}</div>
      <div class="jp-ft">↑ ↓ ← → move · ↵ open or link · Right-click maximize · Backspace back · Esc close</div>
    </div>${prevHtml}`;
  }
  function refreshLinkPick() {
    const l = document.getElementById('lpList');
    if (!l) return;
    l.innerHTML = linkListHtml();
    const s = l.querySelector('.lp-row.sel, .lp-cell.sel');
    if (s && s.scrollIntoView) s.scrollIntoView({ block: 'nearest' });
  }
  function openLinkPick(forId) {
    const srcId = forId || (S.viewer ? S.viewer.ids[S.viewer.i] : null);
    if (!srcId) return;
    const en = byId.get(srcId);
    const curFile = en ? en.f : null;
    let preLabel = '';
    let autoBrowse = null;
    if (curFile && isVid(curFile)) {
      const pl = document.querySelector('#vidslot #player');
      if (pl && pl.currentTime > 0) preLabel = fmtTime(pl.currentTime);
      const norm = (x) => String(x || '').replace(/\.[^.]+$/, '').toLowerCase().replace(/[^a-z0-9]+/g, '');
      const vn = norm(curFile.name);
      const picSessions = (S.snap.sessions || []).filter((s) => s.count > (s.videos || 0));
      let match = picSessions.find((s) => norm(s.name) === vn);
      if (!match && vn.length >= 4) {
        const subs = picSessions
          .map((s) => ({ s, sn: norm(s.name) }))
          .filter(({ sn }) => sn.length >= 4 && (vn.includes(sn) || sn.includes(vn)))
          .sort((a, b) => b.sn.length - a.sn.length);
        if (subs.length) match = subs[0].s;
      }
      if (!match) {
        const dm = String(curFile.name || '').match(/(?:^|[^0-9])(\d{6})(?:[^0-9]|$)/);
        if (dm) {
          const hits = picSessions.filter((s) => String(s.name || '').includes(dm[1]));
          if (hits.length === 1) match = hits[0];
        }
      }
      if (match) autoBrowse = match.id;
    }
    S.lp = { q: '', label: preLabel, sel: 0, items: [], browse: autoBrowse, mode: 'folders', sourceId: srcId };
    render();
    const el = document.getElementById('lpInput');
    if (el) el.focus();
  }
  async function pickLink(id) {
    const cur = (S.lp && S.lp.sourceId) || (S.viewer ? S.viewer.ids[S.viewer.i] : null);
    if (!cur || !id) return;
    const label = S.lp ? S.lp.label : '';
    S.lp = null;
    try {
      S.snap = await api.addLink(cur, id, label);
      reindex();
    } catch (err) {
      toast('Link not saved: ' + err.message, true);
    }
    render();
  }
  function nearChartWindow(count, anchorIdx, size = 5) {
    if (count <= size) return { start: 0, end: count - 1 };
    let start = Math.max(0, anchorIdx - 1);
    let end = start + size - 1;
    if (end >= count) {
      end = count - 1;
      start = Math.max(0, end - size + 1);
    }
    return { start, end };
  }
  function renderChartGrid() {
    if (!S.chartGrid || !S.viewer) return '';
    const vEn = byId.get(S.viewer.ids[S.viewer.i]);
    if (!vEn) return '';
    const linkedList = (vEn.f.links || [])
      .map((l) => {
        const en = byId.get(l.to);
        if (!en || isVid(en.f)) return null;
        const parsed = window.SmarVideo ? window.SmarVideo.parseLinkTime(l.label) : null;
        return { l, en, parsed };
      })
      .filter(Boolean)
      .sort((a, b) => {
        const ta = a.parsed ? a.parsed.t : Infinity;
        const tb = b.parsed ? b.parsed.t : Infinity;
        if (ta !== tb) return ta - tb;
        return a.en.f.name.localeCompare(b.en.f.name);
      });
    const catCounts = new Map();
    linkedList.forEach(({ en }) => {
      (en.f.categories || []).forEach((cid) => {
        if (cat(cid)) catCounts.set(cid, (catCounts.get(cid) || 0) + 1);
      });
    });
    const cq = (S.chartFilter.q || '').trim().toLowerCase();
    const filtered = linkedList.filter(({ en }) => {
      const cf = en.f;
      if (S.chartFilter.cat !== null && !(cf.categories || []).includes(S.chartFilter.cat)) return false;
      if (!cq) return true;
      const hay = `${cf.name} ${cf.take || ''} ${(cf.categories || []).map((cid) => (cat(cid) || {}).name || '').join(' ')}`.toLowerCase();
      return hay.includes(cq);
    });
    const pillsHtml = catCounts.size
      ? `<div class="cgrid-pills">
          <button class="vi-cf-pill ${S.chartFilter.cat === null ? 'on' : ''}" data-action="chart-filter-cat" data-id="">All (${linkedList.length})</button>
          ${Array.from(catCounts.entries()).map(([cid, cnt]) => {
            const c = cat(cid);
            const on = S.chartFilter.cat === cid;
            return `<button class="vi-cf-pill ${on ? 'on' : ''}" data-action="chart-filter-cat" data-id="${cid}" style="--pc:${tagCol(c)}"><span class="dot" style="background:${tagCol(c)}"></span>${esc(c.name)} (${cnt})</button>`;
          }).join('')}
        </div>`
      : '';
    const cardsHtml = filtered.length
      ? `<div class="cgrid-grid">${filtered.map(({ en, parsed }) => {
          const cf = en.f;
          const v_ = encodeURIComponent(cf.modified || 0);
          const cTags = cf.categories.map(cat).filter(Boolean).slice(0, 3).map((c) => `<span class="chip" style="${chipStyle(c)}">${esc(c.name)}</span>`).join('');
          return `<div class="cgrid-card">
            <div class="cgrid-thumb">
              <button class="cgrid-img-btn" data-action="chart-grid-peek" data-id="${cf.id}" title="Inspect ${esc(cf.name)}">
                <img alt="${esc(cf.name)}" loading="lazy" src="kimg://grid/${cf.id}?v=${v_}">
              </button>
              ${parsed ? `<button class="cgrid-time" data-action="chart-grid-seek" data-t="${parsed.t}" title="Jump video to ${esc(parsed.timeLabel)}">▶ ${esc(parsed.timeLabel)}</button>` : ''}
              <button class="cgrid-del" data-action="link-del" data-id="${cf.id}" title="Unlink chart" aria-label="Unlink chart">×</button>
            </div>
            <div class="cgrid-meta">
              <div class="cgrid-name" title="${esc(cf.name)}">${esc(cf.take || cf.name)}</div>
              ${cTags ? `<div class="chips">${cTags}</div>` : ''}
            </div>
          </div>`;
        }).join('')}</div>`
      : `<div class="cgrid-empty">No linked charts match your filter.</div>`;
    return `<div class="cgrid-back" data-action="chart-grid-close"></div>
    <div class="cgrid-box" role="dialog" aria-label="Linked Charts Gallery">
      <div class="cgrid-head">
        <button class="btn small" data-action="chart-grid-close">← Back to Video (Esc)</button>
        <div class="cgrid-title">Linked Charts <span>(${filtered.length}${filtered.length !== linkedList.length ? ' / ' + linkedList.length : ''})</span></div>
        <input id="chartGridSearch" data-focus="cgrid-q" class="vi-qa-inp cgrid-search" type="search" placeholder="Search charts or notes…" value="${esc(S.chartFilter.q || '')}">
        <button class="btn primary small" data-action="link-open">+ Link chart</button>
      </div>
      ${pillsHtml}
      <div class="cgrid-body">${cardsHtml}</div>
    </div>`;
  }
  function stepChartPin(dir) {
    if (!S.chartPin || !S.viewer) return;
    const vEn = byId.get(S.viewer.ids[S.viewer.i]);
    const chartIds = (vEn && Array.isArray(vEn.f.links) ? vEn.f.links : [])
      .map((l) => {
        const en = byId.get(l.to);
        if (!en || isVid(en.f)) return null;
        const parsed = window.SmarVideo ? window.SmarVideo.parseLinkTime(l.label) : null;
        return { id: en.f.id, t: parsed ? parsed.t : Infinity, name: en.f.name };
      })
      .filter(Boolean)
      .sort((a, b) => (a.t !== b.t ? a.t - b.t : a.name.localeCompare(b.name)))
      .map((x) => x.id);
    if (chartIds.length < 2) return;
    const idx = chartIds.indexOf(S.chartPin.id);
    if (idx < 0) return;
    S.chartPin = { id: chartIds[(idx + dir + chartIds.length) % chartIds.length] };
    render();
  }
  function stepChartPeek(dir) {
    if (!S.chartPeek || !S.viewer) return;
    const vEn = byId.get(S.viewer.ids[S.viewer.i]);
    const chartIds = (vEn && Array.isArray(vEn.f.links) ? vEn.f.links : [])
      .map((l) => byId.get(l.to))
      .filter((x) => x && !isVid(x.f))
      .map((x) => x.f.id);
    if (chartIds.length < 2) return;
    const idx = chartIds.indexOf(S.chartPeek.id);
    if (idx < 0) return;
    const next = (idx + dir + chartIds.length) % chartIds.length;
    S.chartPeek = { id: chartIds[next] };
    render();
  }
  function renderChartPeek() {
    if (!S.chartPeek || !S.viewer) return '';
    const en = byId.get(S.chartPeek.id);
    if (!en) return '';
    const f = en.f;
    const s = en.s;
    const vEn = byId.get(S.viewer.ids[S.viewer.i]);
    const chartIds = (vEn && Array.isArray(vEn.f.links) ? vEn.f.links : [])
      .map((l) => byId.get(l.to))
      .filter((x) => x && !isVid(x.f))
      .map((x) => x.f.id);
    const idx = chartIds.indexOf(f.id);
    const multi = chartIds.length > 1 && idx >= 0;
    const v_ = encodeURIComponent(f.modified || 0);
    const cats = (f.categories || []).map(cat).filter(Boolean);
    const folder = `${s ? s.name : '—'}${f.sub ? ' / ' + f.sub : ''}`;
    return `<div class="cpeek-back" data-action="chart-peek-close"></div>
    <div class="cpeek-box" role="dialog" aria-label="${esc(f.name)}">
      <div class="cpeek-head">
        <button class="btn small" data-action="chart-peek-jump" data-id="${f.id}">Open in Pictures ↗</button>
        <div class="cpeek-title">
          <b>${esc(f.name)}</b>
          <span>${esc(folder)}${multi ? ` · ${idx + 1} / ${chartIds.length}` : ''}</span>
        </div>
        <button class="btn small" data-action="chart-peek-close">← Back to Video (Esc)</button>
      </div>
      <div class="cpeek-stage">
        ${multi ? `<button class="cpeek-nav prev" data-action="chart-peek-nav" data-dir="-1" title="Previous linked chart (←)" aria-label="Previous chart">‹</button>` : ''}
        <div class="cpeek-img-wrap">
          <img alt="${esc(f.name)}" src="kimg://preview/${f.id}?v=${v_}" draggable="false">
        </div>
        ${multi ? `<button class="cpeek-nav next" data-action="chart-peek-nav" data-dir="1" title="Next linked chart (→)" aria-label="Next chart">›</button>` : ''}
      </div>
      ${(f.take || cats.length || f.note) ? `<div class="cpeek-foot">
        ${f.take ? `<div class="cpeek-take">${esc(f.take)}</div>` : ''}
        ${cats.length ? `<div class="cpeek-cats">${cats.map((c) => `<span class="vpill" style="color:${tagCol(c)};border-color:${tagCol(c)}44">${esc(c.name)}</span>`).join('')}</div>` : ''}
        ${f.note ? `<div class="cpeek-note">${esc(f.note)}</div>` : ''}
      </div>` : ''}
    </div>`;
  }
  function jumpToFile(id, t) {
    const en = byId.get(id);
    if (!en || !S.viewer) return;
    const curF = byId.get(S.viewer.ids[S.viewer.i]);
    if (t === undefined && isVid(en.f) && curF && Array.isArray(curF.f.links)) {
      const link = curF.f.links.find((l) => l.to === id);
      const parsed = link && window.SmarVideo ? window.SmarVideo.parseLinkTime(link.label) : null;
      if (parsed) t = parsed.t;
    }
    if (t !== undefined && t !== null && !Number.isNaN(Number(t))) {
      S.pendingSeek = { id, t: Number(t) };
    }
    const ids = (S.snap.files[en.sid] || []).map((x) => x.id);
    S.zoom = { s: 1, x: 0, y: 0 };
    S.viewer = { ids, i: Math.max(0, ids.indexOf(id)), from: { ids: S.viewer.ids, i: S.viewer.i, from: S.viewer.from } };
    render();
  }
  function renderAttAsk() {
    return `<div class="jump-back" data-action="att-close"></div>
    <div class="jump att-ask" role="dialog" aria-label="Add a picture from this Mac">
      <div class="att-h">Add a picture from this Mac</div>
      <button class="att-opt" data-action="att-add" data-mode="path"><b>Remember where it is</b><span>The file stays where it is and nothing grows. On another computer, or after you move the file, it will not show.</span></button>
      <button class="att-opt" data-action="att-add" data-mode="copy"><b>Keep a small copy</b><span>A copy of about 600 px is kept inside SmarTag's own themes file, so it travels with your data. About 50 to 100 KB each. Your folders are not touched.</span></button>
    </div>`;
  }
  function renderAttView() {
    return `<div class="att-view" data-action="att-view-close"><img alt="" src="${esc(S.attView.src || '')}">${S.attView.src ? '' : '<div class="hint">Loading…</div>'}<span class="att-view-x">Click or press Esc to close</span></div>`;
  }

  function openJump() {
    if (S.mode !== 'app' || S.viewer) return;
    S.toolsOpen = false;
    S.jump = { q: '', sel: 0, items: [], f: 'All', picked: [], before: null };
    render();
    const el = document.getElementById('jumpInput');
    if (el) el.focus();
  }

  // ⇧click on themes in the search box: pick several; the page behind shows the pictures that have all of them
  function toggleJumpTheme(tid) {
    const j = S.jump;
    keepJumpBefore();
    const i = j.picked.indexOf(tid);
    if (i < 0) j.picked.push(tid);
    else j.picked.splice(i, 1);
    showJumpPicks();
  }
  function keepJumpBefore() {
    if (!S.jump.before) S.jump.before = { view: S.view, sid: S.sid, tids: (S.tids || []).slice(), sessTids: (S.sessTids || []).slice(), only: onlyOf(S), searchBack: S.searchBack };
  }
  // the page behind the search box follows what you picked
  function showJumpPicks() {
    const j = S.jump;
    j.sel = j.q.trim() ? 0 : -1; // nothing highlighted: ↵ just closes and keeps what you picked
    const list = document.getElementById('jumpList');
    const top = list ? list.scrollTop : 0;
    lockNotes();
    S.sessNote = null;
    if (j.picked.length) openView('theme', Object.assign({ tids: j.picked.slice() }, onlyOf(j)));
    else {
      openView(j.before.view, { sid: j.before.sid, tids: j.before.tids });
      Object.assign(S, { sessTids: j.before.sessTids, searchBack: j.before.searchBack }, j.before.only);
      render();
    }
    const after = document.getElementById('jumpList');
    if (after) after.scrollTop = top;
    const inp = document.getElementById('jumpInput');
    if (inp) inp.focus();
  }
  function jumpFootHtml() {
    const j = S.jump || {};
    const picked = j.picked || [];
    if (!picked.length) return `↑ ↓ move · ↵ open · ⇧click several themes · Tab next group · ⇧↵ all results · Esc close`;
    const names = picked.map((id) => (visCats().find((c) => c.id === id) || { name: '?' }).name);
    return `<b class="jp-picked">${esc(onlyNames(j).concat(names).join(' + '))}</b> · ${countLabel(jumpFiles(picked))} · ⇧click to add or remove · ↵ done`;
  }

  function closeJump() {
    hidePeek();
    S.jump = null;
    render();
  }

  function pickJump(i) {
    hidePeek();
    const items = jumpItems();
    const x = items[i];
    S.jump = null;
    if (x) x.run();
    else render();
  }

  async function setupConnect() {
    const st = S.setup;
    const inp = document.getElementById('tokenInput');
    st.token = inp ? inp.value.trim() : st.token;
    st.error = '';
    st.loading = true;
    render();
    try {
      const r = await api.connect(st.token);
      st.drives = r.drives || [];
      st.step = 2;
    } catch (e) {
      st.error = e.message;
    }
    st.loading = false;
    render();
  }

  async function setupBrowse() {
    const st = S.setup;
    st.loading = true;
    st.error = '';
    render();
    try {
      const here = st.crumbs[st.crumbs.length - 1];
      const r = await api.browse(st.driveId, here.id);
      st.dirs = r.dirs;
      st.images = r.images || 0;
    } catch (e) {
      st.dirs = [];
      st.error = e.message;
    }
    st.loading = false;
    render();
  }

  async function setupPickDrive(id, name) {
    const st = S.setup;
    st.driveId = String(id);
    st.driveName = name;
    st.crumbs = [{ id: 1, name: name || 'kDrive' }];
    st.step = 3;
    await setupBrowse();
  }

  async function setupSave() {
    const st = S.setup;
    const here = st.crumbs[st.crumbs.length - 1];
    st.loading = true;
    render();
    try {
      await api.saveSetup({ driveId: st.driveId, driveName: st.driveName, rootId: here.id, rootPath: st.crumbs.slice(1).map((c) => c.name).join(' / '), mode: st.mode || 'replace' });
      S.kpick = false;
      if (['google', 'mac'].includes((S.status || {}).source)) {
        S.mode = 'app';
        S.view = 'settings';
        return await kdriveAdded(1);
      }
      await boot();
    } catch (e) {
      st.error = e.message;
      st.loading = false;
      render();
    }
  }

  // ---------- big views: more cards while scrolling ----------
  const PAGE = 240;
  let moreObserver = null;
  function watchMore() {
    if (moreObserver) moreObserver.disconnect();
    const el = document.getElementById('moreSentinel');
    const root = document.getElementById('content');
    if (!el || !root || typeof IntersectionObserver === 'undefined') return;
    moreObserver = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        moreObserver.disconnect();
        S.renderLimit += PAGE;
        render();
      },
      { root, rootMargin: '0px 0px 1200px 0px' } // start well before the end: no waiting
    );
    moreObserver.observe(el);
  }

  // ---------- notes ----------

  const noteTimers = {};
  function onNoteInput(el) {
    const id = Number(el.dataset.id);
    S.confirmMark = null;
    S.noteDraft[id] = el.value;
    const e = byId.get(id);
    const m = document.getElementById('marks');
    if (m && e) m.innerHTML = renderMarks(e.f);
    clearTimeout(noteTimers[id]);
    noteTimers[id] = setTimeout(() => saveNote(id), 700);
  }
  function onVidProseInput(el) {
    const id = Number(el.dataset.id);
    const e = byId.get(id);
    // every key press starts from the note as it was BEFORE typing, so a time typed here is never doubled
    const p = S.proseDraft[id] || (S.proseDraft[id] = { base: e ? noteText(e.f) : '' });
    p.text = el.value;
    const full = window.SmarVideo ? window.SmarVideo.combineProseAndTimes(el.value, p.base) : el.value;
    S.noteDraft[id] = full;
    clearTimeout(noteTimers[id]);
    noteTimers[id] = setTimeout(() => saveNote(id), 700);
  }

  const takeTimers = {};
  function onTakeInput(el) {
    const id = Number(el.dataset.id);
    S.takeDraft[id] = el.value;
    clearTimeout(takeTimers[id]);
    takeTimers[id] = setTimeout(() => saveTake(id), 600);
  }
  async function saveTake(id) {
    const text = S.takeDraft[id];
    if (text === undefined) return;
    try {
      S.snap = await api.setTake(id, text);
      reindex();
      if (S.takeDraft[id] === text) delete S.takeDraft[id];
    } catch (err) {
      toast('Takeaway not saved: ' + err.message, true);
    }
  }

  async function saveNote(id) {
    const text = S.noteDraft[id];
    if (text === undefined) return;
    try {
      S.snap = await api.setNote(id, text);
      reindex();
      // keep the draft only if the user typed more meanwhile
      if (S.noteDraft[id] === text) delete S.noteDraft[id];
    } catch (err) {
      toast('Note not saved: ' + err.message, true);
    }
  }

  // Instant floating tooltip for compact Study Strip skip dividers & seekbar thin ticks
  let skipTipEl = null;
  let seekPopEl = null;
  let hotTickEl = null;
  function hideSeekPop() {
    if (seekPopEl) seekPopEl.classList.remove('on');
    if (hotTickEl) { hotTickEl.classList.remove('hot'); hotTickEl = null; }
  }
  function commitPendingSeek() {
    if (S.pendingRangeVal === null || S.pendingRangeVal === undefined) return;
    const pl = document.getElementById('player');
    const dur = pl && (pl.duration && Number.isFinite(pl.duration) ? pl.duration : (vidDurGet(Number(pl.dataset.id)) || 0));
    if (pl && dur) {
      S.seekAt = Date.now();
      S.seekCommitted = true;
      pl.currentTime = (Number(S.pendingRangeVal) / 1000) * dur;
    }
  }
  function finishPointerSeek() {
    if (!S.seeking) return;
    S.seeking = false;
    if (!S.seekCommitted && S.pendingRangeVal !== null && S.pendingRangeVal !== undefined) {
      commitPendingSeek();
    }
    if (S.deferRender) {
      S.deferRender = false;
      render();
    } else {
      syncVbar();
    }
  }
  document.addEventListener('pointerdown', (e) => {
    if (e.target && e.target.id === 'vseek') {
      S.seeking = true;
      S.seekCommitted = false;
      S.seekAt = Date.now();
      hideSeekPop();
    }
  });
  window.addEventListener('pointerup', finishPointerSeek);
  window.addEventListener('pointercancel', finishPointerSeek);
  document.addEventListener('mousemove', (e) => {
    if (!e.target || e.target.id !== 'vseek' || S.seeking) {
      if (hotTickEl) hideSeekPop();
      return;
    }
    const box = document.getElementById('vseekMarks');
    if (!box) return;
    let best = null, bestDist = 7;
    for (const tk of box.querySelectorAll('.vs-tick')) {
      const r = tk.getBoundingClientRect();
      const d = Math.abs(e.clientX - (r.left + r.width / 2));
      if (d < bestDist) { bestDist = d; best = tk; }
    }
    if (!best) { hideSeekPop(); return; }
    if (hotTickEl !== best) {
      if (hotTickEl) hotTickEl.classList.remove('hot');
      hotTickEl = best;
      hotTickEl.classList.add('hot');
      if (!seekPopEl) {
        seekPopEl = document.createElement('div');
        seekPopEl.className = 'vs-pop';
        document.body.appendChild(seekPopEl);
      }
      const kind = best.dataset.kind;
      if (kind === 'chart') {
        const cnt = Number(best.dataset.cnt || 1);
        seekPopEl.innerHTML = `<div class="vs-pop-thumb"><img alt="" src="kimg://grid/${best.dataset.cid}?v=${best.dataset.cmod || 0}"></div><div class="vs-pop-meta"><span class="vs-pop-time">${esc(best.dataset.time || '')}</span><span class="vs-pop-tag chart">${cnt > 1 ? `${cnt} charts` : 'Chart'}</span></div><div class="vs-pop-title">${esc(best.dataset.title || '')}</div>`;
      } else {
        seekPopEl.innerHTML = `<div class="vs-pop-meta"><span class="vs-pop-time">${esc(best.dataset.time || '')}</span><span class="vs-pop-tag note">Jump-Note</span></div><div class="vs-pop-title">${esc(best.dataset.title || '')}</div>`;
      }
      const r = best.getBoundingClientRect();
      seekPopEl.style.left = Math.max(106, Math.min(window.innerWidth - 106, r.left + r.width / 2)) + 'px';
      seekPopEl.style.top = (r.top - 10) + 'px';
      seekPopEl.classList.add('on');
    }
  });
  let snoteHoverEl = null;
  function hideSessNoteHover() {
    if (snoteHoverEl) snoteHoverEl.classList.remove('on');
  }
  function showSessNoteHover(row) {
    if (!row || S.sessNote || (!sessNoteHoverOn() && !row.classList.contains('mcell'))) return hideSessNoteHover();
    const s = session(Number(row.dataset.id));
    const note = s ? sessNoteText(s) : '';
    const isCell = row.classList.contains('mcell');
    if (!s || (!note.trim() && !isCell)) return hideSessNoteHover();
    if (!snoteHoverEl) {
      snoteHoverEl = document.createElement('div');
      snoteHoverEl.className = 'snote-hover-pop';
      snoteHoverEl.setAttribute('aria-hidden', 'true');
      document.body.appendChild(snoteHoverEl);
    }
    snoteHoverEl.innerHTML = noteCardHtml(s, false);
    const r = row.getBoundingClientRect();
    const tile = row.classList.contains('stile') || row.classList.contains('mcell');
    const left = tile ? Math.max(12, Math.min(Math.round(r.left), window.innerWidth - 302)) : Math.min(noteCardPos(r).left, Math.max(12, window.innerWidth - 302));
    snoteHoverEl.style.left = left + 'px';
    snoteHoverEl.style.top = '12px';
    snoteHoverEl.classList.add('on');
    const ph = snoteHoverEl.offsetHeight || 160;
    let top;
    if (tile) {
      // under the tile, or above it when there is no room below
      top = r.bottom + 6 + ph > window.innerHeight - 8 ? Math.max(10, Math.round(r.top - ph - 6)) : Math.round(r.bottom + 6);
    } else {
      top = Math.max(8, Math.min(noteCardPos(r).top, window.innerHeight - ph - 12));
    }
    snoteHoverEl.style.top = top + 'px';
  }
  document.addEventListener('mouseover', (e) => {
    const sessRow = e.target && e.target.closest && e.target.closest('.side .nav.sess, .stile[data-id], .mcell[data-id]');
    if (sessRow) showSessNoteHover(sessRow);
    const btn = e.target && e.target.closest && e.target.closest('.vt-card[data-tip]');
    if (!btn) return;
    if (!skipTipEl) {
      skipTipEl = document.createElement('div');
      skipTipEl.className = 'vt-skip-tip';
      document.body.appendChild(skipTipEl);
    }
    const r = btn.getBoundingClientRect();
    skipTipEl.textContent = btn.dataset.tip;
    skipTipEl.style.left = Math.max(12, Math.min(window.innerWidth - 12, r.left + r.width / 2)) + 'px';
    skipTipEl.style.top = (r.top - 8) + 'px';
    skipTipEl.classList.add('on');
  });
  document.addEventListener('mouseout', (e) => {
    if (e.target && e.target.id === 'vseek') hideSeekPop();
    const sessRow = e.target && e.target.closest && e.target.closest('.side .nav.sess, .stile[data-id], .mcell[data-id]');
    if (sessRow && (!e.relatedTarget || !sessRow.contains(e.relatedTarget))) hideSessNoteHover();
    const btn = e.target && e.target.closest && e.target.closest('.vt-card[data-tip]');
    if (btn && skipTipEl && (!e.relatedTarget || !btn.contains(e.relatedTarget))) skipTipEl.classList.remove('on');
  });
  document.addEventListener('click', () => {
    if (skipTipEl) skipTipEl.classList.remove('on');
    hideSeekPop();
    hideSessNoteHover();
  });
  document.addEventListener('scroll', hideSessNoteHover, true);
  document.addEventListener('contextmenu', hideSessNoteHover, true);

  // Smooth 5-second auto-hide for the sidebar bottom dock (.side-foot)
  let sideFootTimer = null;
  let sideFootHidden = false;
  function footAutoOn() {
    try { return localStorage.getItem('smartag.footAuto') !== '0'; } catch (e) { return true; }
  }
  let footMouse = null;
  function footZone(x, y) {
    // exactly around the bar itself (its real position on screen), 40px margin
    const sf = document.querySelector('aside.side .side-foot');
    if (!sf) return false;
    const r = sf.getBoundingClientRect();
    return x >= r.left - 40 && x <= r.right + 40 && y >= r.top - 40 && y <= r.bottom + 40;
  }
  function showSideFoot() {
    const sf = document.querySelector('aside.side .side-foot');
    sideFootHidden = false;
    if (sf) sf.classList.remove('autohide');
    clearTimeout(sideFootTimer);
    if (!footAutoOn()) return;
    sideFootTimer = setTimeout(function hideIt() {
      const el = document.querySelector('aside.side .side-foot');
      if (!el || S.toolsOpen || el.matches(':hover')) return;
      // keep it while the mouse is still in the lower part of the column
      if (footMouse && footZone(footMouse.x, footMouse.y)) { sideFootTimer = setTimeout(hideIt, 1500); return; }
      sideFootHidden = true;
      el.classList.add('autohide');
    }, 5000);
  }
  function footPointer(e) {
    footMouse = { x: e.clientX, y: e.clientY };
    if (footZone(e.clientX, e.clientY)) showSideFoot();
  }
  // capture phase so nothing in the page can swallow the event
  document.addEventListener('mousemove', footPointer, true);
  document.addEventListener('pointermove', footPointer, true);
  // Keep auto-hide state consistent across re-renders
  const _sideFootMo = new MutationObserver(() => {
    const sf = document.querySelector('aside.side .side-foot');
    if (sf && sideFootHidden && !S.toolsOpen && footAutoOn()) sf.classList.add('autohide');
  });
  setTimeout(() => {
    const root = document.getElementById('app') || document.body;
    _sideFootMo.observe(root, { childList: true, subtree: true });
    showSideFoot();
  }, 400);
  document.addEventListener('mousedown', (e) => {
    const fb = e.target && e.target.closest && e.target.closest('[data-action="sum-fmt"]');
    if (fb) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.key === 'Escape' || e.code === 'Escape') && S.sumEdit && S.sessTab === 'summary' &&
        !S.viewer && !S.sumPinOpen && !S.sumVidOpen && !S.scPin && !S.cmd && !S.keys && !S.ask && !S.picker && !S.sessNote && !S.toolsOpen && !S.kpick) {
      e.preventDefault();
      e.stopImmediatePropagation();
      leaveSumEdit();
      render();
      return;
    }
  }, true);
  // a click outside the page finishes writing
  document.addEventListener('click', (e) => {
    if (!S.sumEdit || S.sessTab !== 'summary') return;
    if (e.target.closest && e.target.closest('.ss-paper, .ss-side, .ss-pin-modal, .toast')) return;
    leaveSumEdit();
    setTimeout(render, 0);
  }, true);
  document.addEventListener('keydown', (e) => {
    if (e.target && e.target.id === 'sumNewChk' && e.key === 'Enter') {
      e.preventDefault();
      const b = document.querySelector('[data-action="sum-chk-add"]');
      if (b) b.click();
    }
  });
  document.addEventListener('fullscreenchange', () => {
    const btn = document.getElementById('vbFs');
    if (!btn) return;
    const isFs = !!document.fullscreenElement;
    btn.title = isFs ? 'Exit full screen (Esc)' : 'Full screen';
    btn.setAttribute('aria-label', isFs ? 'Exit full screen' : 'Full screen');
    btn.innerHTML = isFs
      ? '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3v3a2 2 0 0 1-2 2H3m18 0h-3a2 2 0 0 1-2-2V3m0 18v-3a2 2 0 0 1 2-2h3M3 16h3a2 2 0 0 1 2 2v3"/></svg>'
      : '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M8 3H5a2 2 0 0 0-2 2v3m18 0V5a2 2 0 0 0-2-2h-3m0 18h3a2 2 0 0 0 2-2v-3M3 16v3a2 2 0 0 0 2 2h3"/></svg>';
  });

  // right-click a session in the left column: its note; right-click a picture in Link Picker: maximize preview
  document.addEventListener('contextmenu', (e) => {
    if (S.lp) {
      if (S.lp.preview) {
        e.preventDefault();
        S.lp.preview = null;
        return render();
      }
      const lpItem = e.target.closest && e.target.closest('[data-action="link-pick"]');
      if (lpItem && lpItem.dataset.id) {
        e.preventDefault();
        if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
        S.lp.preview = Number(lpItem.dataset.id);
        return render();
      }
    }
    let row = e.target.closest && e.target.closest('.side .nav.sess, .stile[data-id], .mcell[data-id]');
    // a note is open: its invisible "click outside closes" layer is on top — look underneath it
    if (!row && e.target.closest && e.target.closest('.pop-back')) {
      row = document.elementsFromPoint(e.clientX, e.clientY).map((el) => el.closest && el.closest('.side .nav.sess, .stile[data-id], .mcell[data-id]')).find(Boolean) || null;
      e.preventDefault();
      if (!row) return;
    }
    if (!row) return;
    e.preventDefault();
    lockNotes(); // save the open one first
    openSessNote(Number(row.dataset.id), row);
  });

  // closing the window or quitting: save notes still waiting for their 0.7 s pause
  window.addEventListener('beforeunload', () => {
    for (const [id, sum] of Object.entries(S.sumDraft || {})) {
      try {
        api.setSessionSummaryNow(Number(id), sum);
      } catch (e) {
        /* closing */
      }
    }
    for (const [id, text] of Object.entries(S.sessDraft || {})) {
      clearTimeout(sessTimers[id]);
      try {
        api.setSessionNoteNow(Number(id), text);
      } catch (e) {
        /* closing */
      }
    }
    for (const [id, text] of Object.entries(S.takeDraft || {})) {
      clearTimeout(takeTimers[id]);
      try {
        api.setTakeNow(Number(id), text);
      } catch (e) {
        /* closing */
      }
    }
    for (const [id, text] of Object.entries(S.noteDraft || {})) {
      clearTimeout(noteTimers[id]);
      try {
        api.setNoteNow(Number(id), text);
      } catch (e) {
        /* nothing more we can do while closing */
      }
    }
  });

  function insertAtCursor(el, text) {
    const a = el.selectionStart != null ? el.selectionStart : el.value.length;
    const b = el.selectionEnd != null ? el.selectionEnd : a;
    const before = el.value.slice(0, a);
    const prefix = before && !before.endsWith('\n') ? '\n' : '';
    el.value = before + prefix + text + el.value.slice(b);
    const pos = (before + prefix + text).length;
    el.focus();
    el.setSelectionRange(pos, pos);
    onNoteInput(el);
  }

  // ---------- theme keys: 1–9, two-digit numbers (1 then 2 = 12), and T = find by name ----------

  const KEY_WAIT_MS = 450;
  let keyBuf = '';
  let keyTimer = null;

  function keyTargets() {
    if (S.viewer) return [S.viewer.ids[S.viewer.i]];
    return [...S.sel];
  }

  function showKeyBox(text) {
    let el = document.getElementById('keybox');
    if (!text) {
      if (el) el.remove();
      return;
    }
    if (!el) {
      el = document.createElement('div');
      el.id = 'keybox';
      el.className = 'keybox';
      document.body.appendChild(el);
    }
    el.textContent = text;
  }

  function commitKeys() {
    clearTimeout(keyTimer);
    const n = Number(keyBuf);
    keyBuf = '';
    showKeyBox('');
    const c = visCats()[n - 1];
    const ids = keyTargets();
    if (c && ids.length) applyTheme(c.id, ids);
    else if (!c) toast('No theme number ' + n);
  }

  function onDigit(d) {
    if (tagsLocked()) return lockedToast();
    if (!keysOn()) return toast('Number keys are off — turn them on with the “Number keys” switch');
    if (!keyTargets().length) return toast('Select pictures first');
    if (!keyBuf && d === '0') return;
    keyBuf += d;
    const n = visCats().length;
    // could more digits still make a valid theme number?
    let canGrow = false;
    for (let k = 1; k <= n && !canGrow; k++) {
      const ks = String(k);
      if (ks.length > keyBuf.length && ks.startsWith(keyBuf)) canGrow = true;
    }
    const now = visCats()[Number(keyBuf) - 1];
    if (!canGrow) return commitKeys();
    showKeyBox(keyBuf + (now ? ' → ' + now.name : '') + '  …');
    clearTimeout(keyTimer);
    keyTimer = setTimeout(commitKeys, KEY_WAIT_MS);
  }

  function pickerMatches() {
    const q = (S.picker ? S.picker.q : '').trim().toLowerCase();
    const list = visCats().map((c, i) => ({ c, n: i + 1 }));
    if (!q) return list;
    const words = q.split(/\s+/);
    return list
      .filter(({ c, n }) => String(n) === q || words.every((w) => c.name.toLowerCase().split(/\s+/).some((p) => p.startsWith(w)) || c.name.toLowerCase().includes(w)))
      .sort((a, b) => (a.c.name.toLowerCase().startsWith(q) ? -1 : 0) - (b.c.name.toLowerCase().startsWith(q) ? -1 : 0));
  }

  function renderPicker() {
    const ids = keyTargets();
    const items = pickerMatches()
      .slice(0, 12)
      .map(({ c, n }, i) => {
        const on = ids.length && ids.every((id) => byId.has(id) && byId.get(id).f.categories.indexOf(c.id) >= 0);
        return `<button class="pk-item ${i === 0 ? 'first' : ''}" data-action="picker-apply" data-id="${c.id}"><span class="k">${n}</span><span class="dot" style="background:${esc(tagCol(c))}"></span><span class="grow">${esc(c.name)}</span>${on ? '<span class="hint">✓ on — Enter removes</span>' : ''}</button>`;
      })
      .join('');
    return `
    <div class="picker-back" data-action="picker-close"></div>
    <div class="picker" role="dialog" aria-label="Find theme">
      <input id="pickerInput" data-focus="picker" value="${esc(S.picker.q)}" placeholder="Type a theme name… Enter = toggle the first one" autocomplete="off">
      <div class="pk-list">${items || '<div class="hint" style="padding:10px">No theme matches</div>'}</div>
      <div class="hint" style="padding:6px 10px">${plural(ids.length, 'picture')} · Esc to close</div>
    </div>`;
  }

  function openPicker() {
    if (tagsLocked()) return lockedToast();
    if (!keyTargets().length) return toast('Select pictures first');
    S.picker = { q: '' };
    render();
    const el = document.getElementById('pickerInput');
    if (el) el.focus();
  }

  // ---------- events ----------

  document.addEventListener('error', (e) => {
    if (e.target && e.target.tagName === 'IMG') e.target.classList.add('broken');
  }, true);

  document.addEventListener('input', (e) => {
    const t = e.target;
    if (t.id === 'sessNoteBox' || t.id === 'sessNoteInline') {
      onSessNoteInput(t);
      if (t.id === 'sessNoteInline') t.rows = noteRows(t.value, 1, 10);
    } else if (t.id === 'sumVidSearch') {
      S.sumVidQ = t.value;
      const box = document.getElementById('sumVidList');
      if (box) box.innerHTML = sumVidListHtml(S.sumVidQ, session(S.sid));
    } else if (t.classList && (t.classList.contains('sum-ta') || t.classList.contains('sum-ed'))) {
      onSumFieldInput(t);
    } else if (t.classList && (t.classList.contains('sc-title') || t.classList.contains('sc-text') || t.classList.contains('sc-fld'))) {
      onCardInput(t);
    } else if (t.classList && t.classList.contains('sp-in')) {
      onPosterInput(t);
    } else if (t.id === 'dtFind') {
      S.tabFind = t.value;
      const box = document.getElementById('dtTags');
      if (box) refreshDtabTags(box);
    } else if (t.id === 'noteBox') {
      onNoteInput(t);
    } else if (t.id === 'vidProseBox') {
      onVidProseInput(t);
    } else if (t.id === 'takeBox') {
      onTakeInput(t);
    } else if (t.id === 'pickerInput') {
      S.picker.q = t.value;
      render();
    } else if (t.id === 'lpInput') {
      S.lp.q = t.value;
      S.lp.sel = 0;
      refreshLinkPick();
    } else if (t.id === 'lpLabel') {
      S.lp.label = t.value;
    } else if (t.id === 'jumpInput') {
      S.jump.q = t.value;
      S.jump.sel = 0;
      refreshJump();
    } else if (t.id === 'newName') {
      S.newName = t.value;
    } else if (t.id === 'newCatName') {
      S.newCatName = t.value;
    } else if (t.classList && t.classList.contains('tcat-name') && t.dataset.tcatId) {
      const list = themeCats();
      const tc = list.find((x) => x.id === t.dataset.tcatId);
      if (tc) { tc.name = t.value; saveThemeCats(list); }
    } else if (t.classList && t.classList.contains('tcat-sub') && t.dataset.tcatSub) {
      const list = themeCats();
      const tc = list.find((x) => x.id === t.dataset.tcatSub);
      if (tc) { tc.sub = t.value; saveThemeCats(list); }
      if (S.formError) {
        S.formError = '';
        render();
      }
    } else if (t.id === 'tokenInput') S.setup.token = t.value;
    else if (t.id === 'driveIdInput') S.setup.driveId = t.value;
  });

  document.addEventListener('change', async (e) => {
    const t = e.target;
    if (t.classList.contains('rename')) {
      const id = Number(t.dataset.id);
      const c = cat(id);
      const name = t.value.trim();
      if (!c || !name || name === c.name) return render();
      if (cats().some((x) => x.id !== id && x.name.toLowerCase() === name.toLowerCase())) return toast('“' + name + '” already exists', true);
      try {
        S.snap = await api.updateTheme(id, name, c.color);
        reindex();
        toast('Renamed — every picture keeps its theme');
      } catch (err) {
        toast('Rename failed: ' + err.message, true);
      }
    } else if (t.dataset.grp && t.dataset.field) {
      const r = groupRules();
      const g = (r.groups || []).find((x) => String(x.id) === t.dataset.grp);
      if (g) {
        const f = t.dataset.field;
        g[f] = f === 'from' || f === 'to' || f === 'rootId' ? Number(t.value) : t.value;
        if (f === 'type') {
          if (g.type === 'range' && g.from === undefined) Object.assign(g, { from: 1, to: 10 });
          if (g.type === 'manual' && !g.ids) g.ids = [];
          if (g.type === 'root' && !g.rootId && (S.snap.roots || [])[0]) g.rootId = S.snap.roots[0].id;
        }
        setGroupRules(r);
      }
      render();
    } else if (t.dataset.cat && t.dataset.field === 'name') {
      const c = categoriesList();
      const x = c.find((k) => String(k.id) === t.dataset.cat);
      if (x && t.value.trim()) x.name = t.value.trim();
      setCategories(c);
      render();
    } else if (t.dataset.cat && t.dataset.field === 'note') {
      saveCatNote(t);
    } else if (t.dataset.action === 'cat-toggle-root') {
      const c = categoriesList();
      const rid = Number(t.dataset.id);
      c.forEach((k) => (k.rootIds = (k.rootIds || []).map(Number).filter((r) => r !== rid))); // one category per folder
      const x = c.find((k) => String(k.id) === t.dataset.cat);
      if (x && t.checked) x.rootIds.push(rid);
      setCategories(c);
      render();
    } else if (t.dataset.action === 'grp-toggle-session') {
      const r = groupRules();
      const g = (r.groups || []).find((x) => String(x.id) === t.dataset.grp);
      if (g) {
        const id = Number(t.dataset.id);
        g.ids = (g.ids || []).map(Number).filter((x) => x !== id);
        if (t.checked) g.ids.push(id);
        setGroupRules(r);
      }
      render();
    } else if (t.dataset.action === 'pick-dir') {
      const st = S.setup;
      st.picked = st.picked || {};
      const id = Number(t.dataset.id);
      if (t.checked) st.picked[id] = { id, path: st.crumbs.slice(1).map((c) => c.name).concat([t.dataset.name]).join(' / ') };
      else delete st.picked[id];
      render();
    } else if (t.dataset.action === 'toggle-prefetch') {
      await api.setPrefetch(t.checked);
      if (S.cache) S.cache.prefetch = t.checked;
    } else if (t.dataset.action === 'toggle-visible') {
      setVis(Number(t.dataset.id), t.checked);
      render();
    } else if (t.id === 'palNew') {
      S.palNew = t.value;
      const h = document.getElementById('palHex');
      if (h) h.value = t.value;
    }
  });

  document.addEventListener('toggle', (e) => {
    if (e.target.classList && e.target.classList.contains('pal-ed')) S.palOpen = e.target.open;
  }, true);

  document.addEventListener('mousedown', (e) => {
    const fb = e.target && e.target.closest && e.target.closest('[data-action="sum-fmt"]');
    if (fb) e.preventDefault();
  });
  document.addEventListener('keydown', (e) => {
    if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      if (S.mode === 'app' && !S.viewer) {
        if (S.jump) closeJump();
        else openJump();
      }
      return;
    }
    if (S.srcMenu) {
      if (e.key === 'Escape') {
        e.preventDefault();
        S.srcMenu = null;
        render();
      }
      return;
    }
    if (S.attView) {
      if (e.key === 'Escape') {
        e.preventDefault();
        S.attView = null;
        render();
      }
      return;
    }
    if (S.attAsk) {
      if (e.key === 'Escape') {
        e.preventDefault();
        S.attAsk = false;
        render();
      }
      return;
    }
    if (S.lp) {
      const lp = S.lp;
      if (lp.preview) {
        if (e.key === 'Escape') {
          e.preventDefault();
          lp.preview = null;
          return render();
        }
        if (e.key === 'Enter') {
          e.preventDefault();
          const pid = lp.preview;
          lp.preview = null;
          return pickLink(pid);
        }
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          const items = (lp.items || []).filter((x) => { const en = byId.get(x); return en && !isVid(en.f); });
          const idx = items.indexOf(lp.preview);
          if (items.length > 1 && idx >= 0) {
            const dir = e.key === 'ArrowRight' ? 1 : -1;
            lp.preview = items[(idx + dir + items.length) % items.length];
            render();
          }
          return;
        }
        return;
      }
      const openFolder = (sid) => {
        lp.browse = sid;
        lp.sel = 0;
        render();
        const i = document.getElementById('lpInput');
        if (i) i.focus();
      };
      if (e.key === 'Escape') {
        e.preventDefault();
        S.lp = null;
        render();
      } else if (e.key === 'Backspace' && e.target && e.target.id === 'lpInput' && !lp.q && lp.browse !== null) {
        e.preventDefault();
        lp.browse = null;
        lp.sel = 0;
        render();
        const i = document.getElementById('lpInput');
        if (i) i.focus();
      } else if (['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
        const grid = lp.mode === 'grid';
        if (!grid && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) return; // left and right move the text cursor in a list
        e.preventDefault();
        const n = (lp.items || []).length;
        if (n) {
          const step = e.key === 'ArrowDown' ? (grid ? 4 : 1) : e.key === 'ArrowUp' ? (grid ? -4 : -1) : e.key === 'ArrowRight' ? 1 : -1;
          lp.sel = Math.max(0, Math.min(n - 1, lp.sel + step));
          refreshLinkPick();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const id = (lp.items || [])[lp.sel];
        if (lp.mode === 'folders') {
          if (id !== undefined) openFolder(id);
        } else pickLink(id);
      }
      return;
    }
    if (S.jump) {
      if (e.key === 'Escape') {
        e.preventDefault();
        closeJump();
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const at = JUMP_PILLS.indexOf(S.jump.f || 'All');
        S.jump.f = JUMP_PILLS[(at + (e.shiftKey ? JUMP_PILLS.length - 1 : 1)) % JUMP_PILLS.length];
        S.jump.sel = 0;
        refreshJump();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const n = (S.jump.items || []).length;
        if (n) {
          S.jump.sel = S.jump.sel < 0 ? (e.key === 'ArrowDown' ? 0 : n - 1) : (S.jump.sel + (e.key === 'ArrowDown' ? 1 : n - 1)) % n;
          refreshJump();
        }
      } else if (e.key === 'Enter') {
        e.preventDefault();
        const items = S.jump.items || [];
        const allRow = items.findIndex((x) => x.all);
        pickJump(e.shiftKey && allRow >= 0 ? allRow : S.jump.sel);
      }
      return;
    }
    if (e.key === 'Escape' && S.view === 'notes' && !S.viewer && !S.keys && !S.ask && !S.picker) {
      goHome();
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'tbFind' && S.viewer) {
      // Enter puts the tag on the picture and empties the box, ready for the next tag
      e.preventDefault();
      e.stopPropagation();
      const q = (S.tbFind || e.target.value || '').trim().toLowerCase();
      if (!q || S.busy) return;
      const list = catsInView(S.tbFind || e.target.value);
      const hit = list.find((x) => x.c.name.toLowerCase() === q) || list.find((x) => String(x.n) === q) || list[0];
      if (!hit) return;
      S.tbFind = '';
      S.topicDrop = false;
      e.target.value = '';
      e.target.defaultValue = '';
      e.target.committedValue = '';
      Promise.resolve(applyTheme(hit.c.id, [S.viewer.ids[S.viewer.i]])).then(() => {
        const b = document.getElementById('tbFind');
        if (b) { b.value = ''; b.focus(); }
      });
      return;
    }
    if (e.key === 'Enter' && e.target && e.target.id === 'dtFind' && S.sel.size) {
      // Enter in Side tab puts the tag on selected items and empties the box
      e.preventDefault();
      e.stopPropagation();
      const q = (S.tabFind || e.target.value || '').trim().toLowerCase();
      if (!q || S.busy) return;
      const list = catsInView(S.tabFind || e.target.value);
      const hit = list.find((x) => x.c.name.toLowerCase() === q) || list.find((x) => String(x.n) === q) || list[0];
      if (!hit) return;
      S.tabFind = '';
      e.target.value = '';
      e.target.defaultValue = '';
      e.target.committedValue = '';
      Promise.resolve(applyTheme(hit.c.id, [...S.sel])).then(() => {
        const b = document.getElementById('dtFind');
        if (b) { b.value = ''; refreshDtabTags(document.getElementById('dtTags')); b.focus(); }
      });
      return;
    }
    if (e.key === 'Escape' && e.target && e.target.id === 'dtFind') {
      e.stopPropagation();
      if (S.tabFind || e.target.value) {
        S.tabFind = '';
        e.target.value = '';
        e.target.defaultValue = '';
        const box = document.getElementById('dtTags');
        if (box) refreshDtabTags(box);
      } else {
        e.target.blur();
      }
      return;
    }
    if (e.key === 'Escape' && e.target && e.target.id === 'tbFind') {
      // first Escape empties the find box, a second one closes the picture
      e.stopPropagation();
      e.target.blur();
      if (!S.tbFind) return;
      S.tbFind = '';
      return render();
    }
    if (e.key === 'Escape' && S.toolsOpen) {
      S.toolsOpen = false;
      return render();
    }
    if (e.key === 'Escape' && S.kpick) {
      S.kpick = false;
      return render();
    }
    const t = e.target;
    const typing = t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable);
    if (S.sessNote && e.key === 'Escape') {
      e.preventDefault();
      lockNotes();
      S.sessNote = null;
      render();
      return;
    }
    if (typing && (t.id === 'sessNoteBox' || t.id === 'sessNoteInline' || t.classList.contains('cnote'))) {
      if (e.key === 'Escape') {
        e.preventDefault();
        lockNotes();
        render();
      }
      return; // typing a note: no shortcuts
    }
    if (typing) {
      if (t.id === 'quickNoteInput') {
        if (e.key === 'Enter') {
          e.preventDefault();
          const txt = t.value.trim();
          const pl = document.querySelector('#vidslot #player');
          const fid = S.viewer ? S.viewer.ids[S.viewer.i] : null;
          const entry = fid ? byId.get(fid) : null;
          if (txt && entry) {
            const stamp = fmtTime(pl ? pl.currentTime || 0 : 0);
            const base = noteText(entry.f).replace(/\s+$/, '');
            const next = base ? `${base}\n${stamp} ${txt}` : `${stamp} ${txt}`;
            t.value = '';
            updateVideoNote(fid, next);
            if ((e.metaKey || e.ctrlKey) && pl && pl.paused) pl.play().catch(() => {});
            render();
          }
        } else if (e.key === 'Escape') t.blur();
        return;
      }
      if (t.id === 'vidProseBox') {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          t.blur();
          onVidProseInput(t);
          saveNote(Number(t.dataset.id));
        } else if (e.key === 'Escape') t.blur();
        return;
      }
      if (t.id === 'skipFrom' || t.id === 'skipTo' || t.id === 'skipLabel') {
        if (e.key === 'Escape') t.blur();
        return;
      }
      if (t.id === 'noteBox') {
      onNoteInput(t);
    } else if (t.id === 'pickerInput') {
        if (e.key === 'Escape') {
          S.picker = null;
          render();
        } else if (e.key === 'Enter') {
          const m = pickerMatches()[0];
          S.picker = null;
          render();
          if (m) applyTheme(m.c.id, keyTargets());
        }
        return;
      }
      if (t.id === 'noteBox') {
        if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
          e.preventDefault();
          t.blur();
          saveNote(Number(t.dataset.id));
          const pl = document.querySelector('#vidslot #player');
          if (pl && pl.paused) pl.play().catch(() => {});
          return;
        }
        if (e.key === 'Escape') t.blur();
        return;
      }
      if (t.classList.contains('vi-jedit')) {
        if (e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          renameJumpMark(Number(t.dataset.fid), Number(t.dataset.line), t.value);
          t.blur();
          render();
        } else if (e.key === 'Escape') {
          e.preventDefault();
          e.stopPropagation();
          t.blur();
          render();
        }
        return;
      }
      if (t.id === 'takeBox') {
        if (e.key === 'Escape' || e.key === 'Enter') {
          e.preventDefault();
          e.stopPropagation();
          t.blur();
          saveTake(Number(t.dataset.id));
        }
        return;
      }
      if (e.key === 'Enter') {
        if (t.id === 'newName') addTheme();
        else if (t.classList.contains('wordInput')) {
          addWordTo(Number(t.dataset.id), t.value);
        }
        else if (t.id === 'tokenInput') setupConnect();
        else if (t.classList.contains('rename')) t.blur();
      } else if (e.key === 'Escape') t.blur();
      return;
    }
    if (S.mode !== 'app') return;
    if (S.keys) {
      if (e.key === 'Escape' || e.key === '?') {
        e.preventDefault();
        S.keys = false;
        render();
      }
      return;
    }
    if (e.key === '?' && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      S.keys = true;
      render();
      return;
    }
    if (S.confirmUndo) {
      if (e.key === 'Enter') undoLast();
      else if (e.key === 'Escape') {
        S.confirmUndo = false;
        render();
      }
      e.preventDefault();
      return;
    }
    if (S.chartPeek) {
      if (e.key === 'Escape') {
        e.preventDefault();
        S.chartPeek = null;
        return render();
      }
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        e.preventDefault();
        return stepChartPeek(e.key === 'ArrowRight' ? 1 : -1);
      }
      return;
    }
    if (S.chartGrid) {
      if (e.key === 'Escape') {
        e.preventDefault();
        S.chartGrid = false;
        return render();
      }
      return;
    }
    if (S.viewer) {
      const v = S.viewer;
      const player = document.querySelector('#vidslot #player');
      if (player && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        e.preventDefault();
        const step = e.shiftKey ? 20 : 10;
        const d = player.duration || Infinity;
        S.pendingRangeVal = null;
        S.seekCommitted = false;
        player.currentTime = Math.min(d, Math.max(0, player.currentTime + (e.key === 'ArrowRight' ? step : -step)));
        return;
      }
      if (player && e.shiftKey && /^Digit[023]$/.test(e.code)) {
        e.preventDefault();
        const k = Number(e.code.slice(5));
        const map = { 0: 1, 2: 1.5, 3: 2 };
        setRate(map[k] || 1); // Shift+0 = 1× · Shift+2 = 1.5× · Shift+3 = 2×
        return;
      }
      if (player && (e.key === 's' || e.key === 'S') && !e.metaKey && !e.ctrlKey) {
        e.preventDefault();
        setRate(RATES[(RATES.indexOf(S.rate) + 1) % RATES.length]);
        return;
      }
      if (player && e.key === ' ') {
        e.preventDefault();
        if (player.paused) player.play().catch(() => {});
        else player.pause();
        return;
      }
      if (player && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const kl = e.key.toLowerCase();
        if (kl === 'x') { e.preventDefault(); return toggleSkipMark(player); }
        if (kl === 'a') { e.preventDefault(); return toggleABLoop(player, 'a'); }
        if (kl === 'b') { e.preventDefault(); return toggleABLoop(player, 'b'); }
        if (kl === 'n') { e.preventDefault(); return pauseToNote(player); }
        if (kl === 'l') { e.preventDefault(); return openLinkPick(); }
        if (kl === 'w') { e.preventDefault(); return toggleWatchedNow(Number(player.dataset.id)); }
        if (e.key === '[') { e.preventDefault(); return jumpNoteMark(player, -1); }
        if (e.key === ']') { e.preventDefault(); return jumpNoteMark(player, 1); }
        if ((e.key === ',' || e.key === '.') && player.paused) {
          e.preventDefault();
          player.currentTime = Math.max(0, Math.min(player.duration || Infinity, player.currentTime + (e.key === '.' ? 1 / 30 : -1 / 30)));
          syncVbar();
          return;
        }
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        askUndo();
        return;
      }
      if (e.key === 'Escape') {
        S.viewer = null;
        render();
      } else if (e.key === 'ArrowRight' && v.i < v.ids.length - 1) {
        v.i++;
        S.zoom = { s: 1, x: 0, y: 0 };
        render();
      } else if (e.key === 'ArrowLeft' && v.i > 0) {
        v.i--;
        S.zoom = { s: 1, x: 0, y: 0 };
        render();
      } else if (!player && (e.key === '+' || e.key === '=')) {
        zoomStep(1);
      } else if (!player && (e.key === '-' || e.key === '_')) {
        zoomStep(-1);
      } else if (!player && e.key === '0' && !keyBuf) {
        zoomTo(1);
      } else if (/^[0-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey) {
        onDigit(e.key);
      } else if (e.key === 'i' || e.key === 'I') {
        toggleStar([v.ids[v.i]]);
      } else if (e.key === 'q' || e.key === 'Q') {
        toggleAsk([v.ids[v.i]]);
      } else if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        openPicker();
      } else if (e.key === 'r' || e.key === 'R') copyPrevThemes();
      return;
    }
    if ((e.key === 'ArrowDown' || e.key === 'ArrowUp') && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey && S.view === 'session' && !S.picker && !S.kpick && !S.toolsOpen) {
      // in a session: Up / Down go to the previous / next session of the left list (the way it is shown)
      const items = [...document.querySelectorAll('.side .nav.sess[data-action="open-session"]')].filter((b) => b.offsetParent !== null);
      const at = items.findIndex((b) => b.classList.contains('on'));
      const next = items[at + (e.key === 'ArrowDown' ? 1 : -1)];
      if (at >= 0) e.preventDefault();
      if (next) {
        lockNotes();
        S.sessNote = null;
        openView('session', { sid: Number(next.dataset.id) });
        const cur = document.querySelector('.side .nav.sess.on');
        if (cur) cur.scrollIntoView({ block: 'nearest' });
      }
      return;
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z' && S.view === 'settings') {
      e.preventDefault();
      bagUndo();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      askUndo();
    } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'a') {
      e.preventDefault();
      S.sel = new Set(S.visibleIds);
      updateSelection();
    } else if (e.key === 'Escape') {
      S.sel = new Set();
      updateSelection();
    } else if (/^[0-9]$/.test(e.key) && !e.metaKey && !e.ctrlKey) {
      onDigit(e.key);
    } else if ((e.key === 'i' || e.key === 'I') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      toggleStar();
    } else if ((e.key === 'q' || e.key === 'Q') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      toggleAsk();
    } else if ((e.key === 't' || e.key === 'T') && !e.metaKey && !e.ctrlKey) {
      e.preventDefault();
      openPicker();
    } else if ((e.key === 'Enter' || e.key === ' ') && t && t.classList && t.classList.contains('card')) {
      e.preventDefault();
      if (e.key === 'Enter') openViewer(Number(t.dataset.id));
      else pick(Number(t.dataset.id), e);
    }
  });



  function updateVideoNote(fid, nextText) {
    if (!fid) return;
    delete S.proseDraft[fid]; // the note changed: the Notes box starts again from it
    S.noteDraft[fid] = nextText;
    const box = document.getElementById('noteBox');
    if (box && Number(box.dataset.id) === fid) box.value = nextText;
    saveNote(fid);
  }

  function toggleSkipMark(player) {
    if (!player) return;
    const t = Math.floor(player.currentTime || 0);
    if (S.skipStart === null) {
      S.skipStart = t;
      toast(`Skip Zone start: ${fmtTime(t)} — press X again at the end`);
      render();
      return;
    }
    const start = S.skipStart;
    S.skipStart = null;
    if (Math.abs(t - start) < 1) {
      toast('Skip Zone cancelled (start and end are the same)');
      return render();
    }
    const fid = Number(player.dataset.id);
    const entry = byId.get(fid);
    if (entry && window.SmarVideo) {
      const next = window.SmarVideo.appendSkipLine(noteText(entry.f), start, t, 'off-topic');
      updateVideoNote(fid, next);
    }
    toast(`Added Skip Zone ${fmtTime(Math.min(start, t))}–${fmtTime(Math.max(start, t))}`);
    render();
  }

  function toggleABLoop(player, which) {
    if (!player) return;
    const t = Math.max(0, player.currentTime || 0);
    if (which === 'a') {
      if (S.abLoop.a !== null && S.abLoop.b !== null) {
        S.abLoop = { a: null, b: null };
        toast('A–B loop cleared');
      } else {
        S.abLoop.a = t;
        if (S.abLoop.b !== null && S.abLoop.b <= t) S.abLoop.b = null;
        toast(`Loop A set at ${fmtTime(t)}`);
      }
    } else {
      if (S.abLoop.a === null) {
        toast('Set A first (press A)');
        return;
      }
      if (t <= S.abLoop.a + 0.5) {
        S.abLoop = { a: null, b: null };
        toast('A–B loop cleared');
      } else {
        S.abLoop.b = t;
        player.currentTime = S.abLoop.a;
        toast(`Looping ${fmtTime(S.abLoop.a)} – ${fmtTime(S.abLoop.b)}`);
      }
    }
    render();
  }

  function pauseToNote(player) {
    if (!player) return;
    if (!player.paused) player.pause();
    if (S.vidTab !== 'notes') {
      S.vidTab = 'notes';
      render();
    }
    const q = document.getElementById('quickNoteInput');
    if (q) { q.focus(); return; }
    const box = document.getElementById('noteBox');
    if (box) {
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
      insertAtCursor(box, fmtTime(player.currentTime || 0) + ' ');
    }
  }

  function jumpNoteMark(player, dir) {
    if (!player) return;
    const entry = byId.get(Number(player.dataset.id));
    if (!entry || !window.SmarVideo) return;
    const marks = timeMarks(noteText(entry.f));
    const target = window.SmarVideo.nextPrevMark(player.currentTime || 0, marks, dir);
    if (!target) {
      toast(dir > 0 ? 'No next timestamp note' : 'No previous timestamp note');
      return;
    }
    player.currentTime = target.t;
    syncVbar();
  }

  function toggleWatchedNow(vid) {
    const on = vidWatchedToggle(vid);
    syncWatchedBtn(vid);
    toast(on ? 'Marked watched ✓' : 'Unmarked watched');
  }

  function renameJumpMark(fid, lineIdx, newText) {
    const entry = byId.get(fid);
    if (!entry) return;
    const lines = noteText(entry.f).split('\n');
    const raw = lines[lineIdx];
    if (raw === undefined) return;
    const m = raw.match(/^(\s*(?:\d{1,2}:)?\d{1,2}:\d{2})(.*)$/);
    if (!m) return;
    const clean = String(newText || '').replace(/\r?\n/g, ' ').trim();
    const next = clean ? `${m[1]} ${clean}` : m[1];
    if (next === raw) return;
    lines[lineIdx] = next;
    updateVideoNote(fid, lines.join('\n'));
  }

  function openViewer(id) {
    S.zoom = { s: 1, x: 0, y: 0 };
    S.chartPeek = null;
    S.chartGrid = false;
    S.chartPin = null;
    S.stripOffset = 0;
    S.studioEdit = false;
    S.chartFilter = { cat: null, q: '' };
    S.skipStart = null;
    S.skipIgnoreEnd = null;
    S.skipToast = null;
    S.abLoop = { a: null, b: null };
    S.topicDrop = false;
    S.skipDraft = { from: '', to: '', label: '' };
    if (S.mini && S.mini.id !== id) S.mini = null;
    const ids = S.visibleIds.length ? S.visibleIds : [id];
    S.viewer = { ids: ids.slice(), i: Math.max(0, ids.indexOf(id)) };
    render();
  }

  function pick(id, e) {
    if (e.shiftKey && S.anchor !== null) {
      const a = S.visibleIds.indexOf(S.anchor);
      const b = S.visibleIds.indexOf(id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        for (let i = lo; i <= hi; i++) S.sel.add(S.visibleIds[i]);
      }
    } else if (sideTabStyle() !== 'off' && !e.metaKey && !e.ctrlKey) {
      // With the side tab a plain click selects just this picture; Cmd/Ctrl adds or removes, Shift selects a range.
      S.sel.clear();
      S.sel.add(id);
    } else if (S.sel.has(id)) S.sel.delete(id);
    else S.sel.add(id);
    S.anchor = id;
    updateSelection();
  }

  // Selection changes only touch the cards and the toolbar, so double-click keeps working.
  function updateSelection() {
    const wrap = document.getElementById('tbwrap');
    if (!wrap) return render();
    refreshDtab();
    root.querySelectorAll('.card').forEach((el) => {
      const on = S.sel.has(Number(el.dataset.id));
      el.classList.toggle('sel', on);
      const th = el.querySelector('.thumb');
      if (th) th.setAttribute('aria-checked', String(on));
    });
    wrap.outerHTML = renderToolbar();
  }

  async function addTheme() {
    const name = S.newName.trim();
    if (!name) {
      S.formError = 'Type a name first.';
      return render();
    }
    if (cats().some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      S.formError = '“' + name + '” already exists.';
      return render();
    }
    S.busy = true;
    render();
    try {
      S.snap = await api.createTheme(name, S.newColor);
      reindex();
      const c = S.snap.categories.find((x) => x.name === name);
      if (c) {
        setVis(c.id, true);
        if (!themeRandOn()) {
          const list = themeCats();
          const target = (S.newThemeCat && list.find((x) => x.id === S.newThemeCat))
            || list.find((x) => x.color.toLowerCase() === String(S.newColor || '').toLowerCase());
          if (target && !target.ids.includes(String(c.id))) {
            target.ids.push(String(c.id));
            saveThemeCats(list);
          }
        }
      }
      S.newName = '';
      const used = new Set(cats().map((c) => (c.color || '').toLowerCase()));
      S.newColor = PALETTE.find((c) => !used.has(c)) || PALETTE[(PALETTE.indexOf(S.newColor) + 1) % PALETTE.length];
      toast('Theme “' + name + '” added');
    } catch (err) {
      S.formError = err.message;
    }
    S.busy = false;
    render();
  }

  // Video keys, handled before the player's own (it would add its own jump on top): ← → = 10 s, ↑ ↓ = volume
  document.addEventListener(
    'keydown',
    (e) => {
      const player = S.viewer && document.querySelector('#vidslot #player');
      if (!player || e.metaKey || e.ctrlKey || e.altKey) return;
      const tg = e.target;
      if (tg && (/^(TEXTAREA|SELECT)$/.test(tg.tagName) || tg.isContentEditable || (tg.tagName === 'INPUT' && tg.type !== 'range'))) return;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
        e.preventDefault();
        e.stopImmediatePropagation();
        const step = e.shiftKey ? 20 : 10;
        const d = player.duration || Infinity;
        S.pendingRangeVal = null;
        S.seekCommitted = false;
        player.currentTime = Math.min(d, Math.max(0, player.currentTime + (e.key === 'ArrowRight' ? step : -step)));
      } else if (!e.shiftKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        e.preventDefault();
        e.stopImmediatePropagation();
        const up = e.key === 'ArrowUp';
        if (up && player.muted) player.muted = false;
        player.volume = Math.min(1, Math.max(0, Math.round((player.volume + (up ? 0.1 : -0.1)) * 10) / 10));
        try { localStorage.setItem('vidVolume', String(player.volume)); } catch (err) {}
        showVol(player);
      }
    },
    true
  );

  let vpd = null;
  let playTap = null;
  document.addEventListener('pointerdown', (e) => { vpd = { x: e.clientX, y: e.clientY }; }, true);
  document.addEventListener('input', (e) => {
    if (e.target && (e.target.id === 'viChartSearch' || e.target.id === 'chartGridSearch')) {
      S.chartFilter.q = e.target.value;
      return render();
    }
    if (e.target && e.target.id === 'tbFind') {
      S.tbFind = e.target.value;
      return render();
    }
    if (e.target && e.target.id === 'mgFind') {
      S.mgFind = e.target.value;
      return render();
    }
    if (e.target && e.target.id === 'skipFrom') { S.skipDraft.from = e.target.value; return; }
    if (e.target && e.target.id === 'skipTo') { S.skipDraft.to = e.target.value; return; }
    if (e.target && e.target.id === 'skipLabel') { S.skipDraft.label = e.target.value; return; }
    if (!e.target || e.target.id !== 'vseek') return;
    S.pendingRangeVal = Number(e.target.value);
    S.seekAt = Date.now();
    if (!S.seeking) {
      commitPendingSeek();
    }
    syncVbar();
  });
  document.addEventListener('change', (e) => {
    if (e.target && e.target.id === 'vseek') {
      const val = Number(e.target.value);
      const already = S.seekCommitted && S.pendingRangeVal === val;
      S.pendingRangeVal = val;
      S.seeking = false;
      if (!already) commitPendingSeek();
      e.target.blur();
      if (S.deferRender) {
        S.deferRender = false;
        render();
      } else {
        syncVbar();
      }
    }
    if (e.target && e.target.classList && e.target.classList.contains('vi-jedit')) {
      renameJumpMark(Number(e.target.dataset.fid), Number(e.target.dataset.line), e.target.value);
    }
  });
  document.addEventListener('click', async (e) => {
    const zb = e.target.closest && e.target.closest('#zoombox');
    const vp = zb && document.getElementById('player');
    if (vp && (!vpd || Math.hypot(e.clientX - vpd.x, e.clientY - vpd.y) < 5)) {
      // wait a moment: a second click means "zoom", not "play, pause"
      clearTimeout(playTap);
      playTap = setTimeout(() => {
        const pl = document.getElementById('player');
        if (!pl) return;
        if (pl.paused) pl.play().catch(() => {});
        else pl.pause();
      }, 220);
      return;
    }
    if (S.toolsOpen && !e.target.closest('.tools-pop, .tools-btn')) {
      S.toolsOpen = false; // click away closes the toolbar card
      if (!e.target.closest('[data-action]')) return render();
      render();
    }
    if (S.topicDrop && !e.target.closest('.vi-topic-drop-wrap')) {
      S.topicDrop = false;
      if (!e.target.closest('[data-action]')) return render();
      render();
    }
    if (S.pickColour && !e.target.closest('.col-pick, .col-sym')) {
      S.pickColour = null;
      if (!e.target.closest('[data-action]')) return render();
      render();
    }
    if (e.target && e.target.id === 'tbFind' && S.viewer && !S.topicDrop) {
      S.topicDrop = true;
      return render();
    }
    const el = e.target.closest('[data-action]');
    if (!el && e.target.closest('aside.side') && !e.target.closest('.side-foot, .tools-pop, .side-grip, input, select, textarea, label, a')) return goHome(); // free space on the left = start page
    if (!el && S.sel.size && sideTabStyle() !== 'off' && !S.viewer && e.target.closest('.main') && !e.target.closest('.card, .tbwrap, #tbwrap, button, input, select, textarea, label, a, .top, .group-head')) {
      // blank area of the grid = unselect and hide the side tab
      S.tabOpen = false;
      S.sel.clear();
      return updateSelection();
    }
    if (!el || el.disabled) return;
    const a = el.dataset.action;
    const id = el.dataset.id !== undefined ? Number(el.dataset.id) : null;
    switch (a) {
      case 'card':
        if (picInspOpen()) S.inspId = id;
        // picture = select / unselect; grey area around it = open
        if (e.target.closest('.thumb')) {
          if (sideTabStyle() !== 'off') S.tabOpen = true;
          return pick(id, e);
        }
        if (sideTabStyle() !== 'off' && S.sel.size) {
          S.tabOpen = false;
          S.sel.clear();
          updateSelection();
        }
        return openViewer(id);
      case 'view':
        e.stopPropagation();
        return openViewer(id);
      case 'gsync-toggle': {
        const on = el.checked;
        S.gsyncBusy = true;
        if (on && !(S.google || {}).canWrite) toast('Google opens in your browser — allow “files created by SmarTag”, then come back');
        try {
          S.gsync = await api.googleSync(on);
          toast(on ? 'Themes are now saved to Google Drive too' : 'Stopped saving to Google Drive (the file there stays)');
        } catch (err) {
          toast(err.message, true);
        }
        S.gsyncBusy = false;
        await loadGoogle();
        return render();
      }
      case 'gsync-now':
        S.gsync = await api.googleSyncNow();
        return render();
      case 'brain-fold':
        S.brainOpen = !S.brainOpen;
        return render();
      case 'set-stab':
        S.spell = null;
        if (el.dataset.tab === 'brain') S.brainOpen = true;
        try {
          localStorage.setItem('settingsTab', el.dataset.tab);
        } catch (err) {}
        if (S.view !== 'settings') openView('settings');
        else render();
        return;
      case 'home-mode':
        try {
          localStorage.setItem('homeMode', el.dataset.v);
        } catch (err) { /* ignore */ }
        return render();
      case 'home-tiles':
        try {
          localStorage.setItem('homeTiles', homeTiles() ? '0' : '1');
        } catch (err) {}
        return render();
      case 'grp-drop-folder': {
        const r = groupRules();
        const g = (r.groups || []).find((x) => String(x.id) === String(el.dataset.grp));
        if (g) g.rootIds = (g.rootIds || []).filter((x) => Number(x) !== Number(id));
        setGroupRules(r);
        return render();
      }
      case 'grp-add-folders': {
        let res;
        try {
          res = await api.addRootFromMac();
        } catch (err) {
          return toast(err.message, true);
        }
        if (!res) return;
        if (!res.added.length) return toast(res.failed.length ? `Not found in kDrive: ${res.failed.map((x) => x.path.split('/').pop()).join(', ')}` : 'No folder added', true);
        let r = groupRules();
        if (r.mode !== 'custom') r = { mode: 'custom', groups: window.SmarGroups.tensAsRules(S.snap.sessions) };
        const ids = res.added.map((f) => Number(f.id));
        const names = {};
        res.added.forEach((f) => (names[Number(f.id)] = String(f.path || f.name || '').split(' / ').pop()));
        let g = el.dataset.grp ? (r.groups || []).find((x) => String(x.id) === String(el.dataset.grp)) : null;
        if (g) {
          g.type = 'manual';
          g.rootIds = [...new Set([...(g.rootIds || []).map(Number), ...ids])];
          g.rootNames = Object.assign({}, g.rootNames, names);
        } else {
          const nid = Math.max(0, ...(r.groups || []).map((x) => Number(x.id) || 0)) + 1;
          const nm = String(res.added[0].path || res.added[0].name || 'New folders').split(' / ').pop();
          g = { id: nid, name: res.added.length > 1 ? nm + ' …' : nm, type: 'manual', ids: [], rootIds: ids, rootNames: names };
          r.groups = [g, ...(r.groups || [])]; // on top, so it wins over the number groups
        }
        setGroupRules(r);
        toast(`${plural(ids.length, 'folder')} in group “${g.name}”` + (res.failed.length ? ` · ${res.failed.length} not found in kDrive` : ''), res.failed.length > 0);
        return reloadAfterSource();
      }
      case 'keys-open':
        S.keys = true;
        return render();
      case 'keys-close':
        S.keys = false;
        return render();
      case 'gh-open-session': {
        lockNotes();
        S.sessNote = null;
        const cEl = document.getElementById('content');
        const lbl = S.view === 'theme'
          ? (S.tids || []).map((tid) => (cat(tid) || {}).name).filter(Boolean).join(' + ') || 'theme'
          : S.view === 'star' ? '★ Important'
          : S.view === 'ask' ? '? Questions'
          : S.view === 'untagged' ? 'Untagged'
          : S.view === 'notes' ? `Notes${S.noteQ ? ': ' + S.noteQ : ''}`
          : 'search';
        S.searchBack = {
          view: S.view,
          tids: (S.tids || []).slice(),
          only: S.view === 'theme' ? onlyOf(S) : {},
          noteQ: S.noteQ || '',
          noteKind: S.noteKind || 'all',
          q: S.q || '',
          label: S.view === 'theme' ? onlyNames(S).concat(lbl).join(' + ') : lbl,
          scroll: cEl ? cEl.scrollTop : 0,
        };
        return openView('session', { sid: id, _keepSearchBack: true });
      }
      case 'search-back': {
        const b = S.searchBack;
        if (!b) return;
        S.searchBack = null;
        openView(b.view, Object.assign({ tids: b.tids, noteQ: b.noteQ, noteKind: b.noteKind, q: b.q }, onlyOf(b.only || {})));
        setTimeout(() => {
          const cEl = document.getElementById('content');
          if (cEl && b.scroll) cEl.scrollTop = b.scroll;
        }, 0);
        return;
      }
      case 'open-session':
        lockNotes();
        flushSumSave();
        S.sessNote = null;
        S.sessTab = 'grid';
        S.sumEdit = false;
        S.sumPinOpen = false;
        return openView('session', { sid: id });
      case 'open-session-summary':
        lockNotes();
        flushSumSave();
        S.sessNote = null;
        S.sessTab = 'summary';
        S.sumEdit = false;
        S.sumPinOpen = false;
        return openView('session', { sid: id });
      case 'sess-tab':
        flushSumSave();
        S.sessTab = el.dataset.tab === 'summary' ? 'summary' : 'grid';
        if (el.dataset.size) {
          try { localStorage.setItem('picLayout', el.dataset.size); } catch (e) {}
        }
        S.scPin = null;
        S.sumPinOpen = false;
        if (S.sessTab === 'grid') S.sumEdit = false;
        return render();
      case 'sum-edit-toggle':
        if (S.sumEdit) flushSumSave();
        S.sumEdit = !S.sumEdit;
        return render();
      case 'sum-draft': {
        const s = session(S.sid);
        if (!s) return;
        const draft = buildSummaryDraft(s);
        S.sumDraft[s.id] = draft;
        S.sumEdit = true;
        saveSumNow(s.id);
        toast('Draft created from tags, stars & takeaways');
        return render();
      }
      case 's2-view':
        flushSumSave();
        S.s2view = ['board', 'poster', 'story'].includes(el.dataset.v) ? el.dataset.v : 'board';
        S.scPin = null;
        return render();
      case 's2-poster-fill': {
        const s = session(S.sid);
        if (!s) return;
        const list = (S.snap.files[s.id] || []).filter((f) => !isVid(f));
        const takes = (list.some((f) => f.star && (f.take || '').trim()) ? list.filter((f) => f.star) : list).map((f) => (f.take || '').trim()).filter(Boolean).slice(0, 5);
        const first = (sumFieldPlainText(sessSummaryObj(s).main).split('\n').find((l) => l.trim()) || (s.note || '').split('\n')[0] || '').trim();
        await changePoster(s.id, (p) => {
          if (!p.headline.trim() && first) p.headline = first.slice(0, 300);
          if (!p.remember.trim() && takes.length) p.remember = takes.map((t) => '• ' + t).join('\n');
        }, true);
        return render();
      }
      case 's2-print': {
        const root = document.documentElement;
        root.classList.add('s2print');
        const off = () => root.classList.remove('s2print');
        window.addEventListener('afterprint', off, { once: true });
        setTimeout(off, 60000);
        window.print();
        return;
      }
      case 'sc-add': {
        const sid = S.sid;
        const cid = Math.random().toString(36).slice(2, 10);
        await changeCards(sid, (cards) => cards.push({ id: cid, title: '', text: '', pins: [] }), true);
        render();
        const t = document.querySelector(`.sc-title[data-cid="${cid}"]`);
        if (t) t.focus();
        return;
      }
      case 'sc-del':
        await changeCards(S.sid, (cards) => {
          const i = cards.findIndex((c) => String(c.id) === String(el.dataset.cid));
          if (i >= 0) cards.splice(i, 1);
        }, true);
        return render();
      case 'sc-pin-open':
        S.scPin = el.dataset.cid;
        return render();
      case 'sc-pin-close':
        S.scPin = null;
        return render();
      case 'sc-pin-bg':
        if (e.target !== el) return;
        S.scPin = null;
        return render();
      case 'sc-pin-toggle':
        await changeCards(S.sid, (cards) => {
          const c = cards.find((x) => String(x.id) === String(el.dataset.cid));
          if (!c) return;
          const i = c.pins.indexOf(id);
          if (i >= 0) c.pins.splice(i, 1);
          else c.pins.push(id);
        }, true);
        return render();
      case 'sum-pin-open':
        S.sumPinOpen = !S.sumPinOpen;
        if (S.sumPinOpen) S.sumVidOpen = false;
        return render();
      case 'sum-pin-bg':
        if (e.target !== el) return;
        S.sumPinOpen = false;
        return render();
      case 'sum-vid-open':
        S.sumVidOpen = !S.sumVidOpen;
        if (S.sumVidOpen) { S.sumPinOpen = false; S.sumVidQ = ''; }
        return render();
      case 'sum-vid-bg':
        if (e.target !== el) return;
        S.sumVidOpen = false;
        return render();
      case 'sum-vid-pick': {
        const s = session(S.sid);
        if (!s) return;
        const sum = Object.assign({}, sessSummaryObj(s));
        sum.videoId = id;
        sum.updatedAt = new Date().toISOString();
        S.sumDraft[s.id] = sum;
        S.sumVidOpen = false;
        saveSumNow(s.id);
        return render();
      }
      case 'sum-vid-clear': {
        const s = session(S.sid);
        if (!s) return;
        const sum = Object.assign({}, sessSummaryObj(s));
        sum.videoId = null;
        sum.updatedAt = new Date().toISOString();
        S.sumDraft[s.id] = sum;
        saveSumNow(s.id);
        return render();
      }
      case 'sum-pin-toggle': {
        const s = session(S.sid);
        if (!s) return;
        const sum = Object.assign({}, sessSummaryObj(s));
        const pins = new Set((sum.pins || []).map(Number));
        if (pins.has(id)) pins.delete(id); else pins.add(id);
        sum.pins = [...pins];
        sum.updatedAt = new Date().toISOString();
        S.sumDraft[s.id] = sum;
        saveSumNow(s.id);
        return render();
      }
      case 'sum-fmt': {
        const kind = el.dataset.fmt;
        const active = document.activeElement;
        const ed = (active && active.classList && active.classList.contains('sum-ed'))
          ? active
          : document.querySelector(`.sum-ed[data-field="${S.sumFocusField || 'main'}"]`);
        if (!ed) return;
        ed.focus();
        if (kind === 'b') document.execCommand('bold', false, null);
        else if (kind === 'i') document.execCommand('italic', false, null);
        else if (kind === 'li') document.execCommand('insertUnorderedList', false, null);
        onSumFieldInput(ed);
        return;
      }
      case 'sum-print': {
        const s = session(S.sid);
        if (s) printSummary(s);
        return;
      }
      case 'sum-chk-toggle': {
        const s = session(S.sid);
        if (!s) return;
        const idx = Number(el.dataset.idx);
        const sum = Object.assign({}, sessSummaryObj(s));
        // formatted text has no plain lines: it is turned into lines first
        const lines = sumFieldPlainText(sum.practice || '').split('\n');
        if (idx >= 0 && idx < lines.length) {
          const ln = lines[idx];
          if (/^\s*☑\s*/.test(ln)) lines[idx] = ln.replace(/^(\s*)☑\s*/, '$1☐ ');
          else if (/^\s*☐\s*/.test(ln)) lines[idx] = ln.replace(/^(\s*)☐\s*/, '$1☑ ');
          else if (/^\s*[-*]?\s*\[x\]\s*/i.test(ln)) lines[idx] = ln.replace(/^(\s*[-*]?\s*)\[x\]\s*/i, '$1☐ ');
          else if (/^\s*[-*]?\s*\[\s\]\s*/.test(ln)) lines[idx] = ln.replace(/^(\s*[-*]?\s*)\[\s\]\s*/, '$1☑ ');
          sum.practice = lines.join('\n');
          sum.updatedAt = new Date().toISOString();
          S.sumDraft[s.id] = sum;
          saveSumNow(s.id);
        }
        return render();
      }
      case 'sum-chk-add': {
        const s = session(S.sid);
        const inp = document.getElementById('sumNewChk');
        if (!s || !inp || !inp.value.trim()) return;
        const sum = Object.assign({}, sessSummaryObj(s));
        const cur = sumFieldPlainText(sum.practice || '').trim();
        sum.practice = (cur ? cur + '\n' : '') + '☐ ' + inp.value.trim();
        sum.updatedAt = new Date().toISOString();
        S.sumDraft[s.id] = sum;
        saveSumNow(s.id);
        inp.value = '';
        return render();
      }
      case 'open-theme':
        return openView('theme', { tids: [id] });
      case 'open-untagged':
        return openView('untagged');
      case 'open-star':
        return openView('star');
      case 'open-ask':
        return openView('ask');
      case 'set-skin': {
        const next = el.dataset.skin;
        if (SKINS.some((s) => s.id === next)) {
          try { localStorage.setItem('skin', next); } catch (err) { /* ignore */ }
        }
        applySkin();
        return render();
      }
      case 'set-look': {
        const map = { dark: 'classic-charcoal', light: 'nordic-slate', paper: 'classic-paper' };
        const next = map[el.dataset.look] || 'classic-charcoal';
        try {
          localStorage.setItem('skin', next);
          localStorage.setItem('look', el.dataset.look);
        } catch (err) { /* ignore */ }
        applySkin();
        return render();
      }
      case 'mg-side':
        try { localStorage.setItem('smartag.mgSide', mgSideHidden() ? 'on' : 'off'); } catch (e2) { /* ignore */ }
        return render();
      case 'mgfind-clear':
        S.mgFind = '';
        render();
        { const b = document.getElementById('mgFind'); if (b) b.focus(); }
        return;
      case 'tbfind-clear':
        S.tbFind = '';
        render();
        { const b = document.getElementById('tbFind'); if (b) b.focus(); }
        return;
      case 'toggle-manage': {
        if (S.view === 'manage') {
          const prev = S.beforeManage || { view: 'home', extra: {} };
          S.beforeManage = null;
          return openView(prev.view, prev.extra);
        }
        S.beforeManage = {
          view: S.view,
          extra: { sid: S.sid, tids: (S.tids || []).slice(), q: S.q, onlyStar: S.onlyStar, onlyAsk: S.onlyAsk, onlyNote: S.onlyNote },
        };
        const used = new Set(cats().map((c) => (c.color || '').toLowerCase()));
        return openView('manage', { formError: '', newColor: PALETTE.find((c) => !used.has(c)) || S.newColor });
      }
      case 'toggle-tools':
        S.toolsOpen = !S.toolsOpen;
        return render();
      case 'res-size':
        try {
          localStorage.setItem('picLayout', el.dataset.size);
        } catch (err) { /* ignore */ }
        return render();
      case 'only-star':
        S.onlyStar = !S.onlyStar;
        return render();
      case 'only-ask':
        S.onlyAsk = !S.onlyAsk;
        return render();
      case 'ask-toggle':
        return toggleAsk(el.dataset.id ? [Number(el.dataset.id)] : undefined);
      case 'star-toggle':
        return toggleStar(el.dataset.id ? [Number(el.dataset.id)] : undefined);
      case 'open-manage': {
        const used = new Set(cats().map((c) => (c.color || '').toLowerCase()));
        return openView('manage', { formError: '', newColor: PALETTE.find((c) => !used.has(c)) || S.newColor });
      }
      case 'noop':
        return;
      case 'open-settings':
        openView('settings');
        S.cache = await api.cacheInfo().catch(() => null);
        S.auto = await api.autoBackupGet().catch(() => null);
        S.reco = null;
        await loadGoogle();
        return render();
      case 'apply':
        return applyTheme(id, [...S.sel]);
      case 'chip-theme':
        if (S.sel.size) return applyTheme(id, [...S.sel]);
        if (S.view === 'session') {
          const cur = S.sessTids || [];
          S.sessTids = cur.includes(id) ? cur.filter((x) => x !== id) : cur.concat([id]);
          return render();
        }
        return openView('theme', { tids: [id] });
      case 'sess-tids-clear':
        S.sessTids = [];
        return render();
      case 'open-picker':
        return openPicker();
      case 'select-all':
        S.sel = new Set(S.visibleIds);
        return updateSelection();
      case 'clear-sel':
        S.sel = new Set();
        return updateSelection();
      case 'refresh':
        return refresh(false);
      case 'refresh-full':
        return refresh(true);
      case 'new-color':
        S.newThemeCat = null;
        S.newColor = el.dataset.color;
        return render();
      case 'new-theme-cat': {
        const tc = themeCats().find((x) => x.id === el.dataset.id);
        if (tc) {
          S.newThemeCat = tc.id;
          S.newColor = tc.color;
        }
        return render();
      }
      case 'add-theme':
        return addTheme();
      case 'tcat-layout':
        try { localStorage.setItem('smartag.themeCatLayout', el.dataset.v); } catch (e) { /* ignore */ }
        return render();
      case 'tcat-rand-toggle':
        try { localStorage.setItem('smartag.themeRand', el.checked ? '1' : '0'); } catch (e) { /* ignore */ }
        return render();
      case 'tcat-rand-shuffle':
        try { localStorage.setItem('smartag.themeRandSeed', String(themeRandSeed() + 1)); } catch (e) { /* ignore */ }
        return render();
      case 'tcat-new-col':
        S.newCatColor = el.dataset.color;
        return render();
      case 'tcat-add': {
        const nm = (S.newCatName || '').trim();
        if (!nm) return toast('Enter a category name', true);
        const list = themeCats();
        list.push({ id: 'tc-' + Date.now().toString(36), name: nm, sub: '', color: isHex(S.newCatColor) ? S.newCatColor : '#e8b94a', ids: [] });
        saveThemeCats(list);
        S.newCatName = '';
        return render();
      }
      case 'tcat-del': {
        const list = themeCats().filter((x) => x.id !== el.dataset.id);
        saveThemeCats(list);
        if (S.tcatPickCol === el.dataset.id) S.tcatPickCol = null;
        return render();
      }
      case 'tcat-col-open':
        S.tcatPickCol = S.tcatPickCol === el.dataset.id ? null : el.dataset.id;
        return render();
      case 'tcat-col-set':
        return recolorThemeCat(el.dataset.id, el.dataset.color);
      case 'reco-check':
      case 'reco-apply': {
        S.recoBusy = true;
        render();
        try {
          const x = await api.reconnectTags(a === 'reco-apply');
          S.snap = x.snap;
          reindex();
          S.reco = Object.assign(x.report, { applied: a === 'reco-apply' });
        } catch (err) {
          toast(err.message, true);
        }
        S.recoBusy = false;
        return render();
      }
      case 'auto-choose':
        S.auto = await api.autoBackupChoose();
        return render();
      case 'auto-off':
        S.auto = await api.autoBackupOff();
        return render();
      case 'pick-color':
        S.pickFor = S.pickFor === id ? null : id;
        return render();
      case 'set-color': {
        const c = cat(id);
        if (!c) return;
        S.pickFor = null;
        try {
          S.snap = await api.updateTheme(id, c.name, el.dataset.color);
          reindex();
        } catch (err) {
          toast('Color change failed: ' + err.message, true);
        }
        return render();
      }
      case 'toggle-vis': {
        const c = cat(id);
        if (!c) return;
        setVis(id, !isVisible(c));
        return render();
      }
      case 'hide-color':
      case 'show-color':
      case 'add-color': {
        const pal = JSON.parse(JSON.stringify((S.snap && S.snap.palette) || { custom: [], hidden: [] }));
        let color = (el.dataset.color || '').toLowerCase();
        S.palOpen = true;
        S.palErr = '';
        if (a === 'hide-color') {
          if (activePalette().length <= 1) {
            S.palErr = 'Keep at least one colour.';
            return render();
          }
          pal.hidden.push(color);
          if (S.newColor && S.newColor.toLowerCase() === color) S.newColor = activePalette().find((c) => c.toLowerCase() !== color);
        } else if (a === 'show-color') {
          pal.hidden = pal.hidden.filter((c) => c.toLowerCase() !== color);
        } else {
          const raw = ((document.getElementById('palHex') || {}).value || '').trim();
          const m = /^#?([0-9a-f]{6})$/i.exec(raw);
          if (!m) {
            S.palErr = 'Use a colour code like #d4a017.';
            return render();
          }
          color = '#' + m[1].toLowerCase();
          pal.hidden = pal.hidden.filter((c) => c.toLowerCase() !== color);
          if (!PALETTE.includes(color) && !pal.custom.includes(color)) pal.custom.push(color);
          S.palNew = color;
          S.newColor = color;
        }
        try {
          S.snap = await api.setPalette(pal.custom, pal.hidden);
          reindex();
        } catch (err) {
          toast('Could not save colours: ' + err.message, true);
        }
        return render();
      }
      case 'delete-ask':
        S.confirmDel = id;
        return render();
      case 'delete-no':
        S.confirmDel = null;
        return render();
      case 'delete-yes':
        S.confirmDel = null;
        S.busy = true;
        render();
        try {
          S.snap = await api.deleteTheme(id);
          reindex();
          S.tids = S.tids.filter((t) => t !== id);
          toast('Theme deleted');
        } catch (err) {
          toast('Delete failed: ' + err.message, true);
        }
        S.busy = false;
        return render();
      case 'fold-themes':
        try {
          localStorage.setItem('themesFolded', themesFolded() ? '0' : '1');
        } catch (err) {
          /* no memory for it: this time only */
        }
        return render();
      case 'tree-build': {
        setLibTree(window.SmarGroups.treeFromSessions(S.snap.sessions));
        toast('Groups built from your folders');
        return render();
      }
      case 'tree-off':
        return askThen({
          title: 'Use rules instead of your folder shape?',
          body: 'The groups you made here are forgotten. Your pictures, tags and notes are not touched, and you can press “Use my folder structure” again at any time.',
          yes: 'Use rules',
          run: async () => {
            setLibTree(null);
            return render();
          },
        });
      case 'tree-add': {
        const t = libTreeRaw() || [];
        t.push({ id: 'n' + Date.now(), name: 'New group', kids: [], sessions: [] });
        setLibTree(t);
        return render();
      }
      case 'tree-add-sub': {
        const t = libTreeRaw() || [];
        window.SmarGroups.walkTree(t, (n) => {
          if (n.id === el.dataset.gid) n.kids.push({ id: 'n' + Date.now(), name: 'New group', kids: [], sessions: [] });
        });
        setLibTree(t);
        return render();
      }
      case 'tree-del': {
        const t = libTreeRaw() || [];
        const drop = (list) => list.filter((n) => n.id !== el.dataset.gid).map((n) => Object.assign(n, { kids: drop(n.kids) }));
        setLibTree(drop(t));
        toast('Group removed — its sessions are under “Not in a group”');
        return render();
      }
      case 'toggle-alltags':
        try {
          localStorage.setItem('tagsAll', allTagsOpen() ? '0' : '1');
        } catch (err) {
          /* ignore */
        }
        render();
        break;
      case 'set-layout':
        // picking a layout while the themes are folded opens them again
        try {
          localStorage.setItem('themesFolded', '0');
        } catch (err) {
          /* ignore */
        }
        try {
          localStorage.setItem('themeLayout', el.dataset.layout);
        } catch (err) {
          /* ignore */
        }
        return render();
      case 'export-report': {
        try {
          const f = await api.exportReport(el.dataset.format);
          if (f) toast('Saved: ' + f);
        } catch (err) {
          toast('Export failed: ' + err.message, true);
        }
        return;
      }
      case 'g-save-client': {
        const id0 = document.getElementById('gClientId');
        const sec = document.getElementById('gClientSecret');
        try {
          await api.googleSetClient(id0 ? id0.value : '', sec ? sec.value : '');
          await loadGoogle();
          toast('Saved — now sign in with Google');
        } catch (err) {
          toast(err.message, true);
        }
        return render();
      }
      case 'g-login':
        toast('Your browser opens — sign in and allow SmarTag to view your files (read-only)');
        try {
          const me = await api.googleLogin();
          toast('Signed in to Google as ' + (me.email || ''));
        } catch (err) {
          toast(err.message, true);
        }
        await loadGoogle();
        return render();
      case 'g-logout':
        await api.googleLogout();
        await loadGoogle();
        return render();
      case 'g-forget':
        await api.googleForget();
        await loadGoogle();
        return render();
      case 'gp-enter':
        S.gpick.crumbs.push({ id: el.dataset.gid, name: el.dataset.name });
        return gpBrowse();
      case 'gp-crumb':
        S.gpick.crumbs = S.gpick.crumbs.slice(0, Number(el.dataset.i) + 1);
        return gpBrowse();
      case 'gp-cancel':
        S.gpick = null;
        return render();
      case 'gp-use': {
        const here = S.gpick.crumbs[S.gpick.crumbs.length - 1];
        const gPath = S.gpick.crumbs.map((c) => c.name).join(' / ');
        try {
          await api.addGRoot(here.id, gPath);
          toast('Google Drive folder added');
        } catch (err) {
          toast(err.message, true);
        }
        S.gpick = null;
        return reloadAfterSource();
      }
      case 'grp-edit-tens':
        setGroupRules({ mode: 'custom', groups: window.SmarGroups.tensAsRules(S.snap.sessions) });
        return render();
      case 'grp-per-folder':
        setGroupRules({ mode: 'custom', groups: window.SmarGroups.perFolder(S.snap.roots || []) });
        return render();
      case 'grp-auto':
        setGroupRules({ mode: 'auto10' });
        S.pickGroup = null;
        return render();
      case 'grp-add': {
        let r = groupRules();
        if (r.mode !== 'custom') r = { mode: 'custom', groups: window.SmarGroups.tensAsRules(S.snap.sessions) };
        const last = r.groups.filter((g) => g.type === 'range').pop();
        const from = last ? Number(last.to) + 1 : 1;
        r.groups.push({ id: Date.now(), name: 'New group', type: 'range', from, to: from + 9 });
        setGroupRules(r);
        return render();
      }
      case 'grp-del': {
        const r = groupRules();
        r.groups = (r.groups || []).filter((g) => String(g.id) !== el.dataset.grp);
        setGroupRules(r);
        return render();
      }
      case 'grp-move': {
        const r = groupRules();
        const i = r.groups.findIndex((g) => String(g.id) === el.dataset.grp);
        const j = i + Number(el.dataset.dir);
        if (i >= 0 && j >= 0 && j < r.groups.length) [r.groups[i], r.groups[j]] = [r.groups[j], r.groups[i]];
        setGroupRules(r);
        return render();
      }
      case 'grp-pick':
        S.pickGroup = S.pickGroup === Number(el.dataset.grp) ? null : Number(el.dataset.grp);
        return render();
      case 'snote-close':
        lockNotes();
        S.sessNote = null;
        return render();
      case 'note-lock':
        return toggleNoteLock(el.dataset.key);
      case 'cat-note-edit':
        try {
          localStorage.setItem('settingsTab', 'tags');
          localStorage.setItem('panel:cats', '1');
        } catch (err) {}
        return openView('settings');
      case 'bag-new': {
        const b = bagsRaw().slice();
        const nid = 'b' + Date.now();
        b.push({ id: nid, name: 'New bag', kids: [], sessions: [] });
        setBags(b);
        return nameBag(nid);
      }
      case 'bag-new-inside': {
        const b = bagsRaw();
        const nid = 'b' + Date.now();
        window.SmarGroups.walkTree(b, (n) => {
          if (String(n.id) === String(el.dataset.id)) n.kids.push({ id: nid, name: 'New bag', kids: [], sessions: [] });
        });
        setBags(b);
        return nameBag(nid);
      }
      case 'bag-save-tpl':
        try {
          const f = await api.saveBags(JSON.stringify(bagTemplate(), null, 2));
          if (f) toast('Template saved: ' + f);
        } catch (err) {
          toast('Could not save the template: ' + err.message, true);
        }
        return;
      case 'bag-load-tpl': {
        let r;
        try {
          const text = await api.loadBags();
          if (!text) return;
          r = readBagTemplate(text);
        } catch (err) {
          return toast(err.message, true);
        }
        const find = folderFinder();
        const found = r.paths.slice(0, r.inBags).filter((p) => find(p) !== null).length;
        return askThen({
          title: 'Use this template?',
          body: `Bags: <b>${r.bags.map((n) => esc(n.name)).join(', ') || 'none'}</b><br>${found} of ${plural(r.inBags, 'folder')} found in this drive.${found < r.inBags ? ' The others wait and appear as soon as they are there.' : ''}<br>Your bags, lines and colours of now are replaced. ⌘Z brings them back.`,
          yes: 'Use it',
          run: async () => {
            useBagTemplate(r);
            toast('Template loaded');
            return render();
          },
        });
      }
      case 'bag-sort': {
        const b = bagsRaw();
        window.SmarGroups.walkTree(b, (n) => {
          if (String(n.id) === String(el.dataset.id)) delete n.manual;
        });
        setBags(b);
        return render();
      }
      case 'bag-own-last': {
        const b = bagsRaw();
        window.SmarGroups.walkTree(b, (n) => {
          if (String(n.id) === String(el.dataset.id)) n.ownLast = !n.ownLast;
        });
        setBags(b);
        return render();
      }
      case 'bag-new-line': {
        const b = bagsRaw();
        const nid = 'l' + Date.now();
        window.SmarGroups.walkTree(b, (n) => {
          if (String(n.id) === String(el.dataset.id)) n.kids.push({ id: nid, name: '', line: true, kids: [], sessions: [] });
        });
        setBags(b);
        return nameBag(nid);
      }
      case 'bag-del': {
        const id = String(el.dataset.id);
        const G = window.SmarGroups;
        const old = bagsRaw();
        // the bag (or line) that holds it, so a line can leave its folders behind
        const parentOf = (list, want) => {
          for (const n of list || []) {
            if ((n.kids || []).some((k) => String(k.id) === want)) return n;
            const d = parentOf(n.kids, want);
            if (d) return d;
          }
          return null;
        };
        let gone = null;
        G.walkTree(old, (n) => {
          if (String(n.id) === id) gone = n;
        });
        if (!gone) return;
        const host = gone.line ? parentOf(old, id) : null;
        const keep = host ? G.treeSessions(gone) : [];
        const drop = (list) => list.filter((n) => String(n.id) !== id).map((n) => Object.assign({}, n, { kids: drop(n.kids) }));
        const after = drop(old);
        if (keep.length) G.walkTree(after, (n) => {
          if (String(n.id) === String(host.id)) n.sessions.push(...keep);
        });
        setBags(after);
        toast(gone.line ? 'Line removed — its folders stay in the bag' : 'Bag removed — its folders are free again');
        return render();
      }
      case 'bag-undo':
        return bagUndo();
      case 'colour-open':
        S.pickColour = S.pickColour === el.dataset.key ? null : el.dataset.key;
        return render();
      case 'colour-set':
        setPickedColor(el.dataset.key, el.dataset.c);
        S.pickColour = null;
        return render();
      case 'bag-fold':
        {
          const id = String(el.dataset.id);
          const list = shutBags();
          setShutBags(list.indexOf(id) >= 0 ? list.filter((x) => x !== id) : list.concat([id]));
        }
        return render();
      case 'bag-build':
        return askThen({
          title: 'Build bags from your folders?',
          body: 'One bag per level, with a bag inside for each folder of that level, filled with your folders. Bags you made yourself are replaced. Nothing in kDrive changes, and no tag is touched.',
          yes: 'Build them',
          run: async () => {
            const t = window.SmarGroups.treeFromSessions(S.snap.sessions);
            const toBag = (n, i) => ({ id: 'b' + Date.now() + '-' + i + '-' + Math.random().toString(36).slice(2, 6), name: n.name, kids: n.kids.map(toBag), sessions: n.sessions.slice() });
            setBags(t.map(toBag));
            toast('Bags built from your folders');
            return render();
          },
        });
      case 'cat-fold':
        S.shutBag = S.shutBag === el.dataset.cat ? null : el.dataset.cat;
        return render();
      case 'cat-open-root':
        S.openRoot = S.openRoot === el.dataset.id ? null : el.dataset.id;
        return render();
      case 'cat-add': {
        const c = categoriesList();
        const nid = Math.max(0, ...c.map((x) => Number(x.id) || 0)) + 1;
        c.push({ id: nid, name: 'Sessions ' + nid, rootIds: [], sessIds: [] });
        setCategories(c);
        return render();
      }
      case 'cat-del': {
        setCategories(categoriesList().filter((x) => String(x.id) !== el.dataset.cat));
        toast('Category removed — its folders stay in SmarTag');
        return render();
      }
      case 'cat-move': {
        const c = categoriesList();
        const i = c.findIndex((x) => String(x.id) === el.dataset.cat);
        const j = i + Number(el.dataset.dir);
        if (i >= 0 && j >= 0 && j < c.length) [c[i], c[j]] = [c[j], c[i]];
        setCategories(c);
        return render();
      }
      case 'cat-pick':
        S.pickCat = S.pickCat === Number(el.dataset.cat) ? null : Number(el.dataset.cat);
        return render();
      case 'cat-drop': {
        const c = categoriesList();
        const x = c.find((k) => String(k.id) === el.dataset.cat);
        if (x) x.rootIds = (x.rootIds || []).filter((r) => Number(r) !== Number(id));
        setCategories(c);
        return render();
      }
      case 'cat-add-mac': {
        let res;
        try {
          res = await api.addRootFromMac();
        } catch (err) {
          return toast(err.message, true);
        }
        if (!res) return;
        if (!res.added.length) return toast(res.failed.length ? `Not found in kDrive: ${res.failed.map((x) => x.path.split('/').pop()).join(', ')}` : 'No folder added', true);
        const c = categoriesList();
        const ids = res.added.map((f) => Number(f.id));
        c.forEach((k) => (k.rootIds = (k.rootIds || []).filter((r) => ids.indexOf(Number(r)) < 0))); // a folder is in one category only
        const x = c.find((k) => String(k.id) === el.dataset.cat);
        if (x) {
          x.rootIds = [...(x.rootIds || []), ...ids];
          x.rootNames = Object.assign({}, x.rootNames);
          res.added.forEach((f) => (x.rootNames[Number(f.id)] = String(f.path || f.name || '').split(' / ').pop()));
        }
        setCategories(c);
        toast(`${plural(ids.length, 'folder')} in “${x ? x.name : ''}”` + (res.failed.length ? ` · ${res.failed.length} not found in kDrive` : ''), res.failed.length > 0);
        return reloadAfterSource();
      }
      case 'toggle-cat': {
        const m = groupOpenMap();
        m['cat:' + el.dataset.id] = !catIsOpen({ id: el.dataset.id });
        try {
          localStorage.setItem('groupOpen', JSON.stringify(m));
        } catch (err) {
          /* ignore */
        }
        return render();
      }
      case 'go-home':
        return goHome();
      case 'go-back': {
        const b = S.back;
        S.back = null;
        if (!b) return render();
        if (b.view === 'session' && b.sid) return openView('session', { sid: b.sid });
        return openView(b.view, { tids: b.tids || [] });
      }
      case 'toggle-bag': {
        const m = groupOpenMap();
        const k = 'bag:' + el.dataset.id;
        m[k] = m[k] === undefined ? false : !m[k];
        try {
          localStorage.setItem('groupOpen', JSON.stringify(m));
        } catch (err) {
          /* ignore */
        }
        return render();
      }
      case 'toggle-group': {
        // a folder row: simply open or close it
        if (/^f:/.test(el.dataset.key)) {
          const fm = groupOpenMap();
          fm[el.dataset.key] = fm[el.dataset.key] === undefined ? false : !fm[el.dataset.key];
          try {
            localStorage.setItem('groupOpen', JSON.stringify(fm));
          } catch (err) {
            /* ignore */
          }
          return render();
        }
        const t = sessionTree().find((x) => x.groups.some((g) => g.key === el.dataset.key));
        const groups = t ? t.groups : [];
        const g = groups.find((x) => x.key === el.dataset.key);
        const m = groupOpenMap();
        m[el.dataset.key] = !(g && groupIsOpen(g, groups.length, groups[0] && groups[0].key));
        try {
          localStorage.setItem('groupOpen', JSON.stringify(m));
        } catch (err) {
          /* ignore */
        }
        return render();
      }
      case 'toggle-vside':
        try {
          localStorage.setItem('vsideHidden', vsideHidden() ? '0' : '1');
        } catch (err) {
          /* ignore */
        }
        S.zoom = { s: 1, x: 0, y: 0 };
        return render();
      case 'toggle-side':
        try {
          localStorage.setItem('sideHidden', sideHidden() ? '0' : '1');
        } catch (err) {
          /* ignore */
        }
        return render();
      case 'toggle-panel': {
        const k = el.dataset.key;
        try {
          localStorage.setItem('panel:' + k, panelOpen(k) ? '0' : '1');
        } catch (err) {
          /* ignore */
        }
        return render();
      }
      case 'src-menu': {
        const r = el.getBoundingClientRect();
        S.srcMenu = S.srcMenu ? null : { top: Math.round(r.bottom + 5), left: Math.max(8, Math.round(r.right - 170)) };
        render();
        if (S.srcMenu && !S.google) loadGoogle().then(() => S.srcMenu && render());
        return;
      }
      case 'src-close':
        S.srcMenu = null;
        return render();
      case 'src-pick':
        S.srcMenu = null;
        render();
      // falls through: the same as the switch in Settings
      case 'set-source': {
        const src = el.dataset.source;
        if ((S.status || {}).source === src) return;
        if (src === 'mac' && !((S.status || {}).roots || []).some((r) => r.mac)) return pickOnMac(true); // nothing picked yet: Finder opens
        if (src === 'google' && !((S.status || {}).groots || []).length) {
          try {
            localStorage.setItem('settingsTab', 'library');
          } catch (err) { /* ignore */ }
          if (S.view !== 'settings') openView('settings');
          return toast('Add a Google Drive folder first', true);
        }
        try {
          await api.setSource(src);
          toast(src === 'google' ? 'Now showing Google Drive' : src === 'mac' ? 'Now showing the folders you picked on this Mac' : 'Now showing kDrive');
        } catch (err) {
          toast(err.message, true);
        }
        return reloadAfterSource();
      }
      case 'groot-add':
        S.gpick = { crumbs: [{ id: 'root', name: 'My Drive' }], dirs: [], loading: true, error: '' };
        return gpBrowse();
      case 'groot-remove': {
        const gid = el.dataset.gid;
        const r = ((S.status || {}).groots || []).find((x) => String(x.gid) === String(gid));
        return askThen({
          title: 'Take this folder out of SmarTag?',
          body: `<b>${esc(r ? r.path : '')}</b><br>Nothing in Google Drive is changed, you stay signed in, and your themes, tags and notes stay saved — add the folder again and they come back.`,
          yes: 'Take it out',
          danger: true,
          run: async () => {
            await api.removeGRoot(gid);
            const was = S.mode;
            await reloadAfterSource();
            if (was === 'setup') S.mode = 'setup';
            return render();
          },
        });
      }
      case 'vid-toggle': {
        const pl = document.getElementById('player');
        if (pl) { if (pl.paused) pl.play().catch(() => {}); else pl.pause(); }
        return;
      }
      case 'vid-mute': {
        const pl = document.getElementById('player');
        if (pl) { pl.muted = !pl.muted; showVol(pl); }
        return;
      }
      case 'vid-fullscreen': {
        const slot = document.getElementById('vidslot');
        const pl = document.getElementById('player');
        if (document.fullscreenElement) {
          document.exitFullscreen().catch(() => {});
        } else if (slot && slot.requestFullscreen) {
          slot.requestFullscreen().catch(() => {
            if (pl && pl.requestFullscreen) pl.requestFullscreen().catch(() => {});
          });
        } else if (pl && pl.requestFullscreen) {
          pl.requestFullscreen().catch(() => {});
        }
        return;
      }
      case 'vid-skip-mark': {
        const pl = document.querySelector('#vidslot #player');
        return toggleSkipMark(pl);
      }
      case 'vid-skip-mode': {
        S.skipMode = !S.skipMode;
        if (!S.skipMode) S.skipToast = null;
        return render();
      }
      case 'vid-watch-anyway': {
        const pl = document.querySelector('#vidslot #player');
        if (pl && S.skipToast) {
          S.skipIgnoreEnd = S.skipToast.end;
          pl.currentTime = S.skipToast.start;
        }
        S.skipToast = null;
        return render();
      }
      case 'vid-ab-clear': {
        S.abLoop = { a: null, b: null };
        return render();
      }
      case 'vid-watched': {
        const pl = document.querySelector('#vidslot #player');
        if (pl) toggleWatchedNow(Number(pl.dataset.id));
        return;
      }
      case 'vid-mini': {
        const v = S.viewer;
        const vidId = v ? v.ids[v.i] : null;
        const entry = vidId ? byId.get(vidId) : null;
        if (entry && isVid(entry.f)) {
          S.mini = { id: entry.f.id, name: entry.f.name };
          S.viewer = null;
          return render();
        }
        return;
      }
      case 'vid-mini-expand': {
        if (!S.mini) return;
        const mid = S.mini.id;
        S.mini = null;
        return openViewer(mid);
      }
      case 'vid-mini-close': {
        S.mini = null;
        return render();
      }
      case 'vid-layout': {
        setVidLayout(el.dataset.mode);
        return render();
      }
      case 'pl-filter': {
        S.plFilter = el.dataset.filter || 'all';
        return render();
      }
      case 'pl-watched': {
        e.stopPropagation();
        vidWatchedToggle(id);
        return render();
      }
      case 'pl-expand': {
        e.stopPropagation();
        S.plOpen[id] = !S.plOpen[id];
        return render();
      }
      case 'vid-tab': {
        S.vidTab = el.dataset.tab === 'skips' ? 'skips' : el.dataset.tab === 'charts' ? 'charts' : 'notes';
        return render();
      }
      case 'dtab-apply': {
        S.tabFind = '';
        const df = document.getElementById('dtFind');
        if (df) { df.value = ''; df.defaultValue = ''; df.committedValue = ''; }
        return applyTheme(id, [...S.sel]);
      }
      case 'dtab-close':
        S.tabOpen = false;
        S.sel.clear();
        return updateSelection();
      case 'vidbox-style': {
        try { localStorage.setItem('vidBox', el.dataset.v); } catch (err) { /* ignore */ }
        return render();
      }
      case 'field-style': {
        try { localStorage.setItem('smartag.fieldStyle', el.dataset.v); } catch (err) { /* ignore */ }
        applyFieldStyle();
        return render();
      }
      case 'key-style': {
        try { localStorage.setItem('smartag.keyStyle', el.dataset.v); } catch (err) { /* ignore */ }
        applyKeyStyle();
        return render();
      }
      case 'dtab-style': {
        try { localStorage.setItem('sideTab', el.dataset.v); } catch (err) { /* ignore */ }
        S.tabOpen = el.dataset.v !== 'off' && S.sel.size > 0;
        return render();
      }
      case 'toggle-pic-insp': {
        setPicInspOpen(!picInspOpen());
        return render();
      }
      case 'open-linked-vid': {
        e.stopPropagation();
        const t = el.dataset.t !== undefined && el.dataset.t !== '' ? Number(el.dataset.t) : null;
        if (t !== null && !Number.isNaN(t)) S.pendingSeek = { id, t };
        const en = byId.get(id);
        if (!en) return;
        const ids = (S.snap.files[en.sid] || []).map((x) => x.id);
        S.zoom = { s: 1, x: 0, y: 0 };
        S.mini = null;
        S.viewer = { ids, i: Math.max(0, ids.indexOf(id)) };
        return render();
      }
      case 'open-last-pic': {
        const en = byId.get(id);
        if (!en) return;
        const ids = (S.snap.files[en.sid] || []).map((x) => x.id);
        S.sid = en.sid;
        S.zoom = { s: 1, x: 0, y: 0 };
        S.mini = null;
        S.viewer = { ids, i: Math.max(0, ids.indexOf(id)) };
        return render();
      }
      case 'open-linked-mini': {
        e.stopPropagation();
        const en = byId.get(id);
        if (!en || !isVid(en.f)) return;
        const t = el.dataset.t !== undefined && el.dataset.t !== '' ? Number(el.dataset.t) : null;
        if (t !== null && !Number.isNaN(t)) S.pendingSeek = { id, t };
        S.mini = { id: en.f.id, name: en.f.name };
        return render();
      }
      case 'link-open-pic': {
        return openLinkPick(id);
      }
      case 'vid-topic-drop': {
        S.topicDrop = !S.topicDrop;
        return render();
      }
      case 'vid-timeline-toggle': {
        setVidTimelineOpen(!vidTimelineOpen());
        return render();
      }
      case 'vid-jump-back20': {
        const pl = document.querySelector('#vidslot #player');
        if (pl) { S.pendingRangeVal = null; pl.currentTime = Math.max(0, pl.currentTime - 20); syncVbar(); }
        return;
      }
      case 'vid-jump-back': {
        const pl = document.querySelector('#vidslot #player');
        if (pl) { S.pendingRangeVal = null; pl.currentTime = Math.max(0, pl.currentTime - 10); syncVbar(); }
        return;
      }
      case 'vid-jump-fwd': {
        const pl = document.querySelector('#vidslot #player');
        if (pl) { S.pendingRangeVal = null; pl.currentTime = Math.min(pl.duration || Infinity, pl.currentTime + 10); syncVbar(); }
        return;
      }
      case 'vid-jump-fwd20': {
        const pl = document.querySelector('#vidslot #player');
        if (pl) { S.pendingRangeVal = null; pl.currentTime = Math.min(pl.duration || Infinity, pl.currentTime + 20); syncVbar(); }
        return;
      }
      case 'vid-toggle-star': {
        if (S.viewer) return toggleStar([S.viewer.ids[S.viewer.i]]);
        return;
      }
      case 'vid-toggle-ask': {
        if (S.viewer) return toggleAsk([S.viewer.ids[S.viewer.i]]);
        return;
      }
      case 'vid-jump-idx': {
        if (!S.viewer) return;
        const idx = Number(el.dataset.idx);
        if (idx >= 0 && idx < S.viewer.ids.length) {
          S.viewer.i = idx;
          S.zoom = { s: 1, x: 0, y: 0 };
          S.abLoop = { a: null, b: null };
          S.skipStart = null;
          S.skipToast = null;
          S.skipDraft = { from: '', to: '', label: '' };
          render();
        }
        return;
      }
      case 'skip-set-from': {
        const pl = document.querySelector('#vidslot #player');
        S.skipDraft.from = fmtTime(pl ? pl.currentTime || 0 : 0);
        return render();
      }
      case 'skip-set-to': {
        const pl = document.querySelector('#vidslot #player');
        S.skipDraft.to = fmtTime(pl ? pl.currentTime || 0 : 0);
        return render();
      }
      case 'skip-add-to': {
        const sec = Number(el.dataset.sec) || 60;
        const base = window.SmarVideo ? window.SmarVideo.parseClock(S.skipDraft.from) : null;
        const pl = document.querySelector('#vidslot #player');
        const fromSec = base !== null ? base : Math.floor(pl ? pl.currentTime || 0 : 0);
        if (base === null) S.skipDraft.from = fmtTime(fromSec);
        S.skipDraft.to = fmtTime(fromSec + sec);
        return render();
      }
      case 'skip-add-form': {
        const fid = S.viewer ? S.viewer.ids[S.viewer.i] : null;
        const entry = fid ? byId.get(fid) : null;
        if (!entry || !window.SmarVideo) return;
        const fromEl = document.getElementById('skipFrom');
        const toEl = document.getElementById('skipTo');
        const lblEl = document.getElementById('skipLabel');
        const fromStr = fromEl ? fromEl.value : S.skipDraft.from;
        const toStr = toEl ? toEl.value : S.skipDraft.to;
        const lblStr = lblEl ? lblEl.value : S.skipDraft.label;
        const a = window.SmarVideo.parseClock(fromStr);
        const b = window.SmarVideo.parseClock(toStr);
        if (a === null || b === null || b <= a) {
          return toast('Enter valid From and To times (To must be after From)', true);
        }
        const next = window.SmarVideo.appendSkipLine(noteText(entry.f), a, b, lblStr || 'off-topic');
        S.skipDraft = { from: '', to: '', label: '' };
        updateVideoNote(fid, next);
        toast(`Added Skip Zone ${fmtTime(a)}–${fmtTime(b)}`);
        return render();
      }
      case 'toggle-topics':
        try { localStorage.setItem('topicsShut', topicsShut() ? '0' : '1'); } catch (e) {}
        return render();
      case 'home-cat-toggle': {
        const s = homeShut();
        const k = String(el.dataset.id);
        if (s.has(k)) s.delete(k); else s.add(k);
        try { localStorage.setItem('homeShut', JSON.stringify([...s])); } catch (e) {}
        return render();
      }
      case 'notes-kind':
        S.noteKind = el.dataset.kind;
        return render();
      case 'open-notes': {
        // pressing it again goes back to the page you came from
        if (S.view === 'allnotes') {
          const b = S.back;
          S.back = null;
          if (!b) return goHome();
          if (b.view === 'session' && b.sid) return openView('session', { sid: b.sid });
          return openView(b.view, { tids: b.tids || [] });
        }
        if (S.view) S.back = { view: S.view, sid: S.sid, tids: (S.tids || []).slice() };
        return openView('allnotes');
      }
      case 'open-at': {
        const t = el.dataset.t !== undefined ? Number(el.dataset.t) : null;
        if (t !== null) S.pendingSeek = { id, t };
        return openViewer(id);
      }
      case 'speed':
        return setRate(Number(el.dataset.rate));
      case 'undo':
        return askUndo();
      case 'undo-yes':
        return undoLast();
      case 'undo-no':
        S.confirmUndo = false;
        return render();
      case 'toggle-lock':
        try {
          localStorage.setItem('tagsLocked', tagsLocked() ? '0' : '1');
        } catch (err) {
          /* ignore */
        }
        toast(tagsLocked() ? 'Tags locked 🔒 — no tagging or untagging until you unlock' : 'Tags unlocked');
        return render();
      case 'toggle-keys':
        try {
          localStorage.setItem('numberKeys', keysOn() ? '0' : '1');
        } catch (err) {
          /* ignore */
        }
        return render();
      case 'seek': {
        const pl = document.getElementById('player');
        if (pl) {
          S.pendingRangeVal = null;
          S.seekCommitted = false;
          pl.currentTime = Number(el.dataset.t);
          pl.play().catch(() => {});
        }
        return;
      }
      case 'del-mark':
      case 'del-mark-no': {
        const box = document.getElementById('noteBox');
        const fid = box ? Number(box.dataset.id) : (S.viewer ? S.viewer.ids[S.viewer.i] : null);
        if (!fid) return;
        S.confirmMark = a === 'del-mark' ? { id: fid, line: Number(el.dataset.line) } : null;
        const m = document.getElementById('marks');
        if (m && byId.get(fid)) m.innerHTML = renderMarks(byId.get(fid).f);
        else render();
        return;
      }
      case 'del-mark-yes': {
        const box = document.getElementById('noteBox');
        const fid = box ? Number(box.dataset.id) : (S.viewer ? S.viewer.ids[S.viewer.i] : null);
        const entry = fid ? byId.get(fid) : null;
        if (!entry) return;
        S.confirmMark = null;
        const lines = noteText(entry.f).split('\n');
        lines.splice(Number(el.dataset.line), 1);
        updateVideoNote(fid, lines.join('\n'));
        return render();
      }
      case 'add-time': {
        const pl = document.getElementById('player');
        const box = document.getElementById('noteBox');
        if (pl && box) insertAtCursor(box, fmtTime(pl.currentTime) + ' ');
        return;
      }
      case 'add-picked': {
        const items = Object.values(S.setup.picked || {});
        try {
          await api.addRoots(items);
          toast(`Added ${plural(items.length, 'folder')}`);
        } catch (err) {
          return toast(err.message, true);
        }
        S.kpick = false;
        S.mode = 'app';
        S.view = 'settings';
        return kdriveAdded(items.length);
      }
      case 'add-folder': {
        const st0 = S.status || {};
        if (!st0.hasToken || !st0.driveId) {
          S.setup = { step: 1, token: '', drives: [], driveId: '', driveName: '', crumbs: [], dirs: [], error: '', loading: false };
          S.mode = 'setup';
          return render();
        }
        S.setup = { step: 3, changing: true, mode: 'add', picked: {}, token: '', drives: [], driveId: String(st0.driveId), driveName: st0.driveName || '', crumbs: [{ id: 1, name: st0.driveName || 'kDrive' }], dirs: [], images: 0, error: '', loading: false };
        S.kpick = true; // a window over the app, like the Google Drive picker
        return setupBrowse();
      }
      case 'add-from-mac':
        return pickOnMac();
      case 'root-remove': {
        const r = ((S.status || {}).roots || []).find((x) => x.id === id);
        const n = (S.snap.sessions || []).filter((x) => x.rootId === id).length;
        return askThen({
          title: 'Take this folder out of SmarTag?',
          body: `<b>${esc(r ? r.path : '')}</b><br>${plural(n, 'session')} disappear from the app. You stay connected, nothing in kDrive is touched, and your themes, tags and notes stay saved — add the folder again and they come back.`,
          yes: 'Remove folder',
          danger: true,
          run: async () => {
            await api.removeRoot(id);
            toast('Folder removed');
            const was = S.mode;
            await reloadAfterSource();
            if (was === 'setup') S.mode = 'setup'; // stay where you were
            return render();
          },
        });
      }
      case 'sess-remove': {
        e.stopPropagation();
        const ses = session(id);
        const rid = ses && ses.rootId;
        const r = ((S.status || {}).roots || []).find((x) => x.id === rid) || ((S.status || {}).groots || []).find((x) => x.id === rid);
        const n = (S.snap.sessions || []).filter((x) => x.rootId === rid).length;
        if (!ses) return;
        return askThen({
          title: 'Remove the folder this session comes from?',
          body: `“${esc(ses.name)}” is inside <b>${esc(r ? r.path || r.name : 'this folder')}</b>.<br>Removing it takes ${plural(n, 'session')} out of SmarTag. Nothing in kDrive is touched, and your themes, tags and notes stay saved — add the folder again and they come back.`,
          yes: 'Remove folder',
          danger: true,
          run: async () => {
            if (ses.gid && (S.status || {}).groots && (S.status.groots || []).some((x) => x.id === rid)) await api.removeGRoot(String(rid));
            else await api.removeRoot(rid);
            toast('Folder removed');
            return reloadAfterSource();
          },
        });
      }
      case 'ask-logout':
        return askThen({
          title: 'Disconnect kDrive?',
          body: 'SmarTag forgets your kDrive token. The app stays open.<br>Nothing in kDrive is changed or deleted: your pictures, folders and <b>_SmarTag-themes.json</b> stay as they are, and the themes file on this Mac stays too. Connect again with the same drive and everything comes back.',
          yes: 'Disconnect kDrive',
          danger: true,
          run: async () => {
            await api.logout();
            return afterLogout();
          },
        });
      case 'ask-glogout':
        return askThen({
          title: 'Disconnect Google Drive?',
          body: 'SmarTag signs out of Google and stops using the Google Drive copy.<br>Nothing in Google Drive is changed or deleted.',
          yes: 'Disconnect Google Drive',
          danger: true,
          run: async () => {
            await api.googleLogout();
            await loadGoogle();
            toast('Signed out of Google');
            return reloadAfterSource();
          },
        });
      case 'ask-no':
        S.ask = null;
        return render();
      case 'ask-yes': {
        const q = S.ask;
        S.ask = null;
        render();
        if (q && q.run) {
          try {
            await q.run();
          } catch (err) {
            toast(err.message, true);
          }
        }
        return;
      }
      case 'picker-apply':
        S.picker = null;
        render();
        return applyTheme(id, keyTargets());
      case 'picker-close':
        S.picker = null;
        return render();
      case 'open-jump':
        return openJump();
      case 'jump-close':
        return closeJump();
      case 'jump-pill': {
        S.jump.f = el.dataset.p;
        S.jump.sel = 0;
        refreshJump();
        const inp = document.getElementById('jumpInput');
        if (inp) inp.focus();
        return;
      }
      case 'jump-pick': {
        const item = (S.jump.items || [])[id];
        if (e.shiftKey && item && item.tid !== undefined) return toggleJumpTheme(item.tid);
        return pickJump(id);
      }
      case 'link-open':
        return openLinkPick();
      case 'lp-folder':
        S.lp.browse = Number(el.dataset.sid);
        S.lp.sel = 0;
        render();
        {
          const i = document.getElementById('lpInput');
          if (i) i.focus();
        }
        return;
      case 'lp-up':
        S.lp.browse = null;
        S.lp.sel = 0;
        render();
        {
          const i = document.getElementById('lpInput');
          if (i) i.focus();
        }
        return;
      case 'link-close':
        S.lp = null;
        return render();
      case 'link-pick':
        return pickLink(id);
      case 'lp-prev-close':
        if (S.lp) S.lp.preview = null;
        return render();
      case 'lp-prev-pick':
        if (S.lp) S.lp.preview = null;
        return pickLink(id);
      case 'lp-prev-nav': {
        if (!S.lp || !S.lp.preview) return;
        const items = (S.lp.items || []).filter((x) => { const en = byId.get(x); return en && !isVid(en.f); });
        const idx = items.indexOf(S.lp.preview);
        if (items.length > 1 && idx >= 0) {
          const dir = Number(el.dataset.dir || 1);
          S.lp.preview = items[(idx + dir + items.length) % items.length];
          render();
        }
        return;
      }
      case 'link-go': {
        const curV = S.viewer ? byId.get(S.viewer.ids[S.viewer.i]) : null;
        const target = byId.get(id);
        if (curV && isVid(curV.f) && target && !isVid(target.f)) {
          S.chartPeek = { id };
          return render();
        }
        return jumpToFile(id);
      }
      case 'chart-peek-close':
        S.chartPeek = null;
        return render();
      case 'chart-peek-nav':
        return stepChartPeek(Number(el.dataset.dir || 1));
      case 'chart-peek-jump':
        S.chartPeek = null;
        return jumpToFile(id);
      case 'seek-marks-toggle':
        S.seekMarks = !S.seekMarks;
        try { localStorage.setItem('smartag.seekMarks', S.seekMarks ? '1' : '0'); } catch {}
        hideSeekPop();
        return render();
      case 'studio-edit-toggle':
        S.studioEdit = !S.studioEdit;
        return render();
      case 'strip-mode-set':
        S.stripMode = el.dataset.mode === 'all' ? 'all' : 'near';
        S.stripOffset = 0;
        return render();
      case 'strip-step': {
        const dir = Number(el.dataset.dir || 1);
        if (S.stripMode === 'near') {
          const stripCharts = document.querySelectorAll('.vt-strip .vt-lchart');
          if (stripCharts.length > 6) {
            const pl = document.getElementById('player');
            const t = pl ? pl.currentTime || 0 : 0;
            let anchorIdx = 0;
            stripCharts.forEach((c, i) => {
              const ct = c.dataset.t !== undefined ? Number(c.dataset.t) : NaN;
              if (!Number.isNaN(ct) && ct <= t + 2) anchorIdx = i;
            });
            const cur = Math.max(0, Math.min(stripCharts.length - 1, anchorIdx + (S.stripOffset || 0)));
            const next = Math.max(0, Math.min(stripCharts.length - 1, cur + dir * 3));
            S.stripOffset = next - anchorIdx;
            return render();
          }
        }
        const strip = document.querySelector('.vt-strip');
        if (strip) strip.scrollBy({ left: dir * 260, behavior: 'smooth' });
        return;
      }
      case 'strip-icons-toggle':
        S.stripIcons = !S.stripIcons;
        return render();
      case 'chart-grid-open':
        S.chartGrid = true;
        return render();
      case 'chart-grid-close':
        S.chartGrid = false;
        return render();
      case 'chart-pin':
        S.chartPin = { id };
        if (vsideHidden()) {
          try { localStorage.setItem('vsideHidden', '0'); } catch (e) {}
        }
        return render();
      case 'chart-pin-close':
        S.chartPin = null;
        return render();
      case 'chart-pin-nav':
        return stepChartPin(Number(el.dataset.dir || 1));
      case 'chart-pin-full':
        S.chartPeek = { id };
        return render();
      case 'chart-grid-peek':
        S.chartGrid = false;
        S.chartPeek = { id };
        return render();
      case 'chart-grid-seek': {
        const pl = document.getElementById('player');
        if (pl && el.dataset.t !== undefined) pl.currentTime = Number(el.dataset.t);
        S.chartGrid = false;
        return render();
      }
      case 'chart-filter-cat': {
        const cid = el.dataset.id ? Number(el.dataset.id) : null;
        S.chartFilter.cat = S.chartFilter.cat === cid ? null : cid;
        return render();
      }
      case 'link-del': {
        const curId = S.viewer && S.viewer.ids[S.viewer.i];
        if (!curId) return;
        const doRemove = async () => {
          S.snap = await api.removeLink(curId, id);
          reindex();
          if (S.chartPin && S.chartPin.id === id) S.chartPin = null;
          if (S.chartPeek && S.chartPeek.id === id) S.chartPeek = null;
          render();
        };
        if (S.studioEdit) {
          try { await doRemove(); } catch (err) { toast('Not removed: ' + err.message, true); }
          return;
        }
        const target = byId.get(id);
        S.ask = {
          title: 'Unlink this chart?',
          body: `Remove the link to <b>${esc(target ? target.f.name : 'this item')}</b>? The file itself will not be deleted.`,
          yes: 'Unlink',
          danger: true,
          run: doRemove,
        };
        return render();
      }
      case 'viewer-back': {
        const fr = S.viewer && S.viewer.from;
        if (fr) S.viewer = { ids: fr.ids, i: fr.i, from: fr.from };
        S.zoom = { s: 1, x: 0, y: 0 };
        return render();
      }
      case 'att-ask':
        S.attAsk = true;
        return render();
      case 'att-close':
        S.attAsk = false;
        return render();
      case 'att-add': {
        const mode = el.dataset.mode;
        S.attAsk = false;
        render();
        try {
          const snap = await api.addAtt(S.viewer.ids[S.viewer.i], mode);
          if (snap) {
            S.snap = snap;
            reindex();
          }
        } catch (err) {
          toast('Not added: ' + err.message, true);
        }
        return render();
      }
      case 'att-del': {
        try {
          S.snap = await api.removeAtt(S.viewer.ids[S.viewer.i], Number(el.dataset.i));
          reindex();
        } catch (err) {
          toast('Not removed: ' + err.message, true);
        }
        return render();
      }
      case 'att-view': {
        const f = byId.get(S.viewer.ids[S.viewer.i]).f;
        const a = (f.atts || [])[Number(el.dataset.i)];
        if (!a) return;
        S.attView = { src: a.copy || '' };
        render();
        if (!a.copy && a.path) {
          api.localImage(a.path, 1600).then((src) => {
            if (S.attView) {
              S.attView.src = src || '';
              render();
            }
          });
        }
        return;
      }
      case 'att-view-close':
        S.attView = null;
        return render();
      case 'viewer-close':
        S.chartPeek = null;
        S.chartGrid = false;
        S.chartPin = null;
        S.stripOffset = 0;
        S.studioEdit = false;
        S.chartFilter = { cat: null, q: '' };
        S.viewer = null;
        return render();
      case 'viewer-prev':
        if (S.viewer.i > 0) S.viewer.i--;
        S.zoom = { s: 1, x: 0, y: 0 };
        return render();
      case 'viewer-next':
        if (S.viewer.i < S.viewer.ids.length - 1) S.viewer.i++;
        S.zoom = { s: 1, x: 0, y: 0 };
        return render();
      case 'zoom-in':
        return zoomStep(1);
      case 'zoom-out':
        return zoomStep(-1);
      case 'zoom-fit':
        return zoomTo(1);
      case 'toggle-ocr':
        return setOcr(!ocrOn());
      case 'ocr-toggle':
        return setOcr(el.checked);
      case 'toggle-foot-auto': {
        try { localStorage.setItem('smartag.footAuto', el.checked ? '1' : '0'); } catch (e) { /* ignore */ }
        const sf = document.querySelector('aside.side .side-foot');
        if (!el.checked) { sideFootHidden = false; clearTimeout(sideFootTimer); if (sf) sf.classList.remove('autohide'); }
        else showSideFoot();
        if (S.view === 'settings') render(); // the live picture shows it at once
        return;
      }
      case 'toggle-single-tag':
        try { localStorage.setItem('smartag.singleTag', el.checked ? '1' : '0'); } catch (e) { /* ignore */ }
        if (!el.checked && S.pickColour === 'tag:single') S.pickColour = null;
        return render();
      case 'toggle-single-panel':
        try { localStorage.setItem('smartag.singlePanel', el.checked ? '1' : '0'); } catch (e) { /* ignore */ }
        if (!el.checked && S.pickColour === 'panel:single') S.pickColour = null;
        applyPanelColor();
        return render();
      case 'toggle-snote-hover':
        try { localStorage.setItem('smartag.sessNoteHover', el.checked ? '1' : '0'); } catch (e) { /* ignore */ }
        if (!el.checked) hideSessNoteHover();
        return render();
      case 'sugg-accept': {
        const f = S.viewer && (byId.get(S.viewer.ids[S.viewer.i]) || {}).f;
        return f && applyTheme(id, [f.id], { force: true });
      }
      case 'sugg-no': {
        const fid = S.viewer && S.viewer.ids[S.viewer.i];
        if (fid === undefined) return;
        S.sugg[fid] = await api.ocrDismiss(fid, id);
        return render();
      }
      case 'spell-off':
      case 'spell-on':
        try {
          S.snap = await api.setThemeNoSpell(id, a === 'spell-off');
          reindex();
        } catch (err) {
          toast(err.message, true);
        }
        return render();
      case 'words-open':
        S.wordsFor = S.wordsFor === id ? null : id;
        return render();
      case 'word-new': {
        const inp = document.querySelector(`.wordInput[data-id="${id}"]`);
        return addWordTo(id, inp && inp.value);
      }
      case 'word-del': {
        const c = cat(id);
        return c && saveWords(id, (c.words || []).filter((_, i) => i !== Number(el.dataset.i)));
      }
      case 'word-n': {
        const c = cat(id);
        return c && saveWords(id, (c.words || []).map((w, i) => (i === Number(el.dataset.i) ? { w: w.w, n: w.n === 2 ? 1 : 2 } : w)));
      }
      case 'ocr-again': {
        const fid = S.viewer && S.viewer.ids[S.viewer.i];
        if (fid === undefined) return;
        toast('Reading this picture again…');
        try {
          await api.ocrTest(fid);
          S.ocrInfo = null;
        } catch (err) {
          toast(err.message, true);
        }
        return render();
      }
      case 'ocr-all':
        try {
          S.ocr.status = await api.ocrReadAll();
        } catch (err) {
          toast(err.message, true);
        }
        return render();
      case 'ocr-cancel':
        S.ocr.status = await api.ocrCancel();
        return render();
      case 'ocr-clear':
        S.ocr.status = await api.ocrClear();
        S.sugg = {};
        S.ocrAsked = new Set();
        S.ocrInfo = null;
        toast('Stored text forgotten');
        return render();
      case 'ocr-test': {
        const first = (S.visibleIds[0] !== undefined ? S.visibleIds : Array.from(byId.keys())).find((i) => byId.has(i) && !isVid(byId.get(i).f));
        if (first === undefined) return toast('Open a session with pictures first', true);
        S.ocrTestOut = 'Reading…';
        render();
        try {
          const r = await api.ocrTest(first);
          S.ocrTestOut = `${r.engine}\n\n${r.text || '(no text found)'}`;
        } catch (err) {
          S.ocrTestOut = err.message;
        }
        return render();
      }
      case 'viewer-apply': {
        S.tbFind = '';
        S.topicDrop = false;
        const tf = document.getElementById('tbFind');
        if (tf) { tf.value = ''; tf.defaultValue = ''; tf.committedValue = ''; }
        return applyTheme(id, [S.viewer.ids[S.viewer.i]]);
      }
      case 'cache-clear':
        await api.clearCache();
        S.cache = await api.cacheInfo().catch(() => null);
        toast('Preview cache cleared');
        return;
      case 'cache-limit': {
        const v = document.getElementById('cacheLimit');
        const mb = await api.setCacheLimit(v ? v.value : 300);
        S.cache = await api.cacheInfo().catch(() => null);
        toast('Cache limit: ' + mb + ' MB');
        return;
      }
      case 'logout':
        await api.logout();
        return afterLogout();
      case 'connect-kdrive':
        S.setup = { step: 1, token: '', drives: [], driveId: '', driveName: '', crumbs: [], dirs: [], error: '', loading: false };
        S.mode = 'setup';
        return render();
      case 'open-web':
        return api.openWeb();
      case 'export-themes': {
        try {
          const f = await api.exportThemes();
          if (f) toast('Saved: ' + f);
        } catch (err) {
          toast('Could not save the copy: ' + err.message, true);
        }
        return;
      }
      case 'import-themes': {
        try {
          const r = await api.importThemes(el.dataset.from || '');
          if (r) {
            S.snap = r.snap;
            reindex();
            const x = r.result;
            toast((x.mode === 'merge' ? `Added: ${plural(x.files, 'file')} with tags or notes` + (x.themesAdded ? ` · ${plural(x.themesAdded, 'new theme')}` : '') : `Replaced: ${plural(x.themes, 'theme')} · ${plural(x.files, 'tagged file')}`) + (x.relinked ? ` · ${x.relinked} found again by name` : ''));
            render();
          }
        } catch (err) {
          toast('Restore failed: ' + err.message, true);
        }
        return;
      }
      case 'open-backups':
        return api.openBackups();
      case 'sync-now':
        S.sync = await api.syncNow();
        return render();
      case 'setup-connect':
        return setupConnect();
      case 'setup-drive':
        return setupPickDrive(id, el.dataset.name);
      case 'setup-drive-manual': {
        const st = S.setup;
        const n = Number((st.driveId || '').trim());
        if (!n) {
          st.error = 'Type the drive number.';
          return render();
        }
        st.loading = true;
        render();
        try {
          const d = await api.checkDrive(n);
          st.loading = false;
          return setupPickDrive(d.id, d.name);
        } catch (err) {
          st.loading = false;
          st.error = 'That drive did not answer: ' + err.message;
          return render();
        }
      }
      case 'setup-enter':
        S.setup.crumbs.push({ id, name: el.dataset.name });
        return setupBrowse();
      case 'setup-crumb':
        S.setup.crumbs = S.setup.crumbs.slice(0, Number(el.dataset.i) + 1);
        return setupBrowse();
      case 'setup-back':
        S.setup.step = Math.max(1, S.setup.step - 1);
        S.setup.error = '';
        return render();
      case 'setup-save':
        return setupSave();
      case 'setup-previous': {
        const st0 = S.status;
        S.setup.loading = true;
        render();
        try {
          await api.saveSetup({ driveId: st0.driveId, driveName: st0.driveName, rootId: st0.rootId, rootPath: st0.rootPath });
          return boot();
        } catch (err) {
          S.setup.loading = false;
          S.setup.error = err.message;
          return render();
        }
      }
      case 'change-folder': {
        const st0 = S.status || {};
        S.setup = { step: 3, changing: true, token: '', drives: [], driveId: String(st0.driveId), driveName: st0.driveName || '', crumbs: [{ id: 1, name: st0.driveName || 'kDrive' }], dirs: [], images: 0, error: '', loading: false };
        S.mode = 'setup';
        return setupBrowse();
      }
      case 'kpick-close':
        S.kpick = false;
        return render();
      case 'setup-cancel':
        if (S.kpick) {
          S.kpick = false;
          return render();
        }
        S.mode = 'app';
        // no folder in the library: go back to Settings with an empty library, never to a dead end
        if (!S.snap || !(S.status && S.status.configured)) {
          S.snap = S.snap || { sessions: [], files: {}, categories: [] };
          reindex();
          S.sid = null;
          S.view = 'settings';
        }
        return render();
      default:
    }
  });

  // ---------- start ----------

  // while kDrive is read, many progress messages arrive; redrawing for each one stops a trackpad's
  // momentum scrolling. At most one redraw every 300 ms (and always one for the last message).
  let progTimer = null;
  let progLast = 0;
  api.onProgress((p) => {
    S.progress = p.step === 'done' ? null : p;
    const wait = progLast + 300 - Date.now();
    if (p.step === 'done' || wait <= 0) {
      clearTimeout(progTimer);
      progTimer = null;
      progLast = Date.now();
      return render();
    }
    if (!progTimer)
      progTimer = setTimeout(() => {
        progTimer = null;
        progLast = Date.now();
        render();
      }, wait);
  });
  // the footer and the thin edge of the left column also scroll the list (the mouse is often there)
  document.addEventListener(
    'wheel',
    (e) => {
      const side = e.target.closest && e.target.closest('aside.side');
      if (!side || e.target.closest('.side-scroll, .side-fixed, .tools-pop') || e.ctrlKey) return;
      const sc = side.querySelector('.side-scroll');
      if (!sc) return;
      sc.scrollTop += e.deltaY;
      e.preventDefault();
    },
    { passive: false }
  );
  // pictures: wheel or pinch zooms where the mouse is; drag moves; double-click zooms in / back
  document.addEventListener(
    'wheel',
    (e) => {
      const box = e.target.closest && e.target.closest('#zoombox');
      if (!box) return;
      e.preventDefault();
      const r = box.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0025));
      zoomTo(S.zoom.s * factor, e.clientX - r.left, e.clientY - r.top);
    },
    { passive: false }
  );
  document.addEventListener('pointerdown', (e) => {
    const box = e.target.closest && e.target.closest('#zoombox');
    if (!box || S.zoom.s <= 1 || e.button !== 0) return;
    const x0 = e.clientX - S.zoom.x;
    const y0 = e.clientY - S.zoom.y;
    box.setPointerCapture(e.pointerId);
    box.classList.add('grabbing');
    const move = (ev) => {
      S.zoom.x = ev.clientX - x0;
      S.zoom.y = ev.clientY - y0;
      clampZoom();
      applyZoom();
    };
    const up = () => {
      box.removeEventListener('pointermove', move);
      box.removeEventListener('pointerup', up);
      box.classList.remove('grabbing');
    };
    box.addEventListener('pointermove', move);
    box.addEventListener('pointerup', up);
  });
  function leaveSumEdit() {
    if (!S.sumEdit) return;
    if (document.activeElement && document.activeElement.closest && document.activeElement.closest('.ss-paper')) {
      try { document.activeElement.blur(); } catch (e) { /* ignore */ }
    }
    flushSumSave();
    S.sumEdit = false;
  }
  document.addEventListener('dblclick', (e) => {
    // double click on the header of a bag (Settings → Bags) opens / closes its note
    const bagHead = e.target.closest && e.target.closest('.bx-head[data-key], .cnote-wrap[data-key]');
    if (bagHead) {
      if (!e.target.closest('button, input, textarea')) toggleNoteLock(bagHead.dataset.key);
      return;
    }
    // double click on the header of a folder's note box starts / stops writing
    const noteHead = e.target.closest && e.target.closest('.snote-head');
    if (noteHead) {
      if (!e.target.closest('button')) toggleNoteLock(noteHead.dataset.key);
      return;
    }
    // double click on the Summary page starts writing
    const paper = e.target.closest && e.target.closest('.ss-paper');
    if (paper && S.sessTab === 'summary' && !S.sumEdit && !e.target.closest('button, a, input, textarea, .ss-paper-head, [data-action]')) {
      S.sumEdit = true;
      render();
      const ed = document.querySelector('.ss-free');
      if (ed) {
        ed.focus();
        const r = document.createRange();
        r.selectNodeContents(ed);
        r.collapse(false);
        const sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
      }
      return;
    }
    // double click on the video leaves full screen
    if (document.fullscreenElement && e.target.closest && e.target.closest('#vidslot') && !e.target.closest('.vbar, button, input, a')) {
      clearTimeout(playTap);
      document.exitFullscreen().catch(() => {});
      return;
    }
    // double click on the video goes to full screen
    if (!document.fullscreenElement && e.target.closest && e.target.closest('#zoombox.vidbox') && !e.target.closest('.vbar, button, input, a')) {
      clearTimeout(playTap);
      const slot = document.getElementById('vidslot');
      if (slot && slot.requestFullscreen) slot.requestFullscreen().catch(() => {});
      return;
    }
    const box = e.target.closest && e.target.closest('#zoombox');
    if (!box || box.classList.contains('vidbox')) return;
    clearTimeout(playTap);
    const r = box.getBoundingClientRect();
    zoomTo(S.zoom.s > 1 ? 1 : 2.5, e.clientX - r.left, e.clientY - r.top);
  });

  // drag the right edge of the left column
  document.addEventListener('pointerdown', (e) => {
    if (!e.target || e.target.id !== 'sideGrip') return;
    const side = e.target.parentElement;
    const x0 = e.clientX;
    const w0 = side.offsetWidth;
    e.target.setPointerCapture(e.pointerId);
    document.body.classList.add('resizing');
    const move = (ev) => {
      side.style.width = Math.max(200, Math.min(560, w0 + ev.clientX - x0)) + 'px';
    };
    const up = () => {
      e.target.removeEventListener('pointermove', move);
      e.target.removeEventListener('pointerup', up);
      document.body.classList.remove('resizing');
      try {
        localStorage.setItem('sideWidth', String(side.offsetWidth));
      } catch (err) {
        /* ignore */
      }
    };
    e.target.addEventListener('pointermove', move);
    e.target.addEventListener('pointerup', up);
  });

  api.onGsync((st) => {
    S.gsync = st;
    updateFoot();
    const el = document.getElementById('gsyncStatus');
    if (el) {
      el.textContent = gsyncText();
      el.className = 'status sync ' + (st ? 'st-' + st.state : '');
    }
  });
  api.onSync((st) => {
    S.sync = st;
    updateFoot();
    const el = document.getElementById('syncStatus');
    if (el) {
      el.textContent = syncText();
      el.className = 'status sync st-' + st.state;
    }
  });
  if (api.onThemesChanged) {
    api.onThemesChanged(async () => {
      const ids = Object.keys(S.noteDraft).map(Number);
      const before = new Map(ids.map((id) => [id, byId.has(id) ? byId.get(id).f.note || '' : '']));
      const sumSids = new Set([...Object.keys(S.sumDraft).map(Number), ...(S.sumEdit && S.sid ? [Number(S.sid)] : [])]);
      const sumBefore = new Map([...sumSids].map((sid) => {
        const os = session(sid);
        return [sid, os && os.summary ? Object.assign({}, os.summary) : {}];
      }));
      try {
        S.snap = await api.load();
      } catch (e) {
        return;
      }
      reindex();
      // a note you are typing right now also gets the lines the other computer added to it
      for (const id of ids) {
        if (S.noteDraft[id] === undefined || !byId.has(id)) continue;
        const had = new Set(before.get(id).split('\n'));
        const added = (byId.get(id).f.note || '').split('\n').filter((l) => l.trim() && !had.has(l) && !S.noteDraft[id].split('\n').includes(l));
        if (!added.length) continue;
        const join = (t) => [t, ...added].filter(Boolean).join('\n');
        S.noteDraft[id] = join(S.noteDraft[id]);
        if (S.proseDraft[id]) S.proseDraft[id].base = join(S.proseDraft[id].base);
      }
      for (const sid of sumSids) {
        const ns = session(sid);
        if (!ns || !ns.summary) continue;
        const prev = sumBefore.get(sid) || {};
        const curDraft = S.sumDraft[sid] ? Object.assign({}, S.sumDraft[sid]) : sessSummaryObj(ns);
        let touchedDraft = false;
        for (const fk of ['main', 'setups', 'rules', 'practice']) {
          const hadLines = new Set(sumFieldPlainText(prev[fk] || '').split('\n').map((l) => l.trim()).filter(Boolean));
          const curLines = new Set(sumFieldPlainText(curDraft[fk] || '').split('\n').map((l) => l.trim()).filter(Boolean));
          const incoming = sumFieldPlainText(ns.summary[fk] || '').split('\n').filter((l) => l.trim() && !hadLines.has(l.trim()) && !curLines.has(l.trim()));
          if (!incoming.length) continue;
          const sep = /<[a-z]/i.test(curDraft[fk] || '') ? '<br>' : '\n';
          const app = sep === '<br>' ? incoming.map(esc).join('<br>') : incoming.join('\n');
          curDraft[fk] = curDraft[fk] ? curDraft[fk] + sep + app : app;
          touchedDraft = true;
          const edEl = document.querySelector(`.sum-ed[data-sid="${sid}"][data-field="${fk}"]`);
          if (edEl) edEl.innerHTML = sanitizeSumHtml(curDraft[fk]);
        }
        if (touchedDraft && S.sumDraft[sid]) S.sumDraft[sid] = curDraft;
      }
      render();
    });
  }
  api.onQueue((n) => {
    S.queue = n;
    updateFoot();
    const el = document.getElementById('netStatus');
    if (el) {
      el.textContent = statusText();
      el.classList.toggle('busy', !!(S.progress || S.busy || S.queue));
    }
  });

  // Single source of truth for all theme skins (to remove a theme, delete 1 entry here and 1 [data-skin] block in styles.css)
  const SKINS = [
    { id: 'obsidian-gold',      name: 'Obsidian Gold',      base: 'dark',  background: '#0B0D11', panel: '#13161D', accent: '#E5B84B' },
    { id: 'tradingview-carbon', name: 'TradingView Carbon', base: 'dark',  background: '#131722', panel: '#1E222D', accent: '#2962FF' },
    { id: 'deep-sapphire',      name: 'Deep Sapphire',      base: 'dark',  background: '#080E1C', panel: '#0F172A', accent: '#38BDF8' },
    { id: 'terminal-graphite',  name: 'Terminal Graphite',  base: 'dark',  background: '#090B0E', panel: '#101318', accent: '#22D3EE' },
    { id: 'classic-charcoal',   name: 'Classic Charcoal',   base: 'dark',  background: '#131416', panel: '#1A1B1E', accent: '#E8B94A' },
    { id: 'classic-midnight',   name: 'Classic Midnight',   base: 'dark',  background: '#0C101F', panel: '#121829', accent: '#4590F7' },
    { id: 'aurora-violet',      name: 'Aurora Violet',      base: 'dark',  background: '#0D0A18', panel: '#151126', accent: '#A78BFA' },
    { id: 'copper-ember',       name: 'Copper Ember',       base: 'dark',  background: '#110C09', panel: '#1A130F', accent: '#E8894A' },
    { id: 'onyx-champagne',     name: 'Onyx Champagne',     base: 'dark',  background: '#09090A', panel: '#121214', accent: '#D9C59B' },
    { id: 'rose-noir',          name: 'Rose Noir',          base: 'dark',  background: '#110A0E', panel: '#1A1017', accent: '#F27A9F' },
    { id: 'arctic-mint',        name: 'Arctic Mint',        base: 'dark',  background: '#07110F', panel: '#0E1B18', accent: '#5EEAD4' },
    { id: 'smartag-bronze',     name: 'SmarTag Bronze',     base: 'dark',  background: '#15120E', panel: '#1D1914', accent: '#E3B454' },
    { id: 'creative-lagoon',    name: 'Creative Lagoon',    base: 'dark',  background: '#1D4F5F', panel: '#163F4D', accent: '#6CF5C2' },
    { id: 'core-dark',          name: 'Core Dark',          base: 'dark',  background: '#0B1F3D', panel: '#112B4D', accent: '#7E96AE' },
    { id: 'nordic-slate',       name: 'Nordic Slate',       base: 'light', background: '#F3F5F9', panel: '#FFFFFF', accent: '#2563EB' },
    { id: 'warm-ivory',         name: 'Warm Ivory',         base: 'light', background: '#F3EFE6', panel: '#FDFBF7', accent: '#B47B2B' },
    { id: 'classic-paper',      name: 'Classic Paper',      base: 'light', background: '#ECE7DA', panel: '#E5DEC9', accent: '#268BD2' },
    { id: 'sage-linen',         name: 'Sage Linen',         base: 'light', background: '#EBEFE6', panel: '#FAFBF7', accent: '#3F7A55' },
    { id: 'blush-porcelain',    name: 'Blush Porcelain',    base: 'light', background: '#F6EDEC', panel: '#FFFBFA', accent: '#B8465E' },
    { id: 'sky-frost',          name: 'Sky Frost',          base: 'light', background: '#E8F0F6', panel: '#FFFFFF', accent: '#0B76B8' },
    { id: 'lavender-mist',      name: 'Lavender Mist',      base: 'light', background: '#EEEBF7', panel: '#FFFFFF', accent: '#6445D6' },
    { id: 'siltstone',          name: 'Siltstone',          base: 'light', background: '#EFE8C8', panel: '#FFFBE3', accent: '#9A6B1F' },
    { id: 'core-light',         name: 'Core Light',         base: 'light', background: '#F2F2EA', panel: '#FBFBF8', accent: '#365970' },
  ];

  // ----- Study Sheet summary per session -----
  function sessSummaryObj(s) {
    if (!s) return { main: '', setups: '', rules: '', practice: '', pins: [], cards: [], poster: { headline: '', remember: '', week: '' }, videoId: null, updatedAt: '' };
    if (S.sumDraft[s.id]) return S.sumDraft[s.id];
    const x = s.summary && typeof s.summary === 'object' ? s.summary : null;
    return x ? { main: x.main || '', setups: x.setups || '', rules: x.rules || '', practice: x.practice || '', pins: Array.isArray(x.pins) ? x.pins.map(Number) : [], cards: Array.isArray(x.cards) ? x.cards.map((c) => ({ id: String(c.id), title: c.title || '', text: c.text || '', idea: c.idea || '', entry: c.entry || '', stop: c.stop || '', mistake: c.mistake || '', pins: Array.isArray(c.pins) ? c.pins.map(Number) : [] })) : [], poster: { headline: (x.poster && x.poster.headline) || '', remember: (x.poster && x.poster.remember) || '', week: (x.poster && x.poster.week) || '' }, videoId: (x.videoId !== undefined && x.videoId !== null && Number.isFinite(Number(x.videoId))) ? Number(x.videoId) : null, updatedAt: x.updatedAt || '' }
      : { main: '', setups: '', rules: '', practice: '', pins: [], cards: [], poster: { headline: '', remember: '', week: '' }, videoId: null, updatedAt: '' };
  }
  function sumSwitchHtml(active) {
    const size = picLayout();
    const b = (on, tab, extra, label, title) => `<button class="seg-b wide ${on ? 'on' : ''}" data-action="sess-tab" data-tab="${tab}"${extra} title="${title}">${label}</button>`;
    return `<span class="seg sum-switch" role="group" aria-label="Folder view">${b(active === 'grid' && size === 'grid', 'grid', ' data-size="grid"', '▦ Grid', 'Picture grid')}${b(active === 'grid' && size === 'small', 'grid', ' data-size="small"', '⊞ Small', 'Small thumbnails, about half the size')}${b(active === 'summary', 'summary', '', '≡ Summary', 'Study Sheet summary')}</span>`;
  }
  // the same two sizes on result pages (a tag, Important, Questions …)
  function resSwitchHtml() {
    const size = picLayout();
    const b = (v, label, title) => `<button class="seg-b wide ${size === v ? 'on' : ''}" data-action="res-size" data-size="${v}" aria-pressed="${size === v}" title="${title}">${label}</button>`;
    return `<span class="seg sum-switch" role="group" aria-label="Picture size">${b('grid', '▦ Grid', 'Picture grid')}${b('small', '⊞ Small', 'Small thumbnails, about half the size')}</span>`;
  }
  // tile size in picture folders, remembered apart from the video folders' choice
  function picLayout() {
    try { return localStorage.getItem('picLayout') === 'small' ? 'small' : 'grid'; } catch (e) { return 'grid'; }
  }
  function sessSummaryPlain(s) {
    if (!s) return '';
    const x = sessSummaryObj(s);
    const parts = [x.main, x.setups, x.rules, x.practice]
      .map((v) => sumFieldPlainText(v || '').trim())
      .filter(Boolean);
    for (const c of x.cards || []) {
      const ct = [c.title, c.idea, c.entry, c.stop, c.mistake, sumFieldPlainText(c.text || '')].map((v) => String(v || '').trim()).filter(Boolean).join(' · ');
      if (ct) parts.push(ct);
    }
    if (x.poster) {
      const pt = [x.poster.headline, x.poster.remember, x.poster.week].map((v) => sumFieldPlainText(v || '').trim()).filter(Boolean).join(' · ');
      if (pt) parts.push(pt);
    }
    return parts.join('\n').trim();
  }
  function sessHasSummary(s) {
    const x = sessSummaryObj(s);
    return !!(sessSummaryPlain(s) || (x.cards && x.cards.length) || (x.pins && x.pins.length) || (x.videoId !== null && x.videoId !== undefined));
  }
  function allLibraryVideos() {
    const out = [];
    for (const os of (S.snap && S.snap.sessions) || []) {
      const list = (S.snap.files[os.id] || []).filter(isVid);
      for (const v of list) out.push({ f: v, sess: os });
    }
    return out;
  }
  function sumVidListHtml(q, s) {
    const query = String(q || '').trim().toLowerCase();
    const curSum = sessSummaryObj(s);
    const items = allLibraryVideos().filter(({ f, sess }) => !query || f.name.toLowerCase().includes(query) || sess.name.toLowerCase().includes(query));
    if (!items.length) return '<div class="hint" style="padding:12px">No matching videos found.</div>';
    return items.map(({ f, sess }) => `<button class="ss-vrow ${Number(curSum.videoId) === Number(f.id) ? 'on' : ''}" data-action="sum-vid-pick" data-id="${f.id}">
      <span class="ss-vid-ic">▶</span>
      <span class="ss-vid-txt"><b>${esc(f.name)}</b><span>${esc(sess.name)}</span></span>
    </button>`).join('');
  }
  const sumTimers = {};
  function sanitizeSumHtml(raw) {
    const str = String(raw || '');
    if (!str.trim()) return '';
    // Keep legacy plain text safe & readable if no HTML tags are present
    if (!/<[a-z][\s\S]*>/i.test(str)) {
      return str.split('\n').map((l) => esc(l).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')).join('<br>');
    }
    const tpl = document.createElement('template');
    tpl.innerHTML = str;
    const allowed = new Set(['B', 'STRONG', 'I', 'EM', 'U', 'UL', 'OL', 'LI', 'BR', 'DIV', 'P']);
    const walk = (node) => {
      for (const ch of [...node.childNodes]) {
        if (ch.nodeType === 1) {
          if (!allowed.has(ch.tagName)) {
            const frag = document.createDocumentFragment();
            walk(ch);
            while (ch.firstChild) frag.appendChild(ch.firstChild);
            ch.replaceWith(frag);
          } else {
            for (const a of [...ch.attributes]) ch.removeAttribute(a.name);
            walk(ch);
          }
        }
      }
    };
    walk(tpl.content);
    return tpl.innerHTML;
  }
  function sumFieldPlainText(raw) {
    const str = String(raw || '');
    if (!/<[a-z][\s\S]*>/i.test(str) && !/&(nbsp|#160|#xa0);/i.test(str)) return str;
    const tpl = document.createElement('template');
    tpl.innerHTML = str.replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li)>/gi, '\n');
    return (tpl.content.textContent || '').replace(/\u00a0/g, ' ').replace(/\n{3,}/g, '\n\n');
  }
  // Summary 2 cards: change the cards of a session's summary (kept like the other fields: saved a moment after typing)
  function changeCards(sid, fn, now) {
    const s = session(sid);
    if (!s) return;
    const cur = Object.assign({}, sessSummaryObj(s));
    cur.cards = (cur.cards || []).map((c) => Object.assign({}, c, { pins: (c.pins || []).slice() }));
    fn(cur.cards);
    cur.updatedAt = new Date().toISOString();
    S.sumDraft[sid] = cur;
    clearTimeout(sumTimers[sid]);
    if (now) return saveSumNow(sid);
    const ind = document.getElementById('sumSaveInd');
    if (ind) ind.textContent = 'Saving…';
    sumTimers[sid] = setTimeout(() => saveSumNow(sid), 600);
  }
  function onCardInput(el) {
    const sid = Number(el.dataset.sid);
    const cid = el.dataset.cid;
    const isTitle = el.classList.contains('sc-title');
    const key = isTitle ? 'title' : el.dataset.f || 'text';
    changeCards(sid, (cards) => {
      const c = cards.find((x) => String(x.id) === String(cid));
      if (c) c[key] = el.value;
    });
    if (!isTitle) el.rows = noteRows(el.value, key === 'text' ? 3 : 1, 12);
  }
  // Summary 2 poster: headline and the two boxes
  function changePoster(sid, fn, now) {
    const s = session(sid);
    if (!s) return;
    const cur = Object.assign({}, sessSummaryObj(s));
    cur.poster = Object.assign({ headline: '', remember: '', week: '' }, cur.poster);
    fn(cur.poster);
    cur.updatedAt = new Date().toISOString();
    S.sumDraft[sid] = cur;
    clearTimeout(sumTimers[sid]);
    if (now) return saveSumNow(sid);
    const ind = document.getElementById('sumSaveInd');
    if (ind) ind.textContent = 'Saving…';
    sumTimers[sid] = setTimeout(() => saveSumNow(sid), 600);
  }
  function onPosterInput(el) {
    const f = el.dataset.pf;
    changePoster(Number(el.dataset.sid), (p) => { p[f] = el.value; });
    if (el.tagName === 'TEXTAREA') el.rows = noteRows(el.value, 3, 12);
  }
  function onSumFieldInput(el) {
    const sid = Number(el.dataset.sid);
    const field = el.dataset.field;
    const s = session(sid);
    if (!s || !field) return;
    S.sumFocusField = field;
    const cur = Object.assign({}, sessSummaryObj(s));
    const isEd = el.classList && el.classList.contains('sum-ed');
    let html = isEd ? el.innerHTML : '';
    // the editor's HTML has codes such as &amp; even without any formatting: mark it as HTML, or they are coded twice
    if (isEd && !/<[a-z]/i.test(html) && /&(amp|lt|gt|nbsp|quot|#\d+);/.test(html)) html = `<div>${html}</div>`;
    const raw = isEd ? sanitizeSumHtml(html) : el.value;
    cur[field] = sumFieldPlainText(raw).trim() ? raw : '';
    cur.updatedAt = new Date().toISOString();
    S.sumDraft[sid] = cur;
    const ind = document.getElementById('sumSaveInd');
    if (ind) ind.textContent = 'Saving…';
    clearTimeout(sumTimers[sid]);
    sumTimers[sid] = setTimeout(() => saveSumNow(sid), 600);
  }
  async function saveSumNow(sid) {
    const sum = S.sumDraft[sid];
    if (!sum || !api.setSessionSummary) return;
    clearTimeout(sumTimers[sid]);
    try {
      S.snap = await api.setSessionSummary(sid, sum);
      // keep the draft if more was typed while it was being saved
      if (S.sumDraft[sid] !== sum) return;
      delete S.sumDraft[sid];
      const ind = document.getElementById('sumSaveInd');
      if (ind) ind.textContent = '✓ Saved';
    } catch (err) {
      toast(err.message, true);
    }
  }
  function flushSumSave() {
    for (const sid of Object.keys(sumTimers)) {
      if (S.sumDraft[sid]) saveSumNow(Number(sid));
    }
  }
  function findMatchingSessionVideo(s) {
    if (!s) return null;
    const sum = sessSummaryObj(s);
    const allVids = allLibraryVideos();
    if (sum.videoId !== null && sum.videoId !== undefined) {
      const picked = allVids.find(({ f }) => Number(f.id) === Number(sum.videoId));
      if (picked) return picked;
    }
    return null;
  }
  function buildSummaryDraft(s) {
    const list = (S.snap.files[s.id] || []).filter((f) => !isVid(f));
    const tagCounts = new Map();
    const starred = [];
    const asked = [];
    const takes = [];
    for (const f of list) {
      for (const tid of f.categories || []) {
        const c = cat(tid);
        if (c) tagCounts.set(c.name, (tagCounts.get(c.name) || 0) + 1);
      }
      if (f.star) starred.push(f);
      if (f.ask) asked.push(f);
      if ((f.take || '').trim()) takes.push(`• ${f.name}: ${f.take.trim()}`);
    }
    const topTags = [...tagCounts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([n, c]) => `${n} (${c})`);
    const setupLines = [];
    if (topTags.length) setupLines.push(`Main topics: ${topTags.join(' · ')}`);
    if (takes.length) setupLines.push(...takes.slice(0, 12));
    const pracLines = asked.map((f) => `☐ ${f.name}${f.take ? ' — ' + f.take : ''}`);
    return {
      main: (s.note || '').trim(),
      setups: setupLines.join('\n'),
      rules: '',
      practice: pracLines.join('\n'),
      pins: starred.slice(0, 6).map((f) => f.id),
      updatedAt: new Date().toISOString(),
    };
  }
  function formatSumText(txt) {
    const str = String(txt || '');
    if (!str.trim()) return '';
    if (/<[a-z][\s\S]*>/i.test(str)) return `<div class="sum-rich" dir="auto">${sanitizeSumHtml(str)}</div>`;
    const lines = str.split('\n');
    return lines.map((line) => {
      const safe = esc(line).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
      if (/^##\s+/.test(line)) return `<div class="sum-h2" dir="auto">${safe.replace(/^##\s+/, '')}</div>`;
      return `<div class="sum-line" dir="auto">${safe || '&nbsp;'}</div>`;
    }).join('');
  }
  function printSummary(s) {
    const sum = sessSummaryObj(s);
    const w = window.open('', '_blank', 'width=860,height=720');
    if (!w) return toast('Could not open print preview.', true);
    const sec = (title, text) => text && text.trim() ? `<h3>${esc(title)}</h3><div class="b">${formatSumText(text)}</div>` : '';
    w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>${esc(s.name)} — Summary</title><style>body{font-family:-apple-system,system-ui,sans-serif;padding:36px 44px;color:#18181b;line-height:1.55;max-width:780px;margin:0 auto}h1{font-size:22px;margin:0 0 4px}p.m{color:#666;font-size:12px;margin:0 0 22px}h3{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#9a6b1f;border-bottom:1px solid #e5e7eb;padding-bottom:4px;margin:20px 0 8px}.sum-h2{font-weight:700;font-size:14px;margin-top:8px}.sum-line{margin:2px 0}@media print{body{padding:10px}}</style></head><body><h1>${esc(s.name)} — Study Sheet</h1><p class="m">SmarTag Session Summary${sum.updatedAt ? ' · Updated ' + esc(new Date(sum.updatedAt).toLocaleDateString()) : ''}</p>${sec('Main idea', sum.main)}${sec('Setups discussed', sum.setups)}${sec('Entry & invalidation', sum.rules)}${sec('Practice & open questions', sum.practice)}<script>setTimeout(()=>window.print(),150)<\/script></body></html>`);
    w.document.close();
  }
  function renderStudySheet(s, v2) {
    const sum = sessSummaryObj(s);
    const has = sessHasSummary(s);
    const editing = !!S.sumEdit;
    const pics = (S.snap.files[s.id] || []).filter((f) => !isVid(f));
    const picMap = new Map(pics.map((f) => [f.id, f]));
    const pinned = (sum.pins || []).map((pid) => picMap.get(Number(pid))).filter(Boolean);
    const mv = findMatchingSessionVideo(s);
    const starsCount = pics.filter((f) => f.star).length;
    const asksCount = pics.filter((f) => f.ask).length;
    const takesCount = pics.filter((f) => (f.take || '').trim()).length;
    const upd = sum.updatedAt ? new Date(sum.updatedAt).toLocaleDateString() : '';

    // Top session tag chips (top 4 most used)
    const tc = new Map();
    for (const f of pics) {
      for (const tid of f.categories || []) {
        const c = cat(tid);
        if (c && isVisible(c)) tc.set(c.id, { c, n: ((tc.get(c.id) && tc.get(c.id).n) || 0) + 1 });
      }
    }
    const topChips = [...tc.values()].sort((a, b) => b.n - a.n).slice(0, 4)
      .map(({ c }) => `<span class="chip" style="${chipStyle(c)}">${esc(c.name)}</span>`).join('');

    const section = (key, title, placeholder, extraHtml) => {
      const val = sum[key] || '';
      const hasVal = !!sumFieldPlainText(val).trim();
      if (!editing && !hasVal) return '';
      return `<section class="ss-sec">
        <div class="ss-sec-h"><span>${esc(title)}</span>${key === 'practice' && !editing ? '<span class="ss-sec-sub">Click to tick ✓</span>' : ''}</div>
        ${editing
          ? `<div class="sum-ed" contenteditable="true" data-sid="${s.id}" data-field="${key}" dir="auto">${sanitizeSumHtml(val)}</div>${extraHtml || ''}`
          : (extraHtml || `<div class="ss-body">${formatSumText(val)}</div>`)}
      </section>`;
    };

    // Parse checklist lines inside Practice & open questions
    const pLines = sumFieldPlainText(sum.practice || '').split('\n');
    const chkItems = [];
    const plainPractice = [];
    pLines.forEach((ln, idx) => {
      if (/^\s*(☑|\[x\]|[-*]\s*\[x\])/i.test(ln)) {
        chkItems.push({ idx, done: true, text: ln.replace(/^\s*(☑|[-*]?\s*\[x\])\s*/i, '') });
      } else if (/^\s*(☐|\[\s\]|[-*]\s*\[\s\])/.test(ln)) {
        chkItems.push({ idx, done: false, text: ln.replace(/^\s*(☐|[-*]?\s*\[\s\])\s*/, '') });
      } else if (ln.trim()) {
        plainPractice.push(ln);
      }
    });
    const doneCnt = chkItems.filter((x) => x.done).length;
    const pct = chkItems.length ? Math.round((doneCnt / chkItems.length) * 100) : 0;
    const practiceReadHtml = chkItems.length
      ? `<div class="ss-prog"><div class="ss-prog-track"><i style="width:${pct}%"></i></div><span>${doneCnt} / ${chkItems.length} done</span></div>
         <div class="ss-chks">${chkItems.map((it) => `<button class="ss-chk ${it.done ? 'done' : ''}" data-action="sum-chk-toggle" data-idx="${it.idx}" dir="auto"><span class="ss-chk-b">${it.done ? '✓' : ''}</span><span class="ss-chk-t">${esc(it.text).replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')}</span></button>`).join('')}</div>
         ${plainPractice.length ? `<div class="ss-body" style="margin-top:8px">${formatSumText(plainPractice.join('\n'))}</div>` : ''}`
      : `<div class="ss-body">${formatSumText(sum.practice || '')}</div>`;
    const addChkRow = `<div class="ss-add-chk"><input id="sumNewChk" data-keep="chk-${s.id}" placeholder="Add a practice task or open question…"><button class="btn small" data-action="sum-chk-add">+ Add</button></div>`;

    // Summary 2, three views: board (A), poster (B), lecture story (C)
    const v2view = v2 ? (['board', 'poster', 'story'].includes(S.s2view) ? S.s2view : 'board') : '';
    const cardsArr = sum.cards || [];
    const legacySetups = sumFieldPlainText(sum.setups || '').trim();
    const FLD = [['idea', 'Idea'], ['entry', 'Entry'], ['stop', 'Stop'], ['mistake', 'Mistake']];
    const cardHtml = (c) => {
      const pcs = (c.pins || []).map((pid) => picMap.get(Number(pid))).filter(Boolean);
      const imgOf = (f) => `<img loading="lazy" alt="" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}" data-action="view" data-id="${f.id}" title="${esc(f.name)}">`;
      const unpin = (f) => (editing ? `<button class="sc-unpin" data-action="sc-pin-toggle" data-cid="${esc(c.id)}" data-id="${f.id}" title="Unpin" aria-label="Unpin">×</button>` : '');
      const big = pcs[0] ? `<span class="sc-big">${imgOf(pcs[0])}${unpin(pcs[0])}</span>` : '';
      const rest = pcs.slice(1).map((f) => `<span class="sc-th">${imgOf(f)}${unpin(f)}</span>`).join('');
      const pinBtn = editing ? `<button class="sc-add-pin" data-action="sc-pin-open" data-cid="${esc(c.id)}">+ pin</button>` : '';
      const tcs = new Map();
      pcs.forEach((f) => (f.categories || []).forEach((tid) => { const t = cat(tid); if (t && isVisible(t)) tcs.set(t.id, t); }));
      const chips = [...tcs.values()].slice(0, 5).map((t) => `<span class="chip" style="${chipStyle(t)}">${esc(t.name)}</span>`).join('');
      const fieldsR = FLD.filter(([k]) => (c[k] || '').trim()).map(([k, l]) => `<i>${l}</i><b dir="auto">${esc(c[k])}</b>`).join('');
      return `<div class="sc-card sb-col">
        ${big}${rest || pinBtn ? `<div class="sc-pins">${rest}${pinBtn}</div>` : ''}
        ${editing
          ? `<div class="sc-edit-h"><input class="sc-title" data-sid="${s.id}" data-cid="${esc(c.id)}" value="${esc(c.title)}" placeholder="Setup name, for example OTE entry" dir="auto" autocomplete="off"><button class="ss-unpin sc-del" data-action="sc-del" data-cid="${esc(c.id)}" title="Delete this setup" aria-label="Delete this setup">×</button></div>
             ${chips ? `<div class="sb-chips">${chips}</div>` : ''}
             <div class="sb-fld">${FLD.map(([k, l]) => `<i>${l}</i><textarea class="sc-fld" data-sid="${s.id}" data-cid="${esc(c.id)}" data-f="${k}" rows="${noteRows(c[k], 1, 6)}" dir="auto">${esc(c[k])}</textarea>`).join('')}</div>
             <textarea class="sc-text" data-sid="${s.id}" data-cid="${esc(c.id)}" rows="${noteRows(c.text, 2, 12)}" placeholder="More notes: what the teacher said…" dir="auto">${esc(c.text)}</textarea>`
          : `${c.title ? `<div class="sc-title-r" dir="auto">${esc(c.title)}</div>` : ''}${chips ? `<div class="sb-chips">${chips}</div>` : ''}${fieldsR ? `<div class="sb-fld">${fieldsR}</div>` : ''}${c.text.trim() ? `<div class="ss-body">${formatSumText(c.text)}</div>` : ''}${!c.title && !fieldsR && !c.text.trim() && !pcs.length ? '<div class="hint" style="font-size:11px">Empty setup. Click Edit to fill it.</div>' : ''}`}
      </div>`;
    };
    const legacyCard = '';
    // earlier setup cards (from the Summary 2 test) stay visible; nothing new is created here
    const boardHtml = cardsArr.length
      ? `<section class="ss-sec"><div class="ss-sec-h"><span>Earlier setup cards</span></div>
          <div class="sc-board">${cardsArr.map(cardHtml).join('')}</div></section>`
      : '';

    const setupsCardsHtml = boardHtml;
    const hasTxt = (k) => !!sumFieldPlainText(sum[k] || '').trim();
    const mainArea = editing
      ? `<div class="sum-ed ss-free" contenteditable="true" data-sid="${s.id}" data-field="main" data-ph="Write anything here…" dir="auto">${sanitizeSumHtml(sum.main || '')}</div>`
      : (hasTxt('main') ? `<div class="ss-body ss-free-r" title="Double-click to write">${formatSumText(sum.main || '')}</div>` : '<div class="hint" style="font-size:12px">Nothing written yet. Double-click here and write anything.</div>');
    const shc = sumHeadColors();
    const headCol = editing ? shc.edit : shc.read;
    const hasFade = !!(headCol && headCol !== 'none');
    const sheetInner = `<div class="ss-paper-head${editing ? ' is-edit' : ' is-read'}${hasFade ? ' has-fade' : ''}"${hasFade ? ` style="--ss-hc:${headCol}"` : ''}>
          <div class="ss-ph-l">
            <h2>${sessTopBag(s) ? `<span class="ss-bag">${esc(sessTopBag(s))} ›</span> ` : ''}${esc(s.name)}</h2>
            <div class="ss-meta">
              ${upd ? `<span>Updated ${esc(upd)}</span><span>·</span>` : ''}
              ${topChips}
              <span>${topChips ? '· ' : ''}★${starsCount} · ?${asksCount}</span>
            </div>
          </div>
          <div class="ss-ph-r">
            ${editing ? `<span class="ss-fmt">
              <button data-action="sum-fmt" data-fmt="b" title="Bold (⌘B)" aria-label="Bold"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 4h8a4 4 0 0 1 0 8H6zM6 12h9a4 4 0 0 1 0 8H6z"/></svg></button>
              <button data-action="sum-fmt" data-fmt="i" title="Italic / Kursiv (⌘I)" aria-label="Italic"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="4" x2="10" y2="4"/><line x1="14" y1="20" x2="5" y2="20"/><line x1="15" y1="4" x2="9" y2="20"/></svg></button>
              <button data-action="sum-fmt" data-fmt="li" title="Bullet list" aria-label="Bullet list"><svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="9" y1="6" x2="20" y2="6"/><line x1="9" y1="12" x2="20" y2="12"/><line x1="9" y1="18" x2="20" y2="18"/><circle cx="4.5" cy="6" r="1.2" fill="currentColor"/><circle cx="4.5" cy="12" r="1.2" fill="currentColor"/><circle cx="4.5" cy="18" r="1.2" fill="currentColor"/></svg></button>
            </span>` : ''}
            ${editing ? `<span class="ss-mode-lbl"${hasFade ? ` style="color:${headCol}"` : ''}>✎ Editing</span>` : ''}
            <span class="ss-save" id="sumSaveInd">${S.sumDraft[s.id] ? 'Saving…' : (has ? '✓ Saved' : '')}</span>
            ${editing ? '<button class="ss-done-btn" data-action="sum-edit-toggle" title="Finish editing (Esc)">Done · Esc</button>' : ''}
          </div>
        </div>
        ${mainArea}
        ${legacySetups ? section('setups', 'Setups (earlier text)', '') : ''}${setupsCardsHtml}
        ${hasTxt('rules') ? section('rules', 'Entry & invalidation', '') : ''}
        ${hasTxt('practice') || chkItems.length ? section('practice', 'Practice & open questions', '', editing ? addChkRow : practiceReadHtml) : ''}`;

    const vidPicker = S.sumVidOpen
      ? `<div class="ss-pin-modal" data-action="sum-vid-bg">
          <div class="ss-pin-box ss-vid-box">
            <div class="ss-pin-head"><b>Select lecture video</b><button class="btn small" data-action="sum-vid-open">Close</button></div>
            <div class="ss-vid-search"><input id="sumVidSearch" type="search" value="${esc(S.sumVidQ || '')}" placeholder="Search videos…" autocomplete="off"></div>
            <div class="ss-vid-list" id="sumVidList">${sumVidListHtml(S.sumVidQ, s)}</div>
          </div>
        </div>`
      : '';

    const pinPicker = S.sumPinOpen
      ? `<div class="ss-pin-modal" data-action="sum-pin-bg">
          <div class="ss-pin-box">
            <div class="ss-pin-head"><b>Pin charts from ${esc(s.name)}</b><button class="btn small" data-action="sum-pin-open">Done</button></div>
            <div class="ss-pin-grid">${pics.map((f) => {
              const on = (sum.pins || []).includes(f.id);
              return `<button class="ss-pp ${on ? 'on' : ''}" data-action="sum-pin-toggle" data-id="${f.id}">
                <img loading="lazy" alt="" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}">
                <span>${f.star ? '★ ' : ''}${esc(f.name)}</span>
              </button>`;
            }).join('')}</div>
          </div>
        </div>`
      : '';

    const scCard = S.scPin ? cardsArr.find((c) => String(c.id) === String(S.scPin)) : null;
    const scPicker = scCard
      ? `<div class="ss-pin-modal" data-action="sc-pin-bg">
          <div class="ss-pin-box">
            <div class="ss-pin-head"><b>Pin charts to ${esc(scCard.title || 'this setup')}</b><button class="btn small" data-action="sc-pin-close">Done</button></div>
            <div class="ss-pin-grid">${pics.map((f) => {
              const on = (scCard.pins || []).includes(f.id);
              return `<button class="ss-pp ${on ? 'on' : ''}" data-action="sc-pin-toggle" data-cid="${esc(scCard.id)}" data-id="${f.id}">
                <img loading="lazy" alt="" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}">
                <span>${f.star ? '★ ' : ''}${esc(f.name)}</span>
              </button>`;
            }).join('')}</div>
          </div>
        </div>`
      : '';
    return `<div class="ss-wrap">
      <div class="ss-grid">
        <article class="ss-paper">${sheetInner}</article>
        ${`<aside class="ss-side">
          <div class="ss-side-h">
            <span>Matching lecture</span>
            <button class="ss-hbtn" data-action="sum-vid-open">${mv ? 'Change' : 'Select'}</button>
          </div>
          ${mv ? `<div class="ss-vid-wrap">
            <button class="ss-vid" data-action="open-linked-vid" data-id="${mv.f.id}" data-t="" title="Open ${esc(mv.f.name)}">
              <span class="ss-vid-ic">▶</span>
              <span class="ss-vid-txt"><b>${esc(mv.f.name)}</b><span>${esc(mv.sess.name)}</span></span>
            </button>
            <button class="ss-vid-x" data-action="sum-vid-clear" title="Remove linked video" aria-label="Remove linked video">×</button>
          </div>` : `<button class="btn small" style="width:100%;justify-content:center" data-action="sum-vid-open">▶ Select video from folder</button>`}
          <div class="ss-side-h" style="margin-top:8px"><span>Key charts</span><span>${pinned.length}</span></div>
          ${pinned.map((f) => `<div class="ss-pcard">
            <img loading="lazy" alt="" src="kimg://grid/${f.id}?v=${encodeURIComponent(f.modified || 0)}" data-action="view" data-id="${f.id}">
            <div class="ss-pc-f"><b>${f.star ? '★ ' : ''}${esc(f.name)}</b><button class="ss-unpin" data-action="sum-pin-toggle" data-id="${f.id}" title="Unpin" aria-label="Unpin">×</button></div>
            ${f.take ? `<div class="ss-pc-t">${esc(f.take)}</div>` : ''}
          </div>`).join('') || '<div class="hint" style="font-size:11px">No charts pinned yet.</div>'}
          <button class="btn small" style="width:100%;justify-content:center" data-action="sum-pin-open">+ Pin charts</button>
        </aside>`}
      </div>
      ${pinPicker}
      ${vidPicker}
      ${scPicker}
    </div>`;
  }

  const SUM_HEAD_DEFAULTS = { read: '#2fd180', edit: '#e8b94a' };
  function sumHeadColors() {
    try {
      const v = JSON.parse(localStorage.getItem('smartag.sumHeadColors') || '{}') || {};
      return {
        read: v.read === 'none' ? 'none' : (isHex(v.read) ? v.read : SUM_HEAD_DEFAULTS.read),
        edit: v.edit === 'none' ? 'none' : (isHex(v.edit) ? v.edit : SUM_HEAD_DEFAULTS.edit),
      };
    } catch (e) {
      return { ...SUM_HEAD_DEFAULTS };
    }
  }
  function setSumHeadColor(mode, color) {
    if (mode !== 'read' && mode !== 'edit') return;
    const cur = sumHeadColors();
    if (color === 'none') cur[mode] = 'none';
    else if (isHex(color)) cur[mode] = color;
    else cur[mode] = SUM_HEAD_DEFAULTS[mode];
    try { localStorage.setItem('smartag.sumHeadColors', JSON.stringify(cur)); } catch (e) { /* ignore */ }
  }

  function sessNoteHoverOn() {
    try { return localStorage.getItem('smartag.sessNoteHover') !== '0'; } catch (e) { return true; }
  }
  function skinNow() {
    try {
      const s = localStorage.getItem('skin');
      if (s && SKINS.some((x) => x.id === s)) return s;
      const legacy = localStorage.getItem('look');
      if (legacy === 'paper') return 'classic-paper';
      if (legacy === 'light') return 'nordic-slate';
    } catch (e) { /* ignore */ }
    return 'classic-charcoal';
  }
  function skinObj() {
    const id = skinNow();
    return SKINS.find((x) => x.id === id) || SKINS[4];
  }
  function lookNow() {
    return skinObj().base;
  }
  function applySkin() {
    const s = skinObj();
    document.documentElement.setAttribute('data-skin', s.id);
    document.documentElement.setAttribute('data-theme', s.base);
    document.documentElement.removeAttribute('data-look');
  }
  const applyLook = applySkin;

  function fieldStyle() {
    try {
      const v = localStorage.getItem('smartag.fieldStyle');
      return v === 'dashed' || v === 'off' ? v : 'fade';
    } catch (e) { return 'fade'; }
  }
  function applyFieldStyle() {
    document.documentElement.dataset.fieldstyle = fieldStyle();
  }
  function keyStyle() {
    try {
      return localStorage.getItem('smartag.keyStyle') === 'sup' ? 'sup' : 'cap';
    } catch (e) { return 'cap'; }
  }
  function applyKeyStyle() {
    document.documentElement.dataset.keystyle = keyStyle();
  }

  const SINGLE_PANEL_DEFAULT = '#e8b94a';
  function singlePanelOn() {
    try { return localStorage.getItem('smartag.singlePanel') === '1'; } catch (e) { return false; }
  }
  function singlePanelColor() {
    try {
      const c = localStorage.getItem('smartag.singlePanelColor');
      return isHex(c) ? c : SINGLE_PANEL_DEFAULT;
    } catch (e) { return SINGLE_PANEL_DEFAULT; }
  }
  function applyPanelColor() {
    const on = singlePanelOn();
    document.documentElement.dataset.panelmono = on ? '1' : '0';
    if (on) document.documentElement.style.setProperty('--panel-uni', singlePanelColor());
    else document.documentElement.style.removeProperty('--panel-uni');
  }

  // nothing to show yet (no kDrive, no folder): the app opens anyway, in Settings → Library
  async function openEmpty(tab) {
    S.mode = 'app';
    S.snap = { sessions: [], files: {}, categories: [] };
    S.sid = null;
    S.sel = new Set();
    S.viewer = null;
    S.sync = null;
    reindex();
    try {
      localStorage.setItem('settingsTab', tab || 'library');
    } catch (e) {
      /* ignore */
    }
    S.view = 'settings';
    render();
    await loadGoogle();
    render();
  }

  async function boot() {
    applyLook();
    applyFieldStyle();
    applyKeyStyle();
    applyPanelColor();
    try {
      localStorage.removeItem('sessionGroups'); // the old rule groups are gone for good
    } catch (e) {
      /* ignore */
    }
    S.status = await api.status();
    if (api.knownFolders) addFolderInfo(await api.knownFolders().catch(() => []), true); // from before names were remembered
    if (!S.status.configured) return openEmpty();
    S.mode = 'app';
    loadGoogle().then(() => S.google && S.google.syncOn && render());
    api.ocrState().then((st) => {
      S.ocr = { on: !!st.on, status: st.status };
      S.sugg = st.sugg || {};
      if (st.on) render();
    }).catch(() => {}); // shows the Google Drive save line on the left
    try {
      S.snap = await api.load();
    } catch (e) {
      S.snap = { sessions: [], files: {}, categories: [] };
    }
    reindex();
    S.sid = S.snap.sessions.length ? S.snap.sessions[S.snap.sessions.length - 1].id : null;
    S.view = 'home';
    render();
    try {
      const r = await api.syncStart();
      S.sync = r.status;
      if (r.gstatus) S.gsync = r.gstatus;
      if (r.result === 'downloaded') {
        S.snap = r.snap;
        reindex();
        toast('Your themes were loaded from ' + (r.gstatus && /Google/.test(r.gstatus.text || '') && /loaded/.test(r.gstatus.text) ? 'Google Drive' : 'kDrive'));
      }
    } catch (e) {
      /* themes stay as they are on this Mac */
    }
    await refresh(false);
    if (!S.sid && S.snap.sessions.length) {
      S.sid = S.snap.sessions[S.snap.sessions.length - 1].id;
      render();
    }
  }

  boot().catch((e) => {
    root.innerHTML = `<div class="center-msg">Could not start: ${esc(e.message)}</div>`;
  });
})();
