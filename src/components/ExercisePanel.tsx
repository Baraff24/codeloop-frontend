import { CheckCircle2, Code2, ListChecks } from './Icons.tsx';
import { ExerciseKind, type Exercise } from '../types/index.ts';
import {
  getDifficultyBadgeClasses,
  getExerciseKindMeta,
} from '../utils/badgeStyles.ts';
import { highlightPythonLine, renderInlineCode } from '../utils/codeFormat.tsx';

export interface ExercisePanelProps {
  exercise: Exercise | null;
  isCompleted: boolean;
}

export default function ExercisePanel({ exercise, isCompleted }: ExercisePanelProps) {
  if (!exercise) return null;

  const kindMeta = getExerciseKindMeta(exercise.kind);
  const KindIcon = kindMeta.isQuiz ? ListChecks : Code2;
  const codeLines = String(exercise.code_snippet || '').split('\n');

  return (
    <section aria-labelledby="exercise-heading" className="space-y-3.5">
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span className="inline-flex items-center rounded-full border border-slate-200/80 bg-slate-50 px-2.5 py-0.5 text-xs font-medium text-slate-700 whitespace-nowrap">
              {exercise.topic}
            </span>
            <span
              className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-medium font-mono tabular-nums whitespace-nowrap ${getDifficultyBadgeClasses(
                exercise.difficulty
              )}`}
            >
              Level {exercise.difficulty}
            </span>
            <span
              className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-0.5 text-xs font-medium whitespace-nowrap ${kindMeta.classes}`}
            >
              <KindIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
              <span>{kindMeta.label}</span>
            </span>
          </div>

          {isCompleted ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-xs font-medium text-emerald-700 whitespace-nowrap">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>Completed · Practice mode (0 new XP)</span>
            </span>
          ) : (
            <span className="inline-flex items-center rounded-full border border-indigo-200/80 bg-indigo-50/80 px-2.5 py-0.5 text-xs font-mono font-semibold tabular-nums text-indigo-700 whitespace-nowrap">
              +{exercise.base_xp} XP on first completion
            </span>
          )}
        </div>

        <h1
          id="exercise-heading"
          className="text-xl sm:text-2xl font-semibold tracking-tight text-slate-900"
        >
          {exercise.title}
        </h1>

        <p className="text-sm sm:text-[15px] leading-relaxed text-slate-700 max-w-2xl whitespace-pre-wrap">
          {renderInlineCode(exercise.prompt)}
        </p>
      </div>

      {/* Sleek Developer IDE Frame for CODE_QUIZ (GUIDED_COMPLETION renders inline inside AnswerForm) */}
      {exercise.kind === ExerciseKind.CODE_QUIZ && exercise.code_snippet && (
        <div className="rounded-xl bg-zinc-950 ring-1 ring-zinc-800 shadow-sm overflow-hidden">
          <div className="flex items-center justify-between px-3.5 py-2 bg-zinc-900/70 border-b border-zinc-800/90">
            <div className="flex items-center gap-3 min-w-0">
              <div className="flex items-center gap-1.5 shrink-0" aria-hidden="true">
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
                <span className="w-2.5 h-2.5 rounded-full bg-zinc-700" />
              </div>
              <span className="rounded-md bg-zinc-800/80 border border-zinc-700/70 px-2 py-0.5 font-mono text-[11px] font-medium text-zinc-200 truncate">
                snippet.py
              </span>
            </div>
            <span className="inline-flex items-center rounded-full bg-zinc-800/90 border border-zinc-700/70 px-2 py-0.5 font-mono text-[11px] text-zinc-300 whitespace-nowrap shrink-0">
              Python 3
            </span>
          </div>
          <pre className="p-3.5 sm:p-4 overflow-x-auto font-mono text-sm leading-6 text-zinc-100">
            <code>
              {codeLines.map((line, index) => (
                <div key={index} className="flex">
                  <span
                    aria-hidden="true"
                    className="select-none w-8 pr-4 text-right text-zinc-600 tabular-nums shrink-0"
                  >
                    {index + 1}
                  </span>
                  <span className="flex-1 whitespace-pre">{highlightPythonLine(line)}</span>
                </div>
              ))}
            </code>
          </pre>
        </div>
      )}
    </section>
  );
}
