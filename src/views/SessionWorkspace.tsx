import { useState } from 'react';
import { Kind, Level, Path, XP, title, topicName, type PathProps } from '../components/Path';
import { Glide } from '../components/Effects';
import { CheckCircle2 } from '../components/Icons';
import type { Session, LearningEventDetail, AdaptationDecision } from '../types';

export function Proposal({
  proposal: p,
  choose,
  busy,
}: {
  proposal?: AdaptationDecision | null;
  choose: (accept: boolean) => void;
  busy: boolean;
}) {
  if (!p) return null;
  return (
    <section
      aria-label="Level suggestion"
      className="my-4 space-y-3 rounded-xl border border-violet-400/25 bg-violet-400/10 p-5"
    >
      <h2 className="font-bold text-violet-200">Try level {p.new_difficulty} next?</h2>
      <p className="text-sm leading-6 text-slate-200">{p.reason} Your current exercise stays open.</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="btn primary" disabled={busy} onClick={() => choose(true)}>
          Switch to level {p.new_difficulty}
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => choose(false)}>
          Stay at level {p.previous_difficulty}
        </button>
      </div>
    </section>
  );
}
export function Library({ items, open, busy, done }: PathProps) {
  const [filter, setFilter] = useState('All'),
    [topic, setTopic] = useState('');
  const topics = [...new Set(items.map((e) => e.topic))];
  const shown = items.filter(
    (e) =>
      (!topic || e.topic === topic) &&
      (filter === 'All' ||
        filter === 'Level ' + e.difficulty ||
        (filter === 'Unfinished' && !done.has(e.id))),
  );
  return (
    <section>
      <h1 className="headline">Exercise library</h1>
      <div className="relative my-6 flex flex-wrap gap-2">
        {topics.length > 1 && (
          <select
            value={topic}
            onChange={(ev) => setTopic(ev.target.value)}
            aria-label="Topic"
            className="btn"
          >
            <option value="">All topics</option>
            {topics.map((t) => (
              <option key={t} value={t}>
                {topicName(t)}
              </option>
            ))}
          </select>
        )}
        {['All', 'Level 1', 'Level 2', 'Level 3', 'Unfinished'].map((f) => (
          <button
            key={f}
            onClick={() => setFilter(f)}
            aria-pressed={filter === f}
            className="btn aria-pressed:text-mint"
          >
            {f}
          </button>
        ))}
        <Glide on={filter} />
      </div>
      <div className="surface divide-y divide-line overflow-hidden">
        {shown.map((e) => (
          <button
            key={e.id}
            disabled={busy}
            onClick={() => open(e)}
            className="flex w-full items-center gap-3 px-4 py-5 text-left hover:bg-white/5 sm:px-6"
          >
            {done.has(e.id) ? (
              <CheckCircle2 className="size-5 text-mint" aria-label="Completed" />
            ) : (
              <span className="size-5 shrink-0 rounded-full border border-slate-500" />
            )}
            <span className="flex-1 font-semibold">
              {title(e)}
              <small className="mt-1 block font-normal text-muted capitalize">
                {topicName(e.topic)}
                {e.skill ? ' · ' + e.skill : ''}
              </small>
            </span>
            <span className="hidden w-1/4 md:block">
              <Kind e={e} />
            </span>
            <Level n={e.difficulty} />
            <span className="hidden w-24 text-right text-sm text-muted sm:block">
              {done.has(e.id) ? 'Review' : <XP value={'+' + e.base_xp} />}
            </span>
          </button>
        ))}
        {!shown.length && (
          <p className="p-6 text-muted">No exercises match these filters. Choose a level to review.</p>
        )}
      </div>
    </section>
  );
}
export function Progress({
  session,
  events,
  children,
  ...path
}: PathProps & { session?: Session; events: LearningEventDetail[]; children: React.ReactNode }) {
  const attempts = events.filter((h) => h.kind !== 'HINT_REQUESTED'),
    solved = new Set(attempts.filter((h) => h.kind === 'ATTEMPT_CORRECT').map((h) => h.exercise_id));
  const stats = [
    ['Solved', solved.size],
    ['Attempts', attempts.length],
    ['Hints released', events.filter((h) => h.decision?.hint).length],
    ['Session XP', session?.session_xp_earned],
  ];
  return (
    <div className="columns">
      <section>
        <h1 className="headline">{session?.status === 'CLOSED' ? 'Session complete' : 'Your progress'}</h1>
        {session ? (
          <>
            <dl className="my-6 flex flex-wrap gap-6">
              {stats.map(
                ([label, value]) =>
                  value !== undefined && (
                    <div key={label}>
                      <dt className="text-sm text-muted">{label}</dt>
                      <dd className="text-3xl font-semibold">{value}</dd>
                    </div>
                  ),
              )}
            </dl>
            <p className="mb-5 text-sm text-muted">
              Target level {session.current_difficulty} · {path.done.size} exercises completed overall
            </p>
          </>
        ) : (
          <p className="my-5 text-muted">Choose an exercise to start your session.</p>
        )}
        {children}
        <div className="surface mt-5 divide-y divide-line px-5">
          <h2 className="py-4 text-lg font-semibold">Session activity</h2>
          {!events.length && <p className="py-4 text-muted">Your attempts will appear here.</p>}
          {[...events].reverse().map((h) => {
            const e = path.items.find((i) => i.id === h.exercise_id),
              d = h.decision;
            return (
              <div key={h.id} className="flex flex-wrap justify-between gap-2 py-4 text-sm">
                <span>{e ? title(e) : 'Archived exercise'}</span>
                <span className={h.kind === 'ATTEMPT_CORRECT' ? 'text-mint' : 'text-muted'}>
                  {h.kind === 'ATTEMPT_CORRECT'
                    ? 'Correct'
                    : h.kind === 'HINT_REQUESTED'
                      ? 'Hint requested'
                      : 'Try again'}
                </span>
                {d && d.response_status !== 'NOT_REQUIRED' && (
                  <p className="w-full text-violet-200">
                    Level {d.new_difficulty} ·{' '}
                    {
                      {
                        ACCEPTED: 'Accepted',
                        DECLINED: 'Declined',
                        PENDING: 'Awaiting choice',
                        EXPIRED: 'Expired',
                        LEGACY: 'Applied automatically',
                      }[d.response_status]
                    }
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </section>
      <Path {...path} />
    </div>
  );
}
