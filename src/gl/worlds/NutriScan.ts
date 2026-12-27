import {
  AdditiveBlending, type BufferGeometry, BufferAttribute, Vector2, Color, DataTexture, DirectionalLight, DoubleSide, Group, LinearFilter,
  LinearMipmapLinearFilter, type Material, Mesh, MeshPhysicalMaterial, MeshStandardMaterial, PerspectiveCamera, PlaneGeometry, RepeatWrapping,
  RGBAFormat, Fog, Scene, ShaderMaterial, SphereGeometry, TorusGeometry, Vector3, CylinderGeometry,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { breather } from '../../film/breathe';
import { build, turn, type P2 } from '../aperture/geometry';
import { INK, patch, titanium } from '../materials';
import { HASH, NOISE } from '../shader/chunks';
import { engraving, noiseVolume, rng } from '../textures';
import type { World, WorldContext, WorldState } from './World';

/**
 * Nutri Scan, as a place: breakfast on a steel plate. A scan line passes over it, each dish lifts off,
 * and the system frames what it recognises. The dishes are modelled in code; the labels are illustrative.
 */
export async function nutriScan({ q, env, tall }: WorldContext): Promise<World> {
  const rest = breather();
  const scene = new Scene();
  scene.background = new Color(0x060606);
  scene.environment = env;
  scene.environmentIntensity = 0.44;
  scene.fog = new Fog(0x050506, 15, 34);
  scene.environmentRotation.set(0, 2.4, 0);
  const camera = new PerspectiveCamera(30, 1.6, 0.1, 80);
  const fine = q.name !== 'low';

  /* ---- light: one window, back left ---- */
  const sun = new DirectionalLight(0xffecd2, 3.9);
  sun.position.set(-7, 9, -6);
  sun.castShadow = true;
  sun.shadow.mapSize.set(fine ? 1536 : 1024, fine ? 1536 : 1024);
  const sc = sun.shadow.camera;
  sc.left = sc.bottom = -6.4;
  sc.right = sc.top = 6.4;
  sc.near = 1;
  sc.far = 30;
  sun.shadow.radius = 5;
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.02;
  const fill = new DirectionalLight(0xff9d57, 0.5);
  fill.position.set(8, 4, 5);
  scene.add(sun, fill);

  /* ---- shared scan line, applied to everything edible ---- */
  const scan = { uScan: { value: -9 }, uHot: { value: INK.sodium }, uG3: { value: noiseVolume() } };
  const food = <T extends Material>(m: T, key: string, color = '', extra = '') =>
    patch(m, {
      key: `food-${key}`,
      uniforms: scan,
      vertexHead: 'varying vec3 vFw, vFl;',
      position: 'vFl = transformed; vFw = (modelMatrix * vec4(transformed, 1.)).xyz;',
      fragmentHead: `varying vec3 vFw, vFl; uniform float uScan; uniform vec3 uHot; uniform sampler3D uG3; ${HASH} ${NOISE}`,
      color,
      emissive: `${extra} totalEmissiveRadiance += uHot * (exp(-pow((vFw.x - uScan) * 9., 2.)) * 3. + exp(-pow((vFw.x - uScan) * 1.6, 2.)) * .12);`,
    });

  /** Soft, lumpy bump map for anything that came out of a pan. */
  const lumps = (() => {
    const n = 256, d = new Uint8Array(n * n * 4), r = rng(8);
    const g = [8, 16, 32, 64].map((c) => ({ c, v: new Float32Array(c * c).map(() => r()) }));
    for (let y = 0; y < n; y++)
      for (let x = 0; x < n; x++) {
        let s = 0, a = 0.5;
        for (const { c, v } of g) {
          const fx = (x / n) * c, fy = (y / n) * c, ix = Math.floor(fx), iy = Math.floor(fy);
          const u = (fx - ix) ** 2 * (3 - 2 * (fx - ix)), w = (fy - iy) ** 2 * (3 - 2 * (fy - iy));
          const p = (i: number, j: number) => v[((iy + j) % c) * c + ((ix + i) % c)];
          s += a * ((p(0, 0) * (1 - u) + p(1, 0) * u) * (1 - w) + (p(0, 1) * (1 - u) + p(1, 1) * u) * w);
          a *= 0.55;
        }
        d.set([s * 255, s * 255, s * 255, 255], (y * n + x) * 4);
      }
    const t = new DataTexture(d, n, n, RGBAFormat);
    t.wrapS = t.wrapT = RepeatWrapping;
    t.magFilter = LinearFilter;
    t.minFilter = LinearMipmapLinearFilter;
    t.generateMipmaps = true;
    t.needsUpdate = true;
    return t;
  })();
  const bump = (rx: number, ry: number) => {
    const t = lumps.clone();
    t.repeat.set(rx, ry);
    t.needsUpdate = true;
    return t;
  };
  await rest();

  const add = (parent: Group | Scene, g: BufferGeometry, m: Material, x = 0, y = 0, z = 0, cast = true) => {
    const mesh = new Mesh(g, m);
    mesh.position.set(x, y, z);
    mesh.castShadow = cast;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  /** Lathe helper with Y up. */
  const spin = (p: P2[], seg = 96, closed = false) => turn(p, { seg: fine ? seg : Math.round(seg * 0.6), closed }).rotateX(-Math.PI / 2);

  /* ---- table and plate ---- */
  const slate = new MeshStandardMaterial({ color: '#0a0a0b', roughness: 0.78, metalness: 0, bumpMap: bump(9, 9), bumpScale: 1.2, envMapIntensity: 0.16 });
  const table = add(scene, new PlaneGeometry(60, 60).rotateX(-Math.PI / 2), slate, 0, -0.02, 0, false);
  table.receiveShadow = true;

  // a banana leaf under the plate: the one saturated green in the film
  const leafGeo = (() => {
    const nx = 60, nz = 18, pos: number[] = [], uv: number[] = [], idx: number[] = [], nor: number[] = [];
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= nz; j++) {
        const u = i / nx, v = (j / nz) * 2 - 1;
        const w = 2.7 * Math.sin(Math.min(1, u * 1.35 + 0.06) * Math.PI * 0.5) * Math.min(1, (1 - u) * 5 + 0.25) ** 0.6;
        const x = (u - 0.5) * 12.4, z = v * w;
        // flat where the plate rests on it, curling only past the rim
        const free = Math.min(1, Math.max(0, (Math.hypot(x + 0.4, z + 0.35) - 3.0) / 1.6));
        pos.push(x, 0.005 + (Math.abs(v) ** 2 * 0.42 + Math.sin(u * 21 + v * 2) * 0.05 * Math.abs(v)) * free, z);
        uv.push(u, v * 0.5 + 0.5);
        nor.push(0, 1, 0);
        if (i < nx && j < nz) {
          const a = i * (nz + 1) + j;
          idx.push(a, a + 1, a + nz + 1, a + 1, a + nz + 2, a + nz + 1);
        }
      }
    const g = build(pos, nor, uv, idx);
    g.computeVertexNormals();
    return g;
  })();
  const leaf = food(new MeshPhysicalMaterial({ color: '#2c5a1c', roughness: 0.42, side: DoubleSide, clearcoat: 0.35, clearcoatRoughness: 0.35 }), 'leaf', `
    float lv = abs(vFl.z); float rib = pow(abs(sin((vFl.x + lv * .35) * 15.)), 14.);
    diffuseColor.rgb = mix(diffuseColor.rgb * (.55 + .5 * fbm(vFl.xz * vec2(9., 2.))), vec3(.32, .45, .13), rib * .22);
    diffuseColor.rgb = mix(vec3(.5, .56, .26), diffuseColor.rgb, smoothstep(.03, .1, lv));`);
  const leafMesh = add(scene, leafGeo, leaf, 0.4, 0, 0.35);
  leafMesh.rotation.y = 0.32;

  const steel = titanium(q, { tint: [0.74, 0.73, 0.71], tone: 0.52, roughness: 0.36, scale: [0.7, 2.2], bump: 0.16 });
  const polished = titanium(q, { tint: [0.8, 0.79, 0.77], tone: 0.8, roughness: 0.15, brushed: false });
  const plate = add(scene, spin([
    [0.001, 0.1], [2.72, 0.1], [2.9, 0.16], [3.02, 0.36], [3.1, 0.41], [3.17, 0.38], [3.17, 0.33], [3.1, 0.31], [3.0, 0.1], [2.86, 0.04], [0.001, 0.04],
  ].map(([r, z]) => [r, z] as P2).reverse(), 160), steel);
  plate.rotation.y = 0.4;

  /* ---- dishes. Each is a group with a resting place and a place in the air. ---- */
  interface Dish { g: Group; home: Vector3; air: Vector3; tilt: Vector3; label: string; r: [number, number]; lift: number; at: number }
  const dishes: Dish[] = [];
  const dish = (label: string, home: [number, number, number], air: [number, number, number], tilt: [number, number, number], r: number | [number, number], at: number, lift = 0.32) => {
    const g = new Group();
    scene.add(g);
    const half: [number, number] = typeof r === 'number' ? [r, r] : r;
    dishes.push({ g, home: new Vector3(...home), air: new Vector3(...air), tilt: new Vector3(...tilt), label, r: half, lift: lift * half[1], at });
    return g;
  };

  // idli: steamed, matt, slightly porous
  const idliMat = food(new MeshPhysicalMaterial({ color: '#fbf4e6', roughness: 0.82, bumpMap: bump(3.2, 2.2), bumpScale: 1.1, sheen: 0.5, sheenRoughness: 0.6, sheenColor: new Color('#fff2dd') }), 'idli', `
    float por = fbm(vFl.xz * 17. + vFl.y * 9.); diffuseColor.rgb *= .9 + .16 * por; diffuseColor.rgb -= smoothstep(.62, .8, vnoise(vFl.xz * 34.)) * .09;`, 'totalEmissiveRadiance += vec3(.085, .066, .045);');
  const idliProfile: P2[] = [];
  for (let i = 0; i <= 22; i++) {
    const a = -Math.PI / 2 + (i / 22) * Math.PI;
    idliProfile.push([Math.max(0.001, 0.74 * Math.cos(a) ** 0.72), 0.2 + 0.21 * Math.sin(a) * (a > 0 ? 1.12 : 0.92)]);
  }
  const idliGeo = smooth(spin(idliProfile, 80));
  const idli = dish('IDLI', [-1.35, 0.1, 0.55], [-2.5, 2.05, 0.9], [0.25, 0.5, -0.2], 1.35, 0.16);
  add(idli, idliGeo, idliMat, -0.42, 0, 0.32);
  const i2 = add(idli, idliGeo, idliMat, 0.52, 0.02, 0.72);
  i2.rotation.set(0.05, 1.2, 0.08);
  const i3 = add(idli, idliGeo, idliMat, 0.12, 0.36, -0.18);
  i3.rotation.set(-0.2, 0.5, 0.16);
  await rest();

  // vada: fried, craggy, with a hole
  const vadaGeo = (() => {
    const g = new TorusGeometry(0.46, 0.265, fine ? 48 : 30, fine ? 96 : 60);
    const p = g.attributes.position, r = rng(9);
    const g3 = new Float32Array(4096).map(() => r());
    const n3 = (x: number, y: number, z: number) => {
      const f = (v: number) => v - Math.floor(v), s = (v: number) => v * v * (3 - 2 * v);
      const ix = Math.floor(x), iy = Math.floor(y), iz = Math.floor(z), u = s(f(x)), v = s(f(y)), w = s(f(z));
      const a = (i: number, j: number, k: number) => g3[((ix + i) & 15) | (((iy + j) & 15) << 4) | (((iz + k) & 15) << 8)];
      const l = (m: number, n: number, t: number) => m + (n - m) * t;
      return l(l(l(a(0, 0, 0), a(1, 0, 0), u), l(a(0, 1, 0), a(1, 1, 0), u), v), l(l(a(0, 0, 1), a(1, 0, 1), u), l(a(0, 1, 1), a(1, 1, 1), u), v), w);
    };
    const v = new Vector3(), c = new Vector3();
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      const a = Math.atan2(v.y, v.x);
      c.set(Math.cos(a) * 0.46, Math.sin(a) * 0.46, 0);
      const d = 1 + (n3(v.x * 5 + 8, v.y * 5 + 8, v.z * 5 + 8) - 0.5) * 0.34 + (n3(v.x * 14 + 3, v.y * 14, v.z * 14) - 0.5) * 0.15;
      v.sub(c).multiplyScalar(d);
      v.z *= 0.86;
      v.add(c);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.rotateX(-Math.PI / 2);
    g.computeVertexNormals();
    return g;
  })();
  const vadaMat = food(new MeshPhysicalMaterial({ color: '#a9621f', roughness: 0.55, bumpMap: bump(7, 3), bumpScale: 3.2, clearcoat: 0.28, clearcoatRoughness: 0.42 }), 'vada', `
    float cr = texture(uG3, vFl * 1.3).r * .6 + fbm(vFl.xz * 13. + vFl.y * 11.) * .5;
    diffuseColor.rgb = mix(vec3(.30, .105, .022), vec3(.72, .38, .10), smoothstep(.3, .72, cr)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.86, .60, .25), smoothstep(.7, .9, cr) * .6);`);
  const vada = dish('VADA', [1.45, 0.3, 0.95], [2.35, 2.35, 1.5], [0.5, 0.3, 0.35], 0.98, 0.3);
  add(vada, vadaGeo, vadaMat, 0, 0, 0);
  const v2 = add(vada, vadaGeo, vadaMat, 0.32, 0.36, -0.36);
  v2.rotation.set(0.62, 1.4, 0.1);
  v2.scale.setScalar(0.96);
  await rest();

  // dosa: a long crisp roll that is wider than the plate
  const dosaGeo = (() => {
    const L = 6.3, turns = 2.35, nu = fine ? 90 : 56, nv = fine ? 70 : 40;
    const pos: number[] = [], uv: number[] = [], idx: number[] = [];
    for (let i = 0; i <= nu; i++) {
      const t = i / nu, a = t * turns * Math.PI * 2;
      const r = 0.25 + t * 0.26;
      for (let j = 0; j <= nv; j++) {
        const s = (j / nv) * 2 - 1;
        const wave = Math.sin(a * 2.3 + s * 4) * 0.025 + Math.sin(s * 9 + a) * 0.018;
        const flare = 1 + Math.abs(s) ** 6 * 0.13;
        const end = (L / 2) * (1 - 0.035 * Math.sin(a * 1.7) - (t > 0.86 ? (t - 0.86) * 0.7 : 0));
        pos.push(s * end, Math.sin(a) * (r + wave) * flare + 0.5, Math.cos(a) * (r + wave) * flare);
        uv.push(s * 0.5 + 0.5, t);
        if (i < nu && j < nv) {
          const k = i * (nv + 1) + j;
          idx.push(k, k + 1, k + nv + 1, k + 1, k + nv + 2, k + nv + 1);
        }
      }
    }
    const g = build(pos, new Array(pos.length).fill(0), uv, idx);
    g.computeVertexNormals();
    return g;
  })();
  const dosaMat = food(new MeshPhysicalMaterial({ color: '#d79a45', roughness: 0.5, side: DoubleSide, bumpMap: bump(9, 6), bumpScale: 1.6, clearcoat: 0.22, clearcoatRoughness: 0.5 }), 'dosa', `
    vec2 dv = vec2(vFl.x * .5, atan(vFl.y - .5, vFl.z) * .3 + length(vFl.yz - vec2(.5, 0.)) * 3.);
    float ring = fbm(vec2(length(dv - vec2(.3, .2)) * 9., atan(dv.y, dv.x) * 1.5)); float sp = fbm(dv * 11.);
    float brown = smoothstep(.34, .72, ring * .65 + sp * .5);
    diffuseColor.rgb = mix(vec3(.86, .60, .25), vec3(.50, .19, .035), brown); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.26, .08, .014), smoothstep(.74, .95, sp * .6 + brown * .5) * .75);`, 'totalEmissiveRadiance += diffuseColor.rgb * .035;');
  const dosa = dish('DOSA', [0.1, 0.24, -0.52], [0.1, 3.3, -1.6], [0.1, 0.16, 0.14], [3.1, 0.78], 0.44, 0.66);
  const roll = add(dosa, dosaGeo, dosaMat);
  roll.rotation.y = 0.16;
  await rest();

  // katori: small steel bowls with something wet in them
  const bowlGeo = spin([[0.001, 0], [0.34, 0], [0.44, 0.06], [0.52, 0.26], [0.555, 0.46], [0.585, 0.475], [0.59, 0.455], [0.56, 0.24], [0.48, 0.02], [0.38, -0.03], [0.001, -0.03]].reverse() as P2[], 90);
  const surf = (() => {
    const g = spin([[0.545, 0.375], [0.52, 0.362], [0.45, 0.356], [0.001, 0.356]], 64);
    return smooth(g);
  })();
  const seeds = (n: number, r: number, y: number, size: number, seed: number) => {
    const s = rng(seed);
    return mergeGeometries(Array.from({ length: n }, () => {
      const a = s() * 6.283, d = Math.sqrt(s()) * r;
      return new SphereGeometry(size * (0.7 + s() * 0.6), 8, 6).translate(Math.cos(a) * d, y + size * 0.35, Math.sin(a) * d);
    }));
  };
  const curry = (n: number, seed: number) => {
    const s = rng(seed);
    return mergeGeometries(Array.from({ length: n }, () => {
      const g = new SphereGeometry(0.1, 12, 6);
      g.scale(1, 0.1, 0.42);
      g.rotateY(s() * 6.28);
      g.rotateX((s() - 0.5) * 0.5);
      const a = s() * 6.283, d = Math.sqrt(s()) * 0.32;
      return g.translate(Math.cos(a) * d, 0.375, Math.sin(a) * d);
    }));
  };
  const mustard = food(new MeshStandardMaterial({ color: '#17100c', roughness: 0.4 }), 'seed');
  const leafy = food(new MeshPhysicalMaterial({ color: '#1f4a16', roughness: 0.4, clearcoat: 0.5 }), 'curry');
  const chunk = food(new MeshPhysicalMaterial({ color: '#d2701c', roughness: 0.35, clearcoat: 0.6 }), 'chunk');
  const pod = food(new MeshPhysicalMaterial({ color: '#54702a', roughness: 0.4, clearcoat: 0.6 }), 'pod');

  const sambar = dish('SAMBAR', [-0.95, 0.12, -1.72], [-1.9, 2.75, -1.7], [0.3, 0, 0.16], 0.86, 0.54);
  add(sambar, bowlGeo, polished);
  add(sambar, surf, food(new MeshPhysicalMaterial({ color: '#a8480d', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08, bumpMap: bump(2, 2), bumpScale: 0.7 }), 'sambar', `
    float oil = smoothstep(.55, .6, vnoise(vFl.xz * 15. + 4.)) ; float lent = fbm(vFl.xz * 8.);
    diffuseColor.rgb = mix(vec3(.42, .115, .012), vec3(.68, .30, .045), lent); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.62, .10, .01), oil * .55);`));
  add(sambar, new CylinderGeometry(0.07, 0.07, 0.5, 12).rotateZ(1.45).rotateY(0.7).translate(0.05, 0.37, 0.08), pod);
  add(sambar, new CylinderGeometry(0.09, 0.1, 0.12, 9).rotateX(0.5).translate(-0.2, 0.37, -0.14), chunk);
  add(sambar, curry(3, 5), leafy);
  add(sambar, seeds(14, 0.4, 0.356, 0.017, 6), mustard);

  const coconut = dish('COCONUT CHUTNEY', [0.42, 0.12, -1.98], [0.55, 2.35, -2.5], [0.28, 0, -0.08], 0.86, 0.62);
  add(coconut, bowlGeo, polished);
  add(coconut, surf, food(new MeshStandardMaterial({ color: '#e7e3cf', roughness: 0.72, bumpMap: bump(4, 4), bumpScale: 2.4 }), 'coco', 'diffuseColor.rgb *= .86 + .2 * fbm(vFl.xz * 26.); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.55, .62, .36), smoothstep(.62, .8, vnoise(vFl.xz * 40.)) * .35);'));
  add(coconut, seeds(22, 0.36, 0.36, 0.019, 11), mustard);
  add(coconut, curry(2, 17), leafy);

  const tomato = dish('TOMATO CHUTNEY', [1.72, 0.12, -1.28], [3.05, 2.55, -1.25], [0.3, 0, -0.2], 0.86, 0.7);
  add(tomato, bowlGeo, polished);
  add(tomato, surf, food(new MeshPhysicalMaterial({ color: '#b32a0c', roughness: 0.4, clearcoat: 0.6, clearcoatRoughness: 0.25, bumpMap: bump(4, 4), bumpScale: 2.6 }), 'tomato', 'diffuseColor.rgb = mix(vec3(.42, .03, .006), vec3(.72, .15, .03), fbm(vFl.xz * 14.)); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.82, .5, .16), smoothstep(.66, .8, vnoise(vFl.xz * 44.)) * .5);'));
  add(tomato, seeds(12, 0.34, 0.36, 0.018, 21), mustard);

  // filter coffee in a tumbler and davara, standing off the plate
  const coffee = dish('FILTER COFFEE', [4.15, 0, -1.5], [4.7, 0.95, -1.35], [0.06, 0, -0.08], 0.98, 0.8);
  add(coffee, spin([[0.001, 0], [0.62, 0], [0.74, 0.08], [0.78, 0.3], [0.83, 0.33], [0.83, 0.3], [0.79, 0.06], [0.64, -0.04], [0.001, -0.04]].reverse() as P2[], 90), polished);
  add(coffee, spin([[0.001, 0.05], [0.36, 0.05], [0.4, 0.1], [0.45, 1.02], [0.53, 1.09], [0.545, 1.06], [0.47, 0.98], [0.42, 0.06], [0.37, 0.01], [0.001, 0.01]].reverse() as P2[], 90), steel);
  add(coffee, smooth(spin([[0.445, 0.95], [0.4, 0.93], [0.001, 0.93]], 60)), food(new MeshPhysicalMaterial({ color: '#a26a38', roughness: 0.6, bumpMap: bump(3, 3), bumpScale: 2 }), 'coffee', 'float bub = vnoise(vFl.xz * 60.); diffuseColor.rgb = mix(vec3(.36, .17, .06), vec3(.78, .56, .34), smoothstep(.15, .8, fbm(vFl.xz * 9.) * .7 + bub * .4));'));
  await rest();

  /* ---- detection frames ---- */
  const row = 64;
  const atlas = engraving(1024, row * dishes.length, (c) => {
    c.font = '500 40px "Martian Mono", monospace';
    c.textBaseline = 'middle';
    c.fillStyle = '#fff';
    dishes.forEach((d, i) => c.fillText(d.label, 6, i * row + row / 2 + 2));
  });
  const frames = dishes.map((d, i) => {
    const m = new Mesh(
      new PlaneGeometry(2, 2),
      new ShaderMaterial({
        uniforms: { uR: { value: new Vector2(...d.r) }, uOn: { value: 0 }, tText: { value: atlas }, uRow: { value: dishes.length - 1 - i }, uHot: { value: INK.sodium }, uChars: { value: d.label.length }, uPx: { value: 1 } },
        vertexShader: `uniform vec2 uR; varying vec2 vP; void main(){ vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); vP = position.xy * (uR + .55); gl_Position = projectionMatrix * (c + vec4(vP, .5, 0.)); }`,
        fragmentShader: /* glsl */ `
          uniform vec2 uR; uniform float uOn, uRow, uChars; uniform sampler2D tText; uniform vec3 uHot; varying vec2 vP;
          void main(){
            float px = fwidth(vP.x);
            vec2 r = uR * mix(1.35, 1., uOn);
            vec2 a = abs(vP) - r; float d = max(a.x, a.y);
            float line = smoothstep(px * 1.6, px * .5, abs(d));
            float arm = min(r.x, r.y) * .28;
            float corner = step(-arm, a.x) * step(-arm, a.y);
            float hair = smoothstep(px * 1.1, 0., abs(d)) * .22;
            vec3 c = uHot * (line * corner * 2.6 + hair);
            // label sits on top of the frame
            float h = .235; vec2 t = (vP - vec2(-r.x, r.y + .09)) / vec2(h * 16., h);
            float w = uChars * 25.6 / 1024. + .012;
            if (t.x > 0. && t.x < w * step(t.x / w, uOn * 1.4 - .3) && t.y > 0. && t.y < 1.) c += vec3(1., .88, .74) * texture2D(tText, vec2(t.x, (t.y + uRow) / ${dishes.length.toFixed(1)})).a * 1.35;
            float al = smoothstep(0., .35, uOn);
            gl_FragColor = vec4(c * al, 1.);
          }`,
        transparent: true, depthWrite: false, depthTest: false, blending: AdditiveBlending,
      }),
    );
    m.renderOrder = 20;
    m.frustumCulled = false;
    scene.add(m);
    return m;
  });

  /* ---- steam ---- */
  const steam = new Mesh(
    new PlaneGeometry(1, 1),
    new ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uAmt: { value: 1 } },
      vertexShader: 'varying vec2 vU; void main(){ vU = uv; vec4 c = modelViewMatrix * vec4(0., 0., 0., 1.); gl_Position = projectionMatrix * (c + vec4(position.x * 3.2, (position.y + .42) * 4.6, 0., 0.)); }',
      fragmentShader: `uniform float uTime, uAmt; varying vec2 vU; ${HASH} ${NOISE}
        void main(){ vec2 p = vU; float w = (p.x - .5) * 2.; float n = fbm(vec2(p.x * 3. + fbm(p * 3. - uTime * .1) * .9, p.y * 2.2 - uTime * .22)); n = smoothstep(.42, .82, n);
          float m = exp(-w * w * mix(9., 2.4, p.y)) * smoothstep(0., .22, p.y) * smoothstep(1., .35, p.y); gl_FragColor = vec4(vec3(.92, .88, .82) * n * m * .16 * uAmt, 1.); }`,
      transparent: true, depthWrite: false, blending: AdditiveBlending,
    }),
  );
  steam.position.set(-1, 0.7, -0.4);
  steam.frustumCulled = false;
  scene.add(steam);

  const tmp = new Vector3();
  const mix = (a: number, b: number, t: number) => a + (b - a) * t;
  const ease = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t * t * t * (t * (t * 6 - 15) + 10));
  void BufferAttribute;
  return {
    scene,
    camera,
    update(s: WorldState) {
      const p = Math.min(1, Math.max(0, s.p));
      const t = s.time;
      const lift = Math.max(s.dive * 0.9, ease((p - 0.18) / 0.62));
      scan.uScan.value = mix(-7.5, 8, ease(Math.min(1, p * 1.75)));
      if (s.dive > 0.5) scan.uScan.value = mix(-9, 9, (t * 0.12) % 1);
      dishes.forEach((d, i) => {
        const k = ease(lift * 1.7 - d.at * 0.75);
        d.g.position.copy(d.home).lerp(d.air, k);
        d.g.position.y += Math.sin(t * 0.8 + i * 1.3) * 0.07 * k;
        d.g.rotation.set(d.tilt.x * k + Math.sin(t * 0.5 + i) * 0.05 * k, d.tilt.y * k + t * 0.05 * k * (i % 2 ? 1 : -1), d.tilt.z * k);
        const f = frames[i];
        tmp.copy(d.g.position);
        tmp.y += d.lift;
        f.position.copy(tmp);
        const seen = ease((lift * 1.9 - d.at * 0.95 - 0.16) * 2.6);
        (f.material as ShaderMaterial).uniforms.uOn.value = seen;
        f.visible = seen > 0.002;
      });
      (steam.material as ShaderMaterial).uniforms.uTime.value = t;
      (steam.material as ShaderMaterial).uniforms.uAmt.value = 1 - lift * 0.75;

      const e = ease(p);
      const narrow = tall || s.aspect < 1;
      const swing = mix(-0.62, 0.38, e) + s.pointerX * 0.16 + s.read * 0.7;
      const up = mix(0.98, 0.5, e) - s.pointerY * 0.07 - s.read * 0.1;
      const dist = (narrow ? 25 : 16) * mix(0.9, 1.08, e);
      camera.position.set(Math.sin(swing) * Math.cos(up) * dist, Math.sin(up) * dist + 0.8, Math.cos(swing) * Math.cos(up) * dist);
      camera.lookAt(mix(0.2, 0.7, e), mix(0.2, narrow ? 1.2 : 1.75, lift), 0);
      camera.fov = narrow ? 36 : 32;
      camera.aspect = s.aspect;
      camera.updateProjectionMatrix();
      // shift lens: keeps the subject clear of the headline without tilting the view
      camera.projectionMatrix.elements[narrow ? 9 : 8] = narrow ? -0.34 : -0.36;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    },
  };
}

/** Averages normals across the profile so a lathe reads as one soft body. */
function smooth(g: BufferGeometry) {
  const p = g.attributes.position, n = g.attributes.normal;
  const map = new Map<string, number[]>();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    const l = map.get(k);
    if (l) l.push(i);
    else map.set(k, [i]);
  }
  const v = new Vector3(), w = new Vector3();
  for (const l of map.values()) {
    v.set(0, 0, 0);
    for (const i of l) v.add(w.fromBufferAttribute(n, i));
    v.normalize();
    for (const i of l) n.setXYZ(i, v.x, v.y, v.z);
  }
  n.needsUpdate = true;
  return g;
}
