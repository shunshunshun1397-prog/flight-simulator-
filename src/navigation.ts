import { airport, deg } from "./config";

export const nm = 1852;
export const approachConfig = {
  slope: 3,
  thresholdHeight: 15,
  range: 10 * nm,
  sector: 35,
  locFullScale: 2.5,
  gsFullScale: 0.7,
  lampHeight: 0.35,
  papiOffsets: [-0.5, -1 / 6, 1 / 6, 0.5],
  papiRange: 5 * nm,
};
export type Runway = "09" | "27";
export type Position = { x: number; y: number; z: number };
export function runway(id: Runway) {
  const axis = id === "09" ? 1 : -1;
  return {
    id,
    axis,
    heading: wrapHeading(airport.heading + (axis < 0 ? 180 : 0)),
    threshold: axis === 1 ? 0 : -airport.length,
    elevation: airport.elevation,
  };
}
export function wrapHeading(n: number) {
  return ((n % 360) + 360) % 360;
}
export function headingDelta(angle: number, reference: number) {
  return wrapHeading(angle - reference + 180) - 180;
}
export function approachInfo(pos: Position, id: Runway) {
  const r = runway(id),
    c = approachConfig;
  const along = (pos.z - r.threshold) * r.axis,
    cross = pos.x * r.axis;
  const height = pos.y - r.elevation,
    slope = Math.tan(c.slope * deg);
  // The GS origin is on the runway, beyond the threshold.
  const gsDistance = along + c.thresholdHeight / slope;
  const loc = Math.atan2(cross, along) / deg;
  const gs = Math.atan2(height, gsDistance) / deg - c.slope;
  const valid =
    along > 0 &&
    along <= c.range &&
    Math.abs(loc) <= c.sector &&
    height >= 0 &&
    gs + c.slope <= 12;
  return {
    along,
    cross,
    loc,
    gs,
    valid,
    distance: Math.hypot(along, cross),
    heightError: height - c.thresholdHeight - along * slope,
  };
}
export function papiPositions(id: Runway): Position[] {
  const r = runway(id),
    c = approachConfig;
  const inset = (c.thresholdHeight - c.lampHeight) / Math.tan(c.slope * deg);
  return c.papiOffsets.map((_, i) => ({
    x: -r.axis * (airport.width / 2 + 5 + 2.6 * i),
    y: r.elevation + c.lampHeight,
    z: r.threshold - r.axis * inset,
  }));
}
const lamps = { "09": papiPositions("09"), "27": papiPositions("27") };
export function papiSignal(eye: Position, id: Runway) {
  const r = runway(id),
    c = approachConfig;
  const front = (eye.z - r.threshold) * r.axis;
  if (
    front <= 0 ||
    front > c.papiRange ||
    Math.abs(Math.atan2(eye.x, front) / deg) > c.sector
  )
    return null;
  return lamps[id].map(
    (light, i) =>
      Math.atan2(
        eye.y - light.y,
        Math.hypot(eye.x - light.x, eye.z - light.z),
      ) /
        deg >=
      c.slope + c.papiOffsets[i],
  );
}
