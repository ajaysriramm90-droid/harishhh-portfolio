import {
  type BufferGeometry, Color, DoubleSide, Group, MathUtils, Mesh, MeshDepthMaterial, RGBADepthPacking, Vector3, Vector4,
} from 'three';
import type { Quality } from '../../film/quality';
import { patch, titanium } from '../materials';
import { extrude, type Letter } from './extrude';
import data from './glyphs.json';

export interface NameState {
  /** Arrival of the letters after the loader. */
  intro: number;
  /** Weights thin out in a wave from the O while the camera closes in. */
  open: number;
  pointerX: number;
  pointerY: number;
  /** How strongly the pointer feeds the letters. */
  touch: number;
  velocity: number;
  time: number;
}

export type Cut = 'wide' | 'tall';
type Layout = { cap: number; lines: Letter[][] };
const cuts = data as unknown as Record<Cut, Layout>;

const HEAD = /* glsl */ `
attribute vec3 aLight; attribute float aL;
uniform vec4 uA[13]; uniform vec4 uB[13];
vec3 turnLetter(vec3 p, vec4 b){
  float c = cos(b.x), s = sin(b.x); p.yz = mat2(c, s, -s, c) * p.yz;
  c = cos(b.y); s = sin(b.y); p.xz = mat2(c, -s, s, c) * p.xz;
  return p;
}`;
const PICK = 'int lI = int(mod(aL, 100.) + .5); vec4 lA = uA[lI], lB = uB[lI];';
const NORMAL = `${PICK} objectNormal = turnLetter(objectNormal, lB);`;
const POSITION = `
vec3 lP = mix(position, aLight, lA.w);
#if defined(USE_NORMALMAP)
  if (aL > 50.) { vNormalMapUv = (normalMapTransform * vec3(lP.xy, 1.)).xy; vRoughnessMapUv = (roughnessMapTransform * vec3(lP.xy, 1.)).xy; }
#endif
transformed = turnLetter(lP * vec3(lB.z, lB.z, 1.), lB) + lA.xyz;`;

const REST = 0.2;

/** The name as solid titanium. Thirteen letters in one draw call, each with its own weight, position and tilt. */
export class Name3D {
  readonly root = new Group();
  readonly width: number;
  readonly height: number;
  readonly floor: number;
  /** Centre of the opening in the O when the camera arrives. */
  readonly portal = new Vector3();
  private a = Array.from({ length: 13 }, () => new Vector4());
  private b = Array.from({ length: 13 }, () => new Vector4());
  private lines: { letters: Letter[]; k: number; y: number; h: number }[];
  private w = new Float32Array(13).fill(REST);
  private z = new Float32Array(13);
  private x = new Float32Array(13);
  readonly solid: Mesh;
  private ghost: Mesh | null = null;

  constructor(q: Quality, readonly cut: Cut) {
    const L = cuts[cut];
    const W = (this.width = cut === 'wide' ? 14.2 : 6.3);
    const gap = cut === 'wide' ? 0.3 : 0.26;
    const sum = (ls: Letter[], w: number) => ls.reduce((s, l) => s + MathUtils.lerp(l.adv[0], l.adv[1], w), 0);
    const lines = L.lines.map((letters) => {
      const k = W / sum(letters, REST);
      return { letters, k, h: L.cap * k, y: 0 };
    });
    this.height = lines[0].h + lines[1].h + gap;
    lines[0].y = this.height / 2 - lines[0].h / 2;
    lines[1].y = -this.height / 2 + lines[1].h / 2;
    this.lines = lines;
    this.floor = -this.height / 2 - (cut === 'wide' ? 0.34 : 0.3);

    const depth = cut === 'wide' ? 1.15 : 0.95;
    const geo: BufferGeometry = extrude(L.lines.flat(), { depth, cap: L.cap, bevel: [0.03, 0.006], steps: q.name === 'low' ? 2 : 3 });
    const uniforms = { uA: { value: this.a }, uB: { value: this.b } };
    // the name always gets the full anisotropic metal, on every tier: it is the first thing anyone sees
    const metal = titanium({ ...q, name: 'mid' }, { tone: 0.92, scale: [0.34, 1.5], roughness: 0.3, bump: 0.3 });
    metal.side = DoubleSide;
    metal.envMapIntensity = cut === 'tall' ? 1.5 : 1.15;
    patch(metal, { key: 'name', uniforms, vertexHead: HEAD, normal: NORMAL, position: POSITION });
    this.solid = new Mesh(geo, metal);
    this.solid.frustumCulled = false;
    this.root.add(this.solid);
    if (q.shadow) {
      this.solid.castShadow = this.solid.receiveShadow = true;
      this.solid.customDepthMaterial = patch(new MeshDepthMaterial({ depthPacking: RGBADepthPacking, side: DoubleSide }), {
        key: 'name-depth', uniforms, vertexHead: HEAD, position: `${PICK} ${POSITION}`,
      });
    }
    if (q.mirror) {
      // The floor is black glass: the reflection is the same type, upside down and drowned in graphite.
      const under = titanium(q, { tone: 0.5, scale: [0.34, 1.5], roughness: 0.5 });
      under.side = DoubleSide;
      patch(under, {
        key: 'name-under', uniforms, vertexHead: `${HEAD} varying float vDrop;`, normal: NORMAL,
        position: `${POSITION} vDrop = transformed.y - (${this.floor.toFixed(3)});`,
        fragmentHead: 'varying float vDrop;',
        emissive: 'diffuseColor.rgb *= exp(-max(vDrop, 0.) * .8);',
      });
      this.ghost = new Mesh(geo, under);
      this.ghost.frustumCulled = false;
      this.ghost.scale.y = -1;
      this.ghost.position.y = this.floor * 2;
      this.root.add(this.ghost);
    }
    this.layout(new Float32Array(13).fill(0.62));
    this.portal.set(this.x[1], this.lines[0].y, 0);
    this.layout(this.w);
  }

