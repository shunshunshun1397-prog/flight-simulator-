import { Vector3 } from "three";
export const plane = {
  mass: 1100,
  area: 16.2,
  span: 11,
  power: 134000,
  inertia: new Vector3(1800, 2500, 1300),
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
