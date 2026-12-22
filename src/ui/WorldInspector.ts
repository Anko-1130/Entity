type TimePreset = "day" | "dusk" | "night";

interface AtmospherePreset {
  sun: number[];
  clouds: number;
  depth: number;
}

interface LightControl {
  intensity: number;
}

interface EngineControl {
  atmosphere: {
    setPreset(name: TimePreset): AtmospherePreset;
    setSunHeight(value: number): void;
    setCloudCoverage(value: number): void;
    setCloudDepth(value: number): void;
    setStarIntensity(value: number): void;
    setGalaxyIntensity(value: number): void;
  };
  graphics: {
    csm: { lights: LightControl[] };
    renderer: { toneMappingExposure: number };
    fogPass: {
      density: number;
      pass: { uniforms: { uFogColor: { value: { setHex(value: number): unknown } } } };
    };
    bloomPass: { strength: number };
  };
  ambient: { intensity: number };
  hemi: { intensity: number };
  gi: {
    grid: LightControl;
    status: string;
    requestRefresh(): void;
  } | null;
  refreshEnvironment(): unknown;
  camera: { position: { set(x: number, y: number, z: number): unknown } };
}

interface CameraControls {
  target: { set(x: number, y: number, z: number): unknown };
  update(): void;
}

interface EditorView {
  grid: { visible: boolean };
}

interface PresetSettings {
  title: string;
  description: string;
  sunIntensity: number;
  ambient: number;
  hemi: number;
  exposure: number;
  fog: number;
  fogColor: number;
  bloom: number;
  depth: number;
  stars: number;
  galaxy: number;
}

const PRESETS: Record<TimePreset, PresetSettings> = {
  day: {
    title: "Daylight", description: "散乱光が広がる、澄んだ昼の大気。",
    sunIntensity: 2.2, ambient: 0.12, hemi: 0.48,
    exposure: 0.98, fog: 0.00010, fogColor: 0x7898b7, bloom: 0.08,
    depth: 0.92, stars: 1, galaxy: 1,
  },
  dusk: {
    title: "Ember Twilight", description: "暖かな地平線から藍色へ移ろう、立体的な薄明。",
    sunIntensity: 2.35, ambient: 0.075, hemi: 0.30,
    exposure: 0.98, fog: 0.00016, fogColor: 0x8e6676, bloom: 0.12,
    depth: 1.12, stars: 1, galaxy: 1,
  },
  night: {
    title: "Deep Cosmos", description: "全天に散らばる星々と、空を横断する銀河。",
    sunIntensity: 0.12, ambient: 0.035, hemi: 0.12,
    exposure: 0.92, fog: 0.00008, fogColor: 0x202d50, bloom: 0.10,
    depth: 0.82, stars: 1.15, galaxy: 1.25,
  },
};

function requireElement<T extends HTMLElement>(id: string): T {
  const element = document.getElementById(id);
  if (!element) throw new Error(`Missing UI element: #${id}`);
  return element as T;
}

/** TypeScript-only UI controller. It owns DOM listeners, not the render loop. */
export class WorldInspector {
  private readonly abort = new AbortController();
  private readonly mobileSheet = window.matchMedia("(max-width: 900px)");
  private readonly inspector = requireElement<HTMLElement>("inspector");
  private readonly sheetHandle = requireElement<HTMLElement>("sheet-handle");
  private readonly toast = requireElement<HTMLElement>("toast");
  private readonly presetName = requireElement<HTMLElement>("preset-name");
  private readonly presetDescription = requireElement<HTMLElement>("preset-description");
  private readonly giStatus = requireElement<HTMLElement>("gi-status");
  private readonly uiToggle = requireElement<HTMLButtonElement>("toggle-ui");
  private readonly canvas = requireElement<HTMLCanvasElement>("viewport");
  private toastTimer = 0;
  private lastStatusUpdate = 0;

  constructor(
    private readonly engine: EngineControl,
    private readonly controls: CameraControls,
    private readonly editorView: EditorView,
  ) {
    this.bindEvents();
    this.applyPreset("dusk", false);
    // A single GGX environment capture at startup. Slider input never triggers
    // a capture until release, keeping the animation loop free of UI work.
    this.engine.refreshEnvironment();
  }

