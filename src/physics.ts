import { Vector3 as V, Quaternion, Euler, MathUtils } from "three";
import { airport as r, plane as p, weather, deg, kt } from "./config";
export type Mode = "takeoff" | "landing" | "free";
export const controls = () => ({
  pitch: 0,
  roll: 0,
  yaw: 0,
  brake: false,
  throttle: 0,
  flap: 0,
});
const g = 9.81;
export function aero(a: number, f: number) {
  const excess = Math.max(0, Math.abs(a) - 15 * deg);
  const cl =
    (0.3 + 5 * MathUtils.clamp(a, -15 * deg, 15 * deg) + 0.02 * f) *
    Math.exp(-5 * excess);
  return {
    cl,
    cd:
      p.cd +
      (cl ** 2 * p.area) / (Math.PI * p.span ** 2 * p.efficiency) +
      0.0001 * f * f +
      1.3 * Math.sin(excess) +
      0.16 * (1 - Math.exp(-12 * excess)),
    stall: excess > 0,
  };
}
function thrust(v: number) {
  return (0.8 * p.power) / Math.hypot(32, v);
}
// Solve steady flight along the selected descent path. Neutral elevator
// equilibrium varies with flap setting, independent of pilot input.
function equilibrium(v: number, path: number, f: number, h: number) {
  const q = 0.5 * weather.density(h) * v * v * p.area;
  let a = 0,
    t = 0;
  for (let i = 0; i < 12; i++) {
    t = (q * aero(a, f).cd + p.mass * g * Math.sin(path)) / Math.cos(a);
    a =
      ((p.mass * g * Math.cos(path) - t * Math.sin(a)) / q - 0.3 - 0.02 * f) /
      5;
  }
  return { a, power: t / thrust(v) };
}
const approach = 5556,
  slope = -3 * deg,
  height = -approach * Math.tan(slope) + 15;
