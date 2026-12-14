import * as T from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export const cockpitEye = new T.Vector3(-0.28, 0.63, -0.12);

export function cockpitModel() {
  const model = new T.Group();
  const trim = new T.MeshStandardMaterial({ color: 0x4a5456, roughness: 0.95 });
  const dash = new T.MeshStandardMaterial({ color: 0x293237, roughness: 1 });
  const upholstery = new T.MeshStandardMaterial({
    color: 0x858a82,
    roughness: 1,
  });
  const cowl = new T.MeshStandardMaterial({ color: 0xe2dfd1, roughness: 0.82 });
  function box(
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    material: T.Material,
  ) {
    const part = new T.Mesh(new T.BoxGeometry(w, h, d), material);
    part.position.set(x, y, z);
    model.add(part);
    return part;
  }
  const lowerLeft = new T.Vector3(-0.76, 0.31, -1.03);
  const lowerRight = new T.Vector3(0.68, 0.31, -1.03);
  const upperLeft = new T.Vector3(-0.72, 0.98, -0.57);
  const upperRight = new T.Vector3(0.67, 0.98, -0.57);
  function frame(a: T.Vector3, b: T.Vector3, width: number, material = trim) {
    const center = a.clone().lerp(b, 0.5);
    const part = box(
      width,
      a.distanceTo(b),
      width,
      center.x,
      center.y,
      center.z,
      material,
    );
    part.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
  }
  frame(lowerLeft, upperLeft, 0.036);
  frame(lowerRight, upperRight, 0.036);
  frame(upperLeft, upperRight, 0.055, upholstery);
  frame(lowerLeft, lowerRight, 0.045, dash);
  for (const side of [-1, 1]) {
    frame(
      new T.Vector3(0.72 * side, 0.98, -0.57),
      new T.Vector3(0.76 * side, 0.98, 0.27),
      0.042,
    );
    frame(
      new T.Vector3(0.76 * side, 0.24, -1.03),
      new T.Vector3(0.79 * side, 0.24, 0.26),
      0.041,
      upholstery,
    );
  }
  const glassGeometry = new T.BufferGeometry().setFromPoints([
    lowerLeft,
    lowerRight,
    upperRight,
    lowerLeft,
    upperRight,
    upperLeft,
  ]);
  model.add(
    new T.Mesh(
      glassGeometry,
      new T.MeshBasicMaterial({
        color: 0x80cde0,
        transparent: true,
        opacity: 0.045,
        side: T.DoubleSide,
        depthWrite: false,
      }),
    ),
  );
  box(1.52, 0.24, 0.2, 0, 0.195, -1.08, dash);
  box(1.51, 0.055, 0.31, 0, 0.315, -1.16, trim);
  const nose = new T.Mesh(new T.CylinderGeometry(0.27, 0.55, 1.9, 10), cowl);
  nose.rotation.x = -Math.PI / 2;
  nose.scale.z = 0.34;
  nose.position.set(0, 0.015, -1.88);
  model.add(nose);
  const bezel = new T.MeshBasicMaterial({ color: 0x0f171b });
  const face = new T.MeshBasicMaterial({ color: 0x566461 });
  const instrument = new T.CircleGeometry(0.037, 12);
  const inner = new T.CircleGeometry(0.025, 12);
  for (let col = 0; col < 6; col++) {
    const x = -0.59 + col * 0.105;
    for (let row = 0; row < 2; row++) {
      const y = 0.267 - row * 0.077;
      for (const [geometry, material, z] of [
        [instrument, bezel, -0.974],
        [inner, face, -0.973],
      ] as const) {
        const dial = new T.Mesh(geometry, material);
        dial.position.set(x, y, z);
        model.add(dial);
      }
    }
  }
  box(0.29, 0.12, 0.018, 0.31, 0.228, -0.968, bezel);
  box(0.26, 0.018, 0.018, 0.31, 0.254, -0.954, face);
  frame(
    new T.Vector3(-0.27, 0.02, -0.58),
    new T.Vector3(-0.27, 0.02, -0.87),
    0.038,
    dash,
  );
  box(0.25, 0.035, 0.04, -0.27, 0.022, -0.57, dash);
  box(0.036, 0.091, 0.044, -0.39, 0.05, -0.57, dash);
  box(0.036, 0.091, 0.044, -0.15, 0.05, -0.57, dash);
  // Batch opaque pieces by material. The translucent windscreen remains
  // separate so its draw order is managed by Three.js.
  const groups = new Map<T.Material, T.BufferGeometry[]>();
  const sources = new Set<T.BufferGeometry>();
  for (const part of [...model.children]) {
    if (
      !(part instanceof T.Mesh) ||
      Array.isArray(part.material) ||
      part.material.transparent
    )
      continue;
    part.updateMatrix();
    const geometry = part.geometry.index
      ? part.geometry.toNonIndexed()
      : part.geometry.clone();
    geometry.applyMatrix4(part.matrix);
    const batch = groups.get(part.material) ?? [];
    batch.push(geometry);
    groups.set(part.material, batch);
    sources.add(part.geometry);
    model.remove(part);
  }
  for (const [material, batch] of groups) {
    model.add(new T.Mesh(mergeGeometries(batch), material));
    for (const geometry of batch) geometry.dispose();
  }
  for (const geometry of sources) geometry.dispose();
  model.visible = false;
  return model;
}
