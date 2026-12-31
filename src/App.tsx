import { useEffect, useRef, useState } from 'react';
import {
  AUTH_EXPIRED_EVENT,
  USE_MOCK,
  login,
  logout,
  getMe,
  getActiveSession,
  getExercises,
  getProgress,
  getNextExercise,
  createSession,
  closeSession,
  respond,
  chooseLevel,
  ApiError,
} from './services/api';
import type {
  Exercise,
  AuthResponse,
  Session,
  NextExercise,
  SubmitAttemptResponse,
  ProgressResponse,
} from './types';

import { useEventPolling } from './hooks/useEventPolling';
import { Navigation, type Page } from './components/Navigation';
import { Path, topicName, title } from './components/Path';
import { Layers, LogOut } from './components/Icons';
import { Skeleton } from './components/Effects';
import AnswerForm from './components/AnswerForm';
import { Library, Progress, Proposal, StartCard } from './views/SessionWorkspace';
import HomeView from './views/HomeView';
import ForgotPasswordView from './views/ForgotPasswordView';
import LoginView from './views/LoginView';
import RegisterView from './views/RegisterView';
import EmailConfirmationView from './views/EmailConfirmationView';

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const auto = USE_MOCK && new URLSearchParams(location.search).get('autostart') === '1';
  if (path === '/email-confirmation/confirmed') return <EmailConfirmationView confirmed />;
  if (path === '/email-confirmation/invalid') return <EmailConfirmationView confirmed={false} />;
  if (path === '/forgot-password' && !USE_MOCK) return <ForgotPasswordView />;
  if (path === '/register' && !USE_MOCK) return <RegisterView />;
  if (path === '/app' || path === '/login' || auto) return <Account auto={auto} />;
  return <HomeView demo={USE_MOCK} />;
}

