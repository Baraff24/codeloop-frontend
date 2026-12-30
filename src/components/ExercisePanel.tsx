import { useRef, useState, type ReactNode } from 'react';
import { highlightPythonLine, renderInlineCode } from '../utils/codeFormat';
import { Kind, Level, title, XP } from './Path';
import type { Exercise } from '../types';
/** Exactly one blank: its answer is typed inside the code. */
export const hasGap = (e: Exercise) =>
  e.kind === 'GUIDED_COMPLETION' && e.code_snippet?.split('___').length === 2;

export default function ExercisePanel({
  e,
  completed,
  gap,
}: {
  e: Exercise;
  completed: boolean;
  gap?: ReactNode;
}) {
  const modal = useRef<HTMLDialogElement>(null);
  const [message, setMessage] = useState('');
  async function copy() {
    try {
      await navigator.clipboard.writeText(e.code_snippet!);
      setMessage('Copied');
    } catch {
      setMessage('Select the code to copy it.');
    }
  }
  const code = (field?: ReactNode) => (
    <pre className="overflow-auto py-5 pr-5 font-mono leading-[1.85]" tabIndex={0}>
      <code>
        {e.code_snippet?.split('\n').map((line, i) => (
          <span className="flex min-w-max" key={i}>
            <span
              aria-hidden
              className="w-11 shrink-0 pr-4 text-right text-slate-400 select-none sm:w-14 sm:pr-6"
            >
              {i + 1}
            </span>
            {field && line.includes('___') ? (
              <span>
                {highlightPythonLine(line.split('___')[0])}
                {field}
                {highlightPythonLine(line.split('___')[1])}
              </span>
            ) : (
              <span>{highlightPythonLine(line)}</span>
            )}
          </span>
        ))}
      </code>
    </pre>
  );
  return (
    <section>
      <h1 className="headline">{title(e)}</h1>
      <div className="mt-4 flex flex-wrap items-center gap-3 font-medium sm:gap-4">
        <Level n={e.difficulty} />
        <span className="h-4 border-r border-line" />
        <Kind e={e} />
        <span className="h-4 border-r border-line" />
        {completed ? (
          <span className="text-sm text-mint">Completed · Review</span>
        ) : (
          <XP value={'+' + e.base_xp} />
        )}
      </div>
      <p className="mt-7 mb-4 text-base leading-relaxed whitespace-pre-wrap sm:text-lg">
        {renderInlineCode(e.prompt)}
      </p>
      {e.code_snippet && (
        <div className="overflow-hidden rounded-xl border border-line bg-[#10131b]">
          <div className="flex items-center gap-2 border-b border-line bg-[#191e28] px-4 py-2 text-sm">
            <svg aria-hidden width="19" height="19" viewBox="0 0 24 24">
              <path fill="#65adf1" d="M6 6V4Q6 1 12 1t6 3v5q0 3-3 3H9q-4 0-4 5H3Q0 17 0 12t3-5h10V6Z" />
              <circle cx="9" cy="4" r="1" />
              <path fill="#ffd367" d="M18 18v2q0 3-6 3t-6-3v-5q0-2 3-2h6q4 0 4-6h2q3 0 3 5t-3 5H11v1Z" />
              <circle cx="15" cy="20" r="1" />
            </svg>
            <span className="font-mono">main.py</span>
            <span className="ml-auto text-xs text-muted" role="status">
              {message}
            </span>
            <button onClick={copy} className="sub p-2" aria-label="Copy code">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M9 9h12v12H9z M15 5V3H3v12h2" />
              </svg>
            </button>
            <button onClick={() => modal.current?.showModal()} className="sub p-2" aria-label="Enlarge code">
              <svg
                width="17"
                height="17"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
              >
                <path d="M9 4H4v5M15 4h5v5M9 20H4v-5M20 15v5h-5" />
              </svg>
            </button>
          </div>
          <div className="text-sm sm:text-[17px]">{code(gap)}</div>
          <dialog
            ref={modal}
            aria-label="Enlarged code"
            className="surface m-auto w-[92%] max-w-4xl p-4 text-xl text-ink backdrop:bg-black/75"
          >
            <div className="flex items-center justify-between">
              main.py
              <button className="btn" onClick={() => modal.current?.close()}>
                Close
              </button>
            </div>
            {code()}
          </dialog>
        </div>
      )}
    </section>
  );
}
