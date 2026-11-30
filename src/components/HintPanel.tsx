import {
  Lightbulb,
  RefreshCw,
  TrendingDown,
  TrendingUp,
} from 'lucide-react';
import {
  AdaptationAction,
  type AdaptationDecision,
  type AdaptationNotice,
  type PollStatus,
  type ReleasedHint,
} from '../types/index.ts';
import { renderInlineCode } from '../utils/codeFormat.tsx';

export interface HintPanelProps {
  pollStatus: PollStatus;
  pollError: string | null;
  isSubmitting: boolean;
  releasedHints: ReleasedHint[];
  latestNotice: AdaptationNotice | null;
  difficultyNotice: AdaptationDecision | null;
  onCheckStatus: () => void;
}

interface StatusPillConfig {
  label: string;
  shortLabel: string;
  dotClass: string;
  pillClass: string;
}

export default function HintPanel({
  pollStatus,
  pollError,
  isSubmitting,
  releasedHints,
  latestNotice,
  difficultyNotice,
  onCheckStatus,
}: HintPanelProps) {
  const orderedHints = [...(releasedHints || [])].sort((a, b) => a.order - b.order);

  const getStatusPillConfig = (): StatusPillConfig => {
    if (isSubmitting || pollStatus === 'answered_adaptation_pending') {
      return {
        label: isSubmitting ? 'Recording...' : 'Checking adaptive support...',
        shortLabel: isSubmitting ? 'Recording' : 'Pending',
        dotClass: 'bg-amber-500 animate-pulse',
        pillClass: 'bg-amber-50 border-amber-200/90 text-amber-900',
      };
    }
    if (pollStatus === 'timeout') {
      return {
        label: 'Pending timeout',
        shortLabel: 'Pending timeout',
        dotClass: 'bg-amber-500',
        pillClass: 'bg-amber-50 border-amber-200/90 text-amber-900',
      };
    }
    if (pollStatus === 'failed') {
      return {
        label: 'Status unavailable',
        shortLabel: 'Failed',
        dotClass: 'bg-rose-500',
        pillClass: 'bg-rose-50 border-rose-200/90 text-rose-800',
      };
    }
    if (pollStatus === 'supported') {
      return {
        label: 'Support ready',
        shortLabel: 'Support ready',
        dotClass: 'bg-emerald-500',
        pillClass: 'bg-emerald-50 border-emerald-200/90 text-emerald-800',
      };
    }
    return {
      label: 'Idle',
      shortLabel: 'Idle',
      dotClass: 'bg-slate-400',
      pillClass: 'bg-slate-100 border-slate-200/80 text-slate-600',
    };
  };

  const statusPill = getStatusPillConfig();

  return (
    <aside
      aria-label="Adaptive hints and support"
      className="bg-white border border-slate-200/80 rounded-xl p-4 sm:p-5 shadow-xs space-y-3.5 lg:sticky lg:top-20 lg:max-h-[calc(100vh-6.5rem)] lg:overflow-y-auto"
    >
      <div className="flex items-center justify-between gap-2 pb-3.5 border-b border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="rounded-lg bg-amber-50 border border-amber-200/70 p-1.5 text-amber-700 shrink-0">
            <Lightbulb className="w-3.5 h-3.5" aria-hidden="true" />
          </div>
          <h2 className="text-sm font-semibold text-slate-900 whitespace-nowrap">
            Adaptive Support
          </h2>
        </div>

        <span
          className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium whitespace-nowrap shrink-0 transition-colors ${statusPill.pillClass}`}
        >
          <span
            aria-hidden="true"
            className={`w-1.5 h-1.5 rounded-full shrink-0 ${statusPill.dotClass}`}
          />
          <span>{statusPill.shortLabel}</span>
        </span>
      </div>

      {/* Explicit pending banner when asynchronous worker check is running */}
      {pollStatus === 'answered_adaptation_pending' && (
        <div className="flex items-center gap-2 rounded-lg border border-amber-200/90 bg-amber-50/80 px-3 py-2 text-xs font-medium text-amber-900">
          <span
            aria-hidden="true"
            className="w-2 h-2 rounded-full bg-amber-500 animate-pulse shrink-0"
          />
          <span>Checking adaptive support...</span>
        </div>
      )}

      {/* Difficulty adjustment notice for NEXT exercise (current exercise never mutates) */}
      {difficultyNotice && (
        <div className="rounded-xl border border-amber-200/90 border-l-4 border-l-amber-400 bg-amber-50/70 p-3.5 text-amber-950 space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-xs font-semibold">
              {difficultyNotice.action === AdaptationAction.RAISE_DIFFICULTY ? (
                <TrendingUp className="w-3.5 h-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              ) : (
                <TrendingDown className="w-3.5 h-3.5 shrink-0 text-amber-700" aria-hidden="true" />
              )}
              <span>Next Exercise Difficulty Updated</span>
            </div>
            <span className="inline-flex items-center rounded-md border border-amber-300/80 bg-amber-100/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900">
              {difficultyNotice.rule_code}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-amber-900">
            {difficultyNotice.reason}
          </p>
          <p className="text-[11px] text-amber-800/80">
            Current exercise remains unchanged.
          </p>
        </div>
      )}

      {/* 15s polling timeout notice with non-destructive manual status check */}
      {pollStatus === 'timeout' && (
        <div className="rounded-xl border border-amber-200/90 border-l-4 border-l-amber-400 bg-amber-50/70 p-3.5 space-y-2.5">
          <p className="text-xs leading-relaxed text-amber-950">
            Adaptive support is still pending on the server. Your submitted answer has already been saved.
          </p>
          <button
            type="button"
            onClick={onCheckStatus}
            className="inline-flex items-center gap-1.5 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-medium text-amber-950 shadow-xs hover:bg-amber-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Check status
          </button>
        </div>
      )}

      {/* Polling error / FAILED event notice */}
      {pollStatus === 'failed' && (
        <div className="rounded-xl border border-rose-200/90 border-l-4 border-l-rose-400 bg-rose-50/60 p-3.5 space-y-2.5">
          <p className="text-xs leading-relaxed text-rose-900">
            {pollError || 'Adaptive support status could not be retrieved.'} Your graded answer remains saved.
          </p>
          <button
            type="button"
            onClick={onCheckStatus}
            className="inline-flex items-center gap-1.5 rounded-lg border border-rose-200 bg-white px-3 py-1.5 text-xs font-medium text-rose-900 shadow-xs hover:bg-rose-50 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <RefreshCw className="w-3.5 h-3.5" aria-hidden="true" />
            Check status
          </button>
        </div>
      )}

      {/* Released hints in ascending order */}
      {orderedHints.length > 0 ? (
        <div className="space-y-3">
          {orderedHints.map((item) => (
            <article
              key={item.id}
              className="rounded-xl border border-amber-200/80 border-l-4 border-l-amber-400 bg-amber-50/60 p-4 space-y-2.5 transition-all duration-200"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-amber-950">
                  Hint #{item.order}
                </span>
              </div>
              <p className="text-sm leading-relaxed text-amber-950">
                {renderInlineCode(item.content, 'amber')}
              </p>
              <footer className="pt-2.5 border-t border-amber-200/70 flex items-start gap-2 text-[11px] leading-relaxed text-amber-900/85">
                <span className="inline-flex items-center rounded border border-amber-300/70 bg-amber-100/80 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-amber-900 shrink-0 mt-0.5">
                  {item.rule_code}
                </span>
                <span>{item.reason}</span>
              </footer>
            </article>
          ))}
        </div>
      ) : (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 p-4 text-xs leading-relaxed text-slate-600">
          No hints have been released for this exercise yet. Prepared hints unlock automatically after 3 consecutive incorrect attempts on this exercise, or immediately when you click <span className="font-medium text-slate-800">Request Hint</span>.
        </div>
      )}

      {/* Objective server reason for NO_CHANGE outcomes (including exhausted hints) */}
      {latestNotice && (
        <div className="rounded-xl border border-slate-200/80 bg-slate-50/80 px-3.5 py-2.5 flex items-start gap-2 text-xs leading-relaxed text-slate-600">
          <span className="inline-flex items-center rounded border border-slate-200 bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-slate-700 shrink-0 mt-0.5">
            {latestNotice.rule_code}
          </span>
          <span>{latestNotice.reason}</span>
        </div>
      )}
    </aside>
  );
}
