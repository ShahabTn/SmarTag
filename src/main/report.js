// Builds the "everything you tagged" list: one row per picture/video with themes or notes.
// Used for the PDF and the Excel/Numbers (CSV) export in Settings.

// every folder on the way, not only the first and the last
function folderOf(s, base) {
  if (s.id === s.rootId) return base;
  const list = (p) => String(p || '').split('/').map((x) => x.trim()).filter(Boolean);
  const trail = list(s.path);
  const at = trail.lastIndexOf(list(base).pop()); // where your library folder sits in the session's path
  const below = at >= 0 && at < trail.length - 1 ? trail.slice(at + 1) : [s.name];
  return (base ? [base] : []).concat(below).join(' / ');
}

function buildRows({ sessions, files, roots, store }) {
  const rootPath = new Map(roots.map((r) => [r.id, r.path || '']));
  const themeName = new Map(store.themes.map((t) => [t.id, t.name]));
  const byId = new Map();
  for (const s of sessions) {
    const base = rootPath.get(s.rootId) || '';
    const folder = folderOf(s, base);
    for (const f of files[s.id] || []) {
      const fullFolder = f.sub ? folder + ' / ' + f.sub.split('/').join(' / ') : folder;
      byId.set(String(f.id), { f, folder: fullFolder });
    }
  }
  const rows = [];
  for (const s of sessions) {
    const base = rootPath.get(s.rootId) || '';
    const folder = folderOf(s, base);
    for (const f of files[s.id] || []) {
      // f.categories / f.note: already matched (Google Drive copy: by folder + file name)
      const themes = (f.categories || store.tagsOf(f.id)).map((id) => themeName.get(id)).filter(Boolean);
      const note = f.note !== undefined ? f.note : store.noteOf(f.id);
      const take = f.take !== undefined ? f.take : (store.takeOf ? store.takeOf(f.id) : '');
      const star = !!(f.star !== undefined ? f.star : (store.starOf && store.starOf(f.id)));
      const ask = !!(f.ask !== undefined ? f.ask : (store.askOf && store.askOf(f.id)));
      const rawLinks = f.links !== undefined ? f.links : (store.linksOf ? store.linksOf(f.id) : []);
      const links = (rawLinks || []).map((l) => {
        const hit = byId.get(String(l.to));
        const sp = !hit && store && store.data && store.data.pictures ? store.data.pictures[l.to] : null;
        const fallback = l.toPath || (sp && (sp.path || [sp.session, sp.name].filter(Boolean).join(' / '))) || `#${l.to}`;
        const target = hit ? `${hit.folder} / ${hit.f.name}` : fallback;
        return { label: l.label || '', target };
      });
      if (!themes.length && !note && !take && !links.length && !star && !ask) continue;
      rows.push({
        folder: f.sub ? folder + ' / ' + f.sub.split('/').join(' / ') : folder,
        name: f.name,
        type: f.kind === 'video' ? 'Video' : 'Picture',
        themes,
        take,
        note,
        star,
        ask,
        links,
        id: f.id,
      });
    }
  }
  return rows;
}

