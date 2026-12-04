'use client';
import { useEffect } from 'react';
import { toast } from '@/components/toast';

/** Shown when a page fails to load: the real message (where the server allows it) and a Retry button, never a blank screen. */
export default function PageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  const msg = error.message?.startsWith('An error occurred in the Server Components render')
    ? 'The server hit an error while loading this page.'
    : error.message || 'The page could not be loaded.';
  useEffect(() => { toast.err(msg); }, [msg]);
  return (
    <div className="card" role="alert">
      <h2 style={{ marginTop: 0 }}>This page could not be loaded</h2>
      <p>{msg}{error.digest && <span className="muted small"> (reference {error.digest})</span>}</p>
      <div className="actions">
        <button type="button" onClick={() => reset()}>Retry</button>
        <button type="button" className="secondary" onClick={() => location.reload()}>Reload the page</button>
      </div>
    </div>
  );
}
