import {
  AdditiveBlending, BackSide, BoxGeometry, BufferGeometry, Color, CylinderGeometry, DataTexture, DataUtils, DirectionalLight, DoubleSide, Group,
  HalfFloatType, InstancedBufferAttribute, InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, Object3D, PerspectiveCamera,
  PlaneGeometry, RGBAFormat, Scene, ShaderMaterial, SphereGeometry, UnsignedByteType, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { breather } from '../../film/breathe';
import { INK, patch } from '../materials';
import { HASH, NOISE } from '../shader/chunks';
import { rng } from '../textures';
import type { World, WorldContext, WorldState } from './World';

/**
 * Solar & Wind Deployment Intelligence, as a place: a survey sweeps across a mountain range at last light,
 * scores every cell of land, and turbines and solar fields stand up where the score is high.
 */
const SIZE = 150;
const SUN = new Vector3(-0.62, 0.2, -0.76).normalize();

export async function solarWind({ q, env, tall }: WorldContext): Promise<World> {
  const rest = breather();
  const scene = new Scene();
  const camera = new PerspectiveCamera(38, 1.6, 0.2, 400);
  const rand = rng(1207);

  /* ---- height field ---- */
  const N = q.name === 'low' ? 224 : 320;
  const perm = new Float32Array(65536).map(() => rand());
  const lattice = (x: number, y: number) => perm[((x & 255) << 8) | (y & 255)];
  const vn = (x: number, y: number) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    let fx = x - ix, fy = y - iy;
    fx = fx * fx * fx * (fx * (fx * 6 - 15) + 10);
    fy = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const a = lattice(ix, iy), b = lattice(ix + 1, iy), c = lattice(ix, iy + 1), d = lattice(ix + 1, iy + 1);
    return a + (b - a) * fx + (c - a) * fy + (a - b - c + d) * fx * fy;
  };
  const height = (x: number, z: number) => {
    const wx = x + (vn(x * 0.05 + 9, z * 0.05) - 0.5) * 16, wz = z + (vn(x * 0.05, z * 0.05 + 31) - 0.5) * 16;
    let f = 0.031, a = 1, s = 0, prev = 1;
    for (let o = 0; o < 6; o++) {
      const r = 1 - Math.abs(vn(wx * f + o * 17.3, wz * f - o * 9.1) * 2 - 1);
      const k = r * r * prev;
      s += k * a;
      prev = Math.min(1, k * 1.6);
      a *= 0.46;
      f *= 2.07;
    }
    // a wide valley runs through the middle so there is flat ground to build on
    const axis = Math.abs(x + Math.sin(z * 0.045) * 12) / 26;
    const valley = Math.min(1, axis * axis * 0.9 + 0.1);
    return s * 10.5 * valley + vn(x * 0.09, z * 0.09) * 1.4;
  };
  const H = new Float32Array(N * N);
  const cell = SIZE / (N - 1);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) H[j * N + i] = height(i * cell - SIZE / 2, j * cell - SIZE / 2);
    await rest();
  }
  const at = (x: number, z: number) => {
    const fx = Math.min(N - 1.001, Math.max(0, (x + SIZE / 2) / cell)), fz = Math.min(N - 1.001, Math.max(0, (z + SIZE / 2) / cell));
    const i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j;
    const a = H[j * N + i], b = H[j * N + i + 1], c = H[(j + 1) * N + i], d = H[(j + 1) * N + i + 1];
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  };

  /* ---- baked light: normal, sun visibility, suitability ---- */
  const baked = new Uint8Array(N * N * 4), hs = new Uint16Array(N * N * 4);
  const score = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    await rest();
    for (let i = 0; i < N; i++) {
      const k = j * N + i;
      const l = H[j * N + Math.max(0, i - 1)], r = H[j * N + Math.min(N - 1, i + 1)], u = H[Math.max(0, j - 1) * N + i], d = H[Math.min(N - 1, j + 1) * N + i];
      const nx = (l - r) / (2 * cell), nz = (u - d) / (2 * cell), nl = Math.hypot(nx, 1, nz);
      // march toward the sun for long, soft shadows
      let lit = 1;
      const x0 = i * cell - SIZE / 2, z0 = j * cell - SIZE / 2;
      for (let s = 1.2; s < 46; s *= 1.17) {
        const gap = H[k] + 0.12 + SUN.y * s - at(x0 + SUN.x * s, z0 + SUN.z * s);
        lit = Math.min(lit, 0.5 + (gap / s) * 9);
        if (lit <= 0) break;
      }
      const slope = 1 - 1 / nl;
      const flat = Math.max(0, 1 - slope * 9);
      const wind = Math.min(1, H[k] / 6.5);
      const near = Math.max(0, 1 - Math.hypot(x0, z0) / 66);
      score[k] = Math.min(1, flat * (0.45 + 0.55 * wind) * (0.4 + 0.9 * near) * (0.55 + 0.75 * vn(x0 * 0.12 + 50, z0 * 0.12)));
      baked.set([(nx / nl) * 127 + 128, (nz / nl) * 127 + 128, Math.max(0, Math.min(1, lit)) * 255, score[k] * 255], k * 4);
      hs.set([DataUtils.toHalfFloat(H[k]), 0, 0, 15360], k * 4);
    }
  }
  const tH = new DataTexture(hs, N, N, RGBAFormat, HalfFloatType);
  tH.minFilter = tH.magFilter = LinearFilter;
  tH.needsUpdate = true;
  const tB = new DataTexture(baked, N, N, RGBAFormat, UnsignedByteType);
  tB.magFilter = LinearFilter;
  tB.minFilter = LinearMipmapLinearFilter;
  tB.generateMipmaps = true;
  tB.anisotropy = 4;
  tB.needsUpdate = true;

  const sky = { uSunDir: { value: SUN }, uTime: { value: 0 }, uScan: { value: -90 }, uSettle: { value: 0 }, uHot: { value: INK.sodium }, uProbe: { value: new Vector3(0, 0, 0) } };
  const AIR = /* glsl */ `
    uniform vec3 uSunDir;
    vec3 skyColor(vec3 d){
      float s = max(dot(d, uSunDir), 0.);
      float up = max(d.y, 0.);
      vec3 c = mix(vec3(.085, .062, .055), vec3(.011, .014, .019), smoothstep(.0, .42, up));
      c += vec3(.62, .23, .06) * pow(s, 4.) * exp(-up * 5.5) * .75;
      c += vec3(1., .5, .17) * pow(s, 26.) * .6 + vec3(1., .6, .25) * pow(s, 220.) * 1.6;
      return c;
    }
    vec3 air(vec3 c, vec3 eye, vec3 w){
      vec3 v = w - eye; float d = length(v); v /= d;
      float low = exp(-max(w.y, 0.) * .19);
      float f = 1. - exp(-d * (.0042 + .0085 * low));
      return mix(c, skyColor(normalize(vec3(v.x, abs(v.y) * .3 + .02, v.z))) * .85, clamp(f, 0., 1.));
    }`;

  const seg = q.name === 'high' ? 300 : q.name === 'mid' ? 220 : 150;
  const ground = new PlaneGeometry(SIZE, SIZE, seg, seg);
  ground.rotateX(-Math.PI / 2);
  const land = new Mesh(
    ground,
    new ShaderMaterial({
      uniforms: { ...sky, tH: { value: tH }, tB: { value: tB } },
      vertexShader: /* glsl */ `
        uniform sampler2D tH; varying vec3 vW; varying vec2 vT;
        void main(){ vec3 p = position; vT = p.xz / ${SIZE.toFixed(1)} + .5; p.y = texture2D(tH, vT).r; vW = p; gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D tB; uniform float uTime, uScan, uSettle; uniform vec3 uHot, uProbe; varying vec3 vW; varying vec2 vT;
        ${HASH}
        ${NOISE}
        ${AIR}
        void main(){
          vec4 b = texture2D(tB, vT);
          vec2 g = (b.rg * 255. - 128.) / 127.;
          // rock detail on top of the baked slope
          float e = .05;
          float n0 = fbm(vW.xz * 1.9), nx = fbm(vW.xz * 1.9 + vec2(e, 0.)), nz = fbm(vW.xz * 1.9 + vec2(0., e));
          float dist = distance(cameraPosition, vW);
          g -= vec2(nx - n0, nz - n0) / e * .16 * exp(-dist * .02);
          vec3 n = normalize(vec3(g.x, sqrt(max(.05, 1. - dot(g, g))), g.y));
          float lit = b.b;
          float slope = 1. - n.y;
          vec3 rock = mix(vec3(.105, .075, .055), vec3(.05, .044, .042), smoothstep(.1, .5, slope));
          rock = mix(rock, vec3(.17, .118, .075), smoothstep(.12, .0, slope) * .8);
          rock *= .6 + .8 * n0;
          float ndl = max(dot(n, uSunDir), 0.);
          vec3 c = rock * (vec3(1., .5, .2) * 10. * ndl * lit + vec3(.10, .135, .19) * (.5 + .5 * n.y) + vec3(.12, .05, .02) * (.5 - .5 * n.y));

          // contour lines, one every 0.75 units of height
          float h = vW.y / .75; float w = fwidth(h);
          float line = 1. - smoothstep(0., 1.15, abs(fract(h - .5) - .5) / max(w, 1e-4));
          float major = 1. - smoothstep(0., 1.5, abs(fract(h / 5. - .5) - .5) / max(w / 5., 1e-4));
          float vis = exp(-dist * .021) * (1. - smoothstep(.5, 1.6, w));
          float swept = smoothstep(uScan + .5, uScan - 5., -vW.z);
          c += vec3(.9, .82, .7) * (line * .055 + major * .1) * vis * (.35 + swept);

          // the raster: every cell of land gets a score
          vec2 id = floor(vW.xz / 1.5), f = fract(vW.xz / 1.5) - .5;
          float s = texture2D(tB, (id + .5) * 1.5 / ${SIZE.toFixed(1)} + .5).a;
          float box = smoothstep(.46, .40, max(abs(f.x), abs(f.y)));
          float rim = box - smoothstep(.40, .34, max(abs(f.x), abs(f.y)));
          float front = exp(-pow((-vW.z - uScan) * .32, 2.));
          float good = smoothstep(.34, .72, s);
          float keep = mix(1., smoothstep(.45, .7, s), uSettle);
          c += uHot * (rim * 1.1 + box * .3) * good * swept * keep * exp(-dist * .013) * (.75 + .25 * sin(uTime * 2. + hash12(id) * 6.28));
          c += uHot * front * (.35 + box * 1.4 * (.25 + s)) * 1.6;
          float pr = length(vW.xz - uProbe.xz);
          c += uHot * (exp(-pow((pr - 2.2) * 9., 2.)) * 1.6 + exp(-pr * pr * .5) * .15) * uProbe.y;
          gl_FragColor = vec4(air(c, cameraPosition, vW), 1.);
        }`,
    }),
  );
  land.frustumCulled = false;
  scene.add(land);

  const dome = new Mesh(
    new SphereGeometry(300, 32, 20),
    new ShaderMaterial({
      side: BackSide, depthWrite: false, uniforms: sky,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 vD; uniform float uTime; ${HASH} ${NOISE} ${AIR}
        void main(){ vec3 d = normalize(vD); vec3 c = skyColor(d) + vec3(1., .74, .42) * smoothstep(.99945, .9998, max(dot(d, uSunDir), 0.)) * 16.;
          float cl = fbm(vec2(atan(d.x, -d.z) * 3.2, d.y * 15.) + uTime * .004); cl = smoothstep(.46, .8, cl) * smoothstep(.0, .09, d.y) * smoothstep(.5, .16, d.y);
          c += mix(vec3(.02, .02, .024), vec3(1., .42, .14), pow(max(dot(d, uSunDir), 0.), 5.)) * cl * .6; gl_FragColor = vec4(c, 1.); }`,
    }),
  );
  scene.add(dome);

  /* ---- where to build ---- */
  const spots: Vector3[] = [];
  const pick = (count: number, gap: number, test: (s: number, h: number, x: number, z: number) => boolean) => {
    const out: Vector3[] = [];
    for (let tries = 0; tries < 14000 && out.length < count; tries++) {
      const x = (rand() - 0.5) * 74, z = (rand() - 0.5) * 84 - 4;
      const i = Math.round((x + SIZE / 2) / cell), j = Math.round((z + SIZE / 2) / cell);
      const h = at(x, z);
      if (!test(score[j * N + i], h, x, z)) continue;
      const p = new Vector3(x, h, z);
      if ([...spots, ...out].every((o) => Math.hypot(o.x - x, o.z - z) > gap)) out.push(p);
    }
    spots.push(...out);
    return out;
  };
  const windSites = pick(q.name === 'low' ? 13 : 19, 6.4, (s, h) => h > 2.6 && h < 8.6 && s > 0.16);
  const sunSites = pick(5, 11, (s, h) => h < 3.4 && s > 0.3);

  /* ---- turbines ---- */
  const lights = new DirectionalLight(0xffa050, 6.5);
  lights.position.copy(SUN).multiplyScalar(50);
  const bounce = new DirectionalLight(0x8fb4d8, 0.35);
  bounce.position.set(30, 40, 40);
  scene.add(lights, bounce);
  scene.environment = env;
  scene.environmentIntensity = 0.22;

  const TOWER = 5.6;
  const airPatch = {
    key: 'air', uniforms: { uSunDir: { value: SUN } },
    vertexHead: 'varying vec3 vAirW;',
    fragmentHead: `varying vec3 vAirW; ${AIR}`,
    output: 'outgoingLight = air(outgoingLight, cameraPosition, vAirW);',
  };
  const white = new MeshStandardMaterial({ color: '#e6e1d8', roughness: 0.4, metalness: 0.1, envMapIntensity: 2.4 });
  const growU = { uGrow: { value: 0 }, uTime: sky.uTime };
  patch(white, {
    ...airPatch, key: 'tower', uniforms: { ...airPatch.uniforms, ...growU }, vertexHead: 'varying vec3 vAirW; attribute float aGo; uniform float uGrow;',
    position: 'float go = clamp((uGrow - aGo) * 5., 0., 1.); go = 1. - pow(1. - go, 3.); transformed.y -= (1. - go) * 8.; vAirW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;',
  });
  const tower = new CylinderGeometry(0.055, 0.13, TOWER, 14);
  tower.translate(0, TOWER / 2, 0);
  const nacelle = new BoxGeometry(0.26, 0.24, 0.7);
  nacelle.translate(0, TOWER + 0.02, -0.1);
  const hub = new SphereGeometry(0.15, 14, 10);
  hub.scale(1, 1, 1.3);
  hub.translate(0, TOWER + 0.02, 0.32);
  const body = mergeGeometries([tower, nacelle, hub].map((g) => g.toNonIndexed()));
  const one = bladeShape();
  const rotor = mergeGeometries([0, 1, 2].map((i) => one.clone().rotateZ((i * Math.PI * 2) / 3)));

  const spin = white.clone();
  patch(spin, {
    ...airPatch, key: 'rotor', uniforms: { ...airPatch.uniforms, ...growU }, vertexHead: 'varying vec3 vAirW; attribute float aGo; uniform float uGrow, uTime;',
    normal: 'float ra = uTime * (1.1 + fract(aGo * 37.) * .7) + aGo * 40.; mat2 rm = mat2(cos(ra), sin(ra), -sin(ra), cos(ra)); objectNormal.xy = rm * objectNormal.xy;',
    position: `float go = clamp((uGrow - aGo) * 5. - .25, 0., 1.); go = 1. - pow(1. - go, 3.);
      transformed.xy = rm * transformed.xy * go; transformed += vec3(0., ${(TOWER + 0.02).toFixed(2)} - (1. - clamp((uGrow - aGo) * 5., 0., 1.)) * 8., .4);
      vAirW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`,
  });
  const d = new Object3D();
  const go = (sites: Vector3[]) => new InstancedBufferAttribute(new Float32Array(sites.map((s) => (-s.z + 46) / 92 * 0.75)), 1);
  body.setAttribute('aGo', go(windSites));
  rotor.setAttribute('aGo', go(windSites));
  const towers = new InstancedMesh(body, white, windSites.length), rotors = new InstancedMesh(rotor, spin, windSites.length);
  windSites.forEach((s, i) => {
    d.position.copy(s).y -= 0.15;
    d.rotation.set(0, 0.5 + (rand() - 0.5) * 0.18, 0);
    d.scale.setScalar(1.02 + rand() * 0.34);
    d.updateMatrix();
    towers.setMatrixAt(i, d.matrix);
    rotors.setMatrixAt(i, d.matrix);
  });
  towers.frustumCulled = rotors.frustumCulled = false;
  scene.add(towers, rotors);

  /* ---- solar fields ---- */
  const panels: { p: Vector3; go: number }[] = [];
  for (const s of sunSites)
    for (let r = -2; r <= 2; r++)
      for (let c = -4; c <= 4; c++) {
        const x = s.x + c * 0.98, z = s.z + r * 1.35;
        const y = at(x, z);
        if (Math.abs(y - s.y) < 1.3) panels.push({ p: new Vector3(x, y + 0.36, z), go: (-s.z + 46) / 92 * 0.75 + (c + 4 + (r + 2) * 2) * 0.006 });
      }
  const panelMat = new MeshStandardMaterial({ color: '#0b1220', roughness: 0.16, metalness: 0.75, envMapIntensity: 3.2, side: DoubleSide });
  patch(panelMat, {
    ...airPatch, key: 'panel', uniforms: { ...airPatch.uniforms, ...growU }, vertexHead: 'varying vec3 vAirW; varying vec2 vPv; attribute float aGo; uniform float uGrow;',
    normal: 'float go = clamp((uGrow - aGo) * 6., 0., 1.); go = go * go * (3. - 2. * go); float fold = (1. - go) * 1.35; float fc = cos(fold), fs = sin(fold); objectNormal.yz = mat2(fc, fs, -fs, fc) * objectNormal.yz;',
    position: 'vPv = uv; transformed.yz = mat2(fc, fs, -fs, fc) * transformed.yz; transformed *= smoothstep(0., .2, go); vAirW = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;',
    fragmentHead: `varying vec3 vAirW; varying vec2 vPv; ${AIR}`,
    output: `vec3 wn = normalize((vec4(normal, 0.) * viewMatrix).xyz), wv = normalize(vAirW - cameraPosition);
      float fz = pow(1. - max(dot(-wv, wn), 0.), 3.); outgoingLight += skyColor(reflect(wv, wn)) * (.6 + fz) * 2.6 + vec3(.10, .15, .22) * (.18 + fz); outgoingLight = air(outgoingLight, cameraPosition, vAirW);`,
    emissive: 'vec2 pv = abs(fract(vPv * vec2(6., 4.)) - .5); float wire = smoothstep(.44, .5, max(pv.x, pv.y)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.42, .44, .46), wire * .5);',
  });
  const panelGeo = new BoxGeometry(0.9, 0.035, 0.72);
  panelGeo.setAttribute('aGo', new InstancedBufferAttribute(new Float32Array(panels.map((x) => x.go)), 1));
  const field = new InstancedMesh(panelGeo, panelMat, Math.max(1, panels.length));
  panels.forEach((x, i) => {
    d.position.copy(x.p);
    d.rotation.set(0.6, 0.12, 0, 'YXZ');
    d.scale.setScalar(1);
    d.updateMatrix();
    field.setMatrixAt(i, d.matrix);
  });
  field.frustumCulled = false;
  scene.add(field);

  /* ---- the recommendation: beams on the chosen sites ---- */
  const beams = new Group();
  const beamMat = new ShaderMaterial({
    uniforms: { uOn: { value: 0 }, uTime: sky.uTime, uHot: { value: INK.sodium } },
    vertexShader: 'varying vec2 vU; void main(){ vU = uv; vec4 w = modelMatrix * vec4(0., position.y, 0., 1.); vec3 r = normalize(cross(vec3(0., 1., 0.), cameraPosition - w.xyz)); w.xyz += r * position.x; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: 'uniform float uOn, uTime; uniform vec3 uHot; varying vec2 vU; void main(){ float x = abs(vU.x - .5) * 2.; float c = exp(-x * x * 40.) * 2.6 + exp(-x * x * 5.) * .22; float y = vU.y; float a = smoothstep(1., .15, y) * step(y, uOn * 1.05); a *= .8 + .2 * sin(y * 60. - uTime * 6.); gl_FragColor = vec4(uHot * c * a * uOn, 1.); }',
    transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
  });
  const beamGeo = new PlaneGeometry(0.9, 26);
  beamGeo.translate(0, 13, 0);
  // the final view looks north-west down the valley: recommend sites the visitor can actually see
  const seen = (v: Vector3) => Math.abs(v.x + 4) * 1.2 + Math.abs(v.z - 2);
  const best = [...sunSites].sort((a, b) => seen(a) - seen(b)).slice(0, 2).concat([...windSites].sort((a, b) => seen(a) - seen(b)).slice(0, 2));
  best.forEach((s) => {
    const m = new Mesh(beamGeo, beamMat);
    m.position.copy(s);
    m.frustumCulled = false;
    beams.add(m);
  });
  scene.add(beams);

  const eye = new Vector3(), look = new Vector3();
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  return {
    scene,
    camera,
    update(s: WorldState) {
      const p = Math.min(1, Math.max(0, s.p));
      const e = p * p * (3 - 2 * p);
      sky.uTime.value = s.time;
      sky.uScan.value = mix(-52, 62, Math.min(1, p * 1.35));
      sky.uSettle.value = Math.min(1, Math.max(0, (p - 0.55) / 0.35));
      growU.uGrow.value = Math.max(s.dive, Math.min(1, p * 1.3)) * 1.05;
      beamMat.uniforms.uOn.value = Math.max(s.dive, Math.min(1, Math.max(0, (p - 0.5) / 0.3)));
      sky.uProbe.value.set(s.pointerX * 20, 0.8 * (1 - Math.abs(s.pointerX) * 0.3), -4 - s.pointerY * 16);

      // from a survey altitude down to the ridge line, sun ahead
      eye.set(mix(15, 4, e) + s.pointerX * 1.6, mix(27, 11.5, e) + s.pointerY * 0.8 - s.read * 3.5, mix(47, 33, e) - s.read * 20);
      look.set(mix(-3, -10, e) + s.pointerX * 1.2, mix(1, 6.2, e) + s.read * 2, mix(-6, -28, e) - s.read * 14);
      const narrow = tall || s.aspect < 1;
      if (narrow) look.x -= 5;
      camera.position.copy(eye);
      camera.lookAt(look);
      camera.fov = narrow ? 52 : 38;
      camera.aspect = s.aspect;
      camera.updateProjectionMatrix();
      if (narrow) {
        // the headline sits low on a phone, so the horizon moves up
        camera.projectionMatrix.elements[9] = -0.36;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      }
    },
  };
}

/** One rotor blade, tapered and twisted along its length. */
function bladeShape() {
  const g = new BufferGeometry().copy(new BoxGeometry(1, 1, 1, 1, 14, 1) as unknown as BufferGeometry);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const t = p.getY(i) + 0.5;
    const chord = (0.07 + 0.3 * Math.sin(Math.min(1, t * 3.2) * Math.PI * 0.5) * (1 - t) ** 0.72) * 0.9 + 0.012;
    const thick = 0.075 * (1 - t) + 0.012;
    const a = 0.55 * (1 - t) ** 2;
    const x = p.getX(i) * chord, z = p.getZ(i) * thick;
    p.setXYZ(i, x * Math.cos(a) - z * Math.sin(a) + chord * 0.15, t * 3.05 + 0.1, x * Math.sin(a) + z * Math.cos(a));
  }
  g.computeVertexNormals();
  return g.toNonIndexed();
}
void Color;
