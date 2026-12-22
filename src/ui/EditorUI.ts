interface Vector3Value { x: number; y: number; z: number }
interface EditorMaterial {
  color?: { getHexString(): string; set(value: string): void };
  roughness?: number;
}
interface EditorObject {
  uuid: string;
  name: string;
  type: string;
  position: Vector3Value;
  rotation: Vector3Value;
  scale: Vector3Value;
  material?: EditorMaterial;
  updateMatrixWorld(force?: boolean): void;
}
interface TransformController {
  setMode(mode: "translate" | "rotate" | "scale"): void;
  attach(object: EditorObject): void;
  detach(): void;
  addEventListener(type: string, listener: (event: { value: boolean }) => void): void;
}
type TimePreset = "day" | "dusk" | "night";
type TransformMode = "translate" | "rotate" | "scale";
type PrimitiveKind = "box" | "sphere" | "plane";

interface LightControl {
  intensity: number;
}

interface EngineControl {
  camera: { position: { set(x: number, y: number, z: number): unknown } };
  atmosphere: {
    setPreset(name: TimePreset): { sun: number[]; clouds: number; depth: number };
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
}

interface CameraControls {
  enabled: boolean;
  target: { set(x: number, y: number, z: number): unknown };
  update(): void;
}

interface EditorState {
  grid: { visible: boolean };
  objects: EditorObject[];
  transform: TransformController;
  create(kind: PrimitiveKind): EditorObject;
}

interface Preset {
  sunIntensity: number;
  ambient: number;
  hemi: number;
  exposure: number;
  fog: number;
  fogColor: number;
  bloom: number;
  stars: number;
  galaxy: number;
}

const PRESETS: Record<TimePreset, Preset> = {
  day: {
    sunIntensity: 2.2, ambient: 0.12, hemi: 0.48,
    exposure: 0.98, fog: 0.00010, fogColor: 0x7898b7, bloom: 0.06,
    stars: 0.0, galaxy: 0.0,
  },
  dusk: {
    sunIntensity: 2.25, ambient: 0.085, hemi: 0.34,
    exposure: 0.99, fog: 0.00011, fogColor: 0x9a7488, bloom: 0.055,
    stars: 0.16, galaxy: 0.28,
  },
  night: {
    sunIntensity: 0.12, ambient: 0.04, hemi: 0.14,
    exposure: 0.96, fog: 0.00005, fogColor: 0x202d50, bloom: 0.055,
    stars: 1.42, galaxy: 1.68,
  },
};

function element<T extends HTMLElement>(id: string): T {
  const node = document.getElementById(id);
  if (!node) throw new Error(`Editor UI element #${id} is missing`);
  return node as T;
}

function formatSetting(setting: string, value: number): string {
  switch (setting) {
    case "sunHeight": return value.toFixed(2);
    case "clouds":
    case "stars":
    case "galaxy":
    case "gi": return `${Math.round(value * 100)}%`;
    case "cloudDepth":
    case "exposure":
    case "bloom": return value.toFixed(2);
    case "fog": return value.toFixed(5);
    default: return value.toFixed(2);
  }
}

export class EditorUI {
  private readonly abort = new AbortController();
  private readonly toast = element<HTMLElement>("toast");
  private readonly inspector = element<HTMLElement>("inspector-panel");
  private readonly hierarchy = element<HTMLElement>("scene-panel");
  private readonly assetDock = element<HTMLElement>("asset-dock");
  private readonly objectTree = element<HTMLElement>("object-tree");
  private readonly selectionEmpty = element<HTMLElement>("selection-empty");
  private readonly objectProperties = element<HTMLElement>("object-properties");
  private readonly objectName = element<HTMLInputElement>("object-name");
  private selected: EditorObject | null = null;
  private activePreset: TimePreset = "dusk";
  private toastTimer = 0;
  private lastStatusUpdate = 0;
  private pointerStart: { x: number; y: number } | null = null;

  constructor(
    private readonly engine: EngineControl,
    private readonly controls: CameraControls,
    private readonly editor: EditorState,
  ) {
    this.bindEvents();
    this.applyPreset("dusk", false);
    this.renderObjectTree();
    this.updateSceneCounters();
    this.engine.refreshEnvironment();
  }

