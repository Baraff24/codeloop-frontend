import { useEffect, useReducer, useState, type ReactNode } from 'react';
import { generateUuid } from '../utils/codeFormat';
import { ApiError, submitAttempt, createTelemetryEvent } from '../services/api';
import type { Exercise, LearningEventDetail, SubmitAttemptResponse } from '../types';
import { Glide } from './Effects';
import ExercisePanel, { hasGap } from './ExercisePanel';
import { CheckCircle2, Lightbulb, Loader2, RefreshCw } from './Icons';

type Draft = { answer: string; key: string; result?: SubmitAttemptResponse; error?: string };
type Action =
  | { type: 'edit'; value: string; key: string }
  | { type: 'grade'; result: SubmitAttemptResponse; key: string }
  | { type: 'error'; message: string; key: string };
export function reducer(state: Draft, action: Action): Draft {
  switch (action.type) {
    case 'edit':
      return { answer: action.value, key: action.key };
    case 'grade':
      return { answer: state.answer, key: action.key, result: action.result };
    case 'error':
      return { ...state, key: action.key, error: action.message };
  }
}
interface Props {
  sessionId: string;
  exercise: Exercise;
  completed: boolean;
  busy: boolean;
  events: LearningEventDetail[];
  run: (fn: () => Promise<void>) => Promise<void>;
  onGrade: (result: SubmitAttemptResponse) => Promise<void>;
  refresh: () => void;
  onNext: () => void;
  children: ReactNode;
  pendingChoice: boolean;
}
export default function AnswerForm({
  sessionId,
  exercise: e,
  completed,
  busy,
  events,
  run,
  onGrade,
  refresh,
  onNext,
  children,
  pendingChoice,
}: Props) {
  const [draft, dispatch] = useReducer(reducer, undefined, (): Draft => ({
    answer: '',
    key: generateUuid(),
  }));
  const [hintKey, setHintKey] = useState(generateUuid);
  const [requested, setRequested] = useState('');
  const [checking, setChecking] = useState(false);
  const history = events.filter((h) => h.exercise_id === e.id);
  const hints = history.flatMap((h) => (h.decision?.hint ? [h.decision.hint] : []));
  const exhausted = history.some((h) => h.decision?.reason_code === 'NO_HINTS_REMAINING');
  const hintPending =
    history.some((h) => h.kind === 'HINT_REQUESTED' && h.status === 'PENDING' && !h.blocked_by_event_id) ||
    (!!requested && !history.some((h) => h.id === requested));
  const offered = history.reduce(
    (open, h) =>
      h.kind === 'ATTEMPT_CORRECT' || h.decision?.hint ? false : open || h.decision?.action === 'OFFER_HINT',
    false,
  );
  const ok = draft.result?.attempt.outcome === 'CORRECT',
    quiz = e.kind === 'CODE_QUIZ',
    inline = hasGap(e);
  const edit = (value: string) => dispatch({ type: 'edit', value, key: generateUuid() });
  const grade = () =>
    run(async () => {
      if (!draft.answer.trim() || ok) return;
      setChecking(true);
      try {
        const result = await submitAttempt({
          session_id: sessionId,
          exercise_id: e.id,
          answer: draft.answer,
          submission_key: draft.key,
        });
        dispatch({ type: 'grade', result, key: generateUuid() });
        await onGrade(result);
      } catch (error) {
        const conflict = error instanceof ApiError && error.status === 409;
        dispatch({
          type: 'error',
          key: conflict ? generateUuid() : draft.key,
          message: error instanceof Error ? error.message : 'Please retry.',
        });
      } finally {
        setChecking(false);
      }
    });
  useEffect(() => {
    if (!quiz || busy || ok) return;
    function shortcut(ev: KeyboardEvent) {
      if (
        ev.metaKey ||
        ev.altKey ||
        ev.ctrlKey ||
        ev.repeat ||
        document.querySelector('dialog[open]') ||
        (ev.target instanceof Element &&
          ev.target.closest('button,textarea,select,summary,input:not([type=radio])'))
      )
        return;
      const option = e.options?.[ev.key.toLowerCase().charCodeAt(0) - 97];
      if (ev.key.length === 1 && option) {
        ev.preventDefault();
        edit(option.id);
        document.getElementById('answer-' + option.id)?.focus();
      }
      if (ev.key === 'Enter') {
        ev.preventDefault();
        void grade();
      }
    }
    window.addEventListener('keydown', shortcut);
    return () => window.removeEventListener('keydown', shortcut);
  });
  function requestHint() {
    void run(async () => {
      try {
        const event = await createTelemetryEvent({
          session_id: sessionId,
          exercise_id: e.id,
          event_key: hintKey,
        });
        setHintKey(generateUuid());
        setRequested(event.id);
        refresh();
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) setHintKey(generateUuid());
        throw err;
      }
    });
  }
  const result = draft.result;
  return (
    <>
      <ExercisePanel
        e={e}
        completed={completed}
        gap={
          inline && (
            // Read-only instead of disabled while busy, so that the keyboard focus stays here.
            <input
              form="answer-form"
              className="gap"
              style={{ width: `calc(${Math.max(draft.answer.length, 3) + 1}ch + 1rem)` }}
              value={draft.answer}
              onChange={(ev) => edit(ev.target.value)}
              readOnly={busy || ok}
              aria-label="Missing Python code"
              placeholder="___"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              maxLength={4000}
            />
          )
        }
      />
      <form
        id="answer-form"
        className="mt-7 space-y-5"
        onSubmit={(ev) => {
          ev.preventDefault();
          void grade();
        }}
      >
        <fieldset disabled={busy || ok}>
          <legend className="mb-3 text-base font-semibold">
            {inline ? 'Type the missing code in the gap above.' : 'Your answer'}
          </legend>
          {quiz ? (
            <div
              className={
                'relative grid gap-3 ' +
                (e.options?.every((o) => o.label.length <= 10) && e.options.length === 3
                  ? 'sm:grid-cols-3'
                  : '')
              }
            >
              {e.options?.map((o, i) => (
                <label
                  key={o.id}
                  className="flex min-h-16 min-w-0 items-center gap-3 rounded-xl border border-[#333947] bg-panel px-4 py-3 font-mono hover:border-slate-500 has-checked:text-mint has-focus-visible:outline-2 has-focus-visible:outline-violet-300"
                >
                  <input
                    id={'answer-' + o.id}
                    className="peer sr-only"
                    type="radio"
                    name="answer"
                    value={o.id}
                    checked={draft.answer === o.id}
                    onChange={() => edit(o.id)}
                  />
                  <span className="grid size-8 shrink-0 place-items-center rounded-md border border-[#394050] bg-[#222835] text-sm text-muted peer-checked:animate-hop peer-checked:bg-mint peer-checked:text-canvas">
                    {String.fromCharCode(i + 65)}
                  </span>
                  <span className="break-all whitespace-pre-wrap">{o.label}</span>
                </label>
              ))}
              <Glide on={draft.answer} className="rounded-xl border-mint" />
            </div>
          ) : inline ? null : (
            <textarea
              rows={2}
              className="w-full rounded-xl border border-slate-600 bg-panel p-4 font-mono focus:border-mint"
              value={draft.answer}
              onChange={(ev) => edit(ev.target.value)}
              aria-label="Python fragment"
              spellCheck={false}
              autoComplete="off"
              autoCapitalize="off"
              maxLength={4000}
              placeholder="Replace ___ with Python code"
              onKeyDown={(ev) => {
                if (ev.key === 'Enter' && (ev.ctrlKey || ev.metaKey)) {
                  ev.preventDefault();
                  void grade();
                }
              }}
            />
          )}
        </fieldset>
        <div aria-live="polite" className="space-y-3">
          {draft.error && (
            <p role="alert" className="text-rose-300">
              {draft.error}
            </p>
          )}
          {result && (
            <div
              className={
                'rounded-xl border p-4 ' +
                (ok
                  ? 'border-emerald-800 bg-emerald-950/50 text-mint'
                  : 'border-orange-900 bg-orange-950/30 text-orange-200')
              }
            >
              <strong className="flex items-center gap-2">
                {ok && <CheckCircle2 className="draw size-5" aria-hidden />}
                {ok
                  ? result.first_completion
                    ? 'Correct · +' + result.xp_awarded + ' XP'
                    : 'Correct · Review complete'
                  : 'Try again'}
              </strong>
              <p className="mt-1 text-[.95rem] text-slate-200">{result.attempt.feedback}</p>
            </div>
          )}
          {hints.map((h) => (
            <div key={h.id} className="surface p-4">
              <strong className="text-gold">Hint {h.order}</strong>
              <p className="mt-1 text-sm text-slate-200">{h.content}</p>
            </div>
          ))}
          {offered && !ok && !exhausted && !hintPending && (
            <p className="rounded-xl border border-violet-400/25 bg-violet-400/10 p-4 text-violet-200">
              A hint is ready. Reveal a clue or keep working on your own.
            </p>
          )}
        </div>
        {children}
        <div className="flex flex-wrap items-center justify-between gap-3">
          {ok ? (
            <>
              <button type="button" className="sub" disabled={busy} onClick={() => edit('')}>
                <RefreshCw className="size-4" />
                Practise again
              </button>
              {!pendingChoice && (
                <button type="button" className="btn primary" disabled={busy} onClick={onNext}>
                  <span>Next exercise</span>
                </button>
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                disabled={busy || hintPending || exhausted}
                className="btn"
                onClick={requestHint}
              >
                <Lightbulb className="size-4" aria-hidden />
                {hintPending
                  ? 'Hint pending'
                  : exhausted
                    ? 'All hints used'
                    : offered
                      ? 'Reveal hint'
                      : hints.length
                        ? 'Next hint'
                        : 'Get a hint'}
              </button>
              <button
                type="submit"
                className="btn primary disabled:opacity-75"
                disabled={busy || !draft.answer.trim()}
              >
                <span>{checking ? 'Checking…' : draft.error ? 'Retry answer' : 'Check answer'}</span>
                {checking ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden />
                ) : (
                  <kbd aria-hidden className="hidden rounded border border-black/20 px-1.5 sm:inline">
                    {quiz || inline ? '↵' : 'Ctrl ↵'}
                  </kbd>
                )}
              </button>
            </>
          )}
        </div>
      </form>
    </>
  );
}
