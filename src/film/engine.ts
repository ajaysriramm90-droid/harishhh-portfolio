import gsap from 'gsap';
import { CustomEase } from 'gsap/CustomEase';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { SplitText } from 'gsap/SplitText';
import Lenis from 'lenis';
import { clamp, damp } from './math';
import { rig } from './rig';
import { FILM_LENGTH, SCENES, type SceneId } from './scenes';
import { ui } from './store';

gsap.registerPlugin(ScrollTrigger, SplitText, CustomEase);
gsap.config({ force3D: true });
ScrollTrigger.config({ ignoreMobileResize: true });

/** The site's own easing. Nothing uses a stock curve. */
CustomEase.create('rise', 'M0,0 C0.16,1 0.3,1 1,1');
CustomEase.create('sink', 'M0,0 C0.7,0 0.84,0 1,1');
CustomEase.create('glide', 'M0,0 C0.62,0.02 0.18,1 1,1');
CustomEase.create('drift', 'M0,0 C0.3,0.08 0.62,0.9 1,1');
CustomEase.create('punch', 'M0,0 C0.05,0.9 0.12,1.06 0.34,1.02 0.6,0.98 0.8,1 1,1');

/**
 * One heartbeat for the whole site: scroll position, then text, then 3D, all in the same tick. The page and
 * the canvas can never drift apart by a frame.
 */
class Engine {
  private lenis: Lenis | null = null;
  private trigger: ScrollTrigger | null = null;
  private text: gsap.core.Timeline | null = null;
  private draw: (() => void) | null = null;
  private onFrame = new Set<(dt: number) => void>();
  private last = 0;
  private touch = false;
  dt = 1 / 60;
  /** Set by the test harness to step frames by hand. */
  hold = false;

  start() {
    this.touch = matchMedia('(pointer: coarse)').matches;
    history.scrollRestoration = 'manual';
    window.scrollTo(0, 0);
    this.lenis = new Lenis({ autoRaf: false, lerp: 0.092, wheelMultiplier: 0.95, touchMultiplier: 1.2, overscroll: true, prevent: (n) => !!n.closest?.('[data-own-scroll]') });
    this.lenis.stop();
    this.lenis.on('scroll', ScrollTrigger.update);
    this.trigger = ScrollTrigger.create({
      trigger: '#track', start: 'top top', end: 'bottom bottom',
      onUpdate: (s) => (rig.target = s.progress * FILM_LENGTH),
      onRefresh: (s) => (rig.target = s.progress * FILM_LENGTH),
    });
    gsap.ticker.lagSmoothing(0);
    gsap.ticker.add(this.tick);
    addEventListener('pointermove', this.point, { passive: true });
    addEventListener('pointerdown', this.point, { passive: true });
    addEventListener('touchmove', this.finger, { passive: true });
  }

  stop() {
    gsap.ticker.remove(this.tick);
    this.trigger?.kill();
    this.lenis?.destroy();
    this.text?.kill();
    removeEventListener('pointermove', this.point);
    removeEventListener('pointerdown', this.point);
    removeEventListener('touchmove', this.finger);
    this.lenis = this.trigger = this.text = null;
  }

  private point = (e: PointerEvent) => this.aim(e.clientX, e.clientY);
  private finger = (e: TouchEvent) => this.aim(e.touches[0].clientX, e.touches[0].clientY);
  private aim(x: number, y: number) {
    rig.pointer.set((x / innerWidth) * 2 - 1, 1 - (y / innerHeight) * 2);
    rig.touched = true;
  }

  private tick = (time: number) => {
    const dt = (this.dt = Math.min(0.1, Math.max(0.001, time - this.last)));
    this.last = time;
    if (this.hold) return;
    this.lenis?.raf(time * 1000);
    const before = rig.T;
    // the wheel is already smoothed by Lenis; fingers scroll natively, so the film adds the inertia
    rig.T = damp(rig.T, rig.target, this.touch ? 7.5 : 17, dt);
    if (Math.abs(rig.T - rig.target) < 0.0004) rig.T = rig.target;
    const raw = (rig.T - before) / dt;
    rig.speed = damp(rig.speed, raw, 7, dt);
    rig.v = Math.tanh(rig.speed / 2.6);
    this.step(dt);
  };

  /** Everything that depends on the current moment. */
  step(dt: number) {
    this.text?.time(rig.T, false);
    const now = SCENES.findLast((s) => rig.T >= s.from - 0.45) ?? SCENES[0];
    if (now.id !== ui.get().scene) ui.set({ scene: now.id });
    this.onFrame.forEach((f) => f(dt));
    this.draw?.();
  }

  setText(tl: gsap.core.Timeline | null) {
    this.text = tl;
    tl?.time(rig.T, false);
  }
  setDraw(fn: (() => void) | null) {
    this.draw = fn;
  }
  each(fn: (dt: number) => void) {
    this.onFrame.add(fn);
    return () => void this.onFrame.delete(fn);
  }
  unlock() {
    this.lenis?.start();
    ScrollTrigger.refresh();
  }
  lock() {
    this.lenis?.stop();
  }

  /** Flies to a moment in the film. Long trips take longer, but never tediously long. */
  flyTo(T: number, immediate = false) {
    this.lenis?.resize(); // its cached limits may predate a rotation
    const max = document.documentElement.scrollHeight - innerHeight;
    const y = clamp(T / FILM_LENGTH) * max;
    const far = Math.abs(T - rig.T);
    this.lenis?.scrollTo(y, { duration: clamp(0.9 + far * 0.16, 1.1, 4.6), easing: (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4), immediate, force: true, lock: false });
  }
  flyToScene(id: SceneId, immediate = false) {
    const s = SCENES.find((x) => x.id === id);
    if (s) this.flyTo(s.rest, immediate);
  }
}

export const engine = new Engine();
export { gsap, ScrollTrigger, SplitText };
