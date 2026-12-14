export const views = ["CHASE", "FIRST PERSON", "COCKPIT"] as const;
export type ViewMode = (typeof views)[number];
const colors = { green: "#00ff66", white: "#f6fbff", yellow: "#ffdf65" };
const key = "flight-view-settings";
const defaults = () => ({
  view: views[0] as ViewMode,
  color: "green" as keyof typeof colors,
  controls: 45,
  hud: Object.fromEntries(
    views.map((view) => [view, { size: 100, opacity: 100 }]),
  ) as Record<ViewMode, { size: number; opacity: number }>,
});

export function viewSettings(playfield: HTMLElement, redraw: () => void) {
  let prefs = defaults();
  const get = (id: string) => document.getElementById(id) as HTMLInputElement;
  function number(v: unknown, min: number, max: number, fallback: number) {
    return typeof v === "number" && Number.isFinite(v)
      ? Math.min(max, Math.max(min, v))
      : fallback;
  }
  try {
    const raw = JSON.parse(localStorage.getItem(key) ?? "null");
    if (raw) {
      if (views.includes(raw.view)) prefs.view = raw.view;
      if (Object.hasOwn(colors, raw.color)) prefs.color = raw.color;
      prefs.controls = number(raw.controls, 15, 100, 45);
      for (const view of views) {
        prefs.hud[view].size = number(raw.hud?.[view]?.size, 60, 140, 100);
        prefs.hud[view].opacity = number(
          raw.hud?.[view]?.opacity,
          20,
          100,
          100,
        );
      }
    }
  } catch {
    /* Keep defaults if storage is unavailable. */
  }
  const size = get("hud-size"),
    opacity = get("hud-opacity"),
    controls = get("control-opacity"),
    color = get("hud-color");
  const edited = document.getElementById("hud-view") as HTMLSelectElement;
  const show = document.getElementById("view-notice")!;
  let hideTimer: number | undefined;
  function apply() {
    const hud = prefs.hud[prefs.view];
    playfield.dataset.view = prefs.view;
    playfield.style.setProperty("--hud-scale", String(hud.size / 100));
    playfield.style.setProperty("--hud-opacity", String(hud.opacity / 100));
    playfield.style.setProperty(
      "--control-alpha",
      String(prefs.controls / 100),
    );
    playfield.style.setProperty("--hud-color", colors[prefs.color]);
    document
      .getElementById("camera")!
      .setAttribute("aria-label", "視点切替 · " + prefs.view);
    const setting = prefs.hud[edited.value as ViewMode];
    const preview = document.getElementById("hud-preview")!;
    preview.style.color = colors[prefs.color];
    preview.style.opacity = String(setting.opacity / 100);
    preview.style.fontSize = (12 * setting.size) / 100 + "px";
    preview.style.background = `rgb(8 25 39 / ${prefs.controls / 100})`;
    size.value = String(setting.size);
    opacity.value = String(setting.opacity);
    controls.value = String(prefs.controls);
    color.value = prefs.color;
    for (const item of [size, opacity, controls])
      document.getElementById(item.id + "-value")!.textContent =
        item.value + "%";
  }
  function save() {
    try {
      localStorage.setItem(key, JSON.stringify(prefs));
    } catch {
      /* Storage is optional. */
    }
  }
  function setView(view: ViewMode) {
    prefs.view = view;
    edited.value = view;
    apply();
    save();
    redraw();
    show.textContent = view;
    show.hidden = false;
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      show.hidden = true;
    }, 1400);
  }
  edited.onchange = () => setView(edited.value as ViewMode);
  for (const input of [size, opacity, controls, color]) {
    input.oninput = () => {
      prefs.hud[edited.value as ViewMode] = {
        size: Number(size.value),
        opacity: Number(opacity.value),
      };
      prefs.controls = Number(controls.value);
      prefs.color = color.value as keyof typeof colors;
      apply();
      save();
    };
  }
  get("view-reset").onclick = () => {
    const view = prefs.view;
    prefs = defaults();
    prefs.view = view;
    edited.value = view;
    apply();
    save();
  };
  edited.value = prefs.view;
  apply();
  return {
    get mode() {
      return prefs.view;
    },
    next() {
      setView(views[(views.indexOf(prefs.view) + 1) % views.length]);
    },
  };
}
