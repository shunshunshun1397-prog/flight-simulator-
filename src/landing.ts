import { Vector3 } from "three";
import { plane, airport, tune } from "./config";
import type { Flight } from "./physics";
export const grades = [
  "正常着陸",
  "強めの接地",
  "ハードランディング",
  "機体損傷",
  "墜落",
];
export function touchdown(
  f: Flight,
  wheel: number,
  point: Vector3,
  impact: number,
) {
  const angles = f.angles;
  const delta = ((angles.heading - airport.heading + 540) % 360) - 180;
  const reverse = Math.abs(delta) > 90;
  return {
    time: f.elapsed,
    wheel,
    impact,
    speed: f.groundSpeed,
    air: f.speed,
    sink: -f.vel.y,
    ...angles,
    deviation: reverse ? delta - Math.sign(delta) * 180 : delta,
    offset: point.x,
    distance: reverse ? airport.length + point.z : -point.z,
  };
}
export type Touch = ReturnType<typeof touchdown>;
export class Landing {
  firstMain?: Touch;
  final: Touch;
  peak = 0;
  bounces = 0;
  grade = 0;
  travel = 0;
  stop?: number;
  constructor(public first: Touch) {
    this.final = first;
  }
  assess(key: keyof typeof tune.limits, value: number) {
    const rank = tune.limits[key].filter((limit) => value >= limit).length;
    this.grade = Math.max(this.grade, rank);
  }
  hit(t: Touch) {
    if (t.wheel < 2) this.firstMain ??= t;
    this.assess("wheel", t.impact);
    this.assess("sink", t.sink);
    this.assess("pitch", Math.abs(t.pitch));
    this.assess("bank", Math.abs(t.roll));
  }
  update(normal: number, speed: number, dt: number) {
    if (this.stop !== undefined) return;
    this.peak = Math.max(this.peak, normal);
    this.assess("load", normal / (plane.mass * tune.gravity));
    if (normal > 0 && speed < tune.stopSpeed) this.stop = this.travel;
    else this.travel += speed * dt;
  }
}
