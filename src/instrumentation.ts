// Runs once when the Next.js server starts: schedules recurring drafts (hourly check) and daily database backups.
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  if (process.env.DISABLE_SCHEDULER === '1') return;
  const { startScheduler } = await import('./lib/scheduler');
  startScheduler();
}
