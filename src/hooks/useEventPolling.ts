import { useEffect, useReducer, useState } from 'react';
import { getSessionEvents, getSession } from '../services/api';
import type { LearningEventDetail, Session } from '../types';

export const POLL_INTERVAL_MS = 1000,
  POLL_TIMEOUT_MS = 15000;
interface Snapshot {
  id: string;
  events: LearningEventDetail[];
  session?: Session;
  status: 'loading' | 'ready' | 'pending' | 'timeout' | 'failed';
}

// One reader per session, including while browsing the catalogue. Restart after
// a write to reconcile all accepted events, including earlier delayed results.
export function useEventPolling(id?: string) {
  const [revision, bump] = useReducer((x) => x + 1, 0);
  const [snapshot, setSnapshot] = useState<Snapshot>({ id: '', events: [], status: 'loading' });
  function refresh(session?: Session) {
    if (session)
      setSnapshot((old) => ({
        id: session.id,
        session,
        events: old.id === session.id ? old.events : [],
        status: 'loading',
      }));
    bump();
  }
  useEffect(() => {
    if (!id) return;
    const abort = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    let timedOut = false;
    const deadline = setTimeout(() => {
      timedOut = true;
      abort.abort();
      setSnapshot((old) => ({
        id,
        events: old.id === id ? old.events : [],
        session: old.id === id ? old.session : undefined,
        status: 'timeout',
      }));
    }, POLL_TIMEOUT_MS);
    const read = async () => {
      try {
        const events = await getSessionEvents(id, undefined, abort.signal);
        if (abort.signal.aborted) return;
        if (events.some((e) => e.session_id !== id)) throw new Error('Session mismatch');
        const blocked = events.some((e) => e.status === 'FAILED' || e.blocked_by_event_id);
        const pending = events.some((e) => e.status === 'PENDING');
        const session = await getSession(id, abort.signal);
        if (abort.signal.aborted) return;
        if (session.id !== id) throw new Error('Session mismatch');
        setSnapshot({ id, events, session, status: blocked ? 'failed' : pending ? 'pending' : 'ready' });
        if (pending && !blocked) timer = setTimeout(read, POLL_INTERVAL_MS);
        else clearTimeout(deadline);
      } catch {
        clearTimeout(deadline);
        if (!abort.signal.aborted && !timedOut)
          setSnapshot((old) => ({
            id,
            events: old.id === id ? old.events : [],
            session: old.id === id ? old.session : undefined,
            status: 'failed',
          }));
      }
    };
    void read();
    return () => {
      clearTimeout(timer);
      clearTimeout(deadline);
      abort.abort();
    };
  }, [id, revision]);
  return {
    events: snapshot.id === id ? snapshot.events : [],
    session: snapshot.id === id ? snapshot.session : undefined,
    status: snapshot.id === id ? snapshot.status : 'loading',
    refresh,
  };
}
