import {
  AdditiveBlending, BufferAttribute, Color, DynamicDrawUsage, Group, InstancedBufferAttribute, InstancedBufferGeometry,
  InstancedMesh, MathUtils, Matrix4, Mesh, type MeshStandardMaterial, Object3D, Quaternion, ShaderMaterial,
  SphereGeometry, Vector3,
} from 'three';
import { projects, skills, type ProjectId } from '../../data/profile';
import type { Quality } from '../../film/quality';
import { CELL_RADIUS, CELL_Z, SCALE, type Aperture } from '../aperture/Aperture';
import { band, merge, turn } from '../aperture/geometry';
import { dissolve, emitter, INK, titanium } from '../materials';
import { HELIX_RADIUS, links, nodes, projectAt, type Link } from './layout';

export interface ConstellationState {
  /** 0: cells sit in the bezel. 1: cells are out in the constellation. */
  out: number;
  /** 1 while the nodes stretch away into the tunnel. */
  leave: number;
  links: number;
  center: Vector3;
  tall: boolean;
  /** Rotation of the helix. */
  turn: number;
  time: number;
  glow: number;
}

const SEG = 20;

export class Constellation {
  readonly root = new Group();
  /** Current world position of every skill and every project node. */
  readonly skillPos = skills.map(() => new Vector3());
  readonly projectPos = projects.map(() => new Vector3());
  /** 0 to 1, how strongly each one is lit. */
  readonly skillLit = new Float32Array(skills.length).fill(0.5);
  readonly projectLit = new Float32Array(projects.length).fill(0.5);
  /** Set from the interface. */
  active: { skill: number; project: number } = { skill: -1, project: -1 };

  private collars: InstancedMesh;
  private gems: InstancedMesh;
  private links: Link[];
  private ribbon: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private pa: InstancedBufferAttribute;
  private pb: InstancedBufferAttribute;
  private pc: InstancedBufferAttribute;
  private heat: InstancedBufferAttribute;
  private lit: Float32Array;
  private d = new Object3D();
  private m = new Matrix4();
  private home = new Vector3();
  private v = new Vector3();
  private mid = new Vector3();
  private qh = new Quaternion();
  private c = new Color();

