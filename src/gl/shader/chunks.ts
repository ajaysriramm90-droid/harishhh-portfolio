/** Shared GLSL. */
export const FULLSCREEN = /* glsl */ `
out vec2 vUv;
void main(){
  vec2 p = vec2(gl_VertexID == 1 ? 3. : -1., gl_VertexID == 2 ? 3. : -1.);
  vUv = p * .5 + .5;
  gl_Position = vec4(p, 0., 1.);
}`;

export const HASH = /* glsl */ `
float hash11(float p){ p = fract(p * .1031); p *= p + 33.33; p *= p + p; return fract(p); }
float hash12(vec2 p){ vec3 q = fract(vec3(p.xyx) * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
vec3 hash31(float p){ vec3 q = fract(vec3(p) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xxy + q.yzz) * q.zyx); }
vec2 hash21(float p){ vec3 q = fract(vec3(p) * vec3(.1031, .1030, .0973)); q += dot(q, q.yzx + 33.33); return fract((q.xx + q.yz) * q.zy); }
float ign(vec2 p){ return fract(52.9829189 * fract(dot(p, vec2(.06711056, .00583715)))); }
`;

export const NOISE = /* glsl */ `
float vnoise(vec2 p){
  vec2 i = floor(p), f = fract(p); f = f*f*f*(f*(f*6.-15.)+10.);
  return mix(mix(hash12(i), hash12(i+vec2(1,0)), f.x), mix(hash12(i+vec2(0,1)), hash12(i+vec2(1,1)), f.x), f.y);
}
float fbm(vec2 p){ float a = .5, s = 0.; for(int i=0;i<5;i++){ s += a*vnoise(p); p = mat2(1.6,1.2,-1.2,1.6)*p; a *= .5; } return s; }
`;

/** Divergence-free swirl, cheap enough to run per particle. */
export const CURL = /* glsl */ `
vec3 swirl(vec3 p){
  vec3 q = p;
  vec3 a = sin(q.yzx * 1.7 + vec3(0., 2.1, 4.2)) + cos(q.zxy * 1.3 + vec3(1.3, 3.7, .4));
  q += a * .35;
  return cos(q.yzx * 1.9 + a.zxy) * sin(q.zxy * 1.5 - a.yzx);
}`;
