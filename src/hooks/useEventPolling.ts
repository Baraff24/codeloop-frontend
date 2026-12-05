import { useCallback, useEffect, useRef, useState } from 'react';
import { getTelemetryEvent } from '../services/api.ts';
import {
  EventStatus,
  type LearningEventDetail,
  type PollStatus,
} from '../types/index.ts';

export const POLL_INTERVAL_MS = 1000;
export const POLL_TIMEOUT_MS = 15000;

export interface UseEventPollingOptions {
  activeSessionId?: string | null;
  currentExerciseId?: string | null;
  onProcessed?: (event: LearningEventDetail) => void;
  onFailed?: (reason: LearningEventDetail | unknown) => void;
  onTimeout?: (event: LearningEventDetail) => void;
}

export interface UseEventPollingResult {
  pollStatus: PollStatus;
  activeEventId: string | null;
  errorMessage: string | null;
  startPolling: (eventId: string) => void;
  checkStatusNow: () => void;
  stopPolling: () => void;
  resetPolling: () => void;
}

/**
 * Safe asynchronous event polling hook.
 *
 * Invariants:
 * 1. Polls GET /api/v1/telemetry/events/{event_id}/ every 1000ms.
 * 2. Guarantees at most one in-flight polling request at a time via chained setTimeout.
 * 3. Immediately stops on terminal state (PROCESSED | FAILED), unmount, context change, or 15s cap.
 * 4. Verifies event.session_id === activeSessionId && event.exercise_id === currentExerciseId
 *    before applying any adaptation decision to UI state (zero hint leakage).
 */
export function useEventPolling({
  activeSessionId = null,
  currentExerciseId = null,
  onProcessed,
  onFailed,
  onTimeout,
}: UseEventPollingOptions): UseEventPollingResult {
  const [pollStatus, setPollStatus] = useState<PollStatus>('idle');
  const [activeEventId, setActiveEventId] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const sessionIdRef = useRef<string | null>(activeSessionId);
  const exerciseIdRef = useRef<string | null>(currentExerciseId);
  const callbacksRef = useRef({ onProcessed, onFailed, onTimeout });

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const activeRunIdRef = useRef(0);
  const mountedRef = useRef(true);
  const startedAtRef = useRef(0);
  const pendingEventIdRef = useRef<string | null>(null);

  useEffect(() => {
    sessionIdRef.current = activeSessionId;
    exerciseIdRef.current = currentExerciseId;
  }, [activeSessionId, currentExerciseId]);

  useEffect(() => {
    callbacksRef.current = { onProcessed, onFailed, onTimeout };
  }, [onProcessed, onFailed, onTimeout]);

  const clearScheduledTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const stopPolling = useCallback(() => {
    activeRunIdRef.current += 1;
    clearScheduledTimer();
    requestRef.current?.abort();
    requestRef.current = null;
  }, [clearScheduledTimer]);

  const resetPolling = useCallback(() => {
    stopPolling();
    pendingEventIdRef.current = null;
    setActiveEventId(null);
    setPollStatus('idle');
    setErrorMessage(null);
  }, [stopPolling]);

  // Stop polling immediately whenever active session or current exercise changes
  useEffect(() => {
    resetPolling();
  }, [activeSessionId, currentExerciseId, resetPolling]);

  // Stop polling on unmount
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPolling();
    };
  }, [stopPolling]);

  const executePollStep = useCallback(
    async (eventId: string, runId: number, singleShot = false): Promise<void> => {
      if (!mountedRef.current || activeRunIdRef.current !== runId || requestRef.current) {
        return;
      }

      const controller = new AbortController();
      requestRef.current = controller;
      try {
        const polledEvent = await getTelemetryEvent(eventId, controller.signal);

        if (!mountedRef.current || activeRunIdRef.current !== runId) {
          return;
        }

        // Strict stale-context guard: prevent cross-exercise or cross-session hint leakage
        if (
          polledEvent.session_id !== sessionIdRef.current ||
          polledEvent.exercise_id !== exerciseIdRef.current
        ) {
          activeRunIdRef.current += 1;
          setPollStatus('failed');
          setErrorMessage('The server returned an event for a different exercise or session.');
          return;
        }

        if (polledEvent.status === EventStatus.PROCESSED) {
          activeRunIdRef.current += 1;
          clearScheduledTimer();
          setPollStatus('supported');
          setErrorMessage(null);
          callbacksRef.current.onProcessed?.(polledEvent);
          return;
        }

        if (polledEvent.status === EventStatus.FAILED || polledEvent.blocked_by_event_id) {
          activeRunIdRef.current += 1;
          clearScheduledTimer();
          setPollStatus('failed');
          setErrorMessage(polledEvent.blocked_by_event_id
            ? 'An earlier event is blocking adaptive support for this session.'
            : 'Adaptive support could not be computed for this event.');
          callbacksRef.current.onFailed?.(polledEvent);
          return;
        }

        // Still PENDING
        const elapsed = Date.now() - startedAtRef.current;
        if (singleShot) {
          setPollStatus('timeout');
          setErrorMessage(null);
          return;
        }

        if (elapsed >= POLL_TIMEOUT_MS) {
          activeRunIdRef.current += 1;
          clearScheduledTimer();
          setPollStatus('timeout');
          setErrorMessage(null);
          callbacksRef.current.onTimeout?.(polledEvent);
          return;
        }

        // Schedule next poll ONLY after current request finishes (at most 1 in flight)
        const remaining = POLL_TIMEOUT_MS - elapsed;
        const nextDelay = Math.min(POLL_INTERVAL_MS, Math.max(150, remaining));
        timerRef.current = setTimeout(() => {
          timerRef.current = null;
          void executePollStep(eventId, runId, false);
        }, nextDelay);
      } catch (err: unknown) {
        if (!mountedRef.current || activeRunIdRef.current !== runId) {
          return;
        }
        activeRunIdRef.current += 1;
        clearScheduledTimer();
        setPollStatus('failed');
        const message =
          err instanceof Error && err.message
            ? err.message
            : 'Unable to check adaptive support status.';
        setErrorMessage(message);
        callbacksRef.current.onFailed?.(err);
      } finally {
        if (requestRef.current === controller) requestRef.current = null;
      }
    },
    [clearScheduledTimer]
  );

  const startPolling = useCallback(
    (eventId: string) => {
      if (!eventId) return;
      stopPolling();
      const runId = activeRunIdRef.current;
      startedAtRef.current = Date.now();
      pendingEventIdRef.current = eventId;
      setActiveEventId(eventId);
      setErrorMessage(null);
      setPollStatus('answered_adaptation_pending');

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        void executePollStep(eventId, runId, false);
      }, POLL_INTERVAL_MS);
    },
    [executePollStep, stopPolling]
  );

  const checkStatusNow = useCallback(() => {
    const eventId = pendingEventIdRef.current;
    if (!eventId || requestRef.current) return;
    clearScheduledTimer();
    activeRunIdRef.current += 1;
    const runId = activeRunIdRef.current;
    startedAtRef.current = Date.now();
    setErrorMessage(null);
    setPollStatus('answered_adaptation_pending');
    void executePollStep(eventId, runId, true);
  }, [clearScheduledTimer, executePollStep]);

  return {
    pollStatus,
    activeEventId,
    errorMessage,
    startPolling,
    checkStatusNow,
    stopPolling,
    resetPolling,
  };
}
