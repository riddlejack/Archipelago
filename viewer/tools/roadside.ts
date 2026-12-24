// A few streets of no particular town, on a plain floor under the real sky, dressed as any country dresses its own: opens in
// seconds, where a whole world takes minutes. Served by `PHOTOCOPY_FS=1 npx vite`, never built:
//   /tools/roadside.html?world=/@fs/some/world/&looks=/@fs/looks.json
// `looks` holds asdict(road_tables.look(cc, rc)) by "US-CA" and the like, and may hold asdict(traffic_tables.traffic(..)) as `_traffic`.
// A script then calls bench.open('JP', 'town' | 'open', hour) and bench.shot(pose, w, h).
import * as THREE from 'three/webgpu';
import { pass, renderOutput, uniform, vec4 } from '../src/nodes';
import { film } from '../src/tone';
import { Sky } from '../src/sky';
import { sun, moon } from '../src/astro';
import { Source, type WorldDoc } from '../src/load';
import { ASPHALT, PAVING, Roads, along, type Built, type Ground, type Road } from '../src/roads';
import { Furniture } from '../src/furniture';
import type { Walks } from '../src/walks';

const q = new URLSearchParams(location.search), renderer = new THREE.WebGPURenderer({ canvas: document.getElementById('view') as HTMLCanvasElement, antialias: true, forceWebGL: true, reversedDepthBuffer: true } as never);
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(50, 1.6, 0.05, 20000), exposure = uniform(new THREE.Vector3(1, 1, 1));
const flat = (p: number[]): number[] => { const o: number[] = []; for (let i = 0; i < p.length; i += 2) o.push(p[i], 0, p[i + 1]); return o; };
type S = WorldDoc['streets'][number];
const road = (c: string, w: number, n: string, p: number[], o?: 1 | -1): S => ({ c, w, n, p: flat(p), ...(o ? { o } : {}) });
const NAMES: Record<string, string[]> = { US: ['Valencia Street', 'Liberty Street', '21st Street', 'Guerrero Street', 'Hill Street'], DE: ['Hauptstraße', 'Lindenweg', 'Bergstraße', 'Schulstraße', 'Am Mühlbach'], FR: ['Rue de la République', 'Rue Victor Hugo', 'Avenue des Tilleuls', 'Rue Pasteur', 'Impasse du Moulin'], GB: ['High Street', 'Church Lane', 'Station Road', 'Mill Road', 'Orchard Close'], BR: ['Avenida Brasil', 'Rua Santos Dumont', 'Rua das Flores', 'Rua Tiradentes', 'Rua São João'] };
const PLACE: Record<string, string> = { US: 'Petaluma', DE: 'Lüneburg', FR: 'Saint-Céré', GB: 'Ringwood', JP: '松本', IS: 'Hveragerði', AU: 'Goulburn' }, PLACE2: Record<string, string> = { US: 'Fairfax', DE: 'Uelzen', FR: 'Gramat', GB: 'Lyndhurst', JP: '安曇野', IS: 'Selfoss', AU: 'Marulan' }, PLACE3: Record<string, string> = { US: 'Nicasio', DE: 'Bad Bevensen', FR: 'Autoire', GB: 'Burley', JP: '白馬', IS: 'Laugarvatn', AU: 'Taralga' };
const names = (cc: string): string[] => NAMES[cc] ?? NAMES[cc === 'CA' ? 'US' : cc === 'AT' || cc === 'CH' ? 'DE' : cc === 'IE' || cc === 'AU' || cc === 'NZ' || cc === 'ZA' ? 'GB' : 'BR'];

function plan(kind: string, cc: string): { streets: S[]; lights: [number, number][] } {
  const N = names(cc);
  if (kind === 'open') {
    const p: number[] = [];
    for (let x = -360; x <= 360; x += 6) p.push(x, 36 * Math.sin(x / 38) * Math.exp(-((x / 150) ** 2)));
    return { streets: [road('secondary', 7, N[0], p), road('tertiary', 5.5, N[1], [180, 36 * Math.sin(180 / 38) * Math.exp(-1.44), 200, -120])], lights: [] };
  }
  return { streets: [road('primary', 13, N[0], [-170, 0, 170, 0]), road('residential', 9, N[1], [0, -120, 0, 170]), road('residential', 8, N[2], [90, -120, 90, 170], 1), road('residential', 9, N[3], [-170, 90, 170, 90]), road('tertiary', 8, N[4], [-90, 0, -90, 170])], lights: [[0, 0]] };
}

let base: WorldDoc, looks: Record<string, unknown>, sky: Sky, now: { f: Furniture; group: THREE.Group } | null = null, clock = 40;
const pipeline = new THREE.RenderPipeline(renderer);

