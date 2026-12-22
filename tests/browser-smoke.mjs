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

  assert.equal(await page.locator("#editor-home").isVisible(), true, "project home must be the default screen");
  assert.equal(await page.locator("#asset-dock").isVisible(), true, "project assets dock must be available from the default workspace");
  await page.screenshot({ path: `${screenshotDir}/desktop-project-home.png`, animations: "disabled" });
  assert.equal(await page.locator(".viewport-workspace").isVisible(), false, "3D viewport must stay hidden until SCENE is opened");
  assert.equal(await page.locator(".viewport-center-hint").count(), 0, "the centered world-building hint must not exist");
  await page.locator("#scene-mode-enter").click();
  await page.waitForFunction(() => document.body.classList.contains("scene-mode") &&
    document.querySelector("#viewport")?.clientWidth >= window.innerWidth - 4, null, { timeout: 5_000 });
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
  await page.keyboard.press("Escape");
  assert.equal(await page.locator("#editor-home").isVisible(), true, "leaving SCENE must return to the project home");

  assert.equal(await page.locator("#scene-panel").isVisible(), true);
  assert.equal(await page.locator("#inspector-panel").isVisible(), true);
  assert.equal(await page.locator("#asset-dock").isVisible(), true);
  assert.equal(await page.getByText("CURRENT ATMOSPHERE").count(), 0);
  assert.equal(await page.getByText("Ember Twilight").count(), 0);
  assert.equal(await page.locator("#cloud-amount").inputValue(), "0.12");
  await page.locator('[data-preset="day"]').first().click();
  assert.equal(await page.locator("#cloud-amount").inputValue(), "0.18", "day preset must use sparse daytime cumulus");
  assert.equal(await page.locator("#star-intensity").inputValue(), "0");
  await page.screenshot({ path: `${screenshotDir}/desktop-editor-day.png`, animations: "disabled" });
  await page.locator('[data-preset="dusk"]').first().click();
  assert.equal(await page.locator("#cloud-amount").inputValue(), "0.12", "dusk preset must retain a light broken-cloud layer");
  await page.screenshot({ path: `${screenshotDir}/desktop-editor-dusk.png`, animations: "disabled" });

  await page.locator('[data-preset="night"]').first().click();
  await page.waitForTimeout(500);
  assert.equal(await page.locator('[data-preset="night"]').first().getAttribute("aria-pressed"), "true");
  assert.equal(await page.locator("#star-intensity").inputValue(), "1.42", "night preset must reveal a dense star field");
  assert.equal(await page.locator("#galaxy-intensity").inputValue(), "1.68", "night preset must reveal the galactic band");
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

  // SCENE mode must replace the editor chrome with a full-viewport world.
  await page.locator("#scene-mode-enter").click();
  assert.equal(await page.evaluate(() => document.body.classList.contains("scene-mode")), true);
  await page.waitForFunction(() => {
    const canvas = document.querySelector("#viewport");
    return canvas && canvas.width >= window.innerHeight - 4 && canvas.height >= window.innerWidth - 4;
  }, null, { timeout: 5_000 });
  const portraitSceneTransform = await page.locator(".workspace").evaluate((node) => getComputedStyle(node).transform);
  assert.notEqual(portraitSceneTransform, "none", "portrait mobile SCENE must rotate into landscape orientation");
  await page.waitForTimeout(120);
  assert.equal(await page.locator(".appbar").isVisible(), false);
  assert.equal(await page.locator(".toolbar").isVisible(), false);
  assert.equal(await page.locator("#scene-panel").isVisible(), false);
  assert.equal(await page.locator("#asset-dock").isVisible(), false);
  assert.equal(await page.locator("#scene-mode-hud").isVisible(), true);
  assert.equal(await page.locator("#scene-grid-toggle").getAttribute("aria-pressed"), "true");
  await page.locator("#scene-grid-toggle").click();
  assert.equal(await page.locator("#scene-grid-toggle").getAttribute("aria-pressed"), "false");
  await page.locator("#scene-grid-toggle").click();
  assert.equal(await page.locator("#scene-grid-toggle").getAttribute("aria-pressed"), "true");
  const sceneViewport = await page.locator("#viewport").boundingBox();
  assert.ok(sceneViewport && sceneViewport.width >= 1000 && sceneViewport.height >= 700,
    `SCENE canvas must fill the desktop viewport: ${JSON.stringify(sceneViewport)}`);
  await page.screenshot({ path: `${screenshotDir}/desktop-scene-mode.png`, animations: "disabled" });
  await page.locator("#scene-settings-toggle").click();
  assert.equal(await page.locator("#scene-settings-toggle").getAttribute("aria-expanded"), "true");
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#inspector-panel")).visibility === "visible",
    null, { timeout: 2_000 });
  assert.equal(await page.locator("#inspector-panel").isVisible(), true);
  assert.equal(await page.locator('[data-inspector-tab="environment"]').getAttribute("aria-selected"), "true",
    "SCENE settings should open on the environment tab");
  const sceneSettingsBounds = await page.locator("#inspector-panel").boundingBox();
  assert.ok(sceneSettingsBounds && sceneSettingsBounds.width <= 400 && sceneSettingsBounds.x > 600,
    `SCENE settings must be a compact right overlay: ${JSON.stringify(sceneSettingsBounds)}`);
  await page.screenshot({ path: `${screenshotDir}/desktop-scene-settings.png`, animations: "disabled" });
  await page.locator("#inspector-close-mobile").click();
  assert.equal(await page.locator("#inspector-panel").isVisible(), false);
  await page.locator("#scene-settings-toggle").click();
  await page.locator("#scene-editor-return").click();
  assert.equal(await page.evaluate(() => document.body.classList.contains("scene-mode")), false);
  assert.equal(await page.locator(".appbar").isVisible(), true);
  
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

  await page.locator("#scene-mode-enter").click();
  assert.equal(await page.evaluate(() => document.body.classList.contains("scene-mode")), true);
  await page.waitForFunction(() => {
    const canvas = document.querySelector("#viewport");
    return canvas && canvas.width >= window.innerWidth - 4 && canvas.height >= window.innerHeight - 4;
  }, null, { timeout: 5_000 });
  await page.waitForTimeout(120);
  const mobileSceneViewport = await page.locator("#viewport").boundingBox();
  assert.ok(mobileSceneViewport && mobileSceneViewport.width >= 820 && mobileSceneViewport.height >= 380,
    `portrait mobile SCENE must render in landscape dimensions: ${JSON.stringify(mobileSceneViewport)}`);
  await page.screenshot({ path: `${screenshotDir}/mobile-scene-mode.png`, animations: "disabled" });
  await page.locator("#scene-settings-toggle").click();
  await page.waitForFunction(() => getComputedStyle(document.querySelector("#inspector-panel")).visibility === "visible",
    null, { timeout: 2_000 });
  assert.equal(await page.locator("#inspector-panel").isVisible(), true);
  const mobileSettingsBounds = await page.locator("#inspector-panel").boundingBox();
  assert.ok(mobileSettingsBounds && mobileSettingsBounds.width <= 370 && mobileSettingsBounds.x >= 10,
    `mobile SCENE settings must remain within the viewport: ${JSON.stringify(mobileSettingsBounds)}`);
  await page.screenshot({ path: `${screenshotDir}/mobile-scene-settings.png`, animations: "disabled" });
  await page.locator("#scene-editor-return").click();
  assert.equal(await page.evaluate(() => document.body.classList.contains("scene-mode")), false);

  assert.deepEqual(pageErrors, [], "browser must not throw uncaught JavaScript errors");
  assert.deepEqual(consoleErrors, [], "browser must not emit console errors");
  process.stdout.write(JSON.stringify({
    result: "PASS",
    webgl: gpu.version,
    viewport: { width: gpu.width, height: gpu.height },
    desktop: "editor + time-of-day atmosphere + primitive editing + immersive SCENE + glass settings drawer + grid",
    mobile: "editor drawers + immersive full-screen SCENE + responsive settings overlay",
    pageErrors: pageErrors.length,
    consoleErrors: consoleErrors.length,
    browserEvents,
  }, null, 2) + "\n");
} finally {
  if (browser) await browser.close();
  server.kill("SIGTERM");
}
