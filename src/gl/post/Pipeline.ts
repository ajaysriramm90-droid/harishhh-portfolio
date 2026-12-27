import {
  BufferGeometry, Color, DepthTexture, FloatType, GLSL3, HalfFloatType, LinearFilter, Matrix4, Mesh, NearestFilter,
  NoBlending, OrthographicCamera, type PerspectiveCamera, RawShaderMaterial, RGBAFormat, type Scene, type Texture,
  Vector2, Vector3, WebGLRenderTarget, type WebGLRenderer, BufferAttribute,
} from 'three';
import type { Quality } from '../../film/quality';
import { FULLSCREEN, HASH } from '../shader/chunks';
import { noiseVolume } from '../textures';

/** A light that also lights the haze around it. */
export interface Lamp {
  pos: Vector3;
  color: Color;
  power: number;
}

export interface Lens {
  focus: number;
  bokeh: number;
  /** Radial speed blur, 0 to 1. */
  blur: number;
  aberration: number;
  bloom: number;
  shafts: number;
  /** World position the shafts stream from. */
  shaftFrom: Vector3;
  fog: number;
  exposure: number;
  vignette: number;
  grain: number;
  /** 0 is black, 1 is the picture. */
  fade: number;
}

const HEAD = /* glsl */ `
precision highp float;
precision highp sampler3D;
in vec2 vUv;
out vec4 o;
// limits brightness without shifting the hue
vec3 cap(vec3 c, float m){ if (any(isnan(c)) || any(isinf(c))) return vec3(0.); c = max(c, 0.); return c * min(1., m / max(max(c.r, max(c.g, c.b)), 1e-4)); }
${HASH}`;

const PREFILTER = /* glsl */ `${HEAD}
uniform sampler2D tColor;
uniform highp sampler2D tDepth;
uniform vec2 uPx;
uniform vec2 uClip;
uniform float uFocus, uBokeh;
float viewZ(float d){ float z = d * 2. - 1.; return 2. * uClip.x * uClip.y / (uClip.y + uClip.x - z * (uClip.y - uClip.x)); }
void main(){
  vec3 s = vec3(0.); float w = 0.;
  for (int i = 0; i < 4; i++){
    vec2 off = vec2(float(i & 1) * 2. - 1., float(i >> 1) * 2. - 1.) * .5;
    vec3 c = cap(texture(tColor, vUv + off * uPx).rgb, 48.);
    float k = 1. / (1. + max(c.r, max(c.g, c.b)));   // keeps single hot pixels from flickering
    s += c * k; w += k;
  }
  float z = viewZ(texture(tDepth, vUv).r);
  o = vec4(s / w, clamp(uBokeh * (z - uFocus) / z, -1., 1.));
}`;

/** Golden-angle gather. Sharp foregrounds stay sharp, blurred foregrounds bleed outward as they should. */
const BOKEH = /* glsl */ `${HEAD}
uniform sampler2D tHalf;
uniform vec2 uPx;
uniform float uRadius;
void main(){
  vec4 c = texture(tHalf, vUv);
  float mine = abs(c.a) * uRadius;
  vec3 acc = c.rgb; float total = 1., near = 0.;
  float a0 = ign(gl_FragCoord.xy) * 6.2831;
  for (int i = 0; i < TAPS; i++){
    float r = sqrt((float(i) + .5) / float(TAPS)) * uRadius;
    float a = a0 + float(i) * 2.39996323;
    vec4 s = texture(tHalf, vUv + vec2(cos(a), sin(a)) * r * uPx);
    float size = abs(s.a) * uRadius;
    if (s.a > c.a) size = min(size, mine * 2.);
    float m = smoothstep(r - 1., r + 1., size);
    acc += mix(acc / total, s.rgb, m);
    total += 1.;
    near += m * step(s.a, -.02);
  }
  o = vec4(acc / total, max(abs(c.a), min(1., near / float(TAPS) * 2.2)));
}`;

