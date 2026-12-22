// Turns a simple table "spec" into a Word file.
// spec = { title, meta, chips?: [{ text, color }], sections: [{ heading, color?, columns: [..], rows: [[..], ..] }] }

const RTL = /[֐-ࣿיִ-﷿ﹰ-﻿]/; // Hebrew, Arabic, Persian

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

module.exports = { makeDocx };
