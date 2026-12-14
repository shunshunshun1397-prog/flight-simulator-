import { preview } from "vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4187 } });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
async function checkLayout(page, expectedRatio, showTouch = false) {
  await page.waitForFunction(
    ({ expectedRatio, showTouch }) => {
      const field = document
        .querySelector("#playfield")
        .getBoundingClientRect();
      const canvas = document.querySelector("#playfield canvas");
      const view = canvas.getBoundingClientRect();
      const marker = document
        .querySelector("#reticle circle")
        .getBoundingClientRect();
      const near = (a, b) => Math.abs(a - b) < 1.1;
      const ids = ["#menu", "#pause", "#heading", "#left", "#right", "footer"];
      if (showTouch) ids.push("#throttle", "aside");
      return (
        field.width > 0 &&
        near(field.width, visualViewport.width) &&
        near(field.height, visualViewport.height) &&
        near(field.left, view.left) &&
        near(field.top, view.top) &&
        near(field.width, view.width) &&
        near(field.height, view.height) &&
        near(canvas.width, field.width * expectedRatio) &&
        near(canvas.height, field.height * expectedRatio) &&
        near(marker.x + marker.width / 2, view.x + view.width / 2) &&
        near(marker.y + marker.height / 2, view.y + view.height / 2) &&
        ids.every((id) => {
          const box = document.querySelector(id).getBoundingClientRect();
          return (
            box.left >= field.left &&
            box.right <= field.right &&
            box.top >= field.top &&
            box.bottom <= field.bottom
          );
        }) &&
        (!showTouch ||
          [
            ["#right", "#throttle"],
            ["header nav", "#throttle"],
            ["aside", "#throttle"],
            ["footer", "aside"],
          ].every(([a, b]) => {
            const first = document.querySelector(a).getBoundingClientRect();
            const second = document.querySelector(b).getBoundingClientRect();
            return (
              first.bottom <= second.top ||
              first.right <= second.left ||
              second.right <= first.left
            );
          }))
      );
    },
    { expectedRatio, showTouch },
  );
}

