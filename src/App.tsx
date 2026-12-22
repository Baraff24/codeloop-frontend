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
  getSessionEvents,
  login,
  logout,
} from './services/api.ts';
import {
  AttemptOutcome,
  EventKind,
  EventStatus,
  type AuthResponse,
  type Exercise,
  type LearningEventDetail,
  type ProgressResponse,
  type Session,
  type SessionAttemptEntry,
  type SessionRecapData,
} from './types/index.ts';
import DashboardView from './views/DashboardView.tsx';
import EmailConfirmationView from './views/EmailConfirmationView.tsx';
import HomeView from './views/HomeView.tsx';
import LoginView from './views/LoginView.tsx';
import RegisterView from './views/RegisterView.tsx';
import SessionRecapView from './views/SessionRecapView.tsx';
import SessionWorkspace from './views/SessionWorkspace.tsx';

type AppView = 'loading' | 'login' | 'dashboard' | 'workspace' | 'recap';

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

function withEventHistory(
  recap: SessionRecapData,
  events: LearningEventDetail[],
  exercises: Exercise[]
): SessionRecapData {
  const titles = new Map(exercises.map((exercise) => [exercise.id, exercise.title]));
  const correct = events.filter((event) => event.kind === EventKind.ATTEMPT_CORRECT);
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
    attemptsCount: events.filter((event) => event.kind !== EventKind.HINT_REQUESTED).length,
    completedInSessionCount: new Set(correct.map((event) => event.exercise_id)).size,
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
  if (path === '/login' || path === '/app' || startDemo) return <PracticeApp startDemo={startDemo} />;
  return <HomeView demo={USE_MOCK} />;
}

