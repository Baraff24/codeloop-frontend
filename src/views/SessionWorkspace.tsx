import { useCallback, useEffect, useMemo, useState } from 'react';
import { ArrowLeft, Code2, LogOut, TrendingDown, TrendingUp } from '../components/Icons.tsx';
import AnswerForm from '../components/AnswerForm.tsx';
import ExercisePanel from '../components/ExercisePanel.tsx';
import FeedbackPanel from '../components/FeedbackPanel.tsx';
import HintPanel from '../components/HintPanel.tsx';
import { useEventPolling } from '../hooks/useEventPolling.ts';
import { ApiError, createTelemetryEvent, submitAttempt } from '../services/api.ts';
import {
  AdaptationAction,
  AttemptOutcome,
  EventKind,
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
  type SessionDecisionEntry,
  type SubmitAttemptResponse,
} from '../types/index.ts';
import { generateUuid } from '../utils/codeFormat.tsx';

export interface SessionWorkspaceProps {
  session: Session;
  exercises: Exercise[];
  initialExerciseId: string | null;
  progress: ProgressResponse;
  onProgressUpdate: (newTotalXp: number, newlyCompletedExerciseId: string) => void;
  onSessionUpdate: (session: Session) => void;
  onRecordAttempt: (attemptEntry: SessionAttemptEntry) => void;
  onRecordDecision: (decisionEntry: SessionDecisionEntry) => void;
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
  onProgressUpdate,
  onSessionUpdate,
  onRecordAttempt,
  onRecordDecision,
  onEndSession,
  onBackToDashboard,
  onSimulationTick,
  isClosingSession,
}: SessionWorkspaceProps) {
  const [currentExerciseId, setCurrentExerciseId] = useState<string | null>(
    () => initialExerciseId || exercises[0]?.id || null
  );

  // Draft answer state & idempotency key
  const [selectedOptionId, setSelectedOptionId] = useState('');
  const [slotValues, setSlotValues] = useState<Record<string, string>>({});
  const [submissionKey, setSubmissionKey] = useState(() => generateUuid());

  // Submission & feedback state
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRequestingHint, setIsRequestingHint] = useState(false);
  const [submitError, setSubmitError] = useState('');
  const [isConflictError, setIsConflictError] = useState(false);
  const [attemptResult, setAttemptResult] = useState<SubmitAttemptResponse | null>(null);

  // Per-exercise adaptive state (strictly scoped by exercise.id so hints NEVER leak across exercises)
  const [releasedHintsByExercise, setReleasedHintsByExercise] = useState<
    Record<string, ReleasedHint[]>
  >({});
  const [hintsExhaustedByExercise, setHintsExhaustedByExercise] = useState<
    Record<string, boolean>
  >({});
  const [latestNoticeByExercise, setLatestNoticeByExercise] = useState<
    Record<string, AdaptationNotice | null>
  >({});

  // Difficulty adaptation notice for NEXT exercise recommendation (current exercise stays untouched)
  const [difficultyNotice, setDifficultyNotice] = useState<AdaptationDecision | null>(null);
  const [recommendedNextExerciseId, setRecommendedNextExerciseId] = useState<string | null>(null);

  // Polite screen-reader live announcement
  const [liveAnnouncement, setLiveAnnouncement] = useState('');

  const currentExercise = useMemo(
    () => exercises.find((ex) => ex.id === currentExerciseId) || exercises[0] || null,
    [exercises, currentExerciseId]
  );

  // Sync if initialExerciseId changes externally (e.g., user picked an exercise from Dashboard)
  useEffect(() => {
    if (initialExerciseId && initialExerciseId !== currentExerciseId) {
      setCurrentExerciseId(initialExerciseId);
    }
  }, [initialExerciseId]);

  // Reset draft & local feedback whenever switching to a different exercise
  useEffect(() => {
    setSelectedOptionId('');
    setSlotValues({});
    setSubmissionKey(generateUuid());
    setSubmitError('');
    setIsConflictError(false);
    setAttemptResult(null);
    setIsSubmitting(false);
    setIsRequestingHint(false);
  }, [currentExercise?.id]);

  const completedIds = useMemo(
    () => new Set(progress?.completed_exercise_ids || []),
    [progress?.completed_exercise_ids]
  );

  const isCurrentCompleted = currentExercise ? completedIds.has(currentExercise.id) : false;

  // Handle terminal PROCESSED event returned by safe polling hook
  const handleEventProcessed = useCallback(
    (polledEvent: LearningEventDetail) => {
      onSimulationTick?.();

      // Double-check strict reconciliation guard (hook also enforces this)
      if (
        !session ||
        !currentExercise ||
        polledEvent.session_id !== session.id ||
        polledEvent.exercise_id !== currentExercise.id
      ) {
        return;
      }

      const decision = polledEvent.decision;
      if (!decision) return;

      onRecordDecision?.({
        event_id: polledEvent.id,
        event_kind: polledEvent.kind,
        exercise_id: currentExercise.id,
        exercise_title: currentExercise.title,
        ...decision,
      });

      if (decision.action === AdaptationAction.SHOW_HINT && decision.hint) {
        const hintEntry: ReleasedHint = {
          id: decision.hint.id,
          order: decision.hint.order,
          content: decision.hint.content,
          rule_code: decision.rule_code,
          reason: decision.reason,
        };

        setReleasedHintsByExercise((prev) => {
          const existing = prev[currentExercise.id] || [];
          if (existing.some((h) => h.id === hintEntry.id)) {
            return prev;
          }
          return {
            ...prev,
            [currentExercise.id]: [...existing, hintEntry].sort((a, b) => a.order - b.order),
          };
        });

        setLatestNoticeByExercise((prev) => ({
          ...prev,
          [currentExercise.id]: null,
        }));

        setLiveAnnouncement(`Hint ${hintEntry.order} unlocked. ${decision.reason}`);
      } else if (
        decision.action === AdaptationAction.LOWER_DIFFICULTY ||
        decision.action === AdaptationAction.RAISE_DIFFICULTY
      ) {
        // Apply difficulty shift ONLY to session target for NEXT exercise recommendation; NEVER mutate currentExercise
        onSessionUpdate?.({
          ...session,
          current_difficulty: decision.new_difficulty,
        });
        setDifficultyNotice(decision);
        if (decision.next_exercise_id) {
          setRecommendedNextExerciseId(decision.next_exercise_id);
        }
        setLiveAnnouncement(decision.reason);
      } else if (decision.action === AdaptationAction.NO_CHANGE) {
        setLatestNoticeByExercise((prev) => ({
          ...prev,
          [currentExercise.id]: {
            rule_code: decision.rule_code,
            reason: decision.reason,
          },
        }));

        if (
          decision.reason &&
          /all prepared hints|no further prepared hints/i.test(decision.reason)
        ) {
          setHintsExhaustedByExercise((prev) => ({
            ...prev,
            [currentExercise.id]: true,
          }));
        }

        if (polledEvent.kind === EventKind.HINT_REQUESTED) {
          setLiveAnnouncement(decision.reason);
        }
      }
    },
    [session, currentExercise, onRecordDecision, onSessionUpdate, onSimulationTick]
  );

  const handleEventTimeout = useCallback(() => {
    setLiveAnnouncement(
      'Adaptive support is still pending on the server. Use Check status to refresh.'
    );
  }, []);

  const handleEventFailed = useCallback(() => {
    setLiveAnnouncement(
      'Adaptive support could not be retrieved. Your submitted answer remains saved.'
    );
  }, []);

  const { pollStatus, errorMessage: pollError, startPolling, checkStatusNow } =
    useEventPolling({
      activeSessionId: session?.id ?? null,
      currentExerciseId: currentExercise?.id ?? null,
      onProcessed: handleEventProcessed,
      onTimeout: handleEventTimeout,
      onFailed: handleEventFailed,
    });

  // Draft modification always rotates the idempotency submission_key
  const handleSelectOption = (optionId: string) => {
    setSelectedOptionId(optionId);
    setSubmissionKey(generateUuid());
    setSubmitError('');
    setIsConflictError(false);
  };

  const handleChangeSlot = (slotId: string, value: string) => {
    setSlotValues((prev) => ({ ...prev, [slotId]: value }));
    setSubmissionKey(generateUuid());
    setSubmitError('');
    setIsConflictError(false);
  };

  const buildAnswerPayload = (): AttemptAnswer | null => {
    if (!currentExercise) return null;
    if (currentExercise.kind === ExerciseKind.CODE_QUIZ) {
      return { selected_option_id: selectedOptionId };
    }
    const slotsPayload: Record<string, string> = {};
    for (const slot of currentExercise.slots || []) {
      slotsPayload[slot.id] = slotValues[slot.id] ?? '';
    }
    return { slots: slotsPayload };
  };

  const executeSubmission = async (keyToUse: string) => {
    if (!session || !currentExercise || isSubmitting) return;
    const answer = buildAnswerPayload();
    if (!answer) return;

    setIsSubmitting(true);
    setSubmitError('');
    setIsConflictError(false);

    try {
      const response = await submitAttempt({
        session_id: session.id,
        exercise_id: currentExercise.id,
        submission_key: keyToUse,
        answer,
      });

      setAttemptResult(response);
      onSimulationTick?.();

      if (!response.idempotent_replay) {
        onRecordAttempt?.({
          attempt: response.attempt,
          exercise_id: currentExercise.id,
          exercise_title: currentExercise.title,
          xp_awarded: response.xp_awarded,
          first_completion: response.first_completion,
        });
      }

      if (response.first_completion) {
        onProgressUpdate?.(response.total_xp, currentExercise.id);
      }

      const outcomeText =
        response.attempt.outcome === AttemptOutcome.CORRECT
          ? response.first_completion
            ? `Correct. Plus ${response.xp_awarded} XP confirmed.`
            : 'Correct. Completed in practice mode.'
          : 'Incorrect. Review the feedback and try again.';
      setLiveAnnouncement(`${outcomeText} Checking adaptive support.`);

      // Generate a fresh key for any subsequent submission after this one succeeded
      setSubmissionKey(generateUuid());

      if (response.event?.id) {
        startPolling(response.event.id);
      }
    } catch (err: unknown) {
      if (err instanceof ApiError && err.status === 409) {
        setIsConflictError(true);
        setSubmitError(
          'This submission key conflicted with an earlier attempt. Reset to submit your current answer as a new attempt.'
        );
      } else {
        // Keep the EXACT same submissionKey so clicking Retry resends identically
        setSubmitError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to submit your answer. Click Retry to resend safely.'
        );
      }
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = () => {
    void executeSubmission(submissionKey);
  };

  const handleRetrySubmit = () => {
    // Reuses the exact same submissionKey for idempotent retry
    void executeSubmission(submissionKey);
  };

  const handleResetConflict = () => {
    const freshKey = generateUuid();
    setSubmissionKey(freshKey);
    setIsConflictError(false);
    setSubmitError('');
    void executeSubmission(freshKey);
  };

  const handleRequestHint = async () => {
    if (!session || !currentExercise || isRequestingHint || isSubmitting) return;
    setIsRequestingHint(true);
    setSubmitError('');

    try {
      const event = await createTelemetryEvent({
        session_id: session.id,
        exercise_id: currentExercise.id,
        event_key: generateUuid(),
        kind: EventKind.HINT_REQUESTED,
        payload: {},
      });
      onSimulationTick?.();
      setLiveAnnouncement('Help request recorded. Checking adaptive support.');
      if (event?.id) {
        startPolling(event.id);
      }
    } catch (err: unknown) {
      setSubmitError(
        err instanceof Error && err.message
          ? err.message
          : 'Unable to request a hint right now.'
      );
    } finally {
      setIsRequestingHint(false);
    }
  };

  // Pick next recommended exercise using session.current_difficulty (preferring uncompleted)
  const nextRecommendedExercise = useMemo(() => {
    if (!currentExercise || exercises.length <= 1) return null;

    const targetDiff = session?.current_difficulty ?? 1;

    if (recommendedNextExerciseId && recommendedNextExerciseId !== currentExercise.id) {
      const explicit = exercises.find(
        (ex) => ex.id === recommendedNextExerciseId && ex.difficulty === targetDiff
      );
      if (explicit) return explicit;
    }

    const sameLevelOthers = exercises.filter(
      (ex) => ex.difficulty === targetDiff && ex.id !== currentExercise.id
    );
    const sameLevelUncompleted = sameLevelOthers.find((ex) => !completedIds.has(ex.id));
    if (sameLevelUncompleted) return sameLevelUncompleted;

    const anyUncompleted = exercises.find(
      (ex) => ex.id !== currentExercise.id && !completedIds.has(ex.id)
    );
    if (anyUncompleted) return anyUncompleted;

    return sameLevelOthers[0] || exercises.find((ex) => ex.id !== currentExercise.id) || null;
  }, [
    exercises,
    currentExercise,
    session?.current_difficulty,
    recommendedNextExerciseId,
    completedIds,
  ]);

  const handleAdvanceToNext = () => {
    if (!nextRecommendedExercise) return;
    setCurrentExerciseId(nextRecommendedExercise.id);
    setRecommendedNextExerciseId(null);
    setDifficultyNotice(null);
  };

  const currentHints = currentExercise
    ? releasedHintsByExercise[currentExercise.id] || []
    : [];
  const currentNotice = currentExercise
    ? latestNoticeByExercise[currentExercise.id] || null
    : null;
  const currentHintsExhausted = currentExercise
    ? Boolean(hintsExhaustedByExercise[currentExercise.id])
    : false;

  const targetDiffChanged =
    Boolean(session && currentExercise && session.current_difficulty !== currentExercise.difficulty);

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
              disabled={isClosingSession}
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
            <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs p-4 sm:p-5 space-y-4">
              <ExercisePanel
                exercise={currentExercise}
                isCompleted={isCurrentCompleted}
              />

              <div className="pt-4 border-t border-slate-100">
                <AnswerForm
                  exercise={currentExercise}
                  selectedOptionId={selectedOptionId}
                  slotValues={slotValues}
                  onSelectOption={handleSelectOption}
                  onChangeSlot={handleChangeSlot}
                  onSubmit={handleSubmit}
                  onRetrySubmit={handleRetrySubmit}
                  onRequestHint={handleRequestHint}
                  isSubmitting={isSubmitting}
                  isRequestingHint={isRequestingHint}
                  hintsExhausted={currentHintsExhausted}
                  submitError={submitError}
                  isConflictError={isConflictError}
                  onResetConflict={handleResetConflict}
                  feedbackSlot={
                    <FeedbackPanel
                      attemptResult={attemptResult}
                      hasNextExercise={Boolean(nextRecommendedExercise)}
                      nextExerciseLabel={
                        nextRecommendedExercise
                          ? `Next: ${nextRecommendedExercise.title} (Level ${nextRecommendedExercise.difficulty})`
                          : 'Next Recommended Exercise'
                      }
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
                  onChange={(e) => setCurrentExerciseId(e.target.value)}
                  className="rounded-lg border border-slate-200/90 bg-white px-2.5 py-1.5 text-xs font-medium text-slate-800 shadow-xs hover:border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20"
                >
                  {[1, 2, 3].map((lvl) => (
                    <optgroup key={lvl} label={`Level ${lvl}`}>
                      {exercises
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

              {nextRecommendedExercise && !attemptResult && (
                <button
                  type="button"
                  onClick={handleAdvanceToNext}
                  className="text-xs font-medium text-indigo-600 hover:text-indigo-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded"
                >
                  Skip to recommended Level {nextRecommendedExercise.difficulty} exercise →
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
