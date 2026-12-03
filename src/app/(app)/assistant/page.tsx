import { requireUser } from '@/lib/auth';
import { aiEnabled } from '@/lib/ai';
import { canMake } from '@/lib/perms';
import { PageHead } from '@/components/ui';
import { Chat, Drafter } from '@/components/Assistant';

export default async function AssistantPage() {
  const u = await requireUser();
  return (
    <>
      <PageHead title="AI assistant" sub="Read-only: it answers from approved figures you are allowed to see, and can fill the entry form for you. It never saves, posts or approves anything." />
      {!aiEnabled() && <div className="alert info">Running in offline mode (no ANTHROPIC_API_KEY set): it answers common questions and fills forms with simple rules.</div>}
      <div className="grid g2">
        <Chat />
        {canMake(u) ? <Drafter /> : <div className="card muted">Filling entries needs the Maker role.</div>}
      </div>
    </>
  );
}
