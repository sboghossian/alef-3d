import { createAlef, lightScene, THREE, MOODS } from "../src/alef3d.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const $ = (id) => document.getElementById(id);
const INFO = {
  happy: ["Happy", "Nothing is waiting", "#bfe3d6"], thinking: ["Thinking", "A turn is starting", "#f3dd8f"],
  working: ["Working", "Sessions are running", "#b9d3ea"], alert: ["Needs you", "A session has a question", "#ffc4d3"],
  proud: ["Proud", "A session just finished", "#c5e8b2"], sad: ["Sad", "Something failed", "#b4c3d6"],
  worried: ["Worried", "Health checks look off", "#d5c8f0"], stressed: ["Stressed", "Too much at once", "#42201b"],
  sleepy: ["Sleepy", "It is late and quiet", "#20284c"],
  calm: ["Calm", "Just being there", "#e6e0d4"], curious: ["Curious", "You asked him something", "#cfe2f8"],
  cheer: ["Cheering", "You won", "#ffe0a3"], cross: ["Cross", "That is enough poking", "#e7c3b4"], cold: ["Cold", "The night is freezing", "#d3e6f2"],
};
const DARK = new Set(["stressed", "sleepy"]);
const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;

function stageOf(canvas, fov, detail) {
  const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
  r.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(fov, 1, 0.1, 100);
  lightScene(scene, r, RoomEnvironment);
  return { r, scene, cam, detail, seen: true };
}

// ---- the big one
const A = stageOf($("big"), 24, 1);
let alef = createAlef({ detail: 1, calm });
A.scene.add(alef.object);
const canvas = $("big");
let act = null, mood = "happy", yaw = 0, pitch = 0.1, vy = 0, drag = null, walk = 0, talk = 0;
function pick(m) {
  mood = m; alef.set({ mood: m });
  $("stage").style.backgroundColor = INFO[m][2]; $("stage").classList.toggle("dark", DARK.has(m));
  $("mood").textContent = INFO[m][0]; $("why").textContent = INFO[m][1];
  document.querySelectorAll("#moods button").forEach((b) => b.setAttribute("aria-pressed", b.dataset.m === m));
}
for (const m of MOODS) { const b = document.createElement("button"); b.dataset.m = m; b.textContent = INFO[m][0]; b.onclick = () => pick(m); $("moods").append(b); }
const flip = (id, fn) => ($(id).onclick = () => { const on = $(id).getAttribute("aria-pressed") !== "true"; $(id).setAttribute("aria-pressed", on); fn(on); });
flip("walk", (on) => { walk = on ? 1 : 0; });
flip("talk", (on) => { talk = on ? 1 : 0; });
$("pokeb").onclick = () => alef.poke(null);
flip("satchel", (on) => {
  act = null; $("petb").disabled = $("liftb").disabled = on; // only the fur body can be stroked and lifted
  hitBox.removeFromParent(); alef.dispose();
  alef = createAlef(on ? { look: "satchel" } : { detail: 1, calm });
  A.scene.add(alef.object); alef.torso.add(hitBox); pick(mood);
  if (window.__alef) window.__alef.alef = alef;
});

// the same things for a keyboard: a short stroke, or a lift and a drop
$("petb").onclick = () => { act = { kind: "pet", t: 0 }; };
$("liftb").onclick = () => { if (!drag?.lifting) act = { kind: "lift", t: 0 }; };
const spot = new THREE.Vector3();
function runAct(dt) {
  if (!act) return;
  act.t += dt;
  if (act.kind === "pet") { alef.pet(spot.set(Math.sin(act.t * 7) * 0.6, 0.4, 0.6)); if (act.t > 1.8) act = null; }
  else if (act.t < 1.5) alef.set({ held: true, at: [Math.sin(act.t * 4) * 0.7, Math.min(1.3, act.t * 3)] });
  else { alef.set({ held: false }); act = null; }
}

const ray = new THREE.Raycaster(), ptr = new THREE.Vector2();
const hitBox = new THREE.Mesh(new THREE.BoxGeometry(2.2, 1.45, 1.3), new THREE.MeshBasicMaterial({ visible: false }));
alef.torso.add(hitBox);
/** The pointer on the canvas, and where it touches him, if it does. */
function at(e) {
  const b = canvas.getBoundingClientRect(); ptr.set(((e.clientX - b.left) / b.width) * 2 - 1, 1 - ((e.clientY - b.top) / b.height) * 2);
  ray.setFromCamera(ptr, A.cam); const h = ray.intersectObject(hitBox)[0];
  return h ? alef.torso.worldToLocal(h.point.clone()) : null;
}
/** Where the pointer is on the upright plane he stands in. */
const plane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0), world = new THREE.Vector3();
const onPlane = () => ray.ray.intersectPlane(plane, world);
// he looks from his own face to the pointer, wherever he happens to be
const face = new THREE.Vector3();
function lookAtPointer() {
  if (!A.w) return; // the camera is not placed until the first frame
  alef.torso.getWorldPosition(face).project(A.cam);
  alef.set({ look: [(ptr.x - face.x) * 2.2, (ptr.y - face.y) * 1.8], track: true });
}

