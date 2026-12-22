import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const baseURL = "http://127.0.0.1:4173";
const screenshotDir = "/tmp/entity-editor-qa";
const server = spawn(process.execPath, [
  "./node_modules/vite/bin/vite.js", "preview",
  "--host", "127.0.0.1", "--port", "4173", "--strictPort",
], { stdio: "inherit" });
let browser;

async function waitForServer() {
  const deadline = Date.now() + 25_000;
  while (Date.now() < deadline) {
    if (server.exitCode !== null) throw new Error(`Vite preview exited with ${server.exitCode}`);
    try {
      const response = await fetch(baseURL);
      if (response.ok) return;
    } catch { /* server is still starting */ }
    await delay(250);
  }
  throw new Error("Vite preview did not become ready within 25 seconds");
}

try {
  await waitForServer();
  browser = await chromium.launch({
    headless: true,
    args: [
      "--no-sandbox",
      "--enable-webgl",
      "--use-gl=angle",
      "--use-angle=swiftshader",
      "--enable-unsafe-swiftshader",
      "--disable-dev-shm-usage",
    ],
  });

  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  const consoleErrors = [];
  page.on("pageerror", (error) => pageErrors.push(error.stack ?? error.message));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  const response = await page.goto(baseURL, { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200, "production preview must respond with HTTP 200");
  await mkdir(screenshotDir, { recursive: true });
  await page.waitForFunction(() => {
    const metrics = document.querySelector("#hud-metrics")?.textContent ?? "";
    return metrics.includes("FPS") && !document.querySelector(".fatal-error");
  }, null, { timeout: 20_000 });

  const gpu = await page.locator("#viewport").evaluate((canvas) => {
    const gl = canvas.getContext("webgl2");
    return {
      webgl2: Boolean(gl),
      version: gl?.getParameter(gl.VERSION) ?? null,
      width: canvas.width,
      height: canvas.height,
    };
  });
  assert.ok(gpu.webgl2, "the engine must create a WebGL 2 context");
  assert.ok(gpu.width > 0 && gpu.height > 0, "the render canvas must have a non-zero drawing buffer");
  assert.ok(gpu.version, "WebGL 2 must report a context version");
  assert.equal(await page.locator(".fatal-error").count(), 0, "startup fallback must not be visible");
  await page.screenshot({ path: `${screenshotDir}/mobile-dusk.png`, animations: "disabled" });

  await page.locator('[data-preset="night"]').click();
  await page.waitForTimeout(350);
  await page.screenshot({ path: `${screenshotDir}/mobile-night.png`, animations: "disabled" });
  assert.equal(await page.locator('[data-preset="night"]').getAttribute("aria-pressed"), "true");
  await page.locator('[data-preset="day"]').click();
  assert.equal(await page.locator('[data-preset="day"]').getAttribute("aria-pressed"), "true");

  const topbar = await page.locator("#topbar").boundingBox();
  const brand = await page.locator(".brand-cluster").boundingBox();
  const quickbar = await page.locator(".quickbar").boundingBox();
  assert.ok(topbar && brand && quickbar, "mobile editor HUD must be visible");
  assert.ok(brand.x >= 0 && brand.x + brand.width <= 390, "brand metrics must fit within the mobile viewport");
  assert.ok(quickbar.x >= 0 && quickbar.x + quickbar.width <= 390, "quick controls must fit within the mobile viewport");
  assert.ok(brand.x + brand.width <= quickbar.x + 8, "mobile HUD groups must not overlap");
  assert.ok(await page.locator(".brand-glyph").count() === 0, "decorative E brand glyph must be absent");
  assert.ok(await page.locator(".brand-name").innerText() === "ENTITY", "wordmark must remain visible");
  assert.ok(await page.locator("#inspector").isVisible(), "collapsed mobile control sheet must remain visible");
  assert.equal(await page.locator("#water-reflection").count(), 0, "the editor must not expose showcase water controls");

  const gridToggle = page.locator("#grid-toggle");
  assert.equal(await gridToggle.getAttribute("aria-pressed"), "true", "construction grid must start enabled");
  await gridToggle.click();
  assert.equal(await gridToggle.getAttribute("aria-pressed"), "false", "grid button must disable the construction grid");
  await page.keyboard.press("g");
  assert.equal(await gridToggle.getAttribute("aria-pressed"), "true", "G must re-enable the construction grid");
  await gridToggle.click();
  assert.equal(await gridToggle.getAttribute("aria-pressed"), "false", "the grid remains independently switchable");
  await gridToggle.click();

  await page.locator("#sheet-handle").click();
  assert.equal(await page.locator("#sheet-handle").getAttribute("aria-expanded"), "true");
  assert.equal(await page.locator("#inspector-scroll").evaluate((element) => element.inert), false,
    "opening the bottom sheet must re-enable its controls");
  assert.ok(await page.locator("#cloud-amount").isVisible(), "mobile range controls must be reachable");
  await page.locator("#inspector-close").click();
  assert.equal(await page.locator("#sheet-handle").getAttribute("aria-expanded"), "false");
  assert.equal(await page.locator("#inspector-scroll").evaluate((element) => element.inert), true,
    "closing the bottom sheet must inert hidden controls");

  assert.deepEqual(pageErrors, [], "the page must not throw uncaught JavaScript errors");
  assert.deepEqual(consoleErrors, [], "the page must not emit browser console errors");
  process.stdout.write(JSON.stringify({
    result: "PASS",
    webgl: gpu.version,
    desktop: "startup + preset switching",
    mobile: "HUD fit + grid button/G shortcut + bottom-sheet open/close + control interactivity",
    pageErrors: pageErrors.length,
    consoleErrors: consoleErrors.length,
  }, null, 2) + "\n");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
