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

interface EnvironmentLights {
  warmPoint: LightControl;
  coolPoint: LightControl;
  mountainMaterials: Array<{ color: { setHex(value: number): unknown } }>;
  waterMaterial: { roughness: number; clearcoatRoughness: number; envMapIntensity: number };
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
  warm: number;
  cool: number;
  mountains: number[];
  depth: number;
}

const PRESETS: Record<TimePreset, PresetSettings> = {
  day: {
    title: "Daylight", description: "澄んだ青空と、柔らかな自然光。",
    sunIntensity: 3.0, ambient: 0.12, hemi: 0.55,
    exposure: 1.12, fog: 0.00046, fogColor: 0x789bb8, bloom: 0.22,
    warm: 72, cool: 92, mountains: [0x8095a6, 0x5c7186, 0x344b5d], depth: 0.9,
  },
  dusk: {
    title: "Ember Twilight", description: "黄金の太陽光、燃える地平線、深い青紫の高空。",
    sunIntensity: 3.55, ambient: 0.07, hemi: 0.32,
    exposure: 1.22, fog: 0.00118, fogColor: 0xb86a62, bloom: 0.58,
    warm: 238, cool: 105, mountains: [0x96677e, 0x5d465f, 0x283149], depth: 1.38,
  },
  night: {
    title: "Blue hour", description: "深い藍色の空と、静かな星の光。",
    sunIntensity: 0.42, ambient: 0.035, hemi: 0.13,
    exposure: 1.04, fog: 0.00042, fogColor: 0x263b61, bloom: 0.56,
    warm: 118, cool: 145, mountains: [0x29314e, 0x1e2944, 0x121d31], depth: 0.72,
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
    private readonly environmentLights: EnvironmentLights,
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

    this.environmentLights.warmPoint.intensity = settings.warm;
    this.environmentLights.coolPoint.intensity = settings.cool;
    this.environmentLights.mountainMaterials.forEach((material, index) => {
      material.color.setHex(settings.mountains[index]);
    });
    if (this.engine.gi) this.engine.gi.grid.intensity = 1;

    this.presetName.textContent = settings.title;
    this.presetDescription.textContent = settings.description;
    this.setPresetButtons(name);
    this.setRangeValue("sun-height", skyPreset.sun[1], skyPreset.sun[1].toFixed(2));
    this.setRangeValue("cloud-amount", skyPreset.clouds, `${Math.round(skyPreset.clouds * 100)}%`);
    this.setRangeValue("cloud-depth", settings.depth, settings.depth.toFixed(2));
    this.setRangeValue("water-reflection", 2.65, "2.65×");
    this.setRangeValue("water-roughness", 0.17, "0.17");
    this.environmentLights.waterMaterial.envMapIntensity = 2.65;
    this.environmentLights.waterMaterial.roughness = 0.17;
    this.environmentLights.waterMaterial.clearcoatRoughness = 0.025 + 0.17 * 0.55;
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
      waterReflection: `${value.toFixed(2)}×`,
      waterRoughness: value.toFixed(2),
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
      case "waterReflection":
        this.environmentLights.waterMaterial.envMapIntensity = value;
        break;
      case "waterRoughness":
        this.environmentLights.waterMaterial.roughness = value;
        this.environmentLights.waterMaterial.clearcoatRoughness = 0.025 + value * 0.55;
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
      if (input.dataset.setting === "sunHeight" || input.dataset.setting === "clouds" || input.dataset.setting === "cloudDepth") {
        input.addEventListener("change", () => {
          this.engine.refreshEnvironment();
          this.showToast("Atmosphere and water reflections refreshed");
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
      this.engine.camera.position.set(18, 13, 28);
      this.controls.target.set(0, 3, 0);
      this.controls.update();
      this.showToast("Camera view reset");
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