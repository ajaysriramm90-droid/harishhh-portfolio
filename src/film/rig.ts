/** Just enough vector for this file, so the page itself never has to load the 3D library. */
class Point {
  constructor(public x = 0, public y = 0, public z = 0) {}
  set(x: number, y: number, z = 0) {
    this.x = x;
    this.y = y;
    this.z = z;
    return this;
  }
  copy(p: { x: number; y: number; z?: number }) {
    return this.set(p.x, p.y, p.z ?? 0);
  }
}

/**
 * Everything that changes every frame and is shared between the page and the 3D scene. Plain numbers,
 * written by one place and read by many, so scrolling never causes a React render.
 */
export const rig = {
  /** Position in the film, in screens. `target` is where the scrollbar is, `T` follows it. */
  T: 0,
  target: 0,
  /** Smoothed scroll speed in screens per second. */
  speed: 0,
  /** The same, squashed to -1…1. Drives blur, stretch and type weight. */
  v: 0,
  time: 0,
  /** Loader, 0 to 1: particles gather into the object. */
  gather: 0,
  /** After the loader: solid object appears, camera pulls back, letters stand up. */
  intro: 0,
  ready: false,
  /** Case study: 0 closed, 1 inside the picture. */
  dive: 0,
  /** Which project is open. */
  diveInto: 0,
  /** Scroll position inside the case study. */
  read: 0,
  pointer: new Point(),
  /** Smoothed pointer, for the light and for parallax. */
  hand: new Point(0.25, 0.15),
  /** True once a real pointer or finger has been seen. */
  touched: false,
  /** Extra spin of the skills helix from dragging. */
  drag: 0,
  /** Pointer projected into the scene in front of the name or the numbers. */
  handWorld: new Point(),
};

/** HTML elements pinned to points in the scene. The stage moves them every frame. */
export interface Anchor {
  el: HTMLElement;
  /** Written by the scene each frame. */
  pos: Point;
  /** 0 hides it. */
  show: number;
  /** Depth relative to the subject, for dimming what is behind. */
  behind: number;
}
export const anchors = new Map<string, Anchor>();
export const anchor = (key: string) => (el: HTMLElement | null) => {
  if (!el) return void anchors.delete(key);
  anchors.set(key, { el, pos: new Point(), show: 0, behind: 0 });
};
