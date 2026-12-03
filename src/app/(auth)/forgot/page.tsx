import { ForgotForm } from '@/components/AuthForms';

export default function ForgotPage() {
  return (
    <div className="authwrap"><div className="authcard">
      <h1>Reset password</h1>
      <p className="muted">Enter your e-mail and we will send you a link to set a new password.</p>
      <ForgotForm />
    </div></div>
  );
}
