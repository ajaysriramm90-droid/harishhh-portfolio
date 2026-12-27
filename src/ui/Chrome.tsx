import { type MouseEvent, useEffect, useRef } from 'react';
import { profile, parts } from '../data/profile';
import { rig } from '../film/rig';
import { FILM_LENGTH, SCENES } from '../film/scenes';
import { ui, useUI } from '../film/store';

const frames = new Set<(dt: number) => void>();

/** Bridge to the film. Components can hook in before it has started. */
export const live = {
  each(f: (dt: number) => void) {
    frames.add(f);
    return () => void frames.delete(f);
  },
  run: (dt: number) => frames.forEach((f) => f(dt)),
  fly: (_id: (typeof SCENES)[number]['id']): void => {},
  sound: (_on: boolean): void => {},
};

/** In the film, section links fly the camera. In the still version they are ordinary links. */
export const jump = (e: MouseEvent<HTMLElement>) => {
  const a = (e.target as HTMLElement).closest?.('a[href^="#"]');
  if (!a || ui.get().mode !== 'film' || e.metaKey || e.ctrlKey) return;
  const id = a.getAttribute('href')!.slice(1);
  const s = SCENES.find((x) => x.id === id);
  if (!s) return;
  e.preventDefault();
  live.fly(s.id);
};

export function Header() {
  const sound = useUI((s) => s.sound);
  return (
    <header className="bar">
      <a className="brand" href="#top" aria-label={`${profile.name}, back to the start`}>
        <span>{profile.first}</span> <span>{profile.last} S</span>
      </a>
      <nav aria-label="Shortcuts">
        <a className="to-projects" href="#projects">
          Skip to projects
        </a>
        <a className="to-resume" href={`./${profile.resume}`} download data-cursor="PDF">
          Resume
        </a>
        <button
          type="button"
          className="sound"
          aria-pressed={sound}
          onClick={() => {
            ui.set({ sound: !sound });
            live.sound(!sound);
          }}
        >
          <span className="bars" aria-hidden="true">
            <i />
            <i />
            <i />
            <i />
          </span>
          <span className="sound-word">Sound</span> {sound ? 'on' : 'off'}
        </button>
      </nav>
    </header>
  );
}

/** Where you are in the film. Every mark is a link. */
export function Rail() {
  const scene = useUI((s) => s.scene);
  const fill = useRef<HTMLElement>(null);
  useEffect(() => live.each(() => fill.current?.style.setProperty('--p', (rig.T / FILM_LENGTH).toFixed(4))), []);
  return (
    <nav className="rail" aria-label="Scenes" ref={fill}>
      <span className="rail-line" aria-hidden="true" />
      <ol>
        {SCENES.map((s) => (
          <li key={s.id} style={{ '--at': (s.rest / FILM_LENGTH).toFixed(4) } as React.CSSProperties}>
            <a href={`#${s.id}`} aria-current={scene === s.id ? 'true' : undefined}>
              <i aria-hidden="true" />
              <span>{s.label}</span>
            </a>
          </li>
        ))}
      </ol>
    </nav>
  );
}

export function Loader() {
  return (
    <div className="loader" aria-hidden="true">
      <p className="loader-parts mono">
        {[...parts.map((p) => `${p.count} ${p.name}`), '1 light'].map((t) => (
          <span key={t}>{t}</span>
        ))}
      </p>
      <p className="loader-count">
        <span>0</span>
      </p>
    </div>
  );
}

/** A small light that follows the pointer and says what a click will do. */
export function Cursor() {
  const ref = useRef<HTMLDivElement>(null);
  const word = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = ref.current!, label = word.current!;
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches || !document.documentElement.classList.contains('film')) return;
    document.documentElement.classList.add('has-cursor');
    let x = innerWidth / 2, y = innerHeight / 2, rx = x, ry = y, tx = x, ty = y, raf = 0, hot: Element | null = null;
    const run = () => {
      x += (tx - x) * 0.55;
      y += (ty - y) * 0.55;
      rx += (tx - rx) * 0.17;
      ry += (ty - ry) * 0.17;
      el.style.transform = `translate3d(${rx.toFixed(1)}px,${ry.toFixed(1)}px,0)`;
      el.style.setProperty('--dx', `${(x - rx).toFixed(1)}px`);
      el.style.setProperty('--dy', `${(y - ry).toFixed(1)}px`);
      const stretch = Math.min(0.5, Math.hypot(tx - rx, ty - ry) / 260);
      el.style.setProperty('--s', stretch.toFixed(3));
      el.style.setProperty('--a', `${Math.atan2(ty - ry, tx - rx).toFixed(3)}rad`);
      raf = requestAnimationFrame(run);
    };
    const move = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') return;
      if (!el.dataset.seen) (rx = x = e.clientX), (ry = y = e.clientY), (el.dataset.seen = '');
      tx = e.clientX;
      ty = e.clientY;
      const t = (e.target as Element).closest?.('a, button, [data-cursor]') ?? null;
      if (t === hot) return;
      hot = t;
      const text = t?.closest('[data-cursor]')?.getAttribute('data-cursor') ?? '';
      el.dataset.state = !t ? '' : text ? 'word' : 'near';
      if (text) label.textContent = text;
    };
    const leave = () => delete el.dataset.seen;
    const press = (e: Event) => el.toggleAttribute('data-down', e.type === 'pointerdown');
    addEventListener('pointermove', move, { passive: true });
    addEventListener('pointerdown', press);
    addEventListener('pointerup', press);
    document.documentElement.addEventListener('mouseleave', leave);
    raf = requestAnimationFrame(run);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('pointermove', move);
      removeEventListener('pointerdown', press);
      removeEventListener('pointerup', press);
      document.documentElement.removeEventListener('mouseleave', leave);
      document.documentElement.classList.remove('has-cursor');
    };
  }, []);
  return (
    <div className="cursor" ref={ref} aria-hidden="true">
      <span className="cursor-ring" />
      <span className="cursor-dot" />
      <span className="cursor-word" ref={word} />
    </div>
  );
}
