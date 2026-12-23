import test from 'node:test';
import assert from 'node:assert/strict';
import {
  AdaptationAction,
  AttemptOutcome,
  COOLDOWN_MS,
  EventKind,
  EventStatus,
  ExerciseKind,
  MockApiError,
  createMockBackend,
} from './mockBackend.ts';

function setupAuthenticatedBackend(startTime = 1_700_000_000_000) {
  let currentTime = startTime;
  const backend = createMockBackend({ now: () => currentTime });
  backend.login({ username: 'student_demo', password: 'secret' });
  const advanceTime = (ms: number) => {
    currentTime += ms;
  };
  return { backend, advanceTime };
}

test('public exercise endpoints return 9 exercises (3 per level) and never expose answer_spec or hints', () => {
  const { backend } = setupAuthenticatedBackend();
  const all = backend.getExercises();

  assert.equal(all.length, 9);
  for (const level of [1, 2, 3]) {
    const atLevel = backend.getExercises({ difficulty: String(level) });
    assert.equal(atLevel.length, 3);
    const kinds = new Set(atLevel.map((e) => e.kind));
    assert.equal(kinds.has(ExerciseKind.CODE_QUIZ), true);
    assert.equal(kinds.has(ExerciseKind.GUIDED_COMPLETION), true);
  }

  for (const ex of all) {
    assert.equal('answer_spec' in ex, false);
    assert.equal('hints' in ex, false);
    const detail = backend.getExercise(ex.id);
    assert.equal('answer_spec' in detail, false);
    assert.equal('hints' in detail, false);
  }
});

test('public exercises use the Django format: code inside the prompt, one blank when guided', () => {
  const { backend } = setupAuthenticatedBackend();

  for (const ex of backend.getExercises()) {
    assert.equal('code_snippet' in ex, false);
    assert.equal('slots' in ex, false);
    assert.match(ex.prompt, /^.+\n\n[\s\S]+$/);
    const blanks = ex.prompt.split('___').length - 1;
    assert.equal(blanks, ex.kind === ExerciseKind.GUIDED_COMPLETION ? 1 : 0, ex.id);
  }
});

test('guided answers are graded right or wrong, and a blank answer is rejected', () => {
  const { backend } = setupAuthenticatedBackend();
  const session = backend.createSession();
  const submit = (answer: string, key: string, exercise_id = 'ex-l1-lists-middle-slice') =>
    backend.submitAttempt({ session_id: session.id, exercise_id, submission_key: key, answer });

  assert.equal(submit('3', 'wrong').attempt.outcome, AttemptOutcome.INCORRECT);
  assert.equal(submit('5', 'too-far').attempt.outcome, AttemptOutcome.INCORRECT);
  assert.equal(submit(' -1 ', 'negative').attempt.outcome, AttemptOutcome.CORRECT);
  assert.equal(submit('4', 'positive').attempt.outcome, AttemptOutcome.CORRECT);
  for (const [exerciseId, answer] of [
    ['ex-l2-loops-even-sum', 'n%2==0'],
    ['ex-l2-funcs-recursive-count', 'lst[1:]'],
    ['ex-l3-lists-mutable-default', 'None'],
  ]) {
    assert.equal(submit(answer, exerciseId, exerciseId).attempt.outcome, AttemptOutcome.CORRECT);
  }
  assert.throws(
    () => submit('  ', 'blank'),
    (err: unknown) => err instanceof MockApiError && err.status === 400
  );
});

test('deterministic grading awards XP once per distinct exercise and 0 XP on practice re-completion', () => {
  const { backend } = setupAuthenticatedBackend();
  const session = backend.createSession();

  // First completion of CODE_QUIZ
  const res1 = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-loops-boundary',
    submission_key: 'sub-1',
    answer: 'a',
  });
  assert.equal(res1.attempt.outcome, AttemptOutcome.CORRECT);
  assert.equal(res1.first_completion, true);
  assert.equal(res1.xp_awarded, 50);
  assert.equal(res1.total_xp, 50);

  // Re-practice completion awards 0 XP
  const res2 = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-loops-boundary',
    submission_key: 'sub-2',
    answer: 'a',
  });
  assert.equal(res2.attempt.outcome, AttemptOutcome.CORRECT);
  assert.equal(res2.first_completion, false);
  assert.equal(res2.xp_awarded, 0);
  assert.equal(res2.total_xp, 50);

  // First completion of GUIDED_COMPLETION
  const res3 = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-lists-middle-slice',
    submission_key: 'sub-3',
    answer: '4',
  });
  assert.equal(res3.attempt.outcome, AttemptOutcome.CORRECT);
  assert.equal(res3.first_completion, true);
  assert.equal(res3.xp_awarded, 50);
  assert.equal(res3.total_xp, 100);
});

