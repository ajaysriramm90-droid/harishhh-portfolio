import {
  AdditiveBlending, Color, type IUniform, type Material, MeshPhysicalMaterial, MeshStandardMaterial, ShaderMaterial, Vector2,
} from 'three';
import type { Quality } from '../film/quality';
import { brushedMetal, noiseVolume } from './textures';

/** The palette. One signal colour, one glow that is used sparingly. */
export const INK = {
  graphite: new Color('#08090b'),
  bone: new Color('#dcd8d0'),
  /** Sodium light: the signal. */
  sodium: new Color('#ff8a1f'),
  /** Xenon light: the rare one. */
  xenon: new Color('#bfeeff'),
};

export interface Patch {
  key: string;
  uniforms?: Record<string, IUniform>;
  vertexHead?: string;
  /** Runs where `objectNormal` can be changed. `position` is still untouched. */
  normal?: string;
  /** Runs where `transformed` can be changed. */
  position?: string;
  fragmentHead?: string;
  fragmentStart?: string;
  color?: string;
  emissive?: string;
  /** Runs once `outgoingLight` is final. */
  output?: string;
}

/** Adds code to a built-in material without forking three's shaders. */
export function patch<T extends Material>(material: T, p: Patch): T {
  const before = material.onBeforeCompile;
  const beforeKey = material.customProgramCacheKey?.bind(material);
  material.onBeforeCompile = (s, r) => {
    before?.call(material, s, r);
    Object.assign(s.uniforms, p.uniforms);
    if (p.vertexHead) s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${p.vertexHead}`);
    if (p.normal) s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\n${p.normal}`);
    if (p.position) s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n${p.position}`);
    if (p.fragmentHead) s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${p.fragmentHead}`);
    if (p.fragmentStart) s.fragmentShader = s.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\n${p.fragmentStart}`);
    if (p.color) s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', `#include <color_fragment>\n${p.color}`);
    if (p.output) s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', `${p.output}\n#include <opaque_fragment>`);
    if (p.emissive) s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${p.emissive}`);
  };
  material.customProgramCacheKey = () => `${beforeKey ? beforeKey() : ''}|${p.key}`;
  return material;
}

/** Shared by every solid part of the object: burns it in from particles, and back out again. */
export function dissolve<T extends Material>(material: T, reveal: IUniform<number>): T {
  return patch(material, {
    key: 'dissolve',
    uniforms: { uReveal: reveal, uGrain3: { value: noiseVolume() } },
    vertexHead: 'varying vec3 vLocal;',
    position: `
      vLocal = transformed;
      #ifdef USE_INSTANCING
        vLocal = (instanceMatrix * vec4(transformed, 1.)).xyz;
      #endif`,
    fragmentHead: 'varying vec3 vLocal; uniform float uReveal; uniform sampler3D uGrain3; float burn = 9.;',
    fragmentStart: `
      if (uReveal < .999) {
        float dn = texture(uGrain3, vLocal * .19).r * .62 + texture(uGrain3, vLocal * .83).r * .38;
        burn = uReveal * 1.12 - dn;
        if (burn < 0.) discard;
      }`,
    emissive: 'totalEmissiveRadiance += vec3(1., .42, .09) * 10. * smoothstep(.055, 0., burn);',
  });
}

interface MetalOptions {
  tone?: number;
  tint?: [number, number, number];
  roughness?: number;
  /** Direction of the brushing in UV space. true: scratches along U. */
  brushed?: boolean;
  scale?: [number, number];
  bump?: number;
}