function toCsv(rows) {
  const safe = (v) => {
    const s = String(v == null ? '' : v);
    return /^[=+\-@]/.test(s) ? "'" + s : s;
  };
  const q = (v) => '"' + safe(v).replace(/"/g, '""') + '"';
  const lines = [['Folder', 'File', 'Type', 'Flags', 'Themes', 'Takeaway', 'Notes', 'Linked Files', 'ID'].map(q).join(',')];
  for (const r of rows) {
    const flags = [r.star ? 'Important' : '', r.ask ? 'Question' : ''].filter(Boolean).join(', ');
    const linked = (r.links || []).map((l) => (l.label ? `${l.label} -> ${l.target}` : l.target)).join(' | ');
    lines.push([r.folder, r.name, r.type, flags, r.themes.join(', '), r.take || '', r.note || '', linked, r.id].map(q).join(','));
  }
  return '﻿' + lines.join('\r\n') + '\r\n'; // BOM so Excel reads Persian and other non-Latin text correctly
}

const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function toHtml(rows, { title = 'SmarTag — tagged pictures and videos', themes = [] } = {}) {
  const color = new Map(themes.map((t) => [t.name, t.color]));
  const counts = new Map();
  rows.forEach((r) => r.themes.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const chip = (t) => `<span class="chip" style="border-color:${esc(color.get(t) || '#999')};background:${esc(color.get(t) || '#999')}22">${esc(t)}</span>`;
  const summary = [...counts.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([t, n]) => `<span class="sum">${chip(t)}<span class="cnt">${n} ${n === 1 ? 'item' : 'items'}</span></span>`)
    .join('');
  // group by folder; inside a folder the entries flow in two columns
  const groups = [];
  for (const r of rows) {
    let g = groups[groups.length - 1];
    if (!g || g.folder !== r.folder) groups.push((g = { folder: r.folder, rows: [] }));
    g.rows.push(r);
  }
  const body = groups
    .map(
      (g) => `<section><h2>📁 ${esc(g.folder)} <span class="n">${g.rows.length}</span></h2><div class="cols">${g.rows
        .map(
          (r) => `<div class="e"><div class="l1"><b>${r.type === 'Video' ? '▶ ' : ''}${esc(r.name)}</b> ${r.star ? '<span class="flg">★</span>' : ''}${r.ask ? '<span class="flg">?</span>' : ''}${r.themes.map(chip).join(' ')}</div>${
            r.take ? `<div class="take" dir="auto">${esc(r.take)}</div>` : ''
          }${
            r.note ? `<div class="note" dir="auto">${esc(r.note).replace(/\n/g, '<br>')}</div>` : ''
          }${
            r.links && r.links.length ? `<div class="links">${r.links.map((l) => `<div dir="auto">↔ ${l.label ? `<b>${esc(l.label)}</b> · ` : ''}${esc(l.target)}</div>`).join('')}</div>` : ''
          }</div>`
        )
        .join('')}</div></section>`
    )
    .join('');
  const date = new Date().toISOString().slice(0, 10);
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(title)}</title><style>
    @page { margin: 12mm; }
    body { font: 9pt -apple-system, "Helvetica Neue", Arial, sans-serif; color: #111; margin: 0; }
    h1 { font-size: 15pt; margin: 0 0 2px; }
    .meta { color: #666; font-size: 8.5pt; margin-bottom: 6px; }
    .summary { display: flex; flex-wrap: wrap; gap: 4px 10px; margin: 0 0 8px; padding-bottom: 6px; border-bottom: 1px solid #ccc; }
    .sum { display: inline-flex; align-items: center; gap: 4px; }
    .cnt { color: #666; font-size: 8pt; }
    h2 { font-size: 9.5pt; margin: 8px 0 3px; padding: 2px 6px; background: #f0f0f0; border-radius: 4px; break-after: avoid; }
    h2 .n { color: #777; font-weight: 400; }
    .cols { column-count: 2; column-gap: 14px; }
    .e { break-inside: avoid; padding: 2px 0 3px; border-bottom: 0.5px solid #e3e3e3; }
    .l1 { line-height: 1.5; }
    .note { color: #444; font-size: 8.5pt; padding-left: 8px; }
    .take { color: #111; font-size: 8.5pt; font-weight: 600; padding-left: 8px; }
    .links { color: #2b4c7e; font-size: 8pt; padding-left: 8px; margin-top: 2px; }
    .flg { display: inline-block; font-size: 8pt; font-weight: 700; color: #b57c00; margin: 0 2px; }
    .chip { display: inline-block; border: 1px solid #999; border-radius: 8px; padding: 0 5px; font-size: 7.5pt; line-height: 1.35; }
  </style></head><body>
    <h1>${esc(title)}</h1>
    <div class="meta">${rows.length} items · exported ${date}</div>
    ${summary ? `<div class="summary">${summary}</div>` : ''}
    ${body}
  </body></html>`;
}

// for Word: one section per folder
function toSpec(rows, { themes = [] } = {}) {
  const color = new Map(themes.map((t) => [t.name, t.color]));
  const counts = new Map();
  rows.forEach((r) => r.themes.forEach((t) => counts.set(t, (counts.get(t) || 0) + 1)));
  const sections = [];
  for (const r of rows) {
    let sec = sections[sections.length - 1];
    if (!sec || sec.heading !== r.folder) {
      sec = { heading: r.folder, columns: ['File', 'Themes', 'Takeaway & Notes', 'Linked Files'], widths: [24, 18, 34, 24], rows: [] };
      sections.push(sec);
    }
    const label = (r.type === 'Video' ? '▶ ' : '') + r.name + (r.star ? ' ★' : '') + (r.ask ? ' ?' : '');
    const text = [r.take, r.note].filter(Boolean).join('\n');
    const links = (r.links || []).map((l) => (l.label ? `${l.label} · ${l.target}` : l.target)).join('\n');
    sec.rows.push([label, r.themes.join(', '), text, links]);
  }
  return {
    title: 'SmarTag — tagged pictures and videos',
    meta: `${rows.length} items · exported ${new Date().toISOString().slice(0, 10)}`,
    chips: [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([t, n]) => ({ text: `${t}: ${n} ${n === 1 ? 'item' : 'items'}`, color: color.get(t) })),
    sections,
  };
}

module.exports = { buildRows, toCsv, toHtml, toSpec };
