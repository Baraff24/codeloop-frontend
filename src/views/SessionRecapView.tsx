import { useEffect, useRef } from 'react';
import { Code2 } from '../components/Icons.tsx';
import {
  AdaptationAction,
  type Exercise,
  type RuleCode,
  type SessionDecisionEntry,
  type SessionRecapData,
} from '../types/index.ts';
import {
  formatEvidenceKey,
  formatEvidenceValue,
} from '../utils/badgeStyles.ts';
import { formatDuration, formatTime } from '../utils/codeFormat.tsx';
import { recapLists } from '../utils/recap.ts';

const SECONDARY = 'rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600';

const ACTION_LABELS: Record<AdaptationAction, string> = {
  [AdaptationAction.SHOW_HINT]: 'Show Hint',
  [AdaptationAction.RAISE_DIFFICULTY]: 'Raise Difficulty',
  [AdaptationAction.LOWER_DIFFICULTY]: 'Lower Difficulty',
  [AdaptationAction.NO_CHANGE]: 'No Change',
};

interface RuleTheme {
  node: string;
  ruleBadge: string;
  actionBadge: string;
  cardAccent: string;
}

function getRuleTheme(ruleCode: RuleCode | string, action: AdaptationAction | string): RuleTheme {
  if (action === AdaptationAction.RAISE_DIFFICULTY || ruleCode === 'R4') {
    return {
      node: 'bg-emerald-500 ring-emerald-100',
      ruleBadge: 'bg-emerald-50 border-emerald-200/90 text-emerald-800',
      actionBadge: 'bg-emerald-50 border-emerald-200/90 text-emerald-800',
      cardAccent: 'border-l-emerald-400',
    };
  }
  if (
    action === AdaptationAction.SHOW_HINT ||
    action === AdaptationAction.LOWER_DIFFICULTY ||
    ruleCode === 'R1' ||
    ruleCode === 'R2' ||
    ruleCode === 'R3'
  ) {
    return {
      node: 'bg-amber-500 ring-amber-100',
      ruleBadge: 'bg-amber-50 border-amber-200/90 text-amber-900',
      actionBadge: 'bg-amber-50 border-amber-200/90 text-amber-900',
      cardAccent: 'border-l-amber-400',
    };
  }
  return {
    node: 'bg-slate-400 ring-slate-100',
    ruleBadge: 'bg-slate-100 border-slate-200/90 text-slate-700',
    actionBadge: 'bg-slate-50 border-slate-200/90 text-slate-600',
    cardAccent: 'border-l-slate-300',
  };
}

export interface SessionRecapViewProps {
  recap: SessionRecapData;
  exercises: Exercise[];
  completedIds: ReadonlySet<string>;
  cumulativeXp: number;
  onOpenExercise: (exercise: Exercise) => void;
  onReturnToDashboard: () => void;
  onStartNewSession: () => void;
  onRefreshHistory: () => void;
  isStartingSession: boolean;
}