function Account({ auto }: { auto: boolean }) {
  const [auth, setAuth] = useState<AuthResponse | null>(),
    [error, setError] = useState(''),
    [revision, retry] = useState(0);
  useEffect(() => {
    let active = true;
    const expire = () => {
      setAuth(null);
      window.history.replaceState(null, '', '/login');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, expire);
    async function load() {
      setError('');
      try {
        const me = (await getMe()) ?? (auto ? await login('student_demo', 'demo_password') : null);
        if (active) setAuth(me);
      } catch (err) {
        if (active) setError(message(err));
      }
    }
    void load();
    return () => {
      active = false;
      window.removeEventListener(AUTH_EXPIRED_EVENT, expire);
    };
  }, [auto, revision]);
  if (error)
    return (
      <main className="shell space-y-4 py-10">
        <p role="alert">{error}</p>
        <button className="btn" onClick={() => retry(revision + 1)}>
          Retry
        </button>
      </main>
    );
  if (auth === undefined)
    return (
      <main className="shell py-10" role="status">
        Opening CodeLoop…
      </main>
    );
  if (!auth?.user)
    return (
      <LoginView
        onAuthenticated={(me) => {
          history.replaceState(null, '', '/app');
          setAuth(me);
        }}
      />
    );
  return (
    <Practice
      key={auth.user.id}
      username={auth.user.username || auth.user.email}
      signOut={async () => {
        await logout();
        history.replaceState(null, '', '/login');
        setAuth(null);
      }}
    />
  );
}
const message = (err: unknown) => (err instanceof Error ? err.message : 'Request failed. Please try again.');
function Practice({ username, signOut }: { username: string; signOut: () => Promise<void> }) {
  const [items, setItems] = useState<Exercise[]>([]),
    [progress, setProgress] = useState<ProgressResponse>(),
    [base, setBase] = useState<Session>();
  const [current, select] = useState<Exercise>(),
    [page, navigate] = useState<Page>('Exercises');
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const [alternatives, setAlternatives] = useState<NextExercise>();
  const lock = useRef(false),
    end = useRef<HTMLDialogElement>(null);
  const poll = useEventPolling(base?.id);
  const session = base?.status === 'CLOSED' ? base : (poll.session ?? base);
  useEffect(() => {
    if (poll.session?.status === 'CLOSED' && base?.status === 'ACTIVE') {
      setBase(poll.session);
      select(undefined);
      setAlternatives(undefined);
      navigate('Progress');
    }
  }, [poll.session, base]);
  const active = session?.status === 'ACTIVE' ? session : undefined;
  const done = new Set(progress?.completed_exercise_ids);
  const scope = active?.topic ? items.filter((e) => e.topic === active.topic) : items;

  async function run(fn: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await fn();
    } catch (err) {
      setError(message(err));
      if (err instanceof ApiError && err.status === 409) poll.refresh();
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  function show(e: Exercise, s: Session) {
    select(e);
    navigate('Practice');
    setAlternatives(undefined);
    setItems((prev) => (prev.some((item) => item.id === e.id) ? prev : [...prev, e]));
    try {
      sessionStorage.setItem('cl-current-' + s.id, e.id);
    } catch {
      /* optional resume cursor */
    }
    window.scrollTo(0, 0);
  }
  function recommend(s: Session, rec: NextExercise) {
    if (rec.exercise) show(rec.exercise, s);
    else {
      setAlternatives(rec);
      if (!current) navigate('Exercises');
    }
  }
  async function load() {
    const [catalog, ledger, existing] = await Promise.all([
      getExercises(),
      getProgress(),
      getActiveSession(),
    ]);
    setItems(catalog);
    setProgress(ledger);
    if (existing) {
      setBase(existing);
      poll.refresh(existing);
      let saved: string | null = null;
      try {
        saved = sessionStorage.getItem('cl-current-' + existing.id);
      } catch {
        /* no storage */
      }
      const resume = catalog.find((e) => e.id === saved && (!existing.topic || e.topic === existing.topic));
      if (resume) show(resume, existing);
      else recommend(existing, await getNextExercise(existing.id));
    } else if (base?.status === 'ACTIVE') {
      select(undefined);
      setBase(undefined);
      navigate('Exercises');
    }
  }
  useEffect(() => {
    void run(load);
  }, []);
  function start(e?: Exercise) {
    void run(async () => {
      if (active?.topic && e && active.topic !== e.topic)
        throw new Error('End this session before changing topics.');
      const s = active ?? (await createSession(e?.topic, e?.id));
      setBase(s);
      if (e) show(e, s);
      else recommend(s, await getNextExercise(s.id));
    });
  }
  function go(p: Page) {
    setError('');
    setNotice('');
    if (p === 'Practice' && (!current || !active)) {
      start();
      return;
    }
    navigate(p);
    if (p === 'Progress' || p === 'Practice') poll.refresh();
    window.scrollTo(0, 0);
  }
  async function grade(result: SubmitAttemptResponse) {
    poll.refresh();
    if (result.attempt.outcome !== 'CORRECT') return;
    try {
      setProgress(await getProgress());
    } catch {
      setError('Your result was saved. Refresh progress to see the new XP.');
    }
  }
  function choose(accept: boolean) {
    const proposal = active?.pending_proposal;
    if (!proposal) return;
    void run(async () => {
      const updated = await respond(proposal.id, accept ? 'ACCEPT' : 'DECLINE');
      setBase(updated);
      setAlternatives(undefined);
      poll.refresh(updated);
      setNotice(
        accept && updated.current_difficulty !== proposal.new_difficulty
          ? 'That recommendation expired. Choose another exercise.'
          : 'Next target · Level ' + updated.current_difficulty,
      );
    });
  }
  function finish() {
    if (!active) return;
    end.current?.close();
    void run(async () => {
      const closed = await closeSession(active.id);
      setBase(closed);
      select(undefined);
      navigate('Progress');
      setAlternatives(undefined);
      poll.refresh();
      setProgress(await getProgress());
    });
  }
  if (!progress)
    return error ? (
      <main className="shell py-10" role="alert">
        <p>{error}</p>
        <button className="btn mt-4" onClick={() => void run(load)}>
          Retry
        </button>
      </main>
    ) : (
      <main>
        <p className="sr-only" role="status">
          Loading your exercises…
        </p>
        <Skeleton />
      </main>
    );
  const path = { items: scope, done, open: start, busy };
  // A solved exercise is not worth going back to: offer the next one instead.
  const resume = active && current && !done.has(current.id) ? current : undefined;
  const proposal = <Proposal proposal={active?.pending_proposal} choose={choose} busy={busy} />;
  const choices =
    alternatives && !active?.pending_proposal && active ? (
      <div className="surface my-4 space-y-3 p-5">
        <h2 className="font-semibold">
          {alternatives.reason_code === 'CURRENT_ONLY'
            ? 'Finish this exercise or choose a review.'
            : alternatives.alternatives.length
              ? 'Level ' + alternatives.difficulty + ' complete'
              : 'All available exercises complete'}
        </h2>
        <p className="text-sm text-muted">
          Review a solved exercise without earning extra XP
          {alternatives.alternatives.length ? ' or choose another level.' : '.'}
        </p>
        <div className="flex flex-wrap gap-2">
          {alternatives.alternatives.map((e) => (
            <button
              type="button"
              className="btn primary"
              disabled={busy}
              key={e.id}
              onClick={() =>
                void run(async () => {
                  const updated = await chooseLevel(active.id, e.difficulty);
                  setBase(updated);
                  poll.refresh(updated);
                  show(e, updated);
                })
              }
            >
              <span>
                Level {e.difficulty} · {title(e)}
              </span>
            </button>
          ))}
          <button
            type="button"
            disabled={busy}
            className="btn"
            onClick={() => {
              setAlternatives(undefined);
              go('Exercises');
            }}
          >
            Browse exercises
          </button>
        </div>
      </div>
    ) : null;
  return (
    <>
      <div className="handoff" onAnimationEnd={(ev) => (ev.currentTarget.hidden = true)}>
        <Skeleton />
      </div>
      <Navigation
        username={username}
        busy={busy}
        page={page}
        xp={progress.total_xp}
        go={go}
        signOut={() => void run(signOut)}
      />
      <main className="shell pb-16">
        <div className="flex min-h-17 items-center justify-between gap-3 text-sm text-muted sm:min-h-22">
          <div className="flex items-center gap-2">
            <button disabled={busy} onClick={() => go('Exercises')} className="sub capitalize">
              <Layers className="size-4 max-sm:hidden" />
              {topicName(
                active?.topic ||
                  current?.topic ||
                  (items.length && items.every((e) => e.topic === items[0].topic)
                    ? items[0].topic
                    : undefined),
              )}
            </button>
            <span aria-hidden>›</span>
            {current && page === 'Practice'
              ? 'Exercise ' + String(scope.findIndex((e) => e.id === current.id) + 1).padStart(2, '0')
              : page}
          </div>
          {active && (
            <button className="sub" disabled={busy} onClick={() => end.current?.showModal()}>
              <LogOut className="size-4 max-sm:hidden" />
              End session
            </button>
          )}
        </div>
        {error && (
          <div
            className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-rose-900 bg-rose-950/30 p-3 text-sm text-rose-200"
            role="alert"
          >
            {error}
            <button className="sub" onClick={() => void run(load)}>
              Refresh
            </button>
          </div>
        )}
        {notice && (
          <div role="status" className="mb-4 flex flex-wrap items-center gap-3 text-mint">
            {notice}
            {active && current && active.current_difficulty !== current.difficulty && (
              <button
                className="btn"
                onClick={() =>
                  void run(async () => recommend(active, await getNextExercise(active.id, current.id)))
                }
              >
                Open recommended exercise
              </button>
            )}
          </div>
        )}
        {session && (poll.status === 'failed' || poll.status === 'timeout') && (
          <div role="status" className="mb-4 space-x-3 text-sm text-orange-200">
            Tutor updates are delayed. Saved answers are safe.{' '}
            <button className="sub underline" onClick={() => poll.refresh()}>
              Check again
            </button>
          </div>
        )}
        {session && poll.status === 'pending' && (
          <p className="mb-4 text-sm text-muted" role="status">
            Updating tutor suggestions… You can keep practising.
          </p>
        )}
        {current && active && (
          <div hidden={page !== 'Practice'}>
            <div className="columns">
              <div className="min-w-0 pt-1">
                <AnswerForm
                  key={active.id + current.id}
                  sessionId={active.id}
                  exercise={current}
                  completed={done.has(current.id)}
                  busy={busy || page !== 'Practice'}
                  events={poll.events}
                  run={run}
                  refresh={poll.refresh}
                  onGrade={grade}
                  pendingChoice={!!active.pending_proposal || !!alternatives}
                  onNext={() =>
                    void run(async () => recommend(active, await getNextExercise(active.id, current.id)))
                  }
                >
                  {proposal}
                  {choices}
                </AnswerForm>
              </div>
              <Path {...path} current={current.id} />
            </div>
          </div>
        )}
        {page === 'Exercises' && (
          <>
            {proposal}
            {choices}
            <Library {...path} items={items}>
              {/* Not next to a level suggestion or choice: that already is the next step. */}
              {items.length > 0 && (resume || (!active?.pending_proposal && !choices)) && (
                <StartCard
                  resume={resume}
                  solved={items.every((e) => done.has(e.id))}
                  busy={busy}
                  go={() => (resume ? go('Practice') : start())}
                />
              )}
            </Library>
          </>
        )}
        {page === 'Progress' && (
          <Progress {...path} items={items} session={session} events={poll.events}>
            {proposal}
            {choices}
            <button className="btn primary" disabled={busy || !items.length} onClick={() => go('Practice')}>
              <span>{active ? 'Resume practice' : 'New session'}</span>
            </button>
          </Progress>
        )}
      </main>
      <dialog
        ref={end}
        aria-label="Confirm end session"
        className="surface m-auto w-[92%] max-w-md space-y-5 p-6 text-ink"
      >
        <h2 className="text-lg font-bold">End this session?</h2>
        <p className="text-muted">
          Your XP and completed exercises carry over. Unanswered suggestions expire.
        </p>
        <div className="flex flex-wrap gap-3">
          <button className="btn" onClick={() => end.current?.close()}>
            Keep practising
          </button>
          <button className="btn primary" onClick={finish}>
            <span>End session</span>
          </button>
        </div>
      </dialog>
    </>
  );
}
