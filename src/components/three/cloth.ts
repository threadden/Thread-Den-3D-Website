import * as THREE from "three";

/** How far the hem trails behind the shoulders. Written by the scene, read by the shader. */
export type Swing = { twist: number; x: number; z: number };
export const still = (): Swing => ({ twist: 0, x: 0, z: 0 });

/** Follows a moving value like a weight on a spring, so cloth overshoots and settles. */
export class Trail {
  private p: number | null = null;
  private v = 0;
  constructor(private stiff = 62, private loose = 6.4) {}
  /** Returns the distance between the trailing hem and the thing it hangs from. */
  step(to: number, dt: number, max: number) {
    if (this.p === null || Math.abs(to - this.p) > 6) { this.p = to; this.v = 0; }
    const n = Math.max(1, Math.ceil(dt / 0.012)), h = dt / n;
    for (let i = 0; i < n; i++) { this.v += (this.stiff * (to - this.p) - this.loose * this.v) * h; this.p += this.v * h; }
    const lag = this.p - to;
    return max * Math.tanh(lag / max);
  }
  reset() { this.p = null; }
}

/** Light shared by every scene: a window whose sun slides across the wall as you scroll. x, y = position, z = strength. */
export const sun = { uSun: { value: new THREE.Vector3(0, 0, 1) } };
/** Unit vector the sunlight travels along. Matches the key light in studio.tsx. */
export const RAY = new THREE.Vector3(2.2, -2.4, -3.6).normalize();
export const WALL_Z = -0.26;

export const WINDOW_GLSL = /* glsl */ `
  uniform vec3 uSun;
  float pane(float v, float a, float b, float s){ return smoothstep(a-s, a+s, v)*(1.-smoothstep(b-s, b+s, v)); }
  /* 0 in shade, 1 in sun. Points in front of the wall are followed along the ray to where their light would land. */
  float windowLight(vec3 w){
    vec2 q = w.xy + vec2(${(RAY.x / -RAY.z).toFixed(4)}, ${(RAY.y / -RAY.z).toFixed(4)})*(w.z - (${WALL_Z.toFixed(2)})) - uSun.xy;
    q.x += q.y*.42; q.y += q.x*.10;
    float s = .035;
    float c = pane(q.x,-1.02,-.38,s)+pane(q.x,-.32,.32,s)+pane(q.x,.38,1.02,s);
    float r = pane(q.y,-.92,-.03,s)+pane(q.y,.03,.92,s);
    return clamp(c*r, 0., 1.);
  }`;

/** Adds hem trail and a breath of air to any material's vertices. `node` undoes glTF quantisation so sizes are in metres. */
export type ClothUniforms = { uSwing: { value: THREE.Vector4 }; uNode: { value: THREE.Vector4 } };
export function clothVertex(s: { vertexShader: string; uniforms: Record<string, THREE.IUniform> }, u: ClothUniforms, normals: boolean) {
  Object.assign(s.uniforms, u);
  s.vertexShader = s.vertexShader.replace("#include <common>", `#include <common>
    uniform vec4 uSwing; uniform vec4 uNode;
    vec3 gMetre(vec3 p){ return p*uNode.w+uNode.xyz; }
    float gDepth(float y){ float d = clamp(-y/.74, 0., 1.15); return d*d; }`);
  if (normals) s.vertexShader = s.vertexShader.replace("#include <beginnormal_vertex>", `#include <beginnormal_vertex>
    { float a = uSwing.x*gDepth(gMetre(position).y), c = cos(a), n = sin(a); objectNormal.xz = mat2(c,-n,n,c)*objectNormal.xz; }`);
  s.vertexShader = s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
    { vec3 m = gMetre(transformed); float d = gDepth(m.y), a = uSwing.x*d, c = cos(a), n = sin(a);
      m.xz = mat2(c,-n,n,c)*m.xz; m.xz += uSwing.yz*d;
      float air = sin(m.x*8.+m.y*5.+uSwing.w*1.35)*.0045+sin(m.x*3.-uSwing.w*.8)*.004; m.z += air*d;
      transformed = (m-uNode.xyz)/uNode.w; }`);
}

/** Tone curve that rolls bright cotton off gently and keeps its colour, instead of clipping to yellow. */
let toned = false;
export function useTone(gl: THREE.WebGLRenderer, exposure = 1) {
  if (!toned) {
    toned = true;
    THREE.ShaderChunk.tonemapping_pars_fragment = THREE.ShaderChunk.tonemapping_pars_fragment.replace(/vec3 CustomToneMapping\( vec3 color \) \{ return color; \}/, `
      vec3 CustomToneMapping( vec3 color ) { color *= toneMappingExposure; float m = max(color.r, max(color.g, color.b)); const float a = .55; float t = m > a ? a+(1.-a)*(1.-exp(-(m-a)/(1.-a)*.9)) : m; return color*(t/max(m, 1e-5)); }`);
  }
  gl.toneMapping = THREE.CustomToneMapping;
  gl.toneMappingExposure = exposure;
}
