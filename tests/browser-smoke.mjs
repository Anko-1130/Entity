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

  const page = await browser.newPage({ viewport: { width: 1024, height: 720 }, deviceScaleFactor: 1 });
  const pageErrors = [];
  const consoleErrors = [];
  const browserEvents = [];
  browser.on("disconnected", () => browserEvents.push("browser-disconnected"));
  page.on("pageerror", (error) => pageErrors.push(error.stack ?? error.message));
  page.on("crash", () => browserEvents.push("page-crashed"));
  page.on("webglcontextlost", () => browserEvents.push("webgl-context-lost"));
  page.on("console", (message) => {
    if (message.type() === "error") consoleErrors.push(message.text());
  });

  const response = await page.goto(baseURL, { waitUntil: "networkidle" });
  assert.equal(response?.status(), 200);
  await mkdir(screenshotDir, { recursive: true });
  await page.waitForFunction(() => {
    const metrics = document.querySelector("#hud-metrics")?.textContent ?? "";
    return metrics.includes("FPS") && !document.querySelector(".fatal-error");
  }, null, { timeout: 20_000 });

  const gpu = await page.locator("#viewport").evaluate((canvas) => {
    const gl = canvas.getContext("webgl2");
    const parent = canvas.parentElement;
    return {
      webgl2: Boolean(gl),
      version: gl?.getParameter(gl.VERSION) ?? null,
      width: canvas.width,
      height: canvas.height,
      parentWidth: Math.round(parent?.clientWidth ?? 0),
      parentHeight: Math.round(parent?.clientHeight ?? 0),
    };
  });
  assert.ok(gpu.webgl2, "WebGL2 context must be created");
  assert.ok(gpu.width > 0 && gpu.height > 0, "viewport drawing buffer must be non-zero");
  assert.ok(gpu.version);
  assert.ok(Math.abs(gpu.width - gpu.parentWidth) <= 4, "renderer width must follow the center viewport, not the full browser window");
  assert.ok(Math.abs(gpu.height - gpu.parentHeight) <= 4, "renderer height must follow the center viewport, not the full browser window");

  assert.equal(await page.locator("#scene-panel").isVisible(), true);
  assert.equal(await page.locator("#inspector-panel").isVisible(), true);
  assert.equal(await page.locator("#asset-dock").isVisible(), true);
  assert.equal(await page.getByText("CURRENT ATMOSPHERE").count(), 0);
  assert.equal(await page.getByText("Ember Twilight").count(), 0);
  assert.equal(await page.locator("#cloud-amount").inputValue(), "0.025");
  await page.screenshot({ path: `${screenshotDir}/desktop-editor-dusk.png`, animations: "disabled" });

  await page.locator('[data-preset="night"]').first().click();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('[data-preset="night"]').first().getAttribute("aria-pressed"), "true");
  await page.screenshot({ path: `${screenshotDir}/desktop-editor-night.png`, animations: "disabled" });

  await page.locator("#create-box").click();
  await page.waitForTimeout(250);
  assert.equal(await page.locator("#object-tree .tree-object").count(), 1, "box creation must add an object to the hierarchy");
  assert.equal(await page.locator("#object-view").isVisible(), true, "creating an object must open its inspector");
  assert.equal(await page.locator("#object-properties").isVisible(), true);
  await page.screenshot({ path: `${screenshotDir}/desktop-editor-created-cube.png`, animations: "disabled" });
  const objectInspector = await page.locator("#object-properties").evaluate((node) => ({
    hidden: node.hidden,
    objectViewHidden: node.closest("#object-view")?.hidden ?? true,
    nameInput: node.querySelector("#object-name")?.value ?? null,
    html: node.innerHTML.slice(0, 500),
  }));
  assert.equal(objectInspector.objectViewHidden, false, JSON.stringify(objectInspector));
  assert.ok(objectInspector.nameInput?.includes("Cube"), JSON.stringify(objectInspector));
  await page.locator('[data-tool="rotate"]').click();
  assert.equal(await page.locator('[data-tool="rotate"]').getAttribute("aria-pressed"), "true");
  await page.locator("#create-sphere").click();
  assert.equal(await page.locator("#object-tree .tree-object").count(), 2, "sphere creation must update the hierarchy");
  await page.locator('[data-tool="translate"]').click();
  assert.equal(await page.locator('[data-tool="translate"]').getAttribute("aria-pressed"), "true");

  await page.locator("#grid-toggle").click();
  assert.equal(await page.locator("#grid-toggle").getAttribute("aria-pressed"), "false");
  await page.keyboard.press("g");
  assert.equal(await page.locator("#grid-toggle").getAttribute("aria-pressed"), "true");

  await page.locator("#asset-dock-toggle").click();
  assert.equal(await page.locator("#asset-dock").evaluate((node) => node.classList.contains("is-expanded")), true);
  await page.screenshot({ path: `${screenshotDir}/desktop-editor-with-objects.png`, animations: "disabled" });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(500);
  assert.ok(await page.locator("#viewport").isVisible());
  assert.ok(await page.locator(".appbar").boundingBox());
  await page.locator("#show-inspector").click();
  assert.equal(await page.locator("#inspector-panel").evaluate((node) => node.classList.contains("mobile-open")), true);
  await page.locator("#inspector-close-mobile").click();
  assert.equal(await page.locator("#inspector-panel").evaluate((node) => node.classList.contains("mobile-open")), false);
  await page.locator("#show-hierarchy").click();
  assert.equal(await page.locator("#scene-panel").evaluate((node) => node.classList.contains("mobile-open")), true);
  await page.screenshot({ path: `${screenshotDir}/mobile-hierarchy-drawer.png`, animations: "disabled" });
  await page.locator("#show-hierarchy").click();
  await page.locator("#show-inspector").click();
  assert.equal(await page.locator("#inspector-panel").evaluate((node) => node.classList.contains("mobile-open")), true);
  await page.screenshot({ path: `${screenshotDir}/mobile-inspector-drawer.png`, animations: "disabled" });
  await page.locator("#inspector-close-mobile").click();
  await page.screenshot({ path: `${screenshotDir}/mobile-editor.png`, animations: "disabled" });

  assert.deepEqual(pageErrors, [], "browser must not throw uncaught JavaScript errors");
  assert.deepEqual(consoleErrors, [], "browser must not emit console errors");
  process.stdout.write(JSON.stringify({
    result: "PASS",
    webgl: gpu.version,
    viewport: { width: gpu.width, height: gpu.height },
    desktop: "editor layout + environment presets + primitive creation + hierarchy + transform tools + grid + asset dock",
    mobile: "viewport + hierarchy drawer + inspector drawer",
    pageErrors: pageErrors.length,
    consoleErrors: consoleErrors.length,
    browserEvents,
  }, null, 2) + "\n");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
