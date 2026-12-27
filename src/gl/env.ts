import { BackSide, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, type WebGLRenderer } from 'three';

/**
 * The studio. A procedural HDR environment: soft boxes with real falloff, two hard strips for the edges,
 * one amber side light and a small xenon kicker. Everything metallic in the film reflects this.
 */
const frag = /* glsl */ `
varying vec3 vDir;

float softbox(vec3 d, vec3 at, vec2 size, float roll, float feather){
  vec3 f = normalize(at);
  vec3 up = abs(f.y) > .95 ? vec3(0., 0., 1.) : vec3(0., 1., 0.);
  vec3 r = normalize(cross(up, f)), u = cross(f, r);
  float z = dot(d, f);
  if (z <= .02) return 0.;
  vec2 p = vec2(dot(d, r), dot(d, u)) / z;
  float c = cos(roll), s = sin(roll);
  p = mat2(c, -s, s, c) * p;
  vec2 q = abs(p) - size;
  float sd = length(max(q, 0.)) + min(max(q.x, q.y), 0.);
  // hot centre, softer toward the rim, like diffusion fabric in front of a lamp
  float body = smoothstep(feather, -feather, sd);
  float hot = 1. - .45 * smoothstep(0., 1., length(p / size) * .8);
  return body * hot;
}

void main(){
  vec3 d = normalize(vDir);
  vec3 col = mix(vec3(.010, .011, .013), vec3(.045, .048, .055), smoothstep(-.4, 1., d.y));

  vec3 white = vec3(1., .97, .93), cool = vec3(.86, .94, 1.), amber = vec3(1., .47, .13), xenon = vec3(.55, .88, 1.);

  col += cool  * 6.5 * softbox(d, vec3(.15, 1., .30),  vec2(.95, .26), .1, .12);
  col += white * 1.5 * softbox(d, vec3(-.55, .50, 1.), vec2(.55, .15), -.22, .16);
  col += white * .16 * softbox(d, vec3(.5, -.1, 1.),   vec2(.9, .5), .2, .5);
  col += white * 20. * softbox(d, vec3(-1., .18, .22), vec2(.045, .95), .04, .03);
  col += amber * 17. * softbox(d, vec3(1., .05, -.12), vec2(.06, .8), -.06, .04);
  col += amber * 6.  * softbox(d, vec3(.75, .5, -.75), vec2(.5, .05), .5, .05);
  col += white * 13. * softbox(d, vec3(0., .42, -1.),  vec2(1.2, .035), 0., .03);
  col += xenon * 12. * softbox(d, vec3(-.62, -.3, -.8), vec2(.1, .16), .3, .05);
  col += amber * .16 * exp(-abs(d.y + .02) * 14.);
  col *= mix(.35, 1., smoothstep(-.75, -.05, d.y));
  gl_FragColor = vec4(col, 1.);
}`;

export function studioEnvironment(renderer: WebGLRenderer) {
  const scene = new Scene();
  const dome = new Mesh(
    new SphereGeometry(10, 48, 32),
    new ShaderMaterial({
      side: BackSide,
      depthWrite: false,
      toneMapped: false,
      vertexShader: 'varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: frag,
    }),
  );
  scene.add(dome);
  const pmrem = new PMREMGenerator(renderer);
  const target = pmrem.fromScene(scene, 0, 0.1, 40, { size: 256 });
  dome.geometry.dispose();
  dome.material.dispose();
  pmrem.dispose();
  return target.texture;
}
