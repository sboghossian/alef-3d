// Runs in a browser (see bake.mjs): draws every helper as a looping strip of frames.
import { createAlef, lightScene, THREE } from "../src/alef3d.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
const PT = 80, PX = PT * 2, UNIT = 20, FLOOR = 12, FADE = 6; // UNIT and FLOOR in points
const r = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
r.setSize(PX * 2, PX * 2, false); // twice the size, then scaled down for clean fur
const scene = new THREE.Scene(), cam = new THREE.PerspectiveCamera(16, 1, 1, 200);
lightScene(scene, r, RoomEnvironment);
const tall = PT / UNIT, mid = tall / 2 - FLOOR / UNIT;
cam.position.set(0, mid + 1.2, tall / 2 / Math.tan((8 * Math.PI) / 180)); cam.lookAt(0, mid, 0);
//            mood       above    seconds, frames a second
const LOOP = { busy: ["working", null, 2.027, 15], idle: ["sleepy", "zzz", 4.19, 12], needsYou: ["alert", "bang", 1.64, 20], done: ["happy", "flag", 3.307, 12], failed: ["worried", "stars", 2.417, 12], scheduled: ["happy", "clock", 3.307, 12] };
window.bake = async (kind, state, walk) => {
  let s = 7; Math.random = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646; // same strip every time
  const [mood, above, secs, fps0] = LOOP[state], fps = walk ? 20 : fps0, n = Math.round((walk ? 0.5984 : secs) * fps), dt = (walk ? 0.5984 : secs) / n;
  const a = createAlef({ tint: kind, detail: 0.5, above }); a.set({ mood, walk: walk ? 1 : 0 });
  for (let i = 0; i < 240; i++) a.step(1 / 60);
  scene.add(a.object);
  const strip = new OffscreenCanvas(PX * n, PX), g = strip.getContext("2d"); g.imageSmoothingQuality = "high";
  const shot = new OffscreenCanvas(PX, PX), sg = shot.getContext("2d"); sg.imageSmoothingQuality = "high";
  const fade = walk ? 3 : FADE;
  for (let i = -fade; i < n; i++) { // the last frames melt into the ones before the first
    a.step(dt); r.render(scene, cam); sg.clearRect(0, 0, PX, PX); sg.drawImage(r.domElement, 0, 0, PX, PX);
    const lead = i < 0; if (lead) { (window.pre ||= {})[i] = await createImageBitmap(shot); continue; }
    const k = (i - (n - fade) + 1) / (fade + 1);
    g.globalCompositeOperation = "source-over"; g.globalAlpha = 1;
    if (k <= 0) g.drawImage(shot, i * PX, 0);
    else { g.globalAlpha = 1 - k; g.drawImage(shot, i * PX, 0); g.globalCompositeOperation = "lighter"; g.globalAlpha = k; g.drawImage(window.pre[i - n], i * PX, 0); }
  }
  scene.remove(a.object);
  const b = new Uint8Array(await (await strip.convertToBlob({ type: "image/webp", quality: 0.86 })).arrayBuffer());
  let t = ""; for (let i = 0; i < b.length; i += 8192) t += String.fromCharCode(...b.subarray(i, i + 8192));
  return { frames: n, fps: n / (walk ? 0.5984 : secs), data: btoa(t) };
};
window.BOX = { size: PT, floor: FLOOR };
