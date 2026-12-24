export const ExerciseKind = Object.freeze({
  CODE_QUIZ: 'CODE_QUIZ',
  GUIDED_COMPLETION: 'GUIDED_COMPLETION',
} as const);
export type ExerciseKind = (typeof ExerciseKind)[keyof typeof ExerciseKind];

export const SessionStatus = Object.freeze({
  ACTIVE: 'ACTIVE',
  CLOSED: 'CLOSED',
} as const);
export type SessionStatus = (typeof SessionStatus)[keyof typeof SessionStatus];

export const AttemptOutcome = Object.freeze({
  CORRECT: 'CORRECT',
  INCORRECT: 'INCORRECT',
} as const);
export type AttemptOutcome = (typeof AttemptOutcome)[keyof typeof AttemptOutcome];

export const EventKind = Object.freeze({
  ATTEMPT_CORRECT: 'ATTEMPT_CORRECT',
  ATTEMPT_INCORRECT: 'ATTEMPT_INCORRECT',
  HINT_REQUESTED: 'HINT_REQUESTED',
} as const);
export type EventKind = (typeof EventKind)[keyof typeof EventKind];

export const EventSource = Object.freeze({
  SERVER: 'SERVER',
  CLIENT: 'CLIENT',
} as const);
export type EventSource = (typeof EventSource)[keyof typeof EventSource];

export const EventStatus = Object.freeze({
  PENDING: 'PENDING',
  PROCESSED: 'PROCESSED',
  FAILED: 'FAILED',
} as const);
export type EventStatus = (typeof EventStatus)[keyof typeof EventStatus];

export const AdaptationAction = Object.freeze({
  NO_CHANGE: 'NO_CHANGE',
  OFFER_HINT: 'OFFER_HINT',
  SHOW_HINT: 'SHOW_HINT',
  LOWER_DIFFICULTY: 'LOWER_DIFFICULTY',
  RAISE_DIFFICULTY: 'RAISE_DIFFICULTY',
} as const);
export type AdaptationAction = (typeof AdaptationAction)[keyof typeof AdaptationAction];

export type RuleCode = 'R0' | 'R1' | 'R2' | 'R3' | 'R4';

export type LatencyModeKey = 'normal' | 'slow' | 'outage';

export interface LatencyModeConfig {
  key: LatencyModeKey;
  label: string;
  ms: number;
}

export const LATENCY_MODES: Readonly<Record<LatencyModeKey, LatencyModeConfig>> = Object.freeze({
  normal: { key: 'normal', label: 'Normal (1.2s)', ms: 1200 },
  slow: { key: 'slow', label: 'Slow (4.0s)', ms: 4000 },
  outage: { key: 'outage', label: 'Simulated Outage (>16s)', ms: 18000 },
});

export const POLICY_VERSION = '2.0';
export const COOLDOWN_MS = 120_000;

export interface ApiErrorPayload {
  detail?: string;
  message?: string;
  error?: string;
  [key: string]: unknown;
}

export interface User {
  id: string;
  username: string;
  email: string;
}

export interface StudentProfile {
  id: string;
  initial_difficulty: number;
}

export interface AuthResponse {
  user: User | null;
  profile: StudentProfile | null;
}

export interface ExerciseOption {
  id: string;
  label: string;
}

export interface Exercise {
  id: string;
  title: string;
  topic: string;
  kind: ExerciseKind;
  difficulty: number;
  prompt: string;
  skill?: string;
  code_snippet?: string;
  options: ExerciseOption[] | null;
  base_xp: number;
  is_active?: boolean;
}

export interface ExerciseQueryParams {
  topic?: string;
  difficulty?: string | number;
}

export interface Hint {
  id: string;
  order: number;
  content: string;
}

export interface ProgressEntry {
  id?: string;
  exercise_id: string;
  exercise_title: string;
  topic?: string;
  difficulty?: number;
  completed_at: string;
  xp_awarded: number;
}

export interface ProgressResponse {
  total_xp: number;
  completed_exercise_ids: string[];
  progress: ProgressEntry[];
}

export type EvidenceValue = string | number | boolean | null;
export type EvidenceMap = Record<string, EvidenceValue>;

export interface AdaptationDecision {
  id: string;
  reason_code: string;
  response_status: 'NOT_REQUIRED' | 'PENDING' | 'EXPIRED' | 'DECLINED' | 'ACCEPTED' | 'LEGACY';
  action: AdaptationAction;
  rule_code: RuleCode;
  policy_version: string;
  reason: string;
  evidence?: EvidenceMap;
  previous_difficulty: number;
  new_difficulty: number;
  hint: Hint | null;
  next_exercise_id: string | null;
  created_at: string;
}

export interface Session {
  id: string;
  status: SessionStatus;
  topic?: string;
  initial_difficulty?: number;
  current_difficulty: number;
  pending_proposal?: AdaptationDecision | null;
  session_xp_earned?: number;
  started_at: string;
  ended_at: string | null;
}

export type AttemptAnswer = { selected_option_id: string };

export interface SubmitAttemptRequest<T = AttemptAnswer> {
  session_id: string;
  exercise_id: string;
  submission_key: string;
  answer: T;
}

export interface Attempt {
  id: string;
  submission_key: string;
  outcome: AttemptOutcome;
  feedback: string;
  received_at: string;
}

export interface LearningEventSummary {
  id: string;
  session_id: string;
  exercise_id: string;
  sequence_number: number;
  kind: EventKind;
  source?: EventSource;
  status: EventStatus;
}

export type EventAcceptance = Pick<LearningEventSummary, 'id' | 'status' | 'sequence_number'>;

export interface LearningEventDetail extends LearningEventSummary {
  received_at: string;
  processed_at: string | null;
  blocked_by_event_id?: string | null;
  decision: AdaptationDecision | null;
}

export interface SubmitAttemptResponse {
  attempt: Attempt;
  xp_awarded: number;
  total_xp?: number;
  first_completion: boolean;
  event: Pick<LearningEventSummary, 'id'>;
  idempotent_replay?: boolean;
}

export interface CreateTelemetryEventRequest {
  session_id: string;
  exercise_id: string;
  event_key: string;
  kind?: EventKind;
  payload?: Record<string, unknown>;
}

export interface NextExercise {
  difficulty: number;
  exercise: Exercise | null;
  alternatives: Exercise[];
  reason_code: string;
}
