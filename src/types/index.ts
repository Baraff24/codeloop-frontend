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

export const POLICY_VERSION = 'v1.0';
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

export interface LoginCredentials {
  username: string;
  password: string;
}

export interface AuthResponse {
  user: User | null;
  profile: StudentProfile | null;
}

export interface LogoutResponse {
  detail: string;
}

export interface ExerciseOption {
  id: string;
  label: string;
}

export interface ExerciseSlot {
  id: string;
  label: string;
  placeholder: string;
}

export interface Exercise {
  id: string;
  title: string;
  topic: string;
  kind: ExerciseKind;
  difficulty: number;
  prompt: string;
  code_snippet?: string;
  options: ExerciseOption[] | null;
  slots?: ExerciseSlot[] | null;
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

export interface ReleasedHint extends Hint {
  rule_code: RuleCode;
  reason: string;
}

export interface AdaptationNotice {
  rule_code: RuleCode;
  reason: string;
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
  id?: string;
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

export interface AuthoritativeDecisionRecord {
  event_id: string;
  sequence_number: number;
  exercise_id: string;
  exercise_title: string;
  decision: AdaptationDecision;
}

export interface Session {
  id: string;
  status: SessionStatus;
  topic?: string;
  initial_difficulty?: number;
  current_difficulty: number;
  started_at: string;
  ended_at: string | null;
}

export interface ClosedSessionResponse extends Session {
  decisions: AuthoritativeDecisionRecord[];
}

export type AttemptAnswer =
  | { selected_option_id: string }
  | { slots: Record<string, string> };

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

export interface SessionAttemptEntry {
  attempt: Attempt;
  event_id: string;
  exercise_id: string;
  exercise_title: string;
  xp_awarded: number;
  first_completion: boolean;
}

export interface SessionDecisionEntry extends AdaptationDecision {
  event_id: string;
  sequence_number?: number;
  event_kind?: EventKind;
  exercise_id: string;
  exercise_title: string;
}

export type SessionRecapDecisionItem = SessionDecisionEntry | AuthoritativeDecisionRecord;

export interface SessionRecapData {
  session: Session | ClosedSessionResponse;
  initialDifficulty: number;
  finalDifficulty: number;
  attemptsCount: number;
  completedInSessionCount: number;
  sessionXpEarned: number | null;
  historyStatus?: string;
  decisions: SessionRecapDecisionItem[];
}

export interface SimulationSnapshot {
  latencyMode: LatencyModeKey;
  latencyMs: number;
  cooldownRemainingSeconds: number;
  latestEvent: LearningEventDetail | null;
  latestDecision: AdaptationDecision | null;
}

export type PollStatus =
  | 'idle'
  | 'answered_adaptation_pending'
  | 'supported'
  | 'timeout'
  | 'failed';
