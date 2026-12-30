// Alef in 3D. One factory, `createAlef`, gives a character you drive with a mood, a
// walking direction and a look target. Two bodies share the moods: `fur` (stacked shells,
// one call per part) and `satchel` (smooth clay with a bag, a brush and four kits).
import * as THREE from "three";
import { Spring, Gaze, Blinker, Hang, seeded } from "./alive.js";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export const MOODS = ["happy", "thinking", "working", "alert", "proud", "sad", "worried", "stressed", "sleepy", "calm", "curious", "cheer", "cross", "cold"];
/** Other names a world may already use for a mood. */
export const ALIASES = { grim: "cross", delighted: "cheer" };
export const BODIES = ["fur", "satchel"];
export const KITS = ["", "courier", "diver", "guide", "driver"];
const moodName = (m) => (MOODS.includes(m) ? m : ALIASES[m] || "calm");
/** Body and shade colours. Add your own pair for a new tint. */
export const TINTS = {
  alef: [0xd97757, 0xb85f42],
  local: [0xf0a27e, 0xc97c5c],
  project: [0x9a74e6, 0x6e4fb4],
  routine: [0x58a0ee, 0x3468b8],
};

const INK = 0x2b1d17, CREAM = 0xfff4e0;
const HALF = { x: 1.02, y: 0.66, z: 0.62 }; // body half sizes
const POWER = 3.3; // 2 is an egg, higher is boxier
const FUR = 0.085;
const BODY_Y = 0.96, TURN = 0.42; // how far he turns to look, in radians
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const lerp = (a, b, k) => a + (b - a) * k;
const num = (v) => (Number.isFinite(v) ? v : 0); // one bad number would stay in the springs for good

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

/** Depth of a body's front at a point on the face. */
const frontOf = (half, power) => (x, y) =>
  half.z * Math.pow(Math.max(0, 1 - Math.abs(x / half.x) ** power - Math.abs(y / half.y) ** power), 1 / power);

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
  uniform vec3 uTop, uLow, uKey, uGlow; uniform float uDensity, uFace, uBlush, uHat, uAlpha, uRange, uGlowAmt, uCold;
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
    col = mix(col, col * vec3(.68, .92, 1.5) + vec3(0., .012, .05), uCold);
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

  const ask = new THREE.Group(), blue = gloss(0x3f86e0, { emissive: 0x08234a });
  ask.add(stick([[-0.13, 0.13, 0], [-0.08, 0.23, 0], [0.04, 0.25, 0], [0.13, 0.17, 0], [0.11, 0.06, 0], [0.01, 0, 0], [0, -0.07, 0]], 0.055, blue));
  const dot2 = new THREE.Mesh(new THREE.SphereGeometry(0.066, 20, 14), blue); dot2.position.y = -0.21; ask.add(dot2); P.ask = ask;

  const party = new THREE.Group(), tones = [0xe8365c, 0xffcf2e, 0x35bf68, 0x3f86e0, 0x9a74e6].map((c) => gloss(c));
  const bit = new THREE.BoxGeometry(0.18, 0.1, 0.03);
  for (let i = 0; i < 18; i++) party.add(new THREE.Mesh(bit, tones[i % 5]));
  P.party = party;

  const huff = new THREE.Group(), smoke = gloss(0x8a8f9c, { roughness: 0.7, clearcoat: 0 }), puffBall = new THREE.SphereGeometry(1, 18, 14);
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    for (const [x, y, r] of [[0, 0, 0.11], [0.11, 0.08, 0.085], [0.19, -0.01, 0.06]]) { const m = new THREE.Mesh(puffBall, smoke); m.position.set(s * x, y, 0); m.scale.setScalar(r); g.add(m); }
    g.userData.s = s; huff.add(g);
  }
  P.huff = huff;

  const flake = new THREE.Group(), ice = gloss(0x7cc8ff, { emissive: 0x1d5f99 });
  for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI, c = Math.cos(a) * 0.24, d = Math.sin(a) * 0.24; flake.add(stick([[-c, -d, 0], [c, d, 0]], 0.032, ice)); }
  P.flake = flake;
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
  calm:     { eyes: "ball",   brow: 0,    m: [0.15, 0.065, 0.0, 0, 0], arms: [0.12, 0.12], above: null,    blush: 0.7 },
  curious:  { eyes: "ball",   brow: 0.35, m: [0.06, 0.00, 0.08, 0, 0], arms: [0.08, 0.12], above: "ask",   blush: 0.7, open: 1.14 },
  cheer:    { eyes: "arc",    brow: 0,    m: [0.24, 0.11, 0.22, 1, 0], arms: [0.92, 0.92], above: "party", blush: 1.4 },
  cross:    { eyes: "ball",   brow: -1.5, m: [0.13, -0.085, 0.0, 0, 0], arms: [0.24, 0.24], above: "huff", blush: 1.1, open: 0.55, look: [0, -0.1] },
  cold:     { eyes: "ball",   brow: 0.9,  m: [0.14, 0.00, 0.075, 2, 0.8], arms: [-0.36, -0.36], above: "flake", blush: 0.15, open: 0.6 },
};

/** What a mood does to the whole body at time t. Both looks use it. */
function posture(mood, t, moving, wave) {
  const p = { hop: 0, squash: 0, lean: 0, roll: 0, shake: 0, drop: 0, strike: 0, raise: [...LOOK[mood].arms], armx: [0, 0] };
  if (!moving && mood === "alert") { const k = (t % 0.82) / 0.82; p.hop = k < 0.62 ? Math.sin((k / 0.62) * Math.PI) * 0.42 : 0; p.squash = k < 0.62 ? 0.07 * Math.sin((k / 0.62) * Math.PI) : -0.13 * Math.sin(((k - 0.62) / 0.38) * Math.PI); }
  if (mood === "happy") p.roll = Math.sin(t * 1.9) * 0.035;
  if (mood === "proud") { p.lean = -0.1; p.squash += 0.03; }
  if (mood === "sad") { p.lean = 0.1; p.squash -= 0.05; }
  if (mood === "thinking") p.roll = 0.08 + Math.sin(t * 1.1) * 0.02;
  if (mood === "worried") { p.roll = Math.sin(t * 2.6) * 0.07; p.lean = Math.cos(t * 2.6) * 0.05; }
  if (mood === "stressed") p.shake = Math.sin(t * 47) * 0.012;
  if (mood === "sleepy") { p.squash -= 0.09; p.lean = 0.09; p.drop = moving ? 0 : -0.13; }
  if (mood === "curious") { p.roll = 0.17 + Math.sin(t * 0.9) * 0.03; p.lean = 0.07; }
  if (mood === "cheer" && !moving) { const k = (t % 0.6) / 0.6; p.hop = Math.sin(k * Math.PI) * 0.34; p.squash = 0.09 * Math.sin(k * Math.PI) - 0.04; p.roll = Math.sin(t * 5.24) * 0.1; }
  if (mood === "cross") { p.lean = 0.07; p.squash -= 0.025; p.roll = t % 2.4 < 0.7 ? Math.sin((t % 2.4) * 18) * 0.045 : 0; p.armx = [0.35, 0.35]; }
  if (mood === "cold") { p.shake = Math.sin(t * 41) * 0.017; p.squash -= 0.05; p.lean = 0.05; p.armx = [-0.55, -0.55]; }
  p.strike = mood === "working" ? Math.pow(Math.max(0, Math.sin(t * 6.2)), 3) : 0;
  p.squash -= p.strike * 0.025;
  const r = p.raise;
  if (wave || (mood === "alert" && !moving)) { r[1] = 0.86 + Math.sin(t * 13) * 0.09; if (mood === "alert") r[0] = 0.86 + Math.sin(t * 13 + 1.4) * 0.09; }
  if (mood === "working") r[1] = 0.62 - p.strike * 0.34;
  if (mood === "thinking" && !moving) r[1] = 0.93 + Math.max(0, Math.sin(t * 1.3)) * Math.sin(t * 17) * 0.05; // scratches his head
  if (mood === "proud") r.fill(0.42 + Math.sin(t * 3) * 0.02);
  if (mood === "stressed") { r[0] = 0.9 + Math.sin(t * 31) * 0.02; r[1] = 0.9 + Math.sin(t * 29) * 0.02; }
  if (mood === "happy") { r[0] += Math.sin(t * 1.9) * 0.05; r[1] -= Math.sin(t * 1.9) * 0.05; }
  if (mood === "cheer") { r[0] = 0.94 + Math.sin(t * 13) * 0.09; r[1] = 0.94 - Math.sin(t * 13) * 0.09; }
  return p;
}

