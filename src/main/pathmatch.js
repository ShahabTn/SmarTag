// Finding your files again when the drive changes.
//
// A tag belongs to a picture, not to a file ID. kDrive, Google Drive and the Mac give the
// same picture three different IDs, so the path is what we really go by:
//
//   03_Level 02-B / 01_Pictures  (1-30) / 02_260105 / 0240.png
//
// We compare paths from the file name upwards and take the longest agreement. That way it
// does not matter how much sits above the part you connected, and renaming a folder high up
// changes nothing. Upper/lower case, double spaces and the kind of slash are ignored.

const MIN_PARTS = 2; // a file name alone is not a path match: at least its folder must agree too
const MAX_PARTS = 6;

// '03_Level 02-B/01_Pictures  (1-30)/02_260105/0240.png' -> ['03_level 02-b', ..., '0240.png']
function parts(path) {
  return String(path || '')
    .split(/[\\/]+/)
    .map((s) => s.trim().replace(/\s+/g, ' ').toLowerCase())
    .filter(Boolean);
}

// how many trailing parts two paths have in common
function suffixScore(a, b) {
  const x = parts(a);
  const y = parts(b);
  let n = 0;
  while (n < x.length && n < y.length && x[x.length - 1 - n] === y[y.length - 1 - n]) n++;
  return n;
}

// the path of a tagged entry, also for entries saved before paths were kept
function entryPath(p) {
  if (p.path) return p.path;
  return [p.session || '', p.name || ''].filter(Boolean).join('/');
}

function parent(path) {
  const x = parts(path);
  x.pop();
  return x.join('/');
}

function lastPart(path) {
  const x = parts(path);
  return x[x.length - 1] || '';
}

// files indexed by their path endings, so a lookup is one map read
function index(files) {
  const byEnd = new Map(); // 'folder/name' (k parts) -> files
  const byName = new Map();
  for (const f of files) {
    const x = parts(f.path || (f.session || '') + '/' + (f.name || ''));
    for (let k = 1; k <= Math.min(MAX_PARTS, x.length); k++) {
      const key = x.slice(x.length - k).join('/');
      if (!byEnd.has(key)) byEnd.set(key, []);
      byEnd.get(key).push(f);
    }
    const n = x[x.length - 1] || '';
    if (!byName.has(n)) byName.set(n, []);
    byName.get(n).push(f);
  }
  return { byEnd, byName };
}

// Matches tagged entries to the files found in the drive you just connected.
//   entries: [[id, { name, session, size, path }]]
//   files:   [{ id, name, session, size, path }]
// Nothing is deleted here: an entry that is not found is only reported as missing.
function match(entries, files, idSet) {
  const ix = index(files);
  const taken = new Set();
  const used = idSet || new Set(files.map((f) => String(f.id)));
  const plan = [];
  const r = { total: 0, live: 0, byPath: 0, bySize: 0, byRename: 0, unclear: [], missing: [], renames: [] };
  const pathOf = (f) => f.path || (f.session || '') + '/' + (f.name || '');
  const free = (f) => !taken.has(String(f.id));
  const claim = (fid, p, f, how) => {
    taken.add(String(f.id));
    plan.push([fid, f]);
    r[how]++;
    const from = parent(entryPath(p));
    const to = parent(pathOf(f));
    if (from && to && from !== to) {
      if (!moves.has(from)) moves.set(from, new Map());
      const m = moves.get(from);
      m.set(to, (m.get(to) || 0) + 1);
    }
  };
  const moves = new Map(); // what the matches tell us about renamed folders

  // 1. the file is still there under the same ID
  let left = [];
  for (const [fid, p] of entries) {
    r.total++;
    if (used.has(String(fid))) {
      r.live++;
      taken.add(String(fid));
      continue;
    }
    left.push([fid, p]);
  }

  // 2. the longest path ending that fits exactly one free file
  let rest = [];
  for (const [fid, p] of left) {
    const x = parts(entryPath(p));
    let hit = null;
    for (let k = Math.min(MAX_PARTS, x.length); k >= MIN_PARTS && !hit; k--) {
      const cands = (ix.byEnd.get(x.slice(x.length - k).join('/')) || []).filter(free);
      if (cands.length === 1) hit = cands[0];
      else if (cands.length > 1) break; // still several: a shorter ending cannot be clearer
    }
    if (hit) claim(fid, p, hit, 'byPath');
    else rest.push([fid, p]);
  }

  // 3. the same file name and the same size, when that is the only one that fits
  left = rest;
  rest = [];
  for (const [fid, p] of left) {
    const named = (ix.byName.get(lastPart(entryPath(p))) || []).filter(free);
    const sized = p.size > 0 ? named.filter((f) => f.size === p.size) : [];
    if (sized.length === 1) claim(fid, p, sized[0], 'bySize');
    // the name alone is only enough when we never knew the size: a file of the same name in
    // another folder with a different size is a different picture, so we rather ask
    else if (!(p.size > 0) && named.length === 1) claim(fid, p, named[0], 'bySize');
    else rest.push([fid, p]);
  }

  // 4. what we learned: folder A is now folder B
  const renameOf = new Map();
  for (const [from, m] of moves) {
    const sorted = [...m.entries()].sort((a, b) => b[1] - a[1]);
    if (sorted.length === 1) {
      renameOf.set(from, sorted[0][0]);
      r.renames.push({ from, to: sorted[0][0], files: sorted[0][1] });
    }
  }

  // 5. the rest, in the folder we now know the new name of
  for (const [fid, p] of rest) {
    const to = renameOf.get(parent(entryPath(p)));
    const hit = to ? (ix.byEnd.get(lastPart(to) + '/' + lastPart(entryPath(p))) || []).filter(free) : [];
    if (hit.length === 1) {
      claim(fid, p, hit[0], 'byRename');
      continue;
    }
    const item = { id: String(fid), name: p.name || '(unknown name)', session: p.session || '', path: entryPath(p) };
    const named = (ix.byName.get(lastPart(entryPath(p))) || []).filter(free);
    // tags of a file that is not here are kept as they are; we only report
    if (named.length > 1) r.unclear.push(item);
    else r.missing.push(item);
  }
  return { plan, report: r };
}

module.exports = { parts, suffixScore, entryPath, parent, lastPart, index, match, MIN_PARTS };
