import type { Exercise } from '../types';

/** Solved and total exercises per group, in catalogue order. Exercises without a key are left out. */
export function tally<K>(items: Exercise[], done: Set<string>, key: (e: Exercise) => K | undefined) {
  const groups = new Map<K, { solved: number; total: number }>();
  for (const e of items) {
    const k = key(e);
    if (!k) continue;
    const { solved, total } = groups.get(k) ?? { solved: 0, total: 0 };
    groups.set(k, { solved: solved + Number(done.has(e.id)), total: total + 1 });
  }
  return [...groups].map(([name, count]) => ({ name, ...count }));
}