const FLOATS = ["heart", "bulb", "bolt", "bang", "check", "stars", "fire", "zzz", "flag", "clock", "ask", "party", "huff", "flake"];
/** Floating things: show one, hide the rest, and move the one shown. dt 0 shows it at once. */
function floatStep(P, floats, show, t, dt, hop, strike) {
  const TAU = Math.PI * 2;
  for (const k in floats) {
    const f = dt ? floats[k].to(show === k ? 1 : 0, dt) : show === k ? 1 : 0, o = P[k]; o.visible = f > 0.02; if (!o.visible) continue;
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
    if (k === "ask") o.rotation.y = Math.sin(t * 1.8) * 0.55;
    if (k === "party") { o.position.y = 0; o.children.forEach((b, i) => { const p = (t * 0.55 + i * 0.381 + (i % 3) * 0.11) % 1, x = (((i * 0.618) % 1) - 0.5) * 2.3; b.position.set(x + Math.sin(t * 3 + i) * 0.08, 0.45 - p * 1.0, Math.cos(i * 2.1) * 0.35 + 0.2); b.rotation.set(t * 4 + i, t * 3 + i * 2, i); b.scale.setScalar(Math.min(1, p * 6) * (1 - p * p * p)); }); }
    if (k === "huff") { o.position.y = -0.62; o.children.forEach((g) => { const p = (t / 1.2) % 1; g.position.set(g.userData.s * (0.95 + p * 0.4), p * 0.3, 0.1); g.scale.setScalar(Math.sin(Math.min(1, p * 1.15) * Math.PI) * 1.15 + 0.001); }); }
    if (k === "flake") { o.rotation.z = t * 0.9; o.rotation.y = Math.sin(t * 1.3) * 0.4; }
  }
}

const colorPair = (c, fallback) => (!c ? fallback : Array.isArray(c) ? c : [c.skin ?? fallback[0], c.limb ?? fallback[1]]);
/** Every geometry and material under an object, leaving alone the materials a world's own `skin` made. */
function ownedBy(root) {
  const geos = new Set(), mats = new Set(), theirs = new Set();
  root.traverse((o) => { if (o.userData.fur) o.traverse((c) => theirs.add(c)); if (!o.isMesh) return; geos.add(o.geometry); if (!theirs.has(o)) [].concat(o.material).forEach((m) => mats.add(m)); });
  return { geos, mats };
}

