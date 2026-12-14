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
  await c.send("Input.dispatchTouchEvent", {
    type: "touchEnd",
    touchPoints: [],
  });
  await page.waitForFunction(
    () =>
      !document.querySelector("#brake.active") &&
      document.querySelector("#stick em").style.left === "50%",
  );
  await page.tap("#menu");
  await page.getByText("着陸練習", { exact: true }).tap();
  await page.waitForFunction(
    () => document.querySelector("#ias").textContent === "70",
  );
  await page.screenshot({ path: "/tmp/landing.png" });
  await page.keyboard.press("c");
  await page.keyboard.press("f");
  await page.waitForFunction(() =>
    document.querySelector("#flaps").textContent.includes("30"),
  );
  await page.tap("#restart");
  await page.waitForFunction(() =>
    document.querySelector("#flaps").textContent.includes("20"),
  );
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.keyboard.press("Escape");
  await page.getByText("自由飛行", { exact: true }).click();
  await page.waitForFunction(
    () => Number(document.querySelector("#ias").textContent) > 100,
  );
  await page.screenshot({ path: "/tmp/free.png" });
  assert.deepEqual(errors, []);
  console.log("Browser checks passed");
} finally {
  await browser.close();
  await server.close();
}
