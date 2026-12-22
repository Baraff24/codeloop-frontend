import { useEffect, useState } from 'react';
import { confirmPasswordReset } from '../services/api.ts';
import { Field, FormCard, PasswordPage, ResultCard, buttonClass, useResetForm } from './ForgotPasswordView.tsx';

/** A pure read, so that StrictMode can run it twice before the address is cleared. */
function readLink() {
  const path = window.location.pathname.replace(/\/+$/, '');
  const match = /^\/reset-password\/([\w-]+)\/([\w-]+)$/.exec(path);
  return { link: match ? { uid: match[1], token: match[2] } : null, cleared: path === '/reset-password' };
}

export default function ResetPasswordView() {
  const [{ link, cleared }] = useState(readLink);
  const [done, setDone] = useState(false);
  const form = useResetForm(async (data) => {
    if (!link) return;
    await confirmPasswordReset({
      ...link,
      password1: String(data.get('new_password1')),
      password2: String(data.get('new_password2')),
    });
    setDone(true);
  });

  // The token stays in memory only: not in the address bar, a bookmark or a referrer.
  useEffect(() => { window.history.replaceState(null, '', '/reset-password'); }, []);

  const requestAgain = <a href="/forgot-password" className={`mt-5 ${buttonClass}`}>Request a new link</a>;

  return (
    <PasswordPage>
      <meta name="referrer" content="no-referrer" />
      {done ? (
        <ResultCard title="Password changed">
          <p className="mt-3 text-sm leading-relaxed text-slate-600">You can now sign in with your new password.</p>
          <a href="/login" className={`mt-5 ${buttonClass}`}>Go to sign in</a>
        </ResultCard>
      ) : cleared ? (
        <ResultCard title="Open the link from the email again" failed>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">For your security, the link is not kept after the page reloads.</p>
          {requestAgain}
        </ResultCard>
      ) : !link || form.problem?.invalidLink ? (
        <ResultCard title="This link is invalid or has expired" failed>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">Ask for a new one and use it from the latest email.</p>
          {requestAgain}
        </ResultCard>
      ) : (
        <>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900 sm:text-3xl">Choose a new password</h1>
          <FormCard form={form} action="Set new password" busy="Saving…">
            <Field name="new_password1" label="New password" type="password" autoComplete="new-password" disabled={form.isSubmitting} error={form.problem?.password1} />
            <Field name="new_password2" label="Confirm new password" type="password" autoComplete="new-password" disabled={form.isSubmitting} error={form.problem?.password2} />
          </FormCard>
        </>
      )}
    </PasswordPage>
  );
}
