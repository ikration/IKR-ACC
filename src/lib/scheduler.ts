import 'server-only';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { runRecurring } from './recurring';

const g = globalThis as unknown as { __sched?: boolean };

export function startScheduler() {
  if (g.__sched || process.env.VERCEL) return; // on Vercel the daily cron route does this (vercel.json)
  g.__sched = true;
  const tick = async () => {
    try {
      const r = await runRecurring();
      if (r.created || r.errors.length) console.log(`[recurring] created ${r.created}`, r.errors);
    } catch (e) { console.error('[recurring]', e); }
    try { await dailyBackup(); } catch (e) { console.error('[backup]', e); }
  };
  setTimeout(tick, 15_000);
  setInterval(tick, 60 * 60 * 1000);
}

/** pg_dump once a day into BACKUP_DIR, keeping BACKUP_KEEP_DAYS days. */
async function dailyBackup() {
  const dir = path.resolve(process.env.BACKUP_DIR || './backups');
  if (process.env.BACKUP_DIR === 'off') return;
  fs.mkdirSync(dir, { recursive: true });
  const today = new Date(Date.now() + 4 * 3600 * 1000).toISOString().slice(0, 10);
  const file = path.join(dir, `ikracc-${today}.dump`);
  if (fs.existsSync(file)) return;
  await new Promise<void>((resolve, reject) => {
    const p = spawn('pg_dump', ['--format=custom', `--file=${file}.part`, process.env.DATABASE_URL!], { stdio: 'inherit' });
    p.on('error', reject);
    p.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`pg_dump exited ${code}`))));
  });
  fs.renameSync(`${file}.part`, file);
  const keep = Number(process.env.BACKUP_KEEP_DAYS || 30);
  for (const f of fs.readdirSync(dir)) {
    const m = f.match(/^ikracc-(\d{4}-\d{2}-\d{2})\.dump$/);
    if (m && (Date.now() - new Date(m[1]).getTime()) / 86400000 > keep) fs.unlinkSync(path.join(dir, f));
  }
  console.log('[backup] wrote', file);
}
