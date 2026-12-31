import * as THREE from "three";
import { clothVertex, sun, WINDOW_GLSL, type ClothUniforms } from "./cloth";

export type PrintSpec = { url: string; w: number; x: number; y: number } | null;
const blank = new THREE.Vector4(0, 9, 1, 1);
export const WALL = "#e9e6df";

/**
 * Cotton material shared by every garment.
 * uv    = atlas with seams, ribs and stitches (front half | back half)
 * uv1   = position on the flat pattern in metres: places prints and the knit
 * color = baked shading: r occlusion, g fold height
 * `fine` adds the knit and ink grain. From further away a pixel can't hold them, so the rail skips that work.
 * Changing colour "dyes" the cloth from the hem up instead of switching.
 */
export function makeFabric(opts: { detail: THREE.Texture; knit: THREE.Texture }, fine = true) {
  const u = {
    uDetail: { value: opts.detail }, uKnit: { value: opts.knit },
    uFront: { value: null as THREE.Texture | null }, uBack: { value: null as THREE.Texture | null },
    uFrontBox: { value: blank.clone() }, uBackBox: { value: blank.clone() }, uAlpha: { value: new THREE.Vector2() },
    uCol: { value: new THREE.Color("#888") }, uColPrev: { value: new THREE.Color("#888") },
    uInk: { value: new THREE.Color("#fff") }, uInkPrev: { value: new THREE.Color("#fff") },
    uDye: { value: 1 }, uHaze: { value: 0 }, uWall: { value: new THREE.Color(WALL).convertLinearToSRGB() },
    uSwing: { value: new THREE.Vector4() }, uNode: { value: new THREE.Vector4(0, 0, 0, 1) },
  };
  const m = new THREE.MeshStandardMaterial({ roughness: 1, side: THREE.DoubleSide });
  if (fine) m.defines = { ...m.defines, TD_FINE: "" };
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u, sun);
    s.vertexShader = s.vertexShader
      .replace("#include <common>", "#include <common>\nattribute vec2 uv1; attribute vec4 color; varying vec2 vAtlas; varying vec2 vPat; varying vec2 vBake; varying vec3 vWorld;")
      .replace("#include <project_vertex>", "#include <project_vertex>\nvAtlas = uv; vPat = uv1; vBake = color.rg; vWorld = (modelMatrix*vec4(transformed, 1.)).xyz;");
    clothVertex(s, u, true);
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", `#include <common>
        varying vec2 vAtlas; varying vec2 vPat; varying vec2 vBake; varying vec3 vWorld;
        uniform sampler2D uDetail, uKnit, uFront, uBack; uniform vec4 uFrontBox, uBackBox; uniform vec3 uCol, uColPrev, uInk, uInkPrev, uWall; uniform float uDye, uHaze; uniform vec2 uAlpha;
        ${WINDOW_GLSL}
        float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.-2.*f); vec4 h=fract(sin(vec4(dot(i,vec2(127.1,311.7)),dot(i+vec2(1,0),vec2(127.1,311.7)),dot(i+vec2(0,1),vec2(127.1,311.7)),dot(i+1.,vec2(127.1,311.7))))*43758.5453); return mix(mix(h.x,h.y,f.x),mix(h.z,h.w,f.x),f.y); }
        float ink(sampler2D t, vec4 b, float flip, float alpha){ vec2 q = vec2((vPat.x-b.x)*flip/b.z+.5, (vPat.y-b.y)/b.w+.5); vec2 e = step(vec2(0.), q)*step(q, vec2(1.)); vec4 c = texture2D(t, clamp(q, 0., 1.)); return mix(c.r, c.a, alpha)*e.x*e.y; }`)
      .replace("#include <map_fragment>", `
        vec3 det = texture2D(uDetail, vAtlas).rgb;
        float isBack = step(.5, vAtlas.x), outer = gl_FrontFacing ? 1. : 0.;
        float run = n2(vec2(vPat.x*34., 3.)); run = run*run*run;                       // a few threads wick ahead of the rest
        float edge = mix(-1.0, .50, uDye) + (n2(vPat*vec2(16., 4.))-.5)*.05 + run*.24*(1.-uDye*.6);
        float dyed = smoothstep(.004, -.004, vPat.y-edge);
        float p = mix(ink(uFront, uFrontBox, 1., uAlpha.x), ink(uBack, uBackBox, -1., uAlpha.y), isBack)*outer*step(.002, vAtlas.x);
        #ifdef TD_FINE
        float close = 1.-smoothstep(.0004, .0011, length(fwidth(vPat)));       // knit and ink grain only where a pixel can hold them
        float grain = mix(1., .86+.2*n2(vPat*1400.), close);
        #else
        float close = 0., grain = 1.;
        #endif
        vec3 cloth = mix(uColPrev, uCol, dyed)*mix(.94, 1.06, n2(vPat*7.));
        float fold = mix(.70, 1.10, smoothstep(.12, .82, vBake.g));
        diffuseColor.rgb = mix(cloth, mix(uInkPrev, uInk, dyed)*grain, p*.95)*mix(1., det.r, .9)*mix(.42, fold, outer);
        diffuseColor.rgb += max(fold-.84, 0.)*.024*outer*(1.-p);                    // black cotton is never truly black on a ridge`)
      .replace("#include <normal_fragment_maps>", `
        { vec3 q0 = dFdx(-vViewPosition), q1 = dFdy(-vViewPosition); vec2 s0 = dFdx(vPat), s1 = dFdy(vPat);
          #ifdef TD_FINE
          vec3 T = q0*s1.y-q1*s0.y, B = q1*s0.x-q0*s1.x; float k = 1./(max(length(T), length(B))+1e-9);
          vec3 kn = texture2D(uKnit, vPat*112.).xyz*2.-1.; kn.xy *= .5*close*(1.-p*.6);
          #endif
          float h = det.g, hx = texture2D(uDetail, vAtlas+dFdx(vAtlas)).g-h, hy = texture2D(uDetail, vAtlas+dFdy(vAtlas)).g-h;
          vec3 r1 = cross(q1, normal), r2 = cross(normal, q0); float dt = dot(q0, r1);
          vec3 g = sign(dt)*(hx*r1+hy*r2)*.0026; normal = normalize(abs(dt)*normal-g);
          #ifdef TD_FINE
          normal = normalize(T*k*kn.x+B*k*kn.y+normal*max(kn.z, .2));
          #endif
          }`)
      .replace("#include <aomap_fragment>", `
        float occ = mix(.4, vBake.r, outer), lit = mix(1., windowLight(vWorld), uSun.z);
        reflectedLight.indirectDiffuse *= occ*mix(.92, 1.06, lit);
        reflectedLight.directDiffuse *= mix(1., occ, .55)*mix(.36, 1.06, lit);
        reflectedLight.directSpecular *= .3; reflectedLight.indirectSpecular *= .35*occ;
        float rim = pow(1.-saturate(dot(normal, normalize(vViewPosition))), 3.5);   // loose fibres catching light at the edge
        reflectedLight.indirectDiffuse += (cloth*.30+.032)*rim*outer*occ;`)
      .replace("#include <colorspace_fragment>", `#include <colorspace_fragment>
        gl_FragColor.rgb = mix(gl_FragColor.rgb, uWall, uHaze);`);
  };
  m.customProgramCacheKey = () => (fine ? "td-cotton" : "td-cotton-far");
  return Object.assign(m, { u });
}
export type Fabric = ReturnType<typeof makeFabric>;

