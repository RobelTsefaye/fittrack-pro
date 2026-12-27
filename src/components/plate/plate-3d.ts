import type * as T from "three";

type Three = typeof T;

/** Plate dimensions in scene units (radius 1 = 450 mm bumper plate). */
export const PLATE_WIDTH = 0.27;
export const PLATE_GAP = 0.012;
const HUB = 0.235;

type Pt = [number, number];

/** Rounds the corners of a lathe profile and pins the flats, so faces shade flat and edges catch light. */
function roundProfile(THREE: Three, pts: Array<[number, number, number]>): T.Vector2[] {
  const out: T.Vector2[] = [];
  pts.forEach(([x, y, r], i) => {
    const prev = pts[i - 1];
    const next = pts[i + 1];
    if (!prev || !next || r === 0) {
      out.push(new THREE.Vector2(x, y));
      return;
    }
    const toward = (q: [number, number, number], d: number): Pt => {
      const l = Math.hypot(q[0] - x, q[1] - y) || 1;
      return [x + ((q[0] - x) / l) * d, y + ((q[1] - y) / l) * d];
    };
    const a0 = toward(prev, r * 1.25);
    const a = toward(prev, r);
    const b = toward(next, r);
    const b0 = toward(next, r * 1.25);
    out.push(new THREE.Vector2(...a0));
    for (let k = 0; k <= 5; k++) {
      const u = k / 5;
      const v = 1 - u;
      out.push(
        new THREE.Vector2(
          v * v * a[0] + 2 * v * u * x + u * u * b[0],
          v * v * a[1] + 2 * v * u * y + u * u * b[1],
        ),
      );
    }
    out.push(new THREE.Vector2(...b0));
  });
  return out;
}

