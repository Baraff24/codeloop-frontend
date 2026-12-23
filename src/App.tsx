import { useCallback, useEffect, useRef, useState } from 'react';
import { Loader2 } from './components/Icons.tsx';
import DevSimulationBar from './components/DevSimulationBar.tsx';
import {
  ApiError,
  AUTH_EXPIRED_EVENT,
  USE_MOCK,
  closeSession,
  createSession,
  getActiveSession,
  getExercises,
  getMe,
  getNextExercise,
  getProgress,
  getSession,
  getSessionEvents,
  isSessionClosed,
  login,
  logout,
} from './services/api.ts';
import {
  AttemptOutcome,
  EventKind,
  EventStatus,
  SessionStatus,
  type AuthResponse,
  type Exercise,
  type LearningEventDetail,
  type ProgressResponse,
  type Session,
  type SessionAttemptEntry,
  type SessionRecapData,
} from './types/index.ts';
import { DASHBOARD, appPath, parseAppPath, type AppRoute } from './utils/appPath.ts';
import { nextUnsolved } from './utils/exerciseText.ts';
import DashboardView from './views/DashboardView.tsx';
import EmailConfirmationView from './views/EmailConfirmationView.tsx';
import ForgotPasswordView from './views/ForgotPasswordView.tsx';
import HomeView from './views/HomeView.tsx';
import LoginView from './views/LoginView.tsx';
import RegisterView from './views/RegisterView.tsx';
import ResetPasswordView from './views/ResetPasswordView.tsx';
import SessionRecapView from './views/SessionRecapView.tsx';
import SessionWorkspace from './views/SessionWorkspace.tsx';

type Phase = 'loading' | 'login' | 'app';

const EMPTY_PROGRESS: ProgressResponse = {
  total_xp: 0,
  completed_exercise_ids: [],
  progress: [],
};

function pickMockStartingExercise(session: Session, exercises: Exercise[], progress: ProgressResponse) {
  const preferred = exercises.filter((exercise) => exercise.difficulty === session.current_difficulty);
  const completed = new Set(progress.completed_exercise_ids);
  return preferred.find((exercise) => !completed.has(exercise.id))
    ?? exercises.find((exercise) => !completed.has(exercise.id))
    ?? preferred[0]
    ?? exercises[0];
}

function buildRecap(
  session: Session,
  initialDifficulty: number | undefined,
  attempts: SessionAttemptEntry[],
): SessionRecapData {
  // The real API's history holds the whole session; answers seen since this sign-in may not.
  const known = USE_MOCK ? attempts : [];
  return {
    session,
    initialDifficulty: initialDifficulty ?? session.initial_difficulty ?? session.current_difficulty,
    finalDifficulty: session.current_difficulty,
    results: known.map((entry) => ({
      exercise_id: entry.exercise_id,
      correct: entry.attempt.outcome === AttemptOutcome.CORRECT,
    })),
    sessionXpEarned: USE_MOCK
      ? attempts.reduce((xp, entry) => xp + entry.xp_awarded, 0)
      : 'session_xp_earned' in session ? session.session_xp_earned as number : null,
    decisions: 'decisions' in session ? session.decisions as SessionRecapData['decisions'] : [],
    historyStatus: USE_MOCK ? undefined : 'Loading the session history…',
  };
}

function withEventHistory(
  recap: SessionRecapData,
  events: LearningEventDetail[],
  exercises: Exercise[]
): SessionRecapData {
  const titles = new Map(exercises.map((exercise) => [exercise.id, exercise.title]));
  const decisions = events.flatMap((event) => event.decision ? [{
    event_id: event.id,
    sequence_number: event.sequence_number,
    exercise_id: event.exercise_id,
    exercise_title: titles.get(event.exercise_id) ?? event.exercise_id,
    decision: event.decision,
  }] : []);
  const hasFailed = events.some((event) => event.status === EventStatus.FAILED || event.blocked_by_event_id);
  const hasPending = events.some((event) => event.status === EventStatus.PENDING);
  return {
    ...recap,
    initialDifficulty: decisions[0]?.decision.previous_difficulty ?? recap.initialDifficulty,
    finalDifficulty: decisions.at(-1)?.decision.new_difficulty ?? recap.finalDifficulty,
    results: events.filter((event) => event.kind !== EventKind.HINT_REQUESTED)
      .map((event) => ({ exercise_id: event.exercise_id, correct: event.kind === EventKind.ATTEMPT_CORRECT })),
    decisions,
    historyStatus: hasFailed
      ? 'Some adaptive events need attention on the server.'
      : hasPending ? 'The server is still processing adaptive events.' : undefined,
  };
}

