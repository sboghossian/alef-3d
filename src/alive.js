// The parts of Alef that are only numbers: chance, springs, where he looks, when he blinks
// and how he hangs and falls. Nothing here draws, so it all runs in node.

const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

/** A small seeded random source (mulberry32): the same seed gives the same Alef. */
export function seeded(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A damped spring, so no pose change ever jumps. `z` under 1 overshoots. */
export class Spring {
  constructor(x = 0, f = 9, z = 0.8) { this.x = x; this.v = 0; this.f = f; this.z = z; }
  to(target, dt) {
    const w = this.f;
    this.v += (w * w * (target - this.x) - 2 * this.z * w * this.v) * dt;
    this.x += this.v * dt;
    return this.x;
  }
}

/**
 * Where he looks. The eyes jump there first, the body follows a moment later. He notices a
 * pointer arriving, and loses interest when it stays still.
 */
export class Gaze {
  constructor(random) {
    this.random = random;
    this.eye = [new Spring(0, 38, 0.9), new Spring(0, 38, 0.9)];
    this.head = [new Spring(0, 6.5, 0.62), new Spring(0, 6.5, 0.62)];
    this.target = [0, 0]; this.headTo = [0, 0]; this.seen = [0, 0];
    this.tracking = false; this.bored = false; this.boredAt = [0, 0];
    this.movedAt = 0; this.jumpAt = -9; this.noticedAt = -9;
    this.patience = 3; this.glance = null; this.nextGlance = 1.5;
    this.shifted = false;
  }

  /** `base` is where the mood makes him look when nobody has his attention, or null. */
  update(t, dt, { look, track, base, calm }) {
    const at = [clamp(look[0], -1, 1), clamp(look[1], -1, 1)];
    if (dist(at, this.seen) > 0.015) { this.seen = at; this.movedAt = t; }
    const arrived = track && !this.tracking, back = track && this.bored && dist(at, this.boredAt) > 0.14;
    if (arrived || back) { this.noticedAt = t; this.bored = false; this.movedAt = t; this.patience = 2.2 + this.random() * 2.2; }
    this.tracking = !!track;
    if (!track) this.bored = false;
    else if (!calm && !this.bored && t - this.movedAt > (base ? this.patience * 0.35 : this.patience)) { // busy moods only glance up
      this.bored = true; this.boredAt = at;
      // back to what he was doing, or away to the other side of where the pointer is
      this.glance = base ? [base[0], base[1]] : [-Math.sign(at[0] || 1) * (0.3 + this.random() * 0.5), (this.random() - 0.5) * 0.7];
      this.nextGlance = t + 1.2 + this.random() * 1.6;
    }

    let to;
    if (track && !this.bored) to = at;
    else {
      const rest = !track && base ? base : track ? [0, 0] : at;
      if (calm) { this.glance = null; to = rest; }
      else {
        if (t > this.nextGlance) {
          const away = this.random() < (base ? 0.3 : 0.45), reach = base ? 0.3 : 1;
          this.glance = away ? [rest[0] + (this.random() * 2 - 1) * 0.75 * reach, rest[1] + (this.random() * 1.4 - 0.55) * reach] : null;
          this.nextGlance = t + (away ? 0.5 + this.random() * 1.3 : 1.4 + this.random() * 4);
        }
        to = this.glance || rest;
      }
    }

    const jump = dist(to, this.target);
    this.shifted = jump > 0.45;
    if (jump > 0.25) this.jumpAt = t;
    this.target = [to[0], to[1]];
    // the body only sets off once the eyes have been there for a moment
    if (t - this.jumpAt > 0.13) this.headTo = this.target;
    for (let i = 0; i < 2; i++) { this.eye[i].to(clamp(to[i], -1, 1), dt); this.head[i].to(this.headTo[i], dt); }
  }
}

/** Blinks of uneven length at uneven times, now and then two in a row. */
export class Blinker {
  constructor(random) { this.random = random; this.at = -9; this.len = 0.16; this.next = 1.5; this.doubled = false; }
  blink(t, len = 0.16) { this.at = t; this.len = len; }
  /** 1 is open, 0 shut. */
  update(t, slow = false) {
    if (t > this.next) {
      const r = this.random();
      this.blink(t, slow || r > 0.92 ? 0.42 : 0.13 + r * 0.05);
      const twice = !this.doubled && this.random() < 0.16;
      this.doubled = twice;
      this.next = t + (twice ? this.len + 0.09 : 1.1 + Math.min(6.5, -Math.log(1 - this.random()) * 2.3));
    }
    const b = (t - this.at) / this.len;
    return b >= 0 && b < 1 ? Math.abs(b * 2 - 1) : 1;
  }
}

/**
 * Being picked up and put down. While held he follows the hand and swings under it like a
 * pendulum; let go and he falls, bounces and settles.
 */
export class Hang {
  constructor() { this.x = 0; this.y = 0; this.vx = 0; this.vy = 0; this.angle = 0; this.turn = 0; this.air = false; this.push = 0; }
  /** Returns how hard he hit the ground during this step, or 0. */
  update(dt, held, at, sway) {
    let impact = 0, ax = 0;
    const vx0 = this.vx;
    if (held) {
      const to = at || [this.x, 0.45];
      this.vx += (480 * (clamp(to[0], -6, 6) - this.x) - 38 * this.vx) * dt;
      this.vy += (480 * (clamp(to[1], 0, 5) - this.y) - 38 * this.vy) * dt;
      this.x += this.vx * dt; this.y = Math.max(0, this.y + this.vy * dt); this.air = true;
      if (sway !== undefined) { ax = (sway - this.push) * 4.5; this.push += (sway - this.push) * Math.min(1, dt * 9); }
      else ax = (this.vx - vx0) / dt;
    } else if (this.air) {
      this.vy -= 17 * dt; this.y += this.vy * dt;
      this.vx *= 1 - Math.min(1, dt * 7); this.x += this.vx * dt;
      if (this.y <= 0) {
        impact = -this.vy; this.y = 0;
        if (impact > 2.6) this.vy = impact * 0.28;
        else { this.vy = 0; this.vx = 0; this.air = false; }
      }
    }
    // the swing: gravity pulls him upright, the hand's acceleration leaves him behind
    const stiff = held ? 52 : 140, drag = held ? 2.6 : 13;
    this.turn += (-stiff * this.angle - drag * this.turn - clamp(ax, -60, 60) * (held ? 0.8 : 0)) * dt;
    this.angle = clamp(this.angle + this.turn * dt, -0.9, 0.9);
    return impact;
  }
}
