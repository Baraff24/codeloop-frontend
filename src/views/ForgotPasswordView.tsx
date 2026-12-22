import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes, type ReactNode } from 'react';
import { CheckCircle2, Loader2, XCircle } from '../components/Icons.tsx';
import PublicHeader from '../components/PublicHeader.tsx';
import { passwordResetProblem, requestPasswordReset } from '../services/api.ts';

const linkClass = 'rounded text-sm font-semibold text-indigo-700 hover:text-indigo-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600';
export const buttonClass = 'inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600 disabled:opacity-60';

// Stable identity, so React focuses the node once, when it appears.
const focusOnMount = (node: HTMLElement | null) => node?.focus();

export function PasswordPage({ children }: { children: ReactNode }) {
  return (
    <div className="min-h-screen bg-slate-50 bg-dot-grid">
      <PublicHeader>
        <a href="/login" className={linkClass}>Sign in</a>
      </PublicHeader>
      <main className="mx-auto max-w-md px-5 py-10 sm:px-0 sm:py-14">{children}</main>
    </div>
  );
}

export function ResultCard({ title, failed = false, children }: { title: string; failed?: boolean; children: ReactNode }) {
  const Icon = failed ? XCircle : CheckCircle2;
  return (
    <section aria-labelledby="result-heading" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      <Icon className={`mb-4 size-8 ${failed ? 'text-amber-600' : 'text-emerald-600'}`} aria-hidden="true" />
      <h1 id="result-heading" ref={focusOnMount} tabIndex={-1} className="text-2xl font-semibold tracking-tight text-slate-900 focus:outline-none">
        {title}
      </h1>
      {children}
    </section>
  );
}

export function Field({ label, error, ...input }: InputHTMLAttributes<HTMLInputElement> & { name: string; label: string; error?: string }) {
  const id = `password-${input.name}`;
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium text-slate-700">{label}</label>
      <input
        id={id}
        autoCapitalize="none"
        spellCheck={false}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-error` : undefined}
        className="block w-full rounded-lg border border-slate-300 px-3.5 py-2.5 text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/25 disabled:opacity-60 aria-invalid:border-rose-500"
        {...input}
      />
      {error ? <p id={`${id}-error`} className="mt-1.5 text-sm text-rose-800">{error}</p> : null}
    </div>
  );
}

/** Submits once at a time and moves the focus to whatever went wrong. */
export function useResetForm(send: (data: FormData) => Promise<void>) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [problem, setProblem] = useState<ReturnType<typeof passwordResetProblem> | null>(null);
  const formRef = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (problem) formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"], [role="alert"]')?.focus();
  }, [problem]);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setProblem(null);
    setIsSubmitting(true);
    try {
      await send(data);
    } catch (error) {
      setProblem(passwordResetProblem(error));
    } finally {
      setIsSubmitting(false);
    }
  }

  return { formRef, onSubmit, isSubmitting, problem };
}

export function FormCard({ form, action, busy, children }: {
  form: ReturnType<typeof useResetForm>;
  action: string;
  busy: string;
  children: ReactNode;
}) {
  const { formRef, onSubmit, isSubmitting, problem } = form;
  return (
    <form ref={formRef} onSubmit={onSubmit} className="mt-6 space-y-4 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
      {children}
      {problem?.form ? (
        <p role="alert" tabIndex={-1} className="rounded-lg border border-rose-200 bg-rose-50 px-3.5 py-2.5 text-sm text-rose-800">
          {problem.form}
        </p>
      ) : null}
      <button type="submit" disabled={isSubmitting} className={`w-full ${buttonClass}`}>
        {isSubmitting ? <Loader2 className="size-4 animate-spin" aria-hidden="true" /> : null}
        {isSubmitting ? busy : action}
      </button>
    </form>
  );
}

export default function ForgotPasswordView() {
  const [sent, setSent] = useState(false);
  const form = useResetForm(async (data) => {
    await requestPasswordReset(String(data.get('email')).trim());
    setSent(true);
  });

  return (
    <PasswordPage>
      {sent ? (
        // The same words for every address: the page must not tell whether an account exists.
        <ResultCard title="Check your email">
          <p className="mt-3 text-sm leading-relaxed text-slate-600">If an account exists for that address, we sent a link.</p>
          <a href="/login" className={`mt-5 ${buttonClass}`}>Go to sign in</a>
        </ResultCard>
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Reset your password</h1>
          <p className="mt-2 text-sm leading-relaxed text-slate-600">Enter your account email to get a link for choosing a new password.</p>
          <FormCard form={form} action="Send reset link" busy="Sending…">
            <Field name="email" label="Email address" type="email" autoComplete="email" disabled={form.isSubmitting} error={form.problem?.email} />
          </FormCard>
        </>
      )}
    </PasswordPage>
  );
}
