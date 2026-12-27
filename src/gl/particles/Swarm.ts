import {
  AdditiveBlending, BufferAttribute, DataArrayTexture, FloatType, InstancedBufferGeometry, type IUniform, Matrix4, Mesh,
  NearestFilter, type PerspectiveCamera, RGBAFormat, ShaderMaterial, type Texture, Triangle, Vector2, Vector3,
} from 'three';
import { CURL, HASH } from '../shader/chunks';
import { INK } from '../materials';
import { rng } from '../textures';
import type { Wall } from '../tunnel/Tiles';

const QUAD = new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]);

/** Quad that stretches between where a point is and where it was a moment ago. That is real motion blur, per particle. */
export const STREAK = /* glsl */ `
uniform mat4 uPrevVP; uniform vec2 uRes; uniform float uShutter, uMinPx;
varying vec2 vQ; varying float vLen; varying float vA;
void streak(vec3 now, vec3 before, float size, vec2 corner){
  vec4 c1 = projectionMatrix * viewMatrix * vec4(now, 1.);
  vec4 c0 = uPrevVP * vec4(before, 1.);
  if (c1.w < .12) { gl_Position = vec4(2., 2., 2., 1.); vA = 0.; vLen = 0.; vQ = corner; return; }
  vec2 asp = vec2(uRes.x / uRes.y, 1.);
  vec2 s1 = c1.xy / c1.w * asp, s0 = c0.w > .12 ? c0.xy / c0.w * asp : s1;
  vec2 d = (s1 - s0) * uShutter;
  float len = length(d);
  d = len > 1e-5 ? d / len : vec2(1., 0.);
  len = min(len, .55);
  float r = size * projectionMatrix[1][1] / c1.w;
  float lo = uMinPx * 2. / uRes.y;
  vA = min(1., (r * r) / (lo * lo));
  r = max(r, lo);
  // the same light spread over a longer streak is dimmer
  vA *= r / (r + len * .32);
  vLen = len * .5 / r;
  vQ = vec2(corner.x * (1. + vLen), corner.y);
  vec2 p = s1 - d * len * .5 + d * corner.x * (r + len * .5) + vec2(-d.y, d.x) * corner.y * r;
  gl_Position = vec4(p / asp * c1.w, c1.z, c1.w);
}`;
export const STREAK_FRAG = /* glsl */ `
varying vec2 vQ; varying float vLen; varying float vA;
float streakShape(){ vec2 q = vec2(max(abs(vQ.x) - vLen, 0.), vQ.y); float d = dot(q, q); return d > 1. ? 0. : (1. - d) * (1. - d); }`;

export interface SwarmState {
  on: number;
  from: number;
  to: number;
  mix: number;
  offFrom: Vector3;
  offTo: Vector3;
  amp: number;
  size: number;
  power: number;
  /** 1 while the particles still carry the colours of the display they came from. */
  carry: number;
  heat: number;
  time: number;
  pointer: Vector3;
  push: number;
}

export const LAYER = { cloud: 0, object: 1, wall: 2, glyph: 3 };

export class Swarm {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly side: number;
  private data: Float32Array;
  private tex: DataArrayTexture;
  private u: Record<string, IUniform>;
  private vp = new Matrix4();
  private fresh = true;
  private lastMix = 0;
  private lastPair = -1;

