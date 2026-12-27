import { ArrowRight, Award, CheckCircle2, Code2, Lightbulb } from '../components/Icons.tsx';
import { Decode } from '../components/Effects.tsx';
import PublicHeader from '../components/PublicHeader.tsx';
import { highlightPythonLine } from '../utils/codeFormat.tsx';

const example = [
  'def count_even(numbers):',
  '    return sum(n % 2 == 0 for n in numbers)',
  '',
  'print(count_even([2, 5, 6, 9]))',
];

const features = [
  { title: 'Practice Python', detail: 'Predict outputs and complete short snippets.', icon: Code2 },
  { title: 'Get hints', detail: 'Ask for a hint when you get stuck.', icon: Lightbulb },
  { title: 'Track progress', detail: 'See what you’ve completed and earn XP.', icon: Award },
];

export default function HomeView({ demo }: { demo: boolean }) {
  return (
    <div className="min-h-screen bg-canvas bg-dot-grid">
      <PublicHeader>
        <a
          href="/login"
          className="rounded-lg border border-line bg-panel px-4 py-2 text-sm font-semibold text-ink hover:border-indigo-200 hover:text-mint focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
        >
          Sign in
        </a>
      </PublicHeader>

      <main className="mx-auto max-w-6xl px-5 py-12 sm:px-8 sm:py-18 lg:py-24">
        <section className="grid items-center gap-10 lg:grid-cols-[1fr_1.1fr] lg:gap-16" aria-labelledby="home-heading">
          <div className="max-w-xl">
            <h1 id="home-heading" className="text-4xl font-semibold leading-[1.07] tracking-tight text-ink sm:text-6xl">
              Build confidence<br className="hidden sm:block" /> <span className="text-mint"><Decode text="in Python." /></span>
            </h1>
            <p className="mt-5 max-w-md text-base leading-relaxed text-muted sm:text-lg">
              Work through short exercises with instant feedback. Choose when to take on a harder challenge or revisit a concept.
            </p>
            <a
              href={demo ? '/login' : '/register'}
              className="mt-7 inline-flex items-center justify-center gap-2.5 rounded-lg bg-mint px-5 py-3 text-sm font-semibold text-[#08231b] shadow-sm shadow-violet-400/20 hover:bg-emerald-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-violet-400"
            >
              {demo ? 'Try the demo' : 'Create an account'}
              <ArrowRight className="size-4" aria-hidden="true" />
            </a>
          </div>

          <figure className="min-w-0 overflow-hidden rounded-2xl bg-zinc-950 text-white shadow-xl shadow-slate-900/15 ring-1 ring-zinc-800">
            <figcaption className="flex items-center justify-between gap-4 border-b border-zinc-800 bg-zinc-900 px-4 py-3 sm:px-6">
              <span className="flex items-center gap-2 font-mono text-xs font-medium text-zinc-200">
                <Code2 className="size-4 text-indigo-300" aria-hidden="true" />
                count_even.py
              </span>
              <span className="font-mono text-xs text-zinc-400">Python 3</span>
            </figcaption>
            <pre className="overflow-x-auto px-4 py-5 font-mono text-xs leading-7 sm:px-6 sm:text-sm">
              <code>
                {example.map((line, index) => (
                  <span key={index} className="flex">
                    <span className="mr-3 w-4 shrink-0 select-none text-right text-zinc-500" aria-hidden="true">
                      {index + 1}
                    </span>
                    <span>{highlightPythonLine(line)}</span>
                  </span>
                ))}
              </code>
            </pre>
            <div className="flex items-center gap-2.5 border-t border-zinc-800 bg-zinc-900 px-4 py-3 text-sm text-zinc-300 sm:px-6">
              <CheckCircle2 className="size-4 shrink-0 text-emerald-400" aria-hidden="true" />
              Expected output <code className="rounded bg-zinc-800 px-2 py-0.5 text-emerald-300">2</code>
            </div>
          </figure>
        </section>

        <ul className="mt-12 grid gap-5 border-t border-line pt-7 sm:grid-cols-3 sm:gap-6 lg:mt-20">
          {features.map(({ title, detail, icon: Icon }) => (
            <li key={title} className="flex items-start gap-3">
              <span className="rounded-lg bg-mint/10 p-2 text-mint">
                <Icon className="size-4" aria-hidden="true" />
              </span>
              <div>
                <h2 className="text-sm font-semibold text-ink">{title}</h2>
                <p className="mt-1 text-sm leading-relaxed text-muted">{detail}</p>
              </div>
            </li>
          ))}
        </ul>
      </main>
    </div>
  );
}