/** The raised lettering on a plate's face, drawn once per label on a canvas. */
function faceTexture(THREE: Three, label: string, ink: string, family: string): T.CanvasTexture {
  const S = 1024;
  const c = document.createElement("canvas");
  c.width = c.height = S;
  const g = c.getContext("2d")!;
  g.translate(S / 2, S / 2);
  g.fillStyle = ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  const arc = (text: string, radius: number, size: number, centre: number, spacing: number) => {
    g.font = `800 ${size}px ${family}`;
    const widths = [...text].map((ch) => g.measureText(ch).width + spacing);
    const total = widths.reduce((a, b) => a + b, 0) / radius;
    let a = centre - total / 2;
    [...text].forEach((ch, i) => {
      const half = widths[i]! / radius / 2;
      a += half;
      g.save();
      g.rotate(a);
      g.translate(0, -radius);
      g.fillText(ch, 0, 0);
      g.restore();
      a += half;
    });
  };
  const R = S / 2;
  arc("FITTRACK", R * 0.69, 126, 0, 12);
  // The label reads upright at the foot of the plate (real plates turn it over).
  g.font = `800 142px ${family}`;
  g.fillText(label, 0, R * 0.745);
  // Two tally marks left and right, like the weight class marks on a real plate.
  for (const side of [-1, 1]) {
    g.save();
    g.rotate((side * Math.PI) / 2);
    g.fillRect(-8, -R * 0.76, 16, R * 0.13);
    g.restore();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  return tex;
}

/** The page's display face, so the lettering on the plates matches the interface. */
function displayFamily(): string {
  const v = getComputedStyle(document.documentElement).getPropertyValue("--font-mona").trim();
  return v || "system-ui, sans-serif";
}

export type PlateKit = {
  plate(hue: string, label: string): T.Group;
  bar(): T.Group;
  collar(): T.Group;
  dispose(): void;
};

/** Builds plates, bar and collar that share geometry and steel; `dispose` frees all of it. */
export function createPlateKit(THREE: Three): PlateKit {
  const family = displayFamily();
  const trash: Array<{ dispose(): void }> = [];
  const keep = <X extends { dispose(): void }>(x: X): X => {
    trash.push(x);
    return x;
  };

  const w = PLATE_WIDTH / 2;
  const body = keep(
    new THREE.LatheGeometry(
      roundProfile(THREE, [
        [HUB, -w * 0.72, 0],
        [0.43, -w * 0.72, 0.013],
        [0.47, -w * 0.5, 0.013],
        [0.84, -w * 0.5, 0.03],
        [0.88, -w, 0.03],
        [1, -w, 0.055],
        [1, w, 0.055],
        [0.88, w, 0.03],
        [0.84, w * 0.5, 0.03],
        [0.47, w * 0.5, 0.013],
        [0.43, w * 0.72, 0.013],
        [HUB, w * 0.72, 0],
      ]),
      112,
    ),
  );
  body.rotateZ(-Math.PI / 2);
  const hub = keep(
    new THREE.LatheGeometry(
      roundProfile(THREE, [
        [0.115, -w * 0.86, 0],
        [HUB, -w * 0.86, 0.012],
        [HUB + 0.004, 0, 0],
        [HUB, w * 0.86, 0.012],
        [0.2, w * 0.86, 0.008],
        [0.19, w * 0.74, 0.008],
        [0.115, w * 0.74, 0],
      ]),
      72,
    ),
  );
  hub.rotateZ(-Math.PI / 2);
  // Kept clear of both rounded edges, where it would cut into the plate.
  const face = keep(new THREE.RingGeometry(0.5, 0.8, 96, 1));
  face.rotateY(Math.PI / 2);

  const steel = keep(
    new THREE.MeshStandardMaterial({ color: 0xd5d9df, metalness: 1, roughness: 0.24 }),
  );
  const darkSteel = keep(
    new THREE.MeshStandardMaterial({ color: 0x8d939c, metalness: 1, roughness: 0.36 }),
  );
  const rubber = new Map<string, T.MeshPhysicalMaterial>();
  const letters = new Map<string, T.MeshStandardMaterial>();

  return {
    plate(hue, label) {
      let mat = rubber.get(hue);
      if (!mat) {
        mat = keep(
          new THREE.MeshPhysicalMaterial({
            color: hue,
            roughness: 0.58,
            metalness: 0,
            clearcoat: 0.16,
            clearcoatRoughness: 0.38,
            envMapIntensity: 0.62,
          }),
        );
        rubber.set(hue, mat);
      }
      const lum = new THREE.Color(hue).getHSL({ h: 0, s: 0, l: 0 });
      const ink = lum.h > 0.55 && lum.h < 0.75 ? "#ffffff" : "#0b0c0f";
      const key = `${ink}:${label}`;
      let print = letters.get(key);
      if (!print) {
        print = keep(
          new THREE.MeshStandardMaterial({
            map: keep(faceTexture(THREE, label, ink, family)),
            transparent: true,
            roughness: 0.6,
            polygonOffset: true,
            polygonOffsetFactor: -2,
          }),
        );
        letters.set(key, print);
      }
      const g = new THREE.Group();
      const rim = new THREE.Mesh(body, mat);
      const centre = new THREE.Mesh(hub, steel);
      const text = new THREE.Mesh(face, print);
      text.position.x = w * 0.5 + 0.002;
      rim.castShadow = rim.receiveShadow = true;
      centre.receiveShadow = true;
      g.add(rim, centre, text);
      return g;
    },
    bar() {
      const g = new THREE.Group();
      const add = (r: number, len: number, x: number, m: T.Material) => {
        const geo = keep(
          new THREE.LatheGeometry(
            roundProfile(THREE, [
              [0, -len / 2, 0],
              [r, -len / 2, Math.min(0.02, r / 3)],
              [r, len / 2, Math.min(0.02, r / 3)],
              [0, len / 2, 0],
            ]),
            56,
          ),
        );
        geo.rotateZ(-Math.PI / 2);
        const mesh = new THREE.Mesh(geo, m);
        mesh.position.x = x;
        mesh.castShadow = mesh.receiveShadow = true;
        g.add(mesh);
      };
      add(0.062, 7, -3.62, darkSteel); // shaft
      add(0.175, 0.11, -0.07, steel); // shoulder
      add(0.112, 2.75, 1.36, steel); // sleeve
      return g;
    },
    collar() {
      const g = new THREE.Group();
      const geo = keep(
        new THREE.LatheGeometry(
          roundProfile(THREE, [
            [0.114, -0.085, 0],
            [0.2, -0.085, 0.02],
            [0.2, 0.085, 0.02],
            [0.114, 0.085, 0],
          ]),
          56,
        ),
      );
      geo.rotateZ(-Math.PI / 2);
      const ring = new THREE.Mesh(geo, darkSteel);
      ring.castShadow = true;
      g.add(ring);
      return g;
    },
    dispose() {
      trash.forEach((x) => x.dispose());
    },
  };
}

/**
 * A small photo studio (soft boxes on a dark room), baked into an environment map:
 * this is what the steel and the clear coat reflect.
 */
export function studioEnvironment(THREE: Three, renderer: T.WebGLRenderer): T.WebGLRenderTarget {
  const room = new THREE.Scene();
  room.background = new THREE.Color(0x23262c);
  const box = new THREE.PlaneGeometry(1, 1);
  const mats: T.Material[] = [];
  const panel = (w: number, h: number, pos: [number, number, number], power: number) => {
    const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
    m.color.setScalar(power);
    mats.push(m);
    const p = new THREE.Mesh(box, m);
    p.scale.set(w, h, 1);
    p.position.set(...pos);
    p.lookAt(0, 0, 0);
    room.add(p);
  };
  panel(9, 3, [0, 7, 1.5], 7);
  panel(2, 8, [7.5, 1, 3], 4.5);
  panel(1.2, 8, [-7, 0, 4.5], 5);
  panel(8, 1.6, [0, -6, 4], 0.9);
  panel(5, 5, [2, 2, 9], 1.1);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const target = pmrem.fromScene(room, 0.025);
  pmrem.dispose();
  box.dispose();
  mats.forEach((m) => m.dispose());
  return target;
}
