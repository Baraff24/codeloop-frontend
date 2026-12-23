import { useRef } from 'react';
import {
  type AdaptationDecision,
  type PollStatus,
  type ReleasedHint,
  type RuleCode,
} from '../types/index.ts';
import { renderInlineCode } from '../utils/codeFormat.tsx';

export interface HintPanelProps {
  pollStatus: PollStatus;
  releasedHints: ReleasedHint[];
  hintUnavailable: boolean;
  levelNotice: AdaptationDecision | null;
  onCheckStatus: () => void;
  /** The latest answer was correct, so no hint is being waited for. */
  solved: boolean;
}

function Why({ reason, ruleCode }: { reason: string; ruleCode: RuleCode }) {
  return (
    <details className="mt-2 text-xs">
      <summary className="cursor-pointer rounded font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600">
        Why did I get this?
      </summary>
      <p className="mt-1">{reason} <span className="font-mono">Rule {ruleCode}</span></p>
    </details>
  );
}

export default function HintPanel({
  pollStatus,
  releasedHints,
  hintUnavailable,
  levelNotice,
  onCheckStatus,
  solved,
}: HintPanelProps) {
  const region = useRef<HTMLDivElement>(null);
  const problem = pollStatus === 'timeout'
    ? 'This is taking longer than usual. You can keep going.'
    : pollStatus === 'failed' ? `We could not ${solved ? 'check your next step' : 'check for a hint'}. You can keep going.` : null;

  return (
    <div ref={region} tabIndex={-1} aria-label="Hints" role="group" className="space-y-3 empty:my-0 focus:outline-none">
      {releasedHints.map((hint) => (
        <article key={hint.id} className="rounded-xl border border-amber-200 bg-amber-50 p-4 text-sm leading-relaxed text-amber-950 break-words">
          <h2 className="font-semibold">Hint {hint.order}</h2>
          <p>{renderInlineCode(hint.content, 'amber')}</p>
          <Why reason={hint.reason} ruleCode={hint.rule_code} />
        </article>
      ))}
      {hintUnavailable && <p className="text-sm text-slate-600">No more hints for this exercise.</p>}
      {levelNotice && (
        <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm text-slate-800">
          <p className="font-semibold">Your next exercise will be level {levelNotice.new_difficulty}</p>
          <Why reason={levelNotice.reason} ruleCode={levelNotice.rule_code} />
        </div>
      )}
      {pollStatus === 'answered_adaptation_pending' && (
        <p className="text-sm text-slate-600">{solved ? 'Preparing your next exercise…' : 'Checking if a hint can help…'}</p>
      )}
      {problem && (
        <div className="flex flex-wrap items-center gap-3 text-sm text-slate-700">
          <p>{problem}</p>
          <button
            type="button"
            onClick={() => { region.current?.focus(); onCheckStatus(); }}
            className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            Check again
          </button>
        </div>
      )}
    </div>
  );
}
