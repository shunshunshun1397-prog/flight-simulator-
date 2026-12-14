import { test } from "node:test";
import assert from "node:assert/strict";
import { Flight, Simulation, aero } from "../src/physics";
import { deg } from "../src/config";
import { Vector3, Quaternion } from "three";
function drop(sink: number, pitch = 0.06, roll = 0) {
  const f = new Flight("free");
  f.pos.y = 1.26;
  f.vel.set(0, -sink, -26);
  f.input.throttle = f.engine = 0;
  f.attitude.setFromAxisAngle(new Vector3(1, 0, 0), pitch);
  f.attitude.multiply(
    new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), roll),
  );
  return f;
}
function run(f: Flight, seconds: number, hz = 120) {
  for (let i = 0; i < seconds * hz; i++) f.step(1 / hz);
}
test("lift, warning and flap-specific separation", () => {
  assert.ok(aero(0.1, 0).cl > aero(0.05, 0).cl);
  assert.ok(aero(12 * deg, 20).warning && !aero(12 * deg, 20).stall);
  assert.ok(aero(14.5 * deg, 20).stall && !aero(14.5 * deg, 0).stall);
});
test("ground effect reduces induced drag continuously", () => {
  let last = 0;
  for (let i = 0; i < 1000; i++) {
    const { ground, cd } = aero(0.12, 20, i / 100);
    assert.ok(
      ground >= last && ground - last < 0.02 && cd <= aero(0.12, 20).cd,
    );
    last = ground;
  }
});
test("normal touchdown, braking and recorded stop", () => {
  const f = drop(1);
  run(f, 1);
  assert.ok(
    f.landing?.firstMain && f.landing.grade === 0 && f.wheels[2].contact,
  );
  f.input.brake = true;
  run(f, 15);
  assert.ok(f.landing.stop! > 0 && f.groundSpeed < 0.1);
});
test("nose gear first", () => {
  const f = drop(1, -0.04);
  f.step(1 / 120);
  assert.equal(f.contact, 4);
  run(f, 1);
  assert.ok(f.landing!.firstMain!.time > f.landing!.first.time);
});
test("one main wheel contacts before the other", () => {
  const f = drop(1, 0.06, 0.07);
  f.step(1 / 120);
  assert.equal(f.contact, 1);
  run(f, 1);
  assert.equal(f.contact & 3, 3);
});
test("hard touchdown rebounds and settles", () => {
  const f = drop(4);
  run(f, 3);
  assert.equal(f.landing?.grade, 2);
  assert.equal(f.landing.bounces, 1);
  assert.ok(
    f.landing.final.time > f.landing.first.time && Math.abs(f.vel.y) < 0.1,
  );
});
test("damage and crash thresholds", () => {
  for (const [speed, grade] of [
    [5, 3],
    [10, 4],
  ]) {
    const f = drop(speed);
    run(f, 2);
    assert.equal(f.landing?.grade, grade);
    assert.ok(f.pos.y > 0.65);
  }
});
test("trim neutralizes a held stick through elevator response", () => {
  const f = new Flight("free");
  f.input.trim = 0.1;
  run(f, 0.1);
  assert.ok(f.surfaces.pitch > 0);
  f.input.pitch = -0.1;
  run(f, 60);
  assert.ok(Math.abs(f.vel.y) < 1);
});
test("landing results agree across frame rates", () => {
  const stops = [30, 60, 144].map((fps) => {
    const s = new Simulation();
    s.flight = drop(1);
    s.flight.input.brake = true;
    for (let i = 0; i < fps * 12; i++) s.advance(1 / fps);
    return s.flight.landing?.stop;
  });
  assert.ok(stops[0] && new Set(stops).size === 1);
});
test("ten minutes at rest and cruise, 60 and 120 Hz", () => {
  for (const hz of [60, 120]) {
    const f = new Flight(),
      cruise = new Flight("free");
    for (let i = 0; i < 600; i++) {
      run(f, 1, hz);
      run(cruise, 1, hz);
      assert.ok(f.pos.y > 1.1 && f.pos.y <= 1.25 && f.vel.length() < 0.02);
      assert.ok(f.wheels.every((w) => w.normal >= 0 && w.compression < 0.15));
      assert.ok(
        Math.abs(cruise.pos.y - 800) < 1 && Math.abs(cruise.speed - 58) < 0.1,
      );
    }
  }
});
test("same flare floats farther at high speed and sinks faster at low speed", () => {
  function flare(speed: number) {
    const f = new Flight("landing");
    f.pos.y = 3.6;
    f.pos.z = -280;
    f.vel.z = -speed;
    f.input.pitch = 0.105;
    f.input.throttle = 0;
    while (!f.landing && f.elapsed < 20) f.step(1 / 120);
    return f.landing!.first;
  }
  const normal = flare(35.5);
  assert.ok(flare(36).distance > normal.distance);
  assert.ok(flare(30).sink > normal.sink);
});
test("banking reduces vertical lift at equal angle of attack", () => {
  const level = new Flight("free"),
    bank = new Flight("free");
  bank.attitude.multiply(
    new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), Math.PI / 3),
  );
  bank.step(1 / 120);
  level.step(1 / 120);
  assert.ok(bank.vel.y < level.vel.y);
});
