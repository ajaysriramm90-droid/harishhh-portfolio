import {
  AdditiveBlending, type BufferGeometry, Color, DoubleSide, Euler, Group, InstancedBufferAttribute, InstancedMesh,
  type IUniform, MathUtils, Matrix4, Mesh, MeshStandardMaterial, PlaneGeometry, Quaternion, ShaderMaterial,
  SphereGeometry, Vector3,
} from 'three';
import { certifications, education, profile, projects, roles, skills } from '../../data/profile';
import type { Quality } from '../../film/quality';
import { anodised, dissolve, emitter, INK, opticalGlass, patch, titanium } from '../materials';
import { engraving, noiseVolume } from '../textures';
import { around, band, blade, lens, merge, place, screw, turn, type P2 } from './geometry';

/**
 * The Aperture. An optical instrument whose part count is the resume: one cell per skill, one iris blade per
 * certificate, one gimbal ring per role, one lens per project, one light in the middle.
 */

/** World units per model unit. The model's outer radius is about 3.1. */
export const SCALE = 2.2;

/** Where each part sits along the optical axis when the object is pulled apart. */
export const EXPLODED = {
  lens: [4.95, 0.05, -4.0],
  bezel: 3.45,
  ring: [2.3, -2.05, -3.05],
  iris: 1.2,
  core: -1.0,
  rear: -4.95,
};

const HOME = { lens: [0.62, 0.02, -0.86], bezel: 0, ring: [0, 0, 0], iris: 0.3, core: -0.42, rear: -0.98 };
const RINGS = [
  { ri: 2.23, ro: 2.4, half: 0.17 },
  { ri: 1.87, ro: 2.03, half: 0.15 },
  { ri: 1.55, ro: 1.7, half: 0.13 },
];
export const CELL_RADIUS = 2.885;
export const CELL_Z = 0.375;

export interface ApertureState {
  reveal: number;
  explode: number;
  /** Radians of scroll-driven rotation, shared out between the parts at different ratios. */
  spin: number;
  /** How far the gimbal rings swing out of plane. */
  tilt: number;
  /** 0 closed, 1 fully open. */
  iris: number;
  core: number;
  lookX: number;
  lookY: number;
  time: number;
  /** World targets the rings and lenses leave for, with a 0 to 1 blend each. */
  ringOut: number[];
  ringTo: Vector3[];
  ringScale: number;
  lensOut: number[];
  lensTo: Vector3[];
  lensScale: number;
  strips: number;
}

export class Aperture {
  readonly root = new Group();
  readonly bezel = new Group();
  readonly rings: Group[] = [];
  readonly iris = new Group();
  readonly lenses: Group[] = [];
  readonly core = new Group();
  readonly rear = new Group();
  readonly eye = new Group();
  readonly reveal: IUniform<number> = { value: 1 };
  /** Solid meshes, for sampling particle targets. */
  readonly solids: Mesh[] = [];

  private blades: InstancedMesh;
  private bladeText: InstancedMesh;
  private strips: ShaderMaterial[] = [];
  private coreMat: ShaderMaterial;
  private haloMat: ShaderMaterial;
  private m = new Matrix4();
  private m2 = new Matrix4();
  private q = new Quaternion();
  private e = new Euler();
  private v = new Vector3();
  private irisNow = -1;
  private cage: Mesh;

