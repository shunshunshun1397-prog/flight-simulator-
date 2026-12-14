import { test } from "node:test";
import assert from "node:assert/strict";
import { Flight, Simulation, aero } from "../src/physics";
import { deg } from "../src/config";
function run(f: Flight, seconds: number) {
  for (let i = 0; i < seconds * 120; i++) f.step(1 / 120);
}
test("spool and accelerate without rotation", () => {
  const f = new Flight();
  f.input.throttle = 1;
  run(f, 1);
  assert.ok(f.engine > 0 && f.engine < 1);
  run(f, 16);
  assert.ok(f.speed > 33 && f.contact);
});
test("cannot lift off at low speed with full elevator", () => {
  const f = new Flight();
  f.input.pitch = f.input.throttle = 1;
  run(f, 8);
  assert.ok(f.contact && f.pos.y < 1.4);
});
test("rotation and climb", () => {
  const f = new Flight();
  f.input.throttle = 1;
  while (f.speed < 29 && f.elapsed < 16) f.step(1 / 120);
  f.input.pitch = 0.57;
  run(f, 5);
  assert.ok(f.pos.y > 4 && !f.contact && f.vel.y > 0);
});
test("level cruise", () => {
  const f = new Flight("free");
  run(f, 90);
  assert.ok(Math.abs(f.pos.y - 800) < 1);
});
test("power off glide", () => {
  const f = new Flight("free");
  f.input.throttle = 0;
  run(f, 25);
  assert.ok(f.engine < 1e-6 && f.vel.y < 0 && f.speed > 35 && f.pos.y > 500);
});
test("stall onset, lift loss and recovery", () => {
  const f = new Flight("landing");
  f.input.throttle = 0;
  f.input.pitch = 1;
  while (!f.stall && f.elapsed < 10) f.step(1 / 120);
  assert.ok(f.stall && f.alpha > 14 * deg);
  const peak = aero(15 * deg, 0),
    post = aero(22 * deg, 0);
  assert.ok(peak.cl > post.cl && peak.cd < post.cd);
  f.input.pitch = -0.25;
  run(f, 3);
  assert.ok(!f.stall && Math.abs(f.alpha) < 14 * deg);
});
test("flaps increase lift and drag", () => {
  const clean = aero(0.06, 0),
    dirty = aero(0.06, 30);
  assert.ok(dirty.cl > clean.cl && dirty.cd > clean.cd);
});
test("3 NM approach, flare, main gear first, nose gear and braking", () => {
  const f = new Flight("landing");
  while (f.pos.y > 3.6 && f.elapsed < 180) f.step(1 / 120);
  f.input.throttle = 0;
  f.input.pitch = 0.105;
  while (!f.contact && f.elapsed < 190) f.step(1 / 120);
  const t = f.records[0];
  assert.ok(
    t.wheel < 2 &&
      t.pitch > 0 &&
      t.sink > 0 &&
      t.sink < 1 &&
      t.distance > 0 &&
      t.distance < 600,
  );
  f.input.pitch = 0;
  f.input.brake = true;
  run(f, 18);
  assert.ok(f.contact & 4);
  assert.ok(f.groundSpeed < 0.1 && -f.pos.z < 2000);
});
test("30 / 60 / 144 fps", () => {
  const z = [30, 60, 144].map((rate) => {
    const s = new Simulation();
    s.flight.input.throttle = 1;
    for (let i = 0; i < rate * 12; i++) s.advance(1 / rate);
    return s.flight.pos.z;
  });
  assert.equal(new Set(z).size, 1);
});
test("restart each mode", () => {
  const s = new Simulation();
  for (const mode of ["free", "landing", "takeoff"] as const) {
    s.reset(mode);
    s.advance(2.11);
    s.reset(mode);
    assert.deepEqual(s.flight, new Flight(mode));
    assert.equal(s.remainder, 0);
  }
});
test("lateral controls produce moments", () => {
  for (const axis of ["roll", "yaw"] as const) {
    const f = new Flight("free");
    f.input[axis] = 0.4;
    run(f, 0.25);
    assert.ok(f.omega[axis === "roll" ? "z" : "y"] < 0);
  }
});
test("continuous takeoff, short hop, touchdown and stop on runway 09", () => {
  const f = new Flight();
  f.input.throttle = 1;
  let peak = 0;
  while (f.elapsed < 30 && !f.records.length) {
    if (f.speed > 29) f.input.pitch = 0.57;
    if (f.elapsed >= 16) {
      f.input.throttle = 0;
      f.input.pitch = 0.34;
    }
    f.step(1 / 120);
    peak = Math.max(peak, f.pos.y);
  }
  assert.ok(peak > 2 && f.records[0].wheel < 2);
  f.input.pitch = 0;
  f.input.brake = true;
  run(f, 20);
  assert.ok(f.groundSpeed < 0.1 && Math.abs(f.pos.x) < 22.5 && -f.pos.z < 2000);
});
