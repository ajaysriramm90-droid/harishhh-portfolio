import {
  BoxGeometry, Color, InstancedBufferAttribute, InstancedBufferGeometry, type IUniform, Mesh, ShaderMaterial, type Texture, Vector2,
  Vector3, Vector4,
} from 'three';
import { HASH, NOISE } from '../shader/chunks';
import { INK } from '../materials';
import { rng } from '../textures';

/** Geometry of the light tunnel, in world units. */
export const TUNNEL = { start: -46, end: -262, radius: 7.4 };

/** The curved wall the tiles assemble into. */
export interface Wall {
  center: Vector3;
  /** Radius of curvature. */
  radius: number;
  /** Arc length and height. */
  width: number;
  height: number;
}

/**
 * One set of tiles plays two parts. In the tunnel each tile is a bar of light racing past. At the end they
 * overtake the camera, line up, and become the pixels-with-thickness of a curved display, each one carrying
 * its own piece of the picture. The liquid transition is a wave that travels through the picture and through
 * the tiles themselves.
 */
export class Tiles {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly mirror: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  readonly u: Record<string, IUniform>;
  readonly count: number;

  constructor([cols, rows]: [number, number], wall: Wall, floor: number) {
    const n = (this.count = cols * rows);
    const box = new BoxGeometry(1, 1, 1);
    const g = new InstancedBufferGeometry();
    g.index = box.index;
    g.setAttribute('position', box.attributes.position);
    g.setAttribute('normal', box.attributes.normal);
    g.setAttribute('uv', box.attributes.uv);
    const cell = new Float32Array(n * 2), bar = new Float32Array(n * 4), rnd = new Float32Array(n * 4);
    const rand = rng(11);
    for (let i = 0; i < n; i++) {
      cell.set([i % cols, Math.floor(i / cols)], i * 2);
      // bars cluster on twelve rails, with strays in between
      const rail = Math.floor(rand() * 12);
      const stray = rand() < 0.34;
      const angle = stray ? rand() * Math.PI * 2 : (rail / 12) * Math.PI * 2 + (rand() - 0.5) * 0.05;
      const z = TUNNEL.start + (TUNNEL.end - TUNNEL.start) * rand();
      bar.set([angle, z, 2.2 + rand() ** 2 * 12, TUNNEL.radius * (stray ? 0.92 + rand() * 0.5 : 1)], i * 4);
      rnd.set([rand(), rand(), rand(), rand()], i * 4);
    }
    g.setAttribute('aCell', new InstancedBufferAttribute(cell, 2));
    g.setAttribute('aBar', new InstancedBufferAttribute(bar, 4));
    g.setAttribute('aRnd', new InstancedBufferAttribute(rnd, 4));
    g.instanceCount = n;

    this.u = {
      uGrid: { value: new Vector2(cols, rows) },
      uWallC: { value: wall.center }, uWall: { value: new Vector3(wall.radius, wall.width, wall.height) },
      uForm: { value: 0 }, uOn: { value: 0 }, uTime: { value: 0 }, uBend: { value: new Vector2() }, uEyeZ: { value: 0 },
      uFlat: { value: 0 }, uSeam: { value: 0.4 }, uGap: { value: 0 }, uScatter: { value: 0 },
      tA: { value: null as Texture | null }, tB: { value: null as Texture | null }, uSwap: { value: 0 }, uPower: { value: 0 },
      uTouch: { value: new Vector4(0.5, 0.5, 0, 0) }, uAspect: { value: wall.width / wall.height },
      uHot: { value: INK.sodium }, uXenon: { value: INK.xenon }, uSpeed: { value: 0 }, uShade: { value: 1 },
      uFloor: { value: floor }, uMirror: { value: 0 }, uTall: { value: wall.height > wall.width ? 1 : 0 },
    };

    const make = (mirror: boolean) =>
      new ShaderMaterial({
        uniforms: mirror ? { ...this.u, uMirror: { value: 1 } } : this.u,
        vertexShader: /* glsl */ `
          attribute vec2 aCell; attribute vec4 aBar, aRnd;
          uniform vec2 uGrid, uBend; uniform vec3 uWallC, uWall;
          uniform float uForm, uTime, uEyeZ, uFlat, uGap, uScatter, uSwap, uFloor, uMirror, uAspect;
          uniform vec4 uTouch;
          varying vec2 vPic; varying vec3 vN, vW; varying float vForm, vSide, vHeat, vWave; varying vec2 vFace; varying vec4 vRnd;
          ${HASH}
          ${NOISE}

          float ease(float x){ return x < .5 ? 4.*x*x*x : 1. - pow(-2.*x + 2., 3.) * .5; }
          mat3 yaw(float a){ float c = cos(a), s = sin(a); return mat3(c, 0., -s, 0., 1., 0., s, 0., c); }
          mat3 rollZ(float a){ float c = cos(a), s = sin(a); return mat3(c, s, 0., -s, c, 0., 0., 0., 1.); }

          void main(){
            vRnd = aRnd;
            vec2 uvC = (aCell + .5) / uGrid;

            // --- as a bar of light in the tunnel
            float ang = aBar.x;
            vec3 pT = vec3(cos(ang) * aBar.w, sin(ang) * aBar.w, aBar.y);
            float ahead = max(0., uEyeZ - pT.z);
            pT.xy += uBend * ahead * ahead * .0011;
            vec3 sT = vec3(.05 + .09 * aRnd.x, .035, aBar.z);
            mat3 rT = rollZ(ang + 1.5708);

            // --- as a tile of the wall
            float W = uWall.y, H = uWall.z, R = uWall.x;
            float th = (uvC.x - .5) * W / R;
            vec3 curved = vec3(sin(th) * R, (uvC.y - .5) * H, R - cos(th) * R);
            vec3 flat_ = vec3((uvC.x - .5) * W, (uvC.y - .5) * H, 0.);
            vec3 pW = uWallC + mix(curved, flat_, uFlat);
            mat3 rW = yaw(-th * (1. - uFlat));

            // the wave: a ring that starts at the pointer side and rolls across
            vec2 q = (uvC - vec2(.5)) * vec2(uAspect, 1.);
            float w1 = 0.;
            if (uSwap > .001 && uSwap < .999){
              float front = uSwap * (uAspect + 1.6) - .8;
              float d = q.x + uAspect * .5 + (fbm(uvC * 3.1 + 2.) - .5) * .55 - front;
              w1 = exp(-d * d * 14.) * sin(d * 9. + 1.2);
            }
            vec2 tq = (uvC - uTouch.xy) * vec2(uAspect, 1.);
            float td = dot(tq, tq);
            float w2 = exp(-td * 26.) * uTouch.z;
            vWave = w1 * 1.2 + w2;
            pW += rW * vec3(0., 0., 1.) * (w1 * 1.35 + w2 * .7);
            // drift apart before the particles take over
            float sc = clamp(uScatter * 1.7 - aRnd.x * .7, 0., 1.); sc *= sc;
            pW += (vec3(aRnd.yz - .5, aRnd.w * 1.2) * vec3(7., 5., 9.)) * sc;
            vec3 sW = vec3(W / uGrid.x * (1. - uGap), H / uGrid.y * (1. - uGap * uGrid.y / uGrid.x * uAspect), .16) * (1. - sc * .93);

            // --- the handover: tiles nearest the end land first
            float late = (aBar.y - (${TUNNEL.end.toFixed(1)})) / ${(TUNNEL.start - TUNNEL.end).toFixed(1)};
            float k = clamp(uForm * 1.8 - late * .45 - aRnd.x * .35, 0., 1.);
            float e = ease(k);
            vForm = e;
            vec3 p = mix(pT, pW, e);
            // arrive on an arc, not a straight line
            float arc = sin(e * 3.14159);
            p.xy += normalize(pT.xy + .001) * arc * (2. + 5. * aRnd.y);
            p.z += arc * (6. * aRnd.z);
            vec3 s = mix(sT, sW, smoothstep(.15, 1., e));
            mat3 r = rT; r[0] = normalize(mix(rT[0], rW[0], e)); r[2] = normalize(mix(rT[2], rW[2], e)); r[1] = normalize(cross(r[2], r[0])); r[0] = cross(r[1], r[2]);

            vec3 local = position * s;
            vec3 w = p + r * local;
            vN = r * normal;
            vFace = uv; vSide = step(.5, normal.z);
            vPic = uvC + position.xy / uGrid * vec2(1., 1.) * (1. - uGap * .5);
            vHeat = aRnd.y;
            if (uMirror > .5) w.y = 2. * uFloor - w.y;
            vW = w;
            gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.);
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D tA, tB; uniform vec3 uHot, uXenon; uniform vec2 uGrid; uniform vec4 uTouch;
          uniform float uSwap, uPower, uOn, uTime, uAspect, uSpeed, uShade, uMirror, uFloor, uForm, uTall, uSeam;
          varying vec2 vPic; varying vec3 vN, vW; varying float vForm, vSide, vHeat, vWave; varying vec2 vFace; varying vec4 vRnd;
          ${HASH}
          ${NOISE}

          // height of the liquid front, used for refraction and for the glint along it
          float front(vec2 uv){
            vec2 q = uv * vec2(uAspect, 1.);
            float f = uSwap * (uAspect + 1.3) - .65;
            return q.x + (fbm(uv * 3.1 + vec2(uTime * .06, 2.)) - .5) * .75 + (fbm(uv * 11. - uTime * .1) - .5) * .12 - f;
          }

          vec3 picture(vec2 uv){
            vec2 t = (uv - uTouch.xy) * vec2(uAspect, 1.);
            uv -= t * exp(-dot(t, t) * 26.) * uTouch.z * .35 / vec2(uAspect, 1.);
            if (uSwap <= .001) return texture2D(tA, uv).rgb;
            if (uSwap >= .999) return texture2D(tB, uv).rgb;
            float d = front(uv), e = .004;
            vec2 g = vec2(front(uv + vec2(e, 0.)) - d, front(uv + vec2(0., e)) - d) / e;
            float lip = exp(-d * d * 46.);
            vec2 bend = g * lip * .085;
            float m = smoothstep(.03, -.03, d);
            vec3 a = texture2D(tA, uv + bend).rgb;
            vec3 b = vec3(texture2D(tB, uv - bend * 1.1).r, texture2D(tB, uv - bend).g, texture2D(tB, uv - bend * .9).b);
            vec3 c = mix(a, b, m);
            float ridge = exp(-pow(d * 13. - .3, 2.)) * .8 + exp(-pow(d * 30. + 1.6, 2.));
            float facing = pow(max(0., dot(normalize(vec3(-g * .7, 1.)), normalize(vec3(-.45, .6, .8)))), 7.);
            return c * (1. + lip * .5) + vec3(1., .86, .7) * ridge * facing * 1.5;
          }

          void main(){
            float dist = distance(cameraPosition, vW);
            // bar
            vec3 hue = mix(uHot, vec3(1., .86, .7), step(.72, vHeat));
            hue = mix(hue, uXenon, step(.955, vHeat));
            float flick = .75 + .25 * sin(uTime * (3. + vHeat * 9.) + vHeat * 60.);
            vec3 bar = hue * (1.7 + 5.4 * vHeat * vHeat) * flick * (1. + uSpeed * 1.4);
            bar *= exp(-dist * .0085) * smoothstep(.4, 5., dist);
            // in flight a bar turns into dark glass with light only in its rim
            vec2 fe = abs(vFace - .5) * 2.; float rimE = smoothstep(.8, 1., max(fe.x, fe.y));
            vec3 gv = normalize(cameraPosition - vW); float gf = pow(1. - abs(dot(normalize(vN), gv)), 3.);
            bar *= mix(1., .05 + rimE * 1.15 + gf * .35, smoothstep(.02, .4, vForm));

            // tile
            vec3 tile = vec3(0.);
            if (vForm > .01){
              vec3 pic = picture(clamp(vPic, .001, .999)) * uPower * 1.4;
              vec3 v = normalize(cameraPosition - vW), n = normalize(vN);
              float fres = pow(1. - max(dot(n, v), 0.), 5.);
              // diode pattern shows up only when the camera is close
              vec2 px = fract(vPic * uGrid * 9.) - .5;
              float grid = smoothstep(.5, .32, max(abs(px.x), abs(px.y)));
              float close = smoothstep(11., 3., dist);
              tile = pic * mix(1., .5 + .75 * grid, close * .8);
              vec2 se = .5 - abs(vFace - .5), sw = fwidth(vFace);
              float seam = 1. - smoothstep(0., 1.3, min(se.x / max(sw.x, 1e-5), se.y / max(sw.y, 1e-5)));
              tile *= 1. - seam * uSeam * vSide;
              tile += vec3(1., .8, .6) * abs(vWave) * .12 + vec3(.5, .56, .62) * fres * .1;
              vec3 sideCol = uHot * .5 * (1. - uForm * .9) + pic * .22;
              tile = mix(sideCol, tile, vSide);
              // a dark corner keeps headlines readable without a box behind them
              float sh = uTall > .5 ? smoothstep(.70, .34, vPic.y) : smoothstep(.98, .3, length(vPic * vec2(1.25, 1.12)));
              tile *= mix(1., mix(1., .1, sh), uShade);
            }
            vec3 c = mix(bar, tile, smoothstep(.72, .98, vForm));
            float a = uOn;
            if (uMirror > .5) c *= .28 * exp(-max(0., uFloor - vW.y) * .28);
            gl_FragColor = vec4(c * a, 1.);
          }`,
        toneMapped: false,
      });
    this.mesh = new Mesh(g, make(false));
    this.mirror = new Mesh(g, make(true));
    this.mirror.material.side = 1; // mirrored winding
    for (const m of [this.mesh, this.mirror]) m.frustumCulled = false;
    void Color;
  }
}