  /** Justifies both lines to the same width whatever weights the letters have. */
  private layout(w: ArrayLike<number>) {
    let i = 0;
    for (const line of this.lines) {
      const n = line.letters.length;
      const adv = line.letters.map((l, j) => MathUtils.lerp(l.adv[0], l.adv[1], w[i + j]) * line.k);
      const space = (this.width - adv.reduce((s, x) => s + x, 0)) / (n - 1);
      let x = -this.width / 2;
      for (let j = 0; j < n; j++) {
        this.x[i + j] = x + adv[j] / 2;
        x += adv[j] + space;
      }
      i += n;
    }
  }

  update(s: NameState, dt: number) {
    const ease = 1 - Math.exp(-dt * 7);
    let i = 0;
    for (const line of this.lines)
      for (let j = 0; j < line.letters.length; j++, i++) {
        const dx = s.pointerX - this.x[i], dy = (s.pointerY - line.y) * 1.4;
        const near = Math.exp(-(dx * dx + dy * dy) / (this.cut === 'wide' ? 5.5 : 2.2)) * s.touch;
        // distance from the O decides when a letter thins out
        const far = Math.hypot(this.x[i] - this.portal.x, line.y - this.portal.y) / this.width;
        const open = MathUtils.smoothstep(s.open * 1.5 - far * 0.7, 0, 1);
        const breathe = Math.sin(s.time * 0.6 + i * 0.55) * 0.05;
        const idle = MathUtils.clamp(REST + breathe - near * 0.34 + Math.abs(s.velocity) * 0.25, 0, 1);
        const target = MathUtils.lerp(idle, i === 1 ? 0.62 : 0.8, open);
        this.w[i] += (target - this.w[i]) * (s.open > 0.02 ? 1 : ease);
        this.z[i] += (near * 0.55 - this.z[i]) * ease;
      }
    this.layout(this.w);

    i = 0;
    for (const line of this.lines)
      for (let j = 0; j < line.letters.length; j++, i++) {
        // letters stand up out of the floor, from the middle outward
        const mid = Math.abs(j - (line.letters.length - 1) / 2) / line.letters.length;
        const t = MathUtils.clamp(s.intro * 1.9 - mid * 0.75 - (line === this.lines[1] ? 0 : 0.15), 0, 1);
        const e = 1 - (1 - t) ** 4;
        this.a[i].set(this.x[i], line.y - (1 - e) * (this.height + 1.4), this.z[i] + (1 - e) * -2.5, MathUtils.lerp(1, this.w[i], e));
        this.b[i].set((1 - e) * -1.15 + s.velocity * 0.1, MathUtils.clamp((s.pointerX - this.x[i]) * 0.012, -0.12, 0.12) * s.touch, line.k, 0);
      }
    this.root.visible = s.intro > 0.001;
  }

  setMirrorTone(v: number) {
    if (this.ghost) (this.ghost.material as unknown as { color: Color }).color.setRGB(0.27 * v, 0.25 * v, 0.228 * v);
  }
}