function furAlef(opt = {}) {
  const { tint = "alef", detail = 1, skin = null } = opt;
  const HALFV = new THREE.Vector3(...(opt.half || [HALF.x, HALF.y, HALF.z])), POW = opt.power || POWER, BODY = HALFV.y + (BODY_Y - HALF.y);
  const front = frontOf(HALFV, POW);
  const root = new THREE.Group(), rig = new THREE.Group(), torso = new THREE.Group();
  root.add(rig); rig.add(torso); torso.position.y = BODY;
  const [top, low] = colorPair(opt.colors, TINTS[tint]).map((c) => new THREE.Color(c));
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
        uKey: { value: new THREE.Vector3(-0.45, 0.85, 0.75) }, uGlow: { value: new THREE.Color(0xffa030) }, uGlowAmt: { value: 0 }, uCold: { value: 0 },
        uDensity: { value: density }, uBlush: { value: 1 }, uHat: { value: 0 }, uAlpha: { value: 1 }, uRange: { value: range },
      },
    });
    mats.push(mat);
    // A world with its own materials passes `skin`, which turns the shape into its own mesh.
    if (skin) { const m = skin(src, top.clone().lerp(low, dark), face); m.userData.fur = mat; return m; } // userData.fur marks it as theirs
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; return mesh;
  }

  const body = furry(HALFV, 26, { power: POW, face: 1 }); torso.add(body);
  const U = (body.userData.fur || body.material).uniforms;

  const arms = [-1, 1].map((s) => {
    const pivot = new THREE.Group(); pivot.position.set(s * (HALFV.x - 0.06), 0.02, 0.05);
    const m = furry(new THREE.Vector3(0.17, 0.34, 0.18), 11, { dark: 0.3, len: FUR * 0.85 }); m.position.y = -0.26; pivot.add(m); torso.add(pivot); return pivot;
  });
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => {
    const pivot = new THREE.Group(); pivot.position.set(x * (opt.half ? HALFV.x * 0.55 : 0.56), 0.42, z * 0.27);
    const m = furry(new THREE.Vector3(0.18, 0.26, 0.19), 10, { dark: 0.75, len: FUR * 0.7 }); m.position.y = -0.16; pivot.add(m); rig.add(pivot); return pivot;
  });

  // ---- face
  const ink = gloss(INK, { roughness: 0.12, envMapIntensity: 1.1 });
  const brown = new THREE.MeshPhysicalMaterial({ color: 0x4a2a1e, roughness: 0.85 });
  const EX = opt.eye ? opt.eye[0] : 0.43, EY = opt.eye ? opt.eye[1] : 0.13;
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
  const P = props(), above = new THREE.Group(); above.position.y = HALFV.y + 0.5; torso.add(above);
  P.hat.position.set(0, HALFV.y, 0); P.hat.rotation.z = -0.04; torso.add(P.hat);
  P.hammer.position.set(0.1, -0.56, 0.14); P.hammer.rotation.set(0.35, 0, -1.55); arms[1].add(P.hammer);
  const floats = {}; for (const k of FLOATS) { above.add(P[k]); floats[k] = new Spring(0, 11, 0.55); }

  const shadow = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 2.6), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uK: { value: 1 }, uS: { value: 1 }, uFeet: { value: 1 } },
    vertexShader: `varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }`,
    fragmentShader: `uniform float uK, uS, uFeet; varying vec2 v; void main(){ float d = length(v * vec2(1.3, 1.7)) / uS; float a = .24 * exp(-d * d * 4.);
      vec2 w = v * vec2(1.8, 1.3); // darker where each foot meets the ground
      for (int i = 0; i < 4; i++) { vec2 f = w - vec2(i < 2 ? -.56 : .56, (i == 0 || i == 2) ? -.27 : .27); a += .2 * exp(-dot(f, f) * 26. / uS) * uFeet; } gl_FragColor = vec4(.09, .04, .03, a * uK * smoothstep(1., .8, length(v))); }` }));
  shadow.rotation.x = -Math.PI / 2; shadow.position.y = 0.004; if (opt.shadow !== false) root.add(shadow);

  // ---- motion
  const S = {}; const sp = (k, target, dt, f = 9, z = 0.8) => (S[k] || (S[k] = new Spring(target, f, z))).to(target, dt);
  const st = { mood: "happy", walk: 0, dir: 1, wave: 0, look: [0, 0], talk: 0, above: opt.above, track: false, held: false, at: null, sway: undefined, sit: 0, swim: 0 };
  const random = opt.random || (opt.seed != null ? seeded(opt.seed) : () => Math.random());
  const gaze = new Gaze(random), lids = new Blinker(random), hang = new Hang();
  let t = random() * 9, phase = 0, eyeKind = "ball", swap = -9, pokeAt = -9, changed = -9, windX = 0;
  let shown = null, pending = null, pendingAt = 0, wokeAt = -9;
  let petAt = -9, petted = 0, landedAt = -9, dizzyUntil = -9, wasHeld = false, shiftAt = 3, shift = 0;
  const petPoint = new THREE.Vector3();
  const TAU = Math.PI * 2;

  function step(dt) {
    t += dt;
    // A change of mood is wound up first: he crouches and shuts his eyes, then pops into it.
    const want = moodName(st.mood);
    if (shown === null) shown = want;
    if (want === shown) pending = null;
    else if (want !== pending) { pending = want; pendingAt = t; }
    let wind01 = 0;
    if (pending) {
      const long = pending === "sleepy" ? 0.9 : 0.17; // falling asleep starts with a yawn
      wind01 = clamp((t - pendingAt) / long, 0, 1);
      if (wind01 >= 1) {
        if (shown === "sleepy") wokeAt = t;
        shown = pending; pending = null; wind01 = 0; changed = t; lids.blink(t, 0.12);
        if (shown !== "sleepy" && !opt.calm) S.squash && (S.squash.v += shown === "sad" ? -0.6 : 2.3);
      }
    }
    const mood = shown, L = LOOK[mood], sleepy = mood === "sleepy";
    const yawn = pending === "sleepy" ? Math.sin(wind01 * Math.PI) : 0;
    const stretch = t - wokeAt < 1.1 ? Math.sin(((t - wokeAt) / 1.1) * Math.PI) : 0;

    // picked up, dropped, and walking back to his spot
    const held = !!st.held;
    if (wasHeld && !held) landedAt = t + 1;
    if (!wasHeld && held) lids.blink(t, 0.1);
    wasHeld = held;
    const hit = hang.update(dt, held, st.at && st.at.map(num), st.sway);
    if (hit) {
      landedAt = t;
      if (S.squash) S.squash.v -= Math.min(7, hit * 0.95);
      if (hit > 6.5) dizzyUntil = t + 1.1;
    }
    let walk = st.walk;
    if (!held && !hang.air && Math.abs(walk) < 0.02 && Math.abs(hang.x) > 0.04 && t - landedAt > 1.2 && t > dizzyUntil) {
      walk = -Math.sign(hang.x) * 0.8;
      const nx = hang.x + walk * dt * 0.95; hang.x = Math.sign(nx) === Math.sign(hang.x) ? nx : 0;
    }
    const sitting = !!st.sit && !held && !hang.air, swimming = held ? 0 : +st.swim || 0;
    const walking = !held && !hang.air && Math.abs(walk) > 0.02, speed = Math.abs(walk);
    phase += dt * (5 + speed * 5.5) * (walking ? 1 : 0);
    const dizzy = t < dizzyUntil;

    // being stroked
    const petting = t - petAt < 0.3 && !held;
    if (!petting) petted = Math.max(0, petted - dt * 1.4);
    const pet = sp("pet", petting ? clamp(petted, 0, 1) : 0, dt, 8, 1);

    gaze.update(t, dt, { look: st.look.map(num), track: st.track, base: L.look || null, calm: opt.calm });
    const noticed = t - gaze.noticedAt;
    if (gaze.shifted && noticed > 0.3 && !opt.calm && random() < 0.6) lids.blink(t, 0.13);

    // now and then he moves his weight to the other foot
    if (!opt.calm && t > shiftAt) { shift = random() < 0.35 ? 0 : (random() * 2 - 1) * 0.04; shiftAt = t + 4 + random() * 9; }
    const still = !walking && !held && !sleepy;
    const breathe = Math.sin(t * (sleepy ? 1.5 : 2.3));

    // jump, squash and lean
    const P0 = posture(mood, t, walking || held || hang.air || sitting || swimming > 0, st.wave > 0);
    const jumping = !walking && !held && !hang.air && !sitting && !swimming && mood === "alert", strike = held ? 0 : P0.strike;
    let { hop, lean } = P0, squash = breathe * (sleepy ? 0.035 : 0.014) + P0.squash, roll = P0.roll + (still && !opt.calm ? shift : 0);
    const shake = P0.shake;
    if (pending) { squash -= pending === "sleepy" ? -0.1 * yawn : 0.15 * Math.sin(wind01 * Math.PI * 0.5); lean -= yawn * 0.1; hop = 0; }
    squash += stretch * 0.13;
    if (noticed < 0.35 && !opt.calm && !sleepy) squash += 0.075 * Math.sin((noticed / 0.35) * Math.PI); // sits up
    const pk = t - pokeAt; if (pk < 1.2) squash += -0.16 * Math.exp(-pk * 4) * Math.cos(pk * 17);
    if (held) squash = 0.06 + breathe * 0.01; // hanging stretches him
    if (pet > 0.01) { squash -= pet * (0.05 + Math.sin(t * 9) * 0.008); roll -= pet * clamp(petPoint.x, -1, 1) * 0.11; }
    if (sitting) hop -= 0.25;
    if (swimming) { hop += Math.sin(t * 1.9) * 0.06; lean += 0.22; roll += Math.sin(t * 1.3) * 0.05; }
    if (dizzy) roll += Math.sin(t * 11) * 0.09 * (dizzyUntil - t);
    if (walking) { hop += Math.abs(Math.sin(phase)) * (0.03 + speed * 0.035); squash += Math.cos(phase * 2) * 0.02; roll += Math.sin(phase) * 0.045; lean += 0.05 + speed * 0.05; }
    const q = sp("squash", squash, dt, 26, 0.45), sy = 1 + q, sx = 1 - q * 0.55;
    const drop = held || hang.air ? 0 : P0.drop;
    const bob = sp("hop", hop, dt, 40, 1);
    // he swings around the point the hand holds, at the top of his head
    const R = BODY + HALFV.y, a = hang.angle;
    const sideways = hang.x + Math.sin(a) * R; // across the screen, however far he has turned
    const face = root.rotation.y, cy = Math.cos(face), sny = Math.sin(face);
    rig.position.set(shake + sideways * cy, bob + hang.y + (1 - Math.cos(a)) * R, sideways * sny);
    rig.rotation.z = a;
    torso.position.y = BODY + sp("drop", drop, dt, 6) + (sy - 1) * HALFV.y * (held ? -0.4 : 1);
    torso.scale.set(sx, sy, sx);
    torso.rotation.set(sp("lean", lean, dt, 10) - gaze.head[1].x * 0.07, 0, sp("roll", roll, dt, 12, 0.55) - gaze.head[0].x * 0.045);

    // turn: face the viewer when standing, three-quarters to the side when walking
    const yaw = walking ? Math.sign(walk) * 0.95 : clamp(gaze.head[0].x, -1, 1) * TURN;
    const turn = sp("yaw", yaw, dt, 9, 0.7);
    root.rotation.y = turn + (opt.yaw || 0);
    const spin = S.yaw.v;

    // legs trot in diagonal pairs; asleep they fold away, held they dangle behind the swing
    const dangle = sp("dangle", held || hang.air ? 1 : 0, dt, 14, 0.7);
    const trail = sp("trail", hang.angle * 1.7 - hang.turn * 0.12, dt, 11, 0.22);
    const amp = sp("amp", walking ? 0.42 + speed * 0.25 : 0, dt, 9), sink = S.drop.x * 0.4, apart = hop > 0.12 && !walking;
    legs.forEach((l, i) => {
      const p = phase + (i === 0 || i === 3 ? 0 : Math.PI), side = i % 2 ? 1 : -1;
      l.rotation.x = -Math.sin(p) * amp + dangle * Math.sin(t * 2.1 + i * 1.9) * 0.12;
      l.position.y = 0.42 + Math.max(0, Math.cos(p)) * amp * 0.16 + (apart ? -0.03 : 0) + sink - dangle * 0.07;
      if (sitting) l.rotation.x = i < 2 ? -1.35 + Math.sin(t * 3) * 0.1 : -0.9;
      if (swimming) l.rotation.x = (i < 2 ? 0.35 : 0.5) + (i % 2 ? -1 : 1) * Math.sin(t * (3 + swimming * 7)) * (0.25 + swimming * 0.45);
      l.rotation.z = (apart ? side * 0.22 : 0) + dangle * (side * 0.12 - trail * 0.8);
    });

    // arms
    const raise = P0.raise, hug = clamp(sp("hug", mood === "cold" && !held ? 1 : 0, dt, 9), 0, 1);
    if (pending) raise.fill(pending === "sleepy" ? 0.1 + yawn * 0.85 : 0.02);
    if (stretch) for (let i = 0; i < 2; i++) raise[i] = lerp(raise[i], 1, stretch);
    if (held) for (let i = 0; i < 2; i++) raise[i] = 0.55 + Math.sin(t * 9 + i * 2.4) * 0.07;
    // arms are loose: they lag behind falls and turns
    const lift = sp("flap", clamp(-(hang.vy * 0.06 + S.hop.v * 0.12), -0.3, 0.45), dt, 13, 0.35);
    arms.forEach((arm, i) => {
      const s = i ? 1 : -1;
      arm.position.set(s * (HALFV.x - 0.06 - 0.14 * hug), 0.02 - 0.22 * hug, 0.05 + 0.6 * hug);
      let z = s * (0.22 + (sp("arm" + i, raise[i], dt, 17, 0.5) + lift) * 2.5) + dangle * trail * -0.5;
      let x = walking ? Math.sin(phase + (i ? Math.PI : 0)) * 0.5 : mood === "working" && i ? -0.75 + strike * 0.9 : P0.armx[i] - s * clamp(spin * 0.18, -0.6, 0.6);
      if (swimming) { z = s * (1.15 + Math.sin(t * (1.6 + swimming * 2.2)) * 0.55); x = -0.3; }
      arm.rotation.z = z;
      arm.rotation.x = sp("armx" + i, x, dt, 18, 0.55);
    });
    // eyes: they jump ahead of the body, and change shape behind a blink
    let kind = L.eyes;
    if (pk < 0.9 || pet > 0.45) kind = "arc";
    if (held) kind = "ball";
    if (dizzy) kind = "cross";
    if (sleepy && noticed < 1.6 && !held && pk >= 0.9 && !opt.calm) kind = "ball"; // half awake, to see who it is
    if (yawn > 0.45) kind = "closed";
    if (kind !== eyeKind && t - swap >= 0.2) swap = t;
    let open = lids.update(t, sleepy || gaze.bored);
    if (eyeKind !== "ball") open = 1;
    const w = t - swap; if (w < 0.2) { open = Math.min(open, Math.abs(w - 0.1) / 0.1); if (w >= 0.1) eyeKind = kind; }
    if (eyeKind === "ball") {
      const wide = held || (noticed < 0.7 && !opt.calm) ? 1.13 : 1;
      open *= sp("open", sleepy ? 0.42 : pending ? 1 - wind01 * 0.8 : (L.open || 1) * wide, dt, 15);
    }
    const gx = gaze.eye[0].x, gy = gaze.eye[1].x;
    // the eyes reach the target first, then ease back toward centre as the body catches up
    const lx = clamp(gx * 1.3 - turn / TURN * 0.3, -1.25, 1.25), ly = clamp(gy, -1, 1);
    for (const e of eyes) {
      const shut = eyeKind === "ball" && open < 0.36; // a nearly shut glass eye reads as metal: draw the lid line
      for (const k in e.v) e.v[k].visible = k === (shut ? "closed" : eyeKind);
      const x = e.s * EX + lx * 0.075, y = EY + ly * 0.055;
      e.g.position.set(x, y, front(x, y) + 0.035); e.g.scale.set(1 + (1 - Math.min(1, open)) * 0.12, shut ? 1 : Math.max(0.09, open), 1);
      e.v.ball.userData.look.set(clamp(lx, -1, 1), ly);
      const bk = sp("brow" + e.s, held ? 0.8 : noticed < 0.6 && !opt.calm && !sleepy && !L.brow ? 0.3 : L.brow, dt, 14), vis = clamp(Math.abs(bk) * 3, 0, 1);
      e.brow.visible = vis > 0.05; e.brow.scale.setScalar(vis);
      const up = (mood === "thinking" ? (e.s > 0 ? 0.07 : -0.02) : mood === "curious" ? (e.s > 0 ? 0.11 : -0.02) : 0) + (noticed < 0.7 ? 0.04 : 0);
      const by = EY + 0.27 + ly * 0.03 + sp("bl" + e.s, up + (bk < 0 ? -0.035 : 0.015), dt, 10);
      e.brow.position.set(e.s * EX + lx * 0.06, by, front(EX, by) + 0.05); e.brow.rotation.z = -e.s * bk * 0.38 * (mood === "thinking" || mood === "curious" ? 0.3 : 1);
    }

    // mouth
    let M = pk < 0.9 ? [0.2, 0.1, 0.15, 1, 0] : L.m.slice();
    if (pet > 0.45) M = [0.2, 0.11, 0.02, 0, 0];
    if (held) M = [0.055, 0, 0.1, 0, 0];
    if (dizzy) M = [0.15, 0, 0, 0, 1];
    if (yawn > 0.05) M = [0.05 + yawn * 0.07, 0, yawn * 0.21, 0, 0];
    if (st.talk > 0) { const v = Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.sin(t * 4.7)); M[0] = lerp(Math.max(M[0], 0.12), 0.1, v * 0.4); M[2] = Math.max(M[2] * 0.6, v * 0.13); }
    if (sleepy && !held && pk >= 0.9) M[2] = 0.05 + breathe * 0.022;
    const mu = mouth.material.uniforms;
    ["uW", "uC", "uO", "uT", "uWob"].forEach((k, i) => { mu[k].value = i === 3 ? (M[3] === 2 ? 2 : sp(k, M[3], dt, 16)) : sp(k, M[i], dt, i === 2 ? 24 : 16, 0.7); });
    mouth.position.set(lx * 0.018, ly * 0.014, 0);
    mu.uO.value = Math.max(0, mu.uO.value); mu.uTime.value = t;

    tear.visible = mood === "sad" && !held && t - changed > 0.6;
    if (tear.visible) { const p = (t % 2.6) / 2.6, y = EY - 0.2 - p * p * 0.62; tear.position.set(-EX - 0.02, y, front(EX, Math.max(y, -0.6)) + 0.07); tear.scale.setScalar(Math.min(1, p * 5) * (1 - Math.pow(p, 8))); tear.scale.y *= 1.35; }

    // props
    const hat = sp("hat", L.hat ? 1 : 0, dt, 13, 0.55); P.hat.visible = hat > 0.02; P.hat.scale.setScalar(Math.max(0.001, hat)); P.hat.position.y = HALFV.y + 0.03 + (1 - hat) * 0.8;
    P.hammer.visible = hat > 0.02; P.hammer.scale.setScalar(Math.max(0.001, hat)); U.uHat.value = clamp(hat, 0, 1);
    const show = st.above !== undefined ? st.above : L.above;
    // what floats over him trails his sway, a little late
    above.position.set(sp("abx", torso.rotation.z * -1.4 - hang.angle, dt, 7, 0.3) * 0.3, HALFV.y + 0.5 + hat * 0.42 + sp("aby", -S.hop.v * 0.05, dt, 9, 0.3), 0);
    above.rotation.y = -root.rotation.y * 0.85;
    floatStep(P, floats, show, t, dt, hop, strike);
    const warm = sp("warm", show === "fire" ? 0.9 : show === "bulb" ? 0.35 : 0, dt), cold = clamp(sp("cold", mood === "cold" ? 1 : 0, dt, 5), 0, 1); mats.forEach((m) => { m.uniforms.uGlowAmt.value = warm; m.uniforms.uCold.value = cold; });
    U.uBlush.value = sp("blush", pk < 1.2 || pet > 0.45 ? 1.5 : L.blush, dt, 5);
    if (pk < 1.5) poke.w = 0.2 * Math.exp(-pk * 5) * Math.cos(pk * 15);
    else if (pet > 0.01) poke.set(petPoint.x, petPoint.y, petPoint.z, pet * 0.085); // the fur parts under the hand
    else poke.w = 0;

    // fur trails behind movement
    windX = lerp(windX, clamp(-(S.roll.v || 0) * 0.35 - hang.vx * 0.2 - hang.turn * 0.2 - spin * 0.16, -1, 1), Math.min(1, dt * 12));
    wind.set(windX + Math.sin(t * 1.3) * 0.08, clamp(-(S.hop.v + hang.vy) * 0.28, -1, 1), walking ? -0.7 * speed : 0);
    const air = S.hop.x + hang.y; shadow.position.set((hang.x + Math.sin(hang.angle) * R) * Math.cos(root.rotation.y), 0.004, (hang.x + Math.sin(hang.angle) * R) * Math.sin(root.rotation.y));
    const sm = shadow.material.uniforms; sm.uK.value = clamp(1 - air * 0.6, 0.25, 1); sm.uS.value = 1 + Math.min(1.2, air * 0.3); sm.uFeet.value = clamp(1 - air * 4, 0, 1);
    root.scale.setScalar(opt.size || 1);
  }

  // What this Alef made, listed now, before a world hangs its own things on him.
  const owned = ownedBy(root);
  return {
    object: root, root, body, torso, rig, arms, legs, half: HALFV, front, state: st,
    step(dt) { if (!(dt > 0)) return; if (dt > 0.25) dt = 0.25; const n = Math.max(1, Math.ceil(dt / 0.012)); for (let i = 0; i < n; i++) step(dt / n); },
    set(o) { Object.assign(st, o); },
    poke(p) {
      pokeAt = t; if (p) poke.set(p.x, p.y, p.z, 0); else poke.set(0, 0, 9, 0);
      if (p && S.roll) S.roll.v += clamp(p.x, -1, 1) * 1.1; // rocks away from the finger
    },
    /** Call as a hand moves over him, with the point in the space of `body`. */
    pet(p) {
      if (t - petAt < 0.3) petted = Math.min(1.3, petted + petPoint.distanceTo(p) * 0.7); else petted = Math.min(petted, 0.3);
      petPoint.copy(p); petAt = t;
    },
    /** A few numbers about how he stands now, for tests and tools. */
    pose() {
      return { mood: shown, x: hang.x, y: hang.y + (S.hop?.x || 0), swing: hang.angle, squash: S.squash?.x || 0, yaw: S.yaw?.x || 0,
        gaze: [gaze.eye[0].x, gaze.eye[1].x], bored: gaze.bored, eyes: eyeKind, arms: arms.map((a) => a.rotation.z) };
    },
    alpha(a) { mats.forEach((m) => { m.uniforms.uAlpha.value = a; m.transparent = a < 1; }); },
    dispose() { owned.geos.forEach((g) => g.dispose()); new Set([...owned.mats, ...mats]).forEach((m) => m.dispose()); root.removeFromParent(); },
  };
}