test('submission_key idempotency replays identical requests and returns 409 on payload mismatch', () => {
  const { backend } = setupAuthenticatedBackend();
  const session = backend.createSession();

  const first = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-loops-boundary',
    submission_key: 'same-key-1',
    answer: 'a',
  });

  const replay = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-loops-boundary',
    submission_key: 'same-key-1',
    answer: 'a',
  });

  assert.equal(replay.attempt.id, first.attempt.id);
  assert.equal(replay.event.id, first.event.id);
  assert.equal(replay.total_xp, 50);

  assert.throws(
    () =>
      backend.submitAttempt({
        session_id: session.id,
        exercise_id: 'ex-l1-loops-boundary',
        submission_key: 'same-key-1',
        answer: 'b',
      }),
    (err: unknown) => err instanceof MockApiError && err.status === 409
  );
});

test('Rule R1 releases progressive hints on HINT_REQUESTED and returns NO_CHANGE when exhausted', () => {
  const { backend, advanceTime } = setupAuthenticatedBackend();
  const session = backend.createSession();
  const exId = 'ex-l1-funcs-default-return'; // has 2 hints

  const ev1 = backend.createTelemetryEvent({
    session_id: session.id,
    exercise_id: exId,
    event_key: 'hint-req-1',
    kind: EventKind.HINT_REQUESTED,
    payload: {},
  });
  assert.equal(ev1.status, EventStatus.PENDING);

  // Before worker latency elapses, event stays PENDING
  advanceTime(500);
  assert.equal(backend.getTelemetryEvent(ev1.id).status, EventStatus.PENDING);

  // After worker latency (1200ms), event is PROCESSED with R1 Hint 1
  advanceTime(800);
  const res1 = backend.getTelemetryEvent(ev1.id);
  assert.equal(res1.status, EventStatus.PROCESSED);
  assert.ok(res1.decision);
  assert.equal(res1.decision.rule_code, 'R1');
  assert.equal(res1.decision.action, AdaptationAction.SHOW_HINT);
  assert.ok(res1.decision.hint);
  assert.equal(res1.decision.hint.order, 1);

  // Request Hint 2
  const ev2 = backend.createTelemetryEvent({
    session_id: session.id,
    exercise_id: exId,
    event_key: 'hint-req-2',
    kind: EventKind.HINT_REQUESTED,
    payload: {},
  });
  advanceTime(1300);
  const res2 = backend.getTelemetryEvent(ev2.id);
  assert.ok(res2.decision);
  assert.equal(res2.decision.rule_code, 'R1');
  assert.equal(res2.decision.action, AdaptationAction.SHOW_HINT);
  assert.ok(res2.decision.hint);
  assert.equal(res2.decision.hint.order, 2);

  // Request Hint 3 (exhausted -> NO_CHANGE)
  const ev3 = backend.createTelemetryEvent({
    session_id: session.id,
    exercise_id: exId,
    event_key: 'hint-req-3',
    kind: EventKind.HINT_REQUESTED,
    payload: {},
  });
  advanceTime(1300);
  const res3 = backend.getTelemetryEvent(ev3.id);
  assert.ok(res3.decision);
  assert.equal(res3.decision.rule_code, 'R1');
  assert.equal(res3.decision.action, AdaptationAction.NO_CHANGE);
  assert.equal(res3.decision.hint, null);
  assert.equal(
    res3.decision.reason,
    'All prepared hints for this exercise have already been released.'
  );
});

