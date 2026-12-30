import { useState } from 'react';
import { Kind, kindName, Level, Path, XP, title, topicName, type PathProps } from '../components/Path';
import { Glide } from '../components/Effects';
import { ArrowRight, CheckCircle2 } from '../components/Icons';
import { tally } from '../utils/progress';
import type { Exercise, Session, LearningEventDetail, AdaptationDecision } from '../types';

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
          <span>Switch to level {p.new_difficulty}</span>
        </button>
        <button type="button" className="btn" disabled={busy} onClick={() => choose(false)}>
          Stay at level {p.previous_difficulty}
        </button>
      </div>
    </section>
  );
}
export function StartCard({
  resume,
  solved,
  busy,
  go,
}: {
  resume?: Exercise;
  solved: boolean;
  busy: boolean;
  go: () => void;
}) {
  return (
    <section
      aria-labelledby="start-heading"
      className="mt-6 flex flex-col gap-4 rounded-2xl border border-mint/35 bg-[#13221f] p-5 sm:flex-row sm:items-center sm:justify-between"
    >
      <div>
        <h2 id="start-heading" className="text-lg font-bold">
          {solved ? 'All exercises solved' : resume ? 'Continue: ' + title(resume) : 'Ready to practise?'}
        </h2>
        <p className="mt-1 text-sm text-muted">
          {solved
            ? 'Pick any exercise below to review it. Reviews do not earn extra XP.'
            : resume
              ? `Level ${resume.difficulty} · ${kindName(resume)}`
              : 'We pick an exercise at your level.'}
        </p>
      </div>
      {!solved && (
        <button className="btn primary" disabled={busy} onClick={go}>
          <span>{resume ? 'Continue' : 'Start practising'}</span>
          <ArrowRight className="size-4" aria-hidden />
        </button>
      )}
    </section>
  );
}
export function Library({ items, open, busy, done, children }: PathProps & { children?: React.ReactNode }) {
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
      {children}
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
function Bar({ solved, total }: { solved: number; total: number }) {
  return (
    <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-[#303847]" aria-hidden="true">
      <div className="h-full rounded-full bg-mint" style={{ width: `${(100 * solved) / total}%` }} />
    </div>
  );
}
function Overview({ items, done }: { items: Exercise[]; done: Set<string> }) {
  const levels = tally(items, done, (e) => e.difficulty).sort((a, b) => a.name - b.name);
  const skills = tally(items, done, (e) => e.skill);
  const solved = items.filter((e) => done.has(e.id)).length;
  const goal = levels.find((l) => l.solved < l.total);
  const left = goal ? goal.total - goal.solved : 0;
  return (
    <div className="my-6 grid gap-4 sm:grid-cols-2">
      <section className="surface space-y-3 p-5 sm:col-span-2" aria-label="Summary">
        <p className="text-sm text-muted">
          <strong className="text-3xl text-ink">{solved}</strong> of {items.length} exercises solved
        </p>
        <Bar solved={solved} total={items.length} />
        <p className="text-sm text-muted">
          {goal ? (
            <>
              Next goal: <strong className="text-mint">finish level {goal.name}</strong>, {left}{' '}
              {left === 1 ? 'exercise' : 'exercises'} left.
            </>
          ) : (
            'You have solved every exercise.'
          )}
        </p>
      </section>
      <section className="surface p-5">
        <h2 className="mb-4 text-lg font-semibold">Levels</h2>
        <ul className="space-y-3">
          {levels.map((l) => (
            <li key={l.name} className="flex items-center gap-4">
              <Level n={l.name} />
              <Bar {...l} />
              <span className="text-sm text-muted">
                {l.solved} / {l.total}
              </span>
            </li>
          ))}
        </ul>
      </section>
      {skills.length > 0 && (
        <section className="surface p-5">
          <h2 className="mb-4 text-lg font-semibold">Skills</h2>
          <ul className="flex flex-wrap gap-2">
            {skills.map((s) => (
              <li
                key={s.name}
                className={
                  'rounded-full border px-3 py-1.5 text-sm capitalize ' +
                  (s.solved === s.total
                    ? 'border-mint bg-mint font-semibold text-[#08231b]'
                    : s.solved
                      ? 'border-mint/40'
                      : 'border-line text-muted')
                }
              >
                {topicName(s.name)} {s.solved}/{s.total}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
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
        {path.items.length > 0 && <Overview items={path.items} done={path.done} />}
        {session ? (
          <>
            <h2 className="text-lg font-semibold">This session</h2>
            <p className="text-sm text-muted">Target level {session.current_difficulty}</p>
            <dl className="mt-3 mb-6 flex flex-wrap gap-6">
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
