import { redirect } from 'next/navigation';
import { getUser } from '@/lib/auth';
import { LoginForm } from '@/components/AuthForms';

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ expired?: string }> }) {
  if (await getUser()) redirect('/');
  const sp = await searchParams;
  return (
    <div className="authwrap"><div className="authcard">
      <h1>IKR Accounts</h1>
      <p className="muted">Sign in to the partner accounts portal.</p>
      <LoginForm notice={sp.expired ? 'Your session timed out. Please sign in again.' : undefined} />
    </div></div>
  );
}