test('Rule R3 unlocks a hint after 3 consecutive incorrect attempts and resets counter', () => {
  const { backend, advanceTime } = setupAuthenticatedBackend();
  const session = backend.createSession();
  const exId = 'ex-l1-loops-boundary';

  for (let i = 1; i <= 2; i += 1) {
    const res = backend.submitAttempt({
      session_id: session.id,
      exercise_id: exId,
      submission_key: `wrong-${i}`,
      answer: 'b',
    });
    advanceTime(1300);
    const polled = backend.getTelemetryEvent(res.event.id);
    assert.ok(polled.decision);
    assert.equal(polled.decision.rule_code, 'R0');
    assert.equal(polled.decision.action, AdaptationAction.NO_CHANGE);
  }

  // 3rd consecutive incorrect attempt triggers R3 SHOW_HINT
  const third = backend.submitAttempt({
    session_id: session.id,
    exercise_id: exId,
    submission_key: 'wrong-3',
    answer: 'b',
  });
  advanceTime(1300);
  const thirdPolled = backend.getTelemetryEvent(third.event.id);
  assert.ok(thirdPolled.decision);
  assert.equal(thirdPolled.decision.rule_code, 'R3');
  assert.equal(thirdPolled.decision.action, AdaptationAction.SHOW_HINT);
  assert.ok(thirdPolled.decision.hint);
  assert.equal(thirdPolled.decision.hint.order, 1);
  assert.equal(
    thirdPolled.decision.reason,
    'Hint unlocked after 3 consecutive incorrect attempts on this exercise.'
  );
});

test('Rule R4 raises target difficulty after 3 clean first-attempt completions and respects 120s cooldown; Rule R2 lowers after 6 errors', () => {
  const { backend, advanceTime } = setupAuthenticatedBackend();
  const session = backend.createSession();

  const level1Solutions = [
    { id: 'ex-l1-loops-boundary', answer: 'a' },
    { id: 'ex-l1-lists-middle-slice', answer: '4' },
    { id: 'ex-l1-funcs-default-return', answer: 'b' },
  ];

  let lastPolled: ReturnType<typeof backend.getTelemetryEvent> | null = null;
  for (let idx = 0; idx < level1Solutions.length; idx += 1) {
    const item = level1Solutions[idx];
    const res = backend.submitAttempt({
      session_id: session.id,
      exercise_id: item.id,
      submission_key: `clean-l1-${idx}`,
      answer: item.answer,
    });
    advanceTime(1300);
    lastPolled = backend.getTelemetryEvent(res.event.id);
  }

  // R4 triggered: Level 1 -> Level 2
  assert.ok(lastPolled);
  assert.equal(lastPolled.decision?.rule_code, 'R4');
  assert.equal(lastPolled.decision?.action, AdaptationAction.RAISE_DIFFICULTY);
  assert.equal(lastPolled.decision?.previous_difficulty, 1);
  assert.equal(lastPolled.decision?.new_difficulty, 2);

  // Now submit 6 consecutive incorrect attempts on a Level 2 exercise while cooldown is STILL ACTIVE
  for (let i = 1; i <= 6; i += 1) {
    const res = backend.submitAttempt({
      session_id: session.id,
      exercise_id: 'ex-l2-lists-aliasing',
      submission_key: `l2-err-cd-${i}`,
      answer: 'a',
    });
    advanceTime(1300);
    lastPolled = backend.getTelemetryEvent(res.event.id);
  }
  // Should NOT lower difficulty during cooldown (should still be Level 2)
  assert.ok(lastPolled);
  assert.notEqual(lastPolled.decision?.action, AdaptationAction.LOWER_DIFFICULTY);
  assert.equal(lastPolled.decision?.new_difficulty, 2);

  // Fast-forward cooldown (or advance 120s) and submit 1 more incorrect attempt -> R2 triggers!
  advanceTime(COOLDOWN_MS);
  const seventh = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l2-lists-aliasing',
    submission_key: 'l2-err-after-cd',
    answer: 'a',
  });
  advanceTime(1300);
  const seventhPolled = backend.getTelemetryEvent(seventh.event.id);
  assert.ok(seventhPolled.decision);
  assert.equal(seventhPolled.decision.rule_code, 'R2');
  assert.equal(seventhPolled.decision.action, AdaptationAction.LOWER_DIFFICULTY);
  assert.equal(seventhPolled.decision.previous_difficulty, 2);
  assert.equal(seventhPolled.decision.new_difficulty, 1);
});

