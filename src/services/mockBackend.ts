import {
  AdaptationAction,
  AttemptOutcome,
  COOLDOWN_MS,
  EventKind,
  EventSource,
  EventStatus,
  ExerciseKind,
  LATENCY_MODES,
  POLICY_VERSION,
  SessionStatus,
  type AdaptationDecision,
  type ApiErrorPayload,
  type AttemptAnswer,
  type AuthResponse,
  type AuthoritativeDecisionRecord,
  type ClosedSessionResponse,
  type CreateTelemetryEventRequest,
  type Exercise,
  type ExerciseOption,
  type ExerciseQueryParams,
  type ExerciseSlot,
  type Hint,
  type LatencyModeKey,
  type LearningEventDetail,
  type LearningEventSummary,
  type LoginCredentials,
  type LogoutResponse,
  type ProgressEntry,
  type ProgressResponse,
  type Session,
  type SimulationSnapshot,
  type StudentProfile,
  type SubmitAttemptRequest,
  type SubmitAttemptResponse,
  type User,
} from '../types/index.ts';

export {
  ExerciseKind,
  SessionStatus,
  AttemptOutcome,
  EventKind,
  EventSource,
  EventStatus,
  AdaptationAction,
  POLICY_VERSION,
  COOLDOWN_MS,
  LATENCY_MODES,
};

export class MockApiError extends Error {
  status: number;
  data: ApiErrorPayload | null;

  constructor(status: number, message: string, data: ApiErrorPayload | null = null) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.data = data;
  }
}

interface CodeQuizAnswerSpec {
  correct_option_id: string;
  correct_feedback: string;
  incorrect_feedback: Record<string, string>;
}

interface GuidedCompletionAnswerSpec {
  accepted_slots: Record<string, string[]>;
  correct_feedback: string;
  incorrect_feedback: string;
}

interface SeededExerciseBase {
  id: string;
  title: string;
  topic: string;
  difficulty: number;
  prompt: string;
  code_snippet: string;
  base_xp: number;
  is_active: boolean;
  hints: Hint[];
}

interface CodeQuizSeededExercise extends SeededExerciseBase {
  kind: typeof ExerciseKind.CODE_QUIZ;
  options: ExerciseOption[];
  slots: null;
  answer_spec: CodeQuizAnswerSpec;
}

interface GuidedCompletionSeededExercise extends SeededExerciseBase {
  kind: typeof ExerciseKind.GUIDED_COMPLETION;
  options: null;
  slots: ExerciseSlot[];
  answer_spec: GuidedCompletionAnswerSpec;
}

type SeededExercise = CodeQuizSeededExercise | GuidedCompletionSeededExercise;

interface MockSession extends Session {
  sequence_counter: number;
  last_difficulty_change_at: number | null;
  releasedHintsByExercise: Map<string, string[]>;
  consecutiveIncorrectSinceDiffChange: Map<string, number>;
  consecutiveIncorrectSinceHint: Map<string, number>;
  cleanStreakExerciseIds: Set<string>;
  taintedExercisesInEpoch: Set<string>;
  decisions: AuthoritativeDecisionRecord[];
}

interface MockLearningEvent extends LearningEventDetail {
  ready_at: number;
}

interface StoredAttemptRecord {
  signature: string;
  response: SubmitAttemptResponse;
}

interface StoredEventRecord {
  signature: string;
  event: MockLearningEvent;
}

interface MockBackendState {
  authenticated: boolean;
  user: User;
  profile: StudentProfile;
  latencyMode: LatencyModeKey;
  totalXp: number;
  completedExerciseIds: Set<string>;
  progress: ProgressEntry[];
  sessions: Map<string, MockSession>;
  attemptsByKey: Map<string, StoredAttemptRecord>;
  eventsByKey: Map<string, StoredEventRecord>;
  eventsById: Map<string, MockLearningEvent>;
  latestEventId: string | null;
  latestDecision: AdaptationDecision | null;
}

export interface CreateMockBackendOptions {
  now?: () => number;
  initialLatencyMode?: LatencyModeKey;
}

export interface MockBackend {
  login: (credentials: LoginCredentials) => AuthResponse;
  logout: () => LogoutResponse;
  getMe: () => AuthResponse;
  getProgress: () => ProgressResponse;
  getExercises: (params?: ExerciseQueryParams) => Exercise[];
  getExercise: (id: string) => Exercise;
  createSession: () => Session;
  closeSession: (sessionId: string) => ClosedSessionResponse;
  submitAttempt: (payload: SubmitAttemptRequest) => SubmitAttemptResponse;
  createTelemetryEvent: (payload: CreateTelemetryEventRequest) => LearningEventSummary;
  getTelemetryEvent: (eventId: string) => LearningEventDetail;
  setLatencyMode: (mode: LatencyModeKey) => LatencyModeKey;
  fastForwardCooldown: (sessionId?: string | null) => boolean;
  getSimulationSnapshot: (activeSessionId?: string | null) => SimulationSnapshot;
}

let uuidCounter = 0;
function makeId(prefix = 'id'): string {
  uuidCounter += 1;
  const rand = Math.random().toString(16).slice(2, 10);
  const ts = Date.now().toString(16);
  return `${prefix}-${ts}-${uuidCounter.toString(16)}-${rand}`;
}

function normalizeSlotValue(val: unknown): string {
  return String(val ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\s*\(\s*/g, '(')
    .replace(/\s*\)\s*/g, ')')
    .replace(/\s*\[\s*/g, '[')
    .replace(/\s*\]\s*/g, ']')
    .replace(/\s*:\s*/g, ':')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s*==\s*/g, ' == ')
    .replace(/\s*!=\s*/g, ' != ')
    .replace(/\s*%\s*/g, ' % ');
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value) ?? 'undefined';
  }
  if (Array.isArray(value)) {
    return `[${value.map(stableStringify).join(',')}]`;
  }
  if (isPlainObject(value)) {
    const keys = Object.keys(value).sort();
    return `{${keys.map((k) => `${JSON.stringify(k)}:${stableStringify(value[k])}`).join(',')}}`;
  }
  return JSON.stringify(value) ?? 'null';
}

/**
 * Authoritative seeded exercise bank (9 exercises: 3 per difficulty level 1, 2, 3).
 * `answer_spec` and `hints` are strictly server-side and NEVER returned by public endpoints.
 */
