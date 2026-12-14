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
const direction = new Vector3();
const eyeDirection = new Vector3();
export function projectVelocity(
  velocity: Vector3,
  camera: Camera,
  clip = true,
) {
  if (velocity.lengthSq() < 4) return null;
  eyeDirection.copy(velocity).transformDirection(camera.matrixWorldInverse);
  if (eyeDirection.z >= -0.001) return null;
  direction.copy(eyeDirection).applyMatrix4(camera.projectionMatrix);
  if (clip && (Math.abs(direction.x) > 1 || Math.abs(direction.y) > 1))
    return null;
  return { x: 50 + 50 * direction.x, y: 50 - 50 * direction.y };
}

const ladderRay = new Vector3();
export function projectPitchMark(
  camera: Camera,
  heading: number,
  elevation: number,
  offset: number,
) {
  const yaw = (heading + offset) * deg,
    pitch = elevation * deg;
  ladderRay
    .set(
      Math.sin(yaw) * Math.cos(pitch),
      Math.sin(pitch),
      -Math.cos(yaw) * Math.cos(pitch),
    )
    .multiplyScalar(10);
  return projectVelocity(ladderRay, camera, false);
}

// An off-scale bank has a direction but no angle on the printed scale.
export function bankPointer(roll: number) {
  if (roll < -45) return { angle: null, limit: "left" } as const;
  if (roll > 45) return { angle: null, limit: "right" } as const;
  return { angle: roll, limit: null } as const;
}