// ---- the satchel body. It takes three.js as an argument, so it also runs in worlds built on an older one.
const CLAY = { skin: 0xc46f57, limb: 0xab5a46, pack: 0x7a4326, flap: 0x93552f, gold: 0xe0a93a, ink: 0x15100f, canvas: 0xd9d2c2, wood: 0x6a4229, red: 0xc3261d, white: 0xf2efe8 };
const MOUTHS = { happy: "smile", thinking: "flat", working: "flat", alert: "grin", proud: "grin", sad: "frown", worried: "wavy", stressed: "grit", sleepy: "o", calm: "smile", curious: "o", cheer: "grin", cross: "frown", cold: "grit" };
const BLUSH = { happy: 1, alert: 1, proud: 1, stressed: 1, cheer: 1, cross: 1, cold: 2 };

function satchelAlef(T, opt, modern) {
  const hexOf = (c) => (typeof c === "number" ? c : new T.Color(c).getHex());
  const C = { ...CLAY };
  if (opt.tint && opt.tint !== "alef" && TINTS[opt.tint]) [C.skin, C.limb] = TINTS[opt.tint];
  if (Array.isArray(opt.colors)) { C.skin = opt.colors[0]; C.limb = opt.colors[1] ?? opt.colors[0]; } else Object.assign(C, opt.colors);
  for (const k in C) C[k] = hexOf(C[k]);
  const paper = !!opt.paper, detail = opt.detail ?? 1, geos = [], mats = [];
  const half = opt.half || [1.02, 0.66, 0.62], power = opt.power || 3.3, HY = half[1], BODY = HY + 0.3;
  const front = frontOf({ x: half[0], y: HY, z: half[2] }, power);
  const EX = opt.eye ? opt.eye[0] : 0.43, EY = opt.eye ? opt.eye[1] : 0.13, EZ = opt.half || opt.eye ? front(EX, EY) - 0.01 : 0.6, FZ = opt.half ? half[2] - 0.62 : 0;
  let mat = opt.material;
  if (!mat) { mat = modern ? new T.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }) : new T.MeshLambertMaterial({ vertexColors: true }); mats.push(mat); }

  const lin = (v) => (v < 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4));
  function paint(geo, hex) {
    if (paper && geo.index) geo = geo.toNonIndexed();
    if (paper) geo.computeVertexNormals();
    const c = new T.Color().setRGB(((hex >> 16) & 255) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255), n = geo.attributes.position.count, a = new Float32Array(n * 3);
    if (opt.linear) { c.r = lin(c.r); c.g = lin(c.g); c.b = lin(c.b); }
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    geo.setAttribute("color", new T.BufferAttribute(a, 3)); return geo;
  }
  /* a puffed ball: pow 2 is an ellipsoid, higher is boxier */
  function ball(at, r, hex, seg = 16, pow = 2) {
    if (paper) seg = Math.max(3, Math.round(seg / 4));
    if (detail < 1) seg = Math.max(4, Math.round(seg * lerp(0.5, 1, detail)));
    const geo = new T.SphereGeometry(1, seg * 2, seg), p = geo.attributes.position, nn = geo.attributes.normal, w = new T.Vector3();
    const q = (x, h) => (Math.sign(x) * Math.pow(Math.abs(x), pow - 1)) / h;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i); const k = Math.pow(Math.pow(Math.abs(x), pow) + Math.pow(Math.abs(y), pow) + Math.pow(Math.abs(z), pow), -1 / pow);
      x *= k; y *= k; z *= k; w.set(q(x, r[0]), q(y, r[1]), q(z, r[2])).normalize();
      p.setXYZ(i, at[0] + x * r[0], at[1] + y * r[1], at[2] + z * r[2]); nn.setXYZ(i, w.x, w.y, w.z);
    }
    return paint(geo, hex);
  }
  function tube(pts, r, hex, closed) {
    const v = pts.map((p) => new T.Vector3(p[0], p[1], p[2]));
    return paint(new T.TubeGeometry(new T.CatmullRomCurve3(v, !!closed, "catmullrom", closed ? 0.5 : 0), pts.length * (paper ? 2 : 5), r, paper ? 5 : 8, !!closed), hex);
  }
  function ring(at, rx, ry, rz, r, hex) { /* an oval hoop lying flat (rz) or facing front (ry) */
    const pts = []; for (let i = 0; i < 16; i++) { const a = (i / 16) * Math.PI * 2; pts.push([at[0] + Math.cos(a) * rx, at[1] + Math.sin(a) * ry, at[2] + Math.sin(a) * rz]); }
    return tube(pts, r, hex, true);
  }
  function slab(w, h, d, x, y, z, hex) { const b = new T.BoxGeometry(w, h, d); b.translate(x, y, z); return paint(b, hex); }
  function merge(list) {
    let n = 0, k = 0; const out = new T.BufferGeometry();
    list = list.map((q) => { const f = q.index ? q.toNonIndexed() : q; if (f !== q) q.dispose(); n += f.attributes.position.count; return f; });
    const P = new Float32Array(n * 3), N = new Float32Array(n * 3), Q = new Float32Array(n * 3);
    for (const q of list) { P.set(q.attributes.position.array, k); N.set(q.attributes.normal.array, k); Q.set(q.attributes.color.array, k); k += q.attributes.position.array.length; q.dispose(); }
    out.setAttribute("position", new T.BufferAttribute(P, 3)); out.setAttribute("normal", new T.BufferAttribute(N, 3)); out.setAttribute("color", new T.BufferAttribute(Q, 3));
    geos.push(out); return out;
  }
  function part(into, list, at) {
    const o = new T.Group(), m = new T.Mesh(merge(list), mat); if (at) o.position.set(at[0], at[1], at[2]);
    m.castShadow = opt.shadow !== false; o.add(m); into.add(o); return o;
  }

  const kit = opt.kit || "", root = new T.Group(), rig = new T.Group(), torso = new T.Group(); root.add(rig);
  torso.position.y = BODY; rig.add(torso);
  const body = [ball([0, 0, 0], half, C.skin, 28, power)];
  if (kit === "diver") {
    body.push(ball([-0.27, 0.02, -0.85], [0.24, 0.52, 0.24], 0xf2b824, 14, 2.6), ball([0.27, 0.02, -0.85], [0.24, 0.52, 0.24], 0xf2b824, 14, 2.6),
      ring([-0.27, 0.2, -0.85], 0.25, 0, 0.25, 0.03, C.ink), ring([0.27, 0.2, -0.85], 0.25, 0, 0.25, 0.03, C.ink), ball([0, 0.6, -0.85], [0.34, 0.07, 0.08], 0xb9c4d2, 8, 3),
      ring([0, -0.5, 0], 1.0, 0, 0.66, 0.085, C.gold), ring([0, 0.04, 0.74], 0.9, 0.56, 0, 0.07, C.gold));
    for (let i = 0; i < 8; i++) { const a = ((i + 0.5) / 8) * Math.PI * 2; body.push(ball([Math.cos(a) * 0.9, 0.04 + Math.sin(a) * 0.56, 0.81], [0.05, 0.05, 0.05], 0xf7d98a, 6)); }
  } else {
    body.push(ball([0, 0.02, -0.72], [0.5, 0.42, 0.2], C.pack, 14, 5), ball([0, 0.4, -0.74], [0.54, 0.13, 0.22], C.flap, 12, 4), ball([0, -0.12, -0.9], [0.3, 0.17, 0.08], C.flap, 10, 5), ball([0, 0.12, -0.93], [0.09, 0.09, 0.04], C.gold, 8),
      tube([[-0.62, 0.52, -0.98], [0.62, 0.56, -0.98]], 0.13, C.canvas), tube([[0.3, 0.3, -0.86], [0.5, 1.12, -0.9]], 0.033, C.wood), ball([0.53, 1.25, -0.9], [0.075, 0.17, 0.075], C.red, 10));
    for (const q of [-1, 1]) {
      body.push(tube([[q * 0.42, 0.5, -0.6], [q * 0.56, 0.69, -0.1], [q * 0.6, 0.52, 0.42], [q * 0.66, 0.1, 0.55], [q * 0.7, -0.3, 0.4]], 0.05, C.pack));
      body.push(ball([q * 0.62, 0.54 + q * 0.02, -0.98], [0.02, 0.13, 0.13], C.canvas, 8));
    }
  }
  const bodyMesh = part(torso, body).children[0];
  if (kit === "courier") part(torso, [ball([0, 0.66, -0.02], [0.56, 0.3, 0.46], 0xc4513a, 14, 2.5), ball([0, 0.6, 0.36], [0.44, 0.045, 0.32], 0x9f3d2a, 12, 2.4), ring([0, 0.6, -0.02], 0.55, 0, 0.45, 0.045, 0x9f3d2a), ball([0, 0.96, -0.02], [0.13, 0.13, 0.13], C.canvas, 8), slab(0.24, 0.16, 0.03, 0, 0.74, 0.42, C.white), slab(0.07, 0.07, 0.035, 0, 0.735, 0.424, 0xc4513a)]);
  if (kit === "driver") part(torso, [ball([0, 0.68, -0.04], [0.62, 0.17, 0.54], 0x4b4f5c, 14, 2.4), ball([0, 0.61, 0.38], [0.42, 0.04, 0.24], 0x3a3e49, 12, 2.4), ball([0, 0.85, -0.04], [0.06, 0.03, 0.06], 0x3a3e49, 6)]);
  if (kit === "guide") part(torso, [ball([0, 0.68, 0], [0.86, 0.045, 0.72], 0xe6cf9a, 16, 2.2), ball([0, 0.8, 0], [0.5, 0.24, 0.44], 0xeed9a8, 14, 2.6), ring([0, 0.73, 0], 0.51, 0, 0.45, 0.05, 0x6a0236)]);
  const smilePts = []; for (let i = 0; i <= 8; i++) { const u = (i / 8) * 2 - 1; smilePts.push([u * 0.17, -0.2 + u * u * 0.08, 0.63 + FZ]); }
  const smile = part(torso, [tube(smilePts, 0.026, C.ink)]);

  const eyes = [-1, 1].map((s) => part(torso, [ball([0, 0, 0], [0.15, 0.2, 0.08], C.ink, 14), ball([-0.04, 0.08, 0.07], [0.045, 0.055, 0.02], C.white, 8)], [s * EX, EY, EZ]));
  const arms = [-1, 1].map((s) => {
    const list = [ball([0, -0.26, 0], [0.17, 0.34, 0.18], C.limb, 14, 2.6)];
    if (kit === "diver") list.push(ring([0, -0.08, 0], 0.2, 0, 0.21, 0.045, C.gold));
    return part(torso, list, [s * (half[0] - 0.06), 0.02, 0.05]);
  });
  const hand = new T.Group(); hand.position.set(0, -0.52, 0.06); arms[1].add(hand);
  if (kit === "courier") {
    part(hand, [tube([[0, 0.02, 0], [0, -0.12, 0]], 0.025, C.ink), ball([0, -0.16, 0], [0.13, 0.05, 0.13], C.ink, 8, 3), ball([0, -0.46, 0], [0.14, 0.05, 0.14], C.ink, 8, 3), slab(0.03, 0.28, 0.03, -0.1, -0.31, -0.1, C.ink), slab(0.03, 0.28, 0.03, 0.1, -0.31, -0.1, C.ink), slab(0.03, 0.28, 0.03, -0.1, -0.31, 0.1, C.ink), slab(0.03, 0.28, 0.03, 0.1, -0.31, 0.1, C.ink)]);
    const gl = new T.Mesh(new T.BoxGeometry(0.17, 0.26, 0.17), new T.MeshBasicMaterial({ color: 0xf6d27a })); gl.position.y = -0.31; hand.add(gl); geos.push(gl.geometry); mats.push(gl.material);
  }
  let flag = null;
  if (kit === "guide") {
    flag = new T.Group(); hand.add(flag); flag.rotation.x = Math.PI; /* he holds it up, so the arm is raised and the pole turns with it */
    part(flag, [tube([[0, -0.2, 0], [0, 1.5, 0]], 0.03, C.wood), slab(0.62, 0.4, 0.03, 0.33, 1.26, 0, 0x6a0236), ball([0, 1.54, 0], [0.06, 0.06, 0.06], C.gold, 8), slab(0.07, 0.24, 0.036, 0.33, 1.26, 0, C.white)]);
  }
  const legs = [[-1, 1], [1, 1], [-1, -1], [1, -1]].map(([x, z]) => {
    const list = [ball([0, -0.16, 0], [0.18, 0.27, 0.19], C.limb, 12, 2.6)];
    if (kit === "diver" && z < 0) list.push(ball([0, -0.42, 0.24], [0.24, 0.05, 0.46], 0x20c1b0, 10, 3), ball([0, -0.38, 0], [0.2, 0.08, 0.2], 0x17968a, 8, 3));
    return part(rig, list, [x * (opt.half ? half[0] * 0.55 : 0.56), 0.42, z * 0.27]);
  });
  let glass = null;
  if (kit === "diver") {
    glass = new T.Mesh(merge([ball([0, 0.06, 0.04], [1.13, 0.76, 0.8], 0xffffff, 24, 3)]), new T.MeshPhongMaterial({ color: 0xcff6ff, transparent: true, opacity: 0.11, shininess: 140, specular: 0xffffff, depthWrite: false }));
    mats.push(glass.material); glass.renderOrder = 3; torso.add(glass);
  }

  // ---- faces and floating things, built the first time a mood asks for them
  let F = null, P = null, floats = null, above = null, owned = null;
  function faces() {
    const zf = (x, y) => (opt.half ? front(x, y) : front(x, y) - 0.01);
    const curve = (fn, r, w, n = 10) => { const pts = []; for (let i = 0; i <= n; i++) { const u = (i / n) * 2 - 1, x = u * w, y = fn(u); pts.push([x, y, zf(x, y) + 0.03]); } return tube(pts, r, C.ink); };
    const BROWN = 0x3a1f16, cx = 0.62 * (half[0] / 1.02);
    const eye = [-1, 1].map((s) => {
      const at = [s * EX, EY, EZ + 0.07], line = (pts, r = 0.036) => tube(pts, r, C.ink);
      return {
        arc: part(torso, [line([[-0.14, -0.05, 0], [-0.08, 0.055, 0.01], [0, 0.09, 0.015], [0.08, 0.055, 0.01], [0.14, -0.05, 0]])], at),
        closed: part(torso, [line([[-0.14, 0.03, 0], [-0.07, -0.035, 0.01], [0, -0.055, 0.015], [0.07, -0.035, 0.01], [0.14, 0.03, 0]], 0.03)], at),
        cross: part(torso, [line([[-0.1, 0.1, 0], [0.1, -0.1, 0]]), line([[-0.1, -0.1, 0], [0.1, 0.1, 0]])], at),
        squint: part(torso, [line([[s * 0.12, 0.11, 0], [-s * 0.1, 0, 0]]), line([[s * 0.12, -0.11, 0], [-s * 0.1, 0, 0]])], at),
        brow: part(torso, [tube([[-0.11, 0, 0], [0, 0.025, 0.012], [0.11, 0, 0]], 0.034, BROWN), ball([-0.11, 0, 0], [0.034, 0.034, 0.034], BROWN, 6), ball([0.11, 0, 0], [0.034, 0.034, 0.034], BROWN, 6)], [s * EX, EY + 0.29, zf(EX, EY + 0.29) + 0.05]),
        cheek: part(torso, [ball([0, 0, 0], [0.12, 0.07, 0.02], 0xe4453c, 10)], [s * cx, -0.11, zf(cx, -0.11) + 0.01]),
        frost: part(torso, [ball([0, 0, 0], [0.12, 0.07, 0.02], 0x6f9fe0, 10)], [s * cx, -0.11, zf(cx, -0.11) + 0.01]),
      };
    });
    const z = zf(0, -0.22);
    const shape = new T.Shape(); shape.moveTo(-0.19, 0); shape.lineTo(0.19, 0); shape.absellipse(0, 0, 0.19, 0.17, 0, Math.PI, true);
    const m = {
      smile,
      grin: part(torso, [paint(new T.ShapeGeometry(shape, 24), 0x3c100d), ball([0, -0.11, 0.004], [0.09, 0.045, 0.02], 0xe0565a, 8), slab(0.27, 0.035, 0.012, 0, -0.019, 0.006, C.white)], [0, -0.17, z + 0.028]),
      o: part(torso, [ball([0, 0, 0], [0.07, 0.085, 0.035], 0x3c100d, 12)], [0, -0.23, z + 0.015]),
      frown: part(torso, [curve((u) => -0.2 - u * u * 0.1, 0.028, 0.17)]),
      flat: part(torso, [curve((u) => -0.23 + u * 0.012, 0.028, 0.11)]),
      wavy: part(torso, [curve((u) => -0.23 + Math.sin(u * 8) * 0.03, 0.027, 0.19, 24)]),
      grit: part(torso, [slab(0.34, 0.13, 0.02, 0, 0, 0, C.white), tube([[-0.17, 0.065, 0.012], [0.17, 0.065, 0.012], [0.17, -0.065, 0.012], [-0.17, -0.065, 0.012]], 0.02, C.ink, true), tube([[-0.17, 0, 0.014], [0.17, 0, 0.014]], 0.009, C.ink), slab(0.014, 0.12, 0.01, -0.06, 0, 0.012, C.ink), slab(0.014, 0.12, 0.01, 0.06, 0, 0.012, C.ink)], [0, -0.24, z + 0.022]),
    };
    const tear = part(torso, [ball([0, 0, 0], [0.058, 0.085, 0.05], 0x7cc4ff, 12)], [-EX, EY - 0.3, zf(EX, EY - 0.3) + 0.07]);
    return { eye, m, tear };
  }
  const kitHat = kit === "courier" || kit === "driver" || kit === "guide", mayHat = !kitHat && kit !== "diver" && T === THREE;
  function things() {
    P = props(); above = new T.Group(); torso.add(above); floats = {};
    for (const k of FLOATS) { above.add(P[k]); floats[k] = new Spring(0, 11, 0.55); P[k].visible = false; }
    torso.add(P.hat); P.hat.rotation.z = -0.04; P.hammer.position.set(0.1, -0.56, 0.14); P.hammer.rotation.set(0.35, 0, -1.55); arms[1].add(P.hammer);
    P.hat.visible = P.hammer.visible = false;
    owned = [ownedBy(above), ownedBy(P.hat), ownedBy(P.hammer)];
  }

  // ---- poses, all read from the caller's clock
  const st = { mood: "calm", walk: 0, wave: 0, look: [0, 0], talk: 0, track: false, sit: 0, swim: 0, above: opt.above };
  let pokeAt = -9, changed = -9, lastMood = "calm", clock = 0, weight = 1, dtNow = 0, phase = 0;
  const blink = (t) => { const b = (t + 1.3) % 3.7, lid = b < 0.16 ? Math.max(0.1, Math.abs(b - 0.08) / 0.08) : 1; eyes[0].scale.y = eyes[1].scale.y = lid; };
  const breathe = (t) => { const b = Math.sin(t * 2.3) * 0.012; torso.scale.set(1 - b * 0.5, 1 + b, 1 - b * 0.5); };
  function idle(t, wave, nod) {
    wave = wave || 0; rig.position.set(0, 0, 0); rig.rotation.set(0, 0, 0); torso.position.y = BODY; torso.rotation.set(nod || 0, 0, Math.sin(t * 6) * 0.03 * wave);
    breathe(t); blink(t); arms[0].rotation.set(0, 0, -0.5 - wave * (2 + Math.sin(t * 12) * 0.25)); arms[1].rotation.set(0, 0, flag ? 2.75 + Math.sin(t * 2) * 0.05 : 0.5);
    legs.forEach((l) => l.rotation.set(0, 0, 0));
  }
  function walk(t, ph, k) {
    idle(t, 0, 0.06 * k); const a = ph * Math.PI, s = Math.sin(a);
    legs[0].rotation.x = legs[3].rotation.x = s * 0.75 * k; legs[1].rotation.x = legs[2].rotation.x = -s * 0.75 * k;
    arms[0].rotation.x = -s * 0.7 * k; if (!flag) arms[1].rotation.x = s * (kit === "courier" ? 0.25 : 0.7) * k;
    torso.rotation.z = Math.cos(a) * 0.05 * k; torso.position.y = BODY + Math.abs(Math.cos(a)) * 0.07 * k;
  }
  function sit(t, lean, hold, wave) {
    idle(t, wave || 0, (hold || 0) * 0.22); rig.position.y = -0.42 + 0.17; torso.position.y = BODY - 0.06; torso.rotation.z += lean || 0;
    legs[0].rotation.x = legs[1].rotation.x = -1.35 + Math.sin(t * 3) * 0.12; legs[2].rotation.x = legs[3].rotation.x = -0.9;
    if (!wave) arms[0].rotation.set(-0.7 * (hold || 0), 0, -0.5 - 0.25 * (hold || 0)); arms[1].rotation.set(-0.7 * (hold || 0), 0, 0.5 + 0.25 * (hold || 0));
  }
  function swim(t, k, wave) {
    idle(t, wave || 0, 0); const f = 3 + k * 7, s = Math.sin(t * f), am = 0.25 + k * 0.45;
    legs[2].rotation.x = 0.5 + s * am; legs[3].rotation.x = 0.5 - s * am; legs[0].rotation.x = 0.35 - s * am * 0.5; legs[1].rotation.x = 0.35 + s * am * 0.5;
    const k2 = Math.sin(t * (1.6 + k * 2.2)); if (!wave) arms[0].rotation.set(-0.3, 0, -1.15 - k2 * 0.55); arms[1].rotation.set(-0.3, 0, 1.15 + k2 * 0.55);
    torso.rotation.z = Math.sin(t * 1.3) * 0.05;
  }

  /* lays the mood over whatever pose was just set; `moving` keeps the jumps out of walking, sitting and swimming */
  function feel(t, moving) {
    const mood = moodName(st.mood), since = clock - pokeAt, poked = since >= 0 && since < 0.9, L = LOOK[mood];
    const talking = st.talk > 0, lx = clamp(st.look[0], -1, 1), ly = clamp(st.look[1], -1, 1);
    if (mood === "calm" && !poked && !talking && !lx && !ly && !F && !st.above) return;
    if (!F) F = faces();
    const w = mood === "calm" ? 0 : weight, Q = posture(mood, t, moving);
    rig.position.x += Q.shake * w; rig.position.y += Q.hop * w;
    torso.rotation.x += Q.lean * w; torso.rotation.z += Q.roll * w;
    const hug = mood === "cold" ? w : 0;
    for (let i = 0; i < 2; i++) {
      const s = i ? 1 : -1;
      arms[i].position.set(s * (half[0] - 0.06 - 0.14 * hug), 0.02 - 0.22 * hug, 0.05 + 0.6 * hug);
      if (i && flag) continue;
      arms[i].rotation.z += s * (Q.raise[i] - 0.12) * 2.4 * w; arms[i].rotation.x += (mood === "working" && i ? -0.75 + Q.strike * 0.9 : Q.armx[i]) * w;
    }
    let sq = Q.squash * w;
    if (poked) sq += -0.16 * Math.exp(-since * 4) * Math.cos(since * 17);
    const c = clock - changed; if (c >= 0 && c < 0.5) sq += 0.12 * Math.sin((c / 0.5) * Math.PI * 2) * (1 - c / 0.5);
    torso.scale.y *= 1 + sq; torso.scale.x *= 1 - sq * 0.55; torso.scale.z *= 1 - sq * 0.55;
    torso.position.y += sq * HY + Q.drop * w;

    const kind = poked ? "arc" : L.eyes, look = L.look && !st.track ? L.look : [lx, ly];
    const open = mood === "curious" ? 1.12 : mood === "cross" || mood === "cold" ? 0.6 : mood === "sad" ? 0.8 : 1;
    F.eye.forEach((v, i) => {
      const s = i ? 1 : -1, x = s * EX + look[0] * 0.075, y = EY + look[1] * 0.055;
      eyes[i].visible = kind === "ball"; eyes[i].position.set(x, y, EZ + Math.abs(look[0]) * 0.006); eyes[i].scale.y *= kind === "ball" ? open : 1;
      for (const k of ["arc", "closed", "cross", "squint"]) { v[k].visible = kind === k; v[k].position.set(x, y, EZ + 0.07); }
      const bk = L.brow, lift = mood === "thinking" ? (s > 0 ? 0.07 : -0.02) : mood === "curious" ? (s > 0 ? 0.11 : -0.02) : bk < 0 ? -0.035 : 0.015;
      v.brow.visible = !poked && Math.abs(bk) > 0.1; v.brow.position.x = s * EX + look[0] * 0.06; v.brow.position.y = EY + 0.29 + look[1] * 0.03 + lift;
      v.brow.rotation.z = -s * bk * 0.38 * (mood === "thinking" || mood === "curious" ? 0.3 : 1);
      v.cheek.visible = BLUSH[mood] === 1 || poked; v.frost.visible = BLUSH[mood] === 2 && !poked;
    });
    const mouth = poked || talking ? "grin" : MOUTHS[mood];
    for (const k in F.m) F.m[k].visible = k === mouth;
    F.m.grin.scale.set(1, 1, 1); F.m.smile.scale.set(1, 1, 1); F.m.o.scale.set(1, 1, 1); F.m.smile.position.y = 0;
    if (mood === "happy") { F.m.smile.scale.set(1.3, 1.25, 1); F.m.smile.position.y = 0.05; }
    if (mood === "cheer") F.m.grin.scale.set(1.15, 1.15, 1);
    if (mood === "alert") F.m.grin.scale.set(1, 1.1 + Math.sin(t * 9) * 0.08, 1);
    if (talking && !poked) { const v = Math.abs(Math.sin(t * 11)) * (0.6 + 0.4 * Math.sin(t * 4.7)); F.m.grin.scale.set(0.75, 0.2 + v * 0.7, 1); }
    if (mood === "sleepy") F.m.o.scale.setScalar(0.65 + Math.sin(t * 1.5) * 0.2);
    F.tear.visible = mood === "sad";
    if (F.tear.visible) { const p = (t % 2.6) / 2.6, y = EY - 0.2 - p * p * 0.5; F.tear.position.set(-EX - 0.02, y, front(EX, Math.max(y, -0.55)) + 0.07); F.tear.scale.setScalar(Math.min(1, 0.4 + p * 3) * (1 - Math.pow(p, 8))); }

    // hard hat and floating things, only where the world runs the same three.js as this file
    const show = st.above !== undefined ? st.above : L.above, hat = L.hat && mayHat ? (w || 0) : 0;
    if (T !== THREE || (!show && !hat && !P)) return;
    if (!P) things();
    P.hat.visible = hat > 0.02; P.hat.position.y = HY + 0.03 + (1 - hat) * 0.8; P.hat.scale.setScalar(Math.max(0.001, hat));
    P.hammer.visible = hat > 0.02 && !hand.children.length; P.hammer.scale.setScalar(Math.max(0.001, hat));
    above.position.y = HY + 0.5 + Math.max(hat * 0.42, kitHat ? 0.34 : 0); above.rotation.y = -root.rotation.y * 0.85;
    floatStep(P, floats, show, t, dtNow, Q.hop, Q.strike);
  }

  const A = {
    object: root, root, rig, torso, arms, legs, hand, glass, body: bodyMesh, half: new T.Vector3(half[0], HY, half[2]), front, state: st, height: 1.65,
    /* standing; wave 0..1 lifts the left arm, nod tips him forward */
    idle(t, wave, nod) { clock = t; idle(t, wave, nod); feel(t, false); },
    /* phase in steps (one step per unit), k 0..1 is how fast */
    walk(t, ph, k) { clock = t; walk(t, ph, k); feel(t, true); },
    /* sitting on something at y = 0; hold 0..1 is how hard he grips, wave lifts the left arm */
    sit(t, lean, hold, wave) { clock = t; sit(t, lean, hold, wave); feel(t, true); },
    /* afloat: k 0..1 is how hard he kicks */
    swim(t, k, wave) { clock = t; swim(t, k, wave); feel(t, true); },
    set(o) { Object.assign(st, o); },
    poke() { pokeAt = clock; },
    /* for worlds that would rather give him time steps and let him choose the pose */
    step(dt) {
      dt = Math.min(dt, 0.25); clock += dt; dtNow = dt;
      const mood = moodName(st.mood); if (mood !== lastMood) { lastMood = mood; changed = clock; weight = 0; }
      weight = Math.min(1, weight + dt * 4);
      const speed = Math.abs(st.walk), walking = speed > 0.02;
      if (walking) phase += dt * (1.6 + speed * 1.8);
      if (+st.swim) A.swim(clock, +st.swim, st.wave); else if (st.sit) A.sit(clock, 0, 0, st.wave);
      else if (walking) A.walk(clock, phase, Math.min(1, speed)); else A.idle(clock, st.wave > 0 ? 1 : 0);
      const yaw = walking ? Math.sign(st.walk) * 0.95 : clamp(st.look[0], -1, 1) * 0.34;
      root.rotation.y += (yaw + (opt.yaw || 0) - root.rotation.y) * Math.min(1, dt * 7);
    },
    alpha(a) { mats.forEach((m) => { m.opacity = a; m.transparent = a < 1; }); },
    dispose() {
      // his own materials and, when a mood built them, those of the floating things
      new Set([...geos, ...(owned || []).flatMap((o) => [...o.geos])]).forEach((g) => g.dispose());
      new Set([...mats, ...(owned || []).flatMap((o) => [...o.mats])]).forEach((m) => m.dispose());
      if (root.parent) root.parent.remove(root);
    },
  };
  if (opt.size) root.scale.setScalar(opt.size);
  A.idle(0); return A;
}