const SEEDED_EXERCISES: SeededExercise[] = [
  // ======================== LEVEL 1 (base_xp: 50) ========================
  {
    id: 'ex-l1-loops-boundary',
    title: 'Loop Boundary Check',
    topic: 'Loops & Ranges',
    kind: ExerciseKind.CODE_QUIZ,
    difficulty: 1,
    prompt: 'What does the following Python snippet print?',
    code_snippet: "for i in range(1, 4):\n    print(i, end=' ')",
    options: [
      { id: 'a', label: '1 2 3' },
      { id: 'b', label: '1 2 3 4' },
      { id: 'c', label: '0 1 2 3' },
      { id: 'd', label: '1 2' },
    ],
    slots: null,
    base_xp: 50,
    is_active: true,
    answer_spec: {
      correct_option_id: 'a',
      correct_feedback:
        'Correct. `range(1, 4)` starts at `1` and stops before `4`, yielding `1`, `2`, and `3`.',
      incorrect_feedback: {
        b: 'Check the upper bound of `range(1, 4)`: the stop value `4` is exclusive in Python.',
        c: 'When two arguments are passed to `range(start, stop)`, iteration begins at `start` (`1`), not `0`.',
        d: 'Count the integers starting at `1` that are strictly less than `4`: `1`, `2`, and `3`.',
      },
    },
    hints: [
      {
        id: 'hint-l1-loops-1',
        order: 1,
        content:
          'In Python, `range(start, stop)` includes `start` and stops at `stop - 1`.',
      },
      {
        id: 'hint-l1-loops-2',
        order: 2,
        content:
          'Here `start` is `1` and `stop` is `4`, so `i` takes integer values while `i < 4`.',
      },
      {
        id: 'hint-l1-loops-3',
        order: 3,
        content:
          'The generated sequence has exactly `4 - 1 = 3` numbers: `1`, then `2`, then `3`.',
      },
    ],
  },
  {
    id: 'ex-l1-lists-middle-slice',
    title: 'Extract Middle Slice',
    topic: 'List Slicing & Mutability',
    kind: ExerciseKind.GUIDED_COMPLETION,
    difficulty: 1,
    prompt:
      'Complete the slice indices so `middle` evaluates to `[20, 30, 40]` from `scores`.',
    code_snippet:
      'scores = [10, 20, 30, 40, 50]\nmiddle = scores[{{slot_1}}:{{slot_2}}]',
    options: null,
    slots: [
      { id: 'slot_1', label: 'Start index', placeholder: 'e.g. 1' },
      { id: 'slot_2', label: 'Stop index', placeholder: 'e.g. 4' },
    ],
    base_xp: 50,
    is_active: true,
    answer_spec: {
      accepted_slots: {
        slot_1: ['1', '-4'],
        slot_2: ['4', '-1'],
      },
      correct_feedback:
        'Correct. Index `1` selects `20`, and stop index `4` (or `-1`) stops right before `50`, returning `[20, 30, 40]`.',
      incorrect_feedback:
        'Verify your slice bounds: `scores[0]` is `10`, `scores[1]` is `20`, and the stop index in `scores[start:stop]` is exclusive.',
    },
    hints: [
      {
        id: 'hint-l1-lists-1',
        order: 1,
        content:
          'Python list indices start at `0`, so `20` is at index `1` and `40` is at index `3`.',
      },
      {
        id: 'hint-l1-lists-2',
        order: 2,
        content:
          'In `list[start:stop]`, `start` is included and `stop` is excluded. To include index `3`, `stop` must be one past it.',
      },
      {
        id: 'hint-l1-lists-3',
        order: 3,
        content:
          'Use `1` for `slot_1` and `4` (or `-1`) for `slot_2` so the slice covers indices `1`, `2`, and `3`.',
      },
    ],
  },
  {
    id: 'ex-l1-funcs-default-return',
    title: 'Implicit Return Value',
    topic: 'Functions & Recursion',
    kind: ExerciseKind.CODE_QUIZ,
    difficulty: 1,
    prompt: 'What is printed when this snippet executes?',
    code_snippet:
      'def greet(name):\n    message = f"Hi, {name}"\n\nresult = greet("Ada")\nprint(result)',
    options: [
      { id: 'a', label: 'Hi, Ada' },
      { id: 'b', label: 'None' },
      { id: 'c', label: '"" (empty string)' },
      { id: 'd', label: 'NameError' },
    ],
    slots: null,
    base_xp: 50,
    is_active: true,
    answer_spec: {
      correct_option_id: 'b',
      correct_feedback:
        'Correct. Because `greet` does not execute a `return` statement, Python implicitly returns `None`.',
      incorrect_feedback: {
        a: 'Notice that `message` is only assigned to a local variable and is never returned with `return`.',
        c: 'Functions without an explicit `return` do not return an empty string; Python uses a dedicated sentinel object.',
        d: 'All variables in the snippet are properly defined; calling `greet("Ada")` succeeds without raising an exception.',
      },
    },
    hints: [
      {
        id: 'hint-l1-funcs-1',
        order: 1,
        content:
          'Look closely at the body of `greet`: does it contain a `return` statement?',
      },
      {
        id: 'hint-l1-funcs-2',
        order: 2,
        content:
          'In Python, any function that reaches the end of its body without a `return` expression evaluates to `None`.',
      },
    ],
  },

  // ======================== LEVEL 2 (base_xp: 75) ========================
  {
    id: 'ex-l2-loops-even-sum',
    title: 'Accumulate Even Numbers',
    topic: 'Loops & Ranges',
    kind: ExerciseKind.GUIDED_COMPLETION,
    difficulty: 2,
    prompt:
      'Fill in the iterable and condition so `total` sums only the even integers in `nums`.',
    code_snippet:
      'def sum_evens(nums):\n    total = 0\n    for n in {{slot_1}}:\n        if {{slot_2}}:\n            total += n\n    return total',
    options: null,
    slots: [
      { id: 'slot_1', label: 'Iterable expression', placeholder: 'e.g. nums' },
      { id: 'slot_2', label: 'Even check condition', placeholder: 'e.g. n % 2 == 0' },
    ],
    base_xp: 75,
    is_active: true,
    answer_spec: {
      accepted_slots: {
        slot_1: ['nums'],
        slot_2: ['n % 2 == 0', '0 == n % 2', 'not n % 2', 'not(n % 2)'],
      },
      correct_feedback:
        'Correct. Iterating directly over `nums` and filtering with `n % 2 == 0` accumulates every even integer cleanly.',
      incorrect_feedback:
        'Check both slots: iterate directly over the parameter `nums`, and test divisibility by `2` using the modulo operator `%`.',
    },
    hints: [
      {
        id: 'hint-l2-loops-1',
        order: 1,
        content:
          'Because `n` is added directly via `total += n`, the `for` loop should iterate directly over the elements of `nums`.',
      },
      {
        id: 'hint-l2-loops-2',
        order: 2,
        content:
          'An integer `n` is even when the remainder of dividing `n` by `2` equals `0` using the `%` operator.',
      },
      {
        id: 'hint-l2-loops-3',
        order: 3,
        content:
          'Set `slot_1` to `nums` and `slot_2` to `n % 2 == 0`.',
      },
    ],
  },
  {
    id: 'ex-l2-lists-aliasing',
    title: 'List Aliasing vs Copy',
    topic: 'List Slicing & Mutability',
    kind: ExerciseKind.CODE_QUIZ,
    difficulty: 2,
    prompt: 'What does this snippet output?',
    code_snippet:
      'a = [1, 2, 3]\nb = a\nb.append(4)\nprint(len(a), len(b))',
    options: [
      { id: 'a', label: '3 4' },
      { id: 'b', label: '4 4' },
      { id: 'c', label: '3 3' },
      { id: 'd', label: '4 3' },
    ],
    slots: null,
    base_xp: 75,
    is_active: true,
    answer_spec: {
      correct_option_id: 'b',
      correct_feedback:
        'Correct. `b = a` binds both names to the exact same mutable list object, so `b.append(4)` mutates the list referenced by `a` too.',
      incorrect_feedback: {
        a: '`b = a` does not create a copy of the list; both variables reference the same underlying object in memory.',
        c: '`append(4)` mutates the list in place, increasing its length from `3` to `4`.',
        d: 'Both `a` and `b` point to the same list object, so `len(a)` and `len(b)` must be equal.',
      },
    },
    hints: [
      {
        id: 'hint-l2-lists-1',
        order: 1,
        content:
          'In Python, assignment (`b = a`) copies the object reference, not the list contents.',
      },
      {
        id: 'hint-l2-lists-2',
        order: 2,
        content:
          'Lists are mutable, and `.append()` modifies the existing list in place rather than creating a new list.',
      },
      {
        id: 'hint-l2-lists-3',
        order: 3,
        content:
          'Since `a` and `b` point to the same 4-element list `[1, 2, 3, 4]`, both `len(a)` and `len(b)` evaluate to `4`.',
      },
    ],
  },
  {
    id: 'ex-l2-funcs-recursive-count',
    title: 'Recursive List Length',
    topic: 'Functions & Recursion',
    kind: ExerciseKind.GUIDED_COMPLETION,
    difficulty: 2,
    prompt:
      'Complete the base case condition and recursive slice so `count_items(lst)` returns the number of elements in `lst`.',
    code_snippet:
      'def count_items(lst):\n    if {{slot_1}}:\n        return 0\n    return 1 + count_items({{slot_2}})',
    options: null,
    slots: [
      { id: 'slot_1', label: 'Base case condition', placeholder: 'e.g. len(lst) == 0' },
      { id: 'slot_2', label: 'Smaller sub-list', placeholder: 'e.g. lst[1:]' },
    ],
    base_xp: 75,
    is_active: true,
    answer_spec: {
      accepted_slots: {
        slot_1: ['not lst', 'len(lst) == 0', '0 == len(lst)', 'lst == []', '[] == lst'],
        slot_2: ['lst[1:]', 'lst[:-1]'],
      },
      correct_feedback:
        'Correct. Returning `0` on an empty list stops the recursion, and passing `lst[1:]` reduces the list size by 1 on every call.',
      incorrect_feedback:
        'Check that the base case detects an empty list (such as `not lst` or `len(lst) == 0`) and that the recursive call passes a slice with one fewer element (such as `lst[1:]`).',
    },
    hints: [
      {
        id: 'hint-l2-funcs-1',
        order: 1,
        content:
          'The base case returns `0`, which corresponds to the length of an empty list `[]`.',
      },
      {
        id: 'hint-l2-funcs-2',
        order: 2,
        content:
          'Each recursive step adds `1` for one element, so the recursive call must pass all remaining elements via slicing.',
      },
      {
        id: 'hint-l2-funcs-3',
        order: 3,
        content:
          'Use `not lst` (or `len(lst) == 0`) in `slot_1` and `lst[1:]` in `slot_2`.',
      },
    ],
  },

  // ======================== LEVEL 3 (base_xp: 100) ========================
  {
    id: 'ex-l3-loops-reverse-step',
    title: 'Negative Step Range',
    topic: 'Loops & Ranges',
    kind: ExerciseKind.CODE_QUIZ,
    difficulty: 3,
    prompt: 'Which list is produced by the expression below?',
    code_snippet: 'values = list(range(10, 2, -3))\nprint(values)',
    options: [
      { id: 'a', label: '[10, 7, 4]' },
      { id: 'b', label: '[10, 7, 4, 1]' },
      { id: 'c', label: '[10, 8, 6, 4]' },
      { id: 'd', label: '[7, 4]' },
    ],
    slots: null,
    base_xp: 100,
    is_active: true,
    answer_spec: {
      correct_option_id: 'a',
      correct_feedback:
        'Correct. Starting at `10` and stepping by `-3` yields `10`, `7`, `4`; the next value `1` is not strictly greater than stop `2`.',
      incorrect_feedback: {
        b: 'With a negative step, `range(start, stop, step)` continues only while the value is strictly greater than `stop` (`2`). `1` crosses past `2`.',
        c: 'Check the step size: the third argument is `-3`, not `-2`.',
        d: 'The `start` value (`10`) is always included as the first element when `start > stop` with a negative step.',
      },
    },
    hints: [
      {
        id: 'hint-l3-loops-1',
        order: 1,
        content:
          'With a negative step, `range(start, stop, step)` begins at `start` and keeps subtracting `3` while `current > stop`.',
      },
      {
        id: 'hint-l3-loops-2',
        order: 2,
        content:
          'Trace each term: `10` (> 2), `10 - 3 = 7` (> 2), `7 - 3 = 4` (> 2). Now test the next term `4 - 3 = 1`.',
      },
      {
        id: 'hint-l3-loops-3',
        order: 3,
        content:
          'Because `1` is not greater than `2`, iteration stops after `4`, producing `[10, 7, 4]`.',
      },
    ],
  },
  {
    id: 'ex-l3-lists-mutable-default',
    title: 'Safe Mutable Default Argument',
    topic: 'List Slicing & Mutability',
    kind: ExerciseKind.GUIDED_COMPLETION,
    difficulty: 3,
    prompt:
      'Avoid the shared mutable default pitfall so each call without a `bucket` argument starts with a fresh list.',
    code_snippet:
      'def add_item(item, bucket={{slot_1}}):\n    if bucket is None:\n        bucket = {{slot_2}}\n    bucket.append(item)\n    return bucket',
    options: null,
    slots: [
      { id: 'slot_1', label: 'Default parameter value', placeholder: 'e.g. None' },
      { id: 'slot_2', label: 'Fresh list initialization', placeholder: 'e.g. []' },
    ],
    base_xp: 100,
    is_active: true,
    answer_spec: {
      accepted_slots: {
        slot_1: ['None'],
        slot_2: ['[]', 'list()'],
      },
      correct_feedback:
        'Correct. Using `None` as the sentinel default and creating `[]` inside the function body guarantees a fresh list per call.',
      incorrect_feedback:
        'Use `None` as the default value in the function signature (`slot_1`) and assign a new empty list `[]` inside the `if bucket is None:` branch (`slot_2`).',
    },
    hints: [
      {
        id: 'hint-l3-lists-1',
        order: 1,
        content:
          'Default argument expressions are evaluated once when `def` executes. Look at the guard `if bucket is None:` right below.',
      },
      {
        id: 'hint-l3-lists-2',
        order: 2,
        content:
          'To trigger `if bucket is None:`, the parameter default must be the immutable sentinel `None`.',
      },
      {
        id: 'hint-l3-lists-3',
        order: 3,
        content:
          'Set `slot_1` to `None` and `slot_2` to `[]` (or `list()`).',
      },
    ],
  },
  {
    id: 'ex-l3-funcs-recursive-trace',
    title: 'Recursive Return Order',
    topic: 'Functions & Recursion',
    kind: ExerciseKind.CODE_QUIZ,
    difficulty: 3,
    prompt: 'What does `transform("abc")` return?',
    code_snippet:
      'def transform(s):\n    if len(s) <= 1:\n        return s\n    return transform(s[1:]) + s[0]\n\nprint(transform("abc"))',
    options: [
      { id: 'a', label: 'abc' },
      { id: 'b', label: 'cba' },
      { id: 'c', label: 'bca' },
      { id: 'd', label: 'cab' },
    ],
    slots: null,
    base_xp: 100,
    is_active: true,
    answer_spec: {
      correct_option_id: 'b',
      correct_feedback:
        'Correct. Unwinding the call stack gives `("c" + "b") + "a"`, which reverses `"abc"` into `"cba"`.',
      incorrect_feedback: {
        a: 'Notice `s[0]` is concatenated on the right of `transform(s[1:])`, moving the first character to the end.',
        c: 'Trace the inner call `transform("bc")` carefully: it also moves `"b"` after `"c"`.',
        d: 'Expand both levels: `transform("abc")` -> `transform("bc") + "a"` -> `(transform("c") + "b") + "a"`.',
      },
    },
    hints: [
      {
        id: 'hint-l3-funcs-1',
        order: 1,
        content:
          'Write out the first expansion: `transform("abc")` returns `transform("bc") + "a"`.',
      },
      {
        id: 'hint-l3-funcs-2',
        order: 2,
        content:
          'Next expand `transform("bc")`: it returns `transform("c") + "b"`. Because `len("c") <= 1`, `transform("c")` returns `"c"`.',
      },
      {
        id: 'hint-l3-funcs-3',
        order: 3,
        content:
          'Substitute back up the stack: `("c" + "b") + "a"` evaluates to `"cba"`.',
      },
    ],
  },
];

