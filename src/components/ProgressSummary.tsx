import { Award, CheckCircle2, Layers } from './Icons.tsx';
import {
  getDifficultyBadgeClasses,
  getDifficultyDescriptor,
} from '../utils/badgeStyles.ts';

export interface ProgressSummaryProps {
  totalXp?: number;
  completedCount?: number;
  totalExercises?: number;
  targetDifficulty?: number;
}

export default function ProgressSummary({
  totalXp = 0,
  completedCount = 0,
  totalExercises = 0,
  targetDifficulty,
}: ProgressSummaryProps) {
  const completionPercent =
    totalExercises > 0 ? Math.round((completedCount / totalExercises) * 100) : 0;

  return (
    <section
      aria-label="Learning progress summary"
      className="grid grid-cols-1 sm:grid-cols-3 gap-4"
    >
      {/* Card 1: Confirmed Total XP */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Confirmed Total XP</p>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
                {totalXp}
              </span>
              <span className="text-xs font-semibold text-indigo-600 font-mono">XP</span>
            </div>
          </div>
          <div className="rounded-xl bg-indigo-50 border border-indigo-100 p-2.5 text-indigo-600 shrink-0">
            <Award className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Awarded once per distinct exercise on first completion
        </p>
      </div>

      {/* Card 2: Exercises Completed */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Exercises Completed</p>
            <div className="mt-2 flex items-baseline gap-1.5">
              <span className="text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
                {completedCount}
              </span>
              <span className="text-sm text-slate-400 font-mono tabular-nums">
                / {totalExercises}
              </span>
            </div>
          </div>
          <div className="rounded-xl bg-emerald-50 border border-emerald-100 p-2.5 text-emerald-600 shrink-0">
            <CheckCircle2 className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="text-slate-500">Catalogue mastery</span>
            <span className="font-mono font-medium tabular-nums text-slate-700">
              {completionPercent}%
            </span>
          </div>
          <div
            className="h-2 w-full rounded-full bg-slate-100 overflow-hidden"
            role="progressbar"
            aria-valuenow={completedCount}
            aria-valuemin={0}
            aria-valuemax={totalExercises}
            aria-label="Completed exercises progress"
          >
            <div
              className="h-full rounded-full bg-gradient-to-r from-indigo-600 to-emerald-500 transition-all duration-300"
              style={{ width: `${completionPercent}%` }}
            />
          </div>
        </div>
      </div>

      {/* Card 3: Target Difficulty */}
      <div className="bg-white border border-slate-200/80 rounded-xl p-5 shadow-xs flex flex-col justify-between gap-3">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500">Target Difficulty</p>
            {targetDifficulty ? (
              <div className="mt-2 flex items-center gap-2.5">
                <span className="text-3xl font-semibold tracking-tight text-slate-900 font-mono tabular-nums">
                  L{targetDifficulty}
                </span>
                <span
                  className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${getDifficultyBadgeClasses(
                    targetDifficulty
                  )}`}
                >
                  Level {targetDifficulty} · {getDifficultyDescriptor(targetDifficulty)}
                </span>
              </div>
            ) : (
              <p className="mt-2 text-sm text-slate-600">Available in a practice session</p>
            )}
          </div>
          <div className="rounded-xl bg-slate-100 border border-slate-200/70 p-2.5 text-indigo-600 shrink-0">
            <Layers className="w-5 h-5" aria-hidden="true" />
          </div>
        </div>
        <p className="text-xs text-slate-500">
          Adapts between Level 1 and Level 3 for next recommendations
        </p>
      </div>
    </section>
  );
}
