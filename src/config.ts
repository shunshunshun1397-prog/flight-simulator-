import { Vector3 } from "three";
export const plane = {
  mass: 1100,
  area: 16.2,
  span: 11,
  power: 134000,
  inertia: new Vector3(1800, 2500, 1300),
  // Provisional simulator indication bands, in KIAS.
  speeds: { stall: [48, 46, 43, 40], flapLow: 40, flapHigh: 85, max: 160 },
  flaps: [0, 10, 20, 30],
  gear: [
    new Vector3(-1, -1.25, 0.23),
    new Vector3(1, -1.25, 0.23),
    new Vector3(0, -1.25, -1.65),
  ],
  cd: 0.033,
  efficiency: 0.8,
};
export const airport = { length: 2000, width: 45, elevation: 0, heading: 90 };
export const weather = {
  density: (h: number) => 1.225 * Math.exp(-h / 9500),
  wind: new Vector3(),
};
export const deg = Math.PI / 180,
  kt = 0.514444;

// Simulator estimates in SI units, not certified aircraft limits.
export const tune = {
  gravity: 9.81,
  wingY: 0.94,
  groundScale: 16,
  liftSlope: 5,
  baseLift: 0.3,
  flapLift: 0.02,
  flapDrag: 0.0001,
  critical: 15,
  flapCritical: 0.05,
  warningMargin: 2.5,
  separation: 5,
  stallDrag: 1.3,
  vortexDrag: 0.16,
  response: 0.035,
  engineLag: 1.2,
  propEfficiency: 0.8,
  propSpeed: 32,
  chord: 1.5,
  pitchPower: 0.32,
  pitchStability: 1.2,
  pitchDamping: 14,
  yawPower: 0.055,
  yawStability: 0.14,
  yawDamping: 1.8,
  sideForce: 0.65,
  rollPower: 0.065,
  dihedral: 0.06,
  rollDamping: 2.6,
  spring: [120000, 120000, 33500],
  damper: [5000, 5000, 2500],
  rolling: 0.018,
  braking: 0.55,
  lateral: 0.65,
  steer: 0.35,
  steeringSpeed: 12,
  stopSpeed: 0.1,
  bounceTime: 0.05,
  departureHeight: 6,
  trimLimit: 0.35,
  trimRate: 0.12,
  // Thresholds for firm, hard, damaged and crashed respectively.
  limits: {
    sink: [1.6, 2.6, 4.5, 8],
    wheel: [2, 3, 5, 9],
    load: [2.5, 4, 7, 12],
    pitch: [10, 13, 16, 25],
    bank: [5, 8, 12, 25],
  },
  strikes: [
    { name: "左翼", point: new Vector3(-5.5, 0.94, 0) },
    { name: "右翼", point: new Vector3(5.5, 0.94, 0) },
    { name: "尾部", point: new Vector3(0, 0.06, 4.85) },
    { name: "機首", point: new Vector3(0, -0.45, -2) },
    { name: "胴体", point: new Vector3(0, -0.65, 0) },
  ],
};
