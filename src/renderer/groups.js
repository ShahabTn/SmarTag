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

  const api = { sessionNumber, buildGroups, tensAsRules, perFolder, describe, matches };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.SmarGroups = api;
})(typeof window !== 'undefined' ? window : this);