try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
    deviceScaleFactor: 3,
  });
  const errors = [];
  page.on("pageerror", (e) => {
    errors.push(e);
    console.log(e);
  });
  page.on("console", (m) => {
    if (m.type() === "error") console.log(m.text());
  });
  page.setDefaultTimeout(8000);
  await page.goto(server.resolvedUrls.local[0]);
  await page.waitForSelector("#ias:not(:empty)");
  await page.screenshot({ path: "/tmp/runway.png" });
  const cameraMode = (mode) =>
    page.waitForFunction(
      (expected) =>
        document.querySelector("#playfield").dataset.view === expected,
      mode,
    );
  assert.equal(await page.locator(".tape").count(), 0);
  assert.equal(
    await page
      .locator("#left")
      .evaluate((el) => getComputedStyle(el).backgroundColor),
    "rgba(0, 0, 0, 0)",
  );
  assert.equal(
    await page.locator("#left").evaluate((el) => getComputedStyle(el).color),
    "rgb(0, 255, 102)",
  );
  await cameraMode("CHASE");
  for (const mode of ["FIRST PERSON", "COCKPIT", "CHASE"]) {
    await page.tap("#camera");
    await cameraMode(mode);
    assert.equal(await page.locator("#flap-angle").textContent(), "0°");
    assert.equal(await page.locator("#percent").textContent(), "0%");
    if (mode === "COCKPIT")
      await page.screenshot({ path: "/tmp/phase31-cockpit.png" });
    // The zoom guard intentionally rejects immediate repeats of header taps.
    await page.waitForTimeout(420);
  }
  await page.tap("#trim-up");
  await page.waitForFunction(
    () => document.querySelector("#trim-zero").textContent === "TRIM 1%",
  );
  await page.tap("#trim-zero");
  await page.tap("#menu");
  await page.check("#debug-toggle");
  await page.tap("#resume");
  await page.waitForFunction(() =>
    document.querySelector("#debug").textContent.includes("FPS"),
  );
  await page.tap("#menu");
  await page.uncheck("#debug-toggle");
  await page.tap("#resume");
  const c = await page.context().newCDPSession(page);
  const phoneMetrics = (width, height, portrait = false) =>
    c.send("Emulation.setDeviceMetricsOverride", {
      width,
      height,
      deviceScaleFactor: 3,
      mobile: true,
      screenOrientation: {
        type: portrait ? "portraitPrimary" : "landscapePrimary",
        angle: portrait ? 0 : 90,
      },
    });
  await checkLayout(page, 1.6, true);
  await phoneMetrics(667, 265);
  await checkLayout(page, 1.6, true);
  await phoneMetrics(844, 390);
  await checkLayout(page, 1.6, true);
  const throttle = page.locator("#throttle");
  const thumb = page.locator("#rail em");
  const lever = await throttle.boundingBox();
  assert.equal(lever.width, 55);
  assert.ok(Math.abs(lever.height - 234) < 1);
  const idle = await thumb.boundingBox();
  assert.equal(idle.width, 36);
  assert.equal(idle.height, 14);
  const viewportBeforeLever = await page.evaluate(() => [
    visualViewport.scale,
    scrollX,
    scrollY,
  ]);
  for (let i = 0; i < 2; i++)
    await page.touchscreen.tap(lever.x + 10, lever.y + 3);
  await page.waitForFunction(
    () => document.querySelector("#percent").textContent === "100%",
  );
  assert.ok(idle.y - (await thumb.boundingBox()).y > 170);
  assert.deepEqual(
    await page.evaluate(() => [visualViewport.scale, scrollX, scrollY]),
    viewportBeforeLever,
  );
  await page.touchscreen.tap(lever.x + 10, lever.y + lever.height - 3);
  await page.waitForFunction(
    () => document.querySelector("#percent").textContent === "0%",
  );

  const touchPoints = [];
  for (const id of ["stick", "throttle", "brake", "rudder"]) {
    const b = await page.locator("#" + id).boundingBox();
    touchPoints.push({
      id: touchPoints.length + 1,
      x: b.x + b.width * 0.78,
      y: b.y + b.height * (id === "throttle" ? 0.05 : 0.8),
    });
    await c.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints,
    });
  }
  await page.waitForFunction(
    () =>
      document.querySelector("#brake.active") &&
      document.querySelector("#percent").textContent === "100%" &&
      ["stick", "rudder"].every(
        (id) =>
          parseFloat(document.querySelector("#" + id + " em").style.left) > 55,
      ),
  );
  const viewport = () =>
    page.evaluate(() => [
      visualViewport.scale,
      visualViewport.offsetLeft,
      visualViewport.offsetTop,
      scrollX,
      scrollY,
    ]);
  const beforeGestures = await viewport();
  touchPoints[0].x += 220;
  await c.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints });
  await page.waitForFunction(
    () =>
      parseFloat(document.querySelector("#stick em").style.left) > 82 &&
      document.querySelector("#brake.active"),
  );
  await c.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForFunction(
    () =>
      !document.querySelector("#brake.active") &&
      document.querySelector("#stick em").style.left === "50%",
  );
  for (let i = 0; i < 2; i++) await page.touchscreen.tap(420, 135);
  for (let i = 0; i < 2; i++) await page.tap("#flap-down");
  await page.waitForFunction(() =>
    document.querySelector("#flap-angle").textContent.includes("20"),
  );
  assert.deepEqual(await viewport(), beforeGestures);

  async function checkRapidTaps() {
    const initial = await viewport();
    const field = await page.locator("#playfield").boundingBox();
    for (const y of [0.26, 0.5, 0.82]) {
      const pt = {
        x: field.x + field.width * 0.5,
        y: field.y + field.height * y,
      };
      for (let i = 0; i < 4; i++) await page.touchscreen.tap(pt.x, pt.y);
    }
    const target = await page.locator("#left").boundingBox();
    for (let i = 0; i < 2; i++)
      await page.touchscreen.tap(target.x + 5, target.y + 5);
    const tapTwice = async (selector) => {
      const b = await page.locator(selector).boundingBox();
      for (let i = 0; i < 2; i++)
        await page.touchscreen.tap(b.x + b.width / 2, b.y + b.height / 2);
    };
    await tapTwice("#trim-up");
    await tapTwice("#flap-down");
    await page.waitForFunction(
      () =>
        document.querySelector("#trim-zero").textContent === "TRIM 2%" &&
        document.querySelector("#flap-angle").textContent === "20°",
    );
    assert.deepEqual(await viewport(), initial);
    await page.evaluate(() => {
      for (const target of [
        document.body,
        document.querySelector("canvas"),
        document.querySelector("#left"),
      ]) {
        const start = new TouchEvent("touchstart", {
          bubbles: true,
          cancelable: true,
        });
        if (target.dispatchEvent(start))
          throw Error("Scenery touchstart was not cancelled");
      }
      const selectors = [
        "canvas",
        "#left",
        "#trim-up",
        "#flap-down",
        "#stick",
        "#throttle",
      ];
      for (const selector of selectors) {
        const target = document.querySelector(selector);
        if (getComputedStyle(target).touchAction !== "none")
          throw Error("Unexpected touch-action for " + selector);
        const event = new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
        });
        if (target.dispatchEvent(event))
          throw Error("Uncancelled touchend for " + selector);
      }
      for (const type of ["gesturestart", "gesturechange", "gestureend"]) {
        if (
          document.dispatchEvent(
            new Event(type, { bubbles: true, cancelable: true }),
          )
        )
          throw Error("Uncancelled " + type);
      }
    });
  }

  let nextTouchId = 10;
  async function simultaneous(order) {
    await page.waitForFunction(
      () =>
        document.querySelector("#trim-zero").textContent === "TRIM 0%" &&
        document.querySelector("#flap-angle").textContent === "0°",
    );

    const points = [];
    await page.evaluate(() => {
      window.testPointers = {};
      for (const id of ["stick", "trim-up", "flap-down"]) {
        document.getElementById(id).addEventListener(
          "pointerdown",
          (e) => {
            window.testPointers[id] = e.pointerId;
          },
          { once: true },
        );
      }
    });
    for (const id of ["stick", "trim-up", "flap-down"]) {
      const b = await page.locator("#" + id).boundingBox();
      points.push({
        id: nextTouchId++,
        x: b.x + b.width * 0.8,
        y: b.y + b.height * 0.5,
      });
      await c.send("Input.dispatchTouchEvent", {
        type: "touchStart",
        touchPoints: points,
      });
    }
    await page
      .waitForFunction(
        () =>
          document.querySelector("#flap-angle").textContent === "10°" &&
          document.querySelector("#trim-zero").textContent === "TRIM 1%" &&
          parseFloat(document.querySelector("#stick em").style.left) > 70,
      )
      .catch(async (error) => {
        console.log(
          await page.evaluate(() => ({
            trim: document.querySelector("#trim-zero").textContent,
            flap: document.querySelector("#flap-angle").textContent,
            stick: document.querySelector("#stick em").style.left,
            pointers: window.testPointers,
          })),
        );
        throw error;
      });
    const heldViewport = await viewport();
    await page.evaluate(() => {
      const button = document.querySelector("#trim-up");
      for (const pointerId of [101, 102]) {
        button.dispatchEvent(
          new PointerEvent("pointerdown", {
            pointerId,
            pointerType: "touch",
            button: 0,
            bubbles: true,
          }),
        );
        const end = new TouchEvent("touchend", {
          bubbles: true,
          cancelable: true,
        });
        if (button.dispatchEvent(end)) throw Error("Uncancelled trim gesture");
      }
    });
    await page.waitForFunction(
      () => document.querySelector("#trim-zero").textContent === "TRIM 3%",
    );
    assert.deepEqual(await viewport(), heldViewport);
    for (const id of order) {
      await page.evaluate((id) => {
        document.getElementById(id).dispatchEvent(
          new PointerEvent("pointerup", {
            pointerId: window.testPointers[id],
            bubbles: true,
          }),
        );
      }, id);
      if (id !== "stick")
        await page.waitForFunction(
          () => parseFloat(document.querySelector("#stick em").style.left) > 70,
        );
    }
    await c.send("Input.dispatchTouchEvent", {
      type: "touchEnd",
      touchPoints: [],
    });
    await page.waitForFunction(
      () => document.querySelector("#stick em").style.left === "50%",
    );
    assert.equal(await page.locator("#trim-zero").textContent(), "TRIM 3%");
    assert.equal(await page.locator("#flap-angle").textContent(), "10°");
    await page.tap("#trim-zero");
    await page.tap("#flap-up");
    assert.equal(await page.locator("#flap-up").isDisabled(), true);
  }
  await page.tap("#restart");
  await simultaneous(["flap-down", "trim-up", "stick"]);

  const defaultStick = (await page.locator("#stick").boundingBox()).width;
  await page.tap("#menu");
  await page.locator("#touch-pitch").fill("100");
  await page.locator("#touch-expo").fill("2.7");
  for (const percent of [60, 100, 160, 200, 300, 400]) {
    await page.locator("#touch-size").fill(String(percent));
    const rect = await page.locator("#stick").boundingBox();
    assert.ok(Math.abs(rect.width - (defaultStick * percent) / 100) < 1);
    assert.ok(rect.x + rect.width / 2 > 0 && rect.x + rect.width / 2 < 844);
    assert.ok(rect.y + rect.height / 2 > 0 && rect.y + rect.height / 2 < 390);
  }
  assert.ok(
    (await page.locator("#stick-preview").boundingBox()).width > defaultStick,
  );

  await page.reload();
  await page.tap("#menu");
  assert.equal(await page.locator("#touch-pitch").inputValue(), "100");
  assert.equal(await page.locator("#touch-expo").inputValue(), "2.7");
  assert.equal(await page.locator("#touch-size").inputValue(), "400");
  await page.tap("#resume");
  assert.ok((await page.locator("#stick").boundingBox()).width > defaultStick);
  await checkLayout(page, 1.6, true);
  // Drag the oversized stick from a visible part of its radius while real
  // throttle and trim touches are active, then rotate with the setting saved.
  const big = await page.locator("#stick").boundingBox();
  const trim = await page.locator("#trim-up").boundingBox();
  const lever400 = await page.locator("#throttle").boundingBox();
  const jumboPoints = [
    { id: 900, x: big.x + big.width * 0.76, y: big.y + big.height * 0.5 },
    { id: 901, x: lever400.x + lever400.width * 0.5, y: lever400.y + 3 },
    { id: 902, x: trim.x + trim.width * 0.5, y: trim.y + trim.height * 0.5 },
  ];
  for (let count = 1; count <= jumboPoints.length; count++)
    await c.send("Input.dispatchTouchEvent", {
      type: "touchStart",
      touchPoints: jumboPoints.slice(0, count),
    });
  await page.waitForFunction(
    () =>
      parseFloat(document.querySelector("#stick em").style.left) > 70 &&
      document.querySelector("#trim-zero").textContent === "TRIM 1%" &&
      document.querySelector("#percent").textContent === "100%",
  );
  await c.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForFunction(
    () => document.querySelector("#stick em").style.left === "50%",
  );
  await phoneMetrics(390, 844, true);
  await page.waitForSelector("#rotate-notice");
  await phoneMetrics(844, 390);
  await page.waitForSelector("#rotate-notice", { state: "hidden" });
  assert.ok(
    Math.abs(
      (await page.locator("#stick").boundingBox()).width - defaultStick * 4,
    ) < 1,
  );
  await page.tap("#restart");

  await page.tap("#menu");
  await page.tap("#touch-reset");
  assert.equal(await page.locator("#touch-pitch").inputValue(), "60");
  assert.equal(await page.locator("#touch-expo").inputValue(), "2");
  assert.equal(await page.locator("#touch-size").inputValue(), "100");
  await page.tap("#resume");
  await page.tap("#menu");
  await page.getByText("着陸練習", { exact: true }).tap();
  await page.waitForFunction(
    () => document.querySelector("#tas").textContent === "70",
  );
  await page.screenshot({ path: "/tmp/landing.png" });
  await page.tap("#flap-down");
  await page.waitForFunction(
    () =>
      document.querySelector("#flap-angle").textContent.includes("30") &&
      document.querySelector("#flap-down").disabled,
  );
  await page.tap("#restart");
  await page.waitForFunction(() =>
    document.querySelector("#flap-angle").textContent.includes("20"),
  );

  // Rotate during approach: the altitude must freeze and continue on return.
  await phoneMetrics(390, 844, true);
  await page.waitForSelector("#rotate-notice");
  await checkLayout(page, 1.6);
  const pausedAltitude = await page.locator("#alt").textContent();
  await page.waitForTimeout(750);
  assert.equal(await page.locator("#alt").textContent(), pausedAltitude);
  await phoneMetrics(844, 390);
  await page.waitForSelector("#rotate-notice", { state: "hidden" });
  await checkLayout(page, 1.6, true);
  await page.waitForFunction(
    (previous) => document.querySelector("#alt").textContent !== previous,
    pausedAltitude,
  );

  await page.tap("#menu");
  await page.getByText("離陸練習", { exact: true }).tap();
  await page.tap("#restart");
  await checkRapidTaps();

  await page.tap("#menu");
  await page.selectOption("#runway", "27");
  await page.selectOption("#approach", "high");
  await page.getByText("着陸練習", { exact: true }).tap();
  await page.waitForFunction(() => {
    const text = document.querySelector("#runway-info").textContent;
    return (
      text.includes("RWY 27") &&
      document.querySelector("#hdg").textContent === "270°" &&
      document.querySelector("#papi").querySelectorAll(".white").length === 4 &&
      document.querySelector("#ils-status").textContent.includes("LOC")
    );
  });
  assert.equal(await page.locator("#fpv").isVisible(), true);
  const papiPosition = await page.locator("#papi").boundingBox();
  const modeButton = await page.locator("#menu").boundingBox();
  assert.ok(papiPosition.y >= modeButton.y + modeButton.height);
  assert.ok(Math.abs(papiPosition.x - modeButton.x) < 1);
  assert.ok(
    await page
      .locator("#papi i")
      .first()
      .evaluate((el) => el.getBoundingClientRect().width < 6),
  );
  assert.ok(
    (await page.locator("#vertical-speed").textContent()).includes("VS"),
  );
  assert.match(await page.locator("#runway-info").textContent(), /XT -?\d+ ft/);
  for (const mode of ["FIRST PERSON", "COCKPIT", "CHASE"]) {
    await page.tap("#camera");
    await page.waitForFunction(
      (expected) =>
        document.querySelector("#playfield").dataset.view === expected,
      mode,
    );
    const pos = await page.locator("#papi").boundingBox();
    assert.ok(
      Math.abs(pos.x - papiPosition.x) < 1 &&
        Math.abs(pos.y - papiPosition.y) < 1,
    );
    await page.waitForTimeout(420);
  }

  await page.tap("#menu");
  const allowed = await page
    .locator("dialog")
    .evaluate((node) =>
      node.dispatchEvent(
        new TouchEvent("touchmove", { bubbles: true, cancelable: true }),
      ),
    );
  assert.equal(allowed, true);
  await page.getByLabel("飛行経路マーカー", { exact: true }).uncheck();
  await page.reload();
  await page.tap("#menu");
  assert.equal(
    await page.getByLabel("飛行経路マーカー", { exact: true }).isChecked(),
    false,
  );
  assert.equal(await page.locator("#runway").inputValue(), "27");
  await page.selectOption("#hud-view", "COCKPIT");
  await page.locator("#hud-size").fill("120");
  await page.locator("#hud-opacity").fill("65");
  await page.locator("#control-opacity").fill("35");
  await page.selectOption("#hud-color", "white");
  await page.tap("#resume");
  await cameraMode("COCKPIT");
  await checkLayout(page, 1.6, true);
  await page.tap("#restart");
  await checkRapidTaps();
  await page.reload();
  await cameraMode("COCKPIT");
  await page.tap("#menu");
  assert.equal(await page.locator("#hud-size").inputValue(), "120");
  assert.equal(await page.locator("#hud-opacity").inputValue(), "65");
  assert.equal(await page.locator("#control-opacity").inputValue(), "35");
  assert.equal(await page.locator("#hud-color").inputValue(), "white");
  await page.selectOption("#hud-view", "CHASE");
  assert.equal(await page.locator("#hud-size").inputValue(), "100");
  assert.equal(await page.locator("#hud-opacity").inputValue(), "100");
  await page.tap("#view-reset");
  assert.equal(await page.locator("#control-opacity").inputValue(), "45");
  await page.close();

  const desktop = await browser.newPage({
    viewport: { width: 1280, height: 720 },
  });
  desktop.setDefaultTimeout(8000);
  desktop.on("pageerror", (e) => errors.push(e));
  await desktop.goto(server.resolvedUrls.local[0]);
  await desktop.waitForSelector('body[data-controls="mouse"]', {
    state: "attached",
  });
  assert.equal(await desktop.locator("#stick").isVisible(), false);
  await desktop.setViewportSize({ width: 480, height: 800 });
  await checkLayout(desktop, 1);
  assert.equal(await desktop.locator("#rotate-notice").isVisible(), false);
  await desktop.setViewportSize({ width: 1280, height: 720 });
  await checkLayout(desktop, 1);
  await desktop.click("#fullscreen");
  await desktop.waitForFunction(() => !!document.fullscreenElement);
  await checkLayout(desktop, 1);
  await desktop.click("#menu");
  await desktop.getByText("自由飛行", { exact: true }).click();
  await desktop.keyboard.press("m");
  await desktop.waitForSelector("#mouse-center");
  const size = await desktop.evaluate(() => ({
    x: innerWidth / 2,
    y: innerHeight / 2,
  }));
  const levelHorizon = await desktop
    .locator('[data-pitch="0"]')
    .evaluate((el) => parseFloat(el.style.top));
  await desktop.mouse.move(size.x, size.y + 70);
  await desktop.waitForFunction(
    (previous) =>
      parseFloat(document.querySelector('[data-pitch="0"]').style.top) >
      previous + 2,
    levelHorizon,
  );
  assert.equal(await desktop.locator("#angles").count(), 0);
  assert.equal(await desktop.locator("#bank-scale span").count(), 9);
  for (const [pitch, style] of [
    [5, "solid"],
    [-5, "dashed"],
  ]) {
    const arm = desktop.locator(`[data-pitch="${pitch}"] .pitch-arm`);
    assert.equal(await arm.count(), 2);
    assert.equal(
      await arm.first().evaluate((el) => getComputedStyle(el).borderTopStyle),
      style,
    );
  }
  await desktop.keyboard.down("Home");
  await desktop.waitForFunction(
    () => !document.querySelector("#power").textContent.includes("TRIM 0%"),
  );
  await desktop.keyboard.up("Home");
  await desktop.keyboard.press("m");
  await desktop.waitForSelector("#mouse-center", { state: "hidden" });
  await desktop.keyboard.down("d");
  await desktop.waitForFunction(
    () => !document.querySelector("#bank-right-limit").hidden,
  );
  assert.equal(await desktop.locator("#bank-index").isVisible(), false);
  await desktop.keyboard.up("d");
  await desktop.keyboard.press("Escape");
  await desktop.selectOption("#control-mode", "keyboard");
  await desktop.locator("#mouse-pitch").evaluate((e) => {
    e.value = "1.5";
    e.dispatchEvent(new Event("change"));
  });
  await desktop.click("#resume");
  await desktop.reload();
  await desktop.waitForSelector('body[data-controls="keyboard"]', {
    state: "attached",
  });
  await desktop.keyboard.press("m");
  assert.equal(await desktop.locator("#mouse-center").isVisible(), false);
  await desktop.keyboard.press("Escape");
  assert.equal(await desktop.locator("#mouse-pitch").inputValue(), "1.5");
  await desktop.selectOption("#control-mode", "touch");
  await desktop.click("#resume");
  await desktop.waitForSelector("#stick");
  assert.deepEqual(errors, []);
  console.log("Browser checks passed");
} finally {
  await browser.close();
  await server.close();
}
