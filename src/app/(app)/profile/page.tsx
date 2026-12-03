import QRCode from 'qrcode';
import { requireUser } from '@/lib/auth';
import { q1 } from '@/lib/db';
import { otpauthUrl } from '@/lib/totp';
import { Flash, PageHead } from '@/components/ui';
import { changePasswordAction, confirm2faAction, disable2faAction, start2faAction } from './actions';

export default async function Profile({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const u = await requireUser({ allowMustChange: true });
  const sp = await searchParams;
  const row = await q1<any>('SELECT totp_secret, totp_enabled FROM users WHERE id=$1', [u.id]);
  const settingUp = row.totp_secret && !row.totp_enabled;
  const qr = settingUp ? await QRCode.toDataURL(otpauthUrl(row.totp_secret, u.email)) : null;
  return (
    <>
      <PageHead title="Profile & security" sub={`${u.name} · ${u.email} · ${u.roles.join(', ')}`} />
      <Flash sp={sp} />
      {u.mustChangePassword && <div className="alert warn">Please choose a new password before you continue.</div>}
      <div className="grid g2">
        <div className="card">
          <h3>Change password</h3>
          <form action={changePasswordAction}>
            <div className="field"><label>Current password</label><input type="password" name="current" required autoComplete="current-password" /></div>
            <div className="field"><label>New password</label><input type="password" name="password" required minLength={10} autoComplete="new-password" /><div className="hint">At least 10 characters, with letters and numbers.</div></div>
            <div className="field"><label>Repeat new password</label><input type="password" name="confirm" required autoComplete="new-password" /></div>
            <button>Change password</button>
          </form>
        </div>
        <div className="card">
          <h3>Two-step verification (TOTP)</h3>
          {row.totp_enabled ? (
            <>
              <p><span className="badge b-approved">On</span> A code from your authenticator app is needed at every sign-in.</p>
              <form action={disable2faAction} className="inline-form">
                <input type="password" name="current" placeholder="Your password" required />
                <button className="secondary">Turn off</button>
              </form>
            </>
          ) : settingUp ? (
            <>
              <p>Scan this with Google Authenticator, Microsoft Authenticator, 1Password or similar, then enter the 6-digit code.</p>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={qr!} alt="QR code for authenticator app" width={180} height={180} />
              <p className="small muted">Or type this key: <code>{row.totp_secret}</code></p>
              <form action={confirm2faAction} className="inline-form">
                <input name="code" inputMode="numeric" placeholder="123456" required />
                <button>Confirm</button>
              </form>
            </>
          ) : (
            <>
              <p className="muted">Add a second step to sign-in using an authenticator app on your phone.</p>
              <form action={start2faAction}><button>Set up 2FA</button></form>
            </>
          )}
        </div>
      </div>
    </>
  );
}
