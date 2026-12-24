import type { ReactNode } from 'react';
export function Brand() {
  return (
    <span className="flex items-center gap-2 text-xl font-bold tracking-[-.055em]">
      <svg viewBox="0 0 42 32" width="39" height="32" fill="none" className="text-mint" aria-hidden="true">
        <path
          d="M17 11 13 7Q11 5 9 7L2 14Q0 16 2 18L9 25Q11 27 13 25L29 7Q31 5 33 7L40 14Q42 16 40 18L33 25Q31 27 29 25L25 21"
          stroke="currentColor"
          strokeWidth="4"
          strokeLinecap="round"
          transform="translate(2 1.6) scale(.9)"
        />
      </svg>
      CodeLoop
    </span>
  );
}
export default function PublicHeader({ children }: { children?: ReactNode }) {
  return (
    <header className="border-b border-line bg-[#10131a]">
      <div className="shell flex h-18 items-center justify-between">
        <a href="/">
          <Brand />
        </a>
        {children}
      </div>
    </header>
  );
}