/** Brushed titanium: warm grey metal, anisotropic highlight stretched across the scratches. */
export function titanium(q: Quality, o: MetalOptions = {}) {
  const { tone = 1, tint = [0.54, 0.5, 0.455], roughness = 0.34, brushed = true, scale = [1, 1], bump = 0.28 } = o;
  const color = new Color().setRGB(tint[0] * tone, tint[1] * tone, tint[2] * tone);
  const maps = brushedMetal();
  const normalMap = maps.normal.clone();
  const roughnessMap = maps.rough.clone();
  for (const t of [normalMap, roughnessMap]) {
    t.repeat.set(scale[0], scale[1]);
    t.needsUpdate = true;
  }
  const common = {
    color, metalness: 1, roughness, envMapIntensity: 1,
    ...(brushed ? { normalMap, normalScale: new Vector2(bump * 0.4, bump), roughnessMap } : {}),
  };
  const metal = q.name === 'low' ? new MeshStandardMaterial(common) : new MeshPhysicalMaterial({ ...common, anisotropy: brushed ? 0.78 : 0, anisotropyRotation: Math.PI / 2 });
  // Slivers seen edge-on have no usable tangent. Give them a dark value instead of a dead pixel.
  return patch(metal, { key: 'metal', output: 'if (any(isnan(outgoingLight)) || any(isinf(outgoingLight))) outgoingLight = vec3(.015); outgoingLight *= min(1., 24. / max(max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)), 1e-3));' });
}

/** Anodised, near-black metal for the parts that should recede. */
export function anodised(q: Quality, tone = 0.055, roughness = 0.42) {
  return titanium(q, { tint: [1, 1.03, 1.1], tone, roughness, bump: 0.12 });
}

/** Optical thickness of the lens coating in nanometres. At this value the film reinforces sodium light and nothing violet. */
const COATING = 450;

/** Coated optical glass. The interference in the film is what turns a white lamp amber in the reflection. */
export function opticalGlass(q: Quality, thickness = 0.6) {
  if (!q.transmission) {
    // Phones: no refraction pass. Black glass that only adds its reflections reads as perfectly clear.
    return new MeshPhysicalMaterial({
      color: '#000000', metalness: 0, roughness: 0.03, transparent: true, blending: AdditiveBlending, envMapIntensity: 0.75,
      specularIntensity: 1, ior: 1.6, depthWrite: false,
      iridescence: 0.9, iridescenceIOR: 1.7, iridescenceThicknessMinimum: 180, iridescenceThicknessMaximum: COATING / 1.7,
    });
  }
  return new MeshPhysicalMaterial({
    color: '#ffffff', metalness: 0, roughness: 0.015, transmission: 1, thickness, ior: 1.52, dispersion: 4,
    attenuationColor: new Color('#ffd9a8'), attenuationDistance: 6, envMapIntensity: 1.25, specularIntensity: 1,
    iridescence: 0.75, iridescenceIOR: 1.8, iridescenceThicknessMinimum: 190, iridescenceThicknessMaximum: COATING / 1.8,
  });
}

/** A light source you can look at. Values above one feed the bloom. */
export function emitter(color: Color, power: number, extra: { transparent?: boolean } = {}) {
  return new ShaderMaterial({
    uniforms: { uColor: { value: color.clone() }, uPower: { value: power } },
    vertexShader: /* glsl */ `
      varying vec3 vN, vV;
      varying vec3 vTone;
      void main(){
        vec4 p = vec4(position, 1.); vec3 n = normal; vTone = vec3(1.);
        #ifdef USE_INSTANCING
          p = instanceMatrix * p; n = mat3(instanceMatrix) * n;
        #endif
        #ifdef USE_INSTANCING_COLOR
          vTone = instanceColor;
        #endif
        vec4 mv = modelViewMatrix * p;
        vN = normalize(normalMatrix * n); vV = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor; uniform float uPower;
      varying vec3 vN, vV; varying vec3 vTone;
      void main(){
        float f = abs(dot(normalize(vN), normalize(vV)));
        vec3 c = uColor * vTone * (.55 + .45 * f);
        c += vec3(1., .82, .6) * pow(f, 4.) * .35 * max(vTone.r, max(vTone.g, vTone.b));
        gl_FragColor = vec4(c * uPower, 1.);
      }`,
    toneMapped: false,
    ...extra,
  });
}