export default function App() {
  const path = window.location.pathname.replace(/\/+$/, '') || '/';
  const startDemo = USE_MOCK && new URLSearchParams(window.location.search).get('autostart') === '1';

  if (path === '/email-confirmation/confirmed') return <EmailConfirmationView confirmed />;
  if (path === '/email-confirmation/invalid') return <EmailConfirmationView confirmed={false} />;
  if (path === '/register' && !USE_MOCK) return <RegisterView />;
  if (path === '/forgot-password' && !USE_MOCK) return <ForgotPasswordView />;
  if (/^\/reset-password(\/|$)/.test(path) && !USE_MOCK) return <ResetPasswordView />;
  if (path === '/login' || parseAppPath(path) || startDemo) return <PracticeApp startDemo={startDemo} />;
  return <HomeView demo={USE_MOCK} />;
}

function PracticeApp({ startDemo }: { startDemo: boolean }) {
  const [phase, setPhase] = useState<Phase>('loading');
  const [route, setRoute] = useState<AppRoute>(DASHBOARD);
  const [auth, setAuth] = useState<AuthResponse | null>(null);
  const [progress, setProgress] = useState(EMPTY_PROGRESS);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [openedExerciseId, setOpenedExerciseId] = useState<string | null>(null);
  // An exercise address that had no session to open in: offered by the main button.
  const [requestedExerciseId, setRequestedExerciseId] = useState<string | null>(null);
  const [sessionAttempts, setSessionAttempts] = useState<SessionAttemptEntry[]>([]);
  const [sessionRecap, setSessionRecap] = useState<SessionRecapData | null>(null);
  const [recapError, setRecapError] = useState('');
  const [recapLoad, setRecapLoad] = useState(0);
  const [recapRefresh, setRecapRefresh] = useState(0);

  const [isStartingSession, setIsStartingSession] = useState(false);
  const [isClosingSession, setIsClosingSession] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [bootstrapError, setBootstrapError] = useState('');
  const [actionError, setActionError] = useState('');
  const [simulationTick, setSimulationTick] = useState(0);
  const authLoad = useRef(0);
  const phaseRef = useRef<Phase>('loading');
  // Counts view changes, so a late response can tell that the student has moved on.
  const navigation = useRef(0);
  const returnTo = useRef<AppRoute | null>(null);
  // Position of the current and of the newest history entry, to tell Back from Forward.
  const entry = useRef<number>(window.history.state?.i ?? 0);
  const newestEntry = useRef(entry.current);
  const activeSessionId = useRef<string | null>(null);

  const enter = useCallback((next: Phase) => {
    phaseRef.current = next;
    setPhase(next);
  }, []);

  /** Push for what the student does, replace for redirects and corrections. */
  const navigate = useCallback((next: AppRoute, replace = false) => {
    const path = appPath(next);
    if (replace) window.history.replaceState(window.history.state, '', path);
    else if (window.location.pathname !== path) {
      newestEntry.current = (window.history.state?.i ?? 0) + 1;
      window.history.pushState({ i: newestEntry.current }, '', path);
    }
    entry.current = window.history.state?.i ?? 0;
    navigation.current += 1;
    setActionError('');
    setRoute(next);
  }, []);

  const redirectToDashboard = useCallback((message: string) => {
    navigate(DASHBOARD, true);
    setActionError(message);
  }, [navigate]);

  const loadAuthenticatedData = useCallback(async (payload: AuthResponse) => {
    const run = ++authLoad.current;
    const [progressData, catalog, session] = await Promise.all([
      getProgress(),
      getExercises(),
      getActiveSession(),
    ]);
    if (run !== authLoad.current) return;
    const target = returnTo.current ?? parseAppPath(window.location.pathname) ?? DASHBOARD;
    returnTo.current = null;
    setAuth(payload);
    setProgress(progressData);
    setExercises(catalog);
    setActiveSession(session);
    setRequestedExerciseId(!session && target.page === 'exercise' && catalog.some(({ id }) => id === target.id)
      ? target.id
      : null);
    navigate(target, true);
    enter('app');
  }, [enter, navigate]);

  const showLogin = useCallback(() => {
    window.history.replaceState(window.history.state, '', '/login');
    enter('login');
  }, [enter]);

  const bootstrap = useCallback(async () => {
    setBootstrapError('');
    try {
      let me = await getMe();
      if (!me && startDemo) {
        me = await login('student_demo', 'demo_password');
      }
      if (me) await loadAuthenticatedData(me);
      else {
        returnTo.current = parseAppPath(window.location.pathname);
        showLogin();
      }
    } catch (error) {
      setBootstrapError(error instanceof Error ? error.message : 'Unable to load CodeLoop.');
    }
  }, [loadAuthenticatedData, showLogin, startDemo]);

  useEffect(() => { void bootstrap(); }, [bootstrap]);

  useEffect(() => {
    const onPopState = () => {
      const at: number = window.history.state?.i ?? 0;
      const back = at < entry.current;
      entry.current = at;
      if (phaseRef.current === 'login') window.history.replaceState(window.history.state, '', '/login');
      // While loading, the address is read when the data arrives.
      if (phaseRef.current !== 'app') return;
      const next = parseAppPath(window.location.pathname) ?? DASHBOARD;
      // With no session an exercise entry is a dead one: step over it, the way the student was going.
      if (next.page === 'exercise' && !activeSessionId.current) {
        if (back && at > 0) return window.history.back();
        if (!back && at < newestEntry.current) return window.history.forward();
      }
      navigate(next, true);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, [navigate]);

  const bumpSimulation = useCallback(() => setSimulationTick((tick) => tick + 1), []);

  const clearAuthenticatedData = useCallback((resumeAt: AppRoute | null) => {
    authLoad.current += 1;
    navigation.current += 1;
    returnTo.current = resumeAt;
    setAuth(null);
    setProgress(EMPTY_PROGRESS);
    setExercises([]);
    setActiveSession(null);
    setOpenedExerciseId(null);
    setRequestedExerciseId(null);
    setSessionAttempts([]);
    setSessionRecap(null);
    setRoute(DASHBOARD);
    showLogin();
  }, [showLogin]);

  useEffect(() => {
    const onExpired = () => {
      clearAuthenticatedData(parseAppPath(window.location.pathname));
      setActionError('Your sign-in expired. Sign in again to continue.');
    };
    window.addEventListener(AUTH_EXPIRED_EVENT, onExpired);
    return () => window.removeEventListener(AUTH_EXPIRED_EVENT, onExpired);
  }, [clearAuthenticatedData]);

  const handleLogout = async () => {
    setIsSigningOut(true);
    setActionError('');
    try {
      await logout();
      clearAuthenticatedData(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to sign out. Please retry.');
    } finally {
      setIsSigningOut(false);
    }
  };

  useEffect(() => { activeSessionId.current = activeSession?.id ?? null; }, [activeSession]);

  // Ended in another tab. No new one is started here: that is for the student to ask.
  const handleSessionClosed = useCallback((sessionId: string) => {
    if (activeSessionId.current !== sessionId) return;
    setActiveSession(null);
    setOpenedExerciseId(null);
    redirectToDashboard('That session was closed. Start a new one to keep practising.');
  }, [redirectToDashboard]);

  const exerciseRouteId = route.page === 'exercise' ? route.id : null;
  const routeExercise = exercises.find(({ id }) => id === exerciseRouteId) ?? null;
  const exerciseProblem = !routeExercise
    ? 'That exercise could not be found.'
    : !activeSession
      ? 'No practice session is open. Start one to practise.'
      : activeSession.topic && routeExercise.topic !== activeSession.topic
        ? 'Your open session covers another topic, so that exercise cannot be opened now.'
        : '';

  useEffect(() => {
    if (phase !== 'app' || !exerciseRouteId) return;
    if (exerciseProblem) redirectToDashboard(exerciseProblem);
    else {
      setOpenedExerciseId(exerciseRouteId);
      setRequestedExerciseId(null);
    }
  }, [exerciseProblem, exerciseRouteId, phase, redirectToDashboard]);

  const openExercise = (exercise: Exercise) => {
    setExercises((catalog) => catalog.some(({ id }) => id === exercise.id)
      ? catalog
      : [...catalog, exercise]
    );
    navigate({ page: 'exercise', id: exercise.id });
  };

  const completed = new Set(progress.completed_exercise_ids);
  const unfinished = activeSession
    ? exercises.find(({ id }) => id === openedExerciseId && !completed.has(id)) ?? null
    : null;
  const requested = exercises.find(({ id }) => id === requestedExerciseId) ?? null;

  const handleStartOrResumeSession = async (explicitExercise?: Exercise) => {
    if (isStartingSession || isSigningOut || isClosingSession) return;
    setIsStartingSession(true);
    setActionError('');
    const run = authLoad.current;
    const startedAt = navigation.current;
    let session = activeSession;
    try {
      if (!session) {
        session = await createSession();
        if (run !== authLoad.current) return;
        setActiveSession(session);
        setSessionAttempts([]);
        setOpenedExerciseId(null);
      }
      if (explicitExercise && session.topic && explicitExercise.topic !== session.topic) {
        setActionError('End the active session before opening an exercise from another topic.');
        return;
      }

      let exercise: Exercise | null | undefined = explicitExercise;
      if (!exercise) {
        if (USE_MOCK) {
          exercise = pickMockStartingExercise(session, exercises, progress);
        } else {
          const recommendation = await getNextExercise(session.id);
          if (run !== authLoad.current) return;
          // The session may have been closed while this was on its way.
          handleDifficultyUpdate(session.id, recommendation.difficulty);
          // The API recommends at the session's level only: go on with whatever is left.
          const { topic } = session;
          exercise = recommendation.exercise ?? nextUnsolved(
            exercises.filter((candidate) => !topic || candidate.topic === topic), undefined, completed);
        }
      }

      if (startedAt !== navigation.current) return;
      if (exercise) openExercise(exercise);
      else {
        navigate(DASHBOARD);
        setActionError('You solved every exercise. Pick one from the list to practise it again.');
      }
    } catch (error) {
      if (run !== authLoad.current) return;
      if (session && isSessionClosed(error)) {
        // The ref may not have caught up with a session created just above.
        activeSessionId.current = session.id;
        handleSessionClosed(session.id);
        return;
      }
      setActionError(error instanceof Error ? error.message : 'Unable to open the practice session.');
    } finally {
      setIsStartingSession(false);
    }
  };

  const handleProgressUpdate = useCallback(async (exerciseId: string, totalXp?: number) => {
    setProgress((previous) => ({
      ...previous,
      total_xp: totalXp ?? previous.total_xp,
      completed_exercise_ids: previous.completed_exercise_ids.includes(exerciseId)
        ? previous.completed_exercise_ids
        : [...previous.completed_exercise_ids, exerciseId],
    }));
    if (!USE_MOCK) {
      // A late answer must not land after a sign-out or in another sign-in.
      const run = authLoad.current;
      try {
        const latest = await getProgress();
        if (run === authLoad.current) setProgress(latest);
      } catch {
        if (run === authLoad.current) {
          setActionError('Your completion was saved. The XP total could not be refreshed yet.');
        }
      }
    }
  }, []);

  const handleRecordAttempt = useCallback((entry: SessionAttemptEntry) => {
    setSessionAttempts((previous) =>
      previous.some(({ event_id }) => event_id === entry.event_id) ? previous : [...previous, entry]
    );
  }, []);

  const handleDifficultyUpdate = useCallback((sessionId: string, difficulty: number) => {
    setActiveSession((session) => session?.id === sessionId
      ? { ...session, current_difficulty: difficulty }
      : session);
  }, []);

  const handleEndSession = async () => {
    if (!activeSession || isClosingSession) return;
    setIsClosingSession(true);
    setActionError('');
    const run = authLoad.current;
    const startedAt = navigation.current;
    try {
      const session = await closeSession(activeSession.id);
      if (run !== authLoad.current) return;
      setSessionRecap(buildRecap(session, activeSession.initial_difficulty, sessionAttempts));
      setActiveSession(null);
      setOpenedExerciseId(null);
      bumpSimulation();
      // Replaces the address of the exercise, which belongs to the session that just ended.
      if (startedAt === navigation.current) navigate({ page: 'recap', id: session.id }, true);
      try {
        const latest = await getProgress();
        if (run === authLoad.current) setProgress(latest);
      } catch {
        if (run === authLoad.current) setActionError('The session was closed. The XP total could not be refreshed yet.');
      }
    } catch (error) {
      if (run === authLoad.current) {
        setActionError(error instanceof Error ? error.message : 'Unable to close the practice session.');
      }
    } finally {
      setIsClosingSession(false);
    }
  };

  const recapRouteId = route.page === 'recap' ? route.id : null;
  const recap = sessionRecap?.session.id === recapRouteId ? sessionRecap : null;
  const closedSessionId = recap?.session.id;

  // A refreshed recap address: read the session first, so that an open one is never closed.
  useEffect(() => {
    if (phase !== 'app' || !recapRouteId || closedSessionId) return;
    if (USE_MOCK) {
      redirectToDashboard('That session recap is no longer available.');
      return;
    }
    let cancelled = false;
    const run = authLoad.current;
    setRecapError('');
    void (async () => {
      try {
        const { status } = await getSession(recapRouteId);
        if (cancelled) return;
        if (status !== SessionStatus.CLOSED) {
          redirectToDashboard('That session is still open, so it has no recap yet.');
          return;
        }
        const session = await closeSession(recapRouteId);
        if (cancelled) return;
        setActiveSession((open) => open?.id === session.id ? null : open);
        setSessionRecap(buildRecap(session, undefined, []));
      } catch (error) {
        // An expired sign-in keeps its own page and message.
        if (cancelled || run !== authLoad.current) return;
        const message = error instanceof Error ? error.message : 'Unable to load the session recap.';
        // A passing failure keeps the address, the only way back to this recap.
        if (error instanceof ApiError && (error.status === 0 || error.status >= 500)) setRecapError(message);
        else redirectToDashboard(error instanceof ApiError && error.status === 404
          ? 'That session could not be found.'
          : message);
      }
    })();
    return () => { cancelled = true; };
  }, [closedSessionId, phase, recapLoad, recapRouteId, redirectToDashboard]);

  useEffect(() => {
    if (USE_MOCK || !closedSessionId) return;

    const controller = new AbortController();
    const deadline = Date.now() + 15_000;
    let timer: ReturnType<typeof setTimeout>;
    const refresh = async () => {
      try {
        const events = await getSessionEvents(closedSessionId, undefined, controller.signal);
        if (controller.signal.aborted) return;
        setSessionRecap((recap) => recap && withEventHistory(recap, events, exercises));
        if (Date.now() < deadline && events.some((event) =>
          event.status === EventStatus.PENDING && !event.blocked_by_event_id
        )) {
          timer = setTimeout(() => { void refresh(); }, 1_000);
        }
      } catch (error) {
        if (controller.signal.aborted) return;
        setSessionRecap((recap) => recap && {
          ...recap,
          historyStatus: `The list of your exercises could not be loaded.${error instanceof Error ? ` ${error.message}` : ''}`,
        });
      }
    };
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [closedSessionId, exercises, recapRefresh]);

  const pageTitle = phase === 'login' ? 'Sign in'
    : route.page === 'exercise' ? routeExercise?.title ?? 'Exercise'
      : route.page === 'recap' ? 'Session recap'
        : 'Your path';
  useEffect(() => { document.title = `${pageTitle} · CodeLoop`; }, [pageTitle]);

  // The other pages focus their own heading; sign-in has none that does.
  useEffect(() => {
    const heading = phase === 'login' ? document.querySelector('h1') : null;
    if (!heading) return;
    heading.tabIndex = -1;
    heading.focus();
  }, [phase]);

  const handleReturnToDashboard = () => navigate(DASHBOARD);

  const loading = (label: string) => (
    <div className="inline-flex items-center gap-2.5 text-sm text-slate-600" role="status">
      <Loader2 className="w-4 h-4 animate-spin text-indigo-600" aria-hidden="true" />
      <span>{label}</span>
    </div>
  );

  if (phase === 'loading') {
    return (
      <main className="min-h-screen bg-app-canvas flex items-center justify-center p-4">
        {bootstrapError ? (
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
            <p role="alert">{bootstrapError}</p>
            <button type="button" className="mt-3 font-medium text-indigo-700" onClick={() => void bootstrap()}>
              Retry connection
            </button>
          </div>
        ) : loading('Loading CodeLoop...')}
      </main>
    );
  }

  return (
    <>
      {phase === 'login' && <LoginView onAuthenticated={loadAuthenticatedData} />}

      {phase === 'app' && route.page === 'dashboard' && (
        <DashboardView
          user={auth?.user ?? null}
          profile={auth?.profile ?? null}
          progress={progress}
          catalog={exercises}
          activeSession={activeSession}
          unfinished={unfinished}
          requested={requested}
          onStartSession={() => void handleStartOrResumeSession(unfinished ?? requested ?? undefined)}
          onOpenExercise={(exercise) => void handleStartOrResumeSession(exercise)}
          onLogout={() => void handleLogout()}
          isStartingSession={isStartingSession || isClosingSession}
          isSigningOut={isSigningOut}
        />
      )}

      {phase === 'app' && routeExercise && activeSession && !exerciseProblem && (
        <SessionWorkspace
          key={`${activeSession.id}/${routeExercise.id}`}
          session={activeSession}
          exercises={exercises}
          initialExerciseId={routeExercise.id}
          progress={progress}
          onExerciseChange={openExercise}
          onProgressUpdate={handleProgressUpdate}
          onDifficultyUpdate={handleDifficultyUpdate}
          onRecordAttempt={handleRecordAttempt}
          onEndSession={() => void handleEndSession()}
          onBackToDashboard={handleReturnToDashboard}
          onSimulationTick={bumpSimulation}
          onSessionClosed={handleSessionClosed}
          isClosingSession={isClosingSession}
        />
      )}

      {phase === 'app' && route.page === 'recap' && (recap ? (
        <SessionRecapView
          key={recap.session.id}
          recap={recap}
          exercises={exercises}
          completedIds={completed}
          cumulativeXp={progress.total_xp}
          onOpenExercise={(exercise) => void handleStartOrResumeSession(exercise)}
          onReturnToDashboard={handleReturnToDashboard}
          onStartNewSession={() => void handleStartOrResumeSession()}
          onRefreshHistory={() => setRecapRefresh((refresh) => refresh + 1)}
          isStartingSession={isStartingSession || isClosingSession}
        />
      ) : (
        <main className="min-h-screen bg-app-canvas flex flex-col items-center justify-center gap-3 p-4">
          {recapError ? (
            <>
              <p role="alert" className="text-sm text-slate-700">{recapError}</p>
              <button type="button" autoFocus className="text-sm font-medium text-indigo-700" onClick={() => setRecapLoad((load) => load + 1)}>
                Retry
              </button>
            </>
          ) : loading('Loading the session recap…')}
          <button type="button" className="text-sm font-medium text-indigo-700 underline" onClick={handleReturnToDashboard}>
            Dashboard
          </button>
        </main>
      ))}

      {/* After the page and sticky, not fixed: at the end of the scroll it covers nothing. */}
      {actionError && (
        <div role="alert" className="sticky bottom-14 z-40 mx-auto mb-4 flex w-[calc(100%-2rem)] max-w-lg items-center gap-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 shadow-sm">
          <span className="flex-1">{actionError}</span>
          <button type="button" className="font-medium" onClick={() => setActionError('')}>Dismiss</button>
        </div>
      )}

      {USE_MOCK && phase === 'app' && (
        <DevSimulationBar activeSessionId={activeSession?.id ?? null} refreshTrigger={simulationTick} />
      )}
    </>
  );
}