  constructor(side: number, glyphs: number) {
    this.side = side;
    const layers = LAYER.glyph + glyphs;
    this.data = new Float32Array(side * side * 4 * layers);
    this.tex = new DataArrayTexture(this.data, side, side, layers);
    this.tex.format = RGBAFormat;
    this.tex.type = FloatType;
    this.tex.minFilter = this.tex.magFilter = NearestFilter;
    this.tex.generateMipmaps = false;
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(QUAD, 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    g.instanceCount = side * side;
    this.u = {
      uT: { value: this.tex }, uSide: { value: side }, uA: { value: 0 }, uB: { value: 1 }, uMix: { value: 0 }, uMix0: { value: 0 },
      uOffA: { value: new Vector3() }, uOffB: { value: new Vector3() }, uTime: { value: 0 }, uAmp: { value: 1 }, uSize: { value: 0.03 }, uOn: { value: 0 },
      uPower: { value: 1 }, uCarry: { value: 0 }, uHeat: { value: 0 }, tPic: { value: null as Texture | null }, uHot: { value: INK.sodium }, uCold: { value: INK.bone },
      uXenon: { value: INK.xenon }, uPointer: { value: new Vector3() }, uPush: { value: 0 },
      uPrevVP: { value: this.vp }, uRes: { value: new Vector2(1, 1) }, uShutter: { value: 1 }, uMinPx: { value: 0.75 },
    };
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: this.u,
        vertexShader: /* glsl */ `
          precision highp sampler2DArray;
          uniform sampler2DArray uT; uniform int uSide, uA, uB; uniform sampler2D tPic;
          uniform float uMix, uMix0, uTime, uAmp, uSize, uOn, uPower, uCarry, uHeat, uPush;
          uniform vec3 uOffA, uOffB, uHot, uCold, uXenon, uPointer;
          varying vec3 vC;
          ${HASH}
          ${CURL}
          ${STREAK}
          float order(vec4 r, float mx){ float m = clamp(mx * 1.55 - r.w * .55, 0., 1.); return m * m * m * (m * (m * 6. - 15.) + 10.); }
          vec3 path(vec3 a, vec3 b, float m, vec4 r){
            vec3 p = mix(a, b, m);
            float k = sin(m * 3.14159);
            vec3 f = swirl(p * .13 + r.xyz * .5 + uTime * .04);
            p += f * k * uAmp * (.35 + r.x * 1.5);
            p += swirl(p * .8 + uTime * .22 + r.yzx * 4.) * mix(.05, .02, m);
            vec2 d = p.xy - uPointer.xy; float dd = dot(d, d) + pow(p.z - uPointer.z, 2.) * .2;
            p.xy += d / sqrt(dd + .05) * exp(-dd * .42) * uPush;
            p.z += exp(-dd * .42) * uPush * (r.y - .2) * 2.;
            return p;
          }
          void main(){
            int id = gl_InstanceID;
            ivec2 tc = ivec2(id % uSide, id / uSide);
            vec4 a = texelFetch(uT, ivec3(tc, uA), 0), b = texelFetch(uT, ivec3(tc, uB), 0);
            vec4 r = vec4(hash31(float(id) + .5), hash11(float(id) * 1.37 + 9.));
            float m = order(r, uMix), m0 = order(r, uMix0);
            vec3 pa = a.xyz + uOffA, pb = b.xyz + uOffB;
            vec3 now = path(pa, pb, m, r), was = path(pa, pb, m0, r);
            float size = uSize * mix(a.w, b.w, m) * (.55 + r.y * r.y * 1.5);
            streak(now, was, size, position.xy);

            vec3 c = mix(uCold, uHot, smoothstep(.2, .85, r.z + uHeat - .35));
            c = mix(c, uXenon * 1.3, step(.975, r.x));
            float travel = sin(m * 3.14159);
            c = mix(c, uHot * 1.5, travel * .7);
            c *= .55 + 1.5 * r.x * r.x;
            // figures glow like metal out of a furnace: hot at the base, cooling to white at the top
            float fig = step(2.5, float(uB)) * m + step(2.5, float(uA)) * (1. - m);
            vec3 forge = mix(uHot * 1.55, uCold * 1.25, smoothstep(-2.1, 1.5, mix(a.y, b.y, m) + (r.z - .5) * 1.6));
            c = mix(c, forge * (.5 + 1.1 * r.x), min(fig, 1.) * .85 * (1. - travel * .6));
            c *= 1. + step(.985, r.y) * (4. + 4. * sin(uTime * (2. + r.x * 4.) + r.z * 40.)) * min(fig, 1.);
            if (uCarry > .001){
              vec2 uv = (vec2(tc) + .5) / float(uSide);
              c = mix(c, textureLod(tPic, uv, 0.).rgb * 1.5 + .01, uCarry * (1. - smoothstep(0., .6, m)));
            }
            vC = c * uPower * uOn;
          }`,
        fragmentShader: `varying vec3 vC; ${STREAK_FRAG} void main(){ float s = streakShape() * vA; if (s < .002) discard; gl_FragColor = vec4(vC * s, 1.); }`,
        transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 10;
    this.cloud();
  }

  private write(layer: number, i: number, x: number, y: number, z: number, w: number) {
    this.data.set([x, y, z, w], (layer * this.side * this.side + i) * 4);
  }

  /** Where the first visitors' particles come from: a slow disc of dust around the object. */
  private cloud() {
    const rand = rng(3);
    const n = this.side * this.side;
    for (let i = 0; i < n; i++) {
      const arm = Math.floor(rand() * 3) * ((Math.PI * 2) / 3);
      const r = 5 + rand() ** 0.7 * 30;
      const a = arm + r * 0.16 + (rand() - 0.5) * 1.5;
      this.write(LAYER.cloud, i, Math.cos(a) * r, Math.sin(a) * r * 0.62 + (rand() - 0.5) * 4, (rand() - 0.35) * 26 * (0.4 + rand()), 0.7 + rand() * 1.1);
    }
  }

  /** Spreads particles over the real surface of the object, by area. `sources` are world-space meshes. */
  object(sources: Mesh[], center: Vector3) {
    const rand = rng(5);
    const tri = new Triangle(), p = new Vector3();
    const picks: { a: Vector3; b: Vector3; c: Vector3 }[] = [];
    const sums: number[] = [];
    let total = 0;
    for (const m of sources) {
      m.updateWorldMatrix(true, false);
      const pos = m.geometry.attributes.position, idx = m.geometry.index!;
      // large meshes are thinned out: every third triangle is enough to describe the shape
      const step = idx.count > 30000 ? 9 : 3;
      for (let i = 0; i + 2 < idx.count; i += step) {
        const v = [0, 1, 2].map((k) => new Vector3().fromBufferAttribute(pos, idx.getX(i + k)).applyMatrix4(m.matrixWorld));
        tri.set(v[0], v[1], v[2]);
        const area = tri.getArea() * (step / 3);
        if (area < 1e-7) continue;
        total += area;
        sums.push(total);
        picks.push({ a: v[0], b: v[1], c: v[2] });
      }
    }
    const n = this.side * this.side;
    for (let i = 0; i < n; i++) {
      const t = rand() * total;
      let lo = 0, hi = sums.length - 1;
      while (lo < hi) {
        const mid = (lo + hi) >> 1;
        if (sums[mid] < t) lo = mid + 1;
        else hi = mid;
      }
      let u = rand(), v = rand();
      if (u + v > 1) (u = 1 - u), (v = 1 - v);
      const { a, b, c } = picks[lo];
      p.copy(a).multiplyScalar(1 - u - v).addScaledVector(b, u).addScaledVector(c, v).sub(center);
      this.write(LAYER.object, i, p.x, p.y, p.z, 0.72);
    }
  }

  /** One particle per point of a fine grid on the display, in the same curved shape. */
  wall(w: Wall) {
    const s = this.side;
    for (let i = 0; i < s * s; i++) {
      const u = ((i % s) + 0.5) / s - 0.5, v = (Math.floor(i / s) + 0.5) / s - 0.5;
      const th = (u * w.width) / w.radius;
      this.write(LAYER.wall, i, Math.sin(th) * w.radius, v * w.height, w.radius - Math.cos(th) * w.radius, 1.1);
    }
  }

  /** Numbers and signs, sampled from the display face itself. Edges get extra particles so the shapes read crisply. */
  glyph(index: number, text: string, width: number, height: number, wdth: number) {
    const W = 1024, H = 420;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const c = canvas.getContext('2d', { willReadFrequently: true })!;
    (c as unknown as { fontStretch: string }).fontStretch = wdth > 120 ? 'ultra-expanded' : wdth > 105 ? 'expanded' : 'normal';
    let px = 400;
    c.font = `800 ${px}px "Science Gothic", sans-serif`;
    const m = c.measureText(text);
    const inkH = m.actualBoundingBoxAscent + m.actualBoundingBoxDescent;
    px = Math.min((px * (W - 24)) / m.width, (px * (H - 20)) / inkH);
    c.font = `800 ${px}px "Science Gothic", sans-serif`;
    c.fillStyle = '#fff';
    const m2 = c.measureText(text);
    const h2 = m2.actualBoundingBoxAscent + m2.actualBoundingBoxDescent;
    c.fillText(text, (W - m2.width) / 2, (H - h2) / 2 + m2.actualBoundingBoxAscent);
    const img = c.getImageData(0, 0, W, H).data;
    const on = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && img[(y * W + x) * 4 + 3] > 128;
    const fill: number[] = [], edge: number[] = [];
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!on(x, y)) continue;
        fill.push(y * W + x);
        if (!on(x - 2, y) || !on(x + 2, y) || !on(x, y - 2) || !on(x, y + 2)) edge.push(y * W + x);
      }
    const scale = Math.min(width / m2.width, height / h2);
    const rand = rng(31 + index);
    const n = this.side * this.side;
    for (let i = 0; i < n; i++) {
      const stray = rand() < 0.035;
      const list = rand() < 0.4 && edge.length ? edge : fill;
      const at = list[Math.floor(rand() * list.length)] ?? 0;
      let x = ((at % W) + rand() - W / 2) * scale, y = -(Math.floor(at / W) + rand() - H / 2) * scale;
      const deep = list === edge ? 0.95 : 0.7;
      let z = (rand() - 0.5) * deep;
      if (stray) (x *= 1.25), (y += (rand() - 0.5) * 6), (z += (rand() - 0.5) * 8);
      this.write(LAYER.glyph + index, i, x, y, z, list === edge ? 0.62 : 0.72);
    }
  }

  upload() {
    this.tex.needsUpdate = true;
  }

  update(s: SwarmState, camera: PerspectiveCamera, w: number, h: number, dt: number, picture: Texture | null) {
    this.mesh.visible = s.on > 0.002;
    const u = this.u;
    const pair = s.from * 64 + s.to;
    if (pair !== this.lastPair) this.lastMix = s.mix;
    this.lastPair = pair;
    u.uA.value = s.from;
    u.uB.value = s.to;
    u.uMix.value = s.mix;
    u.uMix0.value = this.lastMix;
    this.lastMix = s.mix;
    u.uOffA.value.copy(s.offFrom);
    u.uOffB.value.copy(s.offTo);
    u.uTime.value = s.time;
    u.uAmp.value = s.amp;
    u.uSize.value = s.size;
    u.uPower.value = s.power;
    u.uOn.value = s.on;
    u.uCarry.value = s.carry;
    u.uHeat.value = s.heat;
    u.uPointer.value.copy(s.pointer);
    u.uPush.value = s.push;
    u.uRes.value.set(w, h);
    u.uShutter.value = Math.min(2.2, 0.0125 / Math.max(dt, 0.004));
    if (picture) u.tPic.value = picture;
    if (this.fresh) this.track(camera);
    this.fresh = !this.mesh.visible;
  }

  /** Call after rendering: remembers this frame's camera for the next frame's streaks. */
  track(camera: PerspectiveCamera) {
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }
}