const DOWN = /* glsl */ `${HEAD}
uniform sampler2D tMap;
uniform vec2 uPx;
uniform float uCut;
void main(){
  vec2 p = uPx;
  vec3 a = texture(tMap, vUv + p * vec2(-2., 2.)).rgb, b = texture(tMap, vUv + p * vec2(0., 2.)).rgb, c = texture(tMap, vUv + p * vec2(2., 2.)).rgb;
  vec3 d = texture(tMap, vUv + p * vec2(-2., 0.)).rgb, e = texture(tMap, vUv).rgb, f = texture(tMap, vUv + p * vec2(2., 0.)).rgb;
  vec3 g = texture(tMap, vUv + p * vec2(-2., -2.)).rgb, h = texture(tMap, vUv + p * vec2(0., -2.)).rgb, i = texture(tMap, vUv + p * vec2(2., -2.)).rgb;
  vec3 j = texture(tMap, vUv + p * vec2(-1., 1.)).rgb, k = texture(tMap, vUv + p * vec2(1., 1.)).rgb;
  vec3 l = texture(tMap, vUv + p * vec2(-1., -1.)).rgb, m = texture(tMap, vUv + p * vec2(1., -1.)).rgb;
  vec3 col = e * .125 + (a + c + g + i) * .03125 + (b + d + f + h) * .0625 + (j + k + l + m) * .125;
  if (uCut > 0.){
    float lum = max(col.r, max(col.g, col.b));
    float soft = clamp(lum - uCut * .5, 0., uCut); soft = soft * soft / (2. * uCut + 1e-4);
    col *= max(soft, lum - uCut) / max(lum, 1e-4);
  }
  o = vec4(col, 1.);
}`;

const UP = /* glsl */ `${HEAD}
uniform sampler2D tMap, tAdd;
uniform vec2 uPx;
uniform float uSpread;
void main(){
  vec2 p = uPx;
  vec3 s = texture(tMap, vUv).rgb * 4.;
  s += (texture(tMap, vUv + p * vec2(-1., 0.)).rgb + texture(tMap, vUv + p * vec2(1., 0.)).rgb + texture(tMap, vUv + p * vec2(0., 1.)).rgb + texture(tMap, vUv + p * vec2(0., -1.)).rgb) * 2.;
  s += texture(tMap, vUv + p * vec2(-1., -1.)).rgb + texture(tMap, vUv + p * vec2(1., -1.)).rgb + texture(tMap, vUv + p * vec2(-1., 1.)).rgb + texture(tMap, vUv + p * vec2(1., 1.)).rgb;
  o = vec4(texture(tAdd, vUv).rgb + s / 16. * uSpread, 1.);
}`;

/**
 * Haze lit by lamps. The falloff of a point light along a view ray has a closed form, so the halo is exact;
 * the samples are spent only on the drifting density, placed where the lamp matters most.
 */
const FOG = /* glsl */ `${HEAD}
uniform highp sampler2D tDepth;
uniform sampler3D tNoise;
uniform mat4 uInvVP;
uniform vec3 uEye;
uniform vec3 uLamp[3];
uniform vec3 uLampColor[3];
uniform float uDensity, uTime;
void main(){
  float dep = texture(tDepth, vUv).r;
  vec4 h = uInvVP * vec4(vUv * 2. - 1., dep * 2. - 1., 1.);
  vec3 ray = h.xyz / h.w - uEye;
  float T = min(length(ray), 160.);
  ray = normalize(ray);
  float jit = ign(gl_FragCoord.xy);
  vec3 glow = vec3(0.);
  for (int l = 0; l < 3; l++){
    float power = max(uLampColor[l].r, max(uLampColor[l].g, uLampColor[l].b));
    if (power < .001) continue;
    vec3 v = uLamp[l] - uEye;
    float b = dot(v, ray);
    float hh = sqrt(max(dot(v, v) - b * b, .02) + .12);
    float ta = atan(-b / hh), tb = atan((T - b) / hh);
    float whole = (tb - ta) / hh;
    float n = 0.;
    for (int i = 0; i < STEPS; i++){
      float t = b + hh * tan(mix(ta, tb, (float(i) + jit) / float(STEPS)));
      vec3 p = uEye + ray * t;
      float d = texture(tNoise, p * .045 + uTime * vec3(.006, -.011, .004)).r;
      d = mix(d, texture(tNoise, p * .13 - uTime * vec3(.012, .009, 0.)).r, .35);
      n += .25 + 1.6 * d * d;
    }
    glow += uLampColor[l] * whole * n / float(STEPS);
  }
  float veil = 1. - exp(-T * uDensity * .16);
  o = vec4(glow * uDensity + vec3(.010, .0108, .0125) * veil, 1. - veil * .92);
}`;

const SHAFTS = /* glsl */ `${HEAD}
uniform sampler2D tBright, tFog;
uniform vec2 uAt;
void main(){
  vec2 d = uAt - vUv;
  float j = ign(gl_FragCoord.xy);
  vec3 acc = vec3(0.); float w = 1., tw = 0.;
  for (int i = 0; i < SAMPLES; i++){
    vec2 uv = vUv + d * (float(i) + j) / float(SAMPLES) * .92;
    vec2 e = smoothstep(vec2(0.), vec2(.04), uv) * smoothstep(vec2(0.), vec2(.04), 1. - uv);
    acc += (cap(texture(tBright, uv).rgb, 7.) + texture(tFog, uv).rgb * .55) * w * e.x * e.y;
    tw += w; w *= .965;
  }
  o = vec4(acc / tw, 1.);
}`;