export default function SessionRecapView({
  recap,
  exercises,
  completedIds,
  cumulativeXp,
  onOpenExercise,
  onReturnToDashboard,
  onStartNewSession,
  onRefreshHistory,
  isStartingSession,
}: SessionRecapViewProps) {
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const {
    session,
    initialDifficulty,
    finalDifficulty,
    results,
    sessionXpEarned,
    historyStatus,
    decisions,
  } = recap;

  // "Refresh history" goes away when it works: keep the focus on the page.
  const refreshed = useRef(false);
  useEffect(() => {
    if (historyStatus || !refreshed.current) return;
    refreshed.current = false;
    if (document.activeElement === document.body) heading.current?.focus();
  }, [historyStatus]);

  const { solved, retry } = recapLists(results, completedIds);
  // After a refresh the answers are unknown until the history arrives: claim nothing before that.
  const known = !historyStatus || results.length > 0;
  const headline = known
    ? `You solved ${solved.length} ${solved.length === 1 ? 'exercise' : 'exercises'}${sessionXpEarned === null ? '' : ` and earned ${sessionXpEarned} XP`}`
    : sessionXpEarned === null ? 'Your session is finished' : `You earned ${sessionXpEarned} XP this session`;

  const list = (title: string, ids: string[], action: string) => ids.length > 0 && (
    <section aria-label={title} className="space-y-2">
      <h2 className="text-base font-semibold text-slate-900">{title}</h2>
      <ul className="divide-y divide-slate-200 border-y border-slate-200">
        {ids.map((id) => {
          const exercise = exercises.find((candidate) => candidate.id === id);
          const name = exercise?.title ?? 'An exercise no longer in the catalogue';
          return (
            <li key={id} className="flex flex-wrap items-center justify-between gap-2 py-3">
              <span className="min-w-0 break-words text-sm text-slate-900">{name}</span>
              {exercise && (
                <button
                  type="button"
                  onClick={() => onOpenExercise(exercise)}
                  disabled={isStartingSession}
                  aria-label={`${action}: ${name}`}
                  className={SECONDARY}
                >
                  {action}
                </button>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );

  return (
    <div className="min-h-screen bg-app-canvas flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-3xl mx-auto h-full px-4 sm:px-6 flex items-center gap-2">
          <Code2 className="w-4 h-4 text-indigo-600" aria-hidden="true" />
          <span className="text-sm font-semibold tracking-tight text-slate-900">CodeLoop</span>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-6">
        <div className="space-y-1">
          <h1
            ref={heading}
            tabIndex={-1}
            className="rounded text-balance text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            {headline}
          </h1>
          <p className="text-sm text-slate-600">
            Time {formatDuration(session.started_at, session.ended_at)}
            {known && ` · ${results.length} ${results.length === 1 ? 'attempt' : 'attempts'}`}
            {` · ${cumulativeXp} XP in total`}
          </p>
        </div>

        {historyStatus && (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
            <p role="status">{historyStatus}</p>
            <button type="button" className="font-medium text-indigo-700" onClick={() => { refreshed.current = true; onRefreshHistory(); }}>
              Refresh history
            </button>
          </div>
        )}

        {list('Solved', solved, 'Open')}
        {list('To try again', retry, 'Try again')}

        {initialDifficulty !== finalDifficulty && (
          <p className="text-sm font-medium text-slate-900">
            Your level went from {initialDifficulty} to {finalDifficulty}.
          </p>
        )}

        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            onClick={onStartNewSession}
            disabled={isStartingSession}
            className="rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            Continue practising
          </button>
          <button type="button" onClick={onReturnToDashboard} className={SECONDARY}>
            Dashboard
          </button>
        </div>

        <details className="rounded-xl border border-slate-200 bg-white p-4">
          <summary className="cursor-pointer rounded text-sm font-semibold text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600">
            How CodeLoop adapted your exercises
          </summary>
          <div className="mt-4">
          {decisions.length === 0 && !historyStatus && (
            <p className="text-sm text-slate-600">
              CodeLoop did not change anything during this session.
            </p>
          )}

          {decisions.length > 0 && (
            <ol className="relative ml-3 border-l-2 border-slate-200 space-y-4 pl-6 sm:pl-7">
              {decisions.map((item, idx) => {
                const decision: SessionDecisionEntry =
                  'decision' in item
                    ? {
                        ...item.decision,
                        event_id: item.event_id,
                        sequence_number: item.sequence_number,
                        exercise_id: item.exercise_id,
                        exercise_title: item.exercise_title,
                      }
                    : item;
                const theme = getRuleTheme(decision.rule_code, decision.action);
                const evidenceEntries =
                  decision.evidence && typeof decision.evidence === 'object'
                    ? Object.entries(decision.evidence)
                    : [];

                return (
                  <li key={decision.event_id || decision.id || idx} className="relative">
                    {/* Timeline Node */}
                    <span
                      aria-hidden="true"
                      className={`absolute -left-[31px] sm:-left-[35px] top-5 w-3 h-3 rounded-full ring-4 ${theme.node}`}
                    />

                    {/* Expanded Timeline Card */}
                    <article
                      className={`bg-white border border-slate-200/80 border-l-4 ${theme.cardAccent} rounded-xl p-4 sm:p-5 shadow-xs space-y-3`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span
                            className={`inline-flex items-center rounded-md border px-2 py-0.5 font-mono text-xs font-semibold ${theme.ruleBadge}`}
                          >
                            {decision.rule_code}
                          </span>
                          <span
                            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium ${theme.actionBadge}`}
                          >
                            {ACTION_LABELS[decision.action] || decision.action}
                          </span>
                          <span className="text-xs font-semibold text-slate-900">
                            {decision.exercise_title || decision.exercise_id}
                          </span>
                        </div>

                        <div className="flex items-center gap-2 text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap">
                          {decision.policy_version && (
                            <span
                              title={`Policy version ${decision.policy_version}`}
                              className="rounded border border-slate-200/80 bg-slate-50 px-1.5 py-0.5 text-[11px] text-slate-500"
                            >
                              {decision.policy_version}
                            </span>
                          )}
                          <time dateTime={decision.created_at}>
                            {formatTime(decision.created_at)}
                          </time>
                        </div>
                      </div>

                      <p className="text-sm leading-relaxed text-slate-700">
                        {decision.reason}
                      </p>

                      {/* Expanded Evidence Metrics Strip */}
                      {evidenceEntries.length > 0 && (
                        <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-medium text-slate-600 mr-1">
                            Evidence:
                          </span>
                          {evidenceEntries.map(([key, val]) => (
                            <span
                              key={key}
                              className="inline-flex items-center gap-1.5 rounded-md border border-slate-200/80 bg-slate-50 px-2 py-0.5 text-[11px] text-slate-600"
                            >
                              <span className="text-slate-500">
                                {formatEvidenceKey(key)}:
                              </span>
                              <span className="font-mono font-semibold tabular-nums text-slate-800">
                                {formatEvidenceValue(val)}
                              </span>
                            </span>
                          ))}
                        </div>
                      )}
                    </article>
                  </li>
                );
              })}
            </ol>
          )}
          </div>
        </details>
      </main>
    </div>
  );
}
