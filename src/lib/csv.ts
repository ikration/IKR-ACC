/** Small RFC-4180 CSV parser (quotes, commas, newlines inside quotes). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', q = false;
  const t = text.replace(/^﻿/, '');
  for (let i = 0; i < t.length; i++) {
    const ch = t[i];
    if (q) {
      if (ch === '"' && t[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') q = false;
      else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && t[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 };
export function parseAnyDate(s: string): string | null {
  const v = s.trim();
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) return `${m[1]}-${m[2].padStart(2, '0')}-${m[3].padStart(2, '0')}`;
  m = v.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/);
  if (m) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  m = v.match(/^(\d{1,2})[\s/-]([A-Za-z]{3})[A-Za-z]*[\s/-](\d{2,4})$/);
  if (m && MON[m[2].toLowerCase()]) return `${m[3].length === 2 ? '20' + m[3] : m[3]}-${String(MON[m[2].toLowerCase()]).padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  return null;
}

const num = (s: string | undefined) => {
  if (!s) return 0;
  const neg = /^\(.*\)$/.test(s.trim()) || /-/.test(s.trim().slice(0, 1)) || /\bDR\b/i.test(s);
  const n = Number(s.replace(/[^0-9.]/g, ''));
  return Number.isFinite(n) ? (neg ? -n : n) : 0;
};

/** Bank statement CSV → lines with + money in / - money out. */
export function parseStatement(text: string): { lines: { date: string; description: string; amount: number }[]; error?: string } {
  const rows = parseCsv(text);
  const hi = rows.findIndex((r) => r.some((c) => /date/i.test(c)));
  if (hi < 0) return { lines: [], error: 'Could not find a header row with a Date column.' };
  const H = rows[hi].map((h) => h.trim().toLowerCase());
  const f = (...re: RegExp[]) => { for (const r of re) { const i = H.findIndex((h) => r.test(h)); if (i >= 0) return i; } return -1; };
  const cDate = f(/^(transaction |value |posting )?date/, /date/);
  const cDesc = f(/desc|narration|details|particular|remark/);
  const cAmt = f(/^amount/);
  const cDebit = f(/debit|withdrawal|paid out|money out/);
  const cCredit = f(/credit|deposit|paid in|money in/);
  if (cAmt < 0 && (cDebit < 0 || cCredit < 0)) return { lines: [], error: 'Need an Amount column, or Debit and Credit columns.' };
  const lines = [];
  for (const r of rows.slice(hi + 1)) {
    const d = parseAnyDate(r[cDate] ?? '');
    if (!d) continue;
    const amount = cAmt >= 0 ? num(r[cAmt]) : num(r[cCredit]) - Math.abs(num(r[cDebit]));
    if (!amount) continue;
    lines.push({ date: d, description: (r[cDesc] ?? '').trim().slice(0, 300), amount });
  }
  return { lines };
}
