import assert from 'node:assert/strict';
import test from 'node:test';
import { recapLists } from './recap.ts';

const result = (exercise_id: string, correct: boolean) => ({ exercise_id, correct });

test('solved and to try again are listed once, in the order first attempted', () => {
  assert.deepEqual(
    recapLists([result('b', false), result('a', false), result('c', false), result('a', true), result('a', true), result('b', false)], new Set()),
    { solved: ['a'], retry: ['b', 'c'] },
  );
});

test('an exercise completed earlier and answered wrong now is not to try again', () => {
  assert.deepEqual(recapLists([result('old', false)], new Set(['old'])), { solved: [], retry: [] });
});

test('no attempts give empty lists', () => {
  assert.deepEqual(recapLists([], new Set(['old'])), { solved: [], retry: [] });
});
