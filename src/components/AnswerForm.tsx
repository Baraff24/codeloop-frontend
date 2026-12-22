import { useRef, type FormEvent, type ReactNode } from 'react';
import { ExerciseKind, type Exercise } from '../types/index.ts';
import { highlightPythonLine } from '../utils/codeFormat.tsx';
import { hasSingleBlank, splitPrompt } from '../utils/exerciseText.ts';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];
const BUTTON = 'rounded-lg px-4 py-2.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 aria-disabled:opacity-50';
const SECONDARY = `${BUTTON} border border-slate-300 bg-white text-slate-800 hover:bg-slate-50`;
const ERROR_BUTTON = 'rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600';

export interface AnswerFormProps {
  exercise: Exercise;
  answer: string;
  onAnswer: (answer: string) => void;
  onSubmit: () => void;
  onRequestHint: () => void;
  onNext: (() => void) | null;
  onSkip: (() => void) | null;
  isSolved: boolean;
  isSubmitting: boolean;
  isRequestingHint: boolean;
  /** A request is in flight: the answer cannot change. */
  busy: boolean;
  /** Actions wait, for a few seconds at most. */
  locked: boolean;
  hintsShown: number;
  hintsExhausted: boolean;
  submitError: string;
  canRetrySubmission: boolean;
  hintError: string;
  isConflictError: boolean;
  onResetConflict: () => void;
  children?: ReactNode;
}

