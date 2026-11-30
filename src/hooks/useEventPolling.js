import { useCallback, useEffect, useRef, useState } from 'react';
import { EventStatus, getTelemetryEvent } from '../services/api.js';

export const POLL_INTERVAL_MS = 1000;
export const POLL_TIMEOUT_MS = 15000;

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
  activeSessionId,
  currentExerciseId,
  onProcessed,
  onFailed,
  onTimeout,
}) {
  const [pollStatus, setPollStatus] = useState('idle'); // 'idle' | 'answered_adaptation_pending' | 'supported' | 'timeout' | 'failed'
  const [activeEventId, setActiveEventId] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);

  const sessionIdRef = useRef(activeSessionId);
  const exerciseIdRef = useRef(currentExerciseId);
  const callbacksRef = useRef({ onProcessed, onFailed, onTimeout });

  const timerRef = useRef(null);
  const inFlightRef = useRef(false);
  const activeRunIdRef = useRef(0);
  const mountedRef = useRef(true);
  const startedAtRef = useRef(0);
  const pendingEventIdRef = useRef(null);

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
    inFlightRef.current = false;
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
      activeRunIdRef.current += 1;
      if (timerRef.current !== null) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, []);

  const executePollStep = useCallback(
    async (eventId, runId, singleShot = false) => {
      if (!mountedRef.current || activeRunIdRef.current !== runId || inFlightRef.current) {
        return;
      }

      inFlightRef.current = true;
      try {
        const polledEvent = await getTelemetryEvent(eventId);

        if (!mountedRef.current || activeRunIdRef.current !== runId) {
          return;
        }

        // Strict stale-context guard: prevent cross-exercise or cross-session hint leakage
        if (
          polledEvent.session_id !== sessionIdRef.current ||
          polledEvent.exercise_id !== exerciseIdRef.current
        ) {
          activeRunIdRef.current += 1;
          clearScheduledTimer();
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

        if (polledEvent.status === EventStatus.FAILED) {
          activeRunIdRef.current += 1;
          clearScheduledTimer();
          setPollStatus('failed');
          setErrorMessage('Adaptive support could not be computed for this event.');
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
          executePollStep(eventId, runId, false);
        }, nextDelay);
      } catch (err) {
        if (!mountedRef.current || activeRunIdRef.current !== runId) {
          return;
        }
        activeRunIdRef.current += 1;
        clearScheduledTimer();
        setPollStatus('failed');
        setErrorMessage(err?.message || 'Unable to check adaptive support status.');
        callbacksRef.current.onFailed?.(err);
      } finally {
        inFlightRef.current = false;
      }
    },
    [clearScheduledTimer]
  );

  const startPolling = useCallback(
    (eventId) => {
      if (!eventId) return;
      clearScheduledTimer();
      activeRunIdRef.current += 1;
      const runId = activeRunIdRef.current;
      inFlightRef.current = false;
      startedAtRef.current = Date.now();
      pendingEventIdRef.current = eventId;
      setActiveEventId(eventId);
      setErrorMessage(null);
      setPollStatus('answered_adaptation_pending');

      timerRef.current = setTimeout(() => {
        timerRef.current = null;
        executePollStep(eventId, runId, false);
      }, POLL_INTERVAL_MS);
    },
    [clearScheduledTimer, executePollStep]
  );

  const checkStatusNow = useCallback(() => {
    const eventId = pendingEventIdRef.current;
    if (!eventId || inFlightRef.current) return;
    clearScheduledTimer();
    activeRunIdRef.current += 1;
    const runId = activeRunIdRef.current;
    startedAtRef.current = Date.now();
    setErrorMessage(null);
    setPollStatus('answered_adaptation_pending');
    executePollStep(eventId, runId, true);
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