/**
 * @param {{look?: "fur"|"satchel", kit?: string, tint?: keyof TINTS, colors?: any[]|object, half?: number[], power?: number,
 *   eye?: number[], skin?: Function, detail?: number, size?: number, above?: string|null, shadow?: boolean,
 *   material?: THREE.Material, linear?: boolean, paper?: boolean}} opt
 *   look "fur" is the default. detail 1 is the close-up; 0.4 suits a figure about 60 points wide.
 *   above overrides what floats over the head. kit, material, linear and paper are for the satchel look.
 */
export function createAlef(opt = {}) {
  return opt.look === "satchel" ? satchelAlef(THREE, { linear: true, ...opt }, true) : furAlef(opt);
}

/** The old satchel call, for worlds that drive him with idle, walk, sit and swim from their own clock. Pass their own three.js. */
export function AlefCast(T, opt = {}) {
  return satchelAlef(T, { above: null, ...opt }, false);
}
if (typeof globalThis !== "undefined" && !globalThis.AlefCast) globalThis.AlefCast = AlefCast;

/** Lights and reflections the glossy parts need. */
export function lightScene(scene, renderer, RoomEnvironment) {
  const pm = new THREE.PMREMGenerator(renderer);
  scene.environment = pm.fromScene(new RoomEnvironment(), 0.03).texture; scene.environmentIntensity = 0.75;
  const key = new THREE.DirectionalLight(0xfff2de, 2.2); key.position.set(-3, 6, 5); scene.add(key);
  renderer.toneMapping = THREE.NeutralToneMapping; renderer.toneMappingExposure = 1;
}
export { THREE };
