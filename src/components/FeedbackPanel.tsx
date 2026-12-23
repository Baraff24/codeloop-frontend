import { ArrowRight, CheckCircle2, XCircle } from './Icons.tsx';
import { AttemptOutcome, type SubmitAttemptResponse } from '../types/index.ts';
import { renderInlineCode } from '../utils/codeFormat.tsx';

export interface FeedbackPanelProps {
  attemptResult: SubmitAttemptResponse | null;
  hasNextExercise: boolean;
  nextExerciseLabel?: string;
  nextDisabled?: boolean;
  onNextExercise: () => void;
}

export default function FeedbackPanel({
  attemptResult,
  hasNextExercise,
  nextExerciseLabel,
  nextDisabled,
  onNextExercise,
}: FeedbackPanelProps) {
  if (!attemptResult) return null;

  const { attempt, xp_awarded, first_completion } = attemptResult;
  const isCorrect = attempt.outcome === AttemptOutcome.CORRECT;

  return (
    <section
      aria-label="Grading feedback"
      className={`rounded-xl border border-l-4 p-3.5 sm:p-4 shadow-xs transition-all duration-200 ${
        isCorrect
          ? 'bg-emerald-50/80 border-emerald-200/90 border-l-emerald-500 text-emerald-950'
          : 'bg-rose-50/80 border-rose-200/90 border-l-rose-500 text-rose-950'
      }`}
    >
      <div className="flex items-start gap-3">
        {isCorrect ? (
          <CheckCircle2
            className="w-5 h-5 text-emerald-700 shrink-0 mt-0.5"
            aria-hidden="true"
          />
        ) : (
          <XCircle
            className="w-5 h-5 text-rose-700 shrink-0 mt-0.5"
            aria-hidden="true"
          />
        )}

        <div className="flex-1 min-w-0 space-y-2.5">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-sm font-semibold">
                {isCorrect ? 'Correct' : 'Incorrect'}
              </h2>
              {isCorrect && first_completion && xp_awarded > 0 && (
                <span className="inline-flex items-center rounded-full border border-emerald-300/80 bg-emerald-100/90 px-2.5 py-0.5 font-mono text-xs font-semibold tabular-nums text-emerald-900">
                  +{xp_awarded} XP confirmed
                </span>
              )}
              {isCorrect && !first_completion && (
                <span className="inline-flex items-center rounded-full border border-emerald-200 bg-white/70 px-2.5 py-0.5 text-xs font-medium text-emerald-800">
                  Practice mode · 0 new XP
                </span>
              )}
            </div>
            <p className="text-sm leading-relaxed">
              {renderInlineCode(attempt.feedback, isCorrect ? 'emerald' : 'rose')}
            </p>
          </div>

          {hasNextExercise && (
            <div>
              <button
                type="button"
                onClick={onNextExercise}
                disabled={nextDisabled}
                className={`group inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-all disabled:opacity-50 whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-1 ${
                  isCorrect
                    ? 'bg-indigo-600 text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 active:scale-[0.99]'
                    : 'bg-white border border-rose-200 text-slate-800 shadow-xs hover:bg-slate-50'
                }`}
              >
                <span>{nextExerciseLabel || 'Next Recommended Exercise'}</span>
                <ArrowRight
                  className="w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5"
                  aria-hidden="true"
                />
              </button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
