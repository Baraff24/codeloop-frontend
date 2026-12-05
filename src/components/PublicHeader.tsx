import type { ReactNode } from 'react';
import { Code2 } from './Icons.tsx';

export default function PublicHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="border-b border-slate-200/80 bg-white/90">
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
        <a
          href="/"
          className="inline-flex items-center gap-2.5 rounded-lg text-base font-semibold tracking-tight text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-indigo-600"
        >
          <span className="rounded-lg bg-indigo-600 p-1.5 text-white">
            <Code2 className="size-4" aria-hidden="true" />
          </span>
          CodeLoop
        </a>
        {children}
      </div>
    </header>
  );
}
