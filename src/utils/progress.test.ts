import assert from 'node:assert/strict';
import test from 'node:test';
import type { Exercise } from '../types';
import { tally } from './progress';

test('tally counts solved exercises per group and leaves out those without a key', () => {
  const items = [
    { id: 'a', difficulty: 1, skill: 'lists' },
    { id: 'b', difficulty: 1, skill: '' },
    { id: 'c', difficulty: 2, skill: 'lists' },
  ] as Exercise[];
  const done = new Set(['a', 'b', 'archived']);
  assert.deepEqual(
    tally(items, done, (e) => e.difficulty),
    [
      { name: 1, solved: 2, total: 2 },
      { name: 2, solved: 0, total: 1 },
    ],
  );
  assert.deepEqual(
    tally(items, done, (e) => e.skill),
    [{ name: 'lists', solved: 1, total: 2 }],
  );
});
