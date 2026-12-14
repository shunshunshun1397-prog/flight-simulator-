import * as T from "three";
import { cockpitEye, cockpitModel } from "./cockpit";
import type { ViewMode } from "./view-settings";
import { airport as r } from "./config";
import { projectPitchMark, projectVelocity } from "./instruments";
import { papiPositions, papiSignal, type Runway } from "./navigation";
import { aircraft } from "./model";
import type { Flight } from "./physics";
function texture(
  w: number,
  h: number,
  paint: (c: CanvasRenderingContext2D) => void,
) {
  const el = document.createElement("canvas");
  el.width = w;
  el.height = h;
  paint(el.getContext("2d")!);
  const map = new T.CanvasTexture(el);
  map.colorSpace = T.SRGBColorSpace;
  map.anisotropy = 8;
  return map;
}
export function scene(playfield: HTMLElement) {
  const renderer = new T.WebGLRenderer({ antialias: true });
  playfield.prepend(renderer.domElement);
  renderer.domElement.setAttribute("aria-hidden", "true");
  const world = new T.Scene(),
    cam = new T.PerspectiveCamera(54, 1, 0.15, 35000),
    plane = aircraft();
  const cockpit = cockpitModel();
  world.add(cockpit);
  const pitchScale = playfield.querySelector<HTMLElement>("#pitch-scale")!;
  const rungs = Array.from({ length: 19 }, (_, i) => {
    const angle = (i - 9) * 5;
    const node = document.createElement("div");
    node.dataset.pitch = String(angle);
    if (angle !== 0) {
      for (const side of ["left", "right"]) {
        const arm = document.createElement("span");
        arm.className = "pitch-arm " + side;
        const text = document.createElement("b");
        text.textContent = String(Math.abs(angle));
        arm.append(text);
        node.append(arm);
      }
    } else {
      node.setAttribute("aria-label", "水平線");
    }
    pitchScale.append(node);
    return { node, angle };
  });
  const sun = new T.DirectionalLight(0xffefd5, 2.25);
  sun.position.set(-5, 9, 4);
  world.add(plane, sun, new T.HemisphereLight(0xf5faff, 0xb5ac99, 1.65));
  world.fog = new T.FogExp2(0xd3e4e4, 0.000106);
  const sky = new T.Mesh(
    new T.SphereGeometry(26000, 48, 32),
    new T.ShaderMaterial({
      side: T.BackSide,
      vertexShader:
        "varying vec3 d;void main(){d=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}",
      fragmentShader: `varying vec3 d; void main(){
 vec3 v=normalize(d);float h=max(v.y,0.);
 vec3 c=mix(vec3(.87,.93,.94),vec3(.23,.59,.88),pow(min(1.,h*1.9),.68));
 float glow=max(0.,dot(v,normalize(vec3(-.55,.23,-1.))));
 c+=vec3(.32,.21,.09)*pow(glow,14.)+.4*pow(glow,600.);
 gl_FragColor=vec4(c,1.);}`,
    }),
  );
  world.add(sky);
  function ground(
    x: number,
    z: number,
    w: number,
    d: number,
    y: number,
    color: number,
    map?: T.Texture,
  ) {
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, d),
      new T.MeshBasicMaterial({ color, map: map ?? null }),
    );
    mesh.rotation.x = -Math.PI / 2;
    mesh.position.set(x, y + r.elevation, z);
    world.add(mesh);
    return mesh;
  }
  const grass = texture(1024, 1024, (c) => {
    c.fillStyle = "#91a560";
    c.fillRect(0, 0, 1024, 1024);
    for (let i = 0; i < 30000; i++) {
      c.fillStyle = Math.random() < 0.5 ? "#26391912" : "#ffe89819";
      c.fillRect(
        Math.random() * 1024,
        Math.random() * 1024,
        Math.random() * 9,
        2,
      );
    }
  });
  grass.wrapS = grass.wrapT = T.RepeatWrapping;
  grass.repeat.set(220, 220);
  const land = ground(0, 0, 60000, 60000, -0.055, 0xffffff, grass);
  sky.renderOrder = -10;
  sky.material.depthWrite = false;
  land.renderOrder = -9;
  land.material.depthWrite = false;
  // Distant layered silhouettes
  for (let k = 0; k < 2; k++) {
    const verts = [],
      colors = [];
    for (let i = 0; i <= 256; i++) {
      const t = (i * Math.PI) / 128,
        dist = 7200 + 3800 * k,
        h =
          dist *
          (0.026 +
            0.025 * k +
            0.018 * Math.sin(t * 9 + k) +
            0.012 * Math.cos(17 * t) +
            Math.random() * 0.014);
      for (const y of [-200, h]) {
        verts.push(dist * Math.sin(t), y, dist * Math.cos(t));
        colors.push(...new T.Color(y < 0 ? 0x738d80 : 0x587d91).toArray());
      }
    }
    const geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(verts, 3));
    geo.setAttribute("color", new T.Float32BufferAttribute(colors, 3));
    const indices = [];
    for (let i = 0; i < 512; i++) indices.push(i, i + 1, i + 2);
    geo.setIndex(indices);
    world.add(
      new T.Mesh(
        geo,
        new T.MeshBasicMaterial({ vertexColors: true, side: T.DoubleSide }),
      ),
    );
  }
  for (const z of [-80, -650, -1350, -1920]) {
    ground(90, z, 160, 20, -0.026, 0x737873);
    ground(90, z, 160, 0.35, -0.022, 0xffcb59);
  }
  ground(160, -1000, 20, 1860, -0.018, 0x727676);
  ground(160, -1000, 0.36, 1860, -0.016, 0xffcf55);
  const asphalt = texture(512, 4096, (c) => {
    c.fillStyle = "#50575e";
    c.fillRect(0, 0, 512, 4096);
    for (let i = 0; i < 120000; i++) {
      c.fillStyle = "#131f2c13";
      c.fillRect(Math.random() * 512, Math.random() * 4096, 3, 2);
    }
    c.fillStyle = "#fffef4";
    for (let i = 0; i < 2; i++) {
      c.save();
      if (i) {
        c.translate(512, 4096);
        c.rotate(Math.PI);
      }
      c.scale(512 / r.width, 4096 / r.length);
      c.translate(r.width / 2, 0);
      for (const s of [-1, 1]) {
        c.fillRect(s * 21.5 - 0.23, 0, 0.46, 1000);
        for (let j = 0; j < 6; j++)
          c.fillRect(s * (2 + j * 3) - 0.9, 6, 30 / 16, 30);
        for (let j = 1; j <= 5; j++) c.fillRect(s * 11 - 1.5, j * 150, 3, 23);
        c.fillRect(s * 11 - 3, 300, 6, 45);
      }
      c.scale(0.25, 1);
      c.font = "bold 36px sans-serif";
      c.textAlign = "center";
      c.fillText(i ? "09" : "27", 0, 80);
      c.restore();
    }
    for (let d = 100; d < 1910; d += 60) c.fillRect(251, d * 2.048, 10, 62);
  });
  const strip = ground(
    0,
    -r.length / 2,
    r.width,
    r.length,
    0,
    0xffffff,
    asphalt,
  );
  strip.renderOrder = -1;
  for (const s of [-1, 1]) ground(s * 21.6, -1000, 0.48, 2000, 0.009, 0xfffef1);
  const shade = ground(
    0,
    0,
    11,
    7,
    0.02,
    0x142337,
    texture(256, 256, (c) => {
      c.filter = "blur(6px)";
      c.fillRect(4, 41, 248, 58);
      c.fillRect(110, 4, 36, 230);
      c.fillRect(86, 198, 84, 32);
    }),
  );
  shade.material.transparent = true;
  const follow = new T.Quaternion();
  const locator = new T.Sprite(
    new T.SpriteMaterial({
      map: texture(256, 128, (c) => {
        c.fillStyle = "#132335dd";
        c.fillRect(16, 4, 224, 74);
        c.fillStyle = "#ffda55";
        c.font = "bold 42px Arial";
        c.textAlign = "center";
        c.fillText("09 / 27", 128, 58);
        c.beginPath();
        c.moveTo(105, 86);
        c.lineTo(151, 86);
        c.lineTo(128, 115);
        c.fill();
      }),
      fog: false,
      depthTest: false,
    }),
  );
  locator.renderOrder = 5;
  world.add(locator);
  const fpv = playfield.querySelector<HTMLElement>("#fpv")!;
  const papi = (["09", "27"] as const).map((id) => ({
    id,
    points: new T.Points(
      new T.BufferGeometry()
        .setFromPoints(
          papiPositions(id).map((p) => new T.Vector3(p.x, p.y, p.z)),
        )
        .setAttribute(
          "color",
          new T.Float32BufferAttribute(new Float32Array(12), 3),
        ),
      new T.PointsMaterial({
        size: 3,
        sizeAttenuation: false,
        vertexColors: true,
        fog: false,
      }),
    ),
  }));
  for (const { points } of papi) world.add(points);
  let runway: Runway = "09",
    showFpv = true,
    showLadder = true;
  let mode: ViewMode = "CHASE",
    reset = true,
    renderHeight = 1,
    renderWidth = 1;
  return {
    resize(width: number, height: number, pixelRatio: number) {
      renderHeight = height;
      renderWidth = width;
      cam.aspect = width / height;
      cam.updateProjectionMatrix();
      // CSS owns the display size. The DPR affects only the drawing buffer.
      renderer.setDrawingBufferSize(width, height, pixelRatio);
    },
    eye: cam.position,
    setInstruments(id: Runway, fpvEnabled: boolean, ladderEnabled: boolean) {
      runway = id;
      showFpv = fpvEnabled;
      showLadder = ladderEnabled;
    },
    setView(next: ViewMode) {
      if (mode !== next) {
        mode = next;
        reset = true;
      }
    },
    reset() {
      reset = true;
    },
    draw(f: Flight, dt: number) {
      plane.position.copy(f.pos);
      plane.quaternion.copy(f.attitude);
      const chase = mode === "CHASE";
      plane.visible = chase;
      cockpit.visible = mode === "COCKPIT";
      if (cockpit.visible) {
        cockpit.position.copy(f.pos);
        cockpit.quaternion.copy(f.attitude);
      }
      const near = cockpit.visible ? 0.08 : 0.15;
      if (cam.near !== near) {
        cam.near = near;
        cam.updateProjectionMatrix();
      }
      shade.position.x = f.pos.x;
      shade.position.z = f.pos.z;
      shade.rotation.order = "YXZ";
      shade.rotation.y = new T.Euler().setFromQuaternion(f.attitude, "YXZ").y;
      shade.material.opacity = 0.48 * Math.exp(-f.pos.y / 10);
      if (chase) {
        cam.quaternion.copy(
          follow.slerp(f.attitude, reset ? 1 : 1 - Math.exp(-dt * 6)),
        );
        cam.position
          .set(0, 3.75, 15)
          .applyQuaternion(cam.quaternion)
          .add(f.pos);
      } else {
        cam.quaternion.copy(f.attitude);
        if (cockpit.visible) cam.position.copy(cockpitEye);
        else cam.position.set(0, 0.53, -0.35);
        cam.position.applyQuaternion(f.attitude).add(f.pos);
      }
      reset = false;
      sky.position.copy(cam.position);
      land.position.x =
        (Math.round(cam.position.x / (60000 / 220)) * 60000) / 220;
      land.position.z =
        (Math.round(cam.position.z / (60000 / 220)) * 60000) / 220;
      const distance = cam.position.distanceTo(new T.Vector3(0, 0, -1000));
      locator.visible = distance > 2600;
      const size = (distance * 65) / renderHeight;
      locator.scale.set(size, size / 2, 1);
      locator.position.set(0, size * 0.36, -1000);
      if (chase) cam.rotateX(-0.068);
      cam.updateMatrixWorld();
      if (showLadder) {
        const heading = f.angles.heading - r.heading;
        const cameraPitch =
          (Math.asin(-cam.matrixWorld.elements[9]) * 180) / Math.PI;
        for (const { node, angle } of rungs) {
          if (Math.abs(angle - cameraPitch) > 37) {
            node.hidden = true;
            continue;
          }
          const half = angle === 0 ? 12 : 6.5;
          const left = projectPitchMark(cam, heading, angle, -half),
            right = projectPitchMark(cam, heading, angle, half);
          node.hidden = !left || !right;
          if (!left || !right) continue;
          const dx = ((right.x - left.x) * renderWidth) / 100,
            dy = ((right.y - left.y) * renderHeight) / 100;
          node.style.left = left.x.toFixed(2) + "%";
          node.style.top = left.y.toFixed(2) + "%";
          node.style.width = Math.hypot(dx, dy).toFixed(1) + "px";
          node.style.transform = `rotate(${Math.atan2(dy, dx)}rad)`;
        }
      }
      const marker = showFpv ? projectVelocity(f.vel, cam) : null;
      fpv.hidden = !marker;
      if (marker) {
        fpv.style.left = marker.x.toFixed(2) + "%";
        fpv.style.top = marker.y.toFixed(2) + "%";
      }
      for (const { id, points } of papi) {
        const lamps = id === runway ? papiSignal(cam.position, id) : null;
        points.visible = !!lamps;
        if (!lamps) continue;
        const colors = points.geometry.attributes.color;
        for (const [i, white] of lamps.entries())
          colors.setXYZ(i, 1, white ? 1 : 0.035, white ? 1 : 0.02);
        colors.needsUpdate = true;
      }
      renderer.render(world, cam);
    },
  };
}