canvas.addEventListener("pointerdown", (e) => {
  const hit = at(e); act = null;
  drag = { x: e.clientX, y: e.clientY, moved: 0, hit, lifting: false };
  canvas.setPointerCapture(e.pointerId);
});
// a finger that starts on him lifts him; anywhere else it still scrolls the page
canvas.addEventListener("touchstart", (e) => { if (at(e.touches[0])) e.preventDefault(); }, { passive: false });
addEventListener("pointermove", (e) => {
  if (!$("stage").contains(e.target) && !drag) { alef.set({ track: false }); return; }
  const over = at(e), hit = e.target === canvas ? over : null;
  canvas.classList.toggle("over", !!hit);
  if (!drag) { lookAtPointer(); if (hit && e.pointerType === "mouse" && alef.pet) alef.pet(hit); return; }
  const dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.moved += Math.abs(dx) + Math.abs(dy); drag.x = e.clientX; drag.y = e.clientY;
  if (drag.hit && drag.moved >= 8 && alef.pet) { drag.lifting = true; yaw = 0; vy = 0; }
  if (drag.lifting) {
    const p = onPlane(); if (!p) return;
    // keep him on screen, hanging just under the pointer
    const tall = Math.tan((A.cam.fov * Math.PI) / 360) * A.cam.position.length(), side = Math.max(0, tall * A.cam.aspect - 1.3);
    canvas.classList.add("held");
    alef.set({ held: true, at: [Math.min(side, Math.max(-side, p.x)), Math.min(tall - 0.7, Math.max(0.05, p.y - 1.4))] });
  } else if (!drag.hit || !alef.pet) { yaw += dx * 0.009; vy = dx * 0.009; pitch = Math.min(0.75, Math.max(-0.02, pitch + dy * 0.005)); }
});
function letGo(e) {
  if (!drag) return;
  if (drag.lifting) { alef.set({ held: false }); canvas.classList.remove("held"); }
  else if (e.type === "pointerup" && drag.moved < 8 && drag.hit) alef.poke(drag.hit);
  if (e.pointerType !== "mouse") alef.set({ track: false, look: [0, 0] });
  drag = null;
}
addEventListener("pointerup", letGo);
addEventListener("pointercancel", letGo);
document.documentElement.addEventListener("pointerleave", () => alef.set({ track: false, look: [0, 0] }));

// he is busy with something else when the page opens, then he sees you
alef.set({ look: [-0.9, -0.35] });
setTimeout(() => { if (!alef.state.track) alef.set({ look: [0, 0], track: true }); }, 1100);

