import { ExerciseKind } from '../types/index.ts';

export function getExerciseKindLabel(kind: ExerciseKind | string): string {
  return kind === ExerciseKind.CODE_QUIZ ? 'Code quiz' : 'Fill in the code';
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
