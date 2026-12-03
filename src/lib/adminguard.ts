import 'server-only';
import { requireUser } from './auth';
import { isAdmin } from './perms';
import { notFound } from 'next/navigation';

export async function requireAdminPage() {
  const u = await requireUser();
  if (!isAdmin(u)) notFound();
  return u;
}