  private showToast(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.add("is-visible");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove("is-visible"), 1800);
  }

  private setPresetButtons(name: string): void {
    document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
      const selected = button.dataset.preset === name;
      button.classList.toggle("is-active", selected);
      button.setAttribute("aria-pressed", String(selected));
    });
  }

  private setRangeValue(id: string, value: number, formatted: string): void {
    const input = requireElement<HTMLInputElement>(id);
    const output = requireElement<HTMLOutputElement>(`${id}-value`);
    input.value = String(value);
    const min = Number(input.min);
    const max = Number(input.max);
    const ratio = ((value - min) / (max - min)) * 100;
    input.style.setProperty("--range-progress", `${Math.max(0, Math.min(100, ratio))}%`);
    output.value = formatted;
  }

  private applyPreset(name: TimePreset, capture = true): void {
    const settings = PRESETS[name];
    const skyPreset = this.engine.atmosphere.setPreset(name);
    this.engine.graphics.csm.lights.forEach((light) => { light.intensity = settings.sunIntensity; });
    this.engine.ambient.intensity = settings.ambient;
    this.engine.hemi.intensity = settings.hemi;
    this.engine.graphics.renderer.toneMappingExposure = settings.exposure;
    this.engine.graphics.fogPass.density = settings.fog;
    this.engine.graphics.fogPass.pass.uniforms.uFogColor.value.setHex(settings.fogColor);
    this.engine.graphics.bloomPass.strength = settings.bloom;

    this.engine.atmosphere.setStarIntensity(settings.stars);
    this.engine.atmosphere.setGalaxyIntensity(settings.galaxy);
    if (this.engine.gi) this.engine.gi.grid.intensity = 1;

    this.presetName.textContent = settings.title;
    this.presetDescription.textContent = settings.description;
    this.setPresetButtons(name);
    this.setRangeValue("sun-height", skyPreset.sun[1], skyPreset.sun[1].toFixed(2));
    this.setRangeValue("cloud-amount", skyPreset.clouds, `${Math.round(skyPreset.clouds * 100)}%`);
    this.setRangeValue("cloud-depth", settings.depth, settings.depth.toFixed(2));
    this.setRangeValue("star-intensity", settings.stars, `${Math.round(settings.stars * 100)}%`);
    this.setRangeValue("galaxy-intensity", settings.galaxy, `${Math.round(settings.galaxy * 100)}%`);
    this.setRangeValue("fog-density", settings.fog, settings.fog.toFixed(5));
    this.setRangeValue("gi-intensity", 1, "100%");
    this.setRangeValue("exposure", settings.exposure, settings.exposure.toFixed(2));
    this.setRangeValue("bloom-strength", settings.bloom, settings.bloom.toFixed(2));

    if (capture) this.engine.refreshEnvironment();
  }

  private onSettingInput(input: HTMLInputElement): void {
    const value = Number(input.value);
    const setting = input.dataset.setting ?? "";
    const formatted: Record<string, string> = {
      sunHeight: value.toFixed(2),
      clouds: `${Math.round(value * 100)}%`,
      cloudDepth: value.toFixed(2),
      stars: `${Math.round(value * 100)}%`,
      galaxy: `${Math.round(value * 100)}%`,
      fog: value.toFixed(5),
      gi: `${Math.round(value * 100)}%`,
      exposure: value.toFixed(2),
      bloom: value.toFixed(2),
    };
    this.setRangeValue(input.id, value, formatted[setting] ?? value.toFixed(2));
    this.setPresetButtons("custom");
    this.presetName.textContent = "Custom atmosphere";
    this.presetDescription.textContent = "光と大気をリアルタイムに調整中。";

    switch (setting) {
      case "sunHeight":
        this.engine.atmosphere.setSunHeight(value);
        break;
      case "clouds":
        this.engine.atmosphere.setCloudCoverage(value);
        break;
      case "cloudDepth":
        this.engine.atmosphere.setCloudDepth(value);
        break;
      case "stars":
        this.engine.atmosphere.setStarIntensity(value);
        break;
      case "galaxy":
        this.engine.atmosphere.setGalaxyIntensity(value);
        break;
      case "fog":
        this.engine.graphics.fogPass.density = value;
        break;
      case "gi":
        if (this.engine.gi) this.engine.gi.grid.intensity = value;
        break;
      case "exposure":
        this.engine.graphics.renderer.toneMappingExposure = value;
        break;
      case "bloom":
        this.engine.graphics.bloomPass.strength = value;
        break;
    }
  }

  private toggleSheet(force?: boolean): void {
    if (!this.mobileSheet.matches) return;
    const open = force ?? !this.inspector.classList.contains("is-open");
    this.inspector.classList.toggle("is-open", open);
    const scroll = requireElement<HTMLElement>("inspector-scroll");
    const foot = requireElement<HTMLElement>("inspector-foot");
    scroll.inert = !open;
    foot.inert = !open;
    this.sheetHandle.setAttribute("aria-expanded", String(open));
  }

  private bindEvents(): void {
    const signal = this.abort.signal;

    for (const input of document.querySelectorAll<HTMLInputElement>("[data-setting]")) {
      input.addEventListener("input", () => this.onSettingInput(input), { signal });
      if (["sunHeight", "clouds", "cloudDepth", "stars", "galaxy"].includes(input.dataset.setting ?? "")) {
        input.addEventListener("change", () => {
          this.engine.refreshEnvironment();
          this.showToast("Environment lighting refreshed");
        }, { signal });
      }
    }

    document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
      button.addEventListener("click", () => {
        const name = button.dataset.preset as TimePreset;
        this.applyPreset(name);
        this.showToast(`${PRESETS[name].title} · Atmosphere updated`);
      }, { signal });
    });

    requireElement<HTMLButtonElement>("camera-reset").addEventListener("click", () => {
      this.engine.camera.position.set(0, 8, 24);
      this.controls.target.set(0, 1.5, 0);
      this.controls.update();
      this.showToast("Camera view reset");
    }, { signal });

    const gridToggle = requireElement<HTMLButtonElement>("grid-toggle");
    gridToggle.addEventListener("click", () => {
      const visible = !this.editorView.grid.visible;
      this.editorView.grid.visible = visible;
      gridToggle.classList.toggle("is-active", visible);
      gridToggle.setAttribute("aria-pressed", String(visible));
      gridToggle.title = visible ? "グリッド線を非表示" : "グリッド線を表示";
      this.showToast(visible ? "Construction grid enabled" : "Construction grid hidden");
    }, { signal });

    this.uiToggle.addEventListener("click", () => {
      const hidden = document.body.classList.toggle("ui-hidden");
      this.uiToggle.setAttribute("aria-pressed", String(hidden));
      this.uiToggle.querySelector("span")!.textContent = hidden ? "UI表示" : "UI非表示";
    }, { signal });

    this.canvas.addEventListener("pointerdown", (event) => {
      if (!document.body.classList.contains("ui-hidden")) return;
      document.body.classList.remove("ui-hidden");
      this.uiToggle.setAttribute("aria-pressed", "false");
      this.uiToggle.querySelector("span")!.textContent = "UI非表示";
      event.preventDefault();
      event.stopImmediatePropagation();
    }, { capture: true, signal });

    window.addEventListener("keydown", (event) => {
      const target = event.target;
      const editing = target instanceof HTMLInputElement
        || target instanceof HTMLTextAreaElement
        || target instanceof HTMLSelectElement;
      if (event.code === "KeyG" && !editing && !event.repeat) {
        event.preventDefault();
        gridToggle.click();
        return;
      }
      if (event.code === "Escape" && document.body.classList.contains("ui-hidden")) {
        document.body.classList.remove("ui-hidden");
        this.uiToggle.setAttribute("aria-pressed", "false");
        this.uiToggle.querySelector("span")!.textContent = "UI非表示";
      }
    }, { signal });

    this.sheetHandle.addEventListener("keydown", (event) => {
      if (event.code !== "Enter" && event.code !== "Space") return;
      event.preventDefault();
      this.toggleSheet();
    }, { signal });

    this.sheetHandle.addEventListener("pointerdown", (event) => {
      this.sheetHandle.dataset.startY = String(event.clientY);
      this.sheetHandle.setPointerCapture(event.pointerId);
    }, { signal });

    this.sheetHandle.addEventListener("pointerup", (event) => {
      const startY = Number(this.sheetHandle.dataset.startY || event.clientY);
      const delta = event.clientY - startY;
      if (Math.abs(delta) > 18) this.toggleSheet(delta < 0);
      else this.toggleSheet();
      this.sheetHandle.dataset.startY = "";
    }, { signal });

    this.sheetHandle.addEventListener("pointercancel", () => {
      this.sheetHandle.dataset.startY = "";
    }, { signal });

    this.mobileSheet.addEventListener("change", () => {
      this.inspector.classList.remove("is-open");
      const collapsed = this.mobileSheet.matches;
      requireElement<HTMLElement>("inspector-scroll").inert = collapsed;
      requireElement<HTMLElement>("inspector-foot").inert = collapsed;
      this.sheetHandle.setAttribute("aria-expanded", "false");
    }, { signal });

    if (this.mobileSheet.matches) {
      requireElement<HTMLElement>("inspector-scroll").inert = true;
      requireElement<HTMLElement>("inspector-foot").inert = true;
    }

    requireElement<HTMLButtonElement>("refresh-gi").addEventListener("click", () => {
      if (!this.engine.gi) {
        this.showToast("GI is disabled");
        return;
      }
      this.engine.gi.requestRefresh();
      this.showToast("GI probe refresh queued");
    }, { signal });

    requireElement<HTMLButtonElement>("inspector-close").addEventListener("click", () => {
      this.toggleSheet(false);
    }, { signal });
  }

  /** Called by the existing frame hook at a low cadence; no extra animation loop. */
  update(elapsed: number): void {
    if (elapsed - this.lastStatusUpdate < 0.45) return;
    const status = this.engine.gi?.status ?? "GI · DISABLED";
    this.giStatus.textContent = status.length > 34 ? status.slice(0, 31) + "…" : status;
    this.lastStatusUpdate = elapsed;
  }

  dispose(): void {
    this.abort.abort();
    window.clearTimeout(this.toastTimer);
  }
}