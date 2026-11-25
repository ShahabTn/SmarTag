// Turns a simple table "spec" into a Word file, an HTML page (for PDF) or a CSV file.
// spec = { title, meta, chips?: [{ text, color }], sections: [{ heading, color?, columns: [..], rows: [[..], ..] }] }

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/; // Hebrew, Arabic, Persian
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

async function makeDocx(spec) {
  const d = require('docx');
  const { Document, Packer, Paragraph, TextRun, Table, TableRow, TableCell, WidthType, HeadingLevel, ShadingType } = d;
  const lines = (text, opts = {}) =>
    String(text == null ? '' : text)
      .split('\n')
      .map((line) => {
        const rtl = RTL.test(line);
        return new Paragraph({ bidirectional: rtl, spacing: { before: 0, after: 0 }, children: [new TextRun({ text: line, rightToLeft: rtl, size: opts.size || 17, bold: !!opts.bold, color: opts.color })] });
      });
  const children = [
    new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun({ text: spec.title, bold: true, size: 36 })] }),
    new Paragraph({ children: [new TextRun({ text: spec.meta || '', color: '666666', size: 20 })] }),
  ];
  if (spec.chips && spec.chips.length) {
    children.push(new Paragraph({ children: [new TextRun({ text: spec.chips.map((c) => c.text).join('   ·   '), size: 20 })] }));
  }
  for (const sec of spec.sections) {
    children.push(new Paragraph({ heading: HeadingLevel.HEADING_2, spacing: { before: 120, after: 60 }, children: [new TextRun({ text: sec.heading, bold: true, size: 21, color: (sec.color || '#111111').replace('#', '') })] }));
    if (!sec.rows.length) {
      children.push(new Paragraph({ children: [new TextRun({ text: sec.empty || 'Nothing here.', color: '666666', size: 20 })] }));
      continue;
    }
    const pct = sec.widths || sec.columns.map(() => Math.floor(100 / sec.columns.length));
    const TOTAL = 9600; // usable page width in twips (A4, normal margins)
    const w = (i) => ({ size: Math.round((TOTAL * pct[i]) / 100), type: WidthType.DXA });
    const header = new TableRow({
      tableHeader: true,
      children: sec.columns.map((c, i) => new TableCell({ width: w(i), shading: { type: ShadingType.CLEAR, fill: 'EEEEEE', color: 'auto' }, children: lines(c, { bold: true, size: 16 }) })),
    });
    const rows = sec.rows.map((r) => new TableRow({ cantSplit: true, children: r.map((cell, i) => new TableCell({ width: w(i), children: lines(cell) })) }));
    children.push(new Table({ width: { size: TOTAL, type: WidthType.DXA }, columnWidths: pct.map((p) => Math.round((TOTAL * p) / 100)), rows: [header, ...rows] }));
  }
  const doc = new Document({
    creator: 'SmarTag',
    title: spec.title,
    styles: { default: { document: { run: { font: 'Arial' } } } },
    sections: [{ children }],
  });
  return Packer.toBuffer(doc);
}

function makeHtml(spec) {
  const secs = spec.sections
    .map(
      (sec) => `<h2 style="color:${esc(sec.color || '#111')}">${esc(sec.heading)}</h2>
      ${sec.rows.length
        ? `<table><thead><tr>${sec.columns.map((c) => `<th>${esc(c)}</th>`).join('')}</tr></thead><tbody>${sec.rows
            .map((r) => `<tr>${r.map((c) => `<td dir="auto">${esc(c).replace(/\n/g, '<br>')}</td>`).join('')}</tr>`)
            .join('')}</tbody></table>`
        : `<p class="empty">${esc(sec.empty || 'Nothing here.')}</p>`}`
    )
    .join('');
  const chips = (spec.chips || []).map((c) => `<span class="chip" style="border-color:${esc(c.color || '#999')}">${esc(c.text)}</span>`).join(' ');
  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(spec.title)}</title><style>
    body { font: 10.5pt -apple-system, "Helvetica Neue", Arial, sans-serif; color: #111; margin: 0; }
    h1 { font-size: 18pt; margin: 0 0 4px; } h2 { font-size: 13pt; margin: 18px 0 6px; }
    .meta { color: #555; font-size: 10pt; margin-bottom: 8px; }
    table { width: 100%; border-collapse: collapse; }
    th { text-align: left; font-size: 9pt; color: #555; border-bottom: 1.5px solid #111; padding: 4px 6px; }
    td { vertical-align: top; padding: 4px 6px; border-bottom: 1px solid #ddd; font-size: 9.5pt; word-break: break-word; }
    tr { page-break-inside: avoid; }
    .chip { display: inline-block; border: 1.5px solid #999; border-radius: 10px; padding: 0 7px; font-size: 9.5pt; margin: 2px 0; }
    .empty { color: #666; }
  </style></head><body><h1>${esc(spec.title)}</h1><div class="meta">${esc(spec.meta || '')}</div>${chips ? `<div>${chips}</div>` : ''}${secs}</body></html>`;
}

function makeCsv(spec) {
  const q = (v) => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const out = [];
  for (const sec of spec.sections) {
    for (const r of sec.rows) out.push([sec.heading, ...r]);
  }
  const cols = spec.sections[0] ? ['Group', ...spec.sections[0].columns] : ['Group'];
  return '﻿' + [cols, ...out].map((r) => r.map(q).join(',')).join('\r\n') + '\r\n';
}

module.exports = { makeDocx, makeHtml, makeCsv };
