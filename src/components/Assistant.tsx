'use client';
import { useActionState } from 'react';
import { askAction, draftAction, type ChatState } from '@/app/(app)/assistant/actions';

export function Chat() {
  const [s, action, busy] = useActionState<ChatState, FormData>(askAction, { history: [] });
  return (
    <div className="card">
      <h3 style={{ marginTop: 0 }}>Ask about the books</h3>
      <div className="chat">
        {!s.history.length && <p className="muted small">Try: “Which clients owe us money?”, “How much do we owe each partner?”, “What is the ADCB balance?”, “Which project made the most profit?”</p>}
        {s.history.map((m, i) => <div key={i} className={`msg ${m.role === 'user' ? 'user' : 'bot'}`}>{m.content}</div>)}
        {busy && <div className="msg bot muted">Thinking…</div>}
      </div>
      {s.error && <div className="alert err" style={{ marginTop: '.8rem' }}>{s.error}</div>}
      <form action={action} className="inline-form" style={{ marginTop: '.8rem' }}>
        <input name="question" placeholder="Ask a question in plain English" style={{ flex: 1 }} required autoComplete="off" />
        <button disabled={busy}>Ask</button>
      </form>
    </div>
  );
}

export function Drafter() {
  const [s, action, busy] = useActionState(draftAction, undefined);
  return (
    <form action={action} className="card">
      <h3 style={{ marginTop: 0 }}>Write the entry in words</h3>
      <p className="muted small">e.g. “Husain M paid 30.61 USD on Enbd CC for Xoom cloud for November”. The form opens filled in for you to check; nothing is saved until you press Save.</p>
      {s?.error && <div className="alert err">{s.error}</div>}
      <textarea name="text" required placeholder="Describe the transaction" />
      <button disabled={busy} style={{ marginTop: '.6rem' }}>{busy ? 'Reading…' : 'Fill the entry form'}</button>
    </form>
  );
}
