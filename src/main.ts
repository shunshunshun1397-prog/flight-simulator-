import "./main.css";
import { Simulation, type Mode } from "./physics";
import { grades, type Touch as Touchdown } from "./landing";
import { tune, kt, deg, plane } from "./config";
import {
  clamp,
  keyboardAxis,
  mouseAxis,
  touchAxis,
  smoothTouch,
  touchDefaults,
  type ControlMode,
} from "./pilot";
import { bankPointer } from "./instruments";
import { instrumentPanel } from "./panel";
import { runway, type Runway } from "./navigation";
import { viewSettings } from "./view-settings";
import { scene } from "./scene";
const el = (id: string) => document.getElementById(id)!;
const playfield = el("playfield");
const sim = new Simulation();
const view = scene(playfield);
let redraw = true;
const cameraPrefs = viewSettings(playfield, () => {
  redraw = true;
  scheduleResize();
});
const panel = instrumentPanel();
let activeRunway: Runway = panel.runway;
const mobilePointer = matchMedia("(hover: none) and (pointer: coarse)");
let rotationPaused = false;
let playHeight = 1;
let lastBufferWidth = 0,
  lastBufferHeight = 0,
  lastPixelRatio = 0;

const write = (id: string, value: string | number) => {
  const e = el(id);
  if (e.textContent !== String(value)) e.textContent = String(value);
};
const dialog = document.querySelector("dialog")!;
const modeSelect = el("control-mode") as HTMLSelectElement;
const invert = el("invert-pitch") as HTMLInputElement;
const prefsKey = "flight-deck-controls";
const touchSettings = Object.keys(
  touchDefaults,
) as (keyof typeof touchDefaults)[];
const tuning = ["gain", "mouse-pitch", "mouse-roll", ...touchSettings] as const;
let controlMode: ControlMode = matchMedia("(pointer: coarse)").matches
  ? "touch"
  : "mouse";
try {
  const saved = JSON.parse(localStorage.getItem(prefsKey) ?? "{}");
  if (["touch", "mouse", "keyboard"].includes(saved.mode))
    controlMode = saved.mode;
  for (const id of tuning) {
    if (typeof saved[id] === "number")
      (el(id) as HTMLInputElement).value = String(saved[id]);
  }
  invert.checked = saved.inverted === true;
} catch {
  // The simulator also works when storage is unavailable.
}
let mouseEnabled = false;
let mouseX = 0,
  mouseY = 0,
  keyPitch = 0,
  keyRoll = 0,
  keyYaw = 0,
  trim = 0;
const flightKeys = new Set([
  "KeyW",
  "KeyS",
  "KeyA",
  "KeyD",
  "KeyQ",
  "KeyE",
  "ShiftLeft",
  "ShiftRight",
  "ControlLeft",
  "ControlRight",
  "KeyB",
  "KeyF",
  "KeyR",
  "KeyC",
  "KeyM",
  "Home",
  "End",
]);
const keys = new Set<string>();
const cancelDrags: (() => void)[] = [];
let touchPitch = 0,
  touchRoll = 0;
let x = 0,
  y = 0,
  rudder = 0,
  brake = false,
  last = performance.now();
