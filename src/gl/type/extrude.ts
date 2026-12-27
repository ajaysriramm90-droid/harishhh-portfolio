import { BufferAttribute, BufferGeometry, ShapeUtils, Vector2 } from 'three';

export interface Contour {
  /** Outline at the heavy weight: x, y, x, y… in cap heights. */
  h: number[];
  /** The same points at the light weight. */
  l: number[];
}
export interface Letter {
  ch: string;
  /** Advance width, heavy and light. */
  adv: [number, number];
  c: Contour[];
}

const area = (p: number[]) => {
  let a = 0;
  for (let i = 0, n = p.length / 2; i < n; i++) {
    const j = (i + 1) % n;
    a += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
  }
  return a / 2;
};

/** Outward edge normals of a TrueType contour (material is always on the right of travel). */
function normals(p: number[]) {
  const n = p.length / 2;
  const out: [number, number][] = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const dx = p[j * 2] - p[i * 2], dy = p[j * 2 + 1] - p[i * 2 + 1];
    const l = Math.hypot(dx, dy) || 1;
    out.push([-dy / l, dx / l]);
  }
  return out;
}

function miters(e: [number, number][]) {
  const n = e.length;
  return e.map((b, i) => {
    const a = e[(i + n - 1) % n];
    const k = Math.max(0.35, 1 + a[0] * b[0] + a[1] * b[1]);
    return [(a[0] + b[0]) / k, (a[1] + b[1]) / k] as [number, number];
  });
}

interface Options {
  depth: number;
  bevel: [heavy: number, light: number];
  steps: number;
  cap: number;
}

/**
 * Extrudes letters into solid type with rounded bevels, once per weight, on a shared topology. The result carries
 * both shapes (`position` and `aLight`), so the vertex shader can set the weight of each letter on its own.
 * `aL` is the letter index, plus 100 on the flat faces.
 */
export function extrude(letters: Letter[], o: Options) {
  const pos: number[] = [], light: number[] = [], nor: number[] = [], uv: number[] = [], id: number[] = [], idx: number[] = [];
  const D = o.depth / 2;

  letters.forEach((L, li) => {
    const cx = [L.adv[0] / 2, L.adv[1] / 2];
    const cy = o.cap / 2;
    const put = (hx: number, hy: number, hz: number, lx: number, ly: number, lz: number, nx: number, ny: number, nz: number, u: number, v: number, cap = 0) => {
      pos.push(hx - cx[0], hy - cy, hz);
      light.push(lx - cx[1], ly - cy, lz);
      nor.push(nx, ny, nz);
      uv.push(u, v);
      id.push(li + cap * 100);
      return id.length - 1;
    };

    const caps: { p: Vector2[]; hole: boolean; front: number[]; back: number[] }[] = [];
    for (const c of L.c) {
      const n = c.h.length / 2;
      const eh = normals(c.h);
      const mh = miters(eh), ml = miters(normals(c.l));
      const [bh, bl] = o.bevel;

      // rings from the front face edge, round the bevel, along the wall, to the back face edge
      const rings: { inset: number; z: number; nf: number; ns: number }[] = [];
      for (let s = 0; s <= o.steps; s++) {
        const a = (s / o.steps) * (Math.PI / 2);
        rings.push({ inset: 1 - Math.sin(a), z: 1 - Math.cos(a), nf: Math.cos(a), ns: Math.sin(a) });
      }
      const all = [
        ...rings.map((r) => ({ ...r, side: 1 })),
        ...rings.slice().reverse().map((r) => ({ ...r, side: -1 })),
      ];

      let run = 0;
      for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const len = Math.hypot(c.h[j * 2] - c.h[i * 2], c.h[j * 2 + 1] - c.h[i * 2 + 1]);
        const prev = eh[(i + n - 1) % n], cur = eh[i], next = eh[j];
        const soft = (a: [number, number], b: [number, number]) => a[0] * b[0] + a[1] * b[1] > 0.86;
        const avg = (a: [number, number], b: [number, number]) => {
          const x = a[0] + b[0], y = a[1] + b[1], l = Math.hypot(x, y) || 1;
          return [x / l, y / l] as [number, number];
        };
        const na = soft(prev, cur) ? avg(prev, cur) : cur;
        const nb = soft(cur, next) ? avg(cur, next) : cur;
        const col = (k: number, nn: [number, number], u: number) =>
          all.map((r) => {
            const hz = r.side * (D - bh * r.z), lz = r.side * (D - bl * r.z);
            return put(
              c.h[k * 2] - mh[k][0] * bh * r.inset, c.h[k * 2 + 1] - mh[k][1] * bh * r.inset, hz,
              c.l[k * 2] - ml[k][0] * bl * r.inset, c.l[k * 2 + 1] - ml[k][1] * bl * r.inset, lz,
              nn[0] * r.ns, nn[1] * r.ns, r.nf * r.side, u, hz,
            );
          });
        const A = col(i, na, run), B = col(j, nb, run + len);
        run += len;
        for (let k = 0; k < all.length - 1; k++) idx.push(A[k], A[k + 1], B[k], B[k], A[k + 1], B[k + 1]);
      }

      const inset = (p: number[], m: [number, number][], b: number, k: number) => [p[k * 2] - m[k][0] * b, p[k * 2 + 1] - m[k][1] * b];
      const front: number[] = [], back: number[] = [], flat: Vector2[] = [];
      for (let k = 0; k < n; k++) {
        const [hx, hy] = inset(c.h, mh, bh, k), [lx, ly] = inset(c.l, ml, bl, k);
        front.push(put(hx, hy, D, lx, ly, D, 0, 0, 1, hx, hy, 1));
        back.push(put(hx, hy, -D, lx, ly, -D, 0, 0, -1, hx, hy, 1));
        flat.push(new Vector2(hx, hy));
      }
      caps.push({ p: flat, hole: area(c.h) > 0, front, back });
    }

    const outer = caps.find((c) => !c.hole)!;
    const holes = caps.filter((c) => c.hole);
    const tris = ShapeUtils.triangulateShape(outer.p, holes.map((h) => h.p));
    const F = [...outer.front, ...holes.flatMap((h) => h.front)];
    const K = [...outer.back, ...holes.flatMap((h) => h.back)];
    const flatPts = [...outer.p, ...holes.flatMap((h) => h.p)];
    for (const [a, b, c] of tris) {
      const A = flatPts[a], B = flatPts[b], C = flatPts[c];
      const ccw = (B.x - A.x) * (C.y - A.y) - (B.y - A.y) * (C.x - A.x) > 0;
      if (ccw) idx.push(F[a], F[b], F[c], K[a], K[c], K[b]);
      else idx.push(F[a], F[c], F[b], K[a], K[b], K[c]);
    }
  });

  const g = new BufferGeometry();
  g.setAttribute('position', new BufferAttribute(new Float32Array(pos), 3));
  g.setAttribute('aLight', new BufferAttribute(new Float32Array(light), 3));
  g.setAttribute('normal', new BufferAttribute(new Float32Array(nor), 3));
  g.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  g.setAttribute('aL', new BufferAttribute(new Float32Array(id), 1));
  g.setIndex(idx);
  return g;
}
