import {
  CanvasTexture, Data3DTexture, DataTexture, LinearFilter, LinearMipmapLinearFilter, NoColorSpace, RedFormat,
  RepeatWrapping, RGBAFormat, SRGBColorSpace, UnsignedByteType,
} from 'three';

/** Small deterministic generator, so every visit builds the same world. */
export function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

let volume: Data3DTexture | null = null;

/** Tileable 3D noise: three octaves of value noise, packed in one byte per voxel. */
export function noiseVolume(): Data3DTexture {
  if (volume) return volume;
  const n = 32;
  const out = new Float32Array(n * n * n);
  const rand = rng(7);
  for (const [cells, amp] of [[4, 0.55], [8, 0.3], [16, 0.15]] as const) {
    const g = new Float32Array(cells ** 3).map(() => rand());
    const at = (x: number, y: number, z: number) => g[(x % cells) + (y % cells) * cells + (z % cells) * cells * cells];
    const k = n / cells;
    for (let z = 0; z < n; z++)
      for (let y = 0; y < n; y++)
        for (let x = 0; x < n; x++) {
          const fx = x / k, fy = y / k, fz = z / k;
          const ix = Math.floor(fx), iy = Math.floor(fy), iz = Math.floor(fz);
          const s = (t: number) => t * t * (3 - 2 * t);
          const u = s(fx - ix), v = s(fy - iy), w = s(fz - iz);
          const l = (a: number, b: number, t: number) => a + (b - a) * t;
          const c = (j: number, m: number) => l(at(ix, iy + j, iz + m), at(ix + 1, iy + j, iz + m), u);
          out[x + y * n + z * n * n] += amp * l(l(c(0, 0), c(1, 0), v), l(c(0, 1), c(1, 1), v), w);
        }
  }
  let lo = 1, hi = 0;
  for (const v of out) (lo = Math.min(lo, v)), (hi = Math.max(hi, v));
  const bytes = new Uint8Array(out.length).map((_, i) => ((out[i] - lo) / (hi - lo)) * 255);
  volume = new Data3DTexture(bytes, n, n, n);
  volume.format = RedFormat;
  volume.type = UnsignedByteType;
  volume.wrapS = volume.wrapT = volume.wrapR = RepeatWrapping;
  volume.minFilter = volume.magFilter = LinearFilter;
  volume.unpackAlignment = 1;
  volume.needsUpdate = true;
  return volume;
}

let brushed: { normal: DataTexture; rough: DataTexture } | null = null;

/**
 * Machined metal: long scratches along U. The height field gives a normal map, and the same scratches
 * vary the roughness, which is what makes the highlight break up the way real titanium does.
 */
export function brushedMetal() {
  if (brushed) return brushed;
  const w = 256, h = 512;
  const rand = rng(21);
  const height = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    // each scratch line is a loop of a few random levels, smoothly joined
    const knots = 5;
    const levels = Array.from({ length: knots }, () => rand());
    const depth = 0.35 + 0.65 * rand() ** 2;
    for (let x = 0; x < w; x++) {
      const f = (x / w) * knots;
      const i = Math.floor(f);
      const t = f - i;
      const s = t * t * (3 - 2 * t);
      height[y * w + x] = (levels[i] * (1 - s) + levels[(i + 1) % knots] * s) * depth + rand() * 0.05;
    }
  }
  const normal = new Uint8Array(w * h * 4);
  const rough = new Uint8Array(w * h * 4);
  const at = (x: number, y: number) => height[((y + h) % h) * w + ((x + w) % w)];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const dx = (at(x + 1, y) - at(x - 1, y)) * 0.4;
      const dy = (at(x, y + 1) - at(x, y - 1)) * 0.9;
      const l = Math.hypot(dx, dy, 1);
      normal[i] = (-dx / l) * 127 + 128;
      normal[i + 1] = (-dy / l) * 127 + 128;
      normal[i + 2] = (1 / l) * 127 + 128;
      normal[i + 3] = 255;
      const r = 0.72 + at(x, y) * 0.4;
      rough[i] = rough[i + 1] = rough[i + 2] = Math.min(255, r * 220);
      rough[i + 3] = 255;
    }
  const make = (data: Uint8Array) => {
    const t = new DataTexture(data, w, h, RGBAFormat, UnsignedByteType);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.minFilter = LinearMipmapLinearFilter;
    t.magFilter = LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 8;
    t.colorSpace = NoColorSpace;
    t.needsUpdate = true;
    return t;
  };
  brushed = { normal: make(normal), rough: make(rough) };
  return brushed;
}

/** Text drawn once to a canvas, used for engraving. */
export function engraving(width: number, height: number, draw: (c: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext('2d')!;
  draw(c);
  const t = new CanvasTexture(canvas);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  t.wrapS = RepeatWrapping;
  t.generateMipmaps = true;
  t.minFilter = LinearMipmapLinearFilter;
  return t;
}
