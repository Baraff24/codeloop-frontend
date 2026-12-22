import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Code2 } from '../components/Icons.tsx';
import AnswerForm from '../components/AnswerForm.tsx';
import ExercisePanel from '../components/ExercisePanel.tsx';
import FeedbackPanel from '../components/FeedbackPanel.tsx';
import HintPanel from '../components/HintPanel.tsx';
import { useEventPolling } from '../hooks/useEventPolling.ts';
import { ApiError, USE_MOCK, createTelemetryEvent, getNextExercise, getSessionEvents, getTelemetryEvent, isSessionClosed, submitAttempt } from '../services/api.ts';
import {
  AdaptationAction,
  AttemptOutcome,
  EventKind,
  EventStatus,
  type AdaptationDecision,
  type Exercise,
  type LearningEventDetail,
  type ProgressResponse,
  type ReleasedHint,
  type Session,
  type SessionAttemptEntry,
  type SubmitAttemptResponse,
} from '../types/index.ts';
import { generateUuid } from '../utils/codeFormat.tsx';
import { nextUnsolved } from '../utils/exerciseText.ts';

/** Longest the actions wait for a hint decision; polling goes on in the background. */
const ACTION_HOLD_MS = 3000;

// The demo has no event list, so remember its events to re-read them like the API history.
const demoEvents = new Map<string, { scope: string; seen: boolean }>();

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
  onSessionClosed: (sessionId: string) => void;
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
  onSessionClosed,
  isClosingSession,
}: SessionWorkspaceProps) {
  const { id: sessionId, topic, current_difficulty: targetDifficulty } = session;
  const scopedExercises = useMemo(
    () => topic ? exercises.filter((exercise) => exercise.topic === topic) : exercises,
    [exercises, topic]
  );
  const currentExercise = scopedExercises.find((exercise) => exercise.id === initialExerciseId) ?? null;
  const exerciseId = currentExercise?.id;

  const [answer, setAnswer] = useState('');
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
  // Present: no hints left. True: the student asked for one and there was none.
  const [hintsExhaustedByExercise, setHintsExhaustedByExercise] = useState<Record<string, boolean>>({});
  const [difficultyNotice, setDifficultyNotice] = useState<AdaptationDecision | null>(null);
  const [recommendedNextExerciseId, setRecommendedNextExerciseId] = useState<string | null>(null);
  const [liveAnnouncement, setLiveAnnouncement] = useState('');
  const [hold, setHold] = useState<object | null>(null);
  const alive = useRef(true);
  const announcedHints = useRef(new Set<string>());

  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);

  useEffect(() => {
    if (!hold) return;
    const timer = setTimeout(() => setHold(null), ACTION_HOLD_MS);
    return () => clearTimeout(timer);
  }, [hold]);

  const completedIds = useMemo(() => new Set(progress.completed_exercise_ids), [progress.completed_exercise_ids]);
  const busy = isSubmitting || isRequestingHint || isClosingSession || isAdvancing;

  const handleEventProcessed = useCallback((event: LearningEventDetail, fromHistory = false, reopening = false) => {
    const { decision } = event;
    if (!exerciseId || event.session_id !== sessionId || event.exercise_id !== exerciseId || !decision) return;
    const demoEvent = demoEvents.get(event.id);
    const late = fromHistory && demoEvent?.seen === false;
    if (demoEvent) demoEvent.seen = true;
    if (!fromHistory) onSimulationTick();

    if (decision.action === AdaptationAction.SHOW_HINT && decision.hint) {
      const hint = { ...decision.hint, rule_code: decision.rule_code, reason: decision.reason };
      setReleasedHintsByExercise((previous) => {
        const existing = previous[exerciseId] ?? [];
        return existing.some(({ id }) => id === hint.id)
          ? previous
          : { ...previous, [exerciseId]: [...existing, hint].sort((a, b) => a.order - b.order) };
      });
      if (!announcedHints.current.has(hint.id)) {
        announcedHints.current.add(hint.id);
        if (!reopening) setLiveAnnouncement(`Hint ${hint.order}: ${hint.content.replace(/`/g, '')}`);
      }
    } else if (decision.action === AdaptationAction.LOWER_DIFFICULTY || decision.action === AdaptationAction.RAISE_DIFFICULTY) {
      if (!fromHistory || late) {
        onDifficultyUpdate(sessionId, decision.new_difficulty);
        setDifficultyNotice(decision);
        setRecommendedNextExerciseId(decision.next_exercise_id);
        setLiveAnnouncement(`Your next exercise will be level ${decision.new_difficulty}.`);
      }
    } else if (decision.action === AdaptationAction.NO_CHANGE) {
      const requested = event.kind === EventKind.HINT_REQUESTED;
      const exhausted = USE_MOCK
        ? /all prepared hints|no further prepared hints/i.test(decision.reason)
        : requested;
      if (exhausted) {
        setHintsExhaustedByExercise((previous) => ({ ...previous, [exerciseId]: previous[exerciseId] || requested }));
        if (!fromHistory && requested) setLiveAnnouncement('No more hints for this exercise.');
      }
    }
  }, [exerciseId, onDifficultyUpdate, onSimulationTick, sessionId]);

  const { pollStatus, startPolling, checkStatusNow } =
    useEventPolling({
      activeSessionId: sessionId,
      currentExerciseId: exerciseId,
      onProcessed: handleEventProcessed,
    });
  const isPolling = pollStatus === 'answered_adaptation_pending';
  const restoredExercise = useRef<string | null>(null);
  const locked = busy || (isPolling && hold !== null);
  // Re-read after every wait: this brings back hints of events a newer one replaced.
  useEffect(() => {
    if (!exerciseId || isPolling) return;
    const controller = new AbortController();
    const isReopening = restoredExercise.current !== exerciseId;
    const history = USE_MOCK
      ? Promise.all([...demoEvents]
        .filter(([, { scope }]) => scope === `${sessionId}/${exerciseId}`)
        .map(([id]) => getTelemetryEvent(id, controller.signal)))
      : getSessionEvents(sessionId, exerciseId, controller.signal);
    void history.then((events) => {
      if (controller.signal.aborted) return;
      restoredExercise.current = exerciseId;
      for (const event of events) handleEventProcessed(event, true, isReopening);
      const pending = events.filter((event) => event.status === EventStatus.PENDING).at(-1);
      if (isReopening && pending) startPolling(pending.id);
    }).catch(() => {
      if (!controller.signal.aborted) {
        setWorkspaceMessage('Your earlier hints could not be loaded. Open this exercise again from the dashboard to retry.');
      }
    });
    return () => controller.abort();
  }, [exerciseId, handleEventProcessed, sessionId, isPolling, startPolling]);

  const waitForDecision = (eventId: string) => {
    if (USE_MOCK) demoEvents.set(eventId, { scope: `${sessionId}/${exerciseId}`, seen: false });
    setHold({});
    startPolling(eventId);
  };

  const resetSubmission = () => {
    setSubmissionKey(generateUuid());
    setSubmitError('');
    setCanRetrySubmission(false);
    setIsConflictError(false);
  };

  const executeSubmission = async (key: string) => {
    if (!currentExercise || locked) return;

    setIsSubmitting(true);
    setSubmitError('');
    setCanRetrySubmission(false);
    setIsConflictError(false);
    setWorkspaceMessage('');
    setLiveAnnouncement('');
    // The previous verdict must not read as the one on this answer.
    setAttemptResult(null);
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
      setLiveAnnouncement(
        `${response.attempt.outcome === AttemptOutcome.CORRECT ? 'Correct' : 'Not quite'}. ${`${response.attempt.feedback} ${response.attempt.explanation ?? ''}`.replace(/`/g, '').trim()}`
      );
      setSubmissionKey(generateUuid());
      waitForDecision(response.event.id);
      if (response.attempt.outcome === AttemptOutcome.CORRECT
        && (response.first_completion || !completedIds.has(currentExercise.id))
      ) {
        // Not awaited: refreshing the progress must not keep the actions locked.
        void onProgressUpdate(currentExercise.id, response.total_xp);
      }
    } catch (error) {
      if (isSessionClosed(error)) return onSessionClosed(sessionId);
      setIsConflictError(error instanceof ApiError && error.status === 409 && /submission key/i.test(error.message));
      setCanRetrySubmission(error instanceof ApiError && (error.status === 0 || error.status >= 500));
      setSubmitError(error instanceof Error ? error.message : 'Your answer could not be sent.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleResetConflict = () => {
    const key = generateUuid();
    setSubmissionKey(key);
    void executeSubmission(key);
  };

  const handleRequestHint = async () => {
    if (!exerciseId || locked) return;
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
      waitForDecision(event.id);
    } catch (error) {
      if (isSessionClosed(error)) return onSessionClosed(sessionId);
      if (error instanceof ApiError && error.status === 409) setHintKey(generateUuid());
      setHintError(error instanceof Error ? error.message : 'A hint could not be requested right now.');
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
    if (locked) return;
    if (USE_MOCK) {
      if (mockNextExercise) onExerciseChange(mockNextExercise);
      return;
    }

    setIsAdvancing(true);
    setWorkspaceMessage('');
    try {
      const recommendation = await getNextExercise(sessionId);
      onDifficultyUpdate(sessionId, recommendation.difficulty);
      // The student has moved on with Back or Forward: this late answer must not pull them away.
      if (!alive.current) return;
      // The API recommends at the session's level only: go on with whatever is left.
      const next = recommendation.exercise ?? skipTarget;
      if (!next) {
        setWorkspaceMessage('You solved every exercise. End the session, or practise one again from the dashboard.');
      } else if (next.id === exerciseId) {
        setWorkspaceMessage('This is still the recommended exercise. Finish it or skip it to continue.');
      } else {
        onExerciseChange(next);
      }
    } catch (error) {
      if (isSessionClosed(error)) return onSessionClosed(sessionId);
      setWorkspaceMessage(error instanceof Error ? error.message : 'Unable to load the next exercise.');
    } finally {
      setIsAdvancing(false);
    }
  };

  const isCurrentCompleted = exerciseId ? completedIds.has(exerciseId) : false;
  const currentHints = exerciseId ? releasedHintsByExercise[exerciseId] ?? [] : [];
  const isSolved = attemptResult?.attempt.outcome === AttemptOutcome.CORRECT;
  const skipTarget = nextUnsolved(scopedExercises, exerciseId, completedIds);
  const solvedCount = scopedExercises.filter(({ id }) => completedIds.has(id)).length;
  const headerAction = 'rounded text-xs sm:text-sm font-medium whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 aria-disabled:opacity-50';

  return (
    <div className="min-h-screen bg-app-canvas flex flex-col">
      <div className="sr-only" aria-live="polite" aria-atomic="true">
        {liveAnnouncement}
      </div>

      <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-3xl mx-auto h-full px-3 sm:px-6 flex items-center gap-3">
          <span className="flex items-center gap-2 text-sm font-semibold tracking-tight text-slate-900">
            <Code2 className="hidden sm:block w-4 h-4 text-indigo-600" aria-hidden="true" />
            CodeLoop
          </span>
          <button
            type="button"
            onClick={() => { if (!busy) onBackToDashboard(); }}
            aria-disabled={busy}
            className={`${headerAction} text-indigo-700`}
          >
            Dashboard
          </button>
          <span className="ml-auto font-mono text-xs tabular-nums text-slate-700 whitespace-nowrap">
            {progress.total_xp} XP
          </span>
          <button
            type="button"
            onClick={() => { if (!busy) onEndSession(); }}
            aria-disabled={busy}
            className={`${headerAction} border border-slate-300 bg-white px-2.5 py-1.5 text-slate-800 hover:bg-slate-50`}
          >
            {isClosingSession ? 'Closing…' : 'End session'}
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-5">
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-slate-700">{solvedCount} of {scopedExercises.length} solved</p>
          <div
            role="progressbar"
            aria-label="Exercises solved"
            aria-valuemin={0}
            aria-valuemax={scopedExercises.length}
            aria-valuenow={solvedCount}
            className="h-2 overflow-hidden rounded-full bg-slate-200"
          >
            <div className="h-full bg-indigo-600" style={{ width: `${(solvedCount / (scopedExercises.length || 1)) * 100}%` }} />
          </div>
        </div>

        {currentExercise ? (
          <>
            <ExercisePanel exercise={currentExercise} isCompleted={isCurrentCompleted} />
            <AnswerForm
              key={currentExercise.id}
              exercise={currentExercise}
              answer={answer}
              onAnswer={(value) => { setAnswer(value); resetSubmission(); }}
              onSubmit={() => void executeSubmission(submissionKey)}
              onRequestHint={() => void handleRequestHint()}
              onNext={!USE_MOCK || mockNextExercise ? () => void handleAdvanceToNext() : null}
              onSkip={skipTarget ? () => onExerciseChange(skipTarget) : null}
              isSolved={isSolved}
              isSubmitting={isSubmitting}
              isRequestingHint={isRequestingHint}
              busy={busy}
              locked={locked}
              hintsShown={currentHints.length}
              hintsExhausted={currentExercise.id in hintsExhaustedByExercise}
              submitError={submitError}
              canRetrySubmission={canRetrySubmission}
              hintError={hintError}
              isConflictError={isConflictError}
              onResetConflict={handleResetConflict}
            >
              <FeedbackPanel attemptResult={attemptResult} />
              <HintPanel
                pollStatus={pollStatus}
                releasedHints={currentHints}
                hintUnavailable={Boolean(hintsExhaustedByExercise[currentExercise.id])}
                levelNotice={difficultyNotice}
                onCheckStatus={checkStatusNow}
                solved={isSolved}
              />
              {workspaceMessage && (
                <p role="status" className="rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
                  {workspaceMessage}
                </p>
              )}
            </AnswerForm>
          </>
        ) : (
          <p className="text-sm text-slate-700">
            {workspaceMessage || 'There are no unfinished exercises at this level. Pick one from the dashboard.'}
          </p>
        )}
      </main>
    </div>
  );
}