async function start(): Promise<void> {
  await renderer.init();
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFShadowMap; renderer.toneMapping = THREE.NoToneMapping;
  const src = new Source(q.get('world')!);
  base = await src.json<WorldDoc>('world.json');
  base.weather = null; base.toward_sun = null; // a fair day
  looks = await (await fetch(q.get('looks')!)).json();
  sky = new Sky(scene, renderer, base);
  await sky.like(null, src, base.sun);
  await sky.dark.load(new Source('/'));
  pipeline.outputColorTransform = false;
  const p = pass(scene, camera, { samples: 0 });
  pipeline.outputNode = renderOutput(vec4(film(p.rgb, exposure, uniform(1)), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
}

async function open(code: string, kind = 'town', hour = 0): Promise<unknown> {
  if (now) scene.remove(now.group);
  const [cc, sub] = code.split('-'), look = looks[code] as WorldDoc['roads'] & { _traffic: WorldDoc['traffic'] }, { streets, lights } = plan(kind, cc), ms = Date.parse(base.time.utc) + hour * 3600e3;
  const doc = { ...base, place: { cc, rc: sub ? code : '', ...(code === 'US-NY' ? { locality: 'Manhattan' } : {}) }, streets, things: lights.map(([x, z]) => ['signal', x, 0, z]), roads: look, traffic: look?._traffic, views: [], decks: [], labels: [{ name: PLACE[cc] ?? 'Santa Rosa', kind: 'town', x: 3200, z: 100 }, { name: PLACE2[cc] ?? 'San Pedro', kind: 'village', x: -5200, z: 0 }, { name: PLACE3[cc] ?? 'El Molino', kind: 'village', x: 400, z: -1900 }], time: { ...base.time, utc: new Date(ms).toISOString() }, rings: [{ ...base.rings[0], cx: 0, cz: 0 }] } as unknown as WorldDoc;
  const half = (x: number, z: number): number => { let best = 99; for (const s of streets) for (let i = 3; i < s.p.length; i += 3) { const ax = s.p[i - 3], az = s.p[i - 1], bx = s.p[i] - ax, bz = s.p[i + 2] - az, t = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / (bx * bx + bz * bz))); best = Math.min(best, Math.hypot(ax + bx * t - x, az + bz * t - z) - s.w / 2); } return best; };
  const town = kind === 'town', built: Built = { solid: (x, z) => town && half(x, z) > 3.6 && half(x, z) < 15, density: () => (town ? 0.2 : 0), shops: () => (town ? 0.3 : 0) };
  const slope = (x: number, z: number): number => { if (town) return 0; const d = Math.max(0, half(x, z) - 1.5), up = z > 36 * Math.sin(x / 38) * Math.exp(-((x / 150) ** 2)); return up ? d * 0.12 : -Math.min(12, d * 0.62); };
  const ground: Ground = { height: (x, z) => slope(x, z) + (town && half(x, z) > 0 ? 0.13 : 0), classAt: (x, z) => (half(x, z) < 0 ? ASPHALT : town ? PAVING : 1) };
  const roads = new Roads(doc, built);
  roads.cuts();
  for (const n of roads.nodes) if (n.arms.length > 2 && Math.abs(n.x) < 1 && Math.abs(n.z) < 1) for (const a of n.arms) roads.addCross(a.road as Road, a.end ? a.road.line.len - a.cut : a.cut);
  if (town) { const r = roads.roads.find((o) => o.name === streets[4].n)!; roads.addCross(r, r.line.len / 2); }
  roads.lay();
  sky.set(sun(base.anchor.lat, base.anchor.lon, ms), moon(base.anchor.lat, base.anchor.lon, ms));
  await sky.ready();
  sky.bake();
  const t0 = performance.now(), f = new Furniture(doc, ground, sky, roads, { walks: [], corners: [] } as unknown as Walks, built);
  for (const _ of f.place()) { /* all of it at once */ }
  const made = performance.now() - t0, group = new THREE.Group();
  group.add(f.group, floor(ground, half, town), ...(town ? [houses(built)] : []));
  scene.add(group);
  now = { f, group };
  return { made: Math.round(made), count: f.count, atlas: Math.round(f.signs.atlas.bytes / 1024) + ' KB', size: f.signs.atlas.size };
}

function floor(g: Ground, half: (x: number, z: number) => number, town: boolean): THREE.Mesh {
  const N = 380, geo = new THREE.PlaneGeometry(380, 380, N, N).rotateX(-Math.PI / 2), P = geo.attributes.position, c = new Float32Array(P.count * 3);
  for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i), h = half(x, z); P.setY(i, g.height(x, z)); c.set(h < 0 ? [0.075, 0.074, 0.072] : town ? [0.27, 0.26, 0.24] : h < 0.8 ? [0.22, 0.19, 0.15] : [0.06, 0.09, 0.03], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(c, 3)); geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardNodeMaterial({ vertexColors: true, roughness: 0.95 }));
  m.receiveShadow = true;
  return m;
}
function houses(b: Built): THREE.InstancedMesh {
  const at: [number, number][] = [];
  for (let x = -184; x < 184; x += 1) for (let z = -130; z < 184; z += 1) if (b.solid(x, z) && !(b.solid(x + 1, z) && b.solid(x - 1, z) && b.solid(x, z + 1) && b.solid(x, z - 1))) at.push([x, z]);
  const m = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 8, 1), new THREE.MeshStandardNodeMaterial({ color: 0xb9ab95, roughness: 0.9 }), at.length), t = new THREE.Matrix4();
  at.forEach(([x, z], i) => m.setMatrixAt(i, t.makeTranslation(x, 4, z)));
  m.castShadow = m.receiveShadow = true;
  return m;
}