function PracticeApp({ startDemo }: { startDemo: boolean }) {
  const [view, setView] = useState<AppView>('loading');
  const [auth, setAuth] = useState<AuthResponse | null>(null);
  const [progress, setProgress] = useState(EMPTY_PROGRESS);
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [sessionAttempts, setSessionAttempts] = useState<SessionAttemptEntry[]>([]);
  const [sessionRecap, setSessionRecap] = useState<SessionRecapData | null>(null);
  const [recapRefresh, setRecapRefresh] = useState(0);

  const [isStartingSession, setIsStartingSession] = useState(false);
  const [isClosingSession, setIsClosingSession] = useState(false);
  const [isSigningOut, setIsSigningOut] = useState(false);
  const [bootstrapError, setBootstrapError] = useState('');
  const [actionError, setActionError] = useState('');
  const [simulationTick, setSimulationTick] = useState(0);
  const authLoad = useRef(0);

  const loadAuthenticatedData = useCallback(async (payload: AuthResponse) => {
    const run = ++authLoad.current;
    const [progressData, catalog, session] = await Promise.all([
      getProgress(),
      getExercises(),
      getActiveSession(),
    ]);
    if (run !== authLoad.current) return;
    setActionError('');
    setAuth(payload);
    setProgress(progressData);
    setExercises(catalog);
    setActiveSession(session);
    window.history.replaceState(null, '', '/app');
    setView('dashboard');
  }, []);

  const bootstrap = useCallback(async () => {
    setBootstrapError('');
    try {
      let me = await getMe();
      if (!me && startDemo) {
        me = await login('student_demo', 'demo_password');
      }
      if (me) await loadAuthenticatedData(me);
      else {
        window.history.replaceState(null, '', '/login');
        setView('login');
      }
    } catch (error) {
      setBootstrapError(error instanceof Error ? error.message : 'Unable to load CodeLoop.');
    }
  }, [loadAuthenticatedData, startDemo]);

  useEffect(() => { void bootstrap(); }, [bootstrap]);

  const bumpSimulation = useCallback(() => setSimulationTick((tick) => tick + 1), []);

  const clearAuthenticatedData = useCallback(() => {
    authLoad.current += 1;
    setAuth(null);
    setProgress(EMPTY_PROGRESS);
    setExercises([]);
    setActiveSession(null);
    setSelectedExerciseId(null);
    setSessionAttempts([]);
    setSessionRecap(null);
    window.history.replaceState(null, '', '/login');
    setView('login');
  }, []);

  useEffect(() => {
    const onExpired = () => {
      clearAuthenticatedData();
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
      clearAuthenticatedData();
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to sign out. Please retry.');
    } finally {
      setIsSigningOut(false);
    }
  };

  const selectExercise = (exercise: Exercise) => {
    setExercises((catalog) => catalog.some(({ id }) => id === exercise.id)
      ? catalog
      : [...catalog, exercise]
    );
    setSelectedExerciseId(exercise.id);
  };

  const handleStartOrResumeSession = async (explicitExercise?: Exercise) => {
    if (isStartingSession || isSigningOut) return;
    setIsStartingSession(true);
    setActionError('');
    try {
      let session = activeSession;
      if (!session) {
        session = await createSession();
        setActiveSession(session);
        setSessionAttempts([]);
      }
      if (explicitExercise && session.topic && explicitExercise.topic !== session.topic) {
        setActionError('End the active session before opening an exercise from another topic.');
        return;
      }

      let exerciseId = explicitExercise?.id ?? selectedExerciseId;
      if (!exerciseId) {
        if (USE_MOCK) {
          exerciseId = pickMockStartingExercise(session, exercises, progress)?.id ?? null;
        } else {
          const recommendation = await getNextExercise(session.id);
          setActiveSession({ ...session, current_difficulty: recommendation.difficulty });
          if (recommendation.exercise) {
            selectExercise(recommendation.exercise);
            exerciseId = recommendation.exercise.id;
          }
        }
      }

      setSelectedExerciseId(exerciseId);
      setSessionRecap(null);
      setView('workspace');
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setActiveSession(null);
        setSelectedExerciseId(null);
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
    try {
      const session = await closeSession(activeSession.id);
      setSessionRecap({
        session,
        initialDifficulty: activeSession.initial_difficulty ?? session.current_difficulty,
        finalDifficulty: session.current_difficulty,
        attemptsCount: sessionAttempts.length,
        completedInSessionCount: new Set(
          sessionAttempts.filter((entry) => entry.attempt.outcome === AttemptOutcome.CORRECT)
            .map((entry) => entry.exercise_id)
        ).size,
        sessionXpEarned: USE_MOCK
          ? sessionAttempts.reduce((xp, entry) => xp + entry.xp_awarded, 0)
          : 'session_xp_earned' in session ? session.session_xp_earned : null,
        decisions: 'decisions' in session ? session.decisions : [],
        historyStatus: USE_MOCK ? undefined : 'Loading the session history…',
      });
      setActiveSession(null);
      setSelectedExerciseId(null);
      bumpSimulation();
      setView('recap');
      try {
        setProgress(await getProgress());
      } catch {
        setActionError('The session was closed. The XP total could not be refreshed yet.');
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : 'Unable to close the practice session.');
    } finally {
      setIsClosingSession(false);
    }
  };

  const closedSessionId = sessionRecap?.session.id;
  useEffect(() => {
    if (USE_MOCK || view !== 'recap' || !closedSessionId) return;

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
          historyStatus: error instanceof Error ? error.message : 'Unable to load the session history.',
        });
      }
    };
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [closedSessionId, exercises, recapRefresh, view]);

  const handleReturnToDashboard = () => {
    setActionError('');
    setView('dashboard');
  };

  if (view === 'loading') {
    return (
      <main className="min-h-screen bg-app-canvas flex items-center justify-center p-4">
        {bootstrapError ? (
          <div className="rounded-xl border border-slate-200 bg-white p-5 text-sm text-slate-700">
            <p role="alert">{bootstrapError}</p>
            <button type="button" className="mt-3 font-medium text-indigo-700" onClick={() => void bootstrap()}>
              Retry connection
            </button>
          </div>
        ) : (
          <div className="inline-flex items-center gap-2.5 text-sm text-slate-600">
            <Loader2 className="w-4 h-4 animate-spin text-indigo-600" aria-hidden="true" />
            <span>Loading CodeLoop...</span>
          </div>
        )}
      </main>
    );
  }

  return (
    <>
      {actionError && (
        <div role="alert" className="fixed bottom-14 left-4 right-4 z-40 mx-auto flex max-w-lg items-center gap-4 rounded-lg border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-900 shadow-sm">
          <span className="flex-1">{actionError}</span>
          <button type="button" className="font-medium" onClick={() => setActionError('')}>Dismiss</button>
        </div>
      )}

      {view === 'login' && <LoginView onAuthenticated={loadAuthenticatedData} />}

      {view === 'dashboard' && (
        <DashboardView
          user={auth?.user ?? null}
          profile={auth?.profile ?? null}
          progress={progress}
          catalog={exercises}
          activeSession={activeSession}
          onStartSession={() => void handleStartOrResumeSession()}
          onOpenExercise={(exercise) => void handleStartOrResumeSession(exercise)}
          onLogout={() => void handleLogout()}
          isStartingSession={isStartingSession}
          isSigningOut={isSigningOut}
        />
      )}

      {view === 'workspace' && activeSession && (
        <SessionWorkspace
          key={activeSession.id}
          session={activeSession}
          exercises={exercises}
          initialExerciseId={selectedExerciseId}
          progress={progress}
          onExerciseChange={selectExercise}
          onProgressUpdate={handleProgressUpdate}
          onDifficultyUpdate={handleDifficultyUpdate}
          onRecordAttempt={handleRecordAttempt}
          onEndSession={() => void handleEndSession()}
          onBackToDashboard={handleReturnToDashboard}
          onSimulationTick={bumpSimulation}
          isClosingSession={isClosingSession}
        />
      )}

      {view === 'recap' && (
        <SessionRecapView
          recap={sessionRecap}
          cumulativeXp={progress.total_xp}
          onReturnToDashboard={handleReturnToDashboard}
          onStartNewSession={() => void handleStartOrResumeSession()}
          onRefreshHistory={() => setRecapRefresh((refresh) => refresh + 1)}
          isStartingSession={isStartingSession || isClosingSession}
        />
      )}

      {USE_MOCK && view !== 'login' && (
        <DevSimulationBar activeSessionId={activeSession?.id ?? null} refreshTrigger={simulationTick} />
      )}
    </>
  );
}
