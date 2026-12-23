import { useEffect, useRef } from 'react';
import type { Exercise } from '../types/index.ts';
import { renderInlineCode } from '../utils/codeFormat.tsx';
import { splitPrompt, topicLabel } from '../utils/exerciseText.ts';

export interface ExercisePanelProps {
  exercise: Exercise;
  isCompleted: boolean;
}

export default function ExercisePanel({ exercise, isCompleted }: ExercisePanelProps) {
  const title = useRef<HTMLHeadingElement>(null);
  useEffect(() => { title.current?.focus(); }, [exercise.id]);

  return (
    <section aria-labelledby="exercise-heading" className="space-y-3">
      <div>
        <p className="text-sm text-slate-600">
          {topicLabel(exercise.topic)} · Level {exercise.difficulty} · {isCompleted ? 'Solved' : `${exercise.base_xp} XP`}
        </p>
        <h1
          ref={title}
          id="exercise-heading"
          tabIndex={-1}
          className="scroll-mt-20 rounded text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 break-words focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
        >
          {exercise.title}
        </h1>
      </div>
      <p className="text-[15px] leading-relaxed text-slate-700 whitespace-pre-wrap break-words">
        {renderInlineCode(splitPrompt(exercise.prompt).instruction)}
      </p>
    </section>
  );
}
