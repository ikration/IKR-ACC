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
  if (r.kpis?.length) {
    ws.addRow([]);
    ws.addRow(r.kpis.map((k) => k.label)).font = { bold: true, color: { argb: 'FF7A8597' } };
    const kr = ws.addRow(r.kpis.map((k) => Math.round(k.value * 100) / 100));
    kr.font = { bold: true, size: 13 };
    r.kpis.forEach((k, i) => { kr.getCell(i + 1).numFmt = k.kind === 'pct' ? '0.0"%"' : '#,##0.00;[Red]-#,##0.00'; });
  }
  for (const t of r.tables) {
    ws.addRow([]);
    if (t.title) ws.addRow([t.title]).font = { bold: true, size: 12 };
    const h = ws.addRow(t.columns.map((c) => c.label));
    h.font = { bold: true };
    h.eachCell((c) => { c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFEEF0F3' } }; });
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
    for (const row of t.rows) add(row, row._style === 'total' || row._style === 'grand' || row._style === 'section');
    if (t.totals) add(t.totals, true);
  }
  ws.columns.forEach((col, i) => { col.width = i === 0 ? 28 : 16; });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

const NIGHT = '#0f172a', BRAND = '#e8590c', SERIES = ['#257de0', '#f47230', '#00b894'];
const compact = (v: number) => { const a = Math.abs(v), sg = v < 0 ? '-' : ''; return a >= 1e6 ? `${sg}${(a / 1e6).toFixed(1)}M` : a >= 1e3 ? `${sg}${(a / 1e3).toFixed(a >= 1e4 ? 0 : 1)}K` : `${sg}${Math.round(a)}`; };

function drawKpis(doc: PDFKit.PDFDocument, kpis: NonNullable<Report['kpis']>, W: number) {
  const gap = 10, n = kpis.length, w = (W - gap * (n - 1)) / n, y = doc.y + 6, h = 48;
  kpis.forEach((k, i) => {
    const x = 32 + i * (w + gap);
    doc.roundedRect(x, y, w, h, 6).fill('#f4f5f7');
    doc.font('Helvetica').fontSize(8).fillColor('#7a8597').text(k.label, x + 10, y + 8, { width: w - 20 });
    doc.font('Helvetica-Bold').fontSize(14).fillColor(k.value < -0.004 ? '#d92d20' : NIGHT).text(k.kind === 'pct' ? `${k.value.toFixed(1)}%` : fmtAmt(k.value), x + 10, y + 19, { width: w - 20 });
    if (k.prev != null) {
      const ch = k.kind === 'pct' ? k.value - k.prev : Math.abs(k.prev) > 0.004 ? ((k.value - k.prev) / Math.abs(k.prev)) * 100 : null;
      if (ch != null) {
        const ok = !k.good || Math.abs(ch) < 0.05 ? null : (ch > 0) === (k.good === 'up');
        doc.font('Helvetica').fontSize(7).fillColor(ok == null ? '#7a8597' : ok ? '#0e9f6e' : '#d92d20')
          .text(`${ch >= 0 ? '+' : '-'}${Math.abs(ch).toFixed(1)}${k.kind === 'pct' ? ' pts' : '%'} vs previous period`, x + 10, y + 36, { width: w - 20 });
      }
    }
  });
  doc.x = 32; doc.y = y + h + 6;
}

function drawChart(doc: PDFKit.PDFDocument, c: NonNullable<Report['charts']>[number], x: number, y: number, w: number, h: number) {
  doc.roundedRect(x, y, w, h, 6).lineWidth(0.5).strokeColor('#e6e9ee').stroke();
  doc.font('Helvetica-Bold').fontSize(9).fillColor(NIGHT).text(c.title, x + 10, y + 8, { width: w - 20 });
  let ly = y + 8;
  if (c.series.length > 1) {
    let lx = x + w - 10;
    for (let i = c.series.length - 1; i >= 0; i--) {
      const label = c.series[i].name; const tw = doc.font('Helvetica').fontSize(7).widthOfString(label);
      lx -= tw; doc.fillColor('#3b4556').text(label, lx, ly + 1, { lineBreak: false }); lx -= 10; doc.rect(lx, ly + 2, 7, 7).fill(SERIES[i % 3]); lx -= 10;
    }
  }
  const top = y + 26, bottom = y + h - 18, left = x + 34, right = x + w - 10;
  if (c.kind === 'hbar') {
    const vals = c.series[0]?.values ?? [], max = Math.max(1, ...vals.map(Math.abs));
    const rowH = Math.min(14, (bottom - top + 10) / Math.max(1, c.labels.length));
    c.labels.forEach((l, i) => {
      const yy = top + i * rowH, v = vals[i] ?? 0;
      doc.font('Helvetica').fontSize(7).fillColor('#3b4556').text(l, x + 10, yy, { width: 110, lineBreak: false, ellipsis: true });
      const bw = ((right - 60 - (x + 125)) * Math.abs(v)) / max;
      doc.rect(x + 125, yy + 1.5, Math.max(1, bw), rowH - 5).fill(v < 0 ? '#ec4647' : SERIES[0]);
      doc.fillColor(NIGHT).text(fmtAmt(v), right - 58, yy, { width: 58, align: 'right', lineBreak: false });
    });
    return;
  }
  const all = c.series.flatMap((s) => s.values), max = Math.max(0, ...all), min = Math.min(0, ...all), span = max - min || 1;
  const yv = (v: number) => top + ((max - v) / span) * (bottom - top);
  for (const t of [max, max / 2, 0]) {
    doc.moveTo(left, yv(t)).lineTo(right, yv(t)).lineWidth(0.4).strokeColor(t === 0 ? '#d5dae1' : '#eef0f3').stroke();
    doc.font('Helvetica').fontSize(6).fillColor('#a9b1be').text(compact(t), x + 4, yv(t) - 3, { width: 26, align: 'right', lineBreak: false });
  }
  const n = c.labels.length, gw = (right - left) / Math.max(1, n), ns = c.series.length, bw = Math.max(2, Math.min(12, (gw - 6) / ns - 1));
  c.labels.forEach((l, gi) => {
    const x0 = left + gi * gw + (gw - ns * (bw + 1)) / 2;
    c.series.forEach((s, si) => {
      const v = s.values[gi] ?? 0; if (!v) return;
      doc.rect(x0 + si * (bw + 1), yv(Math.max(v, 0)), bw, Math.max(0.8, Math.abs(yv(v) - yv(0)))).fill(SERIES[si % 3]);
    });
    doc.font('Helvetica').fontSize(6).fillColor('#7a8597').text(n > 12 ? l.slice(0, 3) : l, left + gi * gw, bottom + 4, { width: gw, align: 'center', lineBreak: false });
  });
}

export async function toPdf(r: Report): Promise<Buffer> {
  const doc = new PDFDocument({ size: 'A4', layout: 'landscape', margin: 32, bufferPages: true });
  const chunks: Buffer[] = [];
  doc.on('data', (c) => chunks.push(c));
  const done = new Promise<Buffer>((res) => doc.on('end', () => res(Buffer.concat(chunks))));
  const W = doc.page.width - 64;
  // header band in the app's colours
  doc.rect(0, 0, doc.page.width, 64).fill(NIGHT);
  doc.rect(0, 62, doc.page.width, 2).fill(BRAND);
  doc.font('Helvetica-Bold').fontSize(16).fillColor('#fff').text(r.title, 32, 18, { width: W - 120 });
  doc.font('Helvetica').fontSize(9).fillColor('#94a3b8').text(r.subtitle, 32, 39, { width: W - 120 });
  doc.font('Helvetica-Bold').fontSize(10).fillColor('#fff').text('IKR Accounts', 32, 26, { width: W, align: 'right' });
  doc.x = 32; doc.y = 78;
  for (const n of r.notes || []) doc.font('Helvetica').fontSize(8.5).fillColor('#b54708').text(n, 32);
  if (r.kpis?.length) drawKpis(doc, r.kpis, W);
  const charts = (r.charts ?? []).slice(0, 2);
  if (charts.length) {
    const gap = 14, cw = charts.length === 2 ? (W - gap) / 2 : W, ch = 150, y0 = doc.y + 6;
    charts.forEach((c, i) => drawChart(doc, c, 32 + i * (cw + gap), y0, cw, ch));
    doc.x = 32; doc.y = y0 + ch + 8;
  }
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
    const row = (cells: string[], bold: boolean, fill?: string, color = '#000') => {
      doc.font(bold ? 'Helvetica-Bold' : 'Helvetica').fontSize(8);
      const h = Math.max(14, ...cells.map((c, i) => doc.heightOfString(c, { width: widths[i] - 6 }) + 6));
      if (doc.y + h > doc.page.height - 36) doc.addPage();
      const y = doc.y;
      let x = 32;
      if (fill) doc.rect(32, y, W, h).fill(fill).fillColor('#000');
      cells.forEach((c, i) => {
        const isNum = t.columns[i].kind === 'num' || t.columns[i].kind === 'pct';
        doc.fillColor(isNum && c.startsWith('-') ? '#d92d20' : color).text(c, x + 3, y + 3, { width: widths[i] - 6, align: isNum ? 'right' : 'left' });
        x += widths[i];
      });
      doc.moveTo(32, y + h).lineTo(32 + W, y + h).strokeColor('#e4e7ec').lineWidth(0.5).stroke();
      doc.x = 32;
      doc.y = y + h;
    };
    row(t.columns.map((c) => c.label), true, '#eef0f3', '#3b4556');
    for (const r0 of t.rows) {
      const st = r0._style as string | undefined; // Profit & Loss statement lines
      row(t.columns.map((c) => cellText(r0[c.key], c.kind)), !!st, st === 'grand' ? '#f4f5f7' : undefined, st === 'section' ? '#7a8597' : '#000');
    }
    if (t.totals) row(t.columns.map((c) => cellText(t.totals![c.key], c.kind)), true, '#f4f5f7');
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
