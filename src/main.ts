import "./main.css";
import { Simulation, type Mode } from "./physics";
import { airport, kt, deg, plane } from "./config";
import { scene } from "./scene";
const sim = new Simulation(),
  view = scene();
const el = (id: string) => document.getElementById(id)!;
const write = (id: string, value: string | number) => {
  const e = el(id);
  if (e.textContent !== String(value)) e.textContent = String(value);
};
const clamp = (x: number, min = -1, max = 1) => Math.max(min, Math.min(max, x));
const dialog = document.querySelector("dialog")!;
const keys = new Set<string>();
let x = 0,
  y = 0,
  rudder = 0,
  brake = false,
  last = performance.now();
const input = () => sim.flight.input;
function clear() {
  keys.clear();
  x = y = rudder = 0;
  brake = false;
}
function reset(mode: Mode) {
  clear();
  sim.reset(mode);
  view.reset();
  dialog.close();
  last = performance.now();
}
function pause() {
  if (dialog.open) {
    if (sim.flight.pos.y < airport.elevation) reset(sim.flight.mode);
    dialog.close();
    last = performance.now();
    return;
  }
  clear();
  const t = sim.flight.records.at(-1);
  write(
    "report",
    sim.flight.pos.y < airport.elevation
      ? "地面に衝突しました。モードを選んで再開してください。"
      : t
        ? `接地  ${t.wheel === 2 ? "前脚" : "主脚"}　GS ${Math.round(t.speed / kt)} kt　降下 ${t.sink.toFixed(2)} m/s　ピッチ ${t.pitch.toFixed(1)}°　ロール ${t.roll.toFixed(1)}°　中心線から ${Math.abs(t.offset).toFixed(1)} m　端から ${Math.round(t.distance)} m`
        : "横画面推奨　左スティックを下に引くと機首が上がります。",
  );
  dialog.showModal();
}
document.querySelectorAll<HTMLButtonElement>("#modes button").forEach(
  (b, i) =>
    (b.onclick = () => {
      write("mode", b.textContent!);
      reset((["takeoff", "landing", "free"] as const)[i]);
    }),
);
for (const id of ["pause", "resume", "menu"]) el(id).onclick = pause;
el("restart").onclick = () => reset(sim.flight.mode);
el("camera").onclick = view.toggle;
el("flaps").onclick = () =>
  (input().flap = (input().flap + 1) % plane.flaps.length);