function toPublicExercise(ex: SeededExercise): Exercise {
  return {
    id: ex.id,
    title: ex.title,
    topic: ex.topic,
    kind: ex.kind,
    difficulty: ex.difficulty,
    prompt: ex.prompt,
    code_snippet: ex.code_snippet,
    options: ex.options ? ex.options.map((opt) => ({ ...opt })) : null,
    slots: ex.slots ? ex.slots.map((slot) => ({ ...slot })) : null,
    base_xp: ex.base_xp,
    is_active: ex.is_active,
  };
}

function evaluateAnswer(
  exercise: SeededExercise,
  answer: AttemptAnswer
): { outcome: AttemptOutcome; feedback: string } {
  if (exercise.kind === ExerciseKind.CODE_QUIZ) {
    const selectedId =
      answer && 'selected_option_id' in answer ? answer.selected_option_id : undefined;
    if (!selectedId) {
      throw new MockApiError(400, 'Please select an option before submitting.');
    }
    const isCorrect = selectedId === exercise.answer_spec.correct_option_id;
    const feedback = isCorrect
      ? exercise.answer_spec.correct_feedback
      : exercise.answer_spec.incorrect_feedback[selectedId] ||
        'Not quite. Re-read the code snippet line by line and try again.';
    return {
      outcome: isCorrect ? AttemptOutcome.CORRECT : AttemptOutcome.INCORRECT,
      feedback,
    };
  }

  if (exercise.kind === ExerciseKind.GUIDED_COMPLETION) {
    const submittedSlots = answer && 'slots' in answer ? answer.slots : {};
    const accepted = exercise.answer_spec.accepted_slots;
    const slotIds = Object.keys(accepted);

    for (const slotId of slotIds) {
      if (!String(submittedSlots[slotId] ?? '').trim()) {
        throw new MockApiError(400, 'Please fill in all code completion slots before submitting.');
      }
    }

    const mismatchedSlots: string[] = [];
    for (const slotId of slotIds) {
      const normalized = normalizeSlotValue(submittedSlots[slotId]);
      const allowed = accepted[slotId].map(normalizeSlotValue);
      if (!allowed.includes(normalized)) {
        mismatchedSlots.push(slotId);
      }
    }

    if (mismatchedSlots.length === 0) {
      return {
        outcome: AttemptOutcome.CORRECT,
        feedback: exercise.answer_spec.correct_feedback,
      };
    }

    const slotLabels = mismatchedSlots
      .map((id) => exercise.slots.find((s) => s.id === id)?.label || id)
      .join(', ');
    return {
      outcome: AttemptOutcome.INCORRECT,
      feedback: `${exercise.answer_spec.incorrect_feedback} (Check: ${slotLabels}.)`,
    };
  }

  throw new MockApiError(400, 'Unsupported exercise kind.');
}

