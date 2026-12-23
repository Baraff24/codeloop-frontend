import { useState, type FormEvent } from 'react';
import { ArrowRight, Code2, Loader2, Lock } from '../components/Icons.tsx';
import PublicHeader from '../components/PublicHeader.tsx';
import { USE_MOCK, login } from '../services/api.ts';
import type { AuthResponse } from '../types/index.ts';

export interface LoginViewProps {
  onAuthenticated: (authPayload: AuthResponse) => void | Promise<void>;
}

export default function LoginView({ onAuthenticated }: LoginViewProps) {
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  const performLogin = async (loginIdentifier: string, loginPassword: string) => {
    setError('');
    setIsLoading(true);
    try {
      const authData = await login(loginIdentifier, loginPassword);
      await onAuthenticated(authData);
    } catch (err: unknown) {
      setError(
        err instanceof Error && err.message
          ? err.message
          : 'Sign in failed. Please check your credentials.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    void performLogin(identifier.trim(), password);
  };

  const handleDemoSignIn = () => {
    void performLogin('student_demo', 'demo_password');
  };

  return (
    <div className="min-h-screen bg-slate-50 bg-dot-grid flex flex-col">
      <PublicHeader />

      <main className="flex-1 flex items-center justify-center px-4 py-12 pb-24">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2 text-center">
            <div className="inline-flex items-center justify-center bg-indigo-600 text-white p-2.5 rounded-xl shadow-sm shadow-indigo-600/25 mb-1">
              <Code2 className="w-5 h-5" aria-hidden="true" />
            </div>
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900 text-balance">
              Sign in to CodeLoop
            </h1>
            <p className="text-sm leading-relaxed text-slate-600">
              Practice Python fundamentals with deterministic grading, rule-based hints, and non-punitive progress tracking.
            </p>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-2xl shadow-sm p-6 sm:p-7 space-y-5">
            {USE_MOCK && (
              <div className="space-y-3 pb-5 border-b border-slate-200/80">
                <button
                  type="button"
                  onClick={handleDemoSignIn}
                  disabled={isLoading}
                  className="group w-full inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50 transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
                >
                  {isLoading ? (
                    <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <ArrowRight
                      className="w-4 h-4 transition-transform group-hover:translate-x-0.5"
                      aria-hidden="true"
                    />
                  )}
                  <span>
                    Sign in as Demo Student (<code className="font-mono text-indigo-100">student_demo</code>)
                  </span>
                </button>
                <p className="text-xs text-slate-500 text-center">
                  Runs against the local in-memory adaptive simulation engine.
                </p>
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="login-identifier"
                  className="block text-xs font-medium text-slate-700"
                >
                  {USE_MOCK ? 'Username' : 'Email address'}
                </label>
                <input
                  id="login-identifier"
                  name={USE_MOCK ? 'username' : 'email'}
                  type={USE_MOCK ? 'text' : 'email'}
                  autoComplete="username"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                  value={identifier}
                  onChange={(event) => setIdentifier(event.target.value)}
                  disabled={isLoading}
                  placeholder={USE_MOCK ? 'student_demo' : undefined}
                  className="block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="login-password"
                  className="block text-xs font-medium text-slate-700"
                >
                  Password
                </label>
                <input
                  id="login-password"
                  name="password"
                  type="password"
                  autoComplete="current-password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  disabled={isLoading}
                  placeholder="Enter your password"
                  className="block w-full rounded-lg border border-slate-200 bg-white px-3.5 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 shadow-xs focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                />
                {USE_MOCK ? null : (
                  <p className="text-right text-xs">
                    <a href="/forgot-password" className="rounded font-semibold text-indigo-700 hover:text-indigo-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
                      Forgot password?
                    </a>
                  </p>
                )}
              </div>

              {error && (
                <div
                  role="alert"
                  className="rounded-lg border border-rose-200 border-l-4 border-l-rose-500 bg-rose-50 px-3.5 py-2.5 text-xs text-rose-800"
                >
                  {error}
                </div>
              )}

              <button
                type="submit"
                disabled={isLoading}
                className={`w-full inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-medium active:scale-[0.99] transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:opacity-50 ${
                  USE_MOCK
                    ? 'border border-slate-200 bg-white text-slate-800 shadow-xs hover:bg-slate-50 hover:border-slate-300'
                    : 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700'
                }`}
              >
                <Lock className="w-4 h-4" aria-hidden="true" />
                <span>Sign in with credentials</span>
              </button>
            </form>
            {USE_MOCK ? null : (
              <p className="border-t border-slate-200 pt-4 text-center text-sm text-slate-600">
                New to CodeLoop?{' '}
                <a href="/register" className="rounded font-semibold text-indigo-700 hover:text-indigo-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600">
                  Create an account
                </a>
              </p>
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
