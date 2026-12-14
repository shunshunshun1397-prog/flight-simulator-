import { test } from "node:test";
import assert from "node:assert/strict";
import { Color, InstancedMesh, Matrix4, Vector3 } from "three";
import { papiLights } from "../src/papi-lights";

for (const id of ["09", "27"] as const) {
  test(`PAPI ${id} lenses fit the opaque housings and keep red/white at range`, () => {
    const { group, update } = papiLights(id);
    const housing = group.children[0] as InstancedMesh;
    const lens = group.children[1] as InstancedMesh;
    const m = new Matrix4(),
      n = new Matrix4();
    const scale = new Vector3(),
      lp = new Vector3(),
      hp = new Vector3(),
      previous = new Color();
    let nearWidth = 0;
    for (const distance of [30, 4600]) {
      update(
        [true, true, false, false],
        new Vector3(0, 100, id === "09" ? distance : -distance - 2000),
        360,
      );
      housing.getMatrixAt(0, m);
      lens.getMatrixAt(0, n);
      scale.setFromMatrixScale(m);
      lp.setFromMatrixPosition(n);
      hp.setFromMatrixPosition(m);
      assert.ok(Math.abs(lp.z - hp.z) > 0.25 * scale.z);
      assert.equal(Math.sign(lp.z - hp.z), id === "09" ? 1 : -1);
      housing.geometry.computeBoundingBox();
      lens.geometry.computeBoundingBox();
      assert.ok(
        lens.geometry.boundingBox!.max.x < housing.geometry.boundingBox!.max.x,
      );
      lens.getColorAt(0, previous);
      assert.equal(previous.getHex(), 0xffffff);
      lens.getColorAt(3, previous);
      assert.equal(previous.getHex(), 0xff261a);
      if (!nearWidth) nearWidth = scale.x;
      else assert.ok(scale.x > nearWidth);
    }
    assert.equal(group.visible, true);
    update(null, new Vector3(), 360);
    assert.equal(group.visible, false);
  });
}
