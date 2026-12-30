import { useEffect, useRef, useState, type ReactNode } from 'react';
import { landscape, STARS } from '../utils/landscape';
import type { Exercise } from '../types';
import { CheckCircle2, ChevronDown, Code2, ListChecks } from './Icons';
export const title = (e: Exercise) => e.title.replace(/^\d+\.\s*/, '');
export const topicName = (s?: string) =>
  s === 'python-basics' ? 'Python Basics' : s?.replaceAll('-', ' ') || 'All topics';
export function Level({ n }: { n: number }) {
  return (
    <span
      className={
        'inline-flex items-center gap-2 text-sm whitespace-nowrap ' +
        ['', 'text-mint', 'text-orange-300', 'text-violet-300'][n]
      }
    >
      <svg width="17" height="16" aria-hidden="true">
        {[1, 2, 3].map((i) => (
          <rect
            key={i}
            x={i * 5 - 4}
            y={15 - i * 4.5}
            width="3.3"
            height={i * 4.5}
            rx="1"
            fill="currentColor"
            opacity={i <= n ? 1 : 0.25}
          />
        ))}
      </svg>
      Level {n}
    </span>
  );
}
export const kindName = (e: Exercise) => (e.kind === 'CODE_QUIZ' ? 'Code quiz' : 'Guided completion');
export function Kind({ e }: { e: Exercise }) {
  const Icon = e.kind === 'CODE_QUIZ' ? Code2 : ListChecks;
  return (
    <span className="inline-flex items-center gap-2 text-sm text-muted">
      <Icon className="size-4" aria-hidden />
      {kindName(e)}
    </span>
  );
}
export function XP({ value }: { value: ReactNode }) {
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap text-sm font-semibold text-gold">
      <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
        <path d="M14 1 3 14h8l-1 9L21 10h-8z" />
      </svg>
      {value} XP
    </span>
  );
}
export interface PathProps {
  items: Exercise[];
  done: Set<string>;
  current?: string;
  open: (e: Exercise) => void;
  busy: boolean;
}
export function Path({ items, done, current, open, busy }: PathProps) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const count = items.filter((e) => done.has(e.id)).length;
  const lit = items.length ? Math.floor((count * STARS.length) / items.length) : 0;
  const [litBefore] = useState(lit);
  const star = lit > litBefore && STARS[lit - 1];
  useEffect(() => {
    if (canvas.current && items.length) landscape(canvas.current, lit);
  }, [lit, items.length]);
  if (!items.length) return null;
  return (
    <aside className="surface mx-auto w-full max-w-[530px] overflow-hidden" aria-label="Exercise path">
      <div className="relative" aria-hidden="true">
        <canvas
          width={204}
          height={80}
          ref={canvas}
          className="w-full bg-[#142236] [image-rendering:pixelated]"
        />
        {star && (
          // Hidden once done, or it would play again whenever this page is shown.
          <svg
            key={lit}
            viewBox="0 0 24 24"
            className="twinkle"
            style={{ left: `${(star[0] + 0.5) / 2.04}%`, top: `${(star[1] + 0.5) / 0.8}%` }}
            onAnimationEnd={(ev) => (ev.currentTarget.style.display = 'none')}
          >
            <path d="M12 0 14 10 24 12 14 14 12 24 10 14 0 12 10 10Z" fill="currentColor" />
          </svg>
        )}
      </div>
      <div className="px-5 pt-5 pb-4">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-lg font-bold tracking-tight capitalize">
            {topicName(items.every((e) => e.topic === items[0].topic) ? items[0].topic : '')}
          </h2>
          <span className="font-mono text-sm text-muted">
            {count} / {items.length}
          </span>
        </div>
        <div className="mt-3 flex gap-1" aria-hidden="true">
          {items.map((e, i) => (
            <div
              key={e.id}
              className={'h-1.5 flex-1 rounded-full ' + (i < count ? 'bg-mint' : 'bg-[#303847]')}
            />
          ))}
        </div>
      </div>
      <div className="grid gap-0.5 px-2.5 pb-3">
        {items.map((e) => {
          const selected = current === e.id,
            complete = done.has(e.id);
          return (
            <button
              type="button"
              disabled={busy}
              key={e.id}
              aria-current={selected ? 'step' : undefined}
              onClick={() => open(e)}
              className={
                'step relative flex min-h-11 items-center gap-3 rounded-lg px-3 text-left text-sm ' +
                (selected ? 'bg-[#19312f] font-semibold text-mint' : 'text-[#c6cede] hover:bg-white/5')
              }
            >
              {complete ? (
                <CheckCircle2 className="size-5 text-mint" aria-label="Completed" />
              ) : (
                <span
                  aria-hidden
                  className={
                    'size-5 shrink-0 rounded-full border ' +
                    (selected
                      ? 'border-2 border-mint bg-mint shadow-[inset_0_0_0_4px_#19312f]'
                      : 'border-slate-600')
                  }
                />
              )}
              {title(e)}
              {selected && <ChevronDown className="ml-auto size-4 -rotate-90" aria-hidden />}
            </button>
          );
        })}
      </div>
    </aside>
  );
}
