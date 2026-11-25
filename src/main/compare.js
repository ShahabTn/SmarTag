// Backup check: compares a kDrive folder with its copy in Google Drive by path + file name (+ size).
// Read-only on both sides.

const { THEMES_FILE_NAME } = require('./kdrive');

const IGNORE = new Set([THEMES_FILE_NAME, '.DS_Store', 'Thumbs.db', 'desktop.ini', 'Icon\r']);
const ignored = (path) => {
  const name = path.split('/').pop();
  return IGNORE.has(name) || name.startsWith('~$') || name.startsWith('._');
};
const key = (p) => p.normalize('NFC').toLowerCase();

// every file below a kDrive folder, with its path relative to that folder
async function walkKDrive(kd, folderId, onProgress = () => {}, prefix = '', acc = { files: [], dirs: [] }) {
  const kids = await kd.listChildren(folderId);
  for (const k of kids) {
    const p = prefix ? prefix + '/' + k.name : k.name;
    if (k.type === 'dir') {
      acc.dirs.push(p);
      onProgress(p);
      await walkKDrive(kd, k.id, onProgress, p, acc);
    } else acc.files.push({ path: p, size: k.size });
  }
  return acc;
}

// k, g: { files: [{ path, size, mime? }], dirs: [path] }
function compareTrees(k, g) {
  const gMap = new Map();
  const dupes = [];
  for (const f of g.files) {
    if (ignored(f.path)) continue;
    const kk = key(f.path);
    if (gMap.has(kk)) dupes.push(f.path);
    else gMap.set(kk, f);
  }
  const missing = [];
  const sizeDiff = [];
  let ok = 0;
  let kCount = 0;
  const seen = new Set();
  for (const f of k.files) {
    if (ignored(f.path)) continue;
    kCount++;
    const kk = key(f.path);
    const gf = gMap.get(kk);
    if (!gf) {
      missing.push({ path: f.path, size: f.size });
      continue;
    }
    seen.add(kk);
    // Google Docs/Sheets have no size; a size of 0 in one place only is suspicious too
    if (gf.size !== null && gf.size !== undefined && f.size !== null && f.size !== undefined && Number(gf.size) !== Number(f.size)) {
      sizeDiff.push({ path: f.path, kSize: f.size, gSize: gf.size });
    } else ok++;
  }
  const onlyInGoogle = [];
  for (const [kk, f] of gMap) if (!seen.has(kk)) onlyInGoogle.push({ path: f.path, size: f.size });
  // folders that are missing completely (handy summary)
  const gDirs = new Set(g.dirs.map(key));
  const missingDirs = k.dirs.filter((d) => !gDirs.has(key(d)) && !k.dirs.some((p) => p !== d && d.startsWith(p + '/') && !gDirs.has(key(p))));
  const byPath = (a, b) => a.path.localeCompare(b.path, undefined, { numeric: true });
  return {
    at: Date.now(),
    counts: { kFiles: kCount, gFiles: gMap.size, ok, missing: missing.length, sizeDiff: sizeDiff.length, onlyInGoogle: onlyInGoogle.length, missingDirs: missingDirs.length, dupes: dupes.length },
    missing: missing.sort(byPath),
    sizeDiff: sizeDiff.sort(byPath),
    onlyInGoogle: onlyInGoogle.sort(byPath),
    missingDirs: missingDirs.sort(),
    dupes: dupes.sort(),
  };
}

const fmtSize = (n) => {
  if (n === null || n === undefined) return '—';
  n = Number(n);
  if (n < 1024) return n + ' B';
  if (n < 1048576) return (n / 1024).toFixed(1) + ' KB';
  if (n < 1073741824) return (n / 1048576).toFixed(1) + ' MB';
  return (n / 1073741824).toFixed(2) + ' GB';
};

// document spec for PDF / Word / Excel (see docs.js)
function toSpec(pair, r) {
  const c = r.counts;
  const when = new Date(r.at).toISOString().replace('T', ' ').slice(0, 16);
  return {
    title: 'SmarTag — backup check',
    meta: `kDrive: ${pair.kPath}   ↔   Google Drive: ${pair.gPath}   ·   checked ${when} UTC`,
    chips: [
      { text: `Missing in Google Drive: ${c.missing}`, color: '#e5484d' },
      { text: `Different size: ${c.sizeDiff}`, color: '#f2a52b' },
      { text: `Only in Google Drive: ${c.onlyInGoogle}`, color: '#999999' },
      { text: `OK: ${c.ok} of ${c.kFiles}`, color: '#30a46c' },
    ],
    sections: [
      { heading: `Missing in Google Drive (${c.missing})`, color: '#e5484d', columns: ['File', 'Size in kDrive'], widths: [80, 20], rows: r.missing.map((f) => [f.path, fmtSize(f.size)]), empty: 'Nothing missing — every kDrive file is in Google Drive.' },
      { heading: `Different size (${c.sizeDiff})`, color: '#c47f00', columns: ['File', 'kDrive', 'Google Drive'], widths: [64, 18, 18], rows: r.sizeDiff.map((f) => [f.path, fmtSize(f.kSize), fmtSize(f.gSize)]), empty: 'No size differences.' },
      { heading: `Only in Google Drive (${c.onlyInGoogle})`, color: '#666666', columns: ['File', 'Size'], widths: [80, 20], rows: r.onlyInGoogle.map((f) => [f.path, fmtSize(f.size)]), empty: 'Nothing extra in Google Drive.' },
    ],
  };
}

module.exports = { walkKDrive, compareTrees, toSpec, fmtSize };