/** x, height over the ground, z, bearing, pitch, field of view */
async function shot([x, y, z, yaw, pitch, fov]: number[], w = 1600, h = 1000): Promise<string> {
  renderer.setPixelRatio(2); renderer.setSize(w, h); // drawn at twice the size and shrunk
  camera.position.set(x, y, z); camera.rotation.set((pitch * Math.PI) / 180, (-yaw * Math.PI) / 180, 0, 'YXZ'); camera.fov = fov; camera.aspect = w / h; camera.updateProjectionMatrix(); camera.updateMatrixWorld();
  sky.update(camera);
  now!.f.update(camera, clock, h * 2);
  exposure.value.copy(sky.balance).multiplyScalar(sky.exposure);
  pipeline.render(); pipeline.render();
  const cv = renderer.domElement as HTMLCanvasElement, c = document.createElement('canvas');
  c.width = w; c.height = h; const g = c.getContext('2d')!; g.imageSmoothingQuality = 'high'; g.drawImage(cv, 0, 0, w, h);
  return c.toDataURL('image/jpeg', 0.93);
}
/** Stand `far` metres before a thing, round it by some degrees, and look at it. */
function before(name: string, i: number, far: number, round: number, up: number, fov: number, mid = 0): number[] {
  const lid = ['cover', 'drain'].indexOf(name); // from above, standing over it
  if (lid >= 0) { const c = (now!.f as unknown as { covers: { x: number; y: number; z: number; yaw: number; kind: number }[] }).covers.filter((q2) => q2.kind === lid)[i], a = c.yaw + (round * Math.PI) / 180; return [c.x + Math.sin(a) * far, c.y + up, c.z + Math.cos(a) * far, ((Math.atan2(-Math.sin(a), Math.cos(a)) * 180) / Math.PI + 360) % 360, (-Math.atan2(up, far) * 180) / Math.PI, fov]; }
  const sign = (signsAt() as [string, number[]][]).filter(([k]) => k === name)[i]?.[1], st = (now!.f as unknown as { stocks: Map<string, { at: number[]; prop: { mid: number } }> }).stocks.get(name), at = sign ?? (st && [st.at[i * 4], st.at[i * 4 + 1] + (mid || st.prop.mid), st.at[i * 4 + 2], st.at[i * 4 + 3]]);
  if (!at) throw new Error(`no ${name}`);
  const a = at[3] + (round * Math.PI) / 180, x = at[0] + Math.sin(a) * far, z = at[2] + Math.cos(a) * far, y = at[1] + up;
  return [x, y, z, (Math.atan2(at[0] - x, -(at[2] - z)) * 180) / Math.PI, (Math.atan2(-up, far) * 180) / Math.PI, fov];
}
/** what is drawn of it from here */
const cost = (): unknown => { let draws = 0, tris = 0; now!.f.group.traverse((o) => { const m = o as THREE.Mesh; if (!m.isMesh || !m.visible) return; draws++; const g = m.geometry as THREE.InstancedBufferGeometry; tris += ((g.index?.count ?? 0) / 3) * (g.instanceCount ?? 1); }); return { draws, tris: Math.round(tris) }; };
/** where things of one kind stand, to point a camera at them */
const find = (): unknown => { const out: Record<string, number[][]> = {}, f = now!.f as unknown as { stocks: Map<string, { at: number[] }> }; for (const [k, s] of f.stocks) { out[k] = []; for (let i = 0; i < Math.min(s.at.length, 40); i += 4) out[k].push(s.at.slice(i, i + 4).map((v) => Math.round(v * 100) / 100)); } return out; };
const signsAt = (): unknown => { const rows = (now!.f.signs.plates as unknown as { rows: Map<string, { at: number[]; rect: number[]; size: number[] }> }).rows, boards = (now!.f.signs.atlas as unknown as { boards: Map<string, { spot: { x: number; y: number } }> }).boards, out: [string, number[]][] = []; for (const [k, r] of rows) for (let i = 0; i < r.at.length; i += 4) { const b = [...boards].find(([, v]) => v.spot.x === r.rect[i] && v.spot.y === r.rect[i + 1]); out.push([b?.[0] ?? k, r.at.slice(i, i + 4).map((v) => Math.round(v * 100) / 100)]); } return out; };

(window as unknown as { bench: unknown }).bench = { open, shot, before, cost, find, signsAt, along, tick: (t: number) => { clock = t; }, ready: start().then(() => true) };
