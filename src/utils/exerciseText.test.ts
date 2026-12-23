import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanTitle, hasSingleBlank, nextUnsolved, splitPrompt, topicLabel } from './exerciseText.ts';

test('a prompt splits at the first blank line, keeping blank lines inside the code', () => {
  assert.deepEqual(splitPrompt('Fill it.\n\ndef f():\n    pass\n\nf(___)\n'), {
    instruction: 'Fill it.',
    code: 'def f():\n    pass\n\nf(___)',
  });
  assert.deepEqual(splitPrompt('Read.\r\n\r\n    x = 1\r\ny = 2'), { instruction: 'Read.', code: '    x = 1\ny = 2' });
});

test('a prompt without a blank line or without code is plain text', () => {
  assert.deepEqual(splitPrompt('Just a question?\nSecond line.'), { instruction: 'Just a question?\nSecond line.', code: null });
  assert.deepEqual(splitPrompt('Question\n\n  \n'), { instruction: 'Question', code: null });
});

test('only exactly one blank gets an inline input', () => {
  assert.equal(hasSingleBlank('x = ___'), true);
  assert.equal(hasSingleBlank('def __init__(self): pass'), false);
  assert.equal(hasSingleBlank('___ = ___'), false);
  assert.equal(hasSingleBlank(null), false);
});

test('topic slugs become labels and normal names are left alone', () => {
  assert.equal(topicLabel('python-basics'), 'Python basics');
  assert.equal(topicLabel('Loops & Ranges'), 'Loops & Ranges');
});

test('a leading number is dropped from titles', () => {
  assert.equal(cleanTitle('03. Slicing a string'), 'Slicing a string');
  assert.equal(cleanTitle('3.14 and floats'), '3.14 and floats');
});

test('skip picks the next unsolved exercise, same level first, wrapping', () => {
  const list = [
    { id: 'a', difficulty: 1 },
    { id: 'b', difficulty: 2 },
    { id: 'c', difficulty: 1 },
    { id: 'd', difficulty: 2 },
  ];
  assert.equal(nextUnsolved(list, 'b', new Set())?.id, 'd');
  assert.equal(nextUnsolved(list, 'd', new Set())?.id, 'b');
  assert.equal(nextUnsolved(list, 'b', new Set(['d']))?.id, 'c');
  assert.equal(nextUnsolved(list, 'a', new Set(['b', 'c', 'd'])), null);
  assert.equal(nextUnsolved(list, undefined, new Set(['a']))?.id, 'b');
});
