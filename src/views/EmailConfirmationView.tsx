import { ArrowRight, CheckCircle2, XCircle } from '../components/Icons.tsx';
import PublicHeader from '../components/PublicHeader.tsx';

export default function EmailConfirmationView({ confirmed }: { confirmed: boolean }) {
  const Icon = confirmed ? CheckCircle2 : XCircle;

  return (
    <div className="min-h-screen bg-slate-50 bg-dot-grid">
      <PublicHeader />
      <main className="mx-auto max-w-md px-5 py-10 sm:px-0 sm:py-14">
        <section aria-labelledby="email-result-heading" className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <Icon className={`mb-4 size-8 ${confirmed ? 'text-emerald-600' : 'text-amber-600'}`} aria-hidden="true" />
          <h1 id="email-result-heading" className="text-2xl font-semibold tracking-tight text-slate-900">
            {confirmed ? 'Email confirmed' : 'Confirmation link unavailable'}
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-slate-600">
            {confirmed
              ? 'Your email address is verified. You can sign in and start practicing.'
              : 'This link is invalid or has expired. If you have already verified your email, you can sign in.'}
          </p>
          <a
            href="/login"
            className="mt-5 inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-indigo-600"
          >
            Go to sign in
            <ArrowRight className="size-4" aria-hidden="true" />
          </a>
        </section>
      </main>
    </div>
  );
}
