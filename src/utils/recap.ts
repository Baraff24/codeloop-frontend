export interface ExerciseResult {
  exercise_id: string;
  correct: boolean;
}

/**
 * Exercise ids for the recap, in the order first attempted. "Retry" leaves out what was solved
 * in this session or is already completed from an earlier one.
 */
export function recapLists(results: ExerciseResult[], completed: ReadonlySet<string>) {
  const solved = new Set(results.filter(({ correct }) => correct).map(({ exercise_id }) => exercise_id));
  const attempted = [...new Set(results.map(({ exercise_id }) => exercise_id))];
  return {
    solved: attempted.filter((id) => solved.has(id)),
    retry: attempted.filter((id) => !solved.has(id) && !completed.has(id)),
  };
}
