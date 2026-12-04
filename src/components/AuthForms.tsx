'use client';
import { useActionState } from 'react';
import Link from 'next/link';
import { useStateToast } from './toast';
import { loginAction, verify2faAction, forgotAction, resetAction, type FormState } from '@/app/(auth)/actions';

function Msg({ s }: { s: FormState }) {
  useStateToast(s);
  if (s?.error) return <div className="alert err">{s.error}</div>;
  if (s?.ok) return <div className="alert ok">{s.ok}</div>;
  return null;
}

export function LoginForm({ notice }: { notice?: string }) {
  const [s, action, busy] = useActionState(loginAction, undefined);
  return (
    <form action={action}>
      {notice && !s && <div className="alert info">{notice}</div>}
      <Msg s={s} />
      <div className="field"><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" autoComplete="username" required autoFocus defaultValue={s?.email} key={s?.email ?? ''} /></div>
      <div className="field"><label htmlFor="password">Password</label><input id="password" name="password" type="password" autoComplete="current-password" required /></div>
      <button disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
      <p className="small" style={{ textAlign: 'center' }}><Link href="/forgot">Forgot password?</Link></p>
    </form>
  );
}

export function TwoFactorForm() {
  const [s, action, busy] = useActionState(verify2faAction, undefined);
  return (
    <form action={action}>
      <Msg s={s} />
      <div className="field"><label htmlFor="code">6-digit code from your authenticator app</label>
        <input id="code" name="code" inputMode="numeric" pattern="[0-9 ]{6,7}" autoComplete="one-time-code" required autoFocus /></div>
      <button disabled={busy}>Verify</button>
      <p className="small" style={{ textAlign: 'center' }}><Link href="/login">Back to sign in</Link></p>
    </form>
  );
}

export function ForgotForm() {
  const [s, action, busy] = useActionState(forgotAction, undefined);
  return (
    <form action={action}>
      <Msg s={s} />
      <div className="field"><label htmlFor="email">E-mail</label><input id="email" name="email" type="email" required autoFocus /></div>
      <button disabled={busy}>Send reset link</button>
      <p className="small" style={{ textAlign: 'center' }}><Link href="/login">Back to sign in</Link></p>
    </form>
  );
}

export function ResetForm({ token }: { token: string }) {
  const [s, action, busy] = useActionState(resetAction, undefined);
  if (s?.ok) return (<><Msg s={s} /><Link className="btn" href="/login">Sign in</Link></>);
  return (
    <form action={action}>
      <Msg s={s} />
      <input type="hidden" name="token" value={token} />
      <div className="field"><label htmlFor="password">New password</label><input id="password" name="password" type="password" autoComplete="new-password" required minLength={10} />
        <div className="hint">At least 10 characters, with letters and numbers.</div></div>
      <div className="field"><label htmlFor="confirm">Repeat new password</label><input id="confirm" name="confirm" type="password" autoComplete="new-password" required /></div>
      <button disabled={busy}>Set password</button>
    </form>
  );
}
