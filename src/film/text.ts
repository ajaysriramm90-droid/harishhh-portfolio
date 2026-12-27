import { engine, gsap, SplitText } from './engine';
import { rig } from './rig';
import { END, FIGURE, GATE, SCENES, SHOW } from './scenes';

const all = (s: string, root: ParentNode = document) => [...root.querySelectorAll<HTMLElement>(s)];
const one = (s: string, root: ParentNode = document) => root.querySelector<HTMLElement>(s);

/**
 * Every word on stage, on one timeline that shares its clock with the camera. Units are screens of scroll.
 * Splitting depends on where lines break, so the whole thing is rebuilt when the layout changes.
 */
export function composeText() {
  const splits: SplitText[] = [];
  const tall = innerWidth / innerHeight < 0.86;
  const tl = gsap.timeline({ paused: true });

  const chars = (el: HTMLElement | null) => {
    if (!el) return [];
    const rows = all('.row', el);
    const s = new SplitText(rows.length ? rows : el, { type: rows.length ? 'chars' : 'words,chars', charsClass: 'ch', aria: 'none' });
    splits.push(s);
    if (!rows.length) el.classList.add('clip');
    return s.chars;
  };
  const lines = (el: HTMLElement | null) => {
    if (!el) return [];
    const s = new SplitText(el, { type: 'lines', mask: 'lines', linesClass: 'ln', aria: 'none' });
    splits.push(s);
    return s.lines;
  };
  type T = gsap.TweenTarget;
  const rise = (at: number, t: T, amount = 0.14, duration = 0.32) =>
    tl.fromTo(t, { yPercent: 125 }, { yPercent: 0, ease: 'rise', duration, stagger: { amount } }, at);
  const letters = (at: number, t: T, amount = 0.2) =>
    tl.fromTo(t, { yPercent: 120, rotate: 9, scaleX: 0.7 }, { yPercent: 0, rotate: 0, scaleX: 1, ease: 'punch', duration: 0.36, stagger: { amount } }, at);
  const sink = (at: number, t: T, amount = 0.07, duration = 0.17) => tl.to(t, { yPercent: -125, ease: 'sink', duration, stagger: { amount } }, at);
  const wipe = (at: number, t: T, out: number) => {
    tl.fromTo(t, { clipPath: 'inset(-20% 100% -20% -10%)' }, { clipPath: 'inset(-20% -10% -20% -10%)', ease: 'glide', duration: 0.3 }, at);
    tl.to(t, { clipPath: 'inset(-20% -10% -20% 110%)', ease: 'sink', duration: 0.18 }, out);
  };

  /* Name */
  tl.to('.hero-text', { yPercent: -70, opacity: 0, ease: 'sink', duration: 0.42 }, 0.2);
  tl.to('.cue-in', { y: 60, opacity: 0, ease: 'sink', duration: 0.3 }, 0.1);

  /* About: one thought at a time while the parts turn */
  const title = chars(one('.about .title'));
  letters(3.75, title);
  const thoughts = all('.about .story p');
  thoughts.forEach((p, i) => {
    const at = 4.28 + i * 0.5, l = lines(p), last = i === thoughts.length - 1;
    rise(at, l, 0.08, 0.28);
    if (tall) sink(last ? 6.82 : at + 0.41, l, 0.03, 0.12);
    else {
      if (!last) tl.to(p, { opacity: 0.38, ease: 'glide', duration: 0.24 }, at + 0.46);
      sink(6.86, l, 0.05);
    }
  });
  const note = lines(one('.about-object'));
  rise(4.7, note);
  sink(6.8, note);
  sink(6.92, title);

  /* Skills */
  const st = chars(one('.skills .title')), sh = lines(one('.skills .hint'));
  letters(8.3, st);
  rise(8.55, sh);
  sink(10.4, st);
  sink(10.38, sh);

  /* Experience: the text hangs inside each ring and rushes past with it */
  all('.gate').forEach((g, k) => {
    // the class on .gate says whether it is on stage; everything that moves is inside it
    const m = GATE[k], inner = one('.gate-in', g)!;
    tl.fromTo(inner, { scale: tall ? 0.9 : 0.88 }, { scale: tall ? 1.03 : 1.17, ease: 'drift', duration: m.out - m.in + 0.12 }, m.in - 0.12);
    rise(m.in - 0.08, lines(one('.gate-when', g)));
    letters(m.in - 0.06, chars(one('.gate-title', g)), 0.14);
    rise(m.in + 0.03, lines(one('.gate-org', g)));
    rise(m.in + 0.08, all('.gate-figure > *', g), 0.05);
    rise(m.in + 0.12, lines(one('.gate-text', g)));
    tl.to(inner, { scale: 5.5, ease: 'sink', duration: 0.27 }, m.out);
    tl.to(inner, { opacity: 0, ease: 'sink', duration: 0.2 }, m.out + 0.04);
  });

  /* Projects */
  all('.show').forEach((s, k) => {
    const m = SHOW[k];
    const t = chars(one('.title', s)), l = lines(one('.lead', s)), d = lines(one('.show-summary', s)), c = lines(one('.stack', s));
    const f = all('.show-figures li', s).map((li) => [...li.children]).flat();
    letters(m.in + 0.16, t, 0.18);
    rise(m.in + 0.34, l);
    rise(m.in + 0.4, d);
    rise(m.in + 0.46, c);
    wipe(m.in + 0.48, one('.open', s), m.out - 0.02);
    if (f.length) rise(m.in + 0.5, f, 0.14);
    sink(m.out, t);
    sink(m.out - 0.03, [...l, ...d, ...c, ...f], 0.08);
  });

  /* Proof */
  all('.figure').forEach((s, k) => {
    const m = FIGURE[k];
    const t = chars(one('.figure-title', s)), l = lines(one('.lead', s));
    const rows = all('.schools li, .certs li', s);
    const cells = rows.flatMap((r) => lines(r.childElementCount ? null : r)).concat(rows.flatMap((r) => (r.childElementCount ? [...r.children].flatMap((x) => lines(x as HTMLElement)) : [])));
    letters(m.in + 0.06, t, 0.08);
    if (l.length) rise(m.in + 0.14, l, 0.08, 0.24);
    if (cells.length) {
      rise(m.in + 0.12, cells, 0.24, 0.26);
      // the rules between rows come and go with their text
      tl.fromTo(rows, { opacity: 0 }, { opacity: 1, ease: 'glide', duration: 0.16, stagger: { amount: 0.24 } }, m.in + 0.12);
      tl.to(rows, { opacity: 0, ease: 'sink', duration: 0.12, stagger: { amount: 0.06 } }, m.out + 0.02);
    }
    sink(m.out - 0.02, [...t, ...l, ...cells], 0.08, 0.14);
  });

  /* Contact: the last thing to arrive, and it stays */
  letters(END + 1.05, chars(one('.contact .title')), 0.26);
  rise(END + 1.4, lines(one('.contact .lead')));
  tl.fromTo('.cta', { clipPath: 'inset(0% 100% 0% 0% round 26px)' }, { clipPath: 'inset(0% 0% 0% 0% round 26px)', ease: 'glide', duration: 0.36 }, END + 1.5);
  rise(END + 1.72, lines(one('.address')));
  rise(END + 1.78, all('.contact .links li > *'), 0.12);

  tl.set({}, {}, END + 2.4);

  /* Which containers are on stage right now: decides what can be clicked. */
  const stage: { el: HTMLElement; from: number; to: number; on: boolean }[] = [
    ...SCENES.map((s) => ({ el: document.getElementById(s.id)!, from: s.from - 0.05, to: s.to + (s.id === 'contact' ? 9 : 0.12) })),
    ...GATE.map((m, i) => ({ el: all('.gate')[i], from: m.in - 0.12, to: m.out + 0.26 })),
    ...SHOW.map((m, i) => ({ el: all('.show')[i], from: m.in + 0.05, to: m.out + 0.24 })),
    ...FIGURE.map((m, i) => ({ el: all('.figure')[i], from: m.in + 0.05, to: m.out + 0.2 })),
  ].map((x) => ({ ...x, on: x.el.classList.contains('live') }));
  const kinetic = all('.kinetic').map((el) => ({ el, host: el.closest<HTMLElement>('.gate, .show, .figure, .scene')!, v: -1 }));

  const follow = () => {
    for (const s of stage) {
      const on = rig.T >= s.from && rig.T <= s.to;
      if (on !== s.on) s.el.classList.toggle('live', (s.on = on));
    }
    // type gets lighter and wider with speed, and settles back to full weight when you stop
    const v = Math.round(Math.min(1, Math.abs(rig.v) * 1.15) * 40) / 40;
    for (const k of kinetic) if (k.v !== v && k.host.classList.contains('live')) k.el.style.setProperty('--v', String((k.v = v)));
  };
  const off = engine.each(follow);
  engine.setText(tl);
  follow();

  return () => {
    off();
    engine.setText(null);
    tl.revert();
    splits.forEach((s) => s.revert());
  };
}