const value = (id: string) => Number((el(id) as HTMLInputElement).value);
el("resolution").onchange = () => view.resize(value("resolution"));
el("hz").onchange = () => {
  sim.hz = value("hz");
  sim.remainder = 0;
};
addEventListener("keydown", (e) => {
  if (dialog.open) return;
  if (e.key === "Escape") {
    e.preventDefault();
    pause();
    return;
  }
  if (e.repeat) return;
  keys.add(e.code);
  if (e.code === "KeyF") input().flap = Math.min(3, input().flap + 1);
  if (e.code === "KeyR") input().flap = Math.max(0, input().flap - 1);
  if (e.code === "KeyC") view.toggle();
});
addEventListener("keyup", (e) => keys.delete(e.code));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !dialog.open) pause();
  last = performance.now();
});
addEventListener("blur", clear);
addEventListener("contextmenu", (e) => e.preventDefault());
function drag(id: string, move: (e: PointerEvent) => void, end: () => void) {
  const pad = el(id);
  let owner: number | null = null;
  pad.onpointerdown = (e) => {
    if (owner !== null) return;
    owner = e.pointerId;
    pad.setPointerCapture(owner);
    move(e);
  };
  pad.onpointermove = (e) => {
    if (owner === e.pointerId) move(e);
  };
  pad.onlostpointercapture =
    pad.onpointercancel =
    pad.onpointerup =
      (e) => {
        if (owner === e.pointerId) {
          owner = null;
          end();
        }
      };
}
drag(
  "stick",
  (e) => {
    const b = el("stick").getBoundingClientRect();
    const axis = (n: number) =>
      Math.sign(n) * clamp((Math.abs(n) - 0.07) / 0.93, 0);
    x = axis((2 * (e.clientX - b.left)) / b.width - 1);
    y = axis((2 * (e.clientY - b.top)) / b.height - 1);
  },
  () => (x = y = 0),
);
drag(
  "rudder",
  (e) => {
    const b = el("rudder").getBoundingClientRect();
    rudder = clamp((2 * (e.clientX - b.left)) / b.width - 1);
  },
  () => (rudder = 0),
);
drag(
  "brake",
  () => (brake = true),
  () => (brake = false),
);
drag(
  "throttle",
  (e) => {
    const b = el("rail").getBoundingClientRect();
    input().throttle = clamp((b.bottom - e.clientY) / b.height, 0);
  },
  () => {},
);
const held = (key: string) => +keys.has("Key" + key);
function update(dt: number) {
  const u = input(),
    gain = value("gain");
  u.pitch = clamp(gain * (y + 0.65 * (held("S") - held("W"))));
  u.roll = clamp(gain * (x + 0.68 * (held("D") - held("A"))));
  u.yaw = clamp(rudder + 0.65 * (held("E") - held("Q")));
  u.brake = brake || !!held("B");
  const mod = (s: string) =>
    Number(keys.has(s + "Left") || keys.has(s + "Right"));
  u.throttle = clamp(
    u.throttle + dt * 0.38 * (mod("Shift") - mod("Control")),
    0,
  );
}
const compass = (n: number) =>
  String(Math.round(n + 360) % 360).padStart(3, "0");
for (let i = -6; i <= 18; i++) {
  const mark = document.createElement("span");
  mark.style.left = (i + 6) * 54 + "px";
  mark.textContent =
    ["N", "E", "S", "W"][((i + 12) % 12) / 3] ?? compass(i * 30);
  el("ticks").append(mark);
}
el("ticks").style.width = "1296px";
const round = Math.round;
function hud() {
  const f = sim.flight,
    u = f.input,
    { pitch, roll, heading } = f.angles;
  write("ias", round(f.speed / kt));
  write("gs", round(f.groundSpeed / kt));
  write("alt", round(f.pos.y / 0.3048));
  write("agl", round((f.pos.y - airport.elevation - 1.25) / 0.3048));
  write("vs", round((f.vel.y * 60) / 0.3048));
  write("aoa", (f.alpha / deg).toFixed(1) + "°");
  write("hdg", compass(heading) + "°");
  el("ticks").style.transform = "translateX(" + -(180 + heading) * 1.8 + "px)";
  write("angles", `P ${round(pitch)}°　R ${round(roll)}°`);
  write("status", f.contact ? "● ON GROUND" : "● AIRBORNE");
  write("warning", f.stall ? "　STALL　" : "");
  el("horizon").style.transform =
    `rotate(${-roll}deg) translateY(${clamp(pitch / 40) * 70}px)`;
  write("percent", round(u.throttle * 100) + "%");
  write("flaps", "FLAP " + plane.flaps[u.flap] + "°");
  el("brake").classList.toggle("active", u.brake);
  const knob = (id: string) => el(id).querySelector("em")!.style;
  knob("stick").left = 50 + 34 * u.roll + "%";
  knob("stick").top = 50 + 34 * u.pitch + "%";
  knob("rail").top = 100 - 100 * u.throttle + "%";
  knob("rudder").left = 50 + 44 * u.yaw + "%";
}
function frame(now: number) {
  const dt = clamp((now - last) / 1000, 0, 0.2);
  last = now;
  if (!document.hidden && !dialog.open) {
    update(dt);
    sim.advance(dt);
    if (sim.flight.pos.y < airport.elevation) {
      pause();
      requestAnimationFrame(frame);
      return;
    }
    view.draw(sim.flight, dt);
    hud();
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
