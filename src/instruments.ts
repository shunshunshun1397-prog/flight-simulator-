import { kt, weather, airport, plane, deg } from "./config";
import { wrapHeading } from "./navigation";
import type { Flight } from "./physics";
import { Vector3, type Camera } from "three";

export const feet = 1 / 0.3048;
export function readings(f: Flight) {
  const tas = f.vel.clone().sub(weather.wind).length() / kt;
  const ias = tas * Math.sqrt(weather.density(f.pos.y) / weather.density(0));
  const gs = f.groundSpeed / kt;
  return {
    ias,
    tas,
    gs,
    msl: f.pos.y * feet,
    agl: Math.max(0, (f.pos.y - airport.elevation + plane.gear[0].y) * feet),
    vs: f.vel.y * 60 * feet,
    track:
      gs < 2
        ? null
        : wrapHeading(airport.heading + Math.atan2(f.vel.x, -f.vel.z) / deg),
  };
}
export function attitudeTransform(pitch: number, roll: number) {
  return { pitchPixels: pitch * 2.8, rollDegrees: -roll };
}
const direction = new Vector3();
const eyeDirection = new Vector3();
export function projectVelocity(velocity: Vector3, camera: Camera) {
  if (velocity.lengthSq() < 4) return null;
  eyeDirection.copy(velocity).transformDirection(camera.matrixWorldInverse);
  if (eyeDirection.z >= 0) return null;
  direction.copy(eyeDirection).applyMatrix4(camera.projectionMatrix);
  if (Math.abs(direction.x) > 1 || Math.abs(direction.y) > 1) return null;
  return { x: 50 + 50 * direction.x, y: 50 - 50 * direction.y };
}
