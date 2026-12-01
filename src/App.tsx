import { useCallback, useEffect, useState } from 'react';
import { Loader2 } from './components/Icons.tsx';
import DevSimulationBar from './components/DevSimulationBar.tsx';
import {
  USE_MOCK,
  closeSession,
  createSession,
  getExercises,
  getMe,
  getProgress,
  login,
  logout,
} from './services/api.ts';
import type {
  AuthResponse,
  Exercise,
  ProgressResponse,
  Session,
  SessionAttemptEntry,
  SessionDecisionEntry,
  SessionRecapData,
  StudentProfile,
  User,
} from './types/index.ts';
import DashboardView from './views/DashboardView.tsx';
import LoginView from './views/LoginView.tsx';
import SessionRecapView from './views/SessionRecapView.tsx';
import SessionWorkspace from './views/SessionWorkspace.tsx';

type AppView = 'loading' | 'login' | 'dashboard' | 'workspace' | 'recap';

export default function App() {
  const [view, setView] = useState<AppView>('loading');
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [progress, setProgress] = useState<ProgressResponse>({
    total_xp: 0,
    completed_exercise_ids: [],
    progress: [],
  });
  const [allExercises, setAllExercises] = useState<Exercise[]>([]);

  // Active session & audit metrics
  const [activeSession, setActiveSession] = useState<Session | null>(null);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [sessionInitialDifficulty, setSessionInitialDifficulty] = useState<number>(1);
  const [sessionAttempts, setSessionAttempts] = useState<SessionAttemptEntry[]>([]);
  const [sessionDecisions, setSessionDecisions] = useState<SessionDecisionEntry[]>([]);
  const [sessionRecap, setSessionRecap] = useState<SessionRecapData | null>(null);

  const [isStartingSession, setIsStartingSession] = useState(false);
  const [isClosingSession, setIsClosingSession] = useState(false);
  const [simulationTick, setSimulationTick] = useState(0);

  const loadAuthenticatedData = useCallback(async (authPayload: AuthResponse) => {
    setUser(authPayload.user);
    setProfile(authPayload.profile);

    const [progressData, exercisesData] = await Promise.all([
      getProgress(),
      getExercises(),
    ]);

    setProgress(progressData);
    setAllExercises(exercisesData);
    setView('dashboard');
  }, []);

  // Bootstrap existing Django session (or optional ?autostart=1 in mock mode)
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const me = await getMe();
        if (!cancelled) {
          await loadAuthenticatedData(me);
        }
        return;
      } catch {
        // Not signed in yet
      }

      if (USE_MOCK && typeof window !== 'undefined') {
        const params = new URLSearchParams(window.location.search);
        if (params.get('autostart') === '1') {
          try {
            const demoAuth = await login({
              username: 'student_demo',
              password: 'demo_password',
            });
            if (!cancelled) {
              await loadAuthenticatedData(demoAuth);
            }
            return;
          } catch {
            // Fall back to login screen
          }
        }
      }

      if (!cancelled) {
        setView('login');
      }
    }

    void init();
    return () => {
      cancelled = true;
    };
  }, [loadAuthenticatedData]);

  const handleAuthenticated = async (authPayload: AuthResponse) => {
    await loadAuthenticatedData(authPayload);
  };

  const handleLogout = async () => {
    try {
      await logout();
    } catch {
      // Clear local client state regardless
    }
    setUser(null);
    setProfile(null);
    setActiveSession(null);
    setSelectedExerciseId(null);
    setSessionAttempts([]);
    setSessionDecisions([]);
    setSessionRecap(null);
    setView('login');
  };

  const pickStartingExerciseId = useCallback(
    (targetDifficulty: number, exerciseList: Exercise[], completedIds: string[]) => {
      const completedSet = new Set(completedIds || []);
      const atTarget = exerciseList.filter((ex) => ex.difficulty === targetDifficulty);
      const firstUncompletedAtTarget = atTarget.find((ex) => !completedSet.has(ex.id));
      if (firstUncompletedAtTarget) return firstUncompletedAtTarget.id;
      const anyUncompleted = exerciseList.find((ex) => !completedSet.has(ex.id));
      if (anyUncompleted) return anyUncompleted.id;
      return atTarget[0]?.id || exerciseList[0]?.id || null;
    },
    []
  );

  const handleStartOrResumeSession = async (explicitExercise: Exercise | null = null) => {
    if (isStartingSession) return;

    if (activeSession) {
      if (explicitExercise) {
        setSelectedExerciseId(explicitExercise.id);
      }
      setView('workspace');
      return;
    }

    setIsStartingSession(true);
    try {
      const newSession = await createSession();
      const exercisesList =
        allExercises.length > 0 ? allExercises : await getExercises();
      if (allExercises.length === 0) {
        setAllExercises(exercisesList);
      }

      const startId = explicitExercise
        ? explicitExercise.id
        : pickStartingExerciseId(
            newSession.current_difficulty,
            exercisesList,
            progress.completed_exercise_ids
          );

      setActiveSession(newSession);
      setSessionInitialDifficulty(newSession.current_difficulty);
      setSelectedExerciseId(startId);
      setSessionAttempts([]);
      setSessionDecisions([]);
      setSessionRecap(null);
      setView('workspace');
    } finally {
      setIsStartingSession(false);
    }
  };

  const handleProgressUpdate = useCallback(
    (newTotalXp: number, newlyCompletedExerciseId: string) => {
      setProgress((prev) => {
        const existingIds = prev.completed_exercise_ids || [];
        const updatedIds = existingIds.includes(newlyCompletedExerciseId)
          ? existingIds
          : [...existingIds, newlyCompletedExerciseId];
        return {
          ...prev,
          total_xp: newTotalXp,
          completed_exercise_ids: updatedIds,
        };
      });
    },
    []
  );

  const handleRecordAttempt = useCallback((attemptEntry: SessionAttemptEntry) => {
    setSessionAttempts((prev) => [...prev, attemptEntry]);
  }, []);

  const handleRecordDecision = useCallback((decisionEntry: SessionDecisionEntry) => {
    setSessionDecisions((prev) => {
      if (prev.some((d) => d.id === decisionEntry.id)) return prev;
      return [...prev, decisionEntry];
    });
  }, []);

  const handleEndSession = async () => {
    if (!activeSession || isClosingSession) return;
    setIsClosingSession(true);

    try {
      const closedSession = await closeSession(activeSession.id);
      try {
        const latestProgress = await getProgress();
        setProgress(latestProgress);
      } catch {
        // Retain current confirmed progress state
      }

      const completedExerciseIdsInSession = new Set(
        sessionAttempts
          .filter((a) => a.attempt?.outcome === 'CORRECT')
          .map((a) => a.exercise_id)
      );
      const sessionXpEarned = sessionAttempts.reduce(
        (sum, a) => sum + (a.xp_awarded || 0),
        0
      );

      const exerciseTitleById = new Map(allExercises.map((ex) => [ex.id, ex.title]));
      const authoritativeDecisions: SessionDecisionEntry[] = Array.isArray(
        closedSession.decisions
      )
        ? closedSession.decisions
            .slice()
            .sort((a, b) => (a.sequence_number ?? 0) - (b.sequence_number ?? 0))
            .filter((entry) => Boolean(entry && entry.decision))
            .map((entry) => ({
              ...entry.decision,
              event_id: entry.event_id,
              sequence_number: entry.sequence_number,
              exercise_id: entry.exercise_id,
              exercise_title:
                entry.exercise_title ||
                exerciseTitleById.get(entry.exercise_id) ||
                entry.exercise_id,
            }))
        : [...sessionDecisions];

      setSessionRecap({
        session: closedSession,
        initialDifficulty: sessionInitialDifficulty,
        finalDifficulty: closedSession.current_difficulty,
        attemptsCount: sessionAttempts.length,
        completedInSessionCount: completedExerciseIdsInSession.size,
        sessionXpEarned,
        decisions: authoritativeDecisions,
      });

      setActiveSession(null);
      setSelectedExerciseId(null);
      setSimulationTick((t) => t + 1);
      setView('recap');
    } finally {
      setIsClosingSession(false);
    }
  };

  const handleReturnToDashboard = async () => {
    try {
      const latestProgress = await getProgress();
      setProgress(latestProgress);
    } catch {
      // Keep cached progress
    }
    setView('dashboard');
  };

  if (view === 'loading') {
    return (
      <div className="min-h-screen bg-app-canvas flex items-center justify-center">
        <div className="inline-flex items-center gap-2.5 text-sm text-slate-600">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" aria-hidden="true" />
          <span>Loading CodeLoop...</span>
        </div>
      </div>
    );
  }

  return (
    <>
      {view === 'login' && <LoginView onAuthenticated={handleAuthenticated} />}

      {view === 'dashboard' && (
        <DashboardView
          user={user}
          profile={profile}
          progress={progress}
          allExercisesCount={allExercises.length}
          activeSession={activeSession}
          onStartSession={() => {
            void handleStartOrResumeSession(null);
          }}
          onOpenExercise={(ex) => {
            void handleStartOrResumeSession(ex);
          }}
          onLogout={() => {
            void handleLogout();
          }}
          isStartingSession={isStartingSession}
        />
      )}

      {view === 'workspace' && activeSession && (
        <SessionWorkspace
          session={activeSession}
          exercises={allExercises}
          initialExerciseId={selectedExerciseId}
          progress={progress}
          onProgressUpdate={handleProgressUpdate}
          onSessionUpdate={setActiveSession}
          onRecordAttempt={handleRecordAttempt}
          onRecordDecision={handleRecordDecision}
          onEndSession={() => {
            void handleEndSession();
          }}
          onBackToDashboard={() => {
            void handleReturnToDashboard();
          }}
          onSimulationTick={() => setSimulationTick((t) => t + 1)}
          isClosingSession={isClosingSession}
        />
      )}

      {view === 'recap' && (
        <SessionRecapView
          recap={sessionRecap}
          cumulativeXp={progress.total_xp}
          onReturnToDashboard={() => {
            void handleReturnToDashboard();
          }}
          onStartNewSession={() => {
            void handleStartOrResumeSession(null);
          }}
        />
      )}

      {USE_MOCK && view !== 'login' && (
        <DevSimulationBar
          activeSessionId={activeSession?.id || null}
          refreshTrigger={simulationTick}
        />
      )}
    </>
  );
}
