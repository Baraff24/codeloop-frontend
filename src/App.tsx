import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import DevSimulationBar from './components/DevSimulationBar.jsx';
import {
  USE_MOCK,
  closeSession,
  createSession,
  getExercises,
  getMe,
  getProgress,
  login,
  logout,
} from './services/api.js';
import DashboardView from './views/DashboardView.jsx';
import LoginView from './views/LoginView.jsx';
import SessionRecapView from './views/SessionRecapView.jsx';
import SessionWorkspace from './views/SessionWorkspace.jsx';

interface UserInfo {
  id: string;
  username: string;
  email: string;
}

interface StudentProfile {
  id: string;
  initial_difficulty: number;
}

interface AuthPayload {
  user: UserInfo;
  profile: StudentProfile;
}

interface ExerciseItem {
  id: string;
  title: string;
  topic: string;
  kind: string;
  difficulty: number;
  prompt: string;
  code_snippet: string;
  options: Array<{ id: string; label: string }> | null;
  slots: Array<{ id: string; label: string; placeholder: string }> | null;
  base_xp: number;
  is_active: boolean;
}

interface ProgressState {
  total_xp: number;
  completed_exercise_ids: string[];
  progress: Array<{
    id: string;
    exercise_id: string;
    exercise_title: string;
    topic: string;
    difficulty: number;
    completed_at: string;
    xp_awarded: number;
  }>;
}

interface AdaptationDecisionPayload {
  id: string;
  action: string;
  rule_code: string;
  policy_version: string;
  reason: string;
  evidence?: Record<string, unknown>;
  previous_difficulty?: number;
  new_difficulty?: number;
  hint?: { id: string; order: number; content: string } | null;
  next_exercise_id?: string | null;
  created_at: string;
}

interface AuthoritativeDecisionRecord {
  event_id: string;
  sequence_number: number;
  exercise_id: string;
  exercise_title?: string;
  decision: AdaptationDecisionPayload;
}

interface PracticeSession {
  id: string;
  status: string;
  initial_difficulty?: number;
  current_difficulty: number;
  started_at: string;
  ended_at: string | null;
  decisions?: AuthoritativeDecisionRecord[];
}

interface SessionAttemptEntry {
  attempt: {
    id: string;
    submission_key: string;
    outcome: string;
    feedback: string;
    received_at: string;
  };
  exercise_id: string;
  exercise_title: string;
  xp_awarded: number;
  first_completion: boolean;
}

interface SessionDecisionEntry {
  id: string;
  event_id: string;
  sequence_number?: number;
  event_kind?: string;
  exercise_id: string;
  exercise_title: string;
  action: string;
  rule_code: string;
  policy_version: string;
  reason: string;
  evidence?: Record<string, unknown>;
  created_at: string;
}

interface SessionRecapData {
  session: PracticeSession;
  initialDifficulty: number;
  finalDifficulty: number;
  attemptsCount: number;
  completedInSessionCount: number;
  sessionXpEarned: number;
  decisions: SessionDecisionEntry[];
}

type AppView = 'loading' | 'login' | 'dashboard' | 'workspace' | 'recap';

export default function App() {
  const [view, setView] = useState<AppView>('loading');
  const [user, setUser] = useState<UserInfo | null>(null);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [progress, setProgress] = useState<ProgressState>({
    total_xp: 0,
    completed_exercise_ids: [],
    progress: [],
  });
  const [allExercises, setAllExercises] = useState<ExerciseItem[]>([]);

  // Active session & audit metrics
  const [activeSession, setActiveSession] = useState<PracticeSession | null>(null);
  const [selectedExerciseId, setSelectedExerciseId] = useState<string | null>(null);
  const [sessionInitialDifficulty, setSessionInitialDifficulty] = useState<number>(1);
  const [sessionAttempts, setSessionAttempts] = useState<SessionAttemptEntry[]>([]);
  const [sessionDecisions, setSessionDecisions] = useState<SessionDecisionEntry[]>([]);
  const [sessionRecap, setSessionRecap] = useState<SessionRecapData | null>(null);

  const [isStartingSession, setIsStartingSession] = useState(false);
  const [isClosingSession, setIsClosingSession] = useState(false);
  const [simulationTick, setSimulationTick] = useState(0);

  const loadAuthenticatedData = useCallback(async (authPayload: AuthPayload) => {
    setUser(authPayload.user);
    setProfile(authPayload.profile);

    const [progressData, exercisesData] = await Promise.all([
      getProgress(),
      getExercises(),
    ]);

    setProgress(progressData as ProgressState);
    setAllExercises(exercisesData as ExerciseItem[]);
    setView('dashboard');
  }, []);

  // Bootstrap existing Django session (or optional ?autostart=1 in mock mode)
  useEffect(() => {
    let cancelled = false;

    async function init() {
      try {
        const me = (await getMe()) as AuthPayload;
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
            const demoAuth = (await login({
              username: 'student_demo',
              password: 'demo_password',
            })) as AuthPayload;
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

    init();
    return () => {
      cancelled = true;
    };
  }, [loadAuthenticatedData]);

  const handleAuthenticated = async (authPayload: AuthPayload) => {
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
    (targetDifficulty: number, exerciseList: ExerciseItem[], completedIds: string[]) => {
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

  const handleStartOrResumeSession = async (explicitExercise: ExerciseItem | null = null) => {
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
      const newSession = (await createSession()) as PracticeSession;
      const exercisesList =
        allExercises.length > 0
          ? allExercises
          : ((await getExercises()) as ExerciseItem[]);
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
      const closedSession = (await closeSession(activeSession.id)) as PracticeSession;
      try {
        const latestProgress = (await getProgress()) as ProgressState;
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
      const latestProgress = (await getProgress()) as ProgressState;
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
          onStartSession={() => handleStartOrResumeSession(null)}
          onOpenExercise={(ex: ExerciseItem) => handleStartOrResumeSession(ex)}
          onLogout={handleLogout}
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
          onEndSession={handleEndSession}
          onBackToDashboard={handleReturnToDashboard}
          onSimulationTick={() => setSimulationTick((t) => t + 1)}
          isClosingSession={isClosingSession}
        />
      )}

      {view === 'recap' && (
        <SessionRecapView
          recap={sessionRecap}
          cumulativeXp={progress.total_xp}
          onReturnToDashboard={handleReturnToDashboard}
          onStartNewSession={() => handleStartOrResumeSession(null)}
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
