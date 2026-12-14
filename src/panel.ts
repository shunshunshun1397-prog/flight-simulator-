import { plane, deg, kt } from "./config";
import {
  approachConfig,
  approachInfo,
  headingDelta,
  nm,
  runway,
  type Runway,
} from "./navigation";
import { feet, readings } from "./instruments";
import type { Flight } from "./physics";

const element = (id: string) => document.getElementById(id)!;
const put = (id: string, text: string | number) => {
  const node = element(id),
    value = String(text);
  if (node.textContent !== value) node.textContent = value;
};
const clamp = (n: number) => Math.max(-1, Math.min(1, n));
const formatHeading = (n: number) =>
  String((Math.round(n) + 360) % 360).padStart(3, "0") + "°";
export function instrumentPanel() {
  const options = {
    basic: ["基本HUD", "#left,#right,#heading,#warning,#reticle,footer"],
    detail: ["詳細HUD", ""],
    attitude: ["人工水平儀", "#attitude,#bank"],
    fpv: ["飛行経路マーカー", ""],
    ils: ["ILS", "#ils"],
    papi: ["PAPI補助", "#papi"],
    runway: ["滑走路情報", "#runway-info,#rwy-summary"],
  } as const;
  type Option = keyof typeof options;
  const optionNames = Object.keys(options) as Option[];
  const settingsKey = "flight-instruments";
  const checks = {} as Record<Option, HTMLInputElement>;
  const select = element("runway") as HTMLSelectElement;
  const approach = element("approach") as HTMLSelectElement;
  const debug = element("debug-toggle") as HTMLInputElement;
  let saved: Record<string, unknown> = {};
  try {
    saved = JSON.parse(localStorage.getItem(settingsKey) ?? "{}") ?? {};
  } catch {
    /* Storage is optional. */
  }
  if (saved.runwayId === "27") select.value = "27";
  if (
    typeof saved.start === "string" &&
    Array.from(approach.options).some((o) => o.value === saved.start)
  )
    approach.value = saved.start;
  debug.checked = saved.debug === true;
  function apply() {
    for (const key of optionNames) {
      const selector = options[key][1];
      if (selector)
        document
          .querySelectorAll<HTMLElement>(selector)
          .forEach((el) => (el.hidden = !checks[key].checked));
    }
    element("playfield").dataset.detail = String(checks.detail.checked);
    element("debug").hidden = !debug.checked;
  }
  function save() {
    apply();
    try {
      localStorage.setItem(
        settingsKey,
        JSON.stringify({
          ...Object.fromEntries(optionNames.map((k) => [k, checks[k].checked])),
          debug: debug.checked,
          runwayId: select.value,
          start: approach.value,
        }),
      );
    } catch {
      /* Storage is optional. */
    }
  }
  for (const key of optionNames) {
    const label = document.createElement("label");
    const check = document.createElement("input");
    check.type = "checkbox";
    check.checked = saved[key] !== false;
    check.onchange = save;
    checks[key] = check;
    label.append(check, options[key][0]);
    element("instrument-options").append(label);
  }
  debug.onchange = select.onchange = approach.onchange = save;
  apply();
  const dots = Array.from(element("papi").children);
  let previous: Flight | undefined,
    last = 0,
    vs = 0;
  return {
    get runway() {
      return select.value as Runway;
    },
    get start() {
      return approach.value;
    },
    get ladder() {
      return checks.detail.checked && checks.attitude.checked;
    },
    get fpv() {
      return checks.detail.checked && checks.fpv.checked;
    },
    update(f: Flight, id: Runway, now: number) {
      if (previous === f && now - last < 50) return;
      const m = readings(f),
        rawVs = m.vs;
      vs =
        previous === f
          ? vs + (rawVs - vs) * -Math.expm1(-(now - last) / 380)
          : rawVs;
      previous = f;
      last = now;
      const { heading } = f.angles;
      put("ias", Math.round(m.ias));
      put("tas", Math.round(m.tas));
      put("gs", Math.round(m.gs));
      put("alt", Math.round(m.msl));
      put("agl", Math.round(m.agl));
      const roundedVs = Math.round(vs / 10) * 10;
      put(
        "vs",
        roundedVs > 0
          ? "+" + roundedVs
          : roundedVs < 0
            ? "−" + Math.abs(roundedVs)
            : "0",
      );
      put("track", m.track === null ? "—" : formatHeading(m.track));
      put("aoa", (f.alpha / deg).toFixed(1) + "°");
      put("load", f.data.load.toFixed(1));
      const soundSpeed = Math.sqrt(
        1.4 * 287.05 * Math.max(216.65, 288.15 - 0.0065 * f.pos.y),
      );
      put("mach", ((m.tas * kt) / soundSpeed).toFixed(2));
      const speed = plane.speeds;
      const overspeed = m.ias > (f.input.flap ? speed.flapHigh : speed.max);
      element("left").dataset.overspeed = String(overspeed);
      element("right").dataset.low = String(m.agl < 200);
      put(
        "warning",
        f.stall
          ? "　STALL　"
          : overspeed
            ? "　OVERSPEED　"
            : f.warning
              ? "　失速注意　"
              : "",
      );
      if (!checks.detail.checked) return;
      const r = runway(id),
        info = approachInfo(f.pos, id);
      for (const [key, direction] of [
        ["trk-mark", m.track],
        ["rwy-mark", r.heading],
      ] as const) {
        const marker = element(key);
        const delta =
          direction === null ? Infinity : headingDelta(direction, heading);
        marker.style.left = `calc(50% + ${Number.isFinite(delta) ? delta * 1.8 : 0}px)`;
        marker.hidden = !Number.isFinite(delta);
      }
      const runwaySummary = `RWY ${id} · ${(info.distance / nm).toFixed(2)} NM`;
      put("rwy-summary", runwaySummary);
      put(
        "runway-info",
        `RWY ${id} ${formatHeading(r.heading)} · ${(info.distance / nm).toFixed(2)} NM · ELEV ${Math.round(r.elevation * feet)} ft · XT ${Math.round(info.cross * feet)} ft · Δ ${Math.round(info.heightError * feet)} ft`,
      );
      put(
        "ils-status",
        info.valid
          ? `LOC ${info.loc.toFixed(1)}° / GS ${info.gs.toFixed(1)}°`
          : "ILS 信号なし",
      );
      element("loc-needle").hidden = element("gs-needle").hidden = !info.valid;
      if (info.valid) {
        element("loc-needle").style.left =
          50 - 50 * clamp(info.loc / approachConfig.locFullScale) + "%";
        element("gs-needle").style.top =
          50 + 50 * clamp(info.gs / approachConfig.gsFullScale) + "%";
      }
    },
    updatePapi(lamps: readonly boolean[] | null) {
      element("papi").style.visibility = lamps ? "visible" : "hidden";
      dots.forEach((dot, i) =>
        dot.classList.toggle("white", lamps?.[i] ?? false),
      );
    },
  };
}
