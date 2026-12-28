// Alef in 3D. One factory, `createAlef`, gives a character you drive with a mood, a
// walking direction and a look target. Fur is drawn as stacked shells, one call per part.
import * as THREE from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const MOODS = ["happy", "thinking", "working", "alert", "proud", "sad", "worried", "stressed", "sleepy"];
/** Body and shade colours. Add your own pair for a new tint. */
export const TINTS = {
  alef: [0xd97757, 0xb85f42],
  local: [0xf0a27e, 0xc97c5c],
  project: [0x9a74e6, 0x6e4fb4],
  routine: [0x58a0ee, 0x3468b8],
};

const INK = 0x2b1d17, CREAM = 0xfff4e0;
const HALF = new THREE.Vector3(1.02, 0.66, 0.62); // body half sizes
const POWER = 3.3; // 2 is an egg, higher is boxier
const FUR = 0.085;
const BODY_Y = 0.96;
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = THREE.MathUtils.lerp;

/** Critically damped-ish spring, so no pose change ever jumps. */
class Spring {
  constructor(x = 0, f = 9, z = 0.8) { this.x = x; this.v = 0; this.f = f; this.z = z; }
  to(target, dt) {
    const w = this.f;
    this.v += (w * w * (target - this.x) - 2 * this.z * w * this.v) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

/** A box puffed into a superellipsoid, with exact normals. */
function puff(half, seg, power) {
  const g = new THREE.BoxGeometry(2, 2, 2, seg, seg, seg);
  const p = g.attributes.position, n = g.attributes.normal;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    for (const k of "xyz") v[k] = Math.tan(v[k] * 0.7853) ;
    const s = Math.pow(Math.abs(v.x) ** power + Math.abs(v.y) ** power + Math.abs(v.z) ** power, -1 / power);
    v.multiplyScalar(s);
    p.setXYZ(i, v.x * half.x, v.y * half.y, v.z * half.z);
    const q = (c, h) => (Math.sign(c) * Math.abs(c) ** (power - 1)) / h;
    v.set(q(v.x, half.x), q(v.y, half.y), q(v.z, half.z)).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Depth of the body's front at a point on the face. */
const front = (x, y) =>
  HALF.z * Math.pow(Math.max(0, 1 - Math.abs(x / HALF.x) ** POWER - Math.abs(y / HALF.y) ** POWER), 1 / POWER);

const furVert = /* glsl */ `
  attribute float aH;
  uniform float uLen, uFace; uniform vec3 uWind; uniform vec4 uPoke;
  varying float vH; varying vec3 vP, vN, vV; varying float vFace;
  void main() {
    vH = aH; vP = position;
    // Fur is cropped short around the eyes and mouth, like a plush toy's muzzle.
    float d = length((position.xy - vec2(0., -.03)) / vec2(.72, .47));
    vFace = uFace * smoothstep(1.15, .55, d) * smoothstep(0., .3, position.z);
    float len = uLen * mix(1., .28, vFace);
    vec3 p = position + normal * aH * len;
    p += (uWind + vec3(0., -.45, 0.)) * aH * aH * len;
    float k = exp(-dot(position - uPoke.xyz, position - uPoke.xyz) * 7.);
    p -= normal * k * uPoke.w;
    vec4 mv = modelViewMatrix * vec4(p, 1.);
    vN = normalize(mat3(modelMatrix) * normal); vV = normalize(cameraPosition - (modelMatrix * vec4(p, 1.)).xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const furFrag = /* glsl */ `
  uniform vec3 uTop, uLow, uKey, uGlow; uniform float uDensity, uFace, uBlush, uHat, uAlpha, uRange, uGlowAmt;
  varying float vH; varying vec3 vP, vN, vV; varying float vFace;
  // Turned off the axes, or the strands line up in rows on the flat sides.
  const mat3 TURN = mat3(.36, .48, -.8, -.8, .6, 0., .48, .64, .6);
  float hash(vec3 p) { p = fract(p * .3183099 + .1); p *= 17.; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3. - 2. * f);
    return mix(mix(mix(hash(i), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z); }
  void main() {
    vec3 q = TURN * vP * uDensity + (vec3(noise(vP * 6.), noise(vP * 6. + 9.), noise(vP * 6. + 21.)) - .5) * 5., id = floor(q);
    float r = hash(id), tall = .5 + .5 * r;
    if (vH > .001) {
      vec3 c = fract(q) - .5 - (vec3(hash(id + 3.1), hash(id + 7.7), hash(id + 1.3)) - .5) * .3;
      if (vH > tall || length(c) > .66 * (1. - .75 * vH / tall)) discard;
    }
    vec3 N = normalize(vN), V = normalize(vV), L = normalize(uKey);
    float clump = noise(vP * 5.) * .6 + noise(vP * 13.) * .4;
    float up = clamp(vP.y / uRange * .5 + .5, 0., 1.);
    vec3 base = mix(uLow, uTop, smoothstep(.02, .55, up));
    base *= .90 + .2 * clump; base *= .92 + .16 * r;
    // blush, only on the face
    float ch = min(length((vP.xy - vec2(.62, -.10)) * vec2(1., 1.35)), length((vP.xy - vec2(-.62, -.10)) * vec2(1., 1.35)));
    base = mix(base, vec3(.93, .25, .22), uFace * uBlush * .55 * smoothstep(.2, .02, ch) * step(0., vP.z));
    float root = mix(.5, 1.1, pow(vH, .7)); root = mix(root, 1., vFace * .75);
    float dif = dot(N, L) * .5 + .5; dif *= dif;
    float sky = N.y * .5 + .5;
    vec3 light = vec3(1.16, 1.16, 1.0) * dif + mix(vec3(.40, .36, .30), vec3(.62, .68, .62), sky);
    vec3 col = base * light * root; col = mix(vec3(dot(col, vec3(.3, .59, .11))), col, .9);
    float rim = pow(1. - max(dot(N, V), 0.), 2.6);
    col += (uTop * .5 + vec3(.32, .29, .22)) * rim * (.25 + .75 * vH) * (.35 + .65 * sky);
    col *= 1. - uHat * .45 * smoothstep(.36, .62, vP.y);
    col += base * uGlow * uGlowAmt * max(N.y, 0.);
    gl_FragColor = vec4(col, uAlpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

// The mouth is one small curved sheet; every expression is the same drawing with different
// numbers, so expressions melt into each other.
const mouthVert = /* glsl */ `varying vec2 vQ; void main() { vQ = position.xy - vec2(0., -.17); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`;
const mouthFrag = /* glsl */ `
  uniform float uW, uC, uO, uT, uWob, uTime; varying vec2 vQ;
  float lipTop(float x) { return uC * (x * x - .5) + uWob * sin(x * 9. + uTime * 5.) * .022; }
  float lipLow(float x) { return lipTop(x) - uO * pow(max(1. - x * x, 0.), .62); }
  float seg(vec2 p, vec2 a, vec2 b) { vec2 d = b - a; return length(p - a - d * clamp(dot(p - a, d) / max(dot(d, d), 1e-6), 0., 1.)); }
  void main() {
    float w = max(uW, .02), x = vQ.x / w, xx = clamp(x, -1., 1.), over = max(abs(vQ.x) - w, 0.);
    float top = lipTop(xx), low = lipLow(xx), d = 9.;
    vec2 a0 = vec2(-w, lipTop(-1.)), b0 = a0;
    for (int i = 1; i <= 20; i++) { float s = float(i) / 10. - 1.; vec2 a1 = vec2(s * w, lipTop(s)), b1 = vec2(s * w, lipLow(s));
      d = min(d, seg(vQ, a0, a1)); if (uO > .01) d = min(d, seg(vQ, b0, b1)); a0 = a1; b0 = b1; }
    float line = d - .021, aa = fwidth(vQ.y) * 1.1;
    float inside = (over > 0.) ? 0. : smoothstep(-aa, aa, top - vQ.y) * smoothstep(-aa, aa, vQ.y - low);
    float edge = 1. - smoothstep(-aa, aa, line), a = max(inside, edge);
    if (a < .01) discard;
    float depth = clamp((top - vQ.y) / max(uO, .02), 0., 1.);
    vec3 col = mix(vec3(.10, .018, .016), vec3(.26, .045, .04), depth);
    float tongue = smoothstep(.01, -.01, length((vQ - vec2(0., low + uO * .02 - uC * .2)) / vec2(w * .62, max(uO, .02) * .46)) - 1.);
    col = mix(col, vec3(.86, .24, .25) * (.75 + .5 * (1. - depth)), tongue * inside * step(.03, uO));
    float th = mix(.34, 1., step(1.5, uT));
    float teeth = min(uT, 1.) * smoothstep(th + .03, th - .03, depth) * smoothstep(1., .9, abs(xx)) * inside;
    float gaps = step(1.5, uT) * (smoothstep(.10, .04, abs(fract(xx * 3. + .5) - .5)) + smoothstep(.07, .02, abs(depth - .5)));
    col = mix(col, vec3(1., .91, .75) * (1. - .45 * clamp(gaps, 0., 1.)) * (.82 + .18 * depth), teeth);
    col = mix(col, vec3(.024, .012, .009), edge * (1. - inside * .4));
    gl_FragColor = vec4(col, a);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

const gloss = (color, o = {}) =>
  new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12, envMapIntensity: 0.9, ...o });

/** A rounded stick through some points. */
function stick(pts, r, mat, closed = false) {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), closed);
  g.add(new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length > 2 ? 28 : 2, r, 10, closed), mat));
  if (!closed) for (const p of [pts[0], pts[pts.length - 1]]) {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 10), mat);
    cap.position.set(...p); g.add(cap);
  }
  return g;
}
function slab(draw, depth, mat, bevel = 0.035) {
  const s = new THREE.Shape(); draw(s);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 6, curveSegments: 28 });
  g.center();
  return new THREE.Mesh(toCreasedNormals(g, 0.7), mat);
}

function props() {
  const P = {};
  const yellow = gloss(0xf5c52e), gold = gloss(0xd99a17), steel = gloss(0xb9c4d2, { metalness: 0.75, roughness: 0.25 });

  // hard hat, sits on the head
  const hat = new THREE.Group();
  const dome = new THREE.Mesh(new THREE.SphereGeometry(0.6, 40, 20, 0, Math.PI * 2, 0, Math.PI / 2), yellow);
  dome.scale.set(1.02, 0.82, 0.9); hat.add(dome);
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.755, 0.06, 48), yellow);
  brim.scale.set(1, 1, 0.92); brim.position.z = 0.06; hat.add(brim);
  for (const x of [-0.2, 0, 0.2]) {
    const rib = new THREE.Mesh(new THREE.TorusGeometry(0.55, x ? 0.035 : 0.055, 10, 32, Math.PI), gold);
    rib.rotation.y = Math.PI / 2; rib.scale.set(1.0 - Math.abs(x) * 0.25, 0.92 - Math.abs(x) * 0.25, 1); rib.position.x = x; hat.add(rib);
  }
  P.hat = hat;

  const hammer = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.62, 6, 12), gloss(0x9b5f34, { clearcoat: 0.3 }));
  const head = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.2, 8, 20), steel);
  head.rotation.x = Math.PI / 2; head.position.y = 0.36; hammer.add(shaft, head); P.hammer = hammer;

  P.heart = slab((s) => { s.moveTo(0, -0.24); s.bezierCurveTo(-0.42, 0.04, -0.24, 0.36, 0, 0.16); s.bezierCurveTo(0.24, 0.36, 0.42, 0.04, 0, -0.24); }, 0.09, gloss(0xe8365c, { emissive: 0x5a0a1c }), 0.05);
  P.bolt = slab((s) => { [[0.06, 0.3], [-0.16, -0.02], [-0.02, -0.02], [-0.08, -0.32], [0.17, 0.06], [0.03, 0.06], [0.14, 0.3]].forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y))); }, 0.06, gloss(0xffcf2e, { emissive: 0x7a4c00 }), 0.03);
  P.check = stick([[-0.22, 0, 0], [-0.07, -0.17, 0], [0.25, 0.2, 0]], 0.065, gloss(0x35bf68, { emissive: 0x06351a }));
  P.check.children[0].geometry = (() => { // keep the corner sharp
    const c = new THREE.CurvePath(); const v = [[-0.22, 0, 0], [-0.07, -0.17, 0], [0.25, 0.2, 0]].map((p) => new THREE.Vector3(...p));
    c.add(new THREE.LineCurve3(v[0], v[1])); c.add(new THREE.LineCurve3(v[1], v[2])); return new THREE.TubeGeometry(c, 40, 0.065, 12);
  })();

  const bulb = new THREE.Group();
  const glass = new THREE.Mesh(new THREE.SphereGeometry(0.2, 32, 24), gloss(0xffe066, { emissive: 0xffb300, emissiveIntensity: 1.1, roughness: 0.1 }));
  glass.scale.y = 1.08; glass.position.y = 0.08;
  bulb.add(glass);
  for (let i = 0; i < 3; i++) { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.075 - i * 0.008, 0.026, 10, 24), steel); ring.rotation.x = Math.PI / 2; ring.position.y = -0.14 - i * 0.045; bulb.add(ring); }
  P.bulb = bulb; bulb.userData.glass = glass.material;

  const zzz = new THREE.Group();
  [0.13, 0.1, 0.07].forEach((k, i) => {
    const z = stick([[-k, k, 0], [k, k, 0]], k * 0.27, gloss([0x8d63ea, 0x6b7df0, 0x4a96ee][i]));
    z.add(stick([[k, k, 0], [-k, -k, 0]], k * 0.27, z.children[0].material), stick([[-k, -k, 0], [k, -k, 0]], k * 0.27, z.children[0].material));
    zzz.add(z);
  });
  P.zzz = zzz;

  const fire = new THREE.Group();
  const flame = (color, s, y) => {
    const pts = []; for (let i = 0; i <= 20; i++) { const t = i / 20; pts.push(new THREE.Vector2(Math.sin(Math.PI * Math.pow(t, 0.62)) * 0.21 * (1 - t * 0.35) * s, (t * 0.62) * s + y)); }
    const m = new THREE.Mesh(new THREE.LatheGeometry(pts, 28), gloss(color, { emissive: color, emissiveIntensity: 0.55, roughness: 0.35 })); return m;
  };
  fire.add(flame(0xf0531f, 1, -0.24)); 
  for (const [c, s, y, z] of [[0xff9a22, 0.74, -0.225, 0.08], [0xffe27a, 0.44, -0.2, 0.16]]) { const f = flame(c, s, y); f.position.z = z; fire.add(f); }
  for (const x of [-0.17, 0.17]) { const f = flame(0xf0531f, 0.58, -0.22); f.position.x = x; fire.add(f); }
  P.fire = fire;

  const stars = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    const s = slab((sh) => { for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2 + Math.PI / 2, r = k % 2 ? 0.05 : 0.105; k ? sh.lineTo(Math.cos(a) * r, Math.sin(a) * r) : sh.moveTo(Math.cos(a) * r, Math.sin(a) * r); } }, 0.03, i % 2 ? gloss(0x9a74e6) : yellow, 0.022);
    stars.add(s);
  }
  P.stars = stars;

  const bang = new THREE.Group(), red = gloss(0xe8365c, { emissive: 0x4a0714 });
  const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.05, 0.3, 24), red); bar.position.y = 0.1;
  const cap = new THREE.Mesh(new THREE.SphereGeometry(0.085, 24, 12), red); cap.position.y = 0.25; const dot = new THREE.Mesh(new THREE.SphereGeometry(0.07, 24, 16), red); dot.position.y = -0.17;
  bang.add(bar, cap, dot); P.bang = bang;

  const flag = new THREE.Group();
  flag.add(stick([[0, -0.3, 0], [0, 0.34, 0]], 0.025, gold));
  const cloth = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.27, 14, 4), new THREE.MeshPhysicalMaterial({ color: 0x35bf68, side: THREE.DoubleSide, roughness: 0.7 }));
  cloth.position.set(0.22, 0.19, 0); flag.add(cloth); flag.userData.cloth = cloth; P.flag = flag;

  const clock = new THREE.Group();
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 14, 40), steel), dial = new THREE.Mesh(new THREE.CircleGeometry(0.2, 40), gloss(CREAM));
  clock.add(rim, dial, stick([[0, 0, 0.02], [0, 0.12, 0.02]], 0.018, gloss(INK)), stick([[0, 0, 0.02], [0.08, -0.02, 0.02]], 0.018, gloss(INK))); P.clock = clock;
  return P;
}

//               eyes      brow mouth: width curve open teeth wob | arms L,R (0 down, 1 up) | above
const LOOK = {
  happy:    { eyes: "ball",   brow: 0,    m: [0.17, 0.10, 0.00, 0, 0], arms: [0.16, 0.16], above: "heart", blush: 1 },
  thinking: { eyes: "ball",   brow: 0.5,  m: [0.07, 0.00, 0.00, 0, 0], arms: [0.10, 0.62], above: "bulb",  blush: 0.4, look: [0.55, 0.75] },
  working:  { eyes: "ball",   brow: -1,   m: [0.10, -0.02, 0.0, 0, 0], arms: [0.2, 0.5],   above: "bolt",  blush: 0.5, look: [-0.25, -0.5], hat: true },
  alert:    { eyes: "arc",    brow: 0,    m: [0.22, 0.09, 0.19, 1, 0], arms: [0.86, 0.86], above: "bang",  blush: 1 },
  proud:    { eyes: "arc",    brow: 0,    m: [0.21, 0.10, 0.13, 1, 0], arms: [0.42, 0.42], above: "check", blush: 1.2 },
  sad:      { eyes: "ball",   brow: 1,    m: [0.13, -0.09, 0.0, 0, 0], arms: [0.02, 0.02], above: null,    blush: 0.3, look: [0, -0.55], open: 0.82 },
  worried:  { eyes: "cross",  brow: 0,    m: [0.15, 0.00, 0.00, 0, 1], arms: [0.12, 0.12], above: "stars", blush: 0.2 },
  stressed: { eyes: "squint", brow: 0,    m: [0.18, 0.00, 0.11, 2, 0], arms: [0.3, 0.3],   above: "fire",  blush: 1.3 },
  sleepy:   { eyes: "closed", brow: 0,    m: [0.045, 0.0, 0.05, 0, 0], arms: [0.04, 0.04], above: "zzz",   blush: 0.7 },
};

/**
 * @param {{tint?: keyof TINTS, detail?: number, above?: string|null}} opt
 *   detail 1 is the close-up; 0.4 suits a figure about 60 points wide.
 *   above overrides what floats over the head (used by the helpers).
 */
export function createAlef(opt = {}) {
  const { tint = "alef", detail = 1 } = opt;
  const root = new THREE.Group(), rig = new THREE.Group(), torso = new THREE.Group();
  root.add(rig); rig.add(torso); torso.position.y = BODY_Y;
  const [top, low] = TINTS[tint].map((c) => new THREE.Color(c));
  const shells = Math.round(lerp(11, 34, detail)), density = lerp(16, 42, detail);
  const wind = new THREE.Vector3(), poke = new THREE.Vector4(0, 0, 9, 0);
  const mats = [];

  function furry(half, seg, { power = 2.6, face = 0, dark = 0, range = half.y, len = FUR } = {}) {
    const g = new THREE.InstancedBufferGeometry(), src = puff(half, Math.max(6, Math.round(seg * lerp(0.6, 1, detail))), power);
    g.index = src.index; g.attributes.position = src.attributes.position; g.attributes.normal = src.attributes.normal;
    const h = new Float32Array(shells); for (let i = 0; i < shells; i++) h[i] = i / (shells - 1);
    g.setAttribute("aH", new THREE.InstancedBufferAttribute(h, 1)); g.instanceCount = shells;
    const mat = new THREE.ShaderMaterial({
      vertexShader: furVert, fragmentShader: furFrag,
      uniforms: {
        uLen: { value: len }, uFace: { value: face }, uWind: { value: wind }, uPoke: { value: face ? poke : new THREE.Vector4(0, 0, 9, 0) },
        uTop: { value: top.clone().lerp(low, dark) }, uLow: { value: low.clone().multiplyScalar(1 - dark * 0.15) },
        uKey: { value: new THREE.Vector3(-0.45, 0.85, 0.75) }, uGlow: { value: new THREE.Color(0xffa030) }, uGlowAmt: { value: 0 },
        uDensity: { value: density }, uBlush: { value: 1 }, uHat: { value: 0 }, uAlpha: { value: 1 }, uRange: { value: range },
      },
    });
    mats.push(mat);
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; return mesh;
  }

  const body = furry(HALF, 26, { power: POWER, face: 1 }); torso.add(body);
  const U = body.material.uniforms;

  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(s * (HALF.x - 0.06), 0.02, 0.05);
    const m = furry(new THREE.Vector3(0.17, 0.34, 0.18), 11, { dark: 0.3, len: FUR * 0.85 }); m.position.y = -0.26; pivot.add(m); torso.add(pivot); return pivot;
  });
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => {
    const pivot = new THREE.Group(); pivot.position.set(x * 0.56, 0.42, z * 0.27);
    const m = furry(new THREE.Vector3(0.18, 0.26, 0.19), 10, { dark: 0.75, len: FUR * 0.7 }); m.position.y = -0.16; pivot.add(m); rig.add(pivot); return pivot;
  });

  // ---- face
  const ink = gloss(INK, { roughness: 0.12, envMapIntensity: 1.1 });
  const brown = new THREE.MeshPhysicalMaterial({ color: 0x4a2a1e, roughness: 0.85 });
  const EX = 0.43, EY = 0.13;
  const eyes = [-1, 1].map((s) => {
    const g = new THREE.Group(); g.position.set(s * EX, EY, front(EX, EY) + 0.035); g.rotation.y = s * 0.16; torso.add(g);
    const v = {};
    v.ball = new THREE.Group();
    const e = new THREE.Mesh(new THREE.SphereGeometry(1, 36, 28), ink); e.scale.set(0.15, 0.198, 0.09); v.ball.add(e);
    // a warm light pooling at the bottom of the eye
    const glow = new THREE.Mesh(new THREE.SphereGeometry(1.012, 36, 28), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uLook: { value: new THREE.Vector2() } },
      vertexShader: `varying vec3 p; void main(){ p = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform vec2 uLook; varying vec3 p;
        float disc(vec2 c, float r) { float d = length((p.xy - c - uLook * .13) * vec2(1., 1.3)) - r, a = fwidth(d); return smoothstep(a, -a, d); }
        void main() {
          float d = length((p.xy - vec2(0., -.52)) * vec2(.95, 1.5)), g = .85 * smoothstep(.72, 0., d);
          float w = max(disc(vec2(-.27, .40), .33), disc(vec2(.34, -.24), .13)) * step(0., p.z); // two catchlights
          gl_FragColor = vec4(mix(vec3(.62, .30, .15), vec3(1.), w), max(g * step(0., p.z), w)); }` }));
    glow.scale.copy(e.scale); v.ball.add(glow);
    v.ball.userData.look = glow.material.uniforms.uLook.value;
    v.arc = stick([[-0.14, -0.05, 0], [-0.08, 0.055, 0.01], [0, 0.09, 0.015], [0.08, 0.055, 0.01], [0.14, -0.05, 0]], 0.036, ink);
    v.closed = stick([[-0.14, 0.03, 0], [-0.07, -0.035, 0.01], [0, -0.055, 0.015], [0.07, -0.035, 0.01], [0.14, 0.03, 0]], 0.03, ink);
    v.cross = new THREE.Group(); v.cross.add(stick([[-0.1, 0.1, 0], [0.1, -0.1, 0]], 0.036, ink), stick([[-0.1, -0.1, 0], [0.1, 0.1, 0]], 0.036, ink));
    v.squint = new THREE.Group(); v.squint.add(stick([[s * 0.12, 0.11, 0], [-s * 0.1, 0, 0]], 0.036, ink), stick([[s * 0.12, -0.11, 0], [-s * 0.1, 0, 0]], 0.036, ink));
    for (const k in v) { v[k].visible = k === "ball"; g.add(v[k]); }
    const brow = stick([[-0.11, 0, 0], [0, 0.025, 0.012], [0.11, 0, 0]], 0.032, brown);
    brow.position.set(s * EX, EY + 0.29, front(EX, EY + 0.29) + 0.05); torso.add(brow);
    return { g, v, brow, s };
  });
  const mg = new THREE.PlaneGeometry(0.7, 0.56, 14, 12), mp = mg.attributes.position;
  for (let i = 0; i < mp.count; i++) { const x = mp.getX(i), y = mp.getY(i) - 0.2; mp.setXYZ(i, x, y, front(x, y) + 0.034); }
  const mouth = new THREE.Mesh(mg, new THREE.ShaderMaterial({ vertexShader: mouthVert, fragmentShader: mouthFrag, transparent: true, depthWrite: false,
    uniforms: { uW: { value: 0.17 }, uC: { value: 0.1 }, uO: { value: 0 }, uT: { value: 0 }, uWob: { value: 0 }, uTime: { value: 0 } } }));
  mouth.renderOrder = 3; torso.add(mouth);
  const tear = new THREE.Mesh(new THREE.SphereGeometry(0.045, 20, 16), new THREE.MeshPhysicalMaterial({ color: 0x9fd4ff, roughness: 0.05, clearcoat: 1, emissive: 0x1c4a72 }));
  tear.scale.y = 1.35; tear.visible = false; torso.add(tear);

  // ---- things he wears, holds and thinks
  const P = props(), above = new THREE.Group(); above.position.y = HALF.y + 0.5; torso.add(above);
  P.hat.position.set(0, HALF.y, 0); P.hat.rotation.z = -0.04; torso.add(P.hat);
  P.hammer.position.set(0.1, -0.56, 0.14); P.hammer.rotation.set(0.35, 0, -1.55); arms[1].add(P.hammer);
  const floats = {}; for (const k of ["heart", "bulb", "bolt", "bang", "check", "stars", "fire", "zzz", "flag", "clock"]) { above.add(P[k]); floats[k] = new Spring(0, 11, 0.55); }

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uK: { value: 1 }, uS: { value: 1 }, uFeet: { value: 1 } },
    vertexShader: `varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float uK, uS, uFeet; varying vec2 v; void main(){ float d = length(v * vec2(1.3, 1.7)) / uS; float a = .24 * exp(-d * d * 4.);
      vec2 w = v * vec2(1.8, 1.3); // darker where each foot meets the ground
      for (int i = 0; i < 4; i++) { vec2 f = w - vec2(i < 2 ? -.56 : .56, (i == 0 || i == 2) ? -.27 : .27); a += .2 * exp(-dot(f, f) * 26. / uS) * uFeet; } gl_FragColor = vec4(.09, .04, .03, a * uK * smoothstep(1., .8, length(v))); }` }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.004; root.add(shadow);

  // ---- motion
  const S = {}; const sp = (k, target, dt, f = 9, z = 0.8) => (S[k] || (S[k] = new Spring(target, f, z))).to(target, dt);
  const st = { mood: "happy", walk: 0, dir: 1, wave: 0, look: [0, 0], talk: 0, above: opt.above };
  let t = Math.random() * 9, phase = 0, eyeKind = "ball", swap = 0, blink = -1, nextBlink = 1.5, pokeAt = -9, lastMood = null, changed = -9, prevX = 0, windX = 0;
  const TAU = Math.PI * 2;

  function step(dt) {
    t += dt;
    const mood = st.mood, L = LOOK[mood];
    if (mood !== lastMood) { if (lastMood) { changed = t; swap = t; } lastMood = mood; }
    const walking = Math.abs(st.walk) > 0.02, speed = Math.abs(st.walk);
    phase += dt * (5 + speed * 5.5) * (walking ? 1 : 0);
    const sleepy = mood === "sleepy", breathe = Math.sin(t * (sleepy ? 1.5 : 2.3));

    // jump, squash and lean
    let hop = 0, squash = breathe * (sleepy ? 0.035 : 0.014), lean = 0, roll = 0, shake = 0;
    if (!walking && mood === "alert") { const p = (t % 0.82) / 0.82; hop = p < 0.62 ? Math.sin((p / 0.62) * Math.PI) * 0.42 : 0; squash += p < 0.62 ? 0.07 * Math.sin((p / 0.62) * Math.PI) : -0.13 * Math.sin(((p - 0.62) / 0.38) * Math.PI); }
    if (mood === "happy") roll = Math.sin(t * 1.9) * 0.035;
    if (mood === "proud") { lean = -0.1; squash += 0.03; }
    if (mood === "sad") { lean = 0.1; squash -= 0.05; }
    if (mood === "thinking") roll = 0.08 + Math.sin(t * 1.1) * 0.02;
    if (mood === "worried") { roll = Math.sin(t * 2.6) * 0.07; lean = Math.cos(t * 2.6) * 0.05; }
    if (mood === "stressed") shake = Math.sin(t * 47) * 0.012;
    if (sleepy) { squash -= 0.09; lean = 0.09; }
    const strike = mood === "working" ? Math.pow(Math.max(0, Math.sin(t * 6.2)), 3) : 0;
    if (mood === "working") squash -= strike * 0.025;
    const since = t - changed; if (since < 0.5) squash += 0.12 * Math.sin((since / 0.5) * TAU) * (1 - since / 0.5);
    const pk = t - pokeAt; if (pk < 1.2) squash += -0.16 * Math.exp(-pk * 4) * Math.cos(pk * 17);
    if (walking) { hop += Math.abs(Math.sin(phase)) * (0.03 + speed * 0.035); squash += Math.cos(phase * 2) * 0.02; roll += Math.sin(phase) * 0.045; lean += 0.05 + speed * 0.05; }
    const q = sp("squash", squash, dt, 26, 0.6), sy = 1 + q, sx = 1 - q * 0.55;
    const drop = sleepy && !walking ? -0.13 : 0;
    rig.position.set(shake, sp("hop", hop, dt, 40, 1), 0);
    torso.position.y = BODY_Y + sp("drop", drop, dt, 6) + (sy - 1) * HALF.y;
    torso.scale.set(sx, sy, sx);
    torso.rotation.set(sp("lean", lean, dt, 10), 0, sp("roll", roll, dt, 12));

    // turn: face the viewer when standing, three-quarters to the side when walking
    const yaw = walking ? Math.sign(st.walk) * 0.95 : clamp(st.look[0], -1, 1) * 0.34;
    root.rotation.y = sp("yaw", yaw, dt, 7, 0.85) + (opt.yaw || 0);

    // legs trot in diagonal pairs; asleep they fold away
    legs.forEach((l, i) => {
      const a = phase + (i === 0 || i === 3 ? 0 : Math.PI), amp = sp("amp", walking ? 0.42 + speed * 0.25 : 0, dt, 9);
      l.rotation.x = -Math.sin(a) * amp; l.position.y = 0.42 + Math.max(0, Math.cos(a)) * amp * 0.16 + (hop > 0.12 && !walking ? -0.03 : 0) + sp("drop", drop, dt, 6) * 0.4;
      l.rotation.z = (hop > 0.12 && !walking ? (i % 2 ? 0.22 : -0.22) : 0);
    });

    // arms
    const wave = st.wave > 0 ? 1 : 0;
    const raise = [L.arms[0], L.arms[1]];
    if (wave || (mood === "alert" && !walking)) { raise[1] = 0.86 + Math.sin(t * 13) * 0.09; raise[0] = mood === "alert" ? 0.86 + Math.sin(t * 13 + 1.4) * 0.09 : L.arms[0]; }
    if (mood === "working") raise[1] = 0.62 - strike * 0.34;
    if (mood === "thinking" && !walking) raise[1] = 0.93 + Math.max(0, Math.sin(t * 1.3)) * Math.sin(t * 17) * 0.05; // scratches his head
    if (mood === "proud") raise.fill(0.42 + Math.sin(t * 3) * 0.02);
    if (mood === "stressed") { raise[0] = 0.9 + Math.sin(t * 31) * 0.02; raise[1] = 0.9 + Math.sin(t * 29) * 0.02; }
    if (mood === "happy") { raise[0] += Math.sin(t * 1.9) * 0.05; raise[1] -= Math.sin(t * 1.9) * 0.05; }
    arms.forEach((a, i) => {
      const s = i ? 1 : -1;
      a.rotation.z = s * (0.22 + sp("arm" + i, raise[i], dt, 17, 0.55) * 2.5);
      a.rotation.x = sp("armx" + i, walking ? Math.sin(phase + (i ? Math.PI : 0)) * 0.5 : mood === "working" && i ? -0.75 + strike * 0.9 : 0, dt, 18, 0.8);
    });

    // eyes: swap shape behind a blink
    if (t > nextBlink) { blink = t; nextBlink = t + 1.8 + Math.random() * 3.4; if (Math.random() < 0.2) nextBlink = t + 0.28; }
    let open = 1; const b = t - blink; if (blink >= 0 && b < 0.17 && eyeKind === "ball") open = Math.abs(b - 0.085) / 0.085;
    const w = t - swap; if (swap && w < 0.2) { open = Math.min(open, Math.abs(w - 0.1) / 0.1); if (w >= 0.1) eyeKind = pk < 0.9 ? "arc" : L.eyes; } else eyeKind = pk < 0.9 ? "arc" : L.eyes;
    if (eyeKind === "ball") open *= sp("open", L.open || 1, dt);
    const lx = sp("lx", L.look && !st.track ? L.look[0] : clamp(st.look[0], -1, 1), dt, 13), ly = sp("ly", L.look && !st.track ? L.look[1] : clamp(st.look[1], -1, 1), dt, 13);
    for (const e of eyes) {
      for (const k in e.v) e.v[k].visible = k === eyeKind;
      const x = e.s * EX + lx * 0.075, y = EY + ly * 0.055;
      e.g.position.set(x, y, front(x, y) + 0.035); e.g.scale.set(1 + (1 - open) * 0.12, Math.max(0.09, open), 1);
      e.v.ball.userData.look.set(lx, ly);
      const bk = sp("brow" + e.s, L.brow, dt, 11), vis = clamp(Math.abs(bk) * 3, 0, 1);
      e.brow.visible = vis > 0.05; e.brow.scale.setScalar(vis);
      const lift = mood === "thinking" ? (e.s > 0 ? 0.07 : -0.02) : 0;
      const by = EY + 0.27 + ly * 0.03 + sp("bl" + e.s, lift + (bk < 0 ? -0.035 : 0.015), dt, 10);
      e.brow.position.set(e.s * EX + lx * 0.06, by, front(EX, by) + 0.05); e.brow.rotation.z = -e.s * bk * 0.38 * (mood === "thinking" ? 0.3 : 1);
    }

    // mouth
    const M = pk < 0.9 ? [0.2, 0.1, 0.15, 1, 0] : L.m.slice();
    if (st.talk > 0) { const v = Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.sin(t * 4.7)); M[0] = lerp(Math.max(M[0], 0.12), 0.1, v * 0.4); M[2] = Math.max(M[2] * 0.6, v * 0.13); }
    if (sleepy) M[2] = 0.05 + breathe * 0.022;
    const mu = mouth.material.uniforms;
    ["uW", "uC", "uO", "uT", "uWob"].forEach((k, i) => { mu[k].value = i === 3 ? (M[3] === 2 ? 2 : sp(k, M[3], dt, 16)) : sp(k, M[i], dt, i === 2 ? 24 : 16, 0.7); });
    mu.uO.value = Math.max(0, mu.uO.value); mu.uTime.value = t;

    tear.visible = mood === "sad" && since > 0.6;
    if (tear.visible) { const p = (t % 2.6) / 2.6, y = EY - 0.2 - p * p * 0.62; tear.position.set(-EX - 0.02, y, front(EX, Math.max(y, -0.6)) + 0.07); tear.scale.setScalar(Math.min(1, p * 5) * (1 - Math.pow(p, 8))); tear.scale.y *= 1.35; }

    // props
    const hat = sp("hat", L.hat ? 1 : 0, dt, 13, 0.55); P.hat.visible = hat > 0.02; P.hat.scale.setScalar(Math.max(0.001, hat)); P.hat.position.y = HALF.y + 0.03 + (1 - hat) * 0.8;
    P.hammer.visible = hat > 0.02; P.hammer.scale.setScalar(Math.max(0.001, hat)); U.uHat.value = clamp(hat, 0, 1);
    const show = st.above !== undefined ? st.above : L.above;
    above.position.y = HALF.y + 0.5 + hat * 0.42; above.rotation.y = -root.rotation.y * 0.85;
    for (const k in floats) {
      const f = floats[k].to(show === k ? 1 : 0, dt), o = P[k]; o.visible = f > 0.02; if (!o.visible) continue;
      o.scale.setScalar(Math.max(0.001, f)); o.position.set(0, Math.sin(t * 2.4) * 0.045, 0);
      if (k === "heart") { o.scale.multiplyScalar(1 + 0.13 * Math.pow(Math.max(0, Math.sin(t * 5)), 4)); o.rotation.y = Math.sin(t * 1.6) * 0.5; }
      if (k === "bulb") o.userData.glass.emissiveIntensity = 0.65 + 0.55 * Math.sin(t * 4.4);
      if (k === "bolt") { o.position.x = 0.02; o.scale.multiplyScalar(0.8 + strike * 0.4); o.rotation.y = Math.sin(t * 3) * 0.4; }
      if (k === "bang") { o.rotation.z = Math.sin(t * 13) * 0.12; o.position.y += hop * 0.2; }
      if (k === "check") o.rotation.y = Math.sin(t * 2) * 0.45;
      if (k === "clock") o.rotation.y = Math.sin(t * 1.4) * 0.3;
      if (k === "flag") { o.rotation.z = Math.sin(t * 3) * 0.08; const c = o.userData.cloth.geometry.attributes.position; for (let i = 0; i < c.count; i++) c.setZ(i, Math.sin(c.getX(i) * 14 - t * 9) * 0.035 * (c.getX(i) / 0.4 + 0.5)); c.needsUpdate = true; }
      if (k === "zzz") o.children.forEach((z, i) => { const p = (t * 0.32 + i / 3) % 1; z.position.set(0.55 + p * 0.45 + Math.sin(p * 7) * 0.06, -0.42 + p * 0.95, 0); z.scale.setScalar(Math.sin(p * Math.PI) * 1.1 + 0.001); z.rotation.z = Math.sin(p * 6) * 0.25; });
      if (k === "stars") { o.position.y = -0.24; o.children.forEach((s, i) => { const a = t * 2.4 + (i / 4) * TAU; s.position.set(Math.cos(a) * 0.72, Math.sin(a * 2) * 0.04, Math.sin(a) * 0.5); s.rotation.set(0, t * 3 + i, 0); }); }
      if (k === "fire") { o.position.y = -0.14; o.children.forEach((c, i) => c.scale.set(1 + 0.08 * Math.sin(t * 19 + i * 2), 1 + 0.17 * Math.sin(t * 15 + i * 1.7), 1)); }
    }
    const warm = sp("warm", show === "fire" ? 0.9 : show === "bulb" ? 0.35 : 0, dt); mats.forEach((m) => (m.uniforms.uGlowAmt.value = warm));
    U.uBlush.value = sp("blush", pk < 1.2 ? 1.5 : L.blush, dt, 5);
    poke.w = pk < 1.5 ? 0.2 * Math.exp(-pk * 5) * Math.cos(pk * 15) : 0;

    // fur trails behind movement
    windX = lerp(windX, clamp(-(S.roll.v || 0) * 0.35, -1, 1), Math.min(1, dt * 12));
    wind.set(windX + Math.sin(t * 1.3) * 0.08, clamp(-S.hop.v * 0.28, -1, 1), walking ? -0.7 * speed : 0);
    const air = S.hop.x; shadow.material.uniforms.uK.value = clamp(1 - air * 1.1, 0.25, 1); shadow.material.uniforms.uS.value = 1 + air * 0.5; shadow.material.uniforms.uFeet.value = clamp(1 - air * 4, 0, 1);
    root.scale.setScalar(opt.size || 1);
  }

  return {
    object: root, body, state: st,
    step(dt) { const n = Math.max(1, Math.ceil(dt / 0.012)); if (dt > 0.25) dt = 0.25; for (let i = 0; i < n; i++) step(dt / n); },
    set(o) { Object.assign(st, o); },
    poke(p) { pokeAt = t; swap = t; if (p) poke.set(p.x, p.y, p.z, 0); else poke.set(0, 0, 9, 0); },
    alpha(a) { mats.forEach((m) => { m.uniforms.uAlpha.value = a; m.transparent = a < 1; }); },
  };
}

/** Lights and reflections the glossy parts need. */
export function lightScene(scene, renderer, RoomEnvironment) {
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.75;
  const key = new THREE.DirectionalLight(0xfff2de, 2.2); key.position.set(-3, 6, 5); scene.add(key);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
}
export { THREE };
