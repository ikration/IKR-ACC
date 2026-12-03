import 'server-only';
import type { User } from './types';
import { lookups } from './queries';
import { getSettings } from './settings';
import type { EntryLookups } from '@/components/EntryForm';

export async function entryLookups(u: User): Promise<EntryLookups> {
  const [lk, st] = await Promise.all([lookups(u), getSettings()]);
  return { ...lk, projects: lk.projects, rates: st.exchange_rates, methods: st.methods };
}
