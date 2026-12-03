import { ResetForm } from '@/components/AuthForms';

export default async function ResetPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <div className="authwrap"><div className="authcard">
      <h1>Choose a new password</h1>
      <ResetForm token={token} />
    </div></div>
  );
}
