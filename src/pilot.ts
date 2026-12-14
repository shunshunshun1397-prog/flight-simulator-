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