  constructor(q: Quality, private aperture: Aperture) {
    const n = skills.length;
    const metal = dissolve(titanium(q, { tone: 0.62, brushed: false, roughness: 0.24 }), aperture.reveal) as MeshStandardMaterial;
    const collar = merge([
      turn(band(0.078, 0.122, 0.045, 0.012), { seg: 28 }),
      turn([[0.122, -0.045], [0.122, -0.02], [0.142, -0.012], [0.142, -0.045]], { seg: 28 }),
    ]);
    this.collars = new InstancedMesh(collar, metal, n);
    const gem = new SphereGeometry(0.08, 20, 14);
    gem.scale(1, 1, 0.62);
    this.gems = new InstancedMesh(gem, emitter(INK.sodium, 3), n);
    for (const x of [this.collars, this.gems]) {
      x.instanceMatrix.setUsage(DynamicDrawUsage);
      x.frustumCulled = false;
      this.root.add(x);
    }
    this.gems.setColorAt(0, this.c.set(1, 1, 1));

    this.links = links(projects.map((p) => p.id));
    this.lit = new Float32Array(this.links.length).fill(0);
    const g = new InstancedBufferGeometry();
    const pos = new Float32Array((SEG + 1) * 2 * 3);
    const idx: number[] = [];
    for (let i = 0; i <= SEG; i++) {
      pos.set([i / SEG, -1, 0, i / SEG, 1, 0], i * 6);
      if (i < SEG) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    }
    g.setAttribute('position', new BufferAttribute(pos, 3));
    g.setIndex(idx);
    const attr = (size: number) => new InstancedBufferAttribute(new Float32Array(this.links.length * size), size).setUsage(DynamicDrawUsage) as InstancedBufferAttribute;
    this.pa = attr(3);
    this.pb = attr(3);
    this.pc = attr(3);
    this.heat = attr(2);
    g.setAttribute('aA', this.pa);
    g.setAttribute('aB', this.pb);
    g.setAttribute('aC', this.pc);
    g.setAttribute('aHeat', this.heat);
    g.instanceCount = this.links.length;
    this.ribbon = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: {
          uRes: { value: new Vector3(1, 1, 1) }, uTime: { value: 0 }, uOn: { value: 0 },
          uHot: { value: INK.sodium }, uCold: { value: INK.bone },
        },
        vertexShader: /* glsl */ `
          attribute vec3 aA, aB, aC; attribute vec2 aHeat;
          uniform vec3 uRes; varying vec2 vUv; varying vec2 vHeat; varying float vLen;
          vec3 curve(float t){ float u = 1. - t; return u*u*aA + 2.*u*t*aC + t*t*aB; }
          void main(){
            float t = position.x;
            vec4 p0 = projectionMatrix * viewMatrix * vec4(curve(t), 1.);
            vec4 p1 = projectionMatrix * viewMatrix * vec4(curve(min(1., t + .02) == t ? t - .02 : t + .02), 1.);
            vec2 d = (p1.xy / p1.w - p0.xy / p0.w) * vec2(uRes.x / uRes.y, 1.);
            d = length(d) > 1e-6 ? normalize(d) : vec2(1., 0.);
            float w = (mix(1.3, 4.6, aHeat.x) * uRes.z) / uRes.y * 2.;
            p0.xy += vec2(-d.y / (uRes.x / uRes.y), d.x) * position.y * w * p0.w;
            vUv = position.xy; vHeat = aHeat; vLen = distance(aA, aB);
            gl_Position = p0;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime, uOn; uniform vec3 uHot, uCold;
          varying vec2 vUv; varying vec2 vHeat; varying float vLen;
          void main(){
            float core = exp(-vUv.y * vUv.y * 3.5);
            float draw = smoothstep(0., .08, uOn * 1.15 - vUv.x * mix(1., .9, vHeat.y));
            float ends = smoothstep(0., .05, vUv.x) * smoothstep(1., .93, vUv.x);
            // a signal travels from the skill to the project
            float s = fract(vUv.x - uTime * .55 + vHeat.y * 3.1);
            float pulse = pow(s, 14.) * vHeat.x;
            vec3 c = mix(uCold * .15, uHot * 3., vHeat.x) + vec3(1., .75, .45) * pulse * 12.;
            gl_FragColor = vec4(c * core * draw * ends, 1.);
          }`,
        transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      }),
    );
    this.ribbon.frustumCulled = false;
    this.ribbon.renderOrder = 2;
    this.root.add(this.ribbon);
  }

  /** Target of a skill cell in world space. */
  private skillTarget(i: number, s: ConstellationState, out: Vector3) {
    const n = nodes[i];
    if (s.tall) {
      const a = n.angle + s.turn;
      out.set(Math.sin(a) * HELIX_RADIUS, n.y, Math.cos(a) * HELIX_RADIUS);
    } else {
      out.copy(n.wide);
      out.x += Math.sin(s.time * 0.27 + i * 1.7) * 0.16;
      out.y += Math.cos(s.time * 0.31 + i * 2.3) * 0.16;
      out.z += Math.sin(s.time * 0.22 + i) * 0.3;
    }
    return out.add(s.center);
  }

  projectTarget(id: ProjectId, s: Pick<ConstellationState, 'tall' | 'center'>) {
    return projectAt(id, s.tall).add(s.center);
  }

  update(s: ConstellationState, width: number, height: number, dpr: number, dt: number) {
    const n = skills.length;
    const bezel = this.aperture.bezel;
    const any = this.active.skill >= 0 || this.active.project >= 0;
    const ease = 1 - Math.exp(-dt * 9);

    // who is lit
    const skillOn = (i: number) => {
      if (!any) return 0.45;
      if (this.active.skill === i) return 1;
      if (this.active.project >= 0) return skills[i].projects?.includes(projects[this.active.project].id) ? 1 : 0.06;
      return 0.06;
    };
    const projectOn = (k: number) => {
      if (!any) return 0.45;
      if (this.active.project === k) return 1;
      if (this.active.skill >= 0) return skills[this.active.skill].projects?.includes(projects[k].id) ? 1 : 0.06;
      return 0.06;
    };
    for (let k = 0; k < projects.length; k++) this.projectLit[k] += (projectOn(k) - this.projectLit[k]) * ease;

    for (let i = 0; i < n; i++) {
      this.skillLit[i] += (skillOn(i) - this.skillLit[i]) * ease;
      const a = Math.PI / 2 - (i / n) * Math.PI * 2;
      this.home.set(Math.cos(a) * CELL_RADIUS, Math.sin(a) * CELL_RADIUS, CELL_Z).applyMatrix4(bezel.matrixWorld);
      // cells leave one after another and arrive on a curved path
      const o = MathUtils.clamp(s.out * 1.55 - (i / n) * 0.55, 0, 1);
      const e = o * o * (3 - 2 * o);
      this.skillTarget(i, s, this.v);
      const p = this.skillPos[i];
      this.mid.copy(this.home).lerp(this.v, 0.5);
      this.mid.z += 7 + (i % 5);
      this.mid.y += Math.sin(i * 2.1) * 4;
      const u = 1 - e;
      p.set(0, 0, 0).addScaledVector(this.home, u * u).addScaledVector(this.mid, 2 * u * e).addScaledVector(this.v, e * e);
      if (s.leave > 0) {
        const l = s.leave ** 2.4;
        p.z -= l * (36 + (i % 7) * 7);
        p.x = MathUtils.lerp(p.x, s.center.x + Math.sign(p.x - s.center.x || 1) * 5.5, l * 0.7);
      }
      this.d.position.copy(p);
      bezel.getWorldQuaternion(this.qh);
      this.d.quaternion.copy(this.qh);
      if (e > 0) {
        this.d.quaternion.slerp(new Quaternion(), e);
        this.d.rotateY(Math.sin(s.time * 0.5 + i) * 0.5 * e);
        this.d.rotateX(Math.cos(s.time * 0.43 + i * 1.3) * 0.4 * e);
      }
      const size = SCALE * MathUtils.lerp(1, s.tall ? 1.15 : 1.05, e) * (1 + 0.5 * Math.max(0, this.skillLit[i] - 0.45) * e);
      this.d.scale.set(size, size, size * (1 + s.leave * 14));
      this.d.updateMatrix();
      this.collars.setMatrixAt(i, this.d.matrix);
      this.gems.setMatrixAt(i, this.d.matrix);
      const l = MathUtils.lerp(0.42, 0.16 + this.skillLit[i] * 1.3 + Math.max(0, this.skillLit[i] - 0.5) * 3, e) * s.glow;
      this.gems.setColorAt(i, this.c.setScalar(l));
    }
    this.collars.instanceMatrix.needsUpdate = true;
    this.gems.instanceMatrix.needsUpdate = true;
    if (this.gems.instanceColor) this.gems.instanceColor.needsUpdate = true;

    this.ribbon.visible = s.links > 0.002;
    if (!this.ribbon.visible) return;
    this.links.forEach((l, i) => {
      const a = this.skillPos[l.a];
      const b = l.project ? this.projectPos[l.b] : this.skillPos[l.b];
      const on = !any ? (l.project ? 0.16 : 0) :
        l.project
          ? this.active.skill === l.a || this.active.project === l.b ? 1 : 0
          : 0;
      this.lit[i] += (on - this.lit[i]) * ease;
      this.pa.setXYZ(i, a.x, a.y, a.z);
      this.pb.setXYZ(i, b.x, b.y, b.z);
      this.mid.copy(a).lerp(b, 0.5).sub(s.center).multiplyScalar(l.project ? 0.86 : 1.12).add(s.center);
      this.mid.z += l.project ? 1.6 : -0.8;
      this.pc.setXYZ(i, this.mid.x, this.mid.y, this.mid.z);
      this.heat.setXY(i, this.lit[i], (i * 0.618) % 1);
    });
    for (const a of [this.pa, this.pb, this.pc, this.heat]) a.needsUpdate = true;
    const u = this.ribbon.material.uniforms;
    u.uOn.value = s.links;
    u.uTime.value = s.time;
    (u.uRes.value as Vector3).set(width, height, dpr);
    void this.m;
  }
}