const input = () => sim.flight.input;
function clear() {
  keys.clear();
  cancelDrags.forEach((cancel) => cancel());
  touchPitch = touchRoll = 0;
  x = y = rudder = 0;
  brake = false;
  mouseX = mouseY = keyPitch = keyRoll = keyYaw = 0;
  const u = input();
  u.pitch = u.roll = u.yaw = 0;
  u.brake = false;
}
function applyMode() {
  clear();
  mouseEnabled = false;
  modeSelect.value = controlMode;
  document.body.dataset.controls = controlMode;
  el("touch-settings").hidden = controlMode !== "touch";
  sizeStick();
  sizeThrottle();
  el("mouse-settings").hidden = controlMode !== "mouse";
}
function saveControls() {
  try {
    localStorage.setItem(
      prefsKey,
      JSON.stringify({
        mode: controlMode,
        inverted: invert.checked,
        ...Object.fromEntries(tuning.map((id) => [id, value(id)])),
      }),
    );
  } catch {
    // Storage can be disabled by browser settings.
  }
}
function reset(mode: Mode) {
  clear();
  sim.reset(mode);
  activeRunway = panel.runway;
  if (mode === "landing") {
    const r = runway(activeRunway),
      f = sim.flight;
    if (panel.start === "high") f.pos.y += 65;
    if (panel.start === "low") f.pos.y -= 65;
    if (panel.start === "left") f.pos.x -= 150 * r.axis;
    if (panel.start === "right") f.pos.x += 150 * r.axis;
    f.pos.z = r.threshold + r.axis * f.pos.z;
    if (r.axis < 0) {
      f.vel.z *= -1;
      f.attitude.premultiply(f.attitude.clone().set(0, 1, 0, 0));
    }
  }
  trim = 0;
  view.reset();
  dialog.close();
  last = performance.now();
}
function pause() {
  if (dialog.open) {
    if (sim.flight.crashed) reset(sim.flight.mode);
    dialog.close();
    last = performance.now();
    return;
  }
  clear();
  const { landing, crashed, strike } = sim.flight;
  function describe(t: Touchdown) {
    return `${["左主脚", "右主脚", "前脚"][t.wheel]}　${t.time.toFixed(2)} s
対気 ${(t.air / kt).toFixed(1)} kt　対地 ${(t.speed / kt).toFixed(1)} kt　降下 ${Math.round((t.sink * 60) / 0.3048)} ft/min
ピッチ ${t.pitch.toFixed(1)}°　ロール ${t.roll.toFixed(1)}°　方位差 ${t.deviation.toFixed(1)}°
中心線から ${Math.abs(t.offset).toFixed(1)} m　進入端から ${t.distance.toFixed(1)} m`;
  }
  const lines = crashed ? ["墜落　再開時にリスタートします"] : [];
  if (strike) lines.push(strike + "が地面に接触");
  if (landing) {
    lines.push(
      grades[landing.grade] + "（暫定判定）",
      `最大荷重 ${(landing.peak / 1000).toFixed(1)} kN　バウンド ${landing.bounces} 回　停止距離 ${landing.stop === undefined ? "未確定" : landing.stop.toFixed(1) + " m"}`,
    );
    if (landing.first.wheel === 2)
      lines.push("初回接地　" + describe(landing.first));
    if (landing.firstMain)
      lines.push("初回主脚　" + describe(landing.firstMain));
    lines.push("最終接地　" + describe(landing.final));
  }
  write("report", lines.join("\n"));
  dialog.scrollTop = 0;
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
el("camera").onclick = cameraPrefs.next;
function changeFlap(delta: number) {
  input().flap = clamp(input().flap + delta, 0, plane.flaps.length - 1);
  showFlaps();
}
function showFlaps() {
  const { flap } = input();
  write("flap-angle", plane.flaps[flap] + "°");
  (el("flap-up") as HTMLButtonElement).disabled = flap === 0;
  (el("flap-down") as HTMLButtonElement).disabled =
    flap === plane.flaps.length - 1;
}
const value = (id: string) => Number((el(id) as HTMLInputElement).value);
el("resolution").onchange = syncViewSize;
el("hz").onchange = () => {
  sim.hz = value("hz");
  sim.remainder = 0;
};
applyMode();
modeSelect.onchange = () => {
  controlMode = modeSelect.value as ControlMode;
  applyMode();
  saveControls();
};
invert.onchange = saveControls;
for (const id of tuning) el(id).onchange = saveControls;
const stickTravel = 0.33;
function sizeStick() {
  const stick = el("stick");
  const field = playfield.getBoundingClientRect();
  const footer = el("trim-controls").getBoundingClientRect();
  const hud = el("left").getBoundingClientRect();
  if (controlMode !== "touch" || !footer.width) return;
  const bounds = stick.getBoundingClientRect();
  const available =
    Math.min(
      bounds.bottom - hud.bottom,
      footer.left - bounds.left,
      field.width,
    ) - 8;
  stick.style.setProperty("--stick-limit", Math.max(0, available) + "px");
  el("stick-preview").style.width = stick.getBoundingClientRect().width + "px";
}
function showTouchSettings() {
  playfield.style.setProperty(
    "--stick-scale",
    String(value("touch-size") / 100),
  );
  sizeStick();
  for (const id of touchSettings) {
    const number = value(id);
    write(
      id + "-value",
      id === "touch-expo" ? number.toFixed(1) : number + "%",
    );
  }
}
for (const id of touchSettings) el(id).oninput = showTouchSettings;
el("touch-reset").onclick = () => {
  for (const id of touchSettings)
    (el(id) as HTMLInputElement).value = String(touchDefaults[id]);
  showTouchSettings();
  saveControls();
};
showTouchSettings();
const fullscreen = el("fullscreen");
fullscreen.hidden = !document.fullscreenEnabled;
fullscreen.onclick = async () => {
  clear();
  try {
    if (document.fullscreenElement) await document.exitFullscreen();
    else await document.documentElement.requestFullscreen();
  } catch {
    fullscreen.title = "このブラウザでは全画面表示に切り替えられません";
  }
};
document.addEventListener("fullscreenchange", () => {
  clear();
  fullscreen.setAttribute("aria-pressed", String(!!document.fullscreenElement));
});
addEventListener("pointermove", (e) => {
  if (
    e.pointerType !== "mouse" ||
    !mouseEnabled ||
    dialog.open ||
    document.hidden ||
    !document.hasFocus()
  )
    return;
  if (e.target instanceof Element && e.target.closest("button, dialog")) {
    mouseX = mouseY = 0;
    return;
  }
  const bounds = playfield.getBoundingClientRect();
  const radius = bounds.height * 0.37;
  mouseX = clamp((e.clientX - bounds.left - bounds.width / 2) / radius);
  mouseY = clamp((e.clientY - bounds.top - bounds.height / 2) / radius);
});
document.documentElement.addEventListener("pointerleave", () => {
  mouseX = mouseY = 0;
});
dialog.addEventListener("close", clear);
addEventListener("keydown", (e) => {
  if (dialog.open || rotationPaused) return;
  if (e.key === "Escape") {
    e.preventDefault();
    pause();
    return;
  }
  if (controlMode === "touch" || !flightKeys.has(e.code)) return;
  // Let browser and OS shortcuts such as Ctrl+W and Cmd+R pass through.
  if (e.metaKey || e.altKey || (e.ctrlKey && !e.code.startsWith("Control"))) {
    keys.clear();
    return;
  }
  e.preventDefault();
  if (e.repeat) return;
  if (e.code === "KeyM" && controlMode === "mouse") {
    mouseEnabled = !mouseEnabled;
    mouseX = mouseY = 0;
  }
  keys.add(e.code);
  if (e.code === "KeyF") changeFlap(1);
  if (e.code === "KeyR") changeFlap(-1);
  if (e.code === "KeyC") cameraPrefs.next();
});
addEventListener("keyup", (e) => keys.delete(e.code));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && !dialog.open) pause();
  last = performance.now();
});
addEventListener("blur", clear);
// The settings dialog sits outside the playfield and keeps native scrolling.
function preventPlayGesture(event: Event) {
  if (!dialog.open && event.cancelable) event.preventDefault();
}
const gestureOptions = { capture: true, passive: false };
// A touch on inert scenery has no flight action to preserve. Suppress
// Safari's default handling before it can start recognizing a double tap.
document.addEventListener(
  "touchstart",
  (event) => {
    const target = event.target;
    if (
      target instanceof Element &&
      !target.closest("button, #stick, #throttle, #rudder")
    ) {
      preventPlayGesture(event);
    }
  },
  gestureOptions,
);
for (const type of [
  "touchmove",
  "contextmenu",
  "gesturestart",
  "gesturechange",
  "gestureend",
]) {
  document.addEventListener(type, preventPlayGesture, gestureOptions);
}

