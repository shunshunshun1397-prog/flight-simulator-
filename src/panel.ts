import { plane, deg } from "./config";
import {
  approachConfig,
  approachInfo,
  headingDelta,
  nm,
  papiSignal,
  runway,
  type Position,
  type Runway,
} from "./navigation";
import { attitudeTransform, feet, readings } from "./instruments";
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
function makeTape(id: string, baseStep: number, pixels: number) {
  const tape = element(id);
  const bands = ["stall-band", "tape-band", "fast-band"].map((className) => {
    const n = document.createElement("div");
    n.className = className + " tape-band";
    tape.append(n);
    return n;
  });
  const marks = Array.from({ length: 9 }, () =>
    tape.appendChild(document.createElement("span")),
  );
  const current = document.createElement("b");
  current.className = "tape-current";
  tape.append(current);
  return (
    value: number,
    ranges: readonly (readonly [number, number])[] = [],
  ) => {
    current.textContent = String(Math.round(value));
    const base = Math.floor(value / baseStep) * baseStep;
    marks.forEach((mark, i) => {
      const tick = base + (i - 4) * baseStep;
      mark.textContent = String(tick);
      mark.style.top = `calc(50% + ${(value - tick) * pixels}px)`;
      mark.hidden = id === "speed-tape" && tick < 0;
    });
    bands.forEach((band, i) => {
      const range = ranges[i];
      band.hidden = !range;
      if (!range) return;
      band.style.top = `calc(50% + ${(value - range[1]) * pixels}px)`;
      band.style.height = (range[1] - range[0]) * pixels + "px";
    });
  };
}
export function instrumentPanel() {
  const options = {
    basic: ["基本HUD", "#left,#right,#heading,#warning"],
    detail: ["詳細HUD", ""],
    attitude: ["人工水平儀", "#attitude"],
    fpv: ["飛行経路マーカー", ""],
    ils: ["ILS", "#ils"],
    papi: ["PAPI補助", "#papi"],
    runway: ["滑走路情報", "#runway-info"],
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
  const speedTape = makeTape("speed-tape", 10, 1.5);
  const altTape = makeTape("alt-tape", 100, 0.17);
  const pitchScale = element("pitch-scale");
  for (let angle = -30; angle <= 30; angle += 5) {
    const mark = document.createElement("span");
    mark.style.top = -angle * 2.8 + "px";
    if (angle === 0) mark.dataset.zero = "";
    else mark.textContent = String(angle);
    pitchScale.append(mark);
  }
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
    get fpv() {
      return checks.detail.checked && checks.fpv.checked;
    },
    update(f: Flight, id: Runway, now: number, eye: Position) {
      if (previous === f && now - last < 50) return;
      const m = readings(f),
        rawVs = m.vs;
      vs =
        previous === f
          ? vs + (rawVs - vs) * -Math.expm1(-(now - last) / 380)
          : rawVs;
      previous = f;
      last = now;
      const { pitch, roll, heading } = f.angles;
      const attitude = attitudeTransform(pitch, roll);
      pitchScale.style.transform = `rotate(${attitude.rollDegrees}deg) translateY(${attitude.pitchPixels}px)`;
      element("bank-index").style.transform = `rotate(${roll}deg)`;
      put("ias", Math.round(m.ias));
      put("tas", Math.round(m.tas));
      put("gs", Math.round(m.gs));
      put("alt", Math.round(m.msl));
      put("agl", Math.round(m.agl));
      put("vs", (vs >= 5 ? "+" : "") + Math.round(vs / 10) * 10);
      put("track", m.track === null ? "—" : formatHeading(m.track));
      put("aoa", `${(f.alpha / deg).toFixed(1)}° · ${f.data.load.toFixed(1)}g`);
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
      speedTape(m.ias, [
        [0, speed.stall[f.input.flap]],
        [speed.flapLow, speed.flapHigh],
        [f.input.flap ? speed.flapHigh : speed.max, 350],
      ]);
      altTape(m.msl);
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
      put(
        "runway-info",
        `RWY ${id} ${formatHeading(r.heading)} · ${(info.distance / nm).toFixed(2)} NM · ELEV ${Math.round(r.elevation * feet)} ft · XT ${Math.round(info.cross)} m · Δ ${Math.round(info.heightError * feet)} ft`,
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
      const lamps = papiSignal(eye, id);
      element("papi").style.visibility = lamps ? "visible" : "hidden";
      dots.forEach((dot, i) =>
        dot.classList.toggle("white", lamps?.[i] ?? false),
      );
    },
  };
}
