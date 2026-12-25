/* Session groups for the left column.
   rules = { mode: 'auto10' }                       default: 01–10, 11–20 … (by the number at the start
                                                    of the folder name); video-only sessions → "Videos";
                                                    sessions without a number → "Other"
   rules = { mode: 'custom', groups: [ {...} ] }    your own groups, first matching rule wins:
     { id, name, type: 'range',    from, to }       session number from … to …
     { id, name, type: 'contains', text }           folder name contains …
     { id, name, type: 'manual',   ids: [..], rootIds: [..] }   picked by hand: sessions, and/or every session
                                                    inside folders you added for this group
     { id, name, type: 'root',     rootId }         everything in one library folder
   Sessions that fit no group go to "Other". */
(function (root) {
  'use strict';

  const pad = (n) => String(n).padStart(2, '0');

  function sessionNumber(name) {
    const m = /^\s*(\d+)/.exec(name || '');
    return m ? parseInt(m[1], 10) : null;
  }

  const isVideoSession = (s) => s.count > 0 && s.videos === s.count;

  function byNumber(a, b) {
    const na = sessionNumber(a.name);
    const nb = sessionNumber(b.name);
    if (na !== null && nb !== null && na !== nb) return na - nb;
    return String(a.name).localeCompare(String(b.name), undefined, { numeric: true });
  }

  function matches(g, s) {
    const n = sessionNumber(s.name);
    switch (g.type) {
      case 'range':
        return n !== null && n >= Number(g.from) && n <= Number(g.to);
      case 'contains':
        return !!String(g.text || '').trim() && String(s.name).toLowerCase().includes(String(g.text).trim().toLowerCase());
      case 'manual':
        return (g.ids || []).map(Number).indexOf(Number(s.id)) >= 0 || (g.rootIds || []).map(Number).indexOf(Number(s.rootId)) >= 0;
      case 'root':
        return Number(s.rootId) === Number(g.rootId);
      default:
        return false;
    }
  }

  function autoGroups(sessions) {
    const out = [];
    const tens = new Map();
    const vids = [];
    const other = [];
    for (const s of sessions) {
      if (isVideoSession(s)) {
        vids.push(s);
        continue;
      }
      const n = sessionNumber(s.name);
      if (n === null || n < 1) {
        other.push(s);
        continue;
      }
      const k = Math.floor((n - 1) / 10);
      if (!tens.has(k)) tens.set(k, []);
      tens.get(k).push(s);
    }
    [...tens.keys()]
      .sort((a, b) => a - b)
      .forEach((k) => {
        const from = k * 10 + 1;
        out.push({ key: 'auto:' + from, name: `Sessions ${pad(from)}–${pad(from + 9)}`, sessions: tens.get(k).sort(byNumber) });
      });
    if (vids.length) out.push({ key: 'auto:videos', name: 'Videos', sessions: vids.sort(byNumber) });
    if (other.length) out.push({ key: 'auto:other', name: 'Other', sessions: other.sort(byNumber) });
    return out;
  }

  function buildGroups(sessions, rules) {
    sessions = sessions || [];
    if (!rules || rules.mode !== 'custom') return autoGroups(sessions);
    const out = [];
    const used = new Set();
    for (const g of rules.groups || []) {
      const list = sessions.filter((s) => !used.has(s.id) && matches(g, s));
      list.forEach((s) => used.add(s.id));
      out.push({ key: 'g:' + g.id, name: g.name || 'Group', sessions: list.sort(byNumber), rule: g });
    }
    const rest = sessions.filter((s) => !used.has(s.id));
    if (rest.length) out.push({ key: 'g:other', name: 'Other', sessions: rest.sort(byNumber) });
    return out;
  }

  // the automatic groups written out as editable rules
  function tensAsRules(sessions) {
    let max = 0;
    let hasVideos = false;
    for (const s of sessions || []) {
      if (isVideoSession(s)) hasVideos = true;
      else max = Math.max(max, sessionNumber(s.name) || 0);
    }
    const groups = [];
    let id = Date.now();
    if (hasVideos) groups.push({ id: id++, name: 'Videos', type: 'manual', ids: sessions.filter(isVideoSession).map((s) => s.id) });
    for (let from = 1; from <= Math.max(max, 10); from += 10) groups.push({ id: id++, name: `Sessions ${pad(from)}–${pad(from + 9)}`, type: 'range', from, to: from + 9 });
    return groups;
  }

  function perFolder(roots) {
    let id = Date.now();
    return (roots || []).map((r) => ({ id: id++, name: r.name, type: 'root', rootId: r.id }));
  }

  function describe(g, roots) {
    switch (g.type) {
      case 'range':
        return `number ${g.from} to ${g.to}`;
      case 'contains':
        return `name contains “${g.text || ''}”`;
      case 'manual':
        return `${(g.ids || []).length + (g.rootIds || []).length} picked by hand`;
      case 'root': {
        const r = (roots || []).find((x) => Number(x.id) === Number(g.rootId));
        return `folder “${r ? r.name : '?'}”`;
      }
      default:
        return '';
    }
  }

  // ---------- the folder tree: groups inside groups, built from where your folders really are ----------

  // One node: { id, name, kids: [node], sessions: [sessionId] }. Sessions sit in the node of their folder.
  // how many folders every session has above it (the library itself, not groups)
  function commonDepth(sessions) {
    const dirs = (sessions || []).map((s) => pathParts(s).slice(0, -1));
    if (!dirs.length) return 0;
    let n = 0;
    const first = dirs[0];
    while (n < first.length && dirs.every((d) => d[n] === first[n])) n++;
    return n;
  }

  function pathParts(s) {
    return String(s.path || s.name || '')
      .split('/')
      .map((x) => x.trim())
      .filter(Boolean);
  }

  // drop: how many folders to leave out at the top. Left out, it is worked out from this list.
  function treeFromSessions(sessions, drop) {
    const byPath = new Map();
    const roots = [];
    let n = 0;
    const mk = (name, parent) => {
      const node = { id: 'n' + ++n, name, kids: [], sessions: [] };
      (parent ? parent.kids : roots).push(node);
      return node;
    };
    const dirs = (sessions || []).map((s) => pathParts(s).slice(0, -1));
    // what every session has above it is the library itself, not a group
    const common = drop === undefined ? commonDepth(sessions) : drop;
    for (let si = 0; si < (sessions || []).length; si++) {
      const s = sessions[si];
      const parts = dirs[si].slice(common);
      let parent = null;
      let key = '';
      for (const part of parts) {
        key += '/' + part;
        if (!byPath.has(key)) byPath.set(key, mk(part, parent));
        parent = byPath.get(key);
      }
      if (parent) parent.sessions.push(s.id); // sessions with nothing above them stay out of every group
    }
    // a group with one child group and nothing else is a step you do not need
    const squash = (list) =>
      list.map((g) => {
        g.kids = squash(g.kids);
        while (!g.sessions.length && g.kids.length === 1) {
          const only = g.kids[0];
          g.name = g.name + ' / ' + only.name;
          g.sessions = only.sessions;
          g.kids = only.kids;
        }
        return g;
      });
    return squash(roots);
  }

  function walkTree(nodes, fn, depth, parent) {
    for (const n of nodes || []) {
      fn(n, depth || 0, parent || null);
      walkTree(n.kids, fn, (depth || 0) + 1, n);
    }
  }

  // the sessions of a node and of everything inside it
  function treeSessions(node) {
    const out = [];
    walkTree([node], (n) => out.push(...n.sessions));
    return out;
  }

  // takes out sessions that are no longer in the library, and reports the ones not placed anywhere
  function cleanTree(nodes, sessions) {
    const live = new Set((sessions || []).map((s) => String(s.id)));
    const seen = new Set();
    const keep = (list) =>
      (list || []).map((n) => ({
        id: n.id,
        name: n.name,
        note: n.note,
        line: n.line,
        ownLast: n.ownLast,
        manual: n.manual,
        kids: keep(n.kids),
        sessions: (n.sessions || []).filter((id) => {
          const k = String(id);
          if (!live.has(k) || seen.has(k)) return false;
          seen.add(k);
          return true;
        }),
      }));
    const tree = keep(nodes);
    const loose = (sessions || []).filter((s) => !seen.has(String(s.id))).map((s) => s.id);
    return { tree, loose };
  }

  // move one session, or one whole group, into another group ('' = out of every group)
  function moveInTree(nodes, what, toId) {
    const tree = JSON.parse(JSON.stringify(nodes || []));
    let moved = null;
    if (what.session !== undefined) {
      walkTree(tree, (n) => {
        const i = n.sessions.indexOf(what.session);
        if (i >= 0) {
          n.sessions.splice(i, 1);
          moved = what.session;
        }
      });
      if (moved === null) moved = what.session;
      if (!toId) return tree; // out of every group
      walkTree(tree, (n) => {
        if (n.id === toId) n.sessions.push(moved);
      });
      return tree;
    }
    // a group cannot be dropped inside itself
    let inside = false;
    walkTree(tree, (n) => {
      if (n.id === what.group) walkTree(n.kids, (k) => (inside = inside || k.id === toId));
    });
    if (what.group === toId || inside) return nodes;
    const cut = (list) => {
      for (let i = 0; i < list.length; i++) {
        if (list[i].id === what.group) {
          moved = list.splice(i, 1)[0];
          return true;
        }
        if (cut(list[i].kids)) return true;
      }
      return false;
    };
    cut(tree);
    if (!moved) return nodes;
    if (!toId) tree.push(moved);
    else walkTree(tree, (n) => n.id === toId && n.kids.push(moved));
    return tree;
  }

  // move a bag to a place in the order: before another bag, or at the end of a parent ('' = top level)
  function placeInTree(nodes, bagId, beforeId, parentId) {
    const tree = JSON.parse(JSON.stringify(nodes || []));
    if (bagId === beforeId || bagId === parentId) return nodes;
    let inside = false;
    walkTree(tree, (n) => {
      if (String(n.id) === String(bagId)) walkTree(n.kids, (k) => {
        if (String(k.id) === String(parentId) || String(k.id) === String(beforeId)) inside = true;
      });
    });
    if (inside) return nodes;
    let moved = null;
    const cut = (list) => {
      for (let i = 0; i < list.length; i++) {
        if (String(list[i].id) === String(bagId)) {
          moved = list.splice(i, 1)[0];
          return true;
        }
        if (cut(list[i].kids)) return true;
      }
      return false;
    };
    cut(tree);
    if (!moved) return nodes;
    let list = tree;
    if (parentId) {
      let found = null;
      walkTree(tree, (n) => {
        if (String(n.id) === String(parentId)) found = n;
      });
      if (!found) return nodes;
      list = found.kids;
    }
    const at = beforeId ? list.findIndex((n) => String(n.id) === String(beforeId)) : -1;
    if (at < 0) list.push(moved);
    else list.splice(at, 0, moved);
    return tree;
  }

  const api = { sessionNumber, placeInTree, buildGroups, tensAsRules, perFolder, describe, matches, treeFromSessions, commonDepth, walkTree, treeSessions, cleanTree, moveInTree };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SmarGroups = api;
})(typeof window !== 'undefined' ? window : this);
