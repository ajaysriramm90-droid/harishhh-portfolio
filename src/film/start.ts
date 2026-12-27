import type { Production } from '../gl/Production';
import { caseFromHash, closeCase, flight, openCase } from '../ui/cases';
import { live } from '../ui/Chrome';
import { engine, gsap, ScrollTrigger, SplitText } from './engine';
import { rig } from './rig';
import { FILM_LENGTH, SCENES } from './scenes';
import { sound } from './sound';
import { ui } from './store';
import { composeText } from './text';

/** Wires the page to the film. Returns a function that takes it all down again. */
export function startFilm() {
  const root = document.documentElement;
  engine.start();
  if (import.meta.env.DEV) Object.assign(window, { __rig: rig, __engine: engine, __ui: ui });
  const offs: (() => void)[] = [engine.each(live.run), engine.each(() => sound.follow())];

  live.fly = (id) => {
    if (ui.get().open >= 0) void closeCase();
    engine.flyToScene(id);
  };
  live.sound = (on) => void sound.set(on);
  flight.arrive = (T) =>
    new Promise((done) => {
      engine.flyTo(T);
      const t0 = performance.now();
      const off = engine.each(() => {
        if (Math.abs(rig.T - T) > 0.03 && performance.now() - t0 < 6500) return;
        off();
        done();
      });
    });
  flight.dive = (to) => new Promise((done) => void gsap.to(rig, { dive: to, duration: to ? 1.7 : 1.35, ease: 'glide', overwrite: true, onComplete: done }));
  flight.hold = (on) => {
    root.classList.toggle('case-open', on);
    if (on) engine.lock();
    else engine.unlock();
  };

  /* small sounds for the interface */
  const over = (e: Event) => (e.target as Element).closest?.('a, button') && sound.tick();
  const click = (e: Event) => (e.target as Element).closest?.('a, button') && sound.tick(true);
  addEventListener('pointerover', over, { passive: true });
  addEventListener('click', click, { passive: true });

  /* the back button closes a case study */
  const pop = () => {
    const k = caseFromHash();
    if (k >= 0) void openCase(k, null, false);
    else if (ui.get().open >= 0) void closeCase(true);
  };
  addEventListener('popstate', pop);

  /* keyboard users: focusing something off stage brings its moment on stage */
  const focus = (e: FocusEvent) => {
    const el = e.target as HTMLElement;
    if (!el.matches?.(':focus-visible') || el.closest('.case, .bar, .rail')) return;
    const mark = el.closest<HTMLElement>('[data-at]');
    if (mark) return void (mark.classList.contains('live') || engine.flyTo(+mark.dataset.at!));
    const scene = el.closest<HTMLElement>('.scene');
    if (scene && !scene.classList.contains('live')) engine.flyToScene(scene.id as (typeof SCENES)[number]['id']);
  };
  addEventListener('focusin', focus);

  /* text, rebuilt when lines could break differently */
  let undo: (() => void) | null = null;
  let width = innerWidth, height = innerHeight, timer = 0;
  const compose = () => {
    undo?.();
    undo = composeText();
  };
  document.fonts.ready.then(compose);
  const resize = () => {
    // phones change height when the address bar hides; that is not a new layout
    if (innerWidth === width && Math.abs(innerHeight - height) < 140) return;
    width = innerWidth;
    height = innerHeight;
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      compose();
      ScrollTrigger.refresh();
    }, 220);
  };
  addEventListener('resize', resize);

  /* loader: the number is the progress, and its weight is too */
  const count = document.querySelector<HTMLElement>('.loader-count span');
  const parts = [...document.querySelectorAll<HTMLElement>('.loader-parts span')];
  let shown = -1;
  const offLoader = engine.each(() => {
    const p = Math.min(100, Math.floor(rig.gather * 100 + 0.02));
    if (p === shown || !count) return;
    shown = p;
    count.textContent = String(p);
    count.style.setProperty('--p', String(p / 100));
    parts.forEach((el, i) => el.classList.toggle('in', p >= 8 + i * 18));
  });

  /** Called once the world exists. */
  const open = (_p: Production) => {
    const tl = gsap.timeline();
    tl.to(rig, { gather: 1, duration: 0.9, ease: 'glide' });
    tl.add(() => root.classList.add('opening'), '+=0.12');
    tl.to(rig, { intro: 1, duration: 3.9, ease: 'drift' }, '<');
    const rows = new SplitText('.hero-text .row', { type: 'lines', mask: 'lines', aria: 'none' });
    tl.from(rows.lines, { yPercent: 120, duration: 1.1, ease: 'rise', stagger: 0.12 }, '<+2.3');
    tl.add(() => {
      root.classList.remove('loading', 'opening');
      offLoader();
      rig.ready = true;
      ui.set({ phase: 'ready' });
      engine.unlock();
      const k = caseFromHash();
      const s = SCENES.find((x) => `#${x.id}` === location.hash);
      if (k >= 0) void openCase(k, null, false);
      else if (s && s.id !== 'top') engine.flyToScene(s.id);
    }, '<');
  };

  return {
    open,
    stop() {
      offs.forEach((f) => f());
      undo?.();
      removeEventListener('pointerover', over);
      removeEventListener('click', click);
      removeEventListener('popstate', pop);
      removeEventListener('focusin', focus);
      removeEventListener('resize', resize);
      engine.stop();
    },
  };
}

export { FILM_LENGTH };
