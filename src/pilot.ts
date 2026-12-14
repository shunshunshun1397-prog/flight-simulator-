export type ControlMode = "touch" | "mouse" | "keyboard";

export const clamp = (value: number, min = -1, max = 1) =>
  Math.max(min, Math.min(max, value));

export function mouseAxis(offset: number, sensitivity: number) {
  const magnitude = clamp((Math.abs(offset) - 0.055) / 0.945, 0);
  return clamp(
    Math.sign(offset) *
      sensitivity *
      (0.35 * magnitude + 0.65 * magnitude ** 3),
  );
}

export function keyboardAxis(current: number, target: number, dt: number) {
  const rate = target === 0 ? 4.5 : 2.5;
  return current + clamp(target - current, -rate * dt, rate * dt);
}

export const touchDefaults = {
  "touch-size": 100,
  "touch-pitch": 60,
  "touch-roll": 60,
  "touch-expo": 2,
  "touch-dead-zone": 5,
} as const;

export function touchAxis(
  offset: number,
  sensitivity: number,
  expo: number,
  deadZone: number,
) {
  const magnitude = clamp((Math.abs(offset) - deadZone) / (1 - deadZone), 0, 1);
  return Math.sign(offset) * sensitivity * magnitude ** expo;
}

export function smoothTouch(current: number, target: number, dt: number) {
  return current + (target - current) * -Math.expm1(-dt / 0.035);
}
