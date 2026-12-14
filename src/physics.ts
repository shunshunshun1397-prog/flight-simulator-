import { Vector3 as V, Quaternion, Euler, MathUtils } from "three";
import {
  airport as r,
  plane as p,
  weather,
  tune as t,
  deg,
  kt,
} from "./config";
import { Landing, touchdown, type Touch } from "./landing";
export type Mode = "takeoff" | "landing" | "free";
export const controls = () => ({
  pitch: 0,
  trim: 0,
  roll: 0,
  yaw: 0,
  brake: false,
  throttle: 0,
  flap: 0,
});
const g = t.gravity;
export function aero(a: number, f: number, wingHeight = Infinity) {
  const critical = (t.critical - t.flapCritical * f) * deg;
  const ground =
    1 - 1 / (1 + ((t.groundScale * Math.max(0, wingHeight)) / p.span) ** 2);
  const excess = Math.max(0, Math.abs(a) - critical);
  const cl =
    (t.baseLift +
      t.liftSlope * MathUtils.clamp(a, -critical, critical) +
      t.flapLift * f) *
    Math.exp(-t.separation * excess);
  return {
    cl,
    cd:
      p.cd +
      (ground * cl ** 2 * p.area) / (Math.PI * p.span ** 2 * p.efficiency) +
      t.flapDrag * f * f +
      t.stallDrag * Math.sin(excess) +
      t.vortexDrag * (1 - Math.exp(-12 * excess)),
    ground,
    warning: Math.abs(a) > critical - t.warningMargin * deg,
    stall: excess > 0,
  };
}
function thrust(v: number) {
  return (t.propEfficiency * p.power) / Math.hypot(t.propSpeed, v);
}
// Solve steady flight along the selected descent path. Neutral elevator
// equilibrium varies with flap setting, independent of pilot input.
function equilibrium(v: number, path: number, f: number, h: number) {
  const q = 0.5 * weather.density(h) * v * v * p.area;
  let a = 0,
    power = 0;
  for (let i = 0; i < 12; i++) {
    power = (q * aero(a, f).cd + p.mass * g * Math.sin(path)) / Math.cos(a);
    a =
      ((p.mass * g * Math.cos(path) - power * Math.sin(a)) / q -
        t.baseLift -
        t.flapLift * f) /
      t.liftSlope;
  }
  return { a, power: power / thrust(v) };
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
  records: Touch[] = [];
  landing?: Landing;
  strike = "";
  crashed = false;
  warning = false;
  private airborne = 0;
  private departing = false;
  surfaces = { pitch: 0, roll: 0, yaw: 0 };
  data = { lift: 0, drag: 0, thrust: 0, load: 0, cl: 0, cd: 0, ground: 1 };
  wheels = p.gear.map((arm) => ({
    arm,
    gap: 0,
    compression: 0,
    normal: 0,
    friction: 0,
    braking: 0,
    contact: false,
    impact: 0,
  }));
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
    if (this.crashed) return;
    const response = -Math.expm1(-dt / t.response);
    const surface = this.surfaces;
    for (const axis of ["pitch", "roll", "yaw"] as const) {
      const demand =
        this.input[axis] + (axis === "pitch" ? this.input.trim : 0);
      surface[axis] +=
        (MathUtils.clamp(demand, -1, 1) - surface[axis]) * response;
    }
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
    const wingHeight =
      this.pos.y - r.elevation + t.wingY * (1 - 2 * (Q.x ** 2 + Q.z ** 2));
    const { cl, cd, stall, ground, warning } = aero(
      a,
      p.flaps[u.flap],
      wingHeight,
    );
    this.warning = warning && v > 5;
    this.stall = stall && v > 5;
    this.engine +=
      (u.throttle - this.engine) * (1 - Math.exp(-dt / t.engineLag));
    const lift = q * cl * Math.cos(b) ** 2;
    Object.assign(this.data, {
      lift,
      drag: q * cd,
      thrust: this.engine * thrust(v),
      load: lift / (p.mass * g),
      cl,
      cd,
      ground,
    });
    const force = air.normalize().multiplyScalar(-q * cd);
    force.addScaledVector(new V(0, Math.cos(a), -Math.sin(a)), lift);
    force.x -= q * t.sideForce * b;
    force.z -= this.data.thrust;
    this.vel.addScaledVector(force.applyQuaternion(Q), dt / p.mass);
    this.vel.y -= dt * g;
    const rate = 1 / Math.max(v, 1);
    const moment = new V(
      t.chord *
        (t.pitchPower * surface.pitch -
          t.pitchStability * (a - neutral[u.flap].a) -
          t.pitchDamping * w.x * rate),
      p.span *
        (-t.yawPower * surface.yaw -
          t.yawStability * b -
          t.yawDamping * w.y * rate),
      p.span *
        (-t.rollPower * surface.roll +
          t.dihedral * b -
          t.rollDamping * w.z * rate),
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
  private ground(dt: number) {
    const altitude = this.pos.y - r.elevation;
    const inv = this.attitude.clone().invert();
    const up = new V(0, 1, 0).applyQuaternion(inv);
    const body = this.vel.clone().applyQuaternion(inv);
    const old = this.contact;
    this.contact = 0;
    if (altitude > t.departureHeight) this.departing = true;
    const speed = this.groundSpeed;
    let total = 0;
    // Measure every wheel against the same pre-impact state.
    for (const [i, wheel] of this.wheels.entries()) {
      const gap = (wheel.gap = altitude + wheel.arm.dot(up));
      wheel.compression = Math.max(0, -gap);
      wheel.contact = gap <= 0;
      wheel.normal = wheel.friction = wheel.braking = wheel.impact = 0;
      if (!wheel.contact) continue;
      const closing = (wheel.impact =
        -body.dot(up) - this.omega.dot(wheel.arm.clone().cross(up)));
      wheel.normal = Math.max(
        0,
        t.spring[i] * wheel.compression + t.damper[i] * closing,
      );
      total += wheel.normal;
      if (!(old & (1 << i))) {
        const hit = touchdown(
          this,
          i,
          wheel.arm.clone().applyQuaternion(this.attitude).add(this.pos),
          closing,
        );
        if (!old && !this.contact) {
          if (
            !this.landing ||
            this.departing ||
            this.landing.stop !== undefined
          ) {
            this.landing = new Landing(hit);
            this.departing = false;
            this.records.push(hit);
          } else if (this.airborne >= t.bounceTime) {
            this.landing.bounces++;
            this.landing.final = hit;
            this.records.push(hit);
          }
        }
        this.landing?.hit(hit);
      }
      this.contact |= 1 << i;
    }
    this.airborne = this.contact ? 0 : this.airborne + dt;
    if (!this.departing) this.landing?.update(total, speed, dt);
    if (altitude < 6) {
      const strike = t.strikes.find(
        (part) => altitude + part.point.dot(up) <= 0,
      );
      if (strike) {
        this.strike = strike.name;
        this.crashed =
          altitude <= 0.65 ||
          strike.name === "胴体" ||
          -this.vel.y >= t.limits.sink[3];
        if (this.landing)
          this.landing.grade = Math.max(
            this.landing.grade,
            this.crashed ? 4 : 3,
          );
      }
    }
    if (this.landing?.grade === 4) this.crashed = true;
    if (!total || this.crashed) return;
    // Apply suspension reactions first, then dissipate tyre slip without reversing it.
    for (const wheel of this.wheels) {
      if (!wheel.normal) continue;
      const impulse = wheel.normal * dt;
      body.addScaledVector(up, impulse / p.mass);
      this.omega.addScaledVector(
        wheel.arm.clone().cross(up).divide(p.inertia),
        impulse,
      );
    }
    for (const [i, wheel] of this.wheels.entries()) {
      if (!wheel.normal) continue;
      const turn =
        i === 2
          ? (this.input.yaw * t.steer) / (1 + (speed / t.steeringSpeed) ** 2)
          : 0;
      const side = new V(Math.cos(turn), 0, Math.sin(turn));
      const forward = up.clone().cross(side).normalize();
      side.crossVectors(forward, up);
      const resist = (axis: V, limit: number) => {
        const lever = wheel.arm.clone().cross(axis);
        const spin = lever.clone().divide(p.inertia);
        const slip = body.dot(axis) + this.omega.dot(lever);
        const impulse = MathUtils.clamp(
          -slip / (1 / p.mass + lever.dot(spin)),
          -limit * dt,
          limit * dt,
        );
        body.addScaledVector(axis, impulse / p.mass);
        this.omega.addScaledVector(spin, impulse);
        return impulse / dt;
      };
      wheel.friction = resist(side, wheel.normal * t.lateral);
      const rolling = wheel.normal * t.rolling;
      const longitudinal = resist(
        forward,
        rolling + (this.input.brake && i < 2 ? wheel.normal * t.braking : 0),
      );
      wheel.braking = Math.max(0, Math.abs(longitudinal) - rolling);
    }
    this.vel.copy(body.applyQuaternion(this.attitude));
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
