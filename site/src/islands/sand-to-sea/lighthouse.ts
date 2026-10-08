// Sand to sea island: the Far de Formentor (Emili Pou, lit 30 April 1863), modelled from two sources only:
//  - OpenStreetMap: the keeper's house footprint (way 247384225: 20.0 m across its south-west face, 20.8 m deep,
//    its walls on bearings 48 and 138 degrees, which is the slab's own axes within 3 degrees), the small white
//    annex (way 474019775) and the light's character (node 274070169, seamark tags from the light list, E 0296:
//    Fl(4) W 20 s, focal plane 210 m, range 21 nautical miles);
//  - Jack's own photographs from the hill (the long exposure and the tripod frame), measured against that 20.0 m
//    face: the house 5.3 m to its cornice, the tower 6.0 m across at the roof and 11.2 m from roof to gallery, the
//    drum, lantern and cupola above it, the lamp's centre 21.8 m over the terrace (the published tower is 22 m).
// Local frame: origin at the tower's foot on the terrace, y up, +x north-east (bearing 45) and +z south-east (135),
// so the house's front (door, stair, balustrade) faces -x, towards the hill he stood on.
import * as THREE from 'three/webgpu';
import { color, float, fract, mix, positionLocal, smoothstep, step, uniform, vec3 } from 'three/tsl';

/** The light's character from the seamark tags: four flashes of 0.2 s in a 20 s period. */
export const FORMENTOR_LIGHT = {
  period: 20,
  /** seconds from the period's start at which each flash begins: 0.2+(3.1), 0.2+(3.1), 0.2+(3.1), 0.2+(9.9) */
  flashes: [0, 3.3, 6.6, 9.9],
  flash: 0.2,
  focalPlaneM: 210,
  rangeNm: 21,
  source: 'OpenStreetMap node 274070169 (seamark:light:1:*; light list reference E 0296), ODbL',
};

export const LIGHTHOUSE = {
  house: { front: 20.0, deep: 20.8, height: 5.3 },
  tower: { baseRadius: 3.0, topRadius: 2.75, roofToGallery: 11.2 },
  gallery: { radius: 3.55, thickness: 0.45 },
  drum: { radius: 2.5, height: 3.5 },
  lantern: { radius: 2.0, height: 2.7 },
  cupola: { height: 1.7 },
  lampHeight: 21.8, // above the terrace
  // the white substation left of the house in his frames (OSM way 474019775, 18 m west and 5 m north of the tower)
  annex: { x: -9.2, z: -16.3, w: 3.0, d: 2.2, height: 7.2 },
};

function ashlar() {
  // pale buff limestone in courses about 0.45 m high, the joints only a shade darker: it must read as stone at the
  // seam and as one pale block from across the slab
  const m = new THREE.MeshStandardNodeMaterial();
  const course = fract(positionLocal.y.div(0.45));
  const joint = smoothstep(0.0, 0.07, course).mul(smoothstep(1.0, 0.93, course));
  const brick = fract(positionLocal.z.add(positionLocal.x).div(0.9).add(step(0.5, fract(positionLocal.y.div(0.9))).mul(0.5)));
  const vjoint = smoothstep(0.0, 0.04, brick).mul(smoothstep(1.0, 0.96, brick));
  m.colorNode = mix(color(0xb3aa98), color(0xcfc6b2), joint.mul(vjoint));
  m.roughness = 0.9;
  return m;
}

