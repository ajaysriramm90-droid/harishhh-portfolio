import { type IUniform, InstancedMesh, Matrix4, type MeshStandardMaterial, Vector2 } from 'three';
import type { Quality } from '../../film/quality';
import { around, band, merge, turn, type P2 } from '../aperture/geometry';
import { emitter, INK, patch, titanium } from '../materials';
import { TUNNEL } from './Tiles';

/** The solid part of the tunnel: titanium frames that whip past and catch the light of the bars. */
export class Ribs {
  readonly frames: InstancedMesh;
  readonly lights: InstancedMesh;
  private bend: IUniform<Vector2> = { value: new Vector2() };
  private eye: IUniform<number> = { value: 0 };
  private on: IUniform<number> = { value: 1 };

  constructor(q: Quality) {
    const R = TUNNEL.radius + 1.1;
    const seg = q.name === 'low' ? 60 : 96;
    const gap = 0.1;
    // six arcs per frame, separated by dark joints
    const frame = merge([
      around(6, (a, b) => turn(band(R, R + 0.75, 0.34, 0.07), { from: a, to: b, seg }), 1 - gap),
      around(6, (a, b) => turn(band(R - 0.16, R + 0.05, 0.12, 0.03), { from: a, to: b, seg }), 0.55, 0.23),
      around(36, (a, b) => turn(band(R + 0.2, R + 0.52, 0.02, 0.006).map(([r, z]) => [r, z + 0.35] as P2), { from: a, to: b, seg }), 0.35),
    ]);
    const strip = around(6, (a, b) => turn([[R + 0.02, 0.345], [R + 0.11, 0.345]], { closed: false, from: a, to: b, seg }), 0.62, 0.2);
    // strips face the camera, so flip the winding of the ring
    const count = Math.floor((TUNNEL.start - TUNNEL.end) / 9.6);
    const shift = {
      key: 'bend',
      uniforms: { uBend: this.bend, uEyeZ: this.eye },
      vertexHead: 'uniform vec2 uBend; uniform float uEyeZ;',
      position: 'float ahead = max(0., uEyeZ - (instanceMatrix * vec4(0., 0., 0., 1.)).z); transformed.xy += uBend * ahead * ahead * .0011;',
    };
    const metal = patch(titanium(q, { tone: 0.6, scale: [0.6, 1], roughness: 0.36 }), {
      ...shift,
      fragmentHead: 'uniform float uOnR;',
      uniforms: { ...shift.uniforms, uOnR: this.on },
      output: 'float fz = length(vViewPosition); outgoingLight = outgoingLight * exp(-fz * .013) * uOnR;',
    }) as MeshStandardMaterial;
    this.frames = new InstancedMesh(frame, metal, count);
    const light = emitter(INK.sodium, 5.5);
    light.uniforms.uBend = this.bend;
    light.uniforms.uEyeZ = this.eye;
    light.uniforms.uOnR = this.on;
    light.vertexShader = light.vertexShader
      .replace('varying vec3 vN, vV;', 'varying vec3 vN, vV; uniform vec2 uBend; uniform float uEyeZ;')
      .replace('p = instanceMatrix * p;', 'p = instanceMatrix * p; float ahead = max(0., uEyeZ - instanceMatrix[3].z); p.xy += uBend * ahead * ahead * .0011;');
    light.fragmentShader = light.fragmentShader
      .replace('uniform vec3 uColor;', 'uniform float uOnR; uniform vec3 uColor;')
      .replace('gl_FragColor = vec4(c * uPower, 1.);', 'gl_FragColor = vec4(c * uPower * uOnR, 1.);');
    this.lights = new InstancedMesh(strip, light, count);
    const m = new Matrix4();
    for (let i = 0; i < count; i++) {
      m.makeRotationZ(i * 0.13);
      m.setPosition(0, 0, TUNNEL.start - i * 9.6 - 4);
      this.frames.setMatrixAt(i, m);
      this.lights.setMatrixAt(i, m);
    }
    this.frames.frustumCulled = this.lights.frustumCulled = false;
  }

  update(on: number, bendX: number, bendY: number, eyeZ: number) {
    this.frames.visible = this.lights.visible = on > 0.003;
    this.on.value = on;
    this.bend.value.set(bendX, bendY);
    this.eye.value = eyeZ;
  }
}
