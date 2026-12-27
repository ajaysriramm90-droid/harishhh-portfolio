import {
  AdditiveBlending, BackSide, BoxGeometry, Color, DoubleSide, InstancedBufferAttribute, InstancedMesh, Mesh, MeshStandardMaterial,
  Object3D, PerspectiveCamera, PlaneGeometry, PointLight, Scene, ShaderMaterial, SphereGeometry, Vector3, Vector4,
} from 'three';
import { INK, patch } from '../materials';
import { HASH, NOISE } from '../shader/chunks';
import { noiseVolume, rng } from '../textures';
import type { World, WorldContext, WorldState } from './World';

/**
 * Hire Sense, as a place: ten columns, one per technical domain, each a stack of thin slabs of knowledge.
 * The interviewer is the light. It asks one column a question, a few slabs slide out to answer (that is the
 * retrieval), the column's level settles where the answer puts it, and the next question moves to match.
 */
const STACKS = 10;
const SLABS = 34;
const PITCH = 0.17;

export async function hireSense({ env, tall }: WorldContext): Promise<World> {
  const scene = new Scene();
  scene.background = new Color(0x040506);
  scene.environment = env;
  scene.environmentIntensity = 0.3;
  const camera = new PerspectiveCamera(36, 1.6, 0.1, 120);
  const rand = rng(1010);

  const R = 7.4;
  const place = Array.from({ length: STACKS }, (_, i) => {
    const a = ((i - (STACKS - 1) / 2) / STACKS) * Math.PI * 1.5;
    return { a, x: Math.sin(a) * R, z: -Math.cos(a) * R };
  });

  const u = {
    /** level, exposure of the pulled slabs, difficulty line, activity: one vec4 per column */
    uCol: { value: Array.from({ length: STACKS }, () => new Vector4()) },
    uTime: { value: 0 }, uHot: { value: INK.sodium }, uXenon: { value: INK.xenon }, uEnter: { value: 1 },
  };
  const slab = new BoxGeometry(1.72, 0.075, 1.12);
  const count = STACKS * SLABS;
  const aId = new Float32Array(count * 4);
  const d = new Object3D();
  const mats = [false, true].map((mirror) => {
    const m = new MeshStandardMaterial({ color: '#4c4a47', roughness: 0.3, metalness: 0.92, envMapIntensity: mirror ? 0.4 : 1.15 });
    return patch(m, {
      key: `slab${mirror}`,
      uniforms: u,
      vertexHead: `attribute vec4 aId; uniform vec4 uCol[${STACKS}]; uniform float uTime, uEnter; varying vec4 vId; varying vec4 vCol; varying vec3 vBox; varying vec3 vWp;`,
      position: /* glsl */ `
        vId = aId; vCol = uCol[int(aId.x + .5)]; vBox = position / vec3(1.72, .075, 1.12);
        float lv = aId.y;                                   // 0 at the floor, 1 at the top
        float pick = step(.8, aId.z) * smoothstep(.0, .06, vCol.x - lv) ;
        float out_ = pick * vCol.y;
        transformed.z += out_ * (1.15 + aId.w * .5);
        transformed.x += (aId.w - .5) * .16 * (1. - vCol.w * .6);
        // a ripple climbs the stack while it is thinking
        transformed.z += sin(lv * 14. - uTime * 5.) * .07 * vCol.w;
        float en = clamp(uEnter * 1.8 - aId.x * .06 - lv * .25, 0., 1.); en = 1. - pow(1. - en, 4.);
        transformed.y += (1. - en) * (3. + lv * 9.); transformed.x += (1. - en) * (aId.w - .5) * 5.;
        vWp = (modelMatrix * instanceMatrix * vec4(transformed, 1.)).xyz;`,
      fragmentHead: 'uniform vec3 uHot, uXenon; uniform float uTime; varying vec4 vId; varying vec4 vCol; varying vec3 vBox; varying vec3 vWp;',
      emissive: /* glsl */ `
        float lit = smoothstep(.012, -.012, vId.y - vCol.x);
        float front = step(.49, abs(vBox.z)), sideX = step(.49, abs(vBox.x));
        float pickF = step(.8, vId.z) * lit * vCol.y;
        // light lives in the thin edge of each slab
        float edge = max(front, sideX);
        vec3 glow = uHot * (.32 + .9 * vId.z * vId.z) * lit * edge;
        glow *= .5 + 1.35 * vCol.w;
        glow += vec3(1., .74, .44) * pickF * (edge * 5.2 + step(.49, vBox.y) * .3);
        float top = exp(-abs(vId.y - vCol.x) * 46.) * edge;
        glow += uXenon * top * (.35 + vCol.w * 2.4);
        totalEmissiveRadiance += glow;`,
      output: `float fz = length(vViewPosition); vec3 air = vec3(.012, .012, .014) + uHot * .012; outgoingLight = mix(air, outgoingLight, exp(-max(fz - 9., 0.) * .035));
        ${mirror ? 'outgoingLight *= .34 * exp(min(vWp.y, 0.) * .34);' : ''}`,
    });
  });
  const stacks = mats.map((m, k) => {
    const g = slab.clone();
    g.setAttribute('aId', new InstancedBufferAttribute(aId, 4));
    const mesh = new InstancedMesh(g, m, count);
    mesh.frustumCulled = false;
    if (k) {
      mesh.scale.y = -1;
      mesh.position.y = 0;
    }
    scene.add(mesh);
    return mesh;
  });
  let n = 0;
  for (let i = 0; i < STACKS; i++)
    for (let j = 0; j < SLABS; j++, n++) {
      aId.set([i, j / (SLABS - 1), rand(), rand()], n * 4);
      d.position.set(place[i].x, 0.12 + j * PITCH, place[i].z);
      d.rotation.set(0, -place[i].a + (rand() - 0.5) * 0.09, 0);
      d.updateMatrix();
      stacks.forEach((s) => s.setMatrixAt(n, d.matrix));
    }

  /* ---- black water floor ---- */
  const lamp = new Vector3(0, 2.4, 0);
  const floor = new Mesh(
    new PlaneGeometry(90, 90).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: { ...u, uLamp: { value: lamp }, uPulse: { value: 0 } },
      vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: /* glsl */ `
        uniform vec3 uLamp, uHot; uniform float uTime, uPulse; varying vec3 vW; ${HASH} ${NOISE}
        void main(){
          vec3 v = normalize(cameraPosition - vW); vec2 p = vW.xz;
          float r = length(p);
          // each question sends a ring across the water
          float ring = sin((r - uPulse * 11.) * 5.) * exp(-pow((r - uPulse * 11.) * 1.1, 2.)) * (1. - uPulse);
          vec2 g = vec2(fbm(p * 2.4 + uTime * .12) - .48, fbm(p * 2.2 - uTime * .1 + 9.) - .48) * .05 + (p / max(r, .1)) * ring * .16;
          vec3 nn = normalize(vec3(g.x, 1., g.y));
          vec3 l = normalize(uLamp - vW);
          float s = max(dot(reflect(-v, nn), l), 0.);
          float f = .05 + .95 * pow(1. - max(dot(nn, v), 0.), 5.);
          vec3 c = uHot * (pow(s, 380.) * 14. + pow(s, 40.) * .8) * (.3 + f) + uHot * .055 / (1. + r * r * .09) + uHot * max(ring, 0.) * .05;
          float a = mix(.62, .97, smoothstep(9., 34., distance(cameraPosition, vW)));
          gl_FragColor = vec4(c + vec3(.004, .0045, .0055), a);
        }`,
      transparent: true,
    }),
  );
  floor.renderOrder = 1;
  scene.add(floor);

  /* ---- the interviewer ---- */
  const core = new Mesh(
    new SphereGeometry(0.62, 48, 32),
    new ShaderMaterial({
      uniforms: { ...u, uN: { value: noiseVolume() }, uAsk: { value: 0 } },
      vertexShader: 'varying vec3 vP, vN, vV; void main(){ vP = position; vN = normalize(normalMatrix * normal); vec4 mv = modelViewMatrix * vec4(position, 1.); vV = normalize(-mv.xyz); gl_Position = projectionMatrix * mv; }',
      fragmentShader: `uniform sampler3D uN; uniform float uTime, uAsk; varying vec3 vP, vN, vV;
        void main(){ vec3 p = vP * .55; float n = texture(uN, p + uTime * .04).r; n = texture(uN, p * 2.2 + n * .6 - uTime * .05).r * .6 + n * .4;
          float cells = pow(1. - abs(n * 2. - 1.), 5.); float rim = 1. - abs(dot(normalize(vN), normalize(vV)));
          vec3 c = mix(vec3(1., .33, .05), vec3(1., .72, .38), smoothstep(.25, .75, n)) * (.9 + 2.2 * cells) + vec3(1., .5, .16) * pow(rim, 3.) * 1.5;
          gl_FragColor = vec4(c * (3.4 + uAsk * 3.), 1.); }`,
    }),
  );
  core.position.copy(lamp);
  scene.add(core);
  const halo = new Mesh(
    new PlaneGeometry(9, 9),
    new ShaderMaterial({
      uniforms: u,
      vertexShader: 'varying vec2 vU; void main(){ vU = uv * 2. - 1.; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); gl_Position = projectionMatrix * (c + vec4(position.xy, 0., 0.)); }',
      fragmentShader: 'uniform vec3 uHot; varying vec2 vU; void main(){ float d = length(vU); gl_FragColor = vec4(uHot * pow(max(0., 1. - d), 3.) * .85, 1.); }',
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    }),
  );
  halo.position.copy(lamp);
  scene.add(halo);
  const point = new PointLight(INK.sodium, 70, 26, 1.6);
  point.position.copy(lamp);
  scene.add(point);
  // the difficulty line: a hoop that rides up and down with the person's level
  const hoop = new Mesh(
    new PlaneGeometry(2 * (R + 2.4), 2 * (R + 2.4)).rotateX(-Math.PI / 2),
    new ShaderMaterial({
      uniforms: { ...u, uHead: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main(){ vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform vec3 uHot; uniform float uTime, uHead; varying vec2 vP; void main(){ float r = length(vP); float px = fwidth(r); float l = smoothstep(px * 1.8, 0., abs(r - ${(R + 1.25).toFixed(2)})); float a = atan(vP.x, -vP.y);
        float t = smoothstep(px * 2., 0., abs(r - ${(R + 1.4).toFixed(2)}) - .06) * step(.93, fract(a * 19.)); float near = exp(-pow(mod(a - uHead + 3.14159, 6.28318) - 3.14159, 2.) * 26.);
        gl_FragColor = vec4(uHot * (l * (.5 + near * 5.) + t * (.35 + near * 1.5)), 1.); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    }),
  );
  scene.add(hoop);
  // the question itself: an arc of light from the core to the column
  const SEG = 36;
  const arcGeo = new PlaneGeometry(1, 2, SEG, 1);
  const arcU = { uA: { value: lamp }, uB: { value: new Vector3() }, uGo: { value: 0 }, uHot: { value: INK.sodium } };
  const arc = new Mesh(
    arcGeo,
    new ShaderMaterial({
      uniforms: arcU,
      vertexShader: `uniform vec3 uA, uB; varying vec2 vU; vec3 at(float t){ vec3 p = mix(uA, uB, t); p.y += sin(t * 3.14159) * 1.5; return p; }
        void main(){ float t = position.x + .5; vU = vec2(t, position.y); vec4 a = viewMatrix * vec4(at(t), 1.), b = viewMatrix * vec4(at(t + .02), 1.); vec2 dd = normalize(b.xy - a.xy); a.xy += vec2(-dd.y, dd.x) * position.y * .055; gl_Position = projectionMatrix * a; }`,
      fragmentShader: 'uniform float uGo; uniform vec3 uHot; varying vec2 vU; void main(){ float h = vU.x - uGo * 1.5; float tail = smoothstep(-.55, 0., h) * step(h, 0.); float c = exp(-vU.y * vU.y * 7.); gl_FragColor = vec4((uHot * 2. + vec3(1., .8, .5) * smoothstep(-.06, 0., h) * 7.) * tail * c, 1.); }',
      transparent: true, depthWrite: false, blending: AdditiveBlending, side: DoubleSide,
    }),
  );
  arc.frustumCulled = false;
  scene.add(arc);

  const dome = new Mesh(
    new SphereGeometry(55, 24, 16),
    new ShaderMaterial({
      side: BackSide, depthWrite: false, uniforms: u,
      vertexShader: 'varying vec3 vD; void main(){ vD = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform vec3 uHot, uXenon; uniform float uTime; varying vec3 vD; ${HASH} ${NOISE} void main(){ vec3 d = normalize(vD); float b = exp(-abs(d.y) * 9.); float n = fbm(vec2(atan(d.x, d.z) * 2.4, d.y * 5.) + uTime * .01);
        gl_FragColor = vec4(uHot * b * .055 * (.4 + n) + uXenon * .012 * smoothstep(.1, .8, d.y) + vec3(.004, .0045, .0055), 1.); }`,
    }),
  );
  scene.add(dome);

  /* ---- the interview, as a pure function of time ---- */
  const levels = Array.from({ length: STACKS }, () => 0.35 + rand() * 0.6);
  levels[3] = 0.16; // two clear gaps, so there is something to find
  levels[7] = 0.24;
  const order = [4, 5, 3, 6, 2, 7, 4, 8, 1, 5, 9, 3, 0, 7];
  const BEAT = 2.7;
  const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * (3 - 2 * t));
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const levelAt = (col: number, upto: number) => {
    // start from a neutral guess, move toward the truth each time the column is asked
    let v = 0.5;
    for (let k = Math.max(0, upto - 28); k < upto; k++) if (order[k % order.length] === col) v = mix(v, levels[col], 0.72);
    return v;
  };
  let hoopY = 2.4;

  return {
    scene,
    camera,
    update(s: WorldState) {
      const p = Math.min(1, Math.max(0, s.p));
      const t = s.time + 40;
      u.uTime.value = t;
      u.uEnter.value = Math.max(s.dive, ease(p * 3.2 + 0.12));
      const k = Math.floor(t / BEAT), f = t / BEAT - k;
      const ask = order[k % order.length], last = order[(k + order.length - 1) % order.length];
      const out = ease((f - 0.28) / 0.2) * (1 - ease((f - 0.78) / 0.2));
      for (let i = 0; i < STACKS; i++) {
        const c = u.uCol.value[i];
        const before = levelAt(i, k), after = levelAt(i, k + 1);
        c.set(mix(before, after, ease((f - 0.45) / 0.3)), i === ask ? out : 0, 0, i === ask ? ease(f / 0.3) * (1 - ease((f - 0.8) / 0.2)) : i === last ? 1 - ease(f / 0.2) : 0);
      }
      arcU.uB.value.set(place[ask].x * 0.94, 0.5 + levelAt(ask, k) * SLABS * PITCH * 0.7, place[ask].z * 0.94);
      arcU.uGo.value = Math.min(1.2, f * 2.6);
      (floor.material as ShaderMaterial).uniforms.uPulse.value = Math.min(1, f * 1.15);
      (core.material as ShaderMaterial).uniforms.uAsk.value = Math.exp(-f * 7);
      const y = 0.4 + mix(levelAt(last, k), levelAt(ask, k + 1), ease((f - 0.4) / 0.4)) * SLABS * PITCH;
      hoopY += (y - hoopY) * 0.12;
      hoop.position.y = hoopY;
      (hoop.material as ShaderMaterial).uniforms.uHead.value = mix(place[last].a, place[ask].a, ease(f / 0.35));
      core.position.y = halo.position.y = point.position.y = lamp.y = 2.5 + Math.sin(t * 0.7) * 0.14;

      const e = ease(p);
      const narrow = tall || s.aspect < 1;
      const ang = mix(-0.62, 0.3, e) + s.pointerX * 0.12 + s.read * 0.6;
      const dist = (narrow ? 15.5 : 12.2) * mix(1.12, 0.92, e);
      camera.position.set(Math.sin(ang) * dist, mix(5.6, 1.9, e) + s.pointerY * 0.5 + s.read * 3.5, Math.cos(ang) * dist);
      camera.lookAt(0, mix(2.0, 2.75, e), 0);
      camera.fov = narrow ? 58 : 46;
      camera.aspect = s.aspect;
      camera.updateProjectionMatrix();
      // shift lens: keeps the subject clear of the headline without tilting the view
      camera.projectionMatrix.elements[narrow ? 9 : 8] = narrow ? -0.22 : -0.2;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },
  };
}