const COMPOSITE = /* glsl */ `${HEAD}
uniform sampler2D tColor, tDof, tBloom, tFog, tShaft;
uniform vec2 uAt, uRes, uHazePx;
uniform float uDofOn, uBlur, uAberration, uBloom, uShaft, uExposure, uVignette, uGrain, uFade, uTime;

const mat3 IN = mat3(.59719, .07600, .02840, .35458, .90834, .13383, .04823, .01566, .83777);
const mat3 OUT = mat3(1.60475, -.10208, -.00327, -.53108, 1.10813, -.07276, -.07367, -.00605, 1.07602);
// the haze is drawn small with a dithered pattern; four taps average that pattern away
vec4 haze(sampler2D t, vec2 uv){
  vec2 o = uHazePx;
  return (texture(t, uv + o) + texture(t, uv - o) + texture(t, uv + vec2(o.x, -o.y)) + texture(t, uv + vec2(-o.x, o.y))) * .25;
}
vec3 aces(vec3 v){
  v = IN * v;
  vec3 a = v * (v + .0245786) - .000090537, b = v * (.983729 * v + .4329510) + .238081;
  return clamp(OUT * (a / b), 0., 1.);
}

void main(){
  vec2 uv = vUv;
  vec2 dir = uv - uAt;
  float r2 = dot(dir * vec2(uRes.x / uRes.y, 1.), dir * vec2(uRes.x / uRes.y, 1.));
  vec3 col;

  float amount = uBlur * smoothstep(.0, .35, r2) * .34;
  float split = uAberration * r2 + uBlur * .012 * r2;
  if (amount + split > .0004){
    // One loop does both: samples run outward along the direction of travel, and each one carries a wavelength.
    float j = ign(gl_FragCoord.xy + fract(uTime) * 61.);
    vec3 acc = vec3(0.), tw = vec3(0.);
    for (int i = 0; i < SAMPLES; i++){
      float t = (float(i) + j) / float(SAMPLES);
      vec3 w = clamp(1.6 - abs(t - vec3(.12, .5, .88)) * 3.2, 0., 1.) + .02;
      acc += cap(texture(tColor, uv - dir * (t * amount + (t - .5) * split)).rgb, 40.) * w;
      tw += w;
    }
    col = acc / tw;
  } else {
    col = cap(texture(tColor, uv).rgb, 200.);
  }
  if (uDofOn > .5){
    vec4 b = texture(tDof, uv);
    col = mix(col, b.rgb, smoothstep(.04, .2, b.a) * (1. - smoothstep(.0, .06, amount)));
  }
  vec4 f = haze(tFog, uv);
  col = col * f.a + f.rgb;
  col += texture(tBloom, uv).rgb * uBloom;
  if (uShaft > .002) col += haze(tShaft, uv).rgb * uShaft;

  col *= uExposure;
  float v = length((vUv - .5) * vec2(mix(1., uRes.x / uRes.y, .55), 1.));
  col *= mix(1., smoothstep(1.02, .22, v), uVignette);
  col = aces(col);

  // grade: shadows sit on graphite, highlights stay warm
  float l = dot(col, vec3(.2126, .7152, .0722));
  col = mix(vec3(l), col, 1.06);
  col += vec3(.0045, .005, .0062) * (1. - smoothstep(0., .25, l));
  col = mix(col * 12.92, 1.055 * pow(max(col, 0.), vec3(1. / 2.4)) - .055, step(.0031308, col));

  float g = hash12(gl_FragCoord.xy + fract(uTime * 7.13) * 911.) + hash12(gl_FragCoord.xy * 1.7 + fract(uTime * 3.7) * 517.) - 1.;
  col += g * uGrain * (1. - l * .7);
  o = vec4(col * uFade, 1.);
}`;

type Uniforms = Record<string, { value: unknown }>;

export class Pipeline {
  readonly main: WebGLRenderTarget;
  private half: WebGLRenderTarget;
  private bokeh: WebGLRenderTarget;
  private fog: WebGLRenderTarget;
  private shaft: WebGLRenderTarget;
  private down: WebGLRenderTarget[] = [];
  private up: WebGLRenderTarget[] = [];
  private cam = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private quad: Mesh<BufferGeometry, RawShaderMaterial>;
  private m: Record<'pre' | 'bokeh' | 'down' | 'up' | 'fog' | 'shaft' | 'out', RawShaderMaterial>;
  private w = 1;
  private h = 1;
  private inv = new Matrix4();
  private v = new Vector3();
  dof: boolean;

