import { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Code2,
  ListChecks,
  Loader2,
  LogOut,
  Play,
} from '../components/Icons.tsx';
import ProgressSummary from '../components/ProgressSummary.tsx';
import { getExercises } from '../services/api.ts';
import type {
  Exercise,
  ProgressResponse,
  Session,
  StudentProfile,
  User,
} from '../types/index.ts';
import {
  getDifficultyBadgeClasses,
  getExerciseKindMeta,
} from '../utils/badgeStyles.ts';

const TOPICS = [
  'Loops & Ranges',
  'List Slicing & Mutability',
  'Functions & Recursion',
];

const DIFFICULTIES = [
  { value: '', label: 'All Levels' },
  { value: '1', label: 'Level 1' },
  { value: '2', label: 'Level 2' },
  { value: '3', label: 'Level 3' },
];

export interface DashboardViewProps {
  user: User | null;
  profile: StudentProfile | null;
  progress: ProgressResponse;
  allExercisesCount: number;
  activeSession: Session | null;
  onStartSession: () => void;
  onOpenExercise: (exercise: Exercise) => void;
  onLogout: () => void;
  isStartingSession: boolean;
}

export default function DashboardView({
  user,
  profile,
  progress,
  allExercisesCount,
  activeSession,
  onStartSession,
  onOpenExercise,
  onLogout,
  isStartingSession,
}: DashboardViewProps) {
  const [selectedTopic, setSelectedTopic] = useState('');
  const [selectedDifficulty, setSelectedDifficulty] = useState('');
  const [exercises, setExercises] = useState<Exercise[]>([]);
  const [isLoadingExercises, setIsLoadingExercises] = useState(true);
  const [loadError, setLoadError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setIsLoadingExercises(true);
    setLoadError('');

    getExercises({
      topic: selectedTopic,
      difficulty: selectedDifficulty,
    })
      .then((list) => {
        if (!cancelled) {
          setExercises(list);
          setIsLoadingExercises(false);
        }
      })
      .catch((err: unknown) => {
        if (!cancelled) {
          setLoadError(
            err instanceof Error && err.message ? err.message : 'Unable to load exercises.'
          );
          setIsLoadingExercises(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTopic, selectedDifficulty]);

  const completedSet = new Set(progress?.completed_exercise_ids || []);
  const targetDifficulty =
    activeSession?.current_difficulty ?? profile?.initial_difficulty ?? 1;

  return (
    <div className="min-h-screen bg-app-canvas flex flex-col">
      <header className="sticky top-0 z-30 h-14 bg-white/80 backdrop-blur-md border-b border-slate-200/80">
        <div className="max-w-6xl mx-auto h-full px-4 sm:px-6 flex items-center justify-between gap-8">
          <div className="flex items-center gap-2.5 shrink-0">
            <div className="bg-indigo-600 text-white p-1.5 rounded-lg shadow-xs shrink-0">
              <Code2 className="w-4 h-4" aria-hidden="true" />
            </div>
            <span className="text-base font-semibold tracking-tight text-slate-900 whitespace-nowrap">
              CodeLoop
            </span>
          </div>

          <nav
            aria-label="Primary navigation"
            className="hidden sm:flex items-center gap-6 text-sm font-medium text-slate-600"
          >
            <span className="text-slate-900 whitespace-nowrap">Dashboard</span>
            {activeSession && (
              <button
                type="button"
                onClick={() => onStartSession()}
                className="text-indigo-600 hover:text-indigo-700 transition-colors whitespace-nowrap focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 rounded"
              >
                Resume Active Session
              </button>
            )}
          </nav>

          <div className="flex items-center gap-3 shrink-0">
            <span className="hidden md:inline text-xs font-mono text-slate-600 whitespace-nowrap">
              {user?.username}
            </span>
            <button
              type="button"
              onClick={onLogout}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
            >
              <LogOut className="w-3.5 h-3.5 text-slate-500" aria-hidden="true" />
              <span>Sign out</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 pb-24 space-y-8">
        {/* Hero Band with subtle dot-grid framing + Primary Session CTA */}
        <div className="rounded-2xl bg-dot-grid border border-slate-200/70 p-6 sm:p-7 space-y-6">
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
            <div className="space-y-1.5">
              <h1 className="text-2xl sm:text-[28px] font-semibold tracking-tight text-slate-900">
                Practice Dashboard
              </h1>
              <p className="text-sm text-slate-600 max-w-xl">
                Start an adaptive session or pick any exercise below to practice Python fundamentals at your own pace.
              </p>
            </div>

            <button
              type="button"
              onClick={() => onStartSession()}
              disabled={isStartingSession}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white shadow-sm shadow-indigo-600/20 hover:bg-indigo-700 active:scale-[0.99] disabled:opacity-50 transition-all whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              {isStartingSession ? (
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              ) : (
                <Play className="w-4 h-4" aria-hidden="true" />
              )}
              <span>
                {activeSession ? 'Resume Practice Session' : 'Start Practice Session'}
              </span>
            </button>
          </div>

          {/* 3 Elevated Progress Summary Stat Cards */}
          <ProgressSummary
            totalXp={progress?.total_xp ?? 0}
            completedCount={progress?.completed_exercise_ids?.length ?? 0}
            totalExercises={allExercisesCount || exercises.length || 9}
            targetDifficulty={targetDifficulty}
          />
        </div>

        {/* Exercise Catalogue Section */}
        <section aria-labelledby="catalogue-heading" className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-baseline gap-2.5">
              <h2
                id="catalogue-heading"
                className="text-base font-semibold tracking-tight text-slate-900"
              >
                Exercise Catalogue
              </h2>
              <span className="text-xs font-mono tabular-nums text-slate-500">
                {exercises.length} {exercises.length === 1 ? 'exercise' : 'exercises'}
              </span>
            </div>

            {/* Polished Topic Dropdown + Segmented Level Filter */}
            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label
                  htmlFor="topic-filter"
                  className="text-xs font-medium text-slate-600 whitespace-nowrap"
                >
                  Topic
                </label>
                <select
                  id="topic-filter"
                  value={selectedTopic}
                  onChange={(e) => setSelectedTopic(e.target.value)}
                  className="rounded-lg border border-slate-200/90 bg-white px-3 py-1.5 text-xs font-medium text-slate-800 shadow-xs hover:border-slate-300 focus:outline-none focus:border-indigo-500 focus:ring-2 focus:ring-indigo-500/20 transition-all"
                >
                  <option value="">All Topics</option>
                  {TOPICS.map((topic) => (
                    <option key={topic} value={topic}>
                      {topic}
                    </option>
                  ))}
                </select>
              </div>

              <div
                role="group"
                aria-label="Filter by difficulty level"
                className="inline-flex items-center gap-1 p-1 rounded-lg bg-slate-200/60"
              >
                {DIFFICULTIES.map((diff) => {
                  const isActive = selectedDifficulty === diff.value;
                  return (
                    <button
                      key={diff.value || 'all'}
                      type="button"
                      aria-pressed={isActive}
                      onClick={() => setSelectedDifficulty(diff.value)}
                      className={`px-3 py-1 text-xs font-medium rounded-md transition-all whitespace-nowrap shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 ${
                        isActive
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {diff.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {loadError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-200 border-l-4 border-l-rose-500 bg-rose-50 px-4 py-3 text-sm text-rose-800"
            >
              {loadError}
            </div>
          )}

          {isLoadingExercises ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((n) => (
                <div
                  key={n}
                  className="h-44 rounded-xl border border-slate-200/80 bg-white p-5 shadow-xs animate-pulse space-y-3"
                >
                  <div className="h-4 w-2/3 bg-slate-100 rounded" />
                  <div className="h-5 w-1/2 bg-slate-100 rounded-full" />
                  <div className="h-3 w-full bg-slate-100 rounded" />
                </div>
              ))}
            </div>
          ) : exercises.length === 0 ? (
            <div className="rounded-xl border border-slate-200/80 bg-white p-10 shadow-xs text-center space-y-3">
              <p className="text-sm font-medium text-slate-900">
                No exercises match the selected filters
              </p>
              <p className="text-xs text-slate-500">
                Reset the topic or difficulty filter to browse all available practice exercises.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSelectedTopic('');
                  setSelectedDifficulty('');
                }}
                className="inline-flex items-center rounded-lg border border-slate-200 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 shadow-xs hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600"
              >
                Clear filters
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {exercises.map((exercise) => {
                const isCompleted = completedSet.has(exercise.id);
                const kindMeta = getExerciseKindMeta(exercise.kind);
                const KindIcon = kindMeta.isQuiz ? ListChecks : Code2;

                return (
                  <button
                    key={exercise.id}
                    type="button"
                    onClick={() => onOpenExercise(exercise)}
                    disabled={isStartingSession}
                    className="group text-left bg-white border border-slate-200/80 rounded-xl shadow-xs overflow-hidden flex flex-col justify-between hover:border-indigo-300 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2 disabled:opacity-60"
                  >
                    <div className="p-5 space-y-3 w-full">
                      <div className="flex items-start justify-between gap-2">
                        <div className="space-y-1 min-w-0">
                          <p className="text-[11px] font-medium text-slate-500 truncate">
                            {exercise.topic}
                          </p>
                          <h3 className="text-sm font-semibold text-slate-900 group-hover:text-indigo-700 transition-colors">
                            {exercise.title}
                          </h3>
                        </div>
                        <ArrowRight
                          className="w-4 h-4 text-slate-400 group-hover:text-indigo-600 shrink-0 mt-1 transition-transform duration-200 group-hover:translate-x-0.5"
                          aria-hidden="true"
                        />
                      </div>

                      {/* Semantic Difficulty & Kind Pill Badges */}
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium font-mono tabular-nums whitespace-nowrap ${getDifficultyBadgeClasses(
                            exercise.difficulty
                          )}`}
                        >
                          Level {exercise.difficulty}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium whitespace-nowrap ${kindMeta.classes}`}
                        >
                          <KindIcon className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>{kindMeta.label}</span>
                        </span>
                      </div>

                      <p className="text-xs leading-relaxed text-slate-600 line-clamp-2">
                        {exercise.prompt.replace(/`/g, '')}
                      </p>
                    </div>

                    {/* Styled Footer Strip */}
                    <div className="w-full px-5 py-3 bg-slate-50/75 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                      {isCompleted ? (
                        <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-200/80 bg-emerald-50 px-2.5 py-0.5 text-[11px] font-medium text-emerald-700 whitespace-nowrap">
                          <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden="true" />
                          <span>Completed</span>
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-500 whitespace-nowrap">
                          <span
                            aria-hidden="true"
                            className="w-1.5 h-1.5 rounded-full bg-slate-300 shrink-0"
                          />
                          <span>Not started</span>
                        </span>
                      )}

                      <span
                        className={`inline-flex items-center rounded-full border px-2.5 py-0.5 font-mono text-[11px] font-semibold tabular-nums whitespace-nowrap ${
                          isCompleted
                            ? 'border-slate-200 bg-white text-slate-500'
                            : 'border-indigo-200/80 bg-indigo-50/80 text-indigo-700'
                        }`}
                      >
                        {isCompleted ? 'Practice · 0 XP' : `+${exercise.base_xp} XP`}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </section>
      </main>
    </div>
  );
}