let lastPlayTap: { x: number; y: number; time: number } | undefined;
dialog.addEventListener("close", () => {
  lastPlayTap = undefined;
});
document.addEventListener(
  "touchend",
  (event) => {
    if (dialog.open) return;
    const tap = event.changedTouches[0];
    const single =
      tap && event.touches.length === 0 && event.changedTouches.length === 1;
    const repeated =
      single &&
      lastPlayTap &&
      event.timeStamp - lastPlayTap.time < 400 &&
      Math.hypot(tap.clientX - lastPlayTap.x, tap.clientY - lastPlayTap.y) < 44;

    // Flight controls already act on Pointer Events. Only an isolated header
    // tap needs Safari to synthesize a click for the existing menu/view actions.
    const headerButton =
      event.target instanceof Element && event.target.closest("header button");
    if (!headerButton || !single || repeated) preventPlayGesture(event);
    lastPlayTap = single
      ? { x: tap.clientX, y: tap.clientY, time: event.timeStamp }
      : undefined;
  },
  gestureOptions,
);
function drag(id: string, move: (e: PointerEvent) => void, end: () => void) {
  const pad = el(id);
  let owner: number | null = null;
  pad.onpointerdown = (e) => {
    if (
      e.button !== 0 ||
      owner !== null ||
      controlMode !== "touch" ||
      dialog.open ||
      rotationPaused
    )
      return;
    e.stopPropagation();
    owner = e.pointerId;
    pad.setPointerCapture(owner);
    move(e);
  };
  pad.onpointermove = (e) => {
    if (owner === e.pointerId && controlMode === "touch" && !dialog.open)
      move(e);
  };
  function release() {
    if (owner === null) return;
    const pointer = owner;
    owner = null;
    if (pad.hasPointerCapture(pointer)) pad.releasePointerCapture(pointer);
    end();
  }
  cancelDrags.push(release);
  pad.onlostpointercapture =
    pad.onpointercancel =
    pad.onpointerup =
      (event) => {
        if (owner === event.pointerId) {
          event.stopPropagation();
          release();
        }
      };
}
drag(
  "stick",
  (e) => {
    const b = el("stick").getBoundingClientRect();
    const radius = b.width * stickTravel;
    const dx = e.clientX - b.left - b.width / 2;
    const dy = e.clientY - b.top - b.height / 2;
    const scale = Math.max(radius, Math.hypot(dx, dy));
    x = dx / scale;
    y = dy / scale;
  },
  () => {
    x = y = touchPitch = touchRoll = 0;
  },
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
function touchButton(id: string, action: () => void) {
  const button = el(id) as HTMLButtonElement;
  const press = () => {
    if (!button.disabled) action();
  };
  // A button is a one-shot input. No held state needs to survive release,
  // even if this press disables the button at a flap limit.
  button.onpointerdown = (event) => {
    if (
      event.button !== 0 ||
      controlMode !== "touch" ||
      dialog.open ||
      rotationPaused
    )
      return;
    event.stopPropagation();
    press();
  };
  button.onclick = (event) => {
    event.stopPropagation();
    const pointerClick = event instanceof PointerEvent && !!event.pointerType;
    if (!pointerClick && event.detail === 0) press();
  };
}
touchButton("flap-up", () => changeFlap(-1));
touchButton("flap-down", () => changeFlap(1));
for (const [id, delta] of [
  ["trim-down", -1],
  ["trim-up", 1],
  ["trim-zero", 0],
] as const) {
  touchButton(id, () => {
    trim = delta
      ? clamp(trim + delta * 0.01, -tune.trimLimit, tune.trimLimit)
      : 0;
  });
}
let frames = 0,
  steps = 0,
  sampleStart = performance.now();
function debug(now: number) {
  if (el("debug").hidden) {
    sampleStart = now;
    frames = steps = 0;
    return;
  }
  frames++;
  const seconds = (now - sampleStart) / 1000;
  if (seconds < 0.4) return;
  const f = sim.flight,
    d = f.data;
  write(
    "debug",
    [
      `表示 ${visualViewport?.scale.toFixed(2) ?? "—"}× ${Math.round(visualViewport?.width ?? innerWidth)}×${Math.round(visualViewport?.height ?? innerHeight)} CSS px`,
      `${Math.round(frames / seconds)} FPS　${Math.round(steps / seconds)} Hz`,
      `揚力 ${Math.round(d.lift)}　抗力 ${Math.round(d.drag)}　推力 ${Math.round(d.thrust)} N`,
      `α ${(f.alpha / deg).toFixed(1)}°　β ${(f.beta / deg).toFixed(1)}°　${d.load.toFixed(2)} g`,
      `CL ${d.cl.toFixed(3)}　CD ${d.cd.toFixed(3)}　誘導抗力 ×${d.ground.toFixed(3)}`,
      ...f.wheels.map(
        (w, i) =>
          `${["左", "右", "前"][i]} ${w.contact ? "接地" : "空中"}　${(w.compression * 1000).toFixed(1)} mm　${Math.round(w.normal)} N`,
      ),
    ].join("\n"),
  );
  frames = steps = 0;
  sampleStart = now;
}
const held = (key: string) => +keys.has("Key" + key);
function update(dt: number) {
  const u = input(),
    gain = value("gain");
  keyPitch = keyboardAxis(keyPitch, 0.65 * (held("S") - held("W")), dt);
  keyRoll = keyboardAxis(keyRoll, 0.68 * (held("D") - held("A")), dt);
  keyYaw = keyboardAxis(keyYaw, 0.65 * (held("E") - held("Q")), dt);
  trim = clamp(
    trim +
      dt * tune.trimRate * (Number(keys.has("Home")) - Number(keys.has("End"))),
    -tune.trimLimit,
    tune.trimLimit,
  );
  const pitch = mouseEnabled
    ? mouseAxis(mouseY, value("mouse-pitch")) * (invert.checked ? -1 : 1)
    : 0;
  const roll = mouseEnabled ? mouseAxis(mouseX, value("mouse-roll")) : 0;
  const expo = value("touch-expo");
  const deadZone = value("touch-dead-zone") / 100;
  touchPitch = smoothTouch(
    touchPitch,
    touchAxis(y, value("touch-pitch") / 100, expo, deadZone),
    dt,
  );
  touchRoll = smoothTouch(
    touchRoll,
    touchAxis(x, value("touch-roll") / 100, expo, deadZone),
    dt,
  );
  u.pitch = clamp(touchPitch + gain * keyPitch + pitch);
  u.trim = trim;
  u.roll = clamp(touchRoll + gain * keyRoll + roll);
  u.yaw = clamp(rudder + keyYaw);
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
const bankScale = el("bank-scale");
const bankIndex = el("bank-index");
const leftBankLimit = el("bank-left-limit"),
  rightBankLimit = el("bank-right-limit");
for (const angle of [-45, -30, -15, -5, 0, 5, 15, 30, 45]) {
  const tick = document.createElement("span");
  tick.dataset.bank = String(angle);
  tick.dataset.mark = String(Math.abs(angle));
  tick.style.setProperty("--bank-angle", angle + "deg");
  bankScale.append(tick);
}
const round = Math.round;
function hud() {
  const f = sim.flight,
    u = f.input,
    { roll, heading } = f.angles;
  write("hdg", compass(heading) + "°");
  el("ticks").style.transform = "translateX(" + -(180 + heading) * 1.8 + "px)";
  const bank = bankPointer(roll);
  bankIndex.hidden = bank.angle === null;
  leftBankLimit.hidden = bank.limit !== "left";
  rightBankLimit.hidden = bank.limit !== "right";
  if (bank.angle !== null)
    bankIndex.style.setProperty("--bank-angle", bank.angle.toFixed(2) + "deg");
  write("status", f.contact ? "● ON GROUND" : "● AIRBORNE");
  write("trim-zero", "TRIM " + Math.round(trim * 100) + "%");
  write("percent", round(u.throttle * 100) + "%");
  showFlaps();
  write(
    "power",
    `THR ${round(u.throttle * 100)}%　FLAP ${plane.flaps[u.flap]}°　TRIM ${round(trim * 100)}%${u.brake ? "　BRAKE" : ""}`,
  );
  write(
    "mouse-status",
    controlMode === "mouse"
      ? `M · ${mouseEnabled ? "マウス ON" : "マウス OFF"}`
      : "",
  );
  el("mouse-center").hidden = el("mouse-position").hidden = !mouseEnabled;
  el("mouse-position").style.left =
    `calc(50% + ${mouseX * playHeight * 0.37}px)`;
  el("mouse-position").style.top =
    `calc(50% + ${mouseY * playHeight * 0.37}px)`;
  el("brake").classList.toggle("active", u.brake);
  const knob = (id: string) => el(id).querySelector("em")!.style;
  knob("stick").left = 50 + 100 * stickTravel * x + "%";
  knob("stick").top = 50 + 100 * stickTravel * y + "%";
  knob("rail").top = 100 - 100 * u.throttle + "%";
  knob("rudder").left = 50 + 44 * u.yaw + "%";
}
function sizeThrottle() {
  const throttle = el("throttle");
  const bounds = throttle.getBoundingClientRect();
  if (!bounds.width) return;
  let top = playfield.getBoundingClientRect().top;
  // The lever grows upward from its existing safe-area anchor. Only
  // elements that share its horizontal space limit that extra travel.
  for (const obstacle of [el("right"), document.querySelector("header nav")!]) {
    const box = obstacle.getBoundingClientRect();
    if (box.height && box.right > bounds.left && box.left < bounds.right)
      top = Math.max(top, box.bottom + 8);
  }
  throttle.style.setProperty(
    "--throttle-clearance",
    Math.max(0, bounds.bottom - top) + "px",
  );
}
function syncViewSize() {
  const viewport = window.visualViewport;
  // Keep the layout intact when the user zooms the settings for accessibility.
  if (viewport && Math.abs(viewport.scale - 1) < 0.01) {
    playfield.style.setProperty("--visible-width", viewport.width + "px");
    playfield.style.setProperty("--visible-height", viewport.height + "px");
    playfield.style.setProperty("--visible-top", viewport.offsetTop + "px");
    playfield.style.setProperty("--visible-left", viewport.offsetLeft + "px");
  }
  const { width, height } = playfield.getBoundingClientRect();
  if (width < 1 || height < 1) return;
  const pixelRatio = Math.min(devicePixelRatio, 1.6) * value("resolution");
  if (
    width !== lastBufferWidth ||
    height !== lastBufferHeight ||
    pixelRatio !== lastPixelRatio
  ) {
    playHeight = height;
    lastBufferWidth = width;
    lastBufferHeight = height;
    lastPixelRatio = pixelRatio;
    view.resize(width, height, pixelRatio);
    redraw = true;
  }

  sizeStick();
  sizeThrottle();
  const statusHeight = document
    .querySelector("footer")!
    .getBoundingClientRect().height;
  playfield.style.setProperty("--status-height", statusHeight + "px");
  // Use screen orientation for mobile. Browser bars can shrink the usable
  // height without changing the physical orientation of the phone.
  const portrait =
    screen.orientation?.type?.startsWith("portrait") ??
    matchMedia("(orientation: portrait)").matches;
  const pauseForRotation = mobilePointer.matches && portrait;
  if (pauseForRotation !== rotationPaused) {
    rotationPaused = pauseForRotation;
    el("rotate-notice").hidden = el("rotate-settings").hidden = !rotationPaused;
    for (const child of playfield.children) {
      if (child instanceof HTMLElement && child.id !== "rotate-notice")
        child.inert = rotationPaused;
    }
    clear();
    last = performance.now();
    redraw = true;
  }
}
let resizeFrame = 0;
function scheduleResize() {
  if (!resizeFrame)
    resizeFrame = requestAnimationFrame(() => {
      resizeFrame = 0;
      syncViewSize();
    });
}
const layoutObserver = new ResizeObserver(scheduleResize);
for (const element of [
  playfield,
  el("left"),
  el("right"),
  el("trim-controls"),
  document.querySelector("header nav")!,
  document.querySelector("footer")!,
])
  layoutObserver.observe(element);
addEventListener("resize", scheduleResize);
addEventListener("orientationchange", scheduleResize);
document.addEventListener("fullscreenchange", scheduleResize);
screen.orientation?.addEventListener("change", scheduleResize);
window.visualViewport?.addEventListener("resize", scheduleResize);
window.visualViewport?.addEventListener("scroll", scheduleResize);
mobilePointer.addEventListener("change", scheduleResize);
syncViewSize();
function frame(now: number) {
  const dt = clamp((now - last) / 1000, 0, 0.2);
  last = now;
  const running = !document.hidden && !dialog.open && !rotationPaused;
  if (running) {
    update(dt);
    const before = sim.flight.elapsed;
    sim.advance(dt);
    steps += Math.round((sim.flight.elapsed - before) * sim.hz);
    debug(now);
    if (sim.flight.crashed) pause();
  }
  if (!document.hidden && (running || redraw)) {
    view.setView(cameraPrefs.mode);
    view.setInstruments(activeRunway, panel.fpv, panel.ladder);
    view.draw(sim.flight, running ? dt : 0);
    panel.update(sim.flight, activeRunway, now, view.eye);
    hud();
    redraw = false;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
