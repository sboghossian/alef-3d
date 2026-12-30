// The motion is plain numbers, so it can be checked without a graphics chip.
import test from "node:test";
import assert from "node:assert/strict";
import { createAlef, MOODS, THREE } from "../src/alef3d.js";

const run = (a, seconds) => { for (let i = 0; i < Math.round(seconds * 60); i++) a.step(1 / 60); return a.pose(); };
const make = (o = {}) => createAlef({ detail: 0, seed: 3, ...o });
const close = (a, b, by, what) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a} and ${b}`);

test("the same seed and steps give the same Alef", () => {
  const story = (seed) => {
    const a = make({ seed }); run(a, 3); a.set({ look: [1, 0.2], track: true }); run(a, 5); a.set({ mood: "sad" }); run(a, 2);
    a.set({ held: true, at: [1, 1] }); run(a, 1); a.set({ held: false }); return run(a, 6);
  };
  assert.deepEqual(story(8), story(8));
  assert.notDeepEqual(story(8).gaze, story(9).gaze);
});

test("the eyes get there before the body turns", () => {
  const a = make(); run(a, 2); const before = a.pose().yaw;
  a.set({ look: [1, 0], track: true });
  const p = run(a, 0.12);
  assert.ok(p.gaze[0] > 0.7, "eyes " + p.gaze[0]);
  close(p.yaw, before, 0.1, "body still where it was");
  assert.ok(run(a, 1).yaw > 0.3, "body follows");
});

test("he loses interest in a still pointer and notices it moving", () => {
  const a = make(); a.set({ look: [0.8, 0], track: true });
  assert.equal(run(a, 1).bored, false);
  assert.equal(run(a, 5).bored, true);
  a.set({ look: [-0.5, 0.4] });
  assert.equal(run(a, 0.1).bored, false);
});

test("a change of mood is wound up before it shows", () => {
  const a = make(); run(a, 2); a.set({ mood: "proud" });
  const p = run(a, 0.1);
  assert.equal(p.mood, "happy"); assert.ok(p.squash < -0.03, "crouches " + p.squash);
  assert.equal(run(a, 0.2).mood, "proud");
});

test("picked up, dropped, and home again", () => {
  const a = make(); run(a, 1); a.set({ held: true, at: [2, 1.8] });
  let p = run(a, 1);
  close(p.x, 2, 0.05, "follows the hand"); close(p.y, 1.8, 0.05, "lifted");
  a.set({ held: false });
  let low = 0; for (let i = 0; i < 60; i++) low = Math.min(low, run(a, 1 / 60).squash);
  assert.ok(low < -0.1, "squashes on landing " + low);
  assert.equal(a.pose().y < 0.05, true);
  p = run(a, 8);
  close(p.x, 0, 0.05, "walks back");
});

test("stroking and poking", () => {
  const a = make(); run(a, 1);
  for (let i = 0; i < 90; i++) { a.pet(new THREE.Vector3(Math.sin(i / 5) * 0.6, 0.3, 0.6)); a.step(1 / 60); }
  assert.equal(a.pose().eyes, "arc");
  assert.equal(run(a, 2).eyes, "ball");
  a.poke(null);
  assert.equal(run(a, 0.3).eyes, "arc");
});

// The baked helper strips are loops, so calm motion has to come round again (scripts/bake.js).
for (const [mood, seconds] of [["working", 2.027], ["sleepy", 4.19], ["alert", 1.64], ["happy", 3.307], ["worried", 2.417]]) {
  for (const walk of [0, 1]) test(`calm ${mood}${walk ? ", walking," : ""} loops`, () => {
    const a = make({ calm: true }); a.set({ mood, walk });
    const start = run(a, 6), end = run(a, walk ? 0.5984 : seconds);
    // walking has two rhythms (legs and mood) that never quite meet; the strip fades its ends together
    const by = walk ? 0.12 : 0.04;
    close(start.squash, end.squash, by, "squash"); close(start.yaw, end.yaw, by, "yaw");
    // the alert wave and the hammer while walking run on their own beat, so their ends are faded, not equal
    if (mood !== "alert" && !(walk && mood === "working")) { close(start.arms[0], end.arms[0], by * 4, "left arm"); close(start.arms[1], end.arms[1], by * 4, "right arm"); }
  });
}

test("every mood stays finite, standing, sitting, swimming and held, in both bodies", () => {
  for (const look of ["fur", "satchel"]) for (const mood of MOODS) for (const pose of [{}, { walk: 1 }, { sit: 1 }, { swim: 1 }, { held: true, at: [1, 1] }]) {
    const a = make({ look }); a.set({ mood, ...pose });
    for (let i = 0; i < 90; i++) a.step(1 / 60);
    a.object.updateMatrixWorld(true);
    a.object.traverse((o) => assert.ok(o.matrixWorld.elements.every(Number.isFinite), `${look} ${mood} ${JSON.stringify(pose)}`));
  }
});

test("a bad number from outside does not stay in him", () => {
  const a = make(); a.step(-0.01); a.step(0);
  a.set({ look: [NaN, Infinity], track: true }); run(a, 0.5);
  a.set({ look: [0.5, 0], held: true, at: [NaN, 1] }); run(a, 0.5); a.set({ held: false });
  const p = run(a, 2);
  assert.ok([p.x, p.y, p.yaw, p.squash, ...p.gaze].every(Number.isFinite), JSON.stringify(p));
});