// ---- at desktop size, with his helpers
const D = stageOf($("desk"), 20, 0.45);
D.r.setPixelRatio(Math.max(2, Math.min(devicePixelRatio || 1, 3)));
const boss = createAlef({ detail: 0.5, calm }); D.scene.add(boss.object);
const CREW = [
  ["local", "working", "bolt", -6.4, "Fix the export button"], ["local", "sleepy", "zzz", -10.6, "Tidy the notes"], ["project", "working", "bolt", 7, "Weekly review"],
  ["project", "alert", "bang", 3, "Which headline?"], ["routine", "happy", "clock", 11.2, "Morning brief, 08:00"], ["project", "happy", "flag", -3.2, "Draft is ready"], ["routine", "worried", "stars", 15.2, "Sync failed"], ["local", "thinking", "bulb", -15, "Plan the launch"],
].map(([tint, m, above, x, name], i) => {
  const a = createAlef({ tint, detail: 0.3, size: 0.62, above, calm, seed: 100 + i }); a.set({ mood: m }); D.scene.add(a.object);
  return { a, home: x, x, name, m, seed: i * 1.7, dir: 1 };
});
let bx = 0, bdir = 1, pause = 2, deskW = 10;
const bossMoods = ["happy", "working", "alert", "proud"]; let bi = 0, bt = 0;
const SAY = { happy: "All quiet. 3 sessions done today.", working: "Building: 2 sessions running", alert: "Hey! One session needs you", proud: "Draft is ready" };
let deskPointer = null;
$("desk").addEventListener("pointermove", (e) => { const b = $("desk").getBoundingClientRect(); deskPointer = [((e.clientX - b.left) / b.width - 0.5) * 2 * deskW, 0.8 - (e.clientY - b.top) / b.height * 1.6]; });
$("desk").addEventListener("pointerleave", () => { deskPointer = null; });
function runDesk(dt) {
  bt += dt; if (bt > 7) { bt = 0; bi = (bi + 1) % bossMoods.length; boss.set({ mood: bossMoods[bi] }); }
  const bm = boss.state.mood; let bw = 0;
  if (bm === "alert") pause = 0.4; else if ((pause -= dt) < 0) { bw = bdir * (bm === "working" ? 0.9 : 0.5); bx += bw * dt * 0.95; if (Math.abs(bx) > 0.9) { bx = Math.sign(bx) * 0.9; bdir *= -1; pause = 1.6 + Math.random() * 2; } }
  boss.set({ walk: bw, track: !!deskPointer, look: deskPointer ? [(deskPointer[0] - bx) / 4, deskPointer[1]] : [0, 0] }); boss.object.position.x = bx; boss.step(dt);
  for (const h of CREW) {
    h.a.object.visible = Math.abs(h.home) < deskW - 0.6; if (!h.a.object.visible) continue;
    let w = 0; if (h.m === "working") { const s = Math.sin(performance.now() / 2600 + h.seed); w = Math.abs(s) > 0.35 ? Math.sign(s) * 0.8 : 0; h.x = Math.max(h.home - 0.55, Math.min(h.home + 0.55, h.x + w * dt * 0.5)); if (Math.abs(h.x - h.home) > 0.54) w = 0; }
    h.a.set({ walk: w }); h.a.object.position.x = h.x; h.a.step(dt);
  }
  const v = new THREE.Vector3(bx, 2.95, 0).project(D.cam), b = $("desk").getBoundingClientRect(), s = $("say");
  s.textContent = SAY[bm]; s.style.transform = `translate(${((v.x + 1) / 2) * b.width}px, ${((1 - v.y) / 2) * b.height}px) translate(-50%, -100%)`;
}
$("wall").onclick = () => { const on = $("wall").getAttribute("aria-pressed") !== "true"; $("wall").setAttribute("aria-pressed", on); $("desktop").classList.toggle("night", on); };

function fit(S) {
  const c = S.r.domElement, w = c.clientWidth, h = c.clientHeight; if (S.w === w && S.h === h) return; S.w = w; S.h = h;
  S.r.setSize(w, h, false); S.cam.aspect = w / h;
  if (S === D) { // 56 points wide on screen, like the pixel version
    const unit = 27, tall = h / unit; S.cam.position.set(0, tall / 2 - 0.35 + 1.6, tall / 2 / Math.tan((10 * Math.PI) / 180)); S.cam.lookAt(0, tall / 2 - 0.35, 0); deskW = w / unit / 2;
  }
  S.cam.updateProjectionMatrix();
}
new IntersectionObserver((es) => es.forEach((e) => (A.seen = e.isIntersecting))).observe($("big"));
new IntersectionObserver((es) => es.forEach((e) => (D.seen = e.isIntersecting))).observe($("desk"));

let last = performance.now(), slow = 0;
function frame(now) {
  const raw = now - last, dt = Math.min(0.05, raw / 1000) * (calm ? 0.6 : 1); last = now;
  if (A.seen) {
    fit(A); if (!drag) { yaw += vy; vy *= 0.93; if (Math.abs(vy) < 0.0005) yaw += (Math.round(yaw / 6.28319) * 6.28319 - yaw) * 0.02; }
    const narrow = A.cam.aspect < 1.05, dist = narrow ? 7.4 / Math.max(A.cam.aspect, 0.5) : 9.2, eye = narrow ? 1.32 : 1.12;
    A.cam.position.set(Math.sin(-yaw) * Math.cos(pitch) * dist, eye + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist); A.cam.lookAt(0, eye, 0);
    runAct(dt); alef.set({ walk, talk }); alef.step(dt); A.r.render(A.scene, A.cam);
  }
  if (D.seen) { fit(D); runDesk(dt); D.r.render(D.scene, D.cam); }
  // On a slow graphics chip, draw fewer pixels instead of fewer frames.
  slow = raw > 28 && raw < 200 ? slow + 1 : Math.max(0, slow - 1);
  if (slow > 45) { slow = 0; for (const S of [A, D]) { const p = S.r.getPixelRatio(); if (p > 1) { S.r.setPixelRatio(Math.max(1, p * 0.75)); S.w = 0; } } }
  requestAnimationFrame(frame);
}
pick(MOODS.includes(location.hash.slice(1)) ? location.hash.slice(1) : "happy");
window.__alef = { alef, pick, boss };
requestAnimationFrame(frame);
