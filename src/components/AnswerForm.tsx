import type { FormEvent, ReactNode } from 'react';
import { HelpCircle, Loader2, RefreshCw, Send } from './Icons.tsx';
import { ExerciseKind, type Exercise } from '../types/index.ts';
import { highlightPythonLine } from '../utils/codeFormat.tsx';

const OPTION_LETTERS = ['A', 'B', 'C', 'D', 'E', 'F'];

export interface AnswerFormProps {
  exercise: Exercise | null;
  selectedOptionId: string;
  slotValues: Record<string, string>;
  textAnswer: string;
  onSelectOption: (optionId: string) => void;
  onChangeSlot: (slotId: string, value: string) => void;
  onChangeText: (value: string) => void;
  onSubmit: () => void;
  onRetrySubmit: () => void;
  onRequestHint: () => void;
  isSubmitting: boolean;
  isRequestingHint: boolean;
  disabled: boolean;
  isPolling: boolean;
  hintsExhausted: boolean;
  submitError: string;
  canRetrySubmission: boolean;
  hintError: string;
  isConflictError: boolean;
  onResetConflict: () => void;
  feedbackSlot?: ReactNode;
}

export default function AnswerForm({
  exercise,
  selectedOptionId,
  slotValues,
  textAnswer,
  onSelectOption,
  onChangeSlot,
  onChangeText,
  onSubmit,
  onRetrySubmit,
  onRequestHint,
  isSubmitting,
  isRequestingHint,
  disabled,
  isPolling,
  hintsExhausted,
  submitError,
  canRetrySubmission,
  hintError,
  isConflictError,
  onResetConflict,
  feedbackSlot = null,
}: AnswerFormProps) {
  if (!exercise) return null;

  const isCodeQuiz = exercise.kind === ExerciseKind.CODE_QUIZ;
  const isGuided = exercise.kind === ExerciseKind.GUIDED_COMPLETION;

  const hasSlots = Boolean(exercise.slots?.length);
  const canSubmit = isCodeQuiz
    ? Boolean(selectedOptionId)
    : hasSlots
      ? exercise.slots?.every((slot) => Boolean(slotValues[slot.id]?.trim()))
      : Boolean(textAnswer.trim()) && textAnswer.length <= 4000;

  const disableActions = disabled || isPolling;

  const handleFormSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!canSubmit || disableActions || isConflictError) return;
    onSubmit();
  };

  const renderGuidedCodeLines = () => {
    const lines = String(exercise.code_snippet || '').split('\n');
    const slotMap = new Map((exercise.slots || []).map((s) => [s.id, s]));

    return lines.map((line, lineIndex) => {
      const segments = line.split(/(\{\{[^}]+\}\})/g);

      return (
        <div key={lineIndex} className="flex items-center min-h-[2.15rem]">
          <span
            aria-hidden="true"
            className="select-none w-8 pr-4 text-right text-zinc-600 tabular-nums shrink-0"
          >
            {lineIndex + 1}
          </span>
          <div className="flex-1 whitespace-pre flex flex-wrap items-center gap-y-1">
            {segments.map((segment, segIdx) => {
              const slotMatch = segment.match(/^\{\{([^}]+)\}\}$/);
              if (slotMatch) {
                const slotId = slotMatch[1];
                const slotMeta = slotMap.get(slotId) || {
                  id: slotId,
                  label: slotId,
                  placeholder: 'code',
                };
                const value = slotValues[slotId] ?? '';
                const inputWidthCh = Math.max(
                  12,
                  Math.min(28, Math.max(value.length, (slotMeta.placeholder || '').length) + 3)
                );

                return (
                  <input
                    key={slotId}
                    id={`guided-${exercise.id}-${slotId}`}
                    type="text"
                    value={value}
                    disabled={disabled}
                    onChange={(e) => onChangeSlot(slotId, e.target.value)}
                    placeholder={slotMeta.placeholder}
                    aria-label={slotMeta.label}
                    autoComplete="off"
                    spellCheck={false}
                    style={{ width: `${inputWidthCh}ch` }}
                    className="mx-1 inline-block rounded-md bg-zinc-900/95 border border-zinc-600 px-2.5 py-0.5 font-mono text-sm text-white placeholder:text-zinc-500 shadow-inner focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 focus-visible:border-indigo-400 transition-all duration-150"
                  />
                );
              }
              return (
                <span key={segIdx} className="whitespace-pre">
                  {highlightPythonLine(segment)}
                </span>
              );
            })}
          </div>
        </div>
      );
    });
  };

  return (
    <form onSubmit={handleFormSubmit} className="space-y-3.5" noValidate>
      {isCodeQuiz && (
        <fieldset className="space-y-2" disabled={disabled}>
          <legend className="text-xs font-medium text-slate-600 mb-1.5">
            Select your answer
          </legend>
          <div className="space-y-2" role="radiogroup" aria-label="Answer options">
            {(exercise.options || []).map((option, idx) => {
              const isSelected = selectedOptionId === option.id;
              const inputId = `quiz-${exercise.id}-${option.id}`;
              const letter = OPTION_LETTERS[idx] || option.id.toUpperCase();

              return (
                <label
                  key={option.id}
                  htmlFor={inputId}
                  className={`flex items-center gap-3 w-full rounded-xl border px-3.5 py-2.5 cursor-pointer transition-all duration-150 focus-within:ring-2 focus-within:ring-indigo-600 focus-within:ring-offset-1 ${
                    isSelected
                      ? 'border-indigo-600 bg-indigo-50/50 ring-2 ring-indigo-600/15 text-slate-900'
                      : 'border-slate-200/90 bg-white hover:border-slate-300 hover:bg-slate-50/70 text-slate-800'
                  } ${isSubmitting ? 'opacity-60 cursor-not-allowed' : ''}`}
                >
                  <input
                    id={inputId}
                    type="radio"
                    name={`exercise-${exercise.id}`}
                    value={option.id}
                    checked={isSelected}
                    onChange={() => onSelectOption(option.id)}
                    className="h-4 w-4 text-indigo-600 border-slate-300 focus:ring-indigo-600 shrink-0"
                  />
                  <span
                    className={`inline-flex items-center justify-center w-6 h-6 rounded-md border font-mono text-xs font-semibold shrink-0 transition-colors ${
                      isSelected
                        ? 'border-indigo-300 bg-indigo-600 text-white shadow-xs'
                        : 'border-slate-200 bg-slate-50 text-slate-600 shadow-[0_1px_0_rgba(15,23,42,0.06)]'
                    }`}
                  >
                    {letter}
                  </span>
                  <code className="font-mono text-sm text-slate-900 break-all">
                    {option.label}
                  </code>
                </label>
              );
            })}
          </div>
        </fieldset>
      )}

      {isGuided && hasSlots && (
        <div className="space-y-2.5">
          <div className="rounded-xl bg-zinc-950 ring-1 ring-zinc-800 shadow-sm overflow-hidden">
            <div className="flex items-center justify-between px-3.5 py-2 bg-zinc-900/70 border-b border-zinc-800/90">
              <div className="flex items-center gap-3 min-w-0">
                <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                  <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                </div>
                <span className="rounded-md bg-zinc-800/80 border border-zinc-700/70 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-200 truncate">
                  exercise.py
                </span>
              </div>
              <span className="inline-flex items-center rounded-full bg-zinc-800/90 border border-zinc-700/70 px-2 py-0.5 font-mono text-[11px] text-zinc-300 whitespace-nowrap shrink-0">
                Python 3
              </span>
            </div>
            <div className="p-3.5 sm:p-4 overflow-x-auto font-mono text-sm leading-7 text-zinc-100">
              {renderGuidedCodeLines()}
            </div>
          </div>

          {/* Explicit accessible <label> associations tied to inline code inputs */}
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            {(exercise.slots || []).map((slot, index) => (
              <label
                key={slot.id}
                htmlFor={`guided-${exercise.id}-${slot.id}`}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200/80 bg-slate-50 px-2.5 py-1 cursor-pointer hover:border-indigo-300 hover:text-slate-900 transition-colors"
              >
                <span className="font-mono text-[11px] font-semibold text-indigo-600">
                  Slot {index + 1}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="font-medium text-slate-700">{slot.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}

      {isGuided && !hasSlots && (
        <div className="space-y-2">
          <label htmlFor="guided-answer" className="text-sm font-medium text-slate-700">Your Python answer</label>
          <textarea
            id="guided-answer"
            className="block w-full resize-y rounded-xl border border-slate-300 bg-slate-50 p-3 font-mono text-sm text-slate-900 focus:border-indigo-500 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
            rows={4}
            maxLength={4000}
            value={textAnswer}
            disabled={disabled}
            autoComplete="off"
            autoCapitalize="off"
            spellCheck={false}
            onChange={(event) => onChangeText(event.target.value)}
          />
        </div>
      )}

      {submitError && (
        <div
          role="alert"
          className="rounded-xl border border-rose-200 border-l-4 border-l-rose-500 bg-rose-50 px-4 py-3 text-sm text-rose-800 flex flex-wrap items-center justify-between gap-3"
        >
          <span>{submitError}</span>
          {isConflictError ? (
            <button
              type="button"
              onClick={onResetConflict}
              disabled={disableActions || !canSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              Reset &amp; submit as new attempt
            </button>
          ) : canRetrySubmission && (
            <button
              type="button"
              onClick={onRetrySubmit}
              disabled={disableActions || !canSubmit}
              className="inline-flex items-center gap-1.5 rounded-lg border border-rose-300 bg-white px-3 py-1.5 text-xs font-medium text-rose-800 hover:bg-rose-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
              Retry submission
            </button>
          )}
        </div>
      )}

      {hintError && (
        <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          {hintError}
        </p>
      )}

      {feedbackSlot}

      <div className="flex flex-wrap items-center justify-between gap-3 pt-0.5">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="submit"
            disabled={!canSubmit || disableActions || isConflictError}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50 disabled:shadow-none disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Grading...
              </>
            ) : (
              <>
                <Send className="w-4 h-4" aria-hidden="true" />
                Submit Answer
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onRequestHint}
            disabled={disableActions || hintsExhausted}
            title="Request the next prepared hint for this exercise (no XP penalty)"
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 hover:border-slate-300 hover:text-slate-900 active:scale-[0.99] disabled:opacity-50 disabled:cursor-not-allowed transition-all whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            {isRequestingHint ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                Requesting...
              </>
            ) : (
              <>
                <HelpCircle className="w-4 h-4 text-slate-500" aria-hidden="true" />
                {hintsExhausted ? 'All Hints Released' : hintError ? 'Retry Hint Request' : 'Request Hint'}
              </>
            )}
          </button>
        </div>

        <span className="text-xs text-slate-500">
          Requesting hints carries no XP penalty.
        </span>
      </div>
    </form>
  );
}
