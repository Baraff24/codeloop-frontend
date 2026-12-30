import { useEffect, useLayoutEffect, useRef, useState } from 'react';

const GLYPHS = '<>{}[]()=+*/#_01';
const FRAMES_PER_LETTER = 3;

/** Scrambled letters resolve into the text, once. The hidden real text keeps the layout still. */
export function Decode({ text }: { text: string }) {
  const last = text.length * FRAMES_PER_LETTER;
  const [frame, setFrame] = useState(() =>
    window.matchMedia('(prefers-reduced-motion: reduce)').matches ? last : 0,
  );
  useEffect(() => {
    if (frame >= last) return;
    const timer = setTimeout(() => setFrame(frame + 1), 40);
    return () => clearTimeout(timer);
  }, [frame, last]);
  if (frame >= last) return <span className="inline-block whitespace-nowrap">{text}</span>;
  return (
    <span className="relative inline-block whitespace-nowrap">
      <span className="opacity-0">{text}</span>
      <span className="absolute inset-0" aria-hidden="true">
        {[...text].map((c, i) =>
          c === ' ' || i < Math.floor(frame / FRAMES_PER_LETTER)
            ? c
            : GLYPHS[Math.floor(Math.random() * GLYPHS.length)],
        )}
      </span>
    </span>
  );
}

/** Each digit rolls to its new value. */
export function Odometer({ value }: { value: number }) {
  const digits = [...String(value)];
  return (
    <span className="relative inline-flex">
      <span className="sr-only">{value}</span>
      {digits.map((d, i) => (
        // Keyed from the right, so the units stay the units when 90 becomes 100.
        <span key={digits.length - i} aria-hidden="true" className="relative h-[1lh] overflow-hidden">
          {/* Sets the width: digits are not equally wide in this font. */}
          <span className="opacity-0">{d}</span>
          <span className="odometer-digit" style={{ '--digit': d } as React.CSSProperties}>
            {[...'0123456789'].map((n) => (
              <span key={n} className="block">
                {n}
              </span>
            ))}
          </span>
        </span>
      ))}
    </span>
  );
}

/** Highlight that slides to the selected sibling. The parent must be `relative`; `on` is the selection. */
export function Glide({ on, className = '' }: { on: string; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  useLayoutEffect(() => {
    const pill = ref.current!;
    const box = pill.parentElement!;
    const target = box.querySelector<HTMLElement>('[aria-pressed="true"], label:has(:checked)');
    pill.hidden = !target;
    if (!target) return;
    const place = () => {
      const { offsetTop: top, offsetLeft: left, offsetWidth: width, offsetHeight: height } = target;
      // The front edge leads, the back edge catches up (see .glide).
      pill.dataset.forward = String(top === pill.offsetTop ? left > pill.offsetLeft : top > pill.offsetTop);
      pill.style.inset = `${top}px ${box.clientWidth - left - width}px ${box.clientHeight - top - height}px ${left}px`;
    };
    place();
    const resized = new ResizeObserver(place);
    resized.observe(box);
    resized.observe(target);
    return () => resized.disconnect();
  }, [on]);
  return <span ref={ref} className={'glide ' + className} aria-hidden="true" />;
}

const REACH = 24;

/** Every green button leans towards a nearby mouse; its label leans a little further (see index.css). */
export function startMagnets() {
  function lean(ev: PointerEvent) {
    const over = ev.target instanceof Element && ev.target.closest('a, button, input, select, textarea, label');
    const modal = document.querySelector('dialog[open]');
    for (const el of document.querySelectorAll<HTMLElement>('.primary')) {
      const box = el.getBoundingClientRect();
      const x = (ev.clientX - box.left - box.width / 2) / (box.width / 2 + REACH);
      const y = (ev.clientY - box.top - box.height / 2) / (box.height / 2 + REACH);
      const near =
        ev.type === 'pointermove' &&
        ev.pointerType === 'mouse' &&
        Math.max(Math.abs(x), Math.abs(y)) < 1 &&
        // Never slide under a pointer that is aiming at the control next to it.
        (!over || over === el) &&
        (!modal || modal.contains(el)) &&
        !el.matches(':disabled');
      el.style.setProperty('--x', near ? `${x * 12}px` : '0px');
      el.style.setProperty('--y', near ? `${y * 6}px` : '0px');
    }
  }
  window.addEventListener('pointermove', lean);
  document.documentElement.addEventListener('pointerleave', lean);
}

/** Outline of the exercise library, shown while it loads. */
export function Skeleton() {
  return (
    <div aria-hidden="true">
      <div className="h-25 border-b border-line bg-[#10131a] sm:h-19" />
      <div className="shell">
        <div className="flex h-17 items-center sm:h-22">
          <div className="skeleton h-5 w-44" />
        </div>
        <div className="skeleton h-9 w-64 sm:h-12" />
        <div className="skeleton mt-6 h-38 sm:h-23" />
        <div className="my-6 flex flex-wrap gap-2">
          {[0, 1, 2, 3, 4].map((n) => (
            <div key={n} className="skeleton h-11 w-20 sm:w-24" />
          ))}
        </div>
        <div className="surface divide-y divide-line">
          {[0, 1, 2, 3, 4, 5, 6, 7].map((n) => (
            <div key={n} className="flex h-22 items-center gap-3 px-4 sm:px-6">
              <div className="skeleton size-5 rounded-full" />
              <div className="skeleton h-5 w-1/3" />
              <div className="skeleton ml-auto h-5 w-20" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
