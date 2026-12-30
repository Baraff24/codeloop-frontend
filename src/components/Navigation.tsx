import { useRef } from 'react';
import { Brand } from './PublicHeader';
import { Odometer } from './Effects';
import { XP } from './Path';
import { ChevronDown, Code2, Layers, TrendingUp } from './Icons';
import { LATENCY_MODES, type LatencyModeKey } from '../types';
import { USE_MOCK, simulation } from '../services/api';
const pages = [
  ['Practice', Code2],
  ['Exercises', Layers],
  ['Progress', TrendingUp],
] as const;
export type Page = (typeof pages)[number][0];

export function Navigation({
  username,
  busy,
  page,
  xp,
  go,
  signOut,
}: {
  username: string;
  busy: boolean;
  page: Page;
  xp: number;
  go: (page: Page) => void;
  signOut: () => void;
}) {
  const account = useRef<HTMLDialogElement>(null);
  return (
    <>
      <header className="border-b border-line bg-[#10131a]">
        <div className="shell flex flex-wrap items-center justify-between gap-y-2 pt-3 sm:h-19 sm:gap-x-6 sm:pt-0 lg:gap-x-16">
          <button disabled={busy} onClick={() => go('Exercises')}>
            <Brand />
          </button>
          <nav
            aria-label="Main"
            className="order-last flex h-12 w-full justify-between sm:order-none sm:h-full sm:w-auto sm:gap-6 lg:gap-9"
          >
            {pages.map(([name, Icon]) => (
              <button
                key={name}
                disabled={busy}
                onClick={() => go(name)}
                aria-current={page === name ? 'page' : undefined}
                className="flex items-center gap-1.5 border-b-2 border-transparent text-sm font-medium text-muted hover:text-ink aria-[current=page]:border-mint aria-[current=page]:text-mint"
              >
                <Icon className="size-4 max-md:hidden" aria-hidden />
                {name}
              </button>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-3 sm:gap-5">
            <button disabled={busy} onClick={() => go('Progress')}>
              <XP value={<Odometer value={xp} />} />
            </button>
            <button
              className="sub border-l border-line pl-3 sm:pl-5"
              aria-label="Account options"
              disabled={busy}
              onClick={(ev) => {
                const menu = account.current!;
                const button = ev.currentTarget.getBoundingClientRect();
                menu.style.top = `${button.bottom + window.scrollY + 8}px`;
                menu.style.right = `${document.documentElement.clientWidth - button.right}px`;
                menu.showModal();
              }}
            >
              <span className="grid size-9 place-items-center rounded-full border border-mint/30 bg-mint/10 text-xs font-bold text-mint">
                {username.slice(0, 2).toUpperCase()}
              </span>
              <ChevronDown className="size-4" />
            </button>
          </div>
        </div>
      </header>
      <dialog
        ref={account}
        aria-label="Account"
        closedby="any"
        className="menu surface w-72 space-y-5 p-5 text-ink"
      >
        <h2 className="break-all font-semibold">{username}</h2>
        {USE_MOCK && (
          <div className="grid gap-3">
            <label>
              Demo latency{' '}
              <select
                className="btn w-full"
                onChange={(ev) => {
                  const mode = ev.target.value as LatencyModeKey;
                  void simulation().then((d) => d.setLatencyMode(mode));
                }}
              >
                {Object.values(LATENCY_MODES).map((m) => (
                  <option key={m.key} value={m.key}>
                    {m.label}
                  </option>
                ))}
              </select>
            </label>
            <button
              className="btn"
              onClick={() => {
                void simulation().then((d) => d.fastForward());
                account.current?.close();
              }}
            >
              Skip demo cooldown
            </button>
          </div>
        )}
        <div className="flex justify-between">
          <button className="btn" onClick={() => account.current?.close()}>
            Close
          </button>
          <button
            className="sub"
            onClick={() => {
              account.current?.close();
              signOut();
            }}
          >
            Sign out
          </button>
        </div>
      </dialog>
    </>
  );
}
