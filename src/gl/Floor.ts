import { Color, Mesh, PlaneGeometry, ShaderMaterial, Vector3 } from 'three';
import { HASH, NOISE } from './shader/chunks';
import { INK } from './materials';

/** Black glass. Lets the mirrored type show through, and carries the long wet reflections of the lamps. */
export class Floor {
  readonly mesh: Mesh<PlaneGeometry, ShaderMaterial>;
  constructor(size = 160) {
    this.mesh = new Mesh(
      new PlaneGeometry(size, size),
      new ShaderMaterial({
        uniforms: {
          uSun: { value: new Vector3() }, uSunColor: { value: INK.sodium.clone() }, uSunPower: { value: 1 },
          uHand: { value: new Vector3() }, uHandPower: { value: 0 },
          uOn: { value: 1 }, uCover: { value: 0.7 }, uTime: { value: 0 }, uTint: { value: new Color('#0a0b0d') },
        },
        vertexShader: 'varying vec3 vW; void main(){ vec4 w = modelMatrix * vec4(position, 1.); vW = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: /* glsl */ `
          uniform vec3 uSun, uSunColor, uHand, uTint; uniform float uSunPower, uHandPower, uOn, uCover, uTime;
          varying vec3 vW;
          ${HASH}
          ${NOISE}
          float streak(vec3 n, vec3 v, vec3 l, float tight){ return pow(max(dot(reflect(-v, n), l), 0.), tight); }
          void main(){
            vec3 v = normalize(cameraPosition - vW);
            float d = distance(cameraPosition, vW);
            vec2 p = vW.xz;
            float wet = fbm(p * .34 + 3.);
            // ripples stretch away from the viewer, which is what draws a lamp into a long column of light
            vec2 q = mat2(.8, .6, -.6, .8) * p;
            vec2 g = vec2(fbm(p * vec2(3.1, 1.3) + 5.) - .48, fbm(q * vec2(2.7, 1.5) + 17.) - .48);
            g += .35 * vec2(fbm(q * 9.7) - .48, fbm(p * 8.9 + 40.) - .48);
            g *= mix(.03, .11, smoothstep(.35, .7, wet));
            vec3 n = normalize(vec3(g.x, 1., g.y * 2.2));
            float f = .04 + .96 * pow(1. - max(dot(n, v), 0.), 5.);
            vec3 ls = normalize(uSun - vW), lh = normalize(uHand - vW);
            vec3 c = uTint * (.35 + .5 * wet);
            c += uSunColor * uSunPower * (streak(n, v, ls, 260.) * 5. + streak(n, v, ls, 26.) * .5) * (.25 + f);
            float dh = distance(uHand, vW);
            c += vec3(1., .74, .48) * uHandPower * (streak(n, v, lh, 90.) * 1.4 + .05 / (1. + dh * dh)) * (.2 + f);
            float edge = smoothstep(70., 18., length(vW.xz));
            float a = mix(uCover, 1., smoothstep(12., 46., d)) * (.86 + .2 * wet);
            gl_FragColor = vec4(c * edge, min(a, 1.) * uOn);
          }`,
        transparent: true,
        depthWrite: true,
        toneMapped: false,
      }),
    );
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
  }
}
