import React from 'react';

export function generateUuid(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Safely renders inline backtick code spans (`code`) as React elements.
 * Never uses dangerouslySetInnerHTML.
 */
export function renderInlineCode(text: string | null | undefined): React.ReactNode {
  if (!text) return null;
  const parts = String(text).split(/(`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('`') && part.endsWith('`') && part.length >= 2) {
      return (
        <code
          key={idx}
          className="font-mono text-[0.875em] px-1.5 py-0.5 rounded bg-zinc-100 text-zinc-900 border border-zinc-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const PYTHON_KEYWORDS = new Set([
  'def',
  'return',
  'for',
  'in',
  'if',
  'elif',
  'else',
  'while',
  'is',
  'not',
  'and',
  'or',
  'None',
  'True',
  'False',
  'import',
  'from',
  'as',
  'pass',
  'break',
  'continue',
]);

const PYTHON_BUILTINS = new Set([
  'range',
  'print',
  'len',
  'list',
  'int',
  'str',
  'dict',
  'set',
  'sum',
  'min',
  'max',
  'enumerate',
]);

const TOKEN_REGEX =
  /(#.*$|f?"(?:\\.|[^"\\])*"|f?'(?:\\.|[^'\\])*'|\b\d+\b|\b[A-Za-z_][A-Za-z0-9_]*\b)/g;

/**
 * Pure React syntax highlighter for Python code snippets on dark zinc-950 surfaces.
 */
export function highlightPythonLine(line: string): React.ReactNode {
  if (!line) return '\u00A0';
  const tokens: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  TOKEN_REGEX.lastIndex = 0;

  while ((match = TOKEN_REGEX.exec(line)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(
        <React.Fragment key={`plain-${lastIndex}`}>
          {line.slice(lastIndex, match.index)}
        </React.Fragment>
      );
    }
    const token = match[0];
    let cls = 'text-zinc-100';
    if (token.startsWith('#')) {
      cls = 'text-zinc-500 italic';
    } else if (
      token.startsWith('"') ||
      token.startsWith("'") ||
      token.startsWith('f"') ||
      token.startsWith("f'")
    ) {
      cls = 'text-emerald-300';
    } else if (/^\d+$/.test(token)) {
      cls = 'text-amber-300';
    } else if (PYTHON_KEYWORDS.has(token)) {
      cls = 'text-indigo-300 font-medium';
    } else if (PYTHON_BUILTINS.has(token)) {
      cls = 'text-sky-300';
    }
    tokens.push(
      <span key={`tok-${match.index}`} className={cls}>
        {token}
      </span>
    );
    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    tokens.push(
      <React.Fragment key={`tail-${lastIndex}`}>{line.slice(lastIndex)}</React.Fragment>
    );
  }
  return tokens;
}
