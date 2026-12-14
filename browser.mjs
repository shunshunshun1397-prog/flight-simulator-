import { preview } from "vite";
import { chromium } from "playwright-core";
import assert from "node:assert/strict";
const server = await preview({ preview: { host: "127.0.0.1", port: 4187 } });
const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/bin/chromium",
  args: ["--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({
    viewport: { width: 844, height: 390 },
    hasTouch: true,
    isMobile: true,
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
  const c = await page.context().newCDPSession(page);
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
      document.querySelector("#stick em").style.left === "84%" &&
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
  for (let i = 0; i < 2; i++) await page.tap("#flaps");
  await page.waitForFunction(() =>
    document.querySelector("#flaps").textContent.includes("20"),
  );
  assert.deepEqual(await viewport(), beforeGestures);

  await page.tap("#menu");
  await page.locator("#touch-pitch").fill("100");
  await page.locator("#touch-expo").fill("2.7");
  await page.reload();
  await page.tap("#menu");
  assert.equal(await page.locator("#touch-pitch").inputValue(), "100");
  assert.equal(await page.locator("#touch-expo").inputValue(), "2.7");
  await page.tap("#touch-reset");
  assert.equal(await page.locator("#touch-pitch").inputValue(), "60");
  assert.equal(await page.locator("#touch-expo").inputValue(), "2");
  await page.tap("#resume");
  await page.tap("#menu");
  await page.getByText("着陸練習", { exact: true }).tap();
  await page.waitForFunction(
    () => document.querySelector("#ias").textContent === "70",
  );
  await page.screenshot({ path: "/tmp/landing.png" });
  await page.tap("#flaps");
  await page.waitForFunction(() =>
    document.querySelector("#flaps").textContent.includes("30"),
  );
  await page.tap("#restart");
  await page.waitForFunction(() =>
    document.querySelector("#flaps").textContent.includes("20"),
  );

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
  await desktop.click("#fullscreen");
  await desktop.waitForFunction(() => !!document.fullscreenElement);
  await desktop.click("#menu");
  await desktop.getByText("自由飛行", { exact: true }).click();
  await desktop.keyboard.press("m");
  await desktop.waitForSelector("#mouse-center");
  const size = await desktop.evaluate(() => ({
    x: innerWidth / 2,
    y: innerHeight / 2,
  }));
  await desktop.mouse.move(size.x, size.y + 70);
  await desktop.waitForFunction(
    () =>
      Number(
        document.querySelector("#angles").textContent.match(/P (-?\d+)/)[1],
      ) > 1,
  );
  await desktop.keyboard.down("Home");
  await desktop.waitForFunction(
    () => !document.querySelector("#power").textContent.includes("TRIM 0%"),
  );
  await desktop.keyboard.up("Home");
  await desktop.keyboard.press("m");
  await desktop.waitForSelector("#mouse-center", { state: "hidden" });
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
