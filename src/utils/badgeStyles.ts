import { ExerciseKind } from '../types/index.ts';

export interface ExerciseKindMeta {
  label: string;
  isQuiz: boolean;
  classes: string;
}

export function getDifficultyBadgeClasses(level: number): string {
  if (level === 1) {
    return 'bg-emerald-50 text-emerald-700 border-emerald-200/80';
  }
  if (level === 2) {
    return 'bg-sky-50 text-sky-700 border-sky-200/80';
  }
  return 'bg-violet-50 text-violet-700 border-violet-200/80';
}

export function getDifficultyDescriptor(level: number): string {
  if (level === 1) return 'Foundations';
  if (level === 2) return 'Intermediate';
  return 'Applied';
}

export function getExerciseKindMeta(kind: ExerciseKind | string): ExerciseKindMeta {
  if (kind === ExerciseKind.CODE_QUIZ) {
    return {
      label: 'Code Quiz',
      isQuiz: true,
      classes: 'bg-slate-100/90 text-slate-700 border-slate-200/80',
    };
  }
  return {
    label: 'Guided Completion',
    isQuiz: false,
    classes: 'bg-indigo-50/70 text-indigo-700 border-indigo-200/70',
  };
}

export function formatEvidenceKey(key: string): string {
  return String(key)
    .replace(/_/g, ' ')
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

export function formatEvidenceValue(value: unknown): string {
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  if (value === null || value === undefined) return '—';
  return String(value);
}
