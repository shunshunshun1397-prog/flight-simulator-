import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import * as T from "three";
import { plane } from "./config";
export function aircraft() {
  const group = new T.Group();
  const white = 0xfaf8ef,
    red = 0xdf382b,
    ink = 0x182939,
    glass = 0x28485c;
  function part(
    geo: T.BufferGeometry,
    color: number,
    x: number,
    y: number,
    z: number,
  ) {
    const obj = new T.Mesh(
      geo,
      new T.MeshStandardMaterial({ color, roughness: 0.62 }),
    );
    obj.position.set(x, y, z);
    group.add(obj);
    return obj;
  }
  function box(
    c: number,
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
  ) {
    return part(new T.BoxGeometry(w, h, d), c, x, y, z);
  }
  function rod(a: T.Vector3, b: T.Vector3, r: number, c = white) {
    const m = a.clone().lerp(b, 0.5);
    const obj = part(
      new T.CylinderGeometry(r, r, a.distanceTo(b), 8),
      c,
      m.x,
      m.y,
      m.z,
    );
    obj.quaternion.setFromUnitVectors(
      new T.Vector3(0, 1, 0),
      b.clone().sub(a).normalize(),
    );
  }
  // Tapered fuselage with longitudinal paint bands
  const rings = [
    [-2, 0.36, 0.38, -0.08],
    [-1, 0.56, 0.53, -0.04],
    [-0.5, 0.6, 0.77, 0.11],
    [0.68, 0.6, 0.77, 0.11],
    [1.5, 0.45, 0.55, 0.09],
    [4.85, 0.095, 0.16, 0.22],
  ];
  for (let i = 1; i < rings.length; i++) {
    for (let j = 0; j < 32; j++) {
      const point = (n: number, k: number) => {
        const [Z, W, B, C] = rings[k],
          a = (n * Math.PI) / 16;
        return [W * Math.cos(a), C + B * Math.sin(a), Z];
      };
      const geo = new T.BufferGeometry();
      geo.setAttribute(
        "position",
        new T.Float32BufferAttribute(
          [
            point(j, i - 1),
            point(j + 1, i - 1),
            point(j, i),
            point(j, i),
            point(j + 1, i - 1),
            point(j + 1, i),
          ].flat(),
          3,
        ),
      );
      geo.computeVertexNormals();
      const band = Math.min(j, 31 - j, Math.abs(j - 15.5) - 0.5);
      const col =
        j >= 1 && j < 15 && i >= 2 && i <= 4
          ? glass
          : band === 0
            ? red
            : band === 2 && j > 15
              ? ink
              : white;
      part(geo, col, 0, 0, 0);
    }
  }
  for (const s of [-1, 1]) {
    box(white, s * 2.75, 0.94, 0, 5.5, 0.16, 1.52).rotation.z = s * 0.035;
    box(red, s * 5.34, 1.032, 0, 0.32, 0.17, 1.54);
    box(ink, s * 3.5, 1.075, 0.59, 3.3, 0.015, 0.018).rotation.z = s * 0.035;
    rod(
      new T.Vector3(0.46 * s, -0.38, 0.05),
      new T.Vector3(s * 3.4, 1, 0),
      0.046,
    );
    rod(
      new T.Vector3(0.55 * s, 0.12, 0.64),
      new T.Vector3(s * 0.46, 0.88, 0.65),
      0.045,
    );
    box(white, s * 0.87, 0.32, 4.24, 1.75, 0.1, 1.05).rotation.y = -s * 0.14;
    box(red, s * 1.68, 0.32, 4.35, 0.16, 0.11, 1.05).rotation.y = -s * 0.14;
  }
  const fin = new T.Shape();
  fin.moveTo(0, 0);
  fin.lineTo(0.08, 1.66);
  fin.lineTo(0.56, 1.66);
  fin.lineTo(1.8, 0);
  const tail = part(
    new T.ExtrudeGeometry(fin, { depth: 0.105, bevelEnabled: false }),
    white,
    -0.052,
    0.25,
    4.89,
  );
  tail.rotation.y = Math.PI / 2;
  box(red, 0, 1.85, 4.54, 0.12, 0.14, 0.56);
  box(red, 0, 1.53, 4.73, 0.12, 0.14, 0.22).rotation.x = 0.05;
  for (const a of plane.gear) {
    const hub = a.clone();
    hub.y += 0.22;
    rod(new T.Vector3(a.x * 0.35, -0.32, a.z), hub, 0.064);
    part(
      new T.CylinderGeometry(0.22, 0.22, 0.17, 16),
      ink,
      hub.x,
      hub.y,
      hub.z,
    ).rotation.z = Math.PI / 2;
  }
  part(new T.SphereGeometry(0.35), white, 0, -0.07, -2);
  for (const color of [white, red, ink, glass]) {
    const pieces = group.children.filter(
      (m): m is T.Mesh<T.BufferGeometry, T.MeshStandardMaterial> =>
        m instanceof T.Mesh &&
        m.material.color.getHex() === color &&
        !m.geometry.attributes.uv,
    );
    if (pieces.length) {
      group.remove(...pieces);
      part(mergeGeometries(pieces.map((m) => m.geometry)), color, 0, 0, 0);
    }
  }
  return group;
}
