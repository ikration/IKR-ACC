import { redirect } from 'next/navigation';
import { getPendingMfaUserId } from '@/lib/auth';
import { TwoFactorForm } from '@/components/AuthForms';
import { Logo } from '@/components/Logo';

export default async function TwoFactorPage() {
  if (!(await getPendingMfaUserId())) redirect('/login');
  return (
    <div className="authwrap"><div className="authcard"><Logo size={56} className="authlogo" />
      <h1>Two-step verification</h1>
      <p className="muted">Open your authenticator app and enter the current code.</p>
      <TwoFactorForm />
    </div></div>
  );
}
