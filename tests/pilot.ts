import { smoothTouch, touchAxis } from "../src/pilot";
import { test } from "node:test";
import assert from "node:assert/strict";
import { Flight } from "../src/physics";
import { keyboardAxis, mouseAxis } from "../src/pilot";

test("mouse dead zone, fine control and saturation", () => {
  assert.equal(mouseAxis(0.04, 2), 0);
  assert.ok(mouseAxis(0.1, 1) > 0 && mouseAxis(0.1, 1) < 0.025);
  assert.ok(mouseAxis(0.2, 1) < mouseAxis(0.4, 1) / 2);
  assert.equal(mouseAxis(-1.5, 2), -1);
});

for (const mode of ["keyboard", "mouse"] as const) {
  test(`${mode} pitch input supports takeoff and landing`, () => {
    const dt = 1 / 120;
    const takeoff = new Flight();
    takeoff.input.throttle = 1;
    while (takeoff.speed < 29 && takeoff.elapsed < 20) takeoff.step(dt);
    for (let i = 0; i < 600; i++) {
      takeoff.input.pitch =
        mode === "mouse"
          ? mouseAxis(0.83, 1)
          : keyboardAxis(takeoff.input.pitch, 0.65, dt);
      takeoff.step(dt);
    }
    assert.ok(!takeoff.contact && takeoff.pos.y > 4);

    const landing = new Flight("landing");
    while (
      landing.pos.y > (mode === "mouse" ? 3.6 : 2.7) &&
      landing.elapsed < 180
    )
      landing.step(dt);
    landing.input.throttle = 0;
    const start = landing.elapsed;
    while (!landing.contact && landing.elapsed < start + 12) {
      landing.input.pitch =
        mode === "mouse"
          ? mouseAxis(0.31, 1)
          : keyboardAxis(
              landing.input.pitch,
              landing.elapsed - start < 0.28 ? 0.65 : 0,
              dt,
            );
      landing.step(dt);
    }
    const touchdown = landing.records[0];
    assert.ok(
      touchdown && touchdown.wheel < 2 && touchdown.distance < 600,
      JSON.stringify(touchdown),
    );
    landing.input.pitch = 0;
    landing.input.brake = true;
    for (let i = 0; i < 2160; i++) landing.step(dt);
    assert.ok(landing.groundSpeed < 0.1);
  });
}

test("touch Expo softens small inputs and permits full deflection", () => {
  assert.equal(touchAxis(0.04, 0.6, 2, 0.05), 0);
  assert.ok(touchAxis(0.15, 0.6, 2, 0.05) < 0.01);
  assert.equal(touchAxis(1, 0.6, 2, 0.05), 0.6);
  assert.equal(touchAxis(-2, 1, 2, 0.05), -1);
  assert.ok(smoothTouch(0, 1, 1 / 60) < 0.5);
  assert.ok(smoothTouch(0, 1, 0.105) > 0.94);
  assert.equal(smoothTouch(0, 0, 1 / 60), 0);
});