const neutral = p.flaps.map((f) =>
  f === 0 ? equilibrium(58, 0, f, 800) : equilibrium(70 * kt, slope, f, height),
);
export class Flight {
  pos = new V(0, r.elevation + 1.25, -93);
  vel = new V();
  attitude = new Quaternion();
  omega = new V();
  input = controls();
  engine = 0;
  alpha = 0;
  beta = 0;
  speed = 0;
  stall = false;
  contact = 7;
  records: {
    time: number;
    speed: number;
    sink: number;
    pitch: number;
    roll: number;
    offset: number;
    distance: number;
    wheel: number;
  }[] = [];
  elapsed = 0;
  constructor(public mode: Mode = "takeoff") {
    if (mode === "takeoff") return;
    const land = mode === "landing",
      path = land ? slope : 0,
      v = land ? 70 * kt : 58;
    this.contact = 0;
    this.pos.set(
      0,
      r.elevation + (land ? height : 800),
      land ? approach : 3500,
    );
    this.vel.set(0, v * Math.sin(path), -v * Math.cos(path));
    const trim = neutral[(this.input.flap = land ? 2 : 0)];
    this.engine = this.input.throttle = trim.power;
    this.attitude.setFromAxisAngle(new V(1, 0, 0), trim.a + path);
    this.speed = v;
    this.alpha = trim.a;
  }
  get angles() {
    const e = new Euler().setFromQuaternion(this.attitude, "YXZ");
    return {
      pitch: e.x / deg,
      roll: -e.z / deg,
      heading: (360 + r.heading - e.y / deg) % 360,
    };
  }
  get groundSpeed() {
    return Math.hypot(this.vel.x, this.vel.z);
  }
  step(dt: number) {
    const u = this.input,
      w = this.omega,
      Q = this.attitude,
      inv = Q.clone().invert();
    const air = this.vel.clone().sub(weather.wind).applyQuaternion(inv),
      v = (this.speed = air.length());
    const a = (this.alpha = v > 0.5 ? Math.atan2(-air.y, -air.z) : 0),
      b = (this.beta =
        v > 0.5 ? Math.asin(MathUtils.clamp(air.x / v, -1, 1)) : 0);
    const q = 0.5 * weather.density(this.pos.y) * v * v * p.area;
    const { cl, cd, stall } = aero(a, p.flaps[u.flap]);
    this.stall = stall && v > 5;
    this.engine += (u.throttle - this.engine) * (1 - Math.exp(-dt / 1.2));
    const force = air.normalize().multiplyScalar(-q * cd);
    force.addScaledVector(new V(0, Math.cos(a), -Math.sin(a)), q * cl);
    force.x -= q * 0.65 * b;
    force.z -= this.engine * thrust(v);
    this.vel.addScaledVector(force.applyQuaternion(Q), dt / p.mass);
    this.vel.y -= dt * g;
    const rate = 1 / Math.max(v, 1);
    const moment = new V(
      1.5 * (0.32 * u.pitch - 1.2 * (a - neutral[u.flap].a) - 14 * w.x * rate),
      p.span * (-0.055 * u.yaw - 0.14 * b - 1.8 * w.y * rate),
      p.span * (-0.065 * u.roll + 0.06 * b - 2.6 * w.z * rate),
    ).multiplyScalar(q);
    moment.sub(w.clone().cross(w.clone().multiply(p.inertia)));
    w.addScaledVector(moment.divide(p.inertia), dt);
    this.ground(dt);
    this.pos.addScaledVector(this.vel, dt);
    Q.multiply(
      new Quaternion().setFromAxisAngle(w.clone().normalize(), w.length() * dt),
    ).normalize();
    this.elapsed += dt;
  }
  // Project wheel velocities onto the ground plane with unilateral impulses.
  private ground(dt: number) {
    const old = this.contact;
    this.contact = 0;
    if (this.pos.y - r.elevation > 3) return;
    const Q = this.attitude,
      inv = Q.clone().invert(),
      up = new V(0, 1, 0).applyQuaternion(inv);
    const body = this.vel.clone().applyQuaternion(inv);
    const before = {
      speed: this.groundSpeed,
      sink: -this.vel.y,
      ...this.angles,
    };
    const wheels = p.gear.map((arm, i) => {
      const gap = this.pos.y - r.elevation + arm.dot(up);
      const offset = arm.clone().applyQuaternion(Q).add(this.pos);
      const turn = i === 2 ? this.input.yaw * 0.35 : 0;
      const side = new V(Math.cos(turn), 0, Math.sin(turn));
      const forward = up.clone().cross(side).normalize();
      side.crossVectors(forward, up);
      return { arm, gap, offset, forward, side };
    });
    for (let pass = 0; pass < 5; pass++)
      wheels.forEach(({ arm, gap, offset, forward, side }, i) => {
        if (gap > 0.015) return;
        const impulse = (axis: V, target: number, lo: number, hi: number) => {
          const lever = arm.clone().cross(axis),
            spin = lever.clone().divide(p.inertia);
          const j = MathUtils.clamp(
            (target - body.dot(axis) - this.omega.dot(lever)) /
              (1 / p.mass + lever.dot(spin)),
            lo,
            hi,
          );
          body.addScaledVector(axis, j / p.mass);
          this.omega.addScaledVector(spin, j);
          return j;
        };
        const normal = impulse(
          up,
          (-(gap < 0 ? 0.18 : 1) * gap) / dt,
          0,
          Infinity,
        );
        if (!normal) return;
        if (
          !old &&
          !this.contact &&
          (!this.records.length || this.elapsed - this.records.at(-1)!.time > 3)
        )
          this.records.push({
            time: this.elapsed,
            ...before,
            wheel: i,
            offset: offset.x,
            distance: -offset.z,
          });
        this.contact |= 1 << i;
        impulse(side, 0, -0.65 * normal, 0.65 * normal);
        const resistance =
          normal * (this.input.brake && i !== 2 ? 0.55 : 0.018);
        impulse(forward, 0, -resistance, resistance);
      });
    this.vel.copy(body.applyQuaternion(Q));
  }
}
export class Simulation {
  flight = new Flight();
  remainder = 0;
  constructor(public hz = 120) {}
  reset(mode: Mode) {
    this.flight = new Flight(mode);
    this.remainder = 0;
  }
  advance(seconds: number) {
    this.remainder += seconds * this.hz;
    while (this.remainder >= 1 - 1e-9) {
      this.flight.step(1 / this.hz);
      this.remainder--;
    }
  }
}
