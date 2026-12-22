import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, ChevronDown, Code2, Loader2, LogOut, Play } from '../components/Icons.tsx';
import type {
  Exercise,
  ProgressResponse,
  Session,
  StudentProfile,
  User,
} from '../types/index.ts';
import { getExerciseKindLabel } from '../utils/badgeStyles.ts';
import { topicLabel } from '../utils/exerciseText.ts';

export interface DashboardViewProps {
  user: User | null;
  profile: StudentProfile | null;
  progress: ProgressResponse;
  catalog: Exercise[];
  activeSession: Session | null;
  /** Opened in this session and not solved yet. */
  unfinished: Exercise | null;
  /** Asked for by its address while no session was open. */
  requested: Exercise | null;
  onStartSession: () => void;
  onOpenExercise: (exercise: Exercise) => void;
  onLogout: () => void;
  isStartingSession: boolean;
  isSigningOut: boolean;
}

export default function DashboardView({
  user,
  profile,
  progress,
  catalog,
  activeSession,
  unfinished,
  requested,
  onStartSession,
  onOpenExercise,
  onLogout,
  isStartingSession,
  isSigningOut,
}: DashboardViewProps) {
  const [selectedTopic, setSelectedTopic] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus(); }, []);

  const topics = [...new Set(catalog.map((exercise) => exercise.topic))].sort();
  const exercises = catalog.filter((exercise) => !selectedTopic || exercise.topic === selectedTopic);
  const completed = new Set(progress.completed_exercise_ids);
  const solvedIn = (list: Exercise[]) => list.filter(({ id }) => completed.has(id)).length;
  const levels = [...new Set(exercises.map(({ difficulty }) => difficulty))].sort((a, b) => a - b);
  // The real API gives no level outside a session: take the first one with something left to solve.
  const currentLevel = activeSession?.current_difficulty
    ?? profile?.initial_difficulty
    ?? catalog.filter(({ id }) => !completed.has(id)).map(({ difficulty }) => difficulty).sort((a, b) => a - b)[0]
    ?? levels.at(-1);
  const primaryLabel = unfinished ? `Continue: ${unfinished.title}`
    : requested ? `Start: ${requested.title}`
      : activeSession || progress.total_xp > 0 ? 'Continue practising' : 'Start practising';
  const busy = isStartingSession || isSigningOut;

  return (
    <div className="min-h-screen bg-app-canvas flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-white/90 backdrop-blur-md border-b border-slate-200">
        <div className="max-w-3xl mx-auto h-full px-4 sm:px-6 flex items-center gap-3">
          <Code2 className="w-4 h-4 text-indigo-600" aria-hidden="true" />
          <span className="text-sm font-semibold tracking-tight text-slate-900">CodeLoop</span>
          <span className="ml-auto hidden sm:inline text-xs font-mono text-slate-600 truncate">{user?.username}</span>
          <button
            type="button"
            onClick={onLogout}
            disabled={busy}
            className="ml-auto sm:ml-0 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-50 whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
          >
            <LogOut className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
            <span>{isSigningOut ? 'Signing out…' : 'Sign out'}</span>
          </button>
        </div>
      </header>

      <main className="flex-1 w-full max-w-3xl mx-auto px-4 sm:px-6 py-6 pb-24 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="min-w-0 space-y-1">
            <h1
              ref={heading}
              tabIndex={-1}
              className="rounded text-xl sm:text-2xl font-semibold tracking-tight text-slate-900 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              Your path
            </h1>
            <p className="text-sm text-slate-700">
              {progress.total_xp} XP · {solvedIn(exercises)} of {exercises.length} solved
              {selectedTopic && ` in ${topicLabel(selectedTopic)}`}
              {currentLevel !== undefined && ` · Level ${currentLevel}`}
            </p>
          </div>
          <button
            type="button"
            onClick={onStartSession}
            disabled={busy || (!catalog.length && !activeSession)}
            className="inline-flex min-w-0 items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-700 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
          >
            {isStartingSession
              ? <Loader2 className="w-4 h-4 shrink-0 animate-spin" aria-hidden="true" />
              : <Play className="w-4 h-4 shrink-0" aria-hidden="true" />}
            <span className="min-w-0 break-words">{primaryLabel}</span>
          </button>
        </div>

        {topics.length > 1 && (
          <div className="flex items-center gap-2">
            <label htmlFor="topic-filter" className="text-sm font-medium text-slate-700">Topic</label>
            <select
              id="topic-filter"
              value={selectedTopic}
              onChange={(event) => setSelectedTopic(event.target.value)}
              className="min-w-0 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-sm text-slate-800 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <option value="">All topics</option>
              {topics.map((topic) => <option key={topic} value={topic}>{topicLabel(topic)}</option>)}
            </select>
          </div>
        )}

        {exercises.length === 0 ? (
          <div className="rounded-xl border border-slate-200 bg-white p-8 text-center space-y-3">
            <p className="text-sm font-medium text-slate-900">
              {catalog.length ? 'No exercises match this topic' : 'No exercises are available yet'}
            </p>
            {catalog.length > 0 && (
              <button type="button" className="text-sm font-medium text-indigo-700 underline" onClick={() => setSelectedTopic('')}>
                Clear filter
              </button>
            )}
          </div>
        ) : levels.map((level) => {
          const rows = exercises.filter(({ difficulty }) => difficulty === level);
          const solved = solvedIn(rows);
          const here = level === currentLevel;
          return (
            <details
              key={level}
              open={here || !levels.includes(currentLevel as number)}
              className="group rounded-xl border border-slate-200 bg-white px-4"
            >
              <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer space-y-2 rounded py-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                  <h2 className="text-base font-semibold text-slate-900">Level {level}</h2>
                  {here && (
                    <span className="rounded-full bg-indigo-100 px-2 py-0.5 text-xs font-semibold text-indigo-800">You are here</span>
                  )}
                  <span className="ml-auto text-sm text-slate-600">{solved} of {rows.length} solved</span>
                  <ChevronDown className="w-4 h-4 text-slate-500 group-open:rotate-180" aria-hidden="true" />
                </div>
                <div
                  role="progressbar"
                  aria-label={`Level ${level} exercises solved`}
                  aria-valuemin={0}
                  aria-valuemax={rows.length}
                  aria-valuenow={solved}
                  className="h-1.5 overflow-hidden rounded-full bg-slate-200"
                >
                  <div className="h-full bg-indigo-600" style={{ width: `${(solved / rows.length) * 100}%` }} />
                </div>
              </summary>
              <ul className="divide-y divide-slate-200 border-t border-slate-200">
                {rows.map((exercise) => {
                  const isSolved = completed.has(exercise.id);
                  return (
                    <li key={exercise.id}>
                      <button
                        type="button"
                        onClick={() => onOpenExercise(exercise)}
                        disabled={busy}
                        className="flex w-full items-center gap-3 rounded py-3 text-left hover:bg-slate-50 disabled:opacity-60 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-indigo-600"
                      >
                        {isSolved
                          ? <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600" aria-hidden="true" />
                          : <span aria-hidden="true" className="w-5 h-5 shrink-0 rounded-full border-2 border-slate-300" />}
                        <span className="min-w-0 flex-1">
                          <span className="block break-words text-sm font-medium text-slate-900">{exercise.title}</span>
                          <span className="block text-xs text-slate-600">
                            {topicLabel(exercise.topic)} · {getExerciseKindLabel(exercise.kind)}
                          </span>
                        </span>
                        <span className="shrink-0 text-xs font-medium text-slate-600">
                          {isSolved ? 'Solved' : `${exercise.base_xp} XP to earn`}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </details>
          );
        })}
      </main>
    </div>
  );
}
