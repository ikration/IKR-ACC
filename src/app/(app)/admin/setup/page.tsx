import { redirect } from 'next/navigation';

// Master data moved to Settings; old links keep working.
export default async function OldSetup({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const sp = await searchParams;
  if (sp.tab === 'clients') redirect('/clients');
  redirect(`/settings${sp.tab ? `?tab=${encodeURIComponent(sp.tab)}` : ''}`);
}
