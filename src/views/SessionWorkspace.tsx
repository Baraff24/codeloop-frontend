import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Code2, LogOut, TrendingDown, TrendingUp } from '../components/Icons.tsx';
import AnswerForm from '../components/AnswerForm.tsx';
import ExercisePanel from '../components/ExercisePanel.tsx';
import FeedbackPanel from '../components/FeedbackPanel.tsx';
import HintPanel from '../components/HintPanel.tsx';
import { useEventPolling } from '../hooks/useEventPolling.ts';
import { ApiError, USE_MOCK, createTelemetryEvent, getNextExercise, getSessionEvents, submitAttempt } from '../services/api.ts';
import {
  AdaptationAction,
  AttemptOutcome,
  EventKind,
  EventStatus,
  ExerciseKind,
  type AdaptationDecision,
  type AdaptationNotice,
  type AttemptAnswer,
  type Exercise,
  type LearningEventDetail,
  type ProgressResponse,
  type ReleasedHint,
  type Session,
  type SessionAttemptEntry,
  type SubmitAttemptResponse,
} from '../types/index.ts';
import { generateUuid } from '../utils/codeFormat.tsx';

export interface SessionWorkspaceProps {
  session: Session;
  exercises: Exercise[];
  initialExerciseId: string | null;
  progress: ProgressResponse;
  onExerciseChange: (exercise: Exercise) => void;
  onProgressUpdate: (exerciseId: string, totalXp?: number) => Promise<void>;
  onDifficultyUpdate: (sessionId: string, difficulty: number) => void;
  onRecordAttempt: (attemptEntry: SessionAttemptEntry) => void;
  onEndSession: () => void;
  onBackToDashboard: () => void;
  onSimulationTick: () => void;
  isClosingSession: boolean;
}

