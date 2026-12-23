import { CheckCircle2, XCircle } from './Icons.tsx';
import { AttemptOutcome, type SubmitAttemptResponse } from '../types/index.ts';
import { renderInlineCode } from '../utils/codeFormat.tsx';

export default function FeedbackPanel({ attemptResult }: { attemptResult: SubmitAttemptResponse | null }) {
  if (!attemptResult) return null;

  const { attempt, xp_awarded, first_completion } = attemptResult;
  const isCorrect = attempt.outcome === AttemptOutcome.CORRECT;
  const Icon = isCorrect ? CheckCircle2 : XCircle;

  return (
    <section
      aria-label="Feedback"
      className={`flex items-start gap-3 rounded-xl border p-4 ${
        isCorrect ? 'bg-emerald-50 border-emerald-200 text-emerald-950' : 'bg-rose-50 border-rose-200 text-rose-950'
      }`}
    >
      <Icon className="w-5 h-5 shrink-0 mt-0.5" aria-hidden="true" />
      <div className="min-w-0 text-sm leading-relaxed break-words">
        <h2 className="font-semibold">
          {isCorrect ? 'Correct' : 'Not quite'}
          {isCorrect && first_completion && xp_awarded > 0 && <span className="ml-2 font-mono">+{xp_awarded} XP</span>}
          {isCorrect && !first_completion && <span className="ml-2 font-normal">Already solved, no new XP</span>}
        </h2>
        <p>{renderInlineCode(attempt.feedback, isCorrect ? 'emerald' : 'rose')}</p>
        {isCorrect && attempt.explanation ? (
          <>
            <h3 className="mt-3 font-semibold">Why it works</h3>
            <p>{renderInlineCode(attempt.explanation, 'emerald')}</p>
          </>
        ) : null}
      </div>
    </section>
  );
}
