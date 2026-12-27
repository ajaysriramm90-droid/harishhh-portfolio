import {
  AdditiveBlending, BufferAttribute, InstancedBufferAttribute, InstancedBufferGeometry, type IUniform, Matrix4, Mesh, type PerspectiveCamera,
  ShaderMaterial, Vector2, Vector3,
} from 'three';
import { INK } from '../materials';
import { rng } from '../textures';
import { STREAK, STREAK_FRAG } from './Swarm';

/**
 * Air. An endless field of motes that wraps around the camera, so there is always something in the foreground,
 * the middle and the distance. Out-of-focus motes open up into soft discs. At speed they stretch into streaks.
 */
export class Dust {
  readonly mesh: Mesh<InstancedBufferGeometry, ShaderMaterial>;
  private u: Record<string, IUniform>;
  private vp = new Matrix4();

  constructor(count: number) {
    const g = new InstancedBufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, -1, 1, 0, 1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 2, 1, 3]);
    const seed = new Float32Array(count * 4);
    const rand = rng(77);
    for (let i = 0; i < seed.length; i++) seed[i] = rand();
    g.setAttribute('aSeed', new InstancedBufferAttribute(seed, 4));
    g.instanceCount = count;
    this.u = {
      uBox: { value: new Vector3(46, 30, 64) }, uTime: { value: 0 }, uOn: { value: 1 }, uFocus: { value: 14 }, uBokeh: { value: 0.4 },
      uHot: { value: INK.sodium }, uCold: { value: INK.bone }, uLamp: { value: new Vector3() }, uLampR: { value: 14 },
      uPrevVP: { value: this.vp }, uRes: { value: new Vector2(1, 1) }, uShutter: { value: 1 }, uMinPx: { value: 0.8 },
    };
    this.mesh = new Mesh(
      g,
      new ShaderMaterial({
        uniforms: this.u,
        vertexShader: /* glsl */ `
          attribute vec4 aSeed; uniform vec3 uBox, uHot, uCold, uLamp; uniform float uTime, uOn, uFocus, uBokeh, uLampR;
          varying vec3 vC;
          ${STREAK}
          void main(){
            vec3 drift = vec3(sin(uTime * .11 + aSeed.y * 9.), uTime * .09 * (.4 + aSeed.w), cos(uTime * .09 + aSeed.x * 9.)) * vec3(.9, 1., .9);
            vec3 p = aSeed.xyz * uBox + drift;
            p = cameraPosition + mod(p - cameraPosition, uBox) - uBox * .5;
            float d = -(viewMatrix * vec4(p, 1.)).z;
            float coc = abs(1. - uFocus / max(d, .3)) * uBokeh;
            float size = .012 + .02 * aSeed.w * aSeed.w + min(coc * .075 * max(d, .6) * .09, .16);
            float soft = pow(.03 / size, 1.35);
            streak(p, p, size, position.xy);
            float l = distance(p, uLamp);
            float lit = .14 + 1.9 / (1. + l * l / (uLampR * uLampR) * 6.);
            float edge = smoothstep(uBox.z * .5, uBox.z * .3, d) * smoothstep(.5, 2.2, d);
            vC = mix(uCold, uHot, smoothstep(.25, .8, aSeed.y) * .85) * lit * edge * min(soft, 1.3) * uOn * (.35 + aSeed.x);
          }`,
        fragmentShader: `varying vec3 vC; ${STREAK_FRAG}
          void main(){
            vec2 q = vec2(max(abs(vQ.x) - vLen, 0.), vQ.y); float d = length(q);
            float s = mix(smoothstep(1., .72, d), streakShape(), .45) * vA;
            if (s < .003) discard;
            gl_FragColor = vec4(vC * s, 1.);
          }`,
        transparent: true, depthWrite: false, blending: AdditiveBlending, toneMapped: false,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 9;
  }

  update(on: number, camera: PerspectiveCamera, lamp: Vector3, focus: number, bokeh: number, time: number, w: number, h: number, dt: number) {
    const u = this.u;
    this.mesh.visible = on > 0.002;
    u.uOn.value = on;
    u.uTime.value = time;
    u.uFocus.value = focus;
    u.uBokeh.value = bokeh;
    u.uLamp.value.copy(lamp);
    u.uRes.value.set(w, h);
    u.uShutter.value = Math.min(2.4, 0.014 / Math.max(dt, 0.004));
    void camera;
  }

  track(camera: PerspectiveCamera) {
    this.vp.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  }
}
