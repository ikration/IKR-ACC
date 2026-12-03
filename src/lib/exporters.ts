import 'server-only';
import ExcelJS from 'exceljs';
import PDFDocument from 'pdfkit';
import type { Report } from './reports';
import { fmtAmt, fmtDate } from './format';

const cellText = (v: any, kind?: string) => {
  if (v === null || v === undefined || v === '') return '';
  if (kind === 'num') return fmtAmt(Number(v));
  if (kind === 'pct') return `${Number(v).toFixed(1)}%`;
  if (kind === 'date') return fmtDate(String(v));
  return String(v);
};

export async function toXlsx(r: Report): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = 'IKR Accounts';
  const ws = wb.addWorksheet(r.title.slice(0, 30).replace(/[\\/*?:[\]]/g, ' '));
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  ws.addRow([r.subtitle]).font = { italic: true, color: { argb: 'FF666666' } };
  for (const n of r.notes || []) ws.addRow([n]).font = { color: { argb: 'FFB54708' } };
  for (const t of r.tables) {
    ws.addRow([]);
    if (t.title) ws.addRow([t.title]).font = { bold: true, size: 12 };
    const h = ws.addRow(t.columns.map((c) => c.label));
    h.font = { bold: true };
    h.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFE6F2EF' } }; });
    const add = (row: Record<string, any>, bold = false) => {
      const xr = ws.addRow(t.columns.map((c) => {
        const v = row[c.key];
        if (v === null || v === undefined || v === '') return null;
        if (c.kind === 'num' || c.kind === 'pct') return Math.round(Number(v) * 100) / 100;
        if (c.kind === 'date') return new Date(String(v) + 'T00:00:00Z');
        return v;
      }));
      t.columns.forEach((c, i) => {
        const cell = xr.getCell(i + 1);
        if (c.kind === 'num') cell.numFmt = '#,##0.00;[Red]-#,##0.00';
        if (c.kind === 'pct') cell.numFmt = '0.0"%"';
        if (c.kind === 'date') cell.numFmt = 'dd-mmm-yy';
      });
      if (bold) xr.font = { bold: true };
    };
    for (const row of t.rows) add(row);
    if (t.totals) add(t.totals, true);
  }
  ws.columns.forEach((col, i) => { col.width = i === 0 ? 28 : 16; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function toPdf(r: Report): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 32, bufferPages: true });
  const chunks: Buffer[] = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
  const W = doc.page.width - 64;
  doc.font('Helvetica-Bold').fontSize(15).fillColor('#0f5c4d').text(r.title);
  doc.font('Helvetica').fontSize(9).fillColor('#555').text(r.subtitle);
  for (const n of r.notes || []) doc.fillColor('#b54708').text(n);
  doc.fillColor('#000');
  for (const t of r.tables) {
    doc.moveDown(0.8);
    if (t.title) doc.font('Helvetica-Bold').fontSize(11).text(t.title).moveDown(0.3);
    const n = t.columns.length;
    const first = Math.min(200, Math.max(110, W - (n - 1) * 70));
    const rest = (W - first) / Math.max(1, n - 1);
    const widths = t.columns.map((_, i) => (i === 0 ? first : rest));
    const textCols = t.columns.filter((c) => !c.kind || c.kind === 'text').length;
    if (textCols > 2) { // give text columns more room
      const numW = 62, txtW = (W - numW * (n - textCols)) / textCols;
      t.columns.forEach((c, i) => { widths[i] = !c.kind || c.kind === 'text' ? txtW : numW; });
    }
    const row = (cells: string[], bold: boolean, fill?: string) => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      const h = Math.max(14, ...cells.map((c, i) => doc.heightOfString(c, { width: widths[i] - 6 }) + 6));
      if (doc.y + h > doc.page.height - 36) doc.addPage();
      const y = doc.y;
      let x = 32;
      if (fill) doc.rect(32, y, W, h).fill(fill).fillColor('#000');
      cells.forEach((c, i) => {
        const isNum = t.columns[i].kind === 'num' || t.columns[i].kind === 'pct';
        doc.fillColor(isNum && c.startsWith('-') ? '#b42318' : '#000').text(c, x + 3, y + 3, { width: widths[i] - 6, align: isNum ? 'right' : 'left' });
        x += widths[i];
      });
      doc.moveTo(32, y + h).lineTo(32 + W, y + h).strokeColor('#e4e7ec').lineWidth(0.5).stroke();
      doc.x = 32;
      doc.y = y + h;
    };
    row(t.columns.map((c) => c.label), true, '#e6f2ef');
    for (const r0 of t.rows) row(t.columns.map((c) => cellText(r0[c.key], c.kind)), false);
    if (t.totals) row(t.columns.map((c) => cellText(t.totals![c.key], c.kind)), true, '#f9fafb');
    if (!t.rows.length) doc.font('Helvetica-Oblique').fontSize(8).text('No entries.', 35);
  }
  const range = doc.bufferedPageRange();
  for (let i = range.start; i < range.start + range.count; i++) {
    doc.switchToPage(i);
    doc.page.margins.bottom = 0;
    doc.font('Helvetica').fontSize(7).fillColor('#888').text(`IKR Accounts · generated ${fmtDate(new Date().toISOString())} · page ${i + 1} of ${range.count}`, 32, doc.page.height - 24, { width: W, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}
