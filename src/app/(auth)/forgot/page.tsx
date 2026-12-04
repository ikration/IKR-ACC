import { ForgotForm } from '@/components/AuthForms';
import { Logo } from '@/components/Logo';

export default function ForgotPage() {
  return (
    <div className="authwrap"><div className="authcard"><Logo size={56} className="authlogo" />
      <h1>Reset password</h1>
      <p className="muted">Enter your e-mail and we will send you a link to set a new password.</p>
      <ForgotForm />
    </div></div>
  );
}
