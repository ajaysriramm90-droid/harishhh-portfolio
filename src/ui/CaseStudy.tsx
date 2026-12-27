import { useEffect, useRef } from 'react';
import { projects } from '../data/profile';
import { rig } from '../film/rig';
import { ui, useUI } from '../film/store';
import { closeCase, nextCase } from './cases';
import { Arrow, Cross } from './icons';
import { Magnetic } from './Magnetic';

/** The full story of one project. Opens over the film without leaving the page, and has its own address. */
export function CaseStudy() {
  const k = useUI((s) => s.open);
  return k < 0 ? null : <Study key={k} k={k} />;
}

function Study({ k }: { k: number }) {
  const p = projects[k];
  const next = (k + 1) % projects.length;
  const box = useRef<HTMLDivElement>(null);
  const film = ui.get().mode === 'film';

  useEffect(() => {
    const el = box.current!;
    // people using a keyboard see where they landed; a click does not need a ring around the close button
    const byKey = !!document.querySelector(':focus-visible');
    el.querySelector<HTMLElement>('.case-close')?.focus({ preventScroll: true, focusVisible: byKey } as FocusOptions);
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') return void closeCase();
      if (e.key !== 'Tab') return;
      // keep the keyboard inside the open story
      const stops = [...el.querySelectorAll<HTMLElement>('a[href], button')];
      const first = stops[0], last = stops[stops.length - 1];
      if (e.shiftKey && document.activeElement === first) (e.preventDefault(), last.focus());
      else if (!e.shiftKey && document.activeElement === last) (e.preventDefault(), first.focus());
    };
    addEventListener('keydown', key);

    const read = () => (rig.read = el.scrollTop / Math.max(1, el.scrollHeight - el.clientHeight));
    el.addEventListener('scroll', read, { passive: true });
    // blocks arrive as they are reached
    const seen = new IntersectionObserver((list) => list.forEach((e) => e.isIntersecting && e.target.classList.add('in')), { root: el, rootMargin: '0px 0px -12% 0px' });
    // the opening lines come in with the picture, the rest as it is reached
    el.querySelectorAll('.arrive').forEach((x) => (x.closest('.case-top') ? requestAnimationFrame(() => requestAnimationFrame(() => x.classList.add('in'))) : seen.observe(x)));

    let gone = false, stop = () => {};
    if (film)
      import('lenis').then(({ default: Lenis }) => {
        if (gone) return;
        const l = new Lenis({ wrapper: el, content: el.firstElementChild as HTMLElement, lerp: 0.1, autoRaf: true });
        stop = () => l.destroy();
      });
    return () => {
      gone = true;
      stop();
      seen.disconnect();
      removeEventListener('keydown', key);
      el.removeEventListener('scroll', read);
    };
  }, [film]);

  return (
    <div className="case" ref={box} role="dialog" aria-modal="true" aria-labelledby="case-title" data-own-scroll="" data-lenis-prevent="" tabIndex={-1}>
      <article>
        <div className="case-top">
          <Magnetic className="case-close-wrap" reach={30}>
            <button type="button" className="case-close" onClick={() => closeCase()} data-cursor="">
              <Cross />
              <span>Close</span>
            </button>
          </Magnetic>
          <header>
            <h2 id="case-title" className="arrive">
              {p.name}
            </h2>
            <p className="case-line arrive">{p.line}</p>
          </header>
        </div>

        <div className="case-body">
          <p className="case-brief arrive">{p.brief}</p>

          {p.figures.length > 0 && (
            <ul className="case-figures">
              {p.figures.map((f) => (
                <li key={f.label} className="arrive">
                  <b>{f.value}</b>
                  <span>{f.label}</span>
                </li>
              ))}
            </ul>
          )}

          <section aria-labelledby="case-how">
            <h3 id="case-how" className="arrive">
              How it works
            </h3>
            <ol className="case-steps">
              {p.steps.map((s, i) => (
                <li key={s.title} className="arrive">
                  <span className="step-mark" aria-hidden="true">
                    {i + 1}
                  </span>
                  <h4>{s.title}</h4>
                  <p>{s.text}</p>
                </li>
              ))}
            </ol>
          </section>

          <section aria-labelledby="case-with">
            <h3 id="case-with" className="arrive">
              Built with
            </h3>
            <ul className="case-stack">
              {p.stack.map((s) => (
                <li key={s} className="arrive">
                  {s}
                </li>
              ))}
            </ul>
          </section>

          <p className="case-closing arrive">{p.closing}</p>
          {film && <p className="case-note mono">The scene behind this text is an illustration made for this portfolio, not a screenshot of the product.</p>}

          <div className="case-next">
            <button type="button" onClick={() => nextCase(next)} data-cursor="Next">
              <span className="mono">Next project</span>
              <b>{projects[next].name}</b>
              <Arrow />
            </button>
          </div>
        </div>
      </article>
    </div>
  );
}