export function createMockBackend(options: CreateMockBackendOptions = {}): MockBackend {
  const getNow = options.now || (() => Date.now());

  const state: MockBackendState = {
    authenticated: false,
    user: {
      id: 'user-demo-001',
      username: 'student_demo',
      email: 'student_demo@university.edu',
    },
    profile: {
      id: 'profile-demo-001',
      initial_difficulty: 1,
    },
    latencyMode: options.initialLatencyMode || 'normal',
    totalXp: 0,
    completedExerciseIds: new Set(),
    progress: [],
    sessions: new Map(),
    attemptsByKey: new Map(),
    eventsByKey: new Map(),
    eventsById: new Map(),
    latestEventId: null,
    latestDecision: null,
  };

  function requireAuth(): void {
    if (!state.authenticated) {
      throw new MockApiError(401, 'Authentication credentials were not provided.');
    }
  }

  function getLatencyMs(): number {
    return (LATENCY_MODES[state.latencyMode] || LATENCY_MODES.normal).ms;
  }

  function findExerciseOrThrow(exerciseId: string): SeededExercise {
    const ex = SEEDED_EXERCISES.find((e) => e.id === exerciseId && e.is_active);
    if (!ex) {
      throw new MockApiError(404, `Exercise "${exerciseId}" was not found.`);
    }
    return ex;
  }

  function findSessionOrThrow(sessionId: string): MockSession {
    const session = state.sessions.get(sessionId);
    if (!session) {
      throw new MockApiError(404, `Session "${sessionId}" was not found.`);
    }
    return session;
  }

  function pickRecommendedExerciseId(targetDifficulty: number, excludeExerciseId: string): string | null {
    const candidates = SEEDED_EXERCISES.filter(
      (ex) => ex.is_active && ex.difficulty === targetDifficulty && ex.id !== excludeExerciseId
    );
    const uncompleted = candidates.find((ex) => !state.completedExerciseIds.has(ex.id));
    if (uncompleted) return uncompleted.id;
    return candidates[0]?.id || null;
  }

  function hasCompatibleExerciseAtDifficulty(difficulty: number, excludeExerciseId: string): boolean {
    return SEEDED_EXERCISES.some(
      (ex) => ex.is_active && ex.difficulty === difficulty && ex.id !== excludeExerciseId
    );
  }

  function isCooldownExpired(session: MockSession, nowMs: number): boolean {
    if (session.last_difficulty_change_at === null) {
      return true;
    }
    return nowMs - session.last_difficulty_change_at >= COOLDOWN_MS;
  }

  function getCooldownRemainingSeconds(session: MockSession, nowMs: number): number {
    if (session.last_difficulty_change_at === null) return 0;
    const remaining = COOLDOWN_MS - (nowMs - session.last_difficulty_change_at);
    return remaining > 0 ? Math.ceil(remaining / 1000) : 0;
  }

  /**
   * Deterministic rule engine R0–R4 (policy_version: "v1.0").
   * Invoked asynchronously by the simulated worker when an event reaches ready_at.
   */
  function evaluateAdaptationRules(event: MockLearningEvent): MockLearningEvent {
    const session = state.sessions.get(event.session_id);
    const exercise = SEEDED_EXERCISES.find((e) => e.id === event.exercise_id);
    if (!session || !exercise) {
      throw new MockApiError(404, 'Session or exercise not found for telemetry event.');
    }

    const nowMs = getNow();
    const nowIso = new Date(nowMs).toISOString();

    const prevDiff = session.current_difficulty;
    const releasedHintIds = session.releasedHintsByExercise.get(exercise.id) || [];
    const nextUnreleasedHint = exercise.hints
      .slice()
      .sort((a, b) => a.order - b.order)
      .find((h) => !releasedHintIds.includes(h.id));

    let decision: AdaptationDecision;

    if (event.kind === EventKind.HINT_REQUESTED) {
      // Mark exercise as having used hints for the current difficulty epoch (affects R4 clean streak)
      session.taintedExercisesInEpoch.add(exercise.id);

      if (nextUnreleasedHint) {
        const updatedHints = [...releasedHintIds, nextUnreleasedHint.id];
        session.releasedHintsByExercise.set(exercise.id, updatedHints);
        // Hint release resets consecutive incorrect counter for R3
        session.consecutiveIncorrectSinceHint.set(exercise.id, 0);

        decision = {
          id: makeId('dec'),
          action: AdaptationAction.SHOW_HINT,
          rule_code: 'R1',
          policy_version: POLICY_VERSION,
          reason: 'Hint released following your help request.',
          evidence: {
            hints_released: updatedHints.length,
            total_hints: exercise.hints.length,
          },
          previous_difficulty: prevDiff,
          new_difficulty: prevDiff,
          hint: {
            id: nextUnreleasedHint.id,
            order: nextUnreleasedHint.order,
            content: nextUnreleasedHint.content,
          },
          next_exercise_id: null,
          created_at: nowIso,
        };
      } else {
        decision = {
          id: makeId('dec'),
          action: AdaptationAction.NO_CHANGE,
          rule_code: 'R1',
          policy_version: POLICY_VERSION,
          reason: 'All prepared hints for this exercise have already been released.',
          evidence: {
            hints_released: releasedHintIds.length,
            total_hints: exercise.hints.length,
          },
          previous_difficulty: prevDiff,
          new_difficulty: prevDiff,
          hint: null,
          next_exercise_id: null,
          created_at: nowIso,
        };
      }
    } else if (event.kind === EventKind.ATTEMPT_INCORRECT) {
      // Mark exercise tainted for R4 first-attempt clean completion
      session.taintedExercisesInEpoch.add(exercise.id);

      const errSinceDiff = (session.consecutiveIncorrectSinceDiffChange.get(exercise.id) || 0) + 1;
      const errSinceHint = (session.consecutiveIncorrectSinceHint.get(exercise.id) || 0) + 1;
      session.consecutiveIncorrectSinceDiffChange.set(exercise.id, errSinceDiff);
      session.consecutiveIncorrectSinceHint.set(exercise.id, errSinceHint);

      const cooldownReady = isCooldownExpired(session, nowMs);
      const cooldownRemaining = getCooldownRemainingSeconds(session, nowMs);
      const lowerExists =
        prevDiff > 1 && hasCompatibleExerciseAtDifficulty(prevDiff - 1, exercise.id);

      // R2: 6 consecutive incorrect attempts + current_difficulty > 1 + lower exists + cooldown expired
      if (errSinceDiff >= 6 && prevDiff > 1 && lowerExists && cooldownReady) {
        const nextDiff = Math.max(1, prevDiff - 1);
        session.current_difficulty = nextDiff;
        session.last_difficulty_change_at = nowMs;
        session.consecutiveIncorrectSinceDiffChange.clear();
        session.cleanStreakExerciseIds.clear();
        session.taintedExercisesInEpoch.clear();

        decision = {
          id: makeId('dec'),
          action: AdaptationAction.LOWER_DIFFICULTY,
          rule_code: 'R2',
          policy_version: POLICY_VERSION,
          reason: `Target difficulty for your next exercise adjusted from Level ${prevDiff} to Level ${nextDiff} after 6 consecutive incorrect attempts.`,
          evidence: {
            consecutive_errors: errSinceDiff,
            cooldown_expired: true,
          },
          previous_difficulty: prevDiff,
          new_difficulty: nextDiff,
          hint: null,
          next_exercise_id: pickRecommendedExerciseId(nextDiff, exercise.id),
          created_at: nowIso,
        };
      } else if (errSinceHint >= 3) {
        // R3: 3 consecutive incorrect attempts since last hint release or correct answer
        if (nextUnreleasedHint) {
          const updatedHints = [...releasedHintIds, nextUnreleasedHint.id];
          session.releasedHintsByExercise.set(exercise.id, updatedHints);
          session.consecutiveIncorrectSinceHint.set(exercise.id, 0);

          decision = {
            id: makeId('dec'),
            action: AdaptationAction.SHOW_HINT,
            rule_code: 'R3',
            policy_version: POLICY_VERSION,
            reason: 'Hint unlocked after 3 consecutive incorrect attempts on this exercise.',
            evidence: {
              consecutive_errors: errSinceHint,
              hints_released: updatedHints.length,
              total_hints: exercise.hints.length,
            },
            previous_difficulty: prevDiff,
            new_difficulty: prevDiff,
            hint: {
              id: nextUnreleasedHint.id,
              order: nextUnreleasedHint.order,
              content: nextUnreleasedHint.content,
            },
            next_exercise_id: null,
            created_at: nowIso,
          };
        } else {
          session.consecutiveIncorrectSinceHint.set(exercise.id, 0);
          decision = {
            id: makeId('dec'),
            action: AdaptationAction.NO_CHANGE,
            rule_code: 'R0',
            policy_version: POLICY_VERSION,
            reason:
              '3 consecutive incorrect attempts recorded, and no further prepared hints are available for this exercise.',
            evidence: {
              consecutive_errors: errSinceHint,
              hints_released: releasedHintIds.length,
              total_hints: exercise.hints.length,
              cooldown_remaining_seconds: cooldownRemaining,
            },
            previous_difficulty: prevDiff,
            new_difficulty: prevDiff,
            hint: null,
            next_exercise_id: null,
            created_at: nowIso,
          };
        }
      } else {
        const cooldownNote =
          errSinceDiff >= 6 && prevDiff > 1 && !cooldownReady
            ? ` Difficulty cooldown active (${cooldownRemaining}s remaining).`
            : '';
        decision = {
          id: makeId('dec'),
          action: AdaptationAction.NO_CHANGE,
          rule_code: 'R0',
          policy_version: POLICY_VERSION,
          reason: `Attempt recorded (${errSinceHint} of 3 consecutive incorrect attempts toward automatic hint unlock).${cooldownNote}`,
          evidence: {
            consecutive_errors_since_hint: errSinceHint,
            consecutive_errors_since_difficulty_change: errSinceDiff,
            cooldown_remaining_seconds: cooldownRemaining,
          },
          previous_difficulty: prevDiff,
          new_difficulty: prevDiff,
          hint: null,
          next_exercise_id: null,
          created_at: nowIso,
        };
      }
    } else {
      // EventKind.ATTEMPT_CORRECT
      // Correct answer resets both consecutive error counters for this exercise
      session.consecutiveIncorrectSinceDiffChange.set(exercise.id, 0);
      session.consecutiveIncorrectSinceHint.set(exercise.id, 0);

      const usedHintOnExercise = releasedHintIds.length > 0;
      const wasCleanFirstAttempt =
        exercise.difficulty === prevDiff &&
        !session.taintedExercisesInEpoch.has(exercise.id) &&
        !usedHintOnExercise;

      if (wasCleanFirstAttempt) {
        session.cleanStreakExerciseIds.add(exercise.id);
      }

      const cleanCount = session.cleanStreakExerciseIds.size;
      const cooldownReady = isCooldownExpired(session, nowMs);
      const cooldownRemaining = getCooldownRemainingSeconds(session, nowMs);
      const higherExists =
        prevDiff < 3 && hasCompatibleExerciseAtDifficulty(prevDiff + 1, exercise.id);

      // R4: 3 distinct exercises completed at current target level on first attempt without hints + diff < 3 + higher exists + cooldown expired
      if (cleanCount >= 3 && prevDiff < 3 && higherExists && cooldownReady) {
        const nextDiff = Math.min(3, prevDiff + 1);
        session.current_difficulty = nextDiff;
        session.last_difficulty_change_at = nowMs;
        session.cleanStreakExerciseIds.clear();
        session.taintedExercisesInEpoch.clear();
        session.consecutiveIncorrectSinceDiffChange.clear();

        decision = {
          id: makeId('dec'),
          action: AdaptationAction.RAISE_DIFFICULTY,
          rule_code: 'R4',
          policy_version: POLICY_VERSION,
          reason: `Target difficulty for your next exercise adjusted from Level ${prevDiff} to Level ${nextDiff} after 3 first-attempt completions without hints.`,
          evidence: {
            clean_first_attempt_completions: cleanCount,
            cooldown_expired: true,
          },
          previous_difficulty: prevDiff,
          new_difficulty: nextDiff,
          hint: null,
          next_exercise_id: pickRecommendedExerciseId(nextDiff, exercise.id),
          created_at: nowIso,
        };
      } else {
        let reason: string;
        if (prevDiff >= 3) {
          reason = 'Correct attempt recorded at maximum target difficulty (Level 3).';
        } else if (cleanCount >= 3 && !cooldownReady) {
          reason = `3 first-attempt completions recorded; difficulty cooldown active (${cooldownRemaining}s remaining before raising to Level ${prevDiff + 1}).`;
        } else {
          reason = `Correct attempt recorded (${cleanCount} of 3 first-attempt completions without hints at Level ${prevDiff} toward Level ${prevDiff + 1}).`;
        }

        decision = {
          id: makeId('dec'),
          action: AdaptationAction.NO_CHANGE,
          rule_code: 'R0',
          policy_version: POLICY_VERSION,
          reason,
          evidence: {
            clean_first_attempt_completions: cleanCount,
            current_difficulty: prevDiff,
            cooldown_remaining_seconds: cooldownRemaining,
          },
          previous_difficulty: prevDiff,
          new_difficulty: prevDiff,
          hint: null,
          next_exercise_id: null,
          created_at: nowIso,
        };
      }
    }

    event.status = EventStatus.PROCESSED;
    event.processed_at = nowIso;
    event.decision = decision;

    session.decisions.push({
      event_id: event.id,
      sequence_number: event.sequence_number,
      exercise_id: exercise.id,
      exercise_title: exercise.title,
      decision: {
        ...decision,
        evidence: decision.evidence ? { ...decision.evidence } : undefined,
        hint: decision.hint ? { ...decision.hint } : null,
      },
    });

    state.latestDecision = decision;
    return event;
  }

  function processDueEvents(): void {
    const nowMs = getNow();
    const pendingEvents = Array.from(state.eventsById.values())
      .filter((ev) => ev.status === EventStatus.PENDING && nowMs >= ev.ready_at)
      .sort((a, b) => a.sequence_number - b.sequence_number);

    for (const ev of pendingEvents) {
      evaluateAdaptationRules(ev);
    }
  }

  function finalizeSessionPendingEvents(sessionId: string): void {
    const pendingEvents = Array.from(state.eventsById.values())
      .filter((ev) => ev.session_id === sessionId && ev.status === EventStatus.PENDING)
      .sort((a, b) => a.sequence_number - b.sequence_number);

    for (const ev of pendingEvents) {
      evaluateAdaptationRules(ev);
    }
  }

  function serializeEvent(event: MockLearningEvent): LearningEventSummary {
    return {
      id: event.id,
      session_id: event.session_id,
      exercise_id: event.exercise_id,
      sequence_number: event.sequence_number,
      kind: event.kind,
      source: event.source,
      status: event.status,
    };
  }

  function serializeEventDetail(event: MockLearningEvent): LearningEventDetail {
    return {
      ...serializeEvent(event),
      received_at: event.received_at,
      processed_at: event.processed_at,
      decision: event.decision ? { ...event.decision } : null,
    };
  }

  function serializeSession(session: MockSession): Session {
    return {
      id: session.id,
      status: session.status,
      initial_difficulty: session.initial_difficulty,
      current_difficulty: session.current_difficulty,
      started_at: session.started_at,
      ended_at: session.ended_at,
    };
  }

  return {
    // 1. POST /api/v1/accounts/login/
    login({ username, password }: LoginCredentials): AuthResponse {
      const cleanUser = String(username || '').trim();
      const cleanPass = String(password || '').trim();
      if (!cleanUser || !cleanPass) {
        throw new MockApiError(400, 'Both username and password are required.');
      }
      state.authenticated = true;
      state.user = {
        id: cleanUser === 'student_demo' ? 'user-demo-001' : `user-${cleanUser}`,
        username: cleanUser,
        email: `${cleanUser}@university.edu`,
      };
      return {
        user: { ...state.user },
        profile: { ...state.profile },
      };
    },

    // 2. POST /api/v1/accounts/logout/
    logout(): LogoutResponse {
      state.authenticated = false;
      return { detail: 'Successfully logged out.' };
    },

    // 3. GET /api/v1/accounts/me/
    getMe(): AuthResponse {
      requireAuth();
      return {
        user: { ...state.user },
        profile: { ...state.profile },
      };
    },

    // 4. GET /api/v1/gamification/me/progress/
    getProgress(): ProgressResponse {
      requireAuth();
      return {
        total_xp: state.totalXp,
        completed_exercise_ids: Array.from(state.completedExerciseIds),
        progress: state.progress.map((p) => ({ ...p })),
      };
    },

    // 5. GET /api/v1/learning/exercises/?topic=&difficulty=
    getExercises({ topic = '', difficulty = '' }: ExerciseQueryParams = {}): Exercise[] {
      requireAuth();
      return SEEDED_EXERCISES.filter((ex) => {
        if (!ex.is_active) return false;
        if (topic && ex.topic !== topic) return false;
        if (difficulty !== '' && difficulty !== null && difficulty !== undefined) {
          const numDiff = Number(difficulty);
          if (!Number.isNaN(numDiff) && ex.difficulty !== numDiff) return false;
        }
        return true;
      }).map(toPublicExercise);
    },

    // 6. GET /api/v1/learning/exercises/{id}/
    getExercise(id: string): Exercise {
      requireAuth();
      return toPublicExercise(findExerciseOrThrow(id));
    },

    // 7. POST /api/v1/learning/sessions/
    createSession(): Session {
      requireAuth();
      const nowIso = new Date(getNow()).toISOString();
      const session: MockSession = {
        id: makeId('sess'),
        status: SessionStatus.ACTIVE,
        initial_difficulty: state.profile.initial_difficulty,
        current_difficulty: state.profile.initial_difficulty,
        started_at: nowIso,
        ended_at: null,
        sequence_counter: 0,
        last_difficulty_change_at: null,
        releasedHintsByExercise: new Map(),
        consecutiveIncorrectSinceDiffChange: new Map(),
        consecutiveIncorrectSinceHint: new Map(),
        cleanStreakExerciseIds: new Set(),
        taintedExercisesInEpoch: new Set(),
        decisions: [],
      };
      state.sessions.set(session.id, session);
      return serializeSession(session);
    },

    // 8. POST /api/v1/learning/sessions/{id}/close/
    closeSession(sessionId: string): ClosedSessionResponse {
      requireAuth();
      const session = findSessionOrThrow(sessionId);
      finalizeSessionPendingEvents(session.id);
      processDueEvents();
      if (session.status !== SessionStatus.CLOSED) {
        session.status = SessionStatus.CLOSED;
        session.ended_at = new Date(getNow()).toISOString();
      }
      const decisions = session.decisions
        .slice()
        .sort((a, b) => a.sequence_number - b.sequence_number)
        .map((entry) => ({
          event_id: entry.event_id,
          sequence_number: entry.sequence_number,
          exercise_id: entry.exercise_id,
          exercise_title: entry.exercise_title,
          decision: {
            ...entry.decision,
            evidence: entry.decision.evidence ? { ...entry.decision.evidence } : undefined,
            hint: entry.decision.hint ? { ...entry.decision.hint } : null,
          },
        }));
      return {
        ...serializeSession(session),
        decisions,
      };
    },

    // 9. POST /api/v1/learning/attempts/
    submitAttempt({
      session_id,
      exercise_id,
      submission_key,
      answer,
    }: SubmitAttemptRequest): SubmitAttemptResponse {
      requireAuth();
      if (!submission_key) {
        throw new MockApiError(400, 'A unique submission_key is required.');
      }

      const session = findSessionOrThrow(session_id);
      if (session.status !== SessionStatus.ACTIVE) {
        throw new MockApiError(400, 'Cannot submit attempts to a closed session.');
      }
      const exercise = findExerciseOrThrow(exercise_id);

      const normalizedSignature = stableStringify({ session_id, exercise_id, answer });

      // Idempotency check
      const stored = state.attemptsByKey.get(submission_key);
      if (stored) {
        if (stored.signature !== normalizedSignature) {
          throw new MockApiError(
            409,
            'Submission key conflict: this submission_key was already used with a different answer payload.'
          );
        }
        return {
          ...stored.response,
          idempotent_replay: true,
        };
      }

      // Deterministic synchronous grading
      const { outcome, feedback } = evaluateAnswer(exercise, answer);
      const nowMs = getNow();
      const nowIso = new Date(nowMs).toISOString();

      let xpAwarded = 0;
      let firstCompletion = false;

      if (outcome === AttemptOutcome.CORRECT && !state.completedExerciseIds.has(exercise.id)) {
        firstCompletion = true;
        xpAwarded = exercise.base_xp;
        state.totalXp += xpAwarded;
        state.completedExerciseIds.add(exercise.id);
        state.progress.push({
          id: makeId('prog'),
          exercise_id: exercise.id,
          exercise_title: exercise.title,
          topic: exercise.topic,
          difficulty: exercise.difficulty,
          completed_at: nowIso,
          xp_awarded: xpAwarded,
        });
      }

      // Durable server-side LearningEvent queued for async adaptation worker
      session.sequence_counter += 1;
      const event: MockLearningEvent = {
        id: makeId('evt'),
        session_id: session.id,
        exercise_id: exercise.id,
        sequence_number: session.sequence_counter,
        kind:
          outcome === AttemptOutcome.CORRECT
            ? EventKind.ATTEMPT_CORRECT
            : EventKind.ATTEMPT_INCORRECT,
        source: EventSource.SERVER,
        status: EventStatus.PENDING,
        received_at: nowIso,
        processed_at: null,
        ready_at: nowMs + getLatencyMs(),
        decision: null,
      };
      state.eventsById.set(event.id, event);
      state.latestEventId = event.id;

      const response: SubmitAttemptResponse = {
        attempt: {
          id: makeId('att'),
          submission_key,
          outcome,
          feedback,
          received_at: nowIso,
        },
        xp_awarded: xpAwarded,
        total_xp: state.totalXp,
        first_completion: firstCompletion,
        event: serializeEvent(event),
      };

      state.attemptsByKey.set(submission_key, {
        signature: normalizedSignature,
        response,
      });

      return response;
    },

    // 10. POST /api/v1/telemetry/events/
    createTelemetryEvent({
      session_id,
      exercise_id,
      event_key,
      kind = EventKind.HINT_REQUESTED,
      payload = {},
    }: CreateTelemetryEventRequest): LearningEventSummary {
      requireAuth();
      if (!event_key) {
        throw new MockApiError(400, 'A unique event_key is required.');
      }
      if (kind !== EventKind.HINT_REQUESTED) {
        throw new MockApiError(400, `Unsupported client telemetry event kind: ${kind}`);
      }

      const session = findSessionOrThrow(session_id);
      if (session.status !== SessionStatus.ACTIVE) {
        throw new MockApiError(400, 'Cannot create telemetry events on a closed session.');
      }
      const exercise = findExerciseOrThrow(exercise_id);

      const normalizedSignature = stableStringify({ session_id, exercise_id, kind, payload });
      const stored = state.eventsByKey.get(event_key);
      if (stored) {
        if (stored.signature !== normalizedSignature) {
          throw new MockApiError(409, 'Event key conflict: event_key reused with different payload.');
        }
        return serializeEvent(stored.event);
      }

      const nowMs = getNow();
      const nowIso = new Date(nowMs).toISOString();
      session.sequence_counter += 1;

      const event: MockLearningEvent = {
        id: makeId('evt'),
        session_id: session.id,
        exercise_id: exercise.id,
        sequence_number: session.sequence_counter,
        kind: EventKind.HINT_REQUESTED,
        source: EventSource.CLIENT,
        status: EventStatus.PENDING,
        received_at: nowIso,
        processed_at: null,
        ready_at: nowMs + getLatencyMs(),
        decision: null,
      };
      state.eventsById.set(event.id, event);
      state.eventsByKey.set(event_key, { signature: normalizedSignature, event });
      state.latestEventId = event.id;

      return serializeEvent(event);
    },

    // 11. GET /api/v1/telemetry/events/{event_id}/
    getTelemetryEvent(eventId: string): LearningEventDetail {
      requireAuth();
      processDueEvents();
      const event = state.eventsById.get(eventId);
      if (!event) {
        throw new MockApiError(404, `Telemetry event "${eventId}" was not found.`);
      }
      return serializeEventDetail(event);
    },

    // ============ Mock Demo Controls (DEV ONLY when USE_MOCK === true) ============
    setLatencyMode(mode: LatencyModeKey): LatencyModeKey {
      if (!LATENCY_MODES[mode]) {
        throw new Error(`Unknown latency mode: ${mode}`);
      }
      state.latencyMode = mode;
      // If switching away from outage back to normal/slow, release currently stuck events cleanly
      if (mode !== 'outage') {
        const nowMs = getNow();
        for (const ev of state.eventsById.values()) {
          if (ev.status === EventStatus.PENDING && ev.ready_at > nowMs + LATENCY_MODES[mode].ms) {
            ev.ready_at = nowMs + 300;
          }
        }
      }
      return state.latencyMode;
    },

    fastForwardCooldown(sessionId?: string | null): boolean {
      const targetSessions = sessionId
        ? [state.sessions.get(sessionId)].filter((s): s is MockSession => Boolean(s))
        : Array.from(state.sessions.values());
      const pastTs = getNow() - (COOLDOWN_MS + 5000);
      for (const sess of targetSessions) {
        sess.last_difficulty_change_at = pastTs;
      }
      return true;
    },

    getSimulationSnapshot(activeSessionId: string | null = null): SimulationSnapshot {
      const nowMs = getNow();
      const latestEventRecord = state.latestEventId
        ? state.eventsById.get(state.latestEventId) ?? null
        : null;
      const latestEvent = latestEventRecord ? serializeEventDetail(latestEventRecord) : null;
      const activeSession = activeSessionId ? state.sessions.get(activeSessionId) ?? null : null;
      return {
        latencyMode: state.latencyMode,
        latencyMs: getLatencyMs(),
        cooldownRemainingSeconds: activeSession
          ? getCooldownRemainingSeconds(activeSession, nowMs)
          : 0,
        latestEvent,
        latestDecision: latestEvent?.decision || state.latestDecision,
      };
    },
  };
}

export const defaultMockBackend: MockBackend = createMockBackend();