export default function AnswerForm({
  exercise,
  answer,
  onAnswer,
  onSubmit,
  onRequestHint,
  onNext,
  onSkip,
  isSolved,
  isSubmitting,
  isRequestingHint,
  busy,
  locked,
  hintsShown,
  hintsExhausted,
  submitError,
  canRetrySubmission,
  hintError,
  isConflictError,
  onResetConflict,
  children,
}: AnswerFormProps) {
  const primary = useRef<HTMLButtonElement>(null);
  const isQuiz = exercise.kind === ExerciseKind.CODE_QUIZ;
  const { code } = splitPrompt(exercise.prompt);
  const inline = !isQuiz && hasSingleBlank(code);
  const readOnly = busy || isSolved;
  const canSubmit = Boolean(answer.trim()) && answer.length <= 4000 && !isConflictError;
  // After a correct answer the same button moves on, so focus is never lost.
  const primaryDisabled = locked || (isSolved ? !onNext : !canSubmit);
  const change = (value: string) => { if (!readOnly) onAnswer(value); };

  const handleFormSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (primaryDisabled) return;
    if (isSolved) onNext?.();
    else onSubmit();
  };

  // The error buttons disappear once clicked: hand focus to the primary button.
  const fromErrorButton = (action: () => void) => () => {
    if (locked) return;
    primary.current?.focus();
    action();
  };

  const blankInput = (
    <input
      type="text"
      value={answer}
      readOnly={readOnly}
      onChange={(event) => change(event.target.value)}
      aria-label="Your answer"
      maxLength={4000}
      autoComplete="off"
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      style={{ width: `calc(${Math.max(6, answer.length + 1)}ch + 1rem + 2px)` }}
      className="rounded-md border border-zinc-400 bg-zinc-800 px-2 [font-variant-ligatures:none] font-mono leading-6 text-white focus:outline-none focus:border-indigo-300 focus:ring-2 focus:ring-indigo-400"
    />
  );

  return (
    <form onSubmit={handleFormSubmit} className="space-y-4" noValidate>
      {code !== null && (
        <pre className="overflow-x-auto rounded-xl bg-zinc-950 p-4 font-mono text-sm leading-8 text-zinc-100 [font-variant-ligatures:none]">
          <code>
            {code.split('\n').map((line, index) => (
              <div key={index} className="flex w-max">
                <span aria-hidden="true" className="select-none w-8 pr-4 text-right text-zinc-400 tabular-nums shrink-0">
                  {index + 1}
                </span>
                <span className="whitespace-pre">
                  {inline && line.includes('___')
                    ? line.split('___').map((part, side) => (
                      <span key={side}>
                        {side === 1 && blankInput}
                        {part && highlightPythonLine(part)}
                      </span>
                    ))
                    : highlightPythonLine(line)}
                </span>
              </div>
            ))}
          </code>
        </pre>
      )}

      {isQuiz && (
        <fieldset className="space-y-2 min-w-0">
          <legend className="text-sm font-medium text-slate-700 mb-2">Choose your answer</legend>
          {(exercise.options || []).map((option, index) => {
            const isSelected = answer === option.id;
            return (
              <label
                key={option.id}
                className={`flex items-center gap-3 w-full rounded-xl border px-3.5 py-2.5 focus-within:ring-2 focus-within:ring-indigo-600 focus-within:ring-offset-1 ${
                  isSelected ? 'border-indigo-600 bg-indigo-50' : 'border-slate-300 bg-white hover:bg-slate-50'
                }`}
              >
                <input
                  type="radio"
                  name={`exercise-${exercise.id}`}
                  value={option.id}
                  checked={isSelected}
                  aria-disabled={readOnly}
                  onChange={() => change(option.id)}
                  className="h-4 w-4 accent-indigo-600 shrink-0"
                />
                <span aria-hidden="true" className="font-mono text-xs font-semibold text-slate-600 shrink-0">
                  {OPTION_LETTERS[index] || option.id.toUpperCase()}
                </span>
                <code className="min-w-0 font-mono text-sm text-slate-900 whitespace-pre-wrap [overflow-wrap:anywhere]">
                  {option.label}
                </code>
              </label>
            );
          })}
        </fieldset>
      )}

      {!isQuiz && !inline && (
        <div className="space-y-2">
          <label htmlFor="guided-answer" className="text-sm font-medium text-slate-700">Your answer</label>
          <textarea
            id="guided-answer"
            className="block w-full resize-y rounded-xl border border-slate-300 bg-white p-3 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-600"
            rows={4}
            maxLength={4000}
            value={answer}
            readOnly={readOnly}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => change(event.target.value)}
          />
        </div>
      )}

      {submitError && (
        <div role="alert" className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex flex-wrap items-center justify-between gap-3">
          <span>{isConflictError ? 'This does not match what was sent before, so it was not checked.' : submitError}</span>
          {isConflictError ? (
            <button type="button" className={ERROR_BUTTON} onClick={fromErrorButton(onResetConflict)}>
              Send as a new answer
            </button>
          ) : canRetrySubmission && (
            <button type="button" className={ERROR_BUTTON} onClick={fromErrorButton(onSubmit)}>
              Try again
            </button>
          )}
        </div>
      )}

      {hintError && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{hintError}</p>
      )}

      {children}

      <div className="flex flex-wrap items-center gap-3">
        <button
          ref={primary}
          type="submit"
          aria-disabled={primaryDisabled}
          className={`${BUTTON} bg-indigo-600 text-white hover:bg-indigo-700`}
        >
          {isSolved ? 'Next exercise' : isSubmitting ? 'Checking…' : 'Check answer'}
        </button>
        {!isSolved && (
          <button
            type="button"
            onClick={() => { if (!locked && !hintsExhausted) onRequestHint(); }}
            aria-disabled={locked || hintsExhausted}
            className={SECONDARY}
          >
            {isRequestingHint ? 'Asking…' : hintsExhausted ? 'No more hints' : hintsShown ? 'Next hint' : 'Get a hint'}
          </button>
        )}
        {!isSolved && onSkip && (
          <button
            type="button"
            onClick={() => { if (!locked) onSkip(); }}
            aria-disabled={locked}
            className="ml-auto rounded px-1 py-2 text-sm font-medium text-indigo-700 underline focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 aria-disabled:opacity-50"
          >
            Skip for now
          </button>
        )}
      </div>
    </form>
  );
}