export default function SessionWorkspace({
  session,
  exercises,
  initialExerciseId,
  progress,
  onExerciseChange,
  onProgressUpdate,
  onDifficultyUpdate,
  onRecordAttempt,
  onEndSession,
  onBackToDashboard,
  onSimulationTick,
  isClosingSession,
}: SessionWorkspaceProps) {
  const { id: sessionId, topic, current_difficulty: targetDifficulty } = session;
  const scopedExercises = useMemo(
    () => topic ? exercises.filter((exercise) => exercise.topic === topic) : exercises,
    [exercises, topic]
  );
  const currentExercise = scopedExercises.find((exercise) => exercise.id === initialExerciseId) ?? null;
  const exerciseId = currentExercise?.id;

  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [slotValues, setSlotValues] = useState<Record<string, string>>({});
  const [textAnswer, setTextAnswer] = useState('');
  const [submissionKey, setSubmissionKey] = useState(generateUuid);
  const [hintKey, setHintKey] = useState(generateUuid);

  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRequestingHint, setIsRequestingHint] = useState(false);
  const [isAdvancing, setIsAdvancing] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [hintError, setHintError] = useState('');
  const [canRetrySubmission, setCanRetrySubmission] = useState(false);
  const [isConflictError, setIsConflictError] = useState(false);
  const [attemptResult, setAttemptResult] = useState<SubmitAttemptResponse | null>(null);
  const [workspaceMessage, setWorkspaceMessage] = useState('');

  const [releasedHintsByExercise, setReleasedHintsByExercise] = useState<Record<string, ReleasedHint[]>>({});
  const [hintsExhaustedByExercise, setHintsExhaustedByExercise] = useState<Record<string, boolean>>({});
  const [noticesByExercise, setNoticesByExercise] = useState<Record<string, AdaptationNotice | null>>({});
  const [difficultyNotice, setDifficultyNotice] = useState<AdaptationDecision | null>(null);
  const [recommendedNextExerciseId, setRecommendedNextExerciseId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const completedIds = useMemo(() => new Set(progress.completed_exercise_ids), [progress.completed_exercise_ids]);
  const busy = isSubmitting || isRequestingHint || isClosingSession || isAdvancing;

  const handleEventProcessed = useCallback((event: LearningEventDetail, fromHistory = false) => {
    const { decision } = event;
    if (!exerciseId || event.session_id !== sessionId || event.exercise_id !== exerciseId || !decision) return;
    if (!fromHistory) onSimulationTick();

    if (decision.action === AdaptationAction.SHOW_HINT && decision.hint) {
      const hint = { ...decision.hint, rule_code: decision.rule_code, reason: decision.reason };
      setReleasedHintsByExercise((previous) => {
        const existing = previous[exerciseId] ?? [];
        return existing.some(({ id }) => id === hint.id)
          ? previous
          : { ...previous, [exerciseId]: [...existing, hint].sort((a, b) => a.order - b.order) };
      });
      setNoticesByExercise((previous) => ({ ...previous, [exerciseId]: null }));
      if (!fromHistory) setLiveAnnouncement(`Hint ${hint.order} unlocked. ${decision.reason}`);
    } else if (decision.action === AdaptationAction.LOWER_DIFFICULTY || decision.action === AdaptationAction.RAISE_DIFFICULTY) {
      if (!fromHistory) {
        onDifficultyUpdate(sessionId, decision.new_difficulty);
        setDifficultyNotice(decision);
        setRecommendedNextExerciseId(decision.next_exercise_id);
        setLiveAnnouncement(decision.reason);
      }
    } else if (decision.action === AdaptationAction.NO_CHANGE) {
      setNoticesByExercise((previous) => ({
        ...previous,
        [exerciseId]: { rule_code: decision.rule_code, reason: decision.reason },
      }));
      const exhausted = USE_MOCK
        ? /all prepared hints|no further prepared hints/i.test(decision.reason)
        : event.kind === EventKind.HINT_REQUESTED;
      if (exhausted) {
        setHintsExhaustedByExercise((previous) => ({ ...previous, [exerciseId]: true }));
      }
      if (!fromHistory && event.kind === EventKind.HINT_REQUESTED) setLiveAnnouncement(decision.reason);
    }
  }, [exerciseId, onDifficultyUpdate, onSimulationTick, sessionId]);

  const { pollStatus, errorMessage: pollError, startPolling, checkStatusNow, resetPolling } =
    useEventPolling({
      activeSessionId: sessionId,
      currentExerciseId: exerciseId,
      onProcessed: handleEventProcessed,
    });
  const isPolling = pollStatus === 'answered_adaptation_pending';
  const restoredExercise = useRef<string | null>(null);
  const shouldReadHistory = pollStatus === 'idle' || pollStatus === 'supported';

  useEffect(() => {
    if (USE_MOCK || !exerciseId || !shouldReadHistory) return;
    const controller = new AbortController();
    const isReopening = restoredExercise.current !== exerciseId;
    void getSessionEvents(sessionId, exerciseId, controller.signal).then((events) => {
      if (controller.signal.aborted) return;
      restoredExercise.current = exerciseId;
      for (const event of events) handleEventProcessed(event, true);
      const pending = events.filter((event) => event.status === EventStatus.PENDING).at(-1);
      if (isReopening && pending) startPolling(pending.id);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setWorkspaceMessage('The hint history could not be loaded. Change exercise and return to try again.');
      }
    });
    return () => controller.abort();
  }, [exerciseId, handleEventProcessed, sessionId, shouldReadHistory, startPolling]);

  const resetSubmission = () => {
    setSubmissionKey(generateUuid());
    setSubmitError('');
    setCanRetrySubmission(false);
    setIsConflictError(false);
  };

  const changeExercise = (exercise: Exercise) => {
    if (exercise.id === exerciseId) return;
    resetPolling();
    resetSubmission();
    setSelectedOptionId('');
    setSlotValues({});
    setTextAnswer('');
    setAttemptResult(null);
    setHintError('');
    setHintKey(generateUuid());
    setDifficultyNotice(null);
    setRecommendedNextExerciseId(null);
    setWorkspaceMessage('');
    setLiveAnnouncement('');
    onExerciseChange(exercise);
  };

  const executeSubmission = async (key: string) => {
    if (!currentExercise || busy || isPolling) return;
    const answer: AttemptAnswer | string = currentExercise.kind === ExerciseKind.CODE_QUIZ
      ? { selected_option_id: selectedOptionId }
      : currentExercise.slots?.length ? { slots: slotValues } : textAnswer;

    setIsSubmitting(true);
    setSubmitError('');
    setCanRetrySubmission(false);
    setIsConflictError(false);
    setWorkspaceMessage('');
    try {
      const response = await submitAttempt({
        session_id: sessionId,
        exercise_id: currentExercise.id,
        submission_key: key,
        answer,
      });
      setAttemptResult(response);
      onSimulationTick();
      onRecordAttempt({
        attempt: response.attempt,
        event_id: response.event.id,
        exercise_id: currentExercise.id,
        exercise_title: currentExercise.title,
        xp_awarded: response.xp_awarded,
        first_completion: response.first_completion,
      });
      setLiveAnnouncement(response.attempt.feedback);
      setSubmissionKey(generateUuid());
      startPolling(response.event.id);
      if (response.attempt.outcome === AttemptOutcome.CORRECT
        && (response.first_completion || !completedIds.has(currentExercise.id))
      ) {
        await onProgressUpdate(currentExercise.id, response.total_xp);
      }
    } catch (error) {
      setIsConflictError(error instanceof ApiError && error.status === 409 && /submission key/i.test(error.message));
      setCanRetrySubmission(error instanceof ApiError && (error.status === 0 || error.status >= 500));
      setSubmitError(error instanceof Error ? error.message : 'Unable to submit your answer.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = () => void executeSubmission(submissionKey);

  const handleResetConflict = () => {
    const key = generateUuid();
    setSubmissionKey(key);
    void executeSubmission(key);
  };

  const handleRequestHint = async () => {
    if (!exerciseId || busy || isPolling) return;
    setIsRequestingHint(true);
    setHintError('');
    try {
      const event = await createTelemetryEvent({
        session_id: sessionId,
        exercise_id: exerciseId,
        event_key: hintKey,
      });
      onSimulationTick();
      setHintKey(generateUuid());
      setLiveAnnouncement('Help request recorded. Checking adaptive support.');
      startPolling(event.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) setHintKey(generateUuid());
      setHintError(error instanceof Error ? error.message : 'Unable to request a hint right now.');
    } finally {
      setIsRequestingHint(false);
    }
  };

  const mockNextExercise = useMemo(() => {
    if (!USE_MOCK || !exerciseId) return null;
    const others = scopedExercises.filter((exercise) => exercise.id !== exerciseId);
    const sameLevel = others.filter((exercise) => exercise.difficulty === targetDifficulty);
    return sameLevel.find(({ id }) => id === recommendedNextExerciseId)
      ?? sameLevel.find(({ id }) => !completedIds.has(id))
      ?? others.find(({ id }) => !completedIds.has(id))
      ?? sameLevel[0]
      ?? others[0]
      ?? null;
  }, [completedIds, exerciseId, recommendedNextExerciseId, scopedExercises, targetDifficulty]);

  const handleAdvanceToNext = async () => {
    if (busy || isPolling) return;
    if (USE_MOCK) {
      if (mockNextExercise) changeExercise(mockNextExercise);
      return;
    }

    setIsAdvancing(true);
    setWorkspaceMessage('');
    try {
      const recommendation = await getNextExercise(sessionId);
      onDifficultyUpdate(sessionId, recommendation.difficulty);
      if (!recommendation.exercise) {
        setWorkspaceMessage('There are no unfinished exercises at this level. You can switch exercises or end the session.');
      } else if (recommendation.exercise.id === exerciseId) {
        setWorkspaceMessage('This is still the recommended exercise. Finish it or switch exercises to continue.');
      } else {
        changeExercise(recommendation.exercise);
      }
    } catch (error) {
      setWorkspaceMessage(error instanceof Error ? error.message : 'Unable to load the next exercise.');
    } finally {
      setIsAdvancing(false);
    }
  };

  const isCurrentCompleted = exerciseId ? completedIds.has(exerciseId) : false;
  const currentHints = exerciseId ? releasedHintsByExercise[exerciseId] ?? [] : [];
  const currentNotice = exerciseId ? noticesByExercise[exerciseId] ?? null : null;
  const currentHintsExhausted = Boolean(exerciseId && hintsExhaustedByExercise[exerciseId]);
  const targetDiffChanged = currentExercise && targetDifficulty !== currentExercise.difficulty;

  return (
    <div className="min-h-screen bg-app-canvas flex flex-col">
      {/* Screen-reader polite status region */}
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      {/* Glassmorphic Practice Workspace Top Bar */}
      <header className="sticky top-0 z-30 h-14 bg-white/80 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={onBackToDashboard}
              disabled={busy}
              className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded"
            >
              <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden sm:inline">Dashboard</span>
            </button>

            <span aria-hidden="true" className="text-slate-300">
              /
            </span>

            <div className="flex items-center gap-2 min-w-0">
              <div className="bg-indigo-600 text-white p-1 rounded-md shadow-xs shrink-0">
                <Code2 className="w-3.5 h-3.5" aria-hidden="true" />
              </div>
              <span className="text-sm font-semibold tracking-tight text-slate-900 truncate">
                CodeLoop
              </span>
              <span className="hidden md:inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2 py-0.5 font-mono text-[10px] font-semibold text-emerald-700 whitespace-nowrap">
                <span aria-hidden="true" className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                ACTIVE
              </span>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4 shrink-0">
            {/* Target Difficulty Indicator */}
            <div className="flex items-center gap-1.5 text-xs whitespace-nowrap">
              <span className="hidden md:inline text-slate-500">Next target:</span>
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums border ${
                  targetDiffChanged
                    ? 'bg-amber-50 border-amber-200 text-amber-900'
                    : 'bg-slate-100 border-slate-200/80 text-slate-800'
                }`}
              >
                {difficultyNotice?.action === AdaptationAction.RAISE_DIFFICULTY && (
                  <TrendingUp className="w-3 h-3" aria-hidden="true" />
                )}
                {difficultyNotice?.action === AdaptationAction.LOWER_DIFFICULTY && (
                  <TrendingDown className="w-3 h-3" aria-hidden="true" />
                )}
                Level {session?.current_difficulty ?? 1}
              </span>
            </div>

            {/* Confirmed Total XP */}
            <div className="inline-flex items-center rounded-full border border-indigo-200/70 bg-indigo-50/70 px-2.5 py-0.5 text-xs font-mono tabular-nums text-indigo-700 font-semibold whitespace-nowrap">
              {progress?.total_xp ?? 0}{' '}
              <span className="ml-1 text-indigo-500 font-medium">XP</span>
            </div>

            {/* End Session Action */}
            <button
              type="button"
              onClick={onEndSession}
              disabled={busy}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>{isClosingSession ? 'Closing...' : 'End Session'}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main 2-column responsive workspace (67% exercise / 33% sticky adaptive support) */}
      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-5 sm:py-6 pb-24">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 lg:gap-8 items-start">
          {/* Left Column (8 cols ~ 67%) */}
          <div className="lg:col-span-8 space-y-4">
            {workspaceMessage && (
              <p role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
                {workspaceMessage}
              </p>
            )}
            <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs p-4 sm:p-5 space-y-4">
              {!currentExercise && (
                <p className="text-sm text-slate-700">
                  There are no unfinished exercises at this level. Use the selector to practise another exercise.
                </p>
              )}
              <ExercisePanel
                exercise={currentExercise}
                isCompleted={isCurrentCompleted}
              />

              <div className="pt-4 border-t border-slate-100">
                <AnswerForm
                  exercise={currentExercise}
                  selectedOptionId={selectedOptionId}
                  slotValues={slotValues}
                  textAnswer={textAnswer}
                  onSelectOption={(option) => { setSelectedOptionId(option); resetSubmission(); }}
                  onChangeSlot={(slot, value) => {
                    setSlotValues((previous) => ({ ...previous, [slot]: value }));
                    resetSubmission();
                  }}
                  onChangeText={(text) => { setTextAnswer(text); resetSubmission(); }}
                  onSubmit={handleSubmit}
                  onRetrySubmit={handleSubmit}
                  onRequestHint={handleRequestHint}
                  isSubmitting={isSubmitting}
                  isRequestingHint={isRequestingHint}
                  disabled={busy}
                  isPolling={isPolling}
                  hintsExhausted={currentHintsExhausted}
                  submitError={submitError}
                  canRetrySubmission={canRetrySubmission}
                  hintError={hintError}
                  isConflictError={isConflictError}
                  onResetConflict={handleResetConflict}
                  feedbackSlot={
                    <FeedbackPanel
                      attemptResult={attemptResult}
                      hasNextExercise={!USE_MOCK || Boolean(mockNextExercise)}
                      nextDisabled={busy || isPolling}
                      nextExerciseLabel={mockNextExercise ? `Next: ${mockNextExercise.title}` : undefined}
                      onNextExercise={handleAdvanceToNext}
                    />
                  }
                />
              </div>
            </div>

            {/* Subtle exercise navigator to switch without ending session */}
            <section
              aria-label="Session exercise selector"
              className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs text-slate-500"
            >
              <div className="flex items-center gap-2">
                <label htmlFor="workspace-exercise-select" className="font-medium text-slate-600">
                  Switch exercise:
                </label>
                <select
                  id="workspace-exercise-select"
                  value={currentExercise?.id || ''}
                  disabled={busy || !scopedExercises.length}
                  onChange={(event) => {
                    const exercise = scopedExercises.find(({ id }) => id === event.target.value);
                    if (exercise) changeExercise(exercise);
                  }}
                  className="rounded-lg border border-slate-200/90 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-xs hover:border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                >
                  {!currentExercise && <option value="" disabled>Choose an exercise</option>}
                  {[1, 2, 3].map((lvl) => (
                    <optgroup key={lvl} label={`Level ${lvl}`}>
                      {scopedExercises
                        .filter((ex) => ex.difficulty === lvl)
                        .map((ex) => (
                          <option key={ex.id} value={ex.id}>
                            {ex.title} {completedIds.has(ex.id) ? '(Completed)' : ''}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </div>

              {mockNextExercise && !attemptResult && (
                <button
                  type="button"
                  onClick={handleAdvanceToNext}
                  disabled={busy || isPolling}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded"
                >
                  Skip to recommended Level {mockNextExercise.difficulty} exercise →
                </button>
              )}
            </section>
          </div>

          {/* Right Column (4 cols ~ 33%, sticky below navbar) */}
          <div className="lg:col-span-4 lg:sticky lg:top-20">
            <HintPanel
              pollStatus={pollStatus}
              pollError={pollError}
              isSubmitting={isSubmitting || isRequestingHint}
              releasedHints={currentHints}
              latestNotice={currentNotice}
              difficultyNotice={difficultyNotice}
              onCheckStatus={checkStatusNow}
            />
          </div>
        </div>
      </main>
    </div>
  );
}