/** `footDepth`: how far the terrace's masonry goes down to meet the ground under it, metres. */
export function createLighthouse(footDepth = 3) {
  const L = LIGHTHOUSE;
  const g = new THREE.Group();
  const white = new THREE.MeshStandardNodeMaterial({ color: 0xf1efe8, roughness: 0.82 });
  const stone = ashlar();
  const green = new THREE.MeshStandardNodeMaterial({ color: 0x1f4a3c, roughness: 0.7 });
  const dark = new THREE.MeshStandardNodeMaterial({ color: 0x2a2d2e, roughness: 0.6, metalness: 0.3 });
  const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = mesh.receiveShadow = true;
    g.add(mesh);
    return mesh;
  };

  // the terrace the house stands on, its balustrade and the stair down the front
  const tw = L.house.front + 9, td = L.house.deep + 9;
  add(new THREE.BoxGeometry(td, footDepth, tw), stone, 0, -footDepth / 2, 0);
  const rail = (len: number, x: number, z: number, alongZ: boolean) => {
    add(new THREE.BoxGeometry(alongZ ? 0.28 : len, 0.14, alongZ ? len : 0.28), white, x, 0.98, z);
    add(new THREE.BoxGeometry(alongZ ? 0.24 : len, 0.16, alongZ ? len : 0.24), white, x, 0.08, z);
    const n = Math.round(len / 0.34);
    const post = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.085, 0.78, 6), white, n);
    const mtx = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const t = ((i + 0.5) / n - 0.5) * len;
      mtx.makeTranslation(alongZ ? x : x + t, 0.53, alongZ ? z + t : z);
      post.setMatrixAt(i, mtx);
    }
    post.castShadow = true;
    g.add(post);
  };
  const fx = -td / 2 + 0.2; // the front edge of the terrace
  const stairHalf = 2.2;
  rail(tw / 2 - stairHalf - 0.2, fx, -(tw / 2 + stairHalf) / 2, true);
  rail(tw / 2 - stairHalf - 0.2, fx, (tw / 2 + stairHalf) / 2, true);
  rail(td - 0.4, 0, -tw / 2 + 0.2, false);
  rail(td - 0.4, 0, tw / 2 - 0.2, false);
  const DROP = 3.3; // the lower terrace is a storey under the upper one
  for (let i = 0; i < 10; i++) add(new THREE.BoxGeometry(0.36, 0.34, stairHalf * 2), stone, fx - 0.18 - i * 0.36, -0.17 - i * (DROP / 10), 0);
  // the lower terrace: wider, running out in front (south-west) and round the sides, with its own balustrade
  const lw = tw + 7, ld = td + 9;
  const lcx = -2.5; // it reaches further forward than back
  // Under the lower terrace the frames show rough rubble walling and then the rock itself, not dressed stone: a
  // battered foot in the rock's own grey, so the terraces grow out of the headland instead of standing on a box.
  const rubble = new THREE.MeshStandardNodeMaterial({ color: 0x8d877b, roughness: 0.95 });
  const lowFoot = Math.max(1, footDepth - DROP) + 6;
  const foot = new THREE.CylinderGeometry(Math.hypot(ld, lw) / 2, Math.hypot(ld, lw) / 2 + lowFoot * 0.55, lowFoot, 4, 1).rotateY(Math.PI / 4);
  foot.scale(ld / Math.max(ld, lw), 1, lw / Math.max(ld, lw));
  add(new THREE.BoxGeometry(ld, 1.2, lw), stone, lcx, -DROP - 0.6, 0);
  add(foot, rubble, lcx, -DROP - 1.2 - lowFoot / 2, 0);
  const lowRail = (len: number, x: number, z: number, alongZ: boolean) => {
    add(new THREE.BoxGeometry(alongZ ? 0.28 : len, 0.14, alongZ ? len : 0.28), white, x, -DROP + 0.98, z);
    add(new THREE.BoxGeometry(alongZ ? 0.24 : len, 0.86, alongZ ? len : 0.24), white, x, -DROP + 0.45, z);
  };
  lowRail(lw - 0.4, lcx - ld / 2 + 0.2, 0, true);
  lowRail(ld - 0.4, lcx, -lw / 2 + 0.2, false);
  lowRail(ld - 0.4, lcx, lw / 2 - 0.2, false);

  // the keeper's house: one storey of ashlar under a cornice, five bays on the front
  const hx = L.house.deep / 2, hz = L.house.front / 2, hh = L.house.height;
  add(new THREE.BoxGeometry(L.house.deep, hh, L.house.front), stone, 0, hh / 2, 0);
  add(new THREE.BoxGeometry(L.house.deep + 0.5, 0.32, L.house.front + 0.5), stone, 0, hh - 0.75, 0); // cornice
  add(new THREE.BoxGeometry(L.house.deep + 0.2, 0.7, L.house.front + 0.2), stone, 0, hh - 0.2, 0); // parapet
  for (const bay of [-2, -1, 1, 2]) {
    add(new THREE.BoxGeometry(0.12, 2.0, 1.15), green, -hx - 0.03, 1.95, bay * (L.house.front / 5.6));
    add(new THREE.BoxGeometry(0.2, 0.16, 1.5), stone, -hx - 0.06, 0.88, bay * (L.house.front / 5.6)); // sill
  }
  add(new THREE.BoxGeometry(0.12, 2.9, 1.5), new THREE.MeshStandardNodeMaterial({ color: 0xb8c4c6, roughness: 0.6 }), -hx - 0.03, 1.45, 0);
  // the same bays on the two sides, so the house is not blank from the orbit
  for (const side of [-1, 1]) for (const bay of [-1.5, -0.5, 0.5, 1.5]) {
    add(new THREE.BoxGeometry(1.15, 2.0, 0.12), green, bay * (L.house.deep / 4.6), 1.95, side * (hz + 0.03));
  }
  // solar panels on the roof, as in his frames
  for (const z of [1.6, 4.4]) {
    const p = add(new THREE.BoxGeometry(2.2, 0.08, 2.4), dark, 2.6, hh + 0.75, z);
    p.rotation.z = 0.5;
  }

  // the tower: white, a slight batter, rising through the house's roof
  const T = L.tower;
  const towerTop = hh + T.roofToGallery;
  add(new THREE.CylinderGeometry(T.topRadius, T.baseRadius, towerTop, 48, 1), white, 0, towerTop / 2, 0);
  add(new THREE.CylinderGeometry(T.topRadius + 0.22, T.topRadius + 0.05, 0.5, 48), white, 0, towerTop - 0.25, 0); // neck moulding
  add(new THREE.CylinderGeometry(L.gallery.radius, L.gallery.radius - 0.35, L.gallery.thickness, 48), white, 0, towerTop + L.gallery.thickness / 2, 0);
  const gy = towerTop + L.gallery.thickness;
  add(new THREE.TorusGeometry(L.gallery.radius - 0.08, 0.035, 6, 64).rotateX(Math.PI / 2), dark, 0, gy + 1.0, 0);
  add(new THREE.TorusGeometry(L.gallery.radius - 0.08, 0.025, 6, 64).rotateX(Math.PI / 2), dark, 0, gy + 0.52, 0);
  const stan = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.03, 0.03, 1.0, 5), dark, 24);
  const m4 = new THREE.Matrix4();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    m4.makeTranslation(Math.cos(a) * (L.gallery.radius - 0.08), gy + 0.5, Math.sin(a) * (L.gallery.radius - 0.08));
    stan.setMatrixAt(i, m4);
  }
  g.add(stan);
  add(new THREE.CylinderGeometry(L.drum.radius, L.drum.radius, L.drum.height, 40), white, 0, gy + L.drum.height / 2, 0);
  add(new THREE.CylinderGeometry(L.drum.radius + 0.25, L.drum.radius + 0.1, 0.3, 40), white, 0, gy + L.drum.height - 0.15, 0);

  // the lantern: glazing bars round the lamp, a cupola and its vane. The glass is the lamp's own glow, driven by
  // `lamp` (0 by day, 1 at the top of a flash); the turning beam is the island's to add at the seam.
  const ly = gy + L.drum.height;
  const lamp = uniform(0);
  const glass = new THREE.MeshStandardNodeMaterial({ roughness: 0.15, metalness: 0.0 });
  glass.colorNode = mix(color(0x9fb4b8), color(0xfff1c8), lamp);
  glass.emissiveNode = vec3(1.0, 0.86, 0.55).mul(lamp).mul(float(14));
  add(new THREE.CylinderGeometry(L.lantern.radius, L.lantern.radius, L.lantern.height, 16, 1, true), glass, 0, ly + L.lantern.height / 2, 0);
  const bars = new THREE.InstancedMesh(new THREE.BoxGeometry(0.07, L.lantern.height, 0.07), dark, 16);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    m4.makeTranslation(Math.cos(a) * L.lantern.radius, ly + L.lantern.height / 2, Math.sin(a) * L.lantern.radius);
    bars.setMatrixAt(i, m4);
  }
  g.add(bars);
  const cy = ly + L.lantern.height;
  add(new THREE.CylinderGeometry(L.lantern.radius + 0.18, L.lantern.radius + 0.18, 0.18, 32), dark, 0, cy + 0.09, 0);
  add(new THREE.SphereGeometry(L.lantern.radius + 0.05, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, L.cupola.height / (L.lantern.radius + 0.05), 1), white, 0, cy + 0.18, 0);
  add(new THREE.SphereGeometry(0.22, 12, 8), dark, 0, cy + 0.18 + L.cupola.height + 0.15, 0);
  add(new THREE.CylinderGeometry(0.025, 0.025, 1.3, 5), dark, 0, cy + 0.18 + L.cupola.height + 0.9, 0);

  // the white annex beside the house
  const A = L.annex;
  add(new THREE.BoxGeometry(A.w, A.height, A.d), white, A.x, A.height / 2 - 0.4, A.z);
  add(new THREE.ConeGeometry(Math.hypot(A.w, A.d) / 2, 0.6, 4).rotateY(Math.PI / 4), white, A.x, A.height - 0.1, A.z);

  return Object.assign(g, { lamp, lampHeight: L.lampHeight, light: FORMENTOR_LIGHT });
}
