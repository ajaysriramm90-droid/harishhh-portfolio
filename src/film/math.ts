export const clamp = (v: number, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
export const mix = (a: number, b: number, t: number) => a + (b - a) * t;
/** How far t is between a and b, 0 to 1. */
export const seg = (t: number, a: number, b: number) => clamp((t - a) / (b - a));
export const damp = (a: number, b: number, rate: number, dt: number) => mix(a, b, 1 - Math.exp(-rate * dt));

type Ease = (t: number) => number;
/** Soft on both ends, quick through the middle. */
export const glide: Ease = (t) => (t < 0.5 ? 8 * t ** 4 : 1 - 8 * (1 - t) ** 4);
export const soft: Ease = (t) => t * t * t * (t * (t * 6 - 15) + 10);
/** Leaves fast, lands gently. */
export const land: Ease = (t) => 1 - (1 - t) ** 4;
/** Gathers speed. */
export const launch: Ease = (t) => t ** 3;

/** Rises between a and b, falls between c and d. */
export const window4 = (t: number, a: number, b: number, c: number, d: number, e: Ease = soft) => e(seg(t, a, b)) * (1 - e(seg(t, c, d)));

/**
 * A curve through keys `[time, ...values]` with continuous speed and no overshoot (monotone cubic). Near-equal
 * neighbouring keys read as slow motion, distant ones as a burst, and the hand-over between them has no seam.
 */
export function curve(keys: number[][]) {
  const n = keys.length, dim = keys[0].length - 1;
  const slope: number[][] = keys.map(() => new Array(dim).fill(0));
  for (let c = 0; c < dim; c++) {
    const d = keys.slice(0, -1).map((k, i) => (keys[i + 1][c + 1] - k[c + 1]) / (keys[i + 1][0] - k[0]));
    for (let i = 1; i < n - 1; i++) {
      if (d[i - 1] * d[i] <= 0) continue;
      const h0 = keys[i][0] - keys[i - 1][0], h1 = keys[i + 1][0] - keys[i][0];
      const w1 = 2 * h1 + h0, w2 = h1 + 2 * h0;
      slope[i][c] = (w1 + w2) / (w1 / d[i - 1] + w2 / d[i]);
    }
  }
  return (t: number, out: number[] = []) => {
    if (t <= keys[0][0]) {
      for (let c = 0; c < dim; c++) out[c] = keys[0][c + 1];
      return out;
    }
    if (t >= keys[n - 1][0]) {
      for (let c = 0; c < dim; c++) out[c] = keys[n - 1][c + 1];
      return out;
    }
    let i = 0;
    while (t > keys[i + 1][0]) i++;
    const h = keys[i + 1][0] - keys[i][0], x = (t - keys[i][0]) / h;
    const x2 = x * x, x3 = x2 * x;
    for (let c = 0; c < dim; c++)
      out[c] =
        (2 * x3 - 3 * x2 + 1) * keys[i][c + 1] + (x3 - 2 * x2 + x) * h * slope[i][c] +
        (3 * x2 - 2 * x3) * keys[i + 1][c + 1] + (x3 - x2) * h * slope[i + 1][c];
    return out;
  };
}
