import { useState, type FormEvent } from 'react';
import { ArrowRight, CheckCircle2, Loader2 } from '../components/Icons.tsx';
import PublicHeader from '../components/PublicHeader.tsx';
import { register } from '../services/api.ts';

const fields = [
  { name: 'username', label: 'Username', type: 'text', autoComplete: 'username' },
  { name: 'email', label: 'Email address', type: 'email', autoComplete: 'email' },
  { name: 'password', label: 'Password', type: 'password', autoComplete: 'new-password' },
  { name: 'confirmPassword', label: 'Confirm password', type: 'password', autoComplete: 'new-password' },
];

export default function RegisterView() {
  const [submittedEmail, setSubmittedEmail] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const username = String(data.get('username')).trim();
    const email = String(data.get('email')).trim();
    const password = String(data.get('password'));
    const confirmPassword = String(data.get('confirmPassword'));

    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setError('');
    setIsSubmitting(true);
    try {
      await register({ username, email, password, confirmPassword });
      setSubmittedEmail(email);
    } catch (error) {
      setError(error instanceof Error ? error.message : 'Unable to create your account. Please try again.');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-canvas bg-dot-grid">
      <PublicHeader>
        <a href="/login" className="rounded text-sm font-semibold text-mint hover:text-white focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-violet-400">
          Sign in
        </a>
      </PublicHeader>
      <main className="mx-auto max-w-md px-5 py-10 sm:px-0 sm:py-14">
        {submittedEmail ? (
          <section aria-labelledby="verify-email-heading" className="rounded-2xl border border-line bg-panel p-6 shadow-sm sm:p-8">
            <div role="status">
              <CheckCircle2 className="mb-4 size-8 text-mint" aria-hidden="true" />
              <h1 id="verify-email-heading" className="text-2xl font-semibold tracking-tight text-ink">Check your email</h1>
              <p className="mt-3 break-words text-sm leading-relaxed text-muted">
                Follow the link sent to <strong className="font-semibold text-ink">{submittedEmail}</strong> to confirm your email and continue to sign in.
              </p>
            </div>
            <a href="/login" className="mt-5 inline-flex items-center gap-2 rounded-lg bg-mint px-4 py-2.5 text-sm font-semibold text-[#08231b] hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400">
              Go to sign in
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </section>
        ) : (
          <>
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-3xl">Create your CodeLoop account</h1>
            <form onSubmit={handleSubmit} className="mt-6 space-y-4 rounded-2xl border border-line bg-panel p-6 shadow-sm sm:p-8">
              {fields.map(({ name, label, type, autoComplete }) => (
                <div key={name}>
                  <label htmlFor={`register-${name}`} className="mb-1.5 block text-sm font-medium text-muted">
                    {label}
                  </label>
                  <input
                    id={`register-${name}`}
                    name={name}
                    type={type}
                    autoComplete={autoComplete}
                    autoCapitalize="none"
                    spellCheck={false}
                    disabled={isSubmitting}
                    required
                    className="block w-full rounded-lg border border-line px-3.5 py-2.5 text-sm text-ink focus:border-mint focus:outline-none focus:ring-2 focus:ring-mint/25 disabled:opacity-60"
                  />
                </div>
              ))}
              {error ? (
                <p role="alert" className="rounded-lg border border-rose-800 bg-rose-950/40 px-3.5 py-2.5 text-sm text-rose-200">
                  {error}
                </p>
              ) : null}
              <button
                type="submit"
                disabled={isSubmitting}
                className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-mint px-4 py-2.5 text-sm font-semibold text-[#08231b] hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400 disabled:opacity-60"
              >
                {isSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
                {isSubmitting ? 'Creating account…' : 'Create account'}
              </button>
            </form>
          </>
        )}
      </main>
    </div>
  );
}
