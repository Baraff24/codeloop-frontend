import test from 'node:test';
import assert from 'node:assert/strict';
import { createMockBackend } from './mockBackend';
import { reducer } from '../components/AnswerForm';
import { COOLDOWN_MS } from '../types';

function setup() {
  let now = 1700000000000;
  const api = createMockBackend(() => now);
  api.login();
  const { id } = api.createSession('python-basics');
  const items = api.getExercises();
  let counter = 0;
  const send = (i: number, answer: string, key = String(++counter)) =>
    api.submitAttempt({ session_id: id, exercise_id: items[i].id, submission_key: key, answer });
  const hint = (i: number, key = String(++counter)) =>
    api.createTelemetryEvent({ session_id: id, exercise_id: items[i].id, event_key: key });
  function advance(ms = 1500) {
    now += ms;
    return api.events(id);
  }
  return { api, id, items, send, hint, advance };
}
test('Django export is split into 3/3/2 public exercises with preserved indentation', () => {
  const { api, items } = setup();
  assert.equal(items.length, 8);
  assert.deepEqual(
    [1, 2, 3].map((difficulty) => api.getExercises({ difficulty }).length),
    [3, 3, 2],
  );
  assert.match(items[5].code_snippet!, /\n    return a \+ b\n\nprint/);
  for (const e of items)
    for (const k of ['answers', 'hints', 'feedback', 'explanation', 'answer_spec']) assert.ok(!(k in e));
});
test('replays keep the original award and a review across sessions gives zero XP', () => {
  const { items, api, id, send } = setup();
  const a = send(0, 'b', 'one');
  assert.equal(a.xp_awarded, 10);
  assert.equal(send(0, 'b', 'one').event.id, a.event.id);
  assert.throws(() => send(0, 'a', 'one'));
  assert.equal(send(0, 'b').xp_awarded, 0);
  assert.equal(api.closeSession(id).session_xp_earned, 10);
  const session = api.createSession();
  assert.equal(
    api.submitAttempt({
      session_id: session.id,
      exercise_id: items[0].id,
      submission_key: 'new',
      answer: 'b',
    }).xp_awarded,
    0,
  );
});
test('R3 offers without revealing, R1 releases in order including retry and exhaustion', () => {
  const { api, id, send, hint, advance } = setup();
  send(0, 'a');
  send(0, 'c');
  send(0, 'a');
  assert.ok(api.events(id).every((e) => e.decision === null));
  const offer = advance()[2].decision!;
  assert.equal(offer.action, 'OFFER_HINT');
  assert.equal(offer.hint, null);
  assert.equal(hint(0, 'h').id, hint(0, 'h').id);
  hint(0);
  hint(0);
  const events = advance().slice(3);
  assert.deepEqual(
    events.map((e) => e.decision?.hint?.order),
    [1, 2, undefined],
  );
  assert.equal(events[2].decision?.reason_code, 'NO_HINTS_REMAINING');
});
test('R4 needs consent and no level is proposed without a candidate', () => {
  const { api, id, send, advance } = setup();
  send(0, 'b');
  send(1, 'c');
  send(2, 'x');
  advance();
  const s = api.getSession(id);
  assert.equal(s.current_difficulty, 1);
  assert.equal(s.pending_proposal?.rule_code, 'R4');
  assert.equal(api.respond(s.pending_proposal!.id, 'ACCEPT').current_difficulty, 2);
  for (let i = 0; i < 6; i++) send(3, 'b');
  advance();
  assert.ok(!api.getSession(id).pending_proposal);
  advance(COOLDOWN_MS);
  send(3, 'b');
  advance();
  // All level-1 exercises are done, so the learner cannot be moved down.
  assert.equal(api.getSession(id).pending_proposal, null);
  const other = setup();
  for (let i = 0; i < 3; i++) other.send(i, ['b', 'c', 'x'][i]);
  other.advance();
  const p = other.api.getSession(other.id).pending_proposal!;
  assert.equal(other.api.respond(p.id, 'DECLINE').current_difficulty, 1);
  assert.equal(other.api.events(other.id)[2].decision?.response_status, 'DECLINED');
});
test('assisted completion allows explicit continuation and excludes the open exercise', () => {
  const { api, id, items, hint, send, advance } = setup();
  assert.notEqual(api.next(id, items[0].id).exercise?.id, items[0].id);
  hint(0);
  send(0, 'b');
  send(1, 'c');
  send(2, 'x');
  advance();
  assert.ok(!api.getSession(id).pending_proposal);
  assert.equal(api.next(id).reason_code, 'LEVEL_COMPLETE');
  assert.equal(api.chooseLevel(id, 2).current_difficulty, 2);
});
test('the demo delays feedback behind earlier events and closes pending decisions', () => {
  const { api, id, send, advance } = setup();
  api.setLatencyMode('outage');
  send(0, 'b');
  api.setLatencyMode('normal');
  send(1, 'c');
  send(2, 'x');
  assert.ok(advance().every((h) => h.status === 'PENDING'));
  api.closeSession(id);
  assert.equal(api.events(id)[2].decision?.response_status, 'EXPIRED');
  assert.equal(api.getActiveSession(), null);
});
test('retries preserve key, edits clear stale grade, new answers have new keys', () => {
  const old = { answer: 'a', key: 'key' };
  const state = reducer(old, { type: 'error', key: old.key, message: 'timeout' });
  assert.equal(state.key, old.key);
  assert.deepEqual(reducer(state, { type: 'edit', value: 'b', key: 'new' }), { key: 'new', answer: 'b' });
});

test('R2 starts from a selected exercise and only changes level after acceptance', () => {
  let t = 0;
  const api = createMockBackend(() => t);
  const items = api.getExercises();
  const s = api.createSession(items[5].topic, items[5].id);
  for (let i = 0; i < 6; i++)
    api.submitAttempt({ session_id: s.id, exercise_id: items[5].id, answer: 'c', submission_key: String(i) });
  assert.equal(api.getSession(s.id).current_difficulty, 2);
  t += 1600;
  const decision = api.events(s.id).at(-1)!.decision!;
  assert.equal(decision.rule_code, 'R2');
  assert.equal(api.respond(decision.id, 'ACCEPT').current_difficulty, 1);
});
