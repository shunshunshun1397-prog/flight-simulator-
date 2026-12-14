import * as T from "three";
import { airport } from "./config";
import { papiPositions, type Runway } from "./navigation";

const lensRadius = 0.2;
const housingDepth = 0.5;
const lensOffset = housingDepth / 2 + 0.012;

export function papiLights(id: Runway) {
  const positions = papiPositions(id);
  const front = id === "09" ? 1 : -1;
  const group = new T.Group();
  const housings = new T.InstancedMesh(
    new T.BoxGeometry(0.62, 0.62, housingDepth),
    new T.MeshBasicMaterial({ color: 0x303638 }),
    positions.length,
  );
  const lenses = new T.InstancedMesh(
    new T.CircleGeometry(lensRadius, 16),
    new T.MeshBasicMaterial({
      fog: false,
      // Keep precision loss at long range from making the lens and case
      // alternate at the same depth. Scene occlusion remains enabled.
      polygonOffset: true,
      polygonOffsetFactor: 0,
      polygonOffsetUnits: -1,
    }),
    positions.length,
  );
  housings.frustumCulled = lenses.frustumCulled = false;
  lenses.renderOrder = 1;
  group.add(housings, lenses);
  group.visible = false;
  const object = new T.Object3D();
  const color = new T.Color();
  const anchor = positions[0];
  let previous = "";
  return {
    group,
    update(
      signal: readonly boolean[] | null,
      eye: T.Vector3,
      focalPixels: number,
    ) {
      group.visible = signal !== null;
      if (!signal) return;
      // Enlarge the complete fixtures together at range. The lens stays
      // inside its housing and the array grows away from the runway.
      const distance = Math.hypot(eye.x - anchor.x, eye.z - anchor.z);
      const scale = Math.max(1, distance / (2 * lensRadius * focalPixels));
      object.scale.setScalar(scale);
      positions.forEach((position, i) => {
        object.position.set(
          anchor.x + (position.x - anchor.x) * scale,
          airport.elevation + (position.y - airport.elevation) * scale,
          position.z,
        );
        object.rotation.y = 0;
        object.updateMatrix();
        housings.setMatrixAt(i, object.matrix);
        object.position.z += front * lensOffset * scale;
        object.rotation.y = front === 1 ? 0 : Math.PI;
        object.updateMatrix();
        lenses.setMatrixAt(i, object.matrix);
      });
      housings.instanceMatrix.needsUpdate =
        lenses.instanceMatrix.needsUpdate = true;
      const key = signal.join(",");
      if (key !== previous) {
        signal.forEach((white, i) =>
          lenses.setColorAt(i, color.set(white ? 0xffffff : 0xff261a)),
        );
        lenses.instanceColor!.needsUpdate = true;
        previous = key;
      }
    },
  };
}
