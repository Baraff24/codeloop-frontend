import { useState, type FormEvent } from 'react';
import { Lock } from '../components/Icons';
import PublicHeader from '../components/PublicHeader';
import { ApiError, requestPasswordReset } from '../services/api';

export default function ForgotPasswordView() {
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const sending = status === 'sending';

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (sending) return;
    const email = new FormData(event.currentTarget).get('email');
    if (typeof email !== 'string') return;
    setError('');
    setStatus('sending');
    try {
      await requestPasswordReset(email);
      setStatus('sent');
    } catch (err) {
      setError(err instanceof ApiError && err.status === 429
        ? 'Too many requests. Please wait a few minutes before trying again.'
        : 'We couldn’t send the request. Check your email address and try again.');
      setStatus('idle');
    }
  }

  return (
    <div className="min-h-screen bg-canvas bg-dot-grid flex flex-col">
      <PublicHeader />
      <main className="flex-1 flex items-center justify-center px-4 py-12 pb-24">
        <div className="w-full max-w-md space-y-6">
          <h1 className="text-center text-2xl font-semibold tracking-tight text-ink">
            Reset your password
          </h1>
          <div className="bg-panel border border-line rounded-2xl p-6 sm:p-7 space-y-5 text-sm text-muted">
            <div role="status">
              {status === 'sent'
                ? 'If an account matches that email address, you’ll receive a reset link. Check your inbox and spam folder.'
                : 'Enter the email address you use for CodeLoop to get a password reset link.'}
            </div>
            {status === 'sent' ? (
              <button type="button" className="btn w-full" onClick={() => setStatus('idle')}>
                Try another email address
              </button>
            ) : (
              <form onSubmit={submit} className="space-y-4">
                <label className="block text-xs font-medium">
                  Email address
                  <input type="email" name="email" autoComplete="email" required disabled={sending}
                    className="mt-1.5 block w-full rounded-lg border border-line bg-panel px-3.5 py-2.5 text-sm text-ink focus:outline-none focus:border-mint focus:ring-2 focus:ring-mint/20" />
                </label>
                {error && <p role="alert" className="text-rose-200">{error}</p>}
                <button type="submit" className="btn primary w-full" disabled={sending}>
                  <Lock className="w-4 h-4" aria-hidden="true" />
                  {sending ? 'Sending…' : 'Send reset link'}
                </button>
              </form>
            )}
            <a href="/login" className="block text-center font-semibold text-mint hover:underline">
              Back to sign in
            </a>
          </div>
        </div>
      </main>
    </div>
  );
}
