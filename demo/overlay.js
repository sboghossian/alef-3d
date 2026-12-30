// A small transparent canvas for a desktop overlay: load dist/overlay.html in a web view and
// call window.alefSet({mood, walk, wave, talk, look, track, on, poke, held, sway}). While the app
// drags the view, send held: true and sway (sideways speed, about -20 to 20). In a WKWebView it posts
// "ready" and "lost" to a message handler named "alef".
import { createAlef, lightScene, THREE } from "../src/alef3d.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

const UNIT = 32; // screen points per model unit: the body comes out about 65 points wide
const FLOOR = 24; // points between his feet and the bottom of the canvas
const canvas = document.querySelector("canvas");
const r = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "low-power" });
r.setPixelRatio(Math.max(2, devicePixelRatio || 1));
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16, 1, 1, 200);
lightScene(scene, r, RoomEnvironment);
const alef = createAlef({ detail: 0.6 });
scene.add(alef.object);

function fit() {
  const w = innerWidth, h = innerHeight, tall = h / UNIT, mid = tall / 2 - FLOOR / UNIT, dist = tall / 2 / Math.tan((8 * Math.PI) / 180);
  r.setSize(w, h, false); cam.aspect = w / h;
  cam.position.set(0, mid + 1.2, dist); cam.lookAt(0, mid, 0); cam.updateProjectionMatrix();
}
fit(); addEventListener("resize", fit);

let on = true, last = 0, running = false;
/** Smooth when he moves, slower when he only breathes: he is on screen all day. */
const rate = () => { const s = alef.state; return s.walk || s.wave || s.track || s.held || alef.pose().y > 0.02 || s.mood === "alert" || s.mood === "working" ? 30 : s.mood === "sleepy" ? 12 : 20; };
function frame(now) {
  if (!on) { running = false; return; }
  requestAnimationFrame(frame);
  if (now - last < 1000 / rate() - 4) return;
  alef.step(last ? Math.min(0.1, (now - last) / 1000) : 0.016); last = now;
  r.render(scene, cam);
}
const go = () => { if (!running) { running = true; last = 0; requestAnimationFrame(frame); } };
window.alefSet = (o) => { if ("on" in o) { on = o.on; if (on) go(); } if (o.poke) alef.poke(null); alef.set(o); };
go();
const tell = (m) => window.webkit?.messageHandlers?.alef?.postMessage(m);
canvas.addEventListener("webglcontextlost", () => tell("lost"));
requestAnimationFrame(() => requestAnimationFrame(() => tell("ready")));
