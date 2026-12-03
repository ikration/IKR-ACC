'use server';
import { redirect } from 'next/navigation';
import { requireUserApi } from '@/lib/auth';
import { askBooks, draftEntry } from '@/lib/ai';
import { canMake } from '@/lib/perms';
import { audit } from '@/lib/audit';

export type ChatState = { history: { role: 'user' | 'assistant'; content: string }[]; error?: string };

export async function askAction(prev: ChatState, fd: FormData): Promise<ChatState> {
  const u = await requireUserApi();
  const question = String(fd.get('question') || '').trim();
  if (!question) return prev;
  try {
    const answer = await askBooks(u, prev.history, question);
    await audit({ entity: 'assistant', action: 'question', userId: u.id, reason: question.slice(0, 300) });
    return { history: [...prev.history, { role: 'user' as const, content: question }, { role: 'assistant' as const, content: answer }].slice(-20) };
  } catch (e: any) {
    console.error('[assistant]', e);
    return { ...prev, error: 'The assistant could not answer right now. Please try again.' };
  }
}

export type DraftState = { error?: string } | undefined;

export async function draftAction(_: DraftState, fd: FormData): Promise<DraftState> {
  const u = await requireUserApi();
  if (!canMake(u)) return { error: 'Only makers can create entries.' };
  const text = String(fd.get('text') || '').trim();
  if (text.length < 5) return { error: 'Describe the transaction in a sentence.' };
  let url: string;
  try {
    const { values } = await draftEntry(u, text);
    url = `/entries/new?prefill=${Buffer.from(JSON.stringify(values)).toString('base64url')}`;
  } catch (e) {
    console.error('[assistant]', e);
    return { error: 'The assistant could not read that. Try rephrasing, or fill the form yourself.' };
  }
  redirect(url);
}