/** Plain material (cords, label, shadow pass) that moves with the cloth. */
export function moving<T extends THREE.Material>(m: T, u: ClothUniforms, key: string, normals: boolean, haze?: { uHaze: THREE.IUniform; uWall: THREE.IUniform }): T {
  m.onBeforeCompile = (s) => {
    clothVertex(s, u, normals);
    if (haze) { Object.assign(s.uniforms, { uHaze: haze.uHaze, uWall: haze.uWall }); s.fragmentShader = s.fragmentShader.replace("#include <common>", "#include <common>\nuniform float uHaze; uniform vec3 uWall;").replace("#include <colorspace_fragment>", "#include <colorspace_fragment>\ngl_FragColor.rgb = mix(gl_FragColor.rgb, uWall, uHaze);"); }
  };
  m.customProgramCacheKey = () => "td-moving-" + key;
  return m;
}

export function setPrint(m: Fabric, side: "Front" | "Back", tex: THREE.Texture | null, p: PrintSpec) {
  m.u[`u${side}`].value = tex;
  m.u.uAlpha.value[side === "Front" ? "x" : "y"] = tex?.format === THREE.RedFormat ? 0 : 1; // own prints are one grey channel, uploads use transparency
  if (!p || !tex?.image) return m.u[`u${side}Box`].value.copy(blank);
  const img = tex.image as { width: number; height: number };
  m.u[`u${side}Box`].value.set(p.x, p.y, p.w, (p.w * img.height) / img.width);
}
export function dye(m: Fabric, hex: string, ink: string, instant = false) {
  const u = m.u;
  const next = new THREE.Color(hex);
  if (u.uCol.value.equals(next) && !instant) return;
  u.uColPrev.value.copy(instant ? next : u.uCol.value);
  u.uInkPrev.value.copy(instant ? new THREE.Color(ink) : u.uInk.value);
  u.uCol.value.copy(next);
  u.uInk.value.set(ink);
  u.uDye.value = instant ? 1 : 0;
}
