import {
  ArrowLeft,
  ArrowRight,
  Award,
  CheckCircle2,
  Clock,
  Code2,
  GitBranch,
  Hash,
  Play,
  TrendingUp,
} from '../components/Icons.tsx';
import {
  AdaptationAction,
  type RuleCode,
  type SessionDecisionEntry,
  type SessionRecapData,
} from '../types/index.ts';
import {
  formatEvidenceKey,
  formatEvidenceValue,
} from '../utils/badgeStyles.ts';
import { formatDuration, formatTime } from '../utils/codeFormat.tsx';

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
  recap: SessionRecapData | null;
  cumulativeXp: number;
  onReturnToDashboard: () => void;
  onStartNewSession: () => void;
  onRefreshHistory: () => void;
  isStartingSession: boolean;
}

export default function SessionRecapView({
  recap,
  cumulativeXp,
  onReturnToDashboard,
  onStartNewSession,
  onRefreshHistory,
  isStartingSession,
}: SessionRecapViewProps) {
  if (!recap) return null;

  const {
    session,
    initialDifficulty,
    finalDifficulty,
    attemptsCount,
    completedInSessionCount,
    sessionXpEarned,
    historyStatus,
    decisions,
  } = recap;

  const duration = formatDuration(session?.started_at, session?.ended_at);

  return (
    <div className="min-h-screen bg-app-canvas flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-white/80 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-5xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-6">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="bg-indigo-600 text-white p-1.5 rounded-lg shadow-xs shrink-0">
              <Code2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              CodeLoop
            </span>
          </div>

          <button
            type="button"
            onClick={onReturnToDashboard}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Back to Dashboard</span>
          </button>
        </div>
      </header>

      <main className="flex-1 max-w-5xl w-full mx-auto px-4 sm:px-6 py-8 pb-24 space-y-8">
        {/* Header & Primary CTAs */}
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div className="space-y-1.5">
            <p className="text-xs font-mono text-slate-500">
              Session Closed · {formatTime(session?.started_at)} – {formatTime(session?.ended_at)}
            </p>
            <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-slate-900">
              Session Recap
            </h1>
            <p className="text-sm text-slate-600">
              Review your confirmed progress and the chronological audit timeline of every MAPE-K adaptation decision.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={onReturnToDashboard}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 shadow-xs hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              Return to Dashboard
            </button>
            <button
              type="button"
              onClick={onStartNewSession}
              disabled={isStartingSession}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 active:scale-[0.99] transition-all whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <Play className="w-4 h-4" aria-hidden="true" />
              <span>Start New Session</span>
            </button>
          </div>
        </div>

        {/* Elevated Session Stat Cards */}
        <section
          aria-label="Session statistics"
          className="grid grid-cols-2 lg:grid-cols-5 gap-3.5"
        >
          <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Duration</span>
              <Clock className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            </div>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {duration}
            </p>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Attempts</span>
              <Hash className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            </div>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {attemptsCount}
            </p>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Completed</span>
              <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500" aria-hidden="true" />
            </div>
            <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
              {completedInSessionCount}
            </p>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs space-y-2">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Session XP</span>
              <Award className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
            </div>
            <div>
              <p className="text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {sessionXpEarned === null ? '—' : `+${sessionXpEarned}`}
              </p>
              <p className="mt-0.5 text-[11px] text-slate-500 font-mono tabular-nums">
                Total: {cumulativeXp} XP
              </p>
            </div>
          </div>

          <div className="bg-white border border-slate-200/80 rounded-xl p-4 shadow-xs space-y-2 col-span-2 lg:col-span-1">
            <div className="flex items-center justify-between text-xs font-medium text-slate-500">
              <span>Difficulty</span>
              <TrendingUp className="w-3.5 h-3.5 text-indigo-500" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-1 font-mono text-sm font-semibold text-slate-900 tabular-nums whitespace-nowrap pt-1.5">
              <span className="whitespace-nowrap">Level {initialDifficulty}</span>
              <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" aria-hidden="true" />
              <span className="text-indigo-700 whitespace-nowrap">
                Level {finalDifficulty}
              </span>
            </div>
          </div>
        </section>

        {/* Chronological Explainable Adaptation Log — Expanded Vertical Timeline */}
        <section aria-labelledby="adaptation-log-heading" className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <div className="rounded-lg bg-white border border-slate-200/80 p-1.5 shadow-xs text-indigo-600">
                <GitBranch className="w-4 h-4" aria-hidden="true" />
              </div>
              <div>
                <h2
                  id="adaptation-log-heading"
                  className="text-base font-semibold tracking-tight text-slate-900"
                >
                  Explainable Adaptation Log
                </h2>
                <p className="text-xs text-slate-500">
                  Chronological vertical timeline of every asynchronous rule evaluation (R0–R4) and its recorded evidence.
                </p>
              </div>
            </div>
            <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-white px-2.5 py-0.5 text-xs font-mono tabular-nums text-slate-600 shadow-xs">
              {decisions.length} {decisions.length === 1 ? 'decision' : 'decisions'}
            </span>
          </div>

          {historyStatus && (
            <div className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white p-3 text-sm text-slate-700">
              <p role="status">{historyStatus}</p>
              <button type="button" className="font-medium text-indigo-700" onClick={onRefreshHistory}>
                Refresh history
              </button>
            </div>
          )}

          {decisions.length === 0 && !historyStatus && (
            <div className="bg-white border border-slate-200/80 rounded-xl shadow-xs p-8 text-center text-sm text-slate-500">
              No asynchronous adaptation decisions were processed during this session.
            </div>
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
                          <span className="text-[11px] font-medium text-slate-400 mr-1">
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
        </section>
      </main>
    </div>
  );
}