test('closeSession finalizes all remaining pending events and returns complete authoritative decisions ordered by sequence_number', () => {
  const { backend, advanceTime } = setupAuthenticatedBackend();
  const session = backend.createSession();

  // Rapid-fire 4 attempts across exercises + 1 hint request without waiting for 1200ms worker delay
  const a1 = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-loops-boundary',
    submission_key: 'rapid-1',
    answer: 'b', // incorrect #1
  });
  advanceTime(100);
  const a2 = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-loops-boundary',
    submission_key: 'rapid-2',
    answer: 'b', // incorrect #2
  });
  advanceTime(100);
  const a3 = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-loops-boundary',
    submission_key: 'rapid-3',
    answer: 'b', // incorrect #3 -> should trigger R3
  });
  advanceTime(100);
  const h1 = backend.createTelemetryEvent({
    session_id: session.id,
    exercise_id: 'ex-l1-lists-middle-slice',
    event_key: 'rapid-hint-1',
    kind: EventKind.HINT_REQUESTED,
    payload: {},
  });
  advanceTime(100);
  const a4 = backend.submitAttempt({
    session_id: session.id,
    exercise_id: 'ex-l1-funcs-default-return',
    submission_key: 'rapid-4',
    answer: 'b', // correct
  });

  // Verify events are still PENDING before closeSession (only 400ms total elapsed)
  assert.equal(backend.getTelemetryEvent(a1.event.id).status, EventStatus.PENDING);
  assert.equal(backend.getTelemetryEvent(a4.event.id).status, EventStatus.PENDING);

  // Close session immediately
  const closed = backend.closeSession(session.id);

  assert.equal(closed.status, 'CLOSED');
  assert.equal(Array.isArray(closed.decisions), true);
  assert.equal(closed.decisions.length, 5);

  // Verify strict ascending sequence_number and complete 1:1 event audit trail
  const expectedEventIds = [a1.event.id, a2.event.id, a3.event.id, h1.id, a4.event.id];
  for (let index = 0; index < closed.decisions.length; index += 1) {
    const entry = closed.decisions[index];
    assert.equal(entry.sequence_number, index + 1);
    assert.equal(entry.event_id, expectedEventIds[index]);
    assert.ok(entry.exercise_id);
    assert.ok(entry.exercise_title);
    assert.ok(entry.decision);
    assert.equal(entry.decision.policy_version, 'v1.0');
  }

  // Verify evidence counters progressed continuously without gaps (1 -> 2 -> 3 triggers R3)
  assert.equal(closed.decisions[0].decision.rule_code, 'R0');
  assert.equal(closed.decisions[0].decision.evidence?.consecutive_errors_since_hint, 1);
  assert.equal(closed.decisions[1].decision.rule_code, 'R0');
  assert.equal(closed.decisions[1].decision.evidence?.consecutive_errors_since_hint, 2);
  assert.equal(closed.decisions[2].decision.rule_code, 'R3');
  assert.equal(closed.decisions[2].decision.action, AdaptationAction.SHOW_HINT);
  assert.equal(closed.decisions[2].decision.evidence?.consecutive_errors, 3);
  assert.equal(closed.decisions[3].decision.rule_code, 'R1');
  assert.equal(closed.decisions[3].decision.action, AdaptationAction.SHOW_HINT);
  assert.equal(closed.decisions[4].decision.rule_code, 'R0');
  assert.equal(closed.decisions[4].decision.action, AdaptationAction.NO_CHANGE);

  // All events are now marked PROCESSED in the backend store
  for (const id of expectedEventIds) {
    assert.equal(backend.getTelemetryEvent(id).status, EventStatus.PROCESSED);
  }
});

test('the explanation comes only with a correct answer', () => {
  const { backend } = setupAuthenticatedBackend();
  const session = backend.createSession();
  const submit = (exercise_id: string, answer: string) => backend.submitAttempt(
    { session_id: session.id, exercise_id, submission_key: `${exercise_id}-${answer}`, answer },
  ).attempt;

  // [exercise, wrong answer, right answer]
  const cases = [
    ['ex-l1-loops-boundary', 'b', 'a'],
    ['ex-l1-lists-middle-slice', '3', '4'],
    ['ex-l1-funcs-default-return', 'a', 'b'],
    ['ex-l2-loops-even-sum', 'n', 'n % 2 == 0'],
    ['ex-l2-lists-aliasing', 'a', 'b'],
    ['ex-l2-funcs-recursive-count', 'lst', 'lst[1:]'],
    ['ex-l3-loops-reverse-step', 'b', 'a'],
    ['ex-l3-lists-mutable-default', '[]', 'None'],
    ['ex-l3-funcs-recursive-trace', 'a', 'b'],
  ];
  assert.deepEqual(cases.map(([id]) => id).sort(), backend.getExercises().map(({ id }) => id).sort());

  for (const [id, wrong, right] of cases) {
    assert.equal(submit(id, wrong).explanation, '', id);
    const attempt = submit(id, right);
    assert.equal(attempt.outcome, AttemptOutcome.CORRECT, id);
    assert.ok(attempt.explanation, id);
    assert.notEqual(attempt.explanation, attempt.feedback, id);
  }
});