  private showToast(message: string): void {
    this.toast.textContent = message;
    this.toast.classList.add("is-visible");
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toast.classList.remove("is-visible"), 1700);
  }

  private setRangeValue(id: string, value: number, formatted?: string): void {
    const input = element<HTMLInputElement>(id);
    const output = element<HTMLOutputElement>(`${id}-value`);
    input.value = String(value);
    const min = Number(input.min);
    const max = Number(input.max);
    const progress = max > min ? ((value - min) / (max - min)) * 100 : 0;
    input.style.setProperty("--range-progress", `${Math.max(0, Math.min(100, progress))}%`);
    output.value = formatted ?? formatSetting(input.dataset.setting ?? "", value);
  }

  private syncPresetButtons(name: string): void {
    document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
      const active = button.dataset.preset === name;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  private applyPreset(name: TimePreset, capture = true): void {
    const settings = PRESETS[name];
    const sky = this.engine.atmosphere.setPreset(name);
    this.activePreset = name;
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

    this.syncPresetButtons(name);
    this.setRangeValue("sun-height", sky.sun[1]);
    this.setRangeValue("cloud-amount", sky.clouds);
    this.setRangeValue("cloud-depth", sky.depth);
    this.setRangeValue("star-intensity", settings.stars);
    this.setRangeValue("galaxy-intensity", settings.galaxy);
    this.setRangeValue("fog-density", settings.fog);
    this.setRangeValue("gi-intensity", 1);
    this.setRangeValue("exposure", settings.exposure);
    this.setRangeValue("bloom-strength", settings.bloom);

    if (capture) this.engine.refreshEnvironment();
  }

  private setInspectorTab(tab: "object" | "environment" | "render"): void {
    document.querySelectorAll<HTMLButtonElement>("[data-inspector-tab]").forEach((button) => {
      const active = button.dataset.inspectorTab === tab;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-selected", String(active));
    });
    element<HTMLElement>("object-view").hidden = tab !== "object";
    element<HTMLElement>("environment-view").hidden = tab !== "environment";
    element<HTMLElement>("render-view").hidden = tab !== "render";
  }

  private setTool(mode: "select" | TransformMode): void {
    document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((button) => {
      const active = button.dataset.tool === mode;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
    if (mode === "select") {
      this.editor.transform.detach();
    } else {
      this.editor.transform.setMode(mode);
      if (this.selected) this.editor.transform.attach(this.selected);
    }
  }

  selectObject(object: EditorObject | null): void {
    this.selected = object;
    document.querySelectorAll<HTMLButtonElement>("[data-system-node]").forEach((node) => node.classList.remove("is-selected"));
    if (object) {
      this.editor.transform.attach(object);
      this.setInspectorTab("object");
    } else {
      this.editor.transform.detach();
      document.querySelector<HTMLButtonElement>('[data-system-node="environment"]')?.classList.add("is-selected");
    }
    this.renderObjectTree();
    this.updateObjectInspector();
  }

  private renderObjectTree(): void {
    this.objectTree.replaceChildren();
    if (this.editor.objects.length === 0) {
      const empty = document.createElement("div");
      empty.className = "tree-empty";
      empty.textContent = "オブジェクトはありません";
      this.objectTree.append(empty);
      return;
    }

    for (const object of this.editor.objects) {
      const row = document.createElement("button");
      row.type = "button";
      row.className = "tree-row tree-object";
      row.classList.toggle("is-selected", object === this.selected);
      row.dataset.objectUuid = object.uuid;
      const icon = document.createElement("span");
      icon.className = "tree-icon";
      icon.textContent = object.type === "Mesh" ? "◇" : "○";
      const name = document.createElement("span");
      name.textContent = object.name || object.type;
      row.append(icon, name);
      this.objectTree.append(row);
    }
  }

  private updateSceneCounters(): void {
    const count = this.editor.objects.length + 2;
    element<HTMLElement>("scene-count").textContent = String(count);
    element<HTMLElement>("scene-status").textContent = `Scene · ${this.editor.objects.length} objects`;
    element<HTMLElement>("viewport-host").classList.toggle("viewport-has-objects", this.editor.objects.length > 0);
    element<HTMLElement>("console-error-count").textContent = "0";
  }

  private updateObjectInspector(): void {
    const object = this.selected;
    this.selectionEmpty.hidden = Boolean(object);
    this.objectProperties.hidden = !object;
    if (!object) return;

    this.objectName.value = object.name;
    element<HTMLElement>("selected-type-icon").textContent = object.type === "Mesh" ? "◇" : "○";
    const values: Record<string, number> = {
      "position.x": object.position.x,
      "position.y": object.position.y,
      "position.z": object.position.z,
      "rotation.x": object.rotation.x * 180 / Math.PI,
      "rotation.y": object.rotation.y * 180 / Math.PI,
      "rotation.z": object.rotation.z * 180 / Math.PI,
      "scale.x": object.scale.x,
      "scale.y": object.scale.y,
      "scale.z": object.scale.z,
    };
    document.querySelectorAll<HTMLInputElement>("[data-transform]").forEach((input) => {
      input.value = (values[input.dataset.transform ?? ""] ?? 0).toFixed(2);
    });

    const material = object.material;
    if (material?.color) element<HTMLInputElement>("object-color").value = `#${material.color.getHexString()}`;
    if (material?.roughness !== undefined) element<HTMLInputElement>("object-roughness").value = String(material.roughness);
  }

  private applyObjectTransform(input: HTMLInputElement): void {
    if (!this.selected) return;
    const [property, axis] = (input.dataset.transform ?? "").split(".");
    const value = Number(input.value);
    if (!Number.isFinite(value) || !["x", "y", "z"].includes(axis)) return;
    if (property === "position") this.selected.position[axis as "x" | "y" | "z"] = value;
    if (property === "rotation") this.selected.rotation[axis as "x" | "y" | "z"] = value * Math.PI / 180;
    if (property === "scale") this.selected.scale[axis as "x" | "y" | "z"] = value;
    this.selected.updateMatrixWorld(true);
  }

  private applyMaterialColor(value: string): void {
    if (!this.selected) return;
    this.selected.material?.color?.set(value);
  }

  private onSettingInput(input: HTMLInputElement): void {
    const value = Number(input.value);
    if (!Number.isFinite(value)) return;
    const setting = input.dataset.setting ?? "";
    this.setRangeValue(input.id, value);
    switch (setting) {
      case "sunHeight": this.engine.atmosphere.setSunHeight(value); break;
      case "clouds": this.engine.atmosphere.setCloudCoverage(value); break;
      case "cloudDepth": this.engine.atmosphere.setCloudDepth(value); break;
      case "stars": this.engine.atmosphere.setStarIntensity(value); break;
      case "galaxy": this.engine.atmosphere.setGalaxyIntensity(value); break;
      case "fog": this.engine.graphics.fogPass.density = value; break;
      case "gi": if (this.engine.gi) this.engine.gi.grid.intensity = value; break;
      case "exposure": this.engine.graphics.renderer.toneMappingExposure = value; break;
      case "bloom": this.engine.graphics.bloomPass.strength = value; break;
    }
  }

  private toggleGrid(): void {
    this.editor.grid.visible = !this.editor.grid.visible;
    const buttons = [
      element<HTMLButtonElement>("grid-toggle"),
      element<HTMLButtonElement>("scene-grid-toggle"),
    ];
    for (const button of buttons) {
      button.classList.toggle("is-active", this.editor.grid.visible);
      button.setAttribute("aria-pressed", String(this.editor.grid.visible));
    }
    this.showToast(this.editor.grid.visible ? "グリッドを表示しました" : "グリッドを非表示にしました");
  }

  private setSceneMode(active: boolean): void {
    document.body.classList.toggle("scene-mode", active);
    if (active) this.setInspectorTab("environment");
    this.setSceneSettingsOpen(false);
    element<HTMLButtonElement>("scene-mode-enter").setAttribute("aria-pressed", String(active));
    requestAnimationFrame(() => {
      window.dispatchEvent(new Event("resize"));
      requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    });
  }

  private setSceneSettingsOpen(open: boolean): void {
    const expanded = document.body.classList.contains("scene-mode") && open;
    document.body.classList.toggle("scene-settings-open", expanded);
    const button = element<HTMLButtonElement>("scene-settings-toggle");
    button.setAttribute("aria-expanded", String(expanded));
    button.setAttribute("aria-label", expanded ? "設定を閉じる" : "設定を開く");
  }

  private bindEvents(): void {
    const signal = this.abort.signal;

    for (const input of document.querySelectorAll<HTMLInputElement>("[data-setting]")) {
      input.addEventListener("input", () => this.onSettingInput(input), { signal });
      if (["sunHeight", "clouds", "cloudDepth"].includes(input.dataset.setting ?? "")) {
        input.addEventListener("change", () => this.engine.refreshEnvironment(), { signal });
      }
    }

    document.querySelectorAll<HTMLButtonElement>("[data-preset]").forEach((button) => {
      button.addEventListener("click", () => {
        this.applyPreset(button.dataset.preset as TimePreset);
      }, { signal });
    });

    document.querySelectorAll<HTMLButtonElement>("[data-inspector-tab]").forEach((button) => {
      button.addEventListener("click", () => {
        this.setInspectorTab(button.dataset.inspectorTab as "object" | "environment" | "render");
      }, { signal });
    });

    document.querySelectorAll<HTMLButtonElement>("[data-tool]").forEach((button) => {
      button.addEventListener("click", () => this.setTool(button.dataset.tool as "select" | TransformMode), { signal });
    });

    element<HTMLButtonElement>("create-box").addEventListener("click", () => this.addObject("box"), { signal });
    element<HTMLButtonElement>("create-sphere").addEventListener("click", () => this.addObject("sphere"), { signal });
    element<HTMLButtonElement>("create-plane").addEventListener("click", () => this.addObject("plane"), { signal });
    element<HTMLButtonElement>("scene-create").addEventListener("click", () => this.addObject("box"), { signal });

    element<HTMLButtonElement>("grid-toggle").addEventListener("click", () => this.toggleGrid(), { signal });
    element<HTMLButtonElement>("scene-grid-toggle").addEventListener("click", () => this.toggleGrid(), { signal });
    element<HTMLButtonElement>("scene-mode-enter").addEventListener("click", () => this.setSceneMode(true), { signal });
    element<HTMLButtonElement>("editor-home-scene").addEventListener("click", () => this.setSceneMode(true), { signal });
    element<HTMLButtonElement>("scene-settings-toggle").addEventListener("click", () => {
      this.setSceneSettingsOpen(!document.body.classList.contains("scene-settings-open"));
    }, { signal });
    element<HTMLButtonElement>("scene-editor-return").addEventListener("click", () => this.setSceneMode(false), { signal });
    element<HTMLButtonElement>("camera-reset").addEventListener("click", () => {
      this.engine.camera.position.set(0, 6, 17);
      this.controls.target.set(0, 0, 0);
      this.controls.update();
      this.showToast("視点をリセットしました");
    }, { signal });

    element<HTMLButtonElement>("toggle-ui").addEventListener("click", () => {
      document.body.classList.toggle("panels-hidden");
    }, { signal });

    element<HTMLButtonElement>("show-hierarchy").addEventListener("click", () => {
      this.hierarchy.classList.toggle("mobile-open");
      this.inspector.classList.remove("mobile-open");
    }, { signal });
    element<HTMLButtonElement>("show-inspector").addEventListener("click", () => {
      this.inspector.classList.toggle("mobile-open");
      this.hierarchy.classList.remove("mobile-open");
    }, { signal });
    element<HTMLButtonElement>("inspector-close-mobile").addEventListener("click", () => {
      this.inspector.classList.remove("mobile-open");
      this.setSceneSettingsOpen(false);
    }, { signal });

    element<HTMLButtonElement>("asset-dock-toggle").addEventListener("click", () => {
      this.assetDock.classList.toggle("is-expanded");
    }, { signal });
    document.querySelectorAll<HTMLButtonElement>("[data-asset-tab]").forEach((button) => {
      button.addEventListener("click", () => {
        const project = button.dataset.assetTab === "project";
        document.querySelectorAll<HTMLButtonElement>("[data-asset-tab]").forEach((tab) => {
          tab.classList.toggle("is-active", tab === button);
          tab.setAttribute("aria-selected", String(tab === button));
        });
        element<HTMLElement>("project-content").hidden = !project;
        element<HTMLElement>("console-content").hidden = project;
      }, { signal });
    });

    this.objectTree.addEventListener("click", (event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const row = target.closest<HTMLButtonElement>("[data-object-uuid]");
      if (!row) return;
      const selected = this.editor.objects.find((object) => object.uuid === row.dataset.objectUuid) ?? null;
      this.selectObject(selected);
    }, { signal });

    document.querySelectorAll<HTMLButtonElement>("[data-system-node]").forEach((button) => {
      button.addEventListener("click", () => {
        document.querySelectorAll("[data-system-node]").forEach((node) => node.classList.toggle("is-selected", node === button));
        if (button.dataset.systemNode === "environment") this.setInspectorTab("environment");
        else this.setInspectorTab("object");
      }, { signal });
    });

    this.objectName.addEventListener("input", () => {
      if (!this.selected) return;
      this.selected.name = this.objectName.value;
      this.renderObjectTree();
    }, { signal });

    document.querySelectorAll<HTMLInputElement>("[data-transform]").forEach((input) => {
      input.addEventListener("change", () => this.applyObjectTransform(input), { signal });
    });
    element<HTMLInputElement>("object-color").addEventListener("input", (event) => {
      this.applyMaterialColor((event.currentTarget as HTMLInputElement).value);
    }, { signal });
    element<HTMLInputElement>("object-roughness").addEventListener("input", (event) => {
      if (!this.selected) return;
      const value = Number((event.currentTarget as HTMLInputElement).value);
      const object = this.selected;
      if (object.material && "roughness" in object.material) object.material.roughness = value;
    }, { signal });

    element<HTMLButtonElement>("refresh-gi").addEventListener("click", () => {
      if (!this.engine.gi) { this.showToast("GIは無効です"); return; }
      this.engine.gi.requestRefresh();
      this.showToast("GIプローブの更新を開始しました");
    }, { signal });


    this.editor.transform.addEventListener("dragging-changed", (event) => {
      this.controls.enabled = !event.value;
    });
    this.editor.transform.addEventListener("objectChange", () => {
      this.updateObjectInspector();
      this.renderObjectTree();
    });

    window.addEventListener("keydown", (event) => {
      const target = event.target;
      const editing = target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement;
      if (editing || event.repeat) return;
      if (event.code === "KeyG") { event.preventDefault(); this.toggleGrid(); }
      if (event.code === "KeyQ") this.setTool("select");
      if (event.code === "KeyW") this.setTool("translate");
      if (event.code === "KeyE") this.setTool("rotate");
      if (event.code === "KeyR") this.setTool("scale");
      if (event.code === "Escape") {
        if (document.body.classList.contains("scene-mode")) {
          if (document.body.classList.contains("scene-settings-open")) this.setSceneSettingsOpen(false);
          else this.setSceneMode(false);
          return;
        }
        this.hierarchy.classList.remove("mobile-open");
        this.inspector.classList.remove("mobile-open");
        this.selectObject(null);
      }
    }, { signal });
  }

  private addObject(kind: PrimitiveKind): void {
    const object = this.editor.create(kind);
    if (!this.editor.objects.includes(object)) this.editor.objects.push(object);
    if (!object.name) object.name = `${kind[0].toUpperCase()}${kind.slice(1)} ${this.editor.objects.length.toString().padStart(2, "0")}`;
    this.selectObject(object);
    this.updateSceneCounters();
    this.showToast(`${object.name} を作成しました`);
  }


  update(elapsed: number): void {
    if (elapsed - this.lastStatusUpdate < 0.4) return;
    const status = this.engine.gi?.status ?? "GI DISABLED";
    element<HTMLElement>("gi-status").textContent = status.length > 28 ? status.slice(0, 25) + "…" : status;
    this.lastStatusUpdate = elapsed;
  }

  dispose(): void {
    this.abort.abort();
    window.clearTimeout(this.toastTimer);
  }
}