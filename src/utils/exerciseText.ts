/** Pure display helpers for exercises. A prompt is: instruction, blank line, code. */
export function splitPrompt(prompt: string): { instruction: string; code: string | null } {
  const text = prompt.replace(/\r\n/g, '\n');
  const gap = /\n[ \t]*\n/.exec(text);
  const code = gap ? text.slice(gap.index + gap[0].length).replace(/^(?:[ \t]*\n)+/, '').trimEnd() : '';
  return gap && code
    ? { instruction: text.slice(0, gap.index).trim(), code }
    : { instruction: text.trim(), code: null };
}

/** True when the code has exactly one `___` to fill in. */
export function hasSingleBlank(code: string | null): boolean {
  return code?.split('___').length === 2;
}

/** 'python-basics' -> 'Python basics'; names that are not slugs stay as they are. */
export function topicLabel(topic: string): string {
  if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(topic)) return topic;
  const words = topic.replace(/-/g, ' ');
  return words.charAt(0).toUpperCase() + words.slice(1);
}

export function cleanTitle(title: string): string {
  return title.replace(/^\d+\.\s+/, '');
}

/** The next unsolved exercise after the current one (wrapping), same level first. */
export function nextUnsolved<T extends { id: string; difficulty: number }>(
  exercises: T[],
  currentId: string | undefined,
  solved: ReadonlySet<string>
): T | null {
  const index = exercises.findIndex(({ id }) => id === currentId);
  const candidates = [...exercises.slice(index + 1), ...exercises.slice(0, Math.max(index, 0))]
    .filter(({ id }) => !solved.has(id));
  const level = exercises[index]?.difficulty;
  return candidates.find(({ difficulty }) => difficulty === level) ?? candidates[0] ?? null;
}