  constructor(
    private renderer: WebGLRenderer,
    q: Quality,
  ) {
    this.dof = q.dof;
    const depth = new DepthTexture(1, 1);
    depth.type = FloatType;
    depth.minFilter = depth.magFilter = NearestFilter;
    this.main = new WebGLRenderTarget(1, 1, {
      type: HalfFloatType, format: RGBAFormat, samples: q.msaa, depthTexture: depth, stencilBuffer: false,
      minFilter: LinearFilter, magFilter: LinearFilter,
    });
    const rt = () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, format: RGBAFormat, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter });
    this.half = rt();
    this.bokeh = rt();
    this.fog = rt();
    this.shaft = rt();
    for (let i = 0; i < q.bloomLevels; i++) this.down.push(rt()), this.up.push(rt());

    const mat = (fragmentShader: string, uniforms: Uniforms, defines: Record<string, number> = {}) =>
      new RawShaderMaterial({ glslVersion: GLSL3, vertexShader: FULLSCREEN, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, blending: NoBlending });
    const px = () => ({ value: new Vector2() });
    this.m = {
      pre: mat(PREFILTER, { tColor: { value: null }, tDepth: { value: null }, uPx: px(), uClip: px(), uFocus: { value: 10 }, uBokeh: { value: 0 } }),
      bokeh: mat(BOKEH, { tHalf: { value: null }, uPx: px(), uRadius: { value: 8 } }, { TAPS: q.name === 'high' ? 58 : 34 }),
      down: mat(DOWN, { tMap: { value: null }, uPx: px(), uCut: { value: 0 } }),
      up: mat(UP, { tMap: { value: null }, tAdd: { value: null }, uPx: px(), uSpread: { value: 0.86 } }),
      fog: mat(FOG, {
        tDepth: { value: null }, tNoise: { value: noiseVolume() }, uInvVP: { value: this.inv }, uEye: { value: new Vector3() },
        uLamp: { value: [new Vector3(), new Vector3(), new Vector3()] }, uLampColor: { value: [new Vector3(), new Vector3(), new Vector3()] },
        uDensity: { value: 0 }, uTime: { value: 0 },
      }, { STEPS: q.fogSteps }),
      shaft: mat(SHAFTS, { tBright: { value: null }, tFog: { value: null }, uAt: px() }, { SAMPLES: q.shaftSamples }),
      out: mat(COMPOSITE, {
        tColor: { value: null }, tDof: { value: null }, tBloom: { value: null }, tFog: { value: null }, tShaft: { value: null },
        uAt: px(), uRes: px(), uHazePx: px(), uDofOn: { value: 0 }, uBlur: { value: 0 }, uAberration: { value: 0 }, uBloom: { value: 1 }, uShaft: { value: 0 },
        uExposure: { value: 1 }, uVignette: { value: 1 }, uGrain: { value: 0.03 }, uFade: { value: 1 }, uTime: { value: 0 },
      }, { SAMPLES: q.blurSamples }),
    };
    const tri = new BufferGeometry();
    tri.setAttribute('position', new BufferAttribute(new Float32Array(9), 3));
    this.quad = new Mesh(tri, this.m.pre);
    this.quad.frustumCulled = false;
  }

  setSize(w: number, h: number) {
    w = Math.max(2, Math.floor(w));
    h = Math.max(2, Math.floor(h));
    if (w === this.w && h === this.h) return;
    this.w = w;
    this.h = h;
    this.main.setSize(w, h);
    const at = (k: number): [number, number] => [Math.max(1, Math.round(w / k)), Math.max(1, Math.round(h / k))];
    this.half.setSize(...at(2));
    this.bokeh.setSize(...at(2));
    this.fog.setSize(...at(4));
    this.shaft.setSize(...at(4));
    this.down.forEach((t, i) => t.setSize(...at(4 << i)));
    this.up.forEach((t, i) => t.setSize(...at(4 << i)));
  }

  private pass(material: RawShaderMaterial, target: WebGLRenderTarget | null) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.quad as unknown as Scene, this.cam);
  }

  render(scene: Scene, camera: PerspectiveCamera, lens: Lens, lamps: Lamp[], time: number) {
    const { renderer: r, m } = this;
    const u = (k: keyof typeof m) => m[k].uniforms;
    const auto = r.autoClear;
    r.autoClear = false;

    r.setRenderTarget(this.main);
    r.clear(true, true, false);
    r.render(scene, camera);

    const useDof = this.dof && lens.bokeh > 0.01;
    u('pre').tColor.value = this.main.texture;
    u('pre').tDepth.value = this.main.depthTexture;
    u('pre').uPx.value.set(1 / this.w, 1 / this.h);
    u('pre').uClip.value.set(camera.near, camera.far);
    u('pre').uFocus.value = lens.focus;
    u('pre').uBokeh.value = useDof ? lens.bokeh : 0;
    this.pass(m.pre, this.half);

    let source: Texture = this.half.texture;
    if (useDof) {
      u('bokeh').tHalf.value = this.half.texture;
      u('bokeh').uPx.value.set(1 / this.half.width, 1 / this.half.height);
      u('bokeh').uRadius.value = Math.min(this.half.height, this.half.width * 1.2) * 0.026;
      this.pass(m.bokeh, this.bokeh);
      source = this.bokeh.texture;
    }

    // bloom: down the chain, then back up
    let prev = source, pw = this.half.width, ph = this.half.height;
    this.down.forEach((t, i) => {
      u('down').tMap.value = prev;
      u('down').uPx.value.set(1 / pw, 1 / ph);
      u('down').uCut.value = i === 0 ? 0.9 : 0;
      this.pass(m.down, t);
      prev = t.texture;
      pw = t.width;
      ph = t.height;
    });
    const last = this.down.length - 1;
    let below = this.down[last];
    for (let i = last - 1; i >= 0; i--) {
      u('up').tMap.value = below.texture;
      u('up').tAdd.value = this.down[i].texture;
      u('up').uPx.value.set(1 / below.width, 1 / below.height);
      this.pass(m.up, this.up[i]);
      below = this.up[i];
    }

    this.inv.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse).invert();
    u('fog').tDepth.value = this.main.depthTexture;
    u('fog').uEye.value.setFromMatrixPosition(camera.matrixWorld);
    u('fog').uDensity.value = lens.fog;
    u('fog').uTime.value = time;
    for (let i = 0; i < 3; i++) {
      const l = lamps[i];
      (u('fog').uLampColor.value as Vector3[])[i].set(0, 0, 0);
      if (!l || l.power <= 0) continue;
      (u('fog').uLamp.value as Vector3[])[i].copy(l.pos);
      (u('fog').uLampColor.value as Vector3[])[i].set(l.color.r, l.color.g, l.color.b).multiplyScalar(l.power);
    }
    this.pass(m.fog, this.fog);

    // where the light source sits on screen, faded out as it leaves the frame or passes behind
    this.v.copy(lens.shaftFrom).applyMatrix4(camera.matrixWorldInverse);
    const behind = this.v.z > -0.2;
    this.v.applyMatrix4(camera.projectionMatrix);
    const sx = this.v.x * 0.5 + 0.5, sy = this.v.y * 0.5 + 0.5;
    const off = Math.max(Math.abs(this.v.x), Math.abs(this.v.y));
    const shaftPower = behind ? 0 : lens.shafts * Math.max(0, Math.min(1, (2.1 - off) / 1.1));
    if (shaftPower > 0.002) {
      u('shaft').tBright.value = this.down[0].texture;
      u('shaft').tFog.value = this.fog.texture;
      u('shaft').uAt.value.set(sx, sy);
      this.pass(m.shaft, this.shaft);
    }

    const o = u('out');
    o.tColor.value = this.main.texture;
    o.tDof.value = this.bokeh.texture;
    o.tBloom.value = below.texture;
    o.tFog.value = this.fog.texture;
    o.tShaft.value = this.shaft.texture;
    o.uAt.value.set(0.5 + camera.projectionMatrix.elements[8] * -0.5, 0.5 + camera.projectionMatrix.elements[9] * -0.5);
    o.uRes.value.set(this.w, this.h);
    o.uHazePx.value.set(0.85 / this.fog.width, 0.85 / this.fog.height);
    o.uDofOn.value = useDof ? 1 : 0;
    o.uBlur.value = lens.blur;
    o.uAberration.value = lens.aberration;
    o.uBloom.value = lens.bloom;
    o.uShaft.value = shaftPower;
    o.uExposure.value = lens.exposure;
    o.uVignette.value = lens.vignette;
    o.uGrain.value = lens.grain;
    o.uFade.value = lens.fade;
    o.uTime.value = time;
    this.pass(m.out, null);
    r.autoClear = auto;
  }

  dispose() {
    this.main.depthTexture?.dispose();
    for (const t of [this.main, this.half, this.bokeh, this.fog, this.shaft, ...this.down, ...this.up]) t.dispose();
    Object.values(this.m).forEach((x) => x.dispose());
    this.quad.geometry.dispose();
  }
}
