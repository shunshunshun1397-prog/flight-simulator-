import assert from "node:assert/strict";
import { test } from "node:test";
import { PerspectiveCamera, Vector3 } from "three";
import { Flight } from "../src/physics";
import {
  readings,
  projectPitchMark,
  bankPointer,
  projectVelocity,
} from "../src/instruments";
import {
  approachInfo,
  approachConfig,
  headingDelta,
  runway,
  papiSignal,
  papiPositions,
} from "../src/navigation";
import { deg } from "../src/config";

test("IAS reflects density, TAS vector differs from GS, MSL differs from AGL and VSI has sign", () => {
  const f = new Flight("free");
  f.vel.set(0, 6, -55);
  const m = readings(f);
  assert.ok(m.ias < m.tas && m.gs < m.tas && m.agl < m.msl && m.vs > 0);
  f.vel.y = -6;
  assert.equal(readings(f).vs, -m.vs);
});
test("horizon sinks on pitch-up and rotates opposite both bank signs", () => {
  const camera = new PerspectiveCamera(54, 1.8, 0.08, 1000);
  const horizon = () => projectPitchMark(camera, 0, 0, 0)!;
  camera.rotation.x = 10 * deg;
  camera.updateMatrixWorld();
  assert.ok(horizon().y > 50);
  camera.rotation.x = -10 * deg;
  camera.updateMatrixWorld();
  assert.ok(horizon().y < 50);
  for (const sign of [-1, 1]) {
    camera.rotation.set(0, 0, sign * 20 * deg);
    camera.updateMatrixWorld();
    const left = projectPitchMark(camera, 0, 0, -5)!;
    const right = projectPitchMark(camera, 0, 0, 5)!;
    assert.ok(sign * (right.y - left.y) > 0);
  }
  assert.equal(headingDelta(0, 359), 1);
  assert.equal(headingDelta(359, 0), -1);
});
test("FPV projects ground velocity, including down and right, rejects rear and clipped tracks", () => {
  const c = new PerspectiveCamera(54, 1.8, 0.15, 1000);
  c.updateMatrixWorld();
  assert.deepEqual(projectVelocity(new Vector3(0, 0, -30), c), {
    x: 50,
    y: 50,
  });
  const p = projectVelocity(new Vector3(4, -4, -30), c)!;
  assert.ok(p.x > 50 && p.y > 50);
  for (const v of [
    [0, 0, 0],
    [0, 0, 30],
    [50, 0, -2],
  ])
    assert.equal(projectVelocity(new Vector3(...v), c), null);
});
for (const id of ["09", "27"] as const) {
  test(`runway ${id} LOC and GS are signed, distance dependent and gated`, () => {
    const r = runway(id);
    const point = (distance: number, cross = 0, delta = 0) => ({
      x: r.axis * cross,
      z: r.threshold + distance * r.axis,
      y:
        r.elevation +
        approachConfig.thresholdHeight +
        distance * Math.tan(3 * deg) +
        delta,
    });
    const on = approachInfo(point(5000), id);
    assert.ok(on.valid && Math.abs(on.loc) < 1e-8 && Math.abs(on.gs) < 1e-8);
    const right = approachInfo(point(5000, 100, 20), id);
    const left = approachInfo(point(2500, -100, -20), id);
    assert.ok(
      right.loc > 0 &&
        right.gs > 0 &&
        left.loc < 0 &&
        left.gs < 0 &&
        -left.loc > right.loc,
    );
    assert.equal(approachInfo(point(-100), id).valid, false);
    assert.equal(approachInfo(point(20000), id).valid, false);
    assert.equal(approachInfo(point(1000, 3000), id).valid, false);
  });
  test(`runway ${id} PAPI uses viewing angle at different distances`, () => {
    const r = runway(id),
      lamp = papiPositions(id)[0];
    for (const d of [1300, 4400]) {
      function lights(angle: number) {
        return papiSignal(
          {
            x: 0,
            z: lamp.z + r.axis * d,
            y: lamp.y + d * Math.tan(angle * deg),
          },
          id,
        );
      }
      assert.deepEqual(lights(3), [true, true, false, false]);
      assert.deepEqual(lights(4), [true, true, true, true]);
      assert.deepEqual(lights(2), [false, false, false, false]);
    }
    assert.equal(
      papiSignal({ x: 0, z: r.threshold - 100 * r.axis, y: 30 }, id),
      null,
    );
  });
}

test("bank pointer follows both signs and distinguishes off-scale bank", () => {
  for (const angle of [-45, -30, -15, -5, 0, 5, 15, 30, 45]) {
    assert.deepEqual(bankPointer(angle), { angle, limit: null });
  }
  assert.deepEqual(bankPointer(-45.01), { angle: null, limit: "left" });
  assert.deepEqual(bankPointer(90), { angle: null, limit: "right" });
});