  constructor(q: Quality) {
    const metal = dissolve(titanium(q, { scale: [1.3, 2.2], roughness: 0.33 }), this.reveal);
    const metalDark = dissolve(titanium(q, { tone: 0.4, scale: [1.3, 2.2], roughness: 0.3 }), this.reveal);
    const black = dissolve(anodised(q), this.reveal);
    const hi = q.name === 'low' ? 0.6 : 1;
    const seg = Math.round(160 * hi);
    const add = (g: Group, geo: BufferGeometry, mat: MeshStandardMaterial, solid = true) => {
      const mesh = new Mesh(geo, mat);
      mesh.castShadow = mesh.receiveShadow = q.shadow > 0;
      g.add(mesh);
      if (solid) this.solids.push(mesh);
      return mesh;
    };

    /* ---- Bezel: the housing the cells are set into ---- */
    const housing: P2[] = [
      [2.6, -0.46], [3.0, -0.46], [3.06, -0.4], [3.06, -0.07], [3.0, -0.03], [3.0, 0.03], [3.09, 0.07], [3.09, 0.26],
      [3.03, 0.33], [2.7, 0.4], [2.66, 0.36], [2.66, 0.3], [2.6, 0.24],
    ];
    add(this.bezel, turn(housing, { seg }), metal);
    // grip: fine teeth on the outer wall, like a focus ring
    const teeth = Math.round(180 * hi);
    add(this.bezel, around(teeth, (a, b) => turn([[3.05, -0.38], [3.105, -0.36], [3.105, -0.11], [3.05, -0.09]], { from: a, to: b, seg: 180 }), 0.52), metalDark, false);
    // the name ring, engraved the way lens makers do it
    const label = `${profile.name.toUpperCase()}      1:${education[0].score}      B.E. CSE  2023\u201327      \u00d8${skills.length}      `;
    const map = engraving(4096, 128, (c) => {
      c.fillStyle = '#050607';
      c.fillRect(0, 0, 4096, 128);
      c.font = '600 62px "Science Gothic", sans-serif';
      (c as unknown as { fontStretch: string }).fontStretch = 'expanded';
      c.fillStyle = '#e9e4da';
      c.textBaseline = 'middle';
      const w = c.measureText(label).width;
      const n = Math.max(1, Math.round(4096 / w));
      for (let i = 0; i < n; i++) {
        c.save();
        c.translate((i * 4096) / n, 66);
        c.scale(4096 / n / w, 1);
        c.fillText(label, 0, 0);
        c.restore();
      }
    });
    const nameRing = turn([[2.655, 0.32], [2.47, 0.13]], { closed: false, seg });
    const nuv = nameRing.attributes.uv, np = nameRing.attributes.position;
    for (let i = 0; i < nuv.count; i++) {
      const r = Math.hypot(np.getX(i), np.getY(i));
      nuv.setXY(i, 1 - (Math.floor(i / 2) / (nuv.count / 2 - 1)), (r - 2.47) / 0.185);
    }
    add(this.bezel, nameRing, dissolve(new MeshStandardMaterial({ map, metalness: 0.2, roughness: 0.62, emissive: new Color('#ffffff'), emissiveMap: map, emissiveIntensity: 0.16 }), this.reveal), false);
    add(this.bezel, turn([[2.47, 0.13], [2.47, -0.3], [2.6, -0.42]], { closed: false, seg }), black, false);
    // tick scale between the cells
    const ticks = around(skills.length * 4, (a, _b, i) => {
      const long = i % 4 === 2;
      const w = 0.0045;
      const z = 0.4025, r0 = long ? 2.735 : 2.755;
      return turn([[2.8, z - 0.0215], [r0, z - 0.008]], { closed: false, from: a - w / 2, to: a + w / 2, seg: 8 });
    }, 0.1);
    add(this.bezel, ticks, dissolve(new MeshStandardMaterial({ color: '#efe9dd', roughness: 0.7, emissive: new Color('#efe9dd'), emissiveIntensity: 0.22, side: DoubleSide, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), this.reveal), false);
    add(this.bezel, merge(Array.from({ length: 10 }, (_, i) => {
      const a = ((i + 0.5) / 10) * Math.PI * 2;
      const g = screw(0.05, 0.03);
      g.rotateY(Math.PI);
      return place(g, Math.cos(a) * 2.8, Math.sin(a) * 2.8, -0.46);
    })), metalDark, false);

    /* ---- Three gimbal rings, one per role ---- */
    roles.forEach((_, k) => {
      const { ri, ro, half } = RINGS[k];
      const g = new Group();
      add(g, turn(band(ri, ro, half, 0.028, 0.032), { seg }), metal);
      const w = ro - ri;
      const details: BufferGeometry[] = [];
      if (k === 0) {
        // castellated front edge
        details.push(around(Math.round(72 * hi), (a, b) => turn(band(ri + w * 0.3, ro - w * 0.18, 0.02, 0.008).map(([r, z]) => [r, z + half + 0.012] as P2), { from: a, to: b, seg: 144 }), 0.56));
      } else if (k === 1) {
        for (let i = 0; i < 24; i++) {
          const a = (i / 24) * Math.PI * 2;
          details.push(place(screw(0.034, 0.024), Math.cos(a) * (ri + w / 2), Math.sin(a) * (ri + w / 2), half));
        }
      } else {
        details.push(around(Math.round(96 * hi), (a, b) => turn(band(ri + w * 0.24, ro - w * 0.24, 0.012, 0.005).map(([r, z]) => [r, z + half + 0.006] as P2), { from: a, to: b, seg: 96 }), 0.34));
      }
      add(g, merge(details), metalDark, false);
      // pivots reach out to the next ring, on alternating axes
      const outer = k === 0 ? 2.5 : RINGS[k - 1].ri;
      const pins = [0, Math.PI].map((a0) => {
        const a = a0 + (k % 2 ? Math.PI / 2 : 0);
        const pin = turn([[0.0001, 0], [0.05, 0], [0.05, outer - ro + 0.02], [0.0001, outer - ro + 0.02]], { seg: 20 });
        pin.rotateY(Math.PI / 2);
        pin.translate(ro - 0.01, 0, 0);
        pin.rotateZ(a);
        return pin;
      });
      add(g, merge(pins), metalDark, false);
      // light strips set into the outer groove and the bore
      const strip = emitter(INK.sodium, 5);
      this.strips.push(strip);
      const sg = merge([
        turn([[ro - 0.03, -0.026], [ro - 0.03, 0.026]], { closed: false, seg }),
        turn([[ri - 0.002, half * 0.42], [ri - 0.002, half * 0.2]], { closed: false, seg }),
      ]);
      g.add(new Mesh(sg, strip));
      this.rings.push(g);
      this.root.add(g);
    });

    /* ---- Iris: one blade per certificate ---- */
    add(this.iris, turn(band(1.36, 1.5, 0.1, 0.022), { seg }), metal);
    add(this.iris, around(36, (a, b) => turn(band(1.395, 1.465, 0.01, 0.004).map(([r, z]) => [r, z + 0.108] as P2), { from: a, to: b, seg: 72 }), 0.3), metalDark, false);
    const n = certifications.length;
    const bladeGeo = blade(0.96, 1.4, MathUtils.degToRad(100), 0.012, 0.038);
    this.blades = new InstancedMesh(bladeGeo, dissolve(titanium(q, { tone: 0.42, scale: [2, 3], roughness: 0.27, bump: 0.2 }), this.reveal), n);
    this.blades.castShadow = this.blades.receiveShadow = q.shadow > 0;
    this.blades.frustumCulled = false;
    this.iris.add(this.blades);

    const rowH = 64;
    const atlas = engraving(1024, rowH * n, (c) => {
      c.clearRect(0, 0, 1024, rowH * n);
      c.fillStyle = '#fff';
      c.font = '500 40px "Martian Mono", monospace';
      c.textBaseline = 'middle';
      certifications.forEach((t, i) => c.fillText(t.toUpperCase(), 8, i * rowH + rowH / 2 + 2, 1008));
    });
    const textGeo = turn([[1.245, 0], [1.13, 0]], { closed: false, from: 0.3, to: 1.42, seg: 160 });
    const tuv = textGeo.attributes.uv, tp = textGeo.attributes.position;
    for (let i = 0; i < tuv.count; i++) {
      const x = tp.getX(i), y = tp.getY(i), a = Math.atan2(y, x);
      tuv.setXY(i, (1.42 - a) / 1.12, (Math.hypot(x, y) - 1.13) / 0.115);
      tp.setZ(i, a * 0.038 + 0.0135);
    }
    textGeo.setAttribute('aRow', new InstancedBufferAttribute(new Float32Array(n).map((_, i) => n - 1 - i), 1));
    const textMat = patch(
      new MeshStandardMaterial({ alphaMap: null, map: atlas, transparent: true, depthWrite: false, roughness: 0.5, metalness: 0, emissive: new Color('#ffb469'), emissiveIntensity: 0.55, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      { key: 'atlas', uniforms: { uReveal: this.reveal }, vertexHead: 'attribute float aRow;', position: `vMapUv = vec2(uv.x, (uv.y + aRow) / ${n.toFixed(1)});`, fragmentHead: 'uniform float uReveal;', emissive: 'diffuseColor.a *= smoothstep(.9, 1., uReveal);' },
    );
    this.bladeText = new InstancedMesh(textGeo, textMat, n);
    this.bladeText.frustumCulled = false;
    this.iris.add(this.bladeText);

    /* ---- Three lenses, one per project, each in its own cell ---- */
    const optics = [
      { r: 1.18, front: 2.1, back: -5.5, edge: 0.12 },
      { r: 0.88, front: 1.7, back: 1.7, edge: 0.08 },
      { r: 1.04, front: -3.4, back: 1.9, edge: 0.16 },
    ];
    projects.forEach((_, k) => {
      const o = optics[k];
      const g = new Group();
      const glass = new Mesh(lens(o.r, o.front, o.back, o.edge, Math.round(96 * hi)), dissolve(opticalGlass(q, 0.5), this.reveal));
      glass.renderOrder = 4 + k;
      g.add(glass);
      add(g, turn(band(o.r - 0.012, o.r + 0.085, 0.085, 0.018), { seg: Math.round(128 * hi) }), k === 1 ? metalDark : metal);
      add(g, around(48, (a, b) => turn(band(o.r + 0.02, o.r + 0.06, 0.008, 0.003).map(([r, z]) => [r, z + 0.09] as P2), { from: a, to: b, seg: 96 }), 0.4), black, false);
      this.lenses.push(g);
      this.eye.add(g);
    });

    /* ---- The light ---- */
    this.coreMat = new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPower: { value: 1 }, uNoise: { value: noiseVolume() } },
      vertexShader: 'varying vec3 vP, vN, vV; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: /* glsl */ `
        uniform float uTime, uPower; uniform sampler3D uNoise; varying vec3 vP, vN, vV;
        void main(){
          vec3 p = vP * 1.1;
          float n = texture(uNoise, p + vec3(0., uTime * .05, uTime * .03)).r;
          n = texture(uNoise, p * 2.3 + n * .5 - uTime * .04).r * .6 + n * .4;
          float rim = 1. - abs(dot(normalize(vN), normalize(vV)));
          float cells = pow(1. - abs(n * 2. - 1.), 5.);
          vec3 c = mix(vec3(1., .33, .05), vec3(1., .72, .38), smoothstep(.25, .75, n));
          c = c * (.9 + 2.4 * cells) + vec3(1., .5, .16) * pow(rim, 3.) * 1.6;
          gl_FragColor = vec4(c * uPower, 1.);
        }`,
      toneMapped: false,
    });
    this.core.add(new Mesh(new SphereGeometry(0.3, 48, 32), this.coreMat));
    // cage: three hoops around the light
    const hoops = merge([0, 1, 2].map((i) => {
      const h = turn(band(0.4, 0.425, 0.03, 0.006), { seg: 72 });
      h.rotateX((i * Math.PI) / 3);
      h.rotateY((i * Math.PI) / 3);
      return h;
    }));
    this.cage = add(this.core, hoops, metalDark, false);
    this.haloMat = new ShaderMaterial({
      uniforms: { uPower: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main(){ vUv = uv * 2. - 1.; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); float s = length(modelMatrix[0].xyz); gl_Position = projectionMatrix * (c + vec4(position.xy * s, 0., 0.)); }',
      fragmentShader: 'uniform float uPower; varying vec2 vUv; void main(){ float d = length(vUv); float g = pow(max(0., 1. - d), 3.2); gl_FragColor = vec4(vec3(1., .46, .14) * g * uPower, 1.); }',
      transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
    });
    const halo = new Mesh(new PlaneGeometry(4.2, 4.2), this.haloMat);
    halo.renderOrder = 3;
    this.core.add(halo);

    /* ---- Rear cap with cooling fins ---- */
    add(this.rear, turn([[0.3, -0.2], [0.72, -0.2], [0.8, -0.12], [0.8, 0.05], [0.72, 0.1], [0.3, 0.1]], { seg: 96 }), metal);
    add(this.rear, around(28, (a, b) => turn([[0.34, -0.27], [0.74, -0.27], [0.78, -0.23], [0.78, -0.19], [0.34, -0.19]], { from: a, to: b, seg: 96 }), 0.42), metalDark, false);

    this.eye.add(this.iris, this.core, this.rear);
    this.root.add(this.bezel, this.eye);
    this.root.scale.setScalar(SCALE);
  }

  /** While the shaders compile, only the light is shown; the metal joins once it is ready to draw without a hitch. */
  bare(on: boolean) {
    for (const g of [this.bezel, this.iris, this.rear, ...this.rings, ...this.lenses]) g.visible = !on;
    this.cage.visible = !on;
  }

  /** One project lens on its own, out of the object, held somewhere in the world. */
  solo(k: number, at: Vector3, size: number, turnX: number, turnY: number) {
    this.bare(true);
    this.core.visible = false;
    this.reveal.value = 1;
    this.root.position.copy(at);
    this.eye.quaternion.identity();
    const g = this.lenses[k];
    g.visible = true;
    g.position.set(0, 0, 0);
    g.rotation.set(turnX, turnY, turnX * 2);
    g.scale.setScalar(size);
    this.root.updateMatrixWorld(true);
  }

  private setIris(open: number, time: number) {
    const n = this.blades.count;
    const swing = MathUtils.degToRad(MathUtils.lerp(45.5, 4, open));
    const m = 1.18;
    for (let i = 0; i < n; i++) {
      const base = (i / n) * Math.PI * 2 + time * 0;
      this.m.makeRotationZ(base);
      this.m.multiply(this.m2.makeTranslation(m, 0, -0.03));
      this.m.multiply(this.m2.makeRotationZ(swing));
      this.m.multiply(this.m2.makeTranslation(-m, 0, 0));
      this.blades.setMatrixAt(i, this.m);
      this.bladeText.setMatrixAt(i, this.m);
    }
    this.blades.instanceMatrix.needsUpdate = true;
    this.bladeText.instanceMatrix.needsUpdate = true;
  }

  update(s: ApertureState) {
    const x = s.explode;
    const { lerp } = MathUtils;
    this.reveal.value = s.reveal;
    const t = s.time;

    // the housing barely moves, the rings swing inside each other, the eye looks around
    this.e.set(s.lookY * 0.1 * s.tilt, s.lookX * 0.1 * s.tilt, 0);
    this.bezel.quaternion.setFromEuler(this.e);
    this.bezel.rotateZ(s.spin * 0.35 + t * 0.012);
    this.bezel.position.z = lerp(HOME.bezel, EXPLODED.bezel, x);

    const swing = s.tilt * (1 - x);
    const a = [Math.sin(t * 0.31) * 0.42 + 0.34, Math.sin(t * 0.23 + 1.7) * 0.5 - 0.3, Math.sin(t * 0.37 + 0.6) * 0.46 + 0.2];
    const rate = [-0.8, 1.15, -1.6];
    this.q.copy(this.bezel.quaternion);
    this.rings.forEach((g, k) => {
      const out = s.ringOut[k];
      this.e.set(k % 2 ? 0 : a[k] * swing, k % 2 ? a[k] * swing : 0, 0);
      const local = new Quaternion().setFromEuler(this.e);
      this.q.multiply(local);
      g.quaternion.copy(this.q);
      if (out > 0) g.quaternion.slerp(local.identity(), Math.min(1, out * 1.6));
      g.rotateZ(s.spin * rate[k] * x + s.spin * rate[k] * 0.25 + out * k);
      g.position.set(0, 0, lerp(HOME.ring[k], EXPLODED.ring[k], x));
      g.scale.setScalar(lerp(1, s.ringScale, out));
      if (out > 0) {
        this.v.copy(s.ringTo[k]).sub(this.root.position).divideScalar(this.root.scale.x);
        g.position.lerp(this.v, out);
      }
      this.strips[k].uniforms.uPower.value = s.strips * (1 + out * 0.8);
    });

    this.e.set(s.lookY * 0.42 * (1 - x), s.lookX * 0.5 * (1 - x), 0);
    this.eye.quaternion.setFromEuler(this.e);
    this.iris.position.z = lerp(HOME.iris, EXPLODED.iris, x);
    this.iris.rotation.z = s.spin * 0.9 * x + (1 - s.iris) * 0.5;
    if (Math.abs(s.iris - this.irisNow) > 1e-4) {
      this.irisNow = s.iris;
      this.setIris(s.iris, t);
    }
    this.core.position.z = lerp(HOME.core, EXPLODED.core, x);
    this.core.rotation.set(t * 0.13, t * 0.21, 0);
    this.coreMat.uniforms.uTime.value = t;
    this.coreMat.uniforms.uPower.value = 5.5 * s.core;
    this.haloMat.uniforms.uPower.value = 0.7 * s.core;
    this.core.visible = s.core > 0.002;
    this.rear.position.z = lerp(HOME.rear, EXPLODED.rear, x);
    this.rear.rotation.z = -s.spin * 0.7 * x;

    this.lenses.forEach((g, k) => {
      const out = s.lensOut[k];
      g.position.set(0, 0, lerp(HOME.lens[k], EXPLODED.lens[k], x));
      g.rotation.set(0, 0, s.spin * (k - 1) * 0.8 * x);
      g.scale.setScalar(lerp(1, s.lensScale, out));
      if (out > 0) {
        this.v.copy(s.lensTo[k]).sub(this.root.position).divideScalar(this.root.scale.x);
        this.v.applyQuaternion(this.q.copy(this.eye.quaternion).invert());
        g.position.lerp(this.v, out);
        g.rotation.x = Math.sin(t * 0.4 + k * 2) * 0.35 * out;
        g.rotation.y = Math.cos(t * 0.33 + k * 1.4) * 0.45 * out;
      }
    });
  }
}
