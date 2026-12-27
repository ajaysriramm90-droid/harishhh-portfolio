import {
  BufferAttribute, BufferGeometry, ExtrudeGeometry, Path, Shape, ShapeUtils, Vector2,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export type P2 = [r: number, z: number];

export function build(pos: number[], nor: number[], uv: number[], idx: number[]) {
  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setIndex(idx);
  return g;
}

export const merge = (list: BufferGeometry[]) => {
  const g = mergeGeometries(list, false);
  list.forEach((x) => x.dispose());
  return g;
};

interface TurnOptions {
  seg?: number;
  from?: number;
  to?: number;
  /** Closed profiles are solid cross-sections, open ones are strips. */
  closed?: boolean;
  /** Radius used to turn angles into texture units. */
  uvRadius?: number;
}

/**
 * Turns a profile around Z, the way a lathe would. Every edge of the profile keeps its own normal, so chamfers
 * and grooves stay crisp and catch light. Profiles run counter-clockwise with r to the right and z up.
 */
export function turn(profile: P2[], o: TurnOptions = {}) {
  const { seg = 128, from = 0, to = Math.PI * 2, closed = true, uvRadius } = o;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const R = uvRadius ?? Math.max(...profile.map((p) => p[0]));
  const n = closed ? profile.length : profile.length - 1;
  const steps = Math.max(1, Math.ceil((seg * (to - from)) / (Math.PI * 2)));
  let v = 0;
  for (let i = 0; i < n; i++) {
    const a = profile[i], b = profile[(i + 1) % profile.length];
    const dr = b[0] - a[0], dz = b[1] - a[1];
    const len = Math.hypot(dr, dz);
    if (len < 1e-6) continue;
    const nr = dz / len, nz = -dr / len;
    const base = pos.length / 3;
    for (let j = 0; j <= steps; j++) {
      const t = from + ((to - from) * j) / steps;
      const c = Math.cos(t), s = Math.sin(t);
      pos.push(a[0] * c, a[0] * s, a[1], b[0] * c, b[0] * s, b[1]);
      nor.push(nr * c, nr * s, nz, nr * c, nr * s, nz);
      uv.push(t * R, v, t * R, v + len);
    }
    for (let j = 0; j < steps; j++) {
      const p = base + j * 2;
      idx.push(p, p + 2, p + 1, p + 2, p + 3, p + 1);
    }
    v += len;
  }
  if (closed && to - from < Math.PI * 2 - 1e-4) {
    const flat = profile.map((p) => new Vector2(p[0], p[1]));
    const tris = ShapeUtils.triangulateShape(flat, []);
    for (const [t, flip] of [[from, true], [to, false]] as const) {
      const c = Math.cos(t), s = Math.sin(t);
      const base = pos.length / 3;
      for (const p of profile) {
        pos.push(p[0] * c, p[0] * s, p[1]);
        nor.push(...(flip ? [s, -c, 0] : [-s, c, 0]));
        uv.push(p[0], p[1]);
      }
      for (const f of tris) idx.push(base + f[0], base + f[flip ? 1 : 2], base + f[flip ? 2 : 1]);
    }
  }
  return build(pos, nor, uv, idx);
}

/** Chamfered rectangle in cross-section, with an optional groove cut in the outer wall. */
export function band(ri: number, ro: number, half: number, c = 0.03, groove = 0): P2[] {
  const outer: P2[] = groove
    ? [[ro, -half + c], [ro, -groove], [ro - groove, -groove], [ro - groove, groove], [ro, groove], [ro, half - c]]
    : [[ro, -half + c], [ro, half - c]];
  return [[ri, -half + c], [ri + c, -half], [ro - c, -half], ...outer, [ro - c, half], [ri + c, half], [ri, half - c]];
}

/** The same small solid repeated around a circle, baked into one geometry. */
export function around(count: number, make: (from: number, to: number, i: number) => BufferGeometry, fill = 0.5, offset = 0) {
  const step = (Math.PI * 2) / count;
  return merge(Array.from({ length: count }, (_, i) => make(offset + i * step, offset + (i + fill) * step, i)));
}

/** A biconvex or meniscus element, smooth across each face. */
export function lens(radius: number, front: number, back: number, edge: number, seg = 96) {
  const rings = 20;
  const pos: number[] = [], nor: number[] = [], uv: number[] = [], idx: number[] = [];
  const face = (R: number, z0: number, sign: number) => {
    // sagitta of a sphere of radius R, measured from the rim so the edge thickness stays put
    const sag = (r: number) => (R === 0 ? 0 : Math.sign(R) * (Math.sqrt(R * R - r * r) - Math.sqrt(R * R - radius * radius)));
    const base = pos.length / 3;
    for (let i = 0; i <= rings; i++) {
      const r = (i / rings) * radius;
      const slope = R === 0 ? 0 : (-Math.sign(R) * r) / Math.sqrt(R * R - r * r);
      for (let j = 0; j <= seg; j++) {
        const t = (j / seg) * Math.PI * 2;
        const c = Math.cos(t), s = Math.sin(t);
        pos.push(r * c, r * s, z0 + sign * sag(r));
        const k = 1 / Math.hypot(1, slope);
        nor.push(-slope * c * k, -slope * s * k, sign * k);
        uv.push(r * c, r * s);
      }
    }
    for (let i = 0; i < rings; i++)
      for (let j = 0; j < seg; j++) {
        const a = base + i * (seg + 1) + j, b = a + seg + 1;
        if (sign > 0) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
  };
  face(front, edge / 2, 1);
  face(back, -edge / 2, -1);
  const rim = turn([[radius, -edge / 2], [radius, edge / 2]], { closed: false, seg });
  return merge([build(pos, nor, uv, idx), rim]);
}

/** One iris blade: an arc that swings about its pivot at angle 0. `rise` lifts the tip so neighbours overlap cleanly. */
export function blade(ri: number, ro: number, sweep: number, thickness = 0.014, rise = 0.04) {
  const s = new Shape();
  const m = (ri + ro) / 2, w = (ro - ri) / 2;
  s.absarc(0, 0, ro, 0, sweep, false);
  s.absarc(m * Math.cos(sweep), m * Math.sin(sweep), w, sweep, sweep + Math.PI, false);
  s.absarc(0, 0, ri, sweep, 0, true);
  s.absarc(m, 0, w, Math.PI, Math.PI * 2, false);
  const hole = new Path();
  hole.absarc(m, 0, 0.045, 0, Math.PI * 2, true);
  s.holes.push(hole);
  const g = new ExtrudeGeometry(s, { depth: thickness, bevelEnabled: true, bevelSize: 0.008, bevelThickness: 0.006, bevelSegments: 2, curveSegments: 40 });
  g.translate(0, 0, -thickness / 2);
  // brush along the arc
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i);
    const a = Math.atan2(y, x);
    uv.setXY(i, a * m, Math.hypot(x, y));
    p.setZ(i, p.getZ(i) + a * rise);
  }
  const out = build(Array.from(p.array), Array.from(g.attributes.normal.array), Array.from(uv.array), Array.from({ length: p.count }, (_, i) => i));
  g.dispose();
  return out;
}

/** Cap-head screw lying along Z, with a hex socket. */
export function screw(r: number, h: number) {
  return merge([
    turn([[r, 0], [r, h - r * 0.2], [r * 0.8, h], [r * 0.42, h]], { closed: false, seg: 20 }),
    turn([[r * 0.5, h], [r * 0.5, h * 0.35], [0.0001, h * 0.35]], { closed: false, seg: 6 }),
  ]);
}

export function place(g: BufferGeometry, x: number, y: number, z: number, rz = 0) {
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}
