// Taking a place out of the viewer, for programs that cannot run its shaders: Blender, Unity, Godot, Unreal.
//
// Everything stands where a shader puts it and looks the way a shader paints it, so the shaders themselves are asked. Every
// corner of every mesh is drawn as one pixel of a picture of numbers, which gives the shapes as they stand; then every flat
// piece is drawn into its own corner of a sheet, square on, which gives its colour, its bumps and how it shines, without any
// light on it. photocopy/take.py is at the other end: it says which pieces go where, and writes the files.
//
// Runs under ?hold&take, with photocopy/take.py as the server.
import * as THREE from 'three/webgpu';
import { fine } from './cliff-sums';
import { apart } from './joint';
import * as TSL from 'three/tsl';
import type { App } from './app';
import { aim } from './photo';
import { settled } from './aside';
import { sprays } from './plant-sprays';
import { EVEN } from './plant-tuft';
import { GROWN } from './trees';
import { BANK } from './tree-bank';
import type { WaterDoc } from './water';
import { float, int, ivec2, instanceIndex, mrt, normalWorld, positionWorld, strewn, textureLoad, uniform, varying, vec4, whole } from './nodes';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
const { vertexIndex, diffuseColor, roughness, metalness, emissive } = TSL as N;

/** How a mesh is taken: `paint` one colour a corner, for small round things; `sheet` drawn into a picture; `cut` the same, with holes in it; `leaf` cards that show the viewer's own sheet of sprays. */
type Way = 'paint' | 'sheet' | 'cut' | 'leaf' | 'tuft';
type V3 = [number, number, number];
interface Piece { id: number; name: string; way: Way; mesh: THREE.Mesh; geometry: THREE.BufferGeometry; index: Uint32Array; instances: number; plan?: THREE.DataTexture }
interface Plan { pages: { cut: boolean; size: number }[]; pieces: { id: number; pages: number[] }[]; ground: { file: string; cx: number; cz: number; half: number; size: number }[]; sky: number }

const WIDE = 4096;
/** small things with a pattern on them that is finer than their corners */
const PATTERNED = /panel|heater|awning|blind|board|windowUnit|fanUnit/;
const HOLLOW = 0.4; // how much of the dark in the small hollows of rock goes into its colour
const BARK = 6; // metres of trunk in one picture

async function post(path: string, body: BodyInit): Promise<Response> {
  const r = await fetch(`take/${path}`, { method: 'POST', body });
  if (!r.ok) throw new Error(`${path}: ${r.status} ${await r.text()}`);
  return r;
}

export class Taker {
  private readonly pieces: Piece[] = [];
  private readonly flip: boolean;
  private readonly scene = new THREE.Scene();
  private readonly lens = new THREE.PerspectiveCamera(50, 1, 0.1, 1e5);

  constructor(private readonly app: App) {
    this.flip = !!(app.renderer.backend as unknown as { isWebGLBackend?: boolean }).isWebGLBackend;
  }

  /** Stand at a spot and have everything laid out for someone there who may turn any way. */
  private async gather(at: [number, number, number]): Promise<void> {
    const a = this.app, c = this.lens;
    // Looking straight down with a picture wider than wide, whatever is not overhead is in view; and nothing is out of it.
    const F = THREE.Frustum.prototype;
    F.intersectsSphere = F.intersectsBox = F.intersectsObject = F.intersectsSprite = F.containsPoint = () => true;
    c.aspect = 1e7;
    c.position.set(...at);
    c.rotation.set(-Math.PI / 2, 0, 0);
    c.updateProjectionMatrix();
    c.updateMatrixWorld();
    for (let i = 0; i < 4; i++) {
      a.terrain.update(c);
      a.trees.update(c, true);
      a.plants.update(c, true);
      a.rocks.update(c, true);
      a.life.update(c, true);
      a.street.update(c, a.clock);
      a.trimmings.update(c, a.clock);
      a.rooftops.update(c);
      await new Promise((r) => setTimeout(r, 30)); // some shapes are made as they are asked for
    }
  }

  /** The rock faces as one mesh, each at its full measure: what the viewer lays over those near the eye is finer than a file can hold. */
  private rock(): THREE.Object3D | null {
    const tiles = this.app.cliffs.group.children.filter((o) => (o as THREE.Mesh).isMesh) as THREE.Mesh[];
    if (!tiles.length) return null;
    const first = tiles[0].geometry, g = new THREE.BufferGeometry(), points = tiles.reduce((n, t) => n + t.geometry.attributes.position.count, 0), index = new Uint32Array(tiles.reduce((n, t) => n + fine(t.geometry).length, 0));
    for (const [k, a] of Object.entries(first.attributes)) {
      const all = new ((a.array as Float32Array).constructor as Float32ArrayConstructor)(points * a.itemSize);
      let at = 0;
      for (const t of tiles) { const b = t.geometry.attributes[k].array; all.set(b, at); at += b.length; }
      g.setAttribute(k, new THREE.BufferAttribute(all, a.itemSize, (a as THREE.BufferAttribute).normalized));
    }
    let i = 0, v = 0;
    for (const t of tiles) { const q = fine(t.geometry); for (let k = 0; k < q.length; k++) index[i++] = q[k] + v; v += t.geometry.attributes.position.count; }
    g.setIndex(new THREE.BufferAttribute(index, 1));
    const m = (tiles[0].material as THREE.NodeMaterial).clone() as N;
    m.positionNode = null; // it draws back from the finer one
    return new THREE.Mesh(g, m);
  }

  /** What is worth taking, and how. Ground, water and trees are built from the world's own files (gltf.py). */
  private list(): [string, Way, THREE.Object3D][] {
    const a = this.app, out: [string, Way, THREE.Object3D][] = [['Buildings', 'sheet', a.buildings.group], ['On the walls', 'paint', a.trimmings.group], ['On the roofs', 'paint', a.rooftops.group],
      ['Pavement', 'sheet', a.paving.group], ['Rocks', 'paint', a.rocks.group], ['Plants', 'cut', a.plants.group], ['Animals', 'paint', a.life.group], ['Posts and rails', 'paint', a.sticks.group]];
    // the masonry of bridges; their steel, cables and rails are plain members (gltf.py), which the viewer draws a pixel wide from afar
    for (const o of a.bridges.group.children) if (!((o as THREE.Mesh).geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) out.push(['Bridges', 'sheet', o]);
    const rock = this.rock();
    if (rock) out.push(['Rock faces', 'sheet', rock]);
    const moving = new Set<THREE.Object3D>(a.street.movers);
    for (const g of a.street.group.children) out.push([moving.has(g) ? 'People and cars' : 'Street', 'paint', g]);
    return out;
  }

  private collect(): void {
    const seen = new Set<THREE.Object3D>();
    for (const [name, way, root] of this.list()) {
      const walk = (o: THREE.Object3D) => {
        if (!o.visible || seen.has(o)) return;
        seen.add(o);
        const m = o as THREE.Mesh, g = m.geometry as THREE.InstancedBufferGeometry, mat = m.material as THREE.Material;
        if (m.isMesh && o.layers.test(this.app.camera.layers) && (g.instanceCount === undefined || g.instanceCount > 0) && mat.blending !== THREE.AdditiveBlending && !mat.userData.adds) {
          const basic = mat.type === 'MeshBasicNodeMaterial'; // glows, soft shadows and the like, which every program makes for itself
          const w: Way = g.attributes.looks && g.attributes.stands ? 'leaf' : mat.userData.tufts ? 'tuft' : mat.transparent || mat.alphaTest > 0 ? 'cut' : way === 'cut' ? 'paint' : PATTERNED.test(o.name) ? 'sheet' : way;
          if (!basic) for (const one of apart(g) ?? [g]) this.add(name + (o.name ? `, ${o.name}` : ''), w, m, one);
        }
        for (const c of o.children) walk(c);
      };
      walk(root);
    }
  }

  private add(name: string, way: Way, mesh: THREE.Mesh, g: THREE.InstancedBufferGeometry): void {
    const count = g.attributes.position.count, from = g.index ? Uint32Array.from(g.index.array) : Uint32Array.from({ length: count }, (_, i) => i);
    const lo = g.drawRange.start, hi = Math.min(from.length, lo + g.drawRange.count), all = from.subarray(lo, hi);
    if (!all.length) return;
    // only the corners this mesh uses: the tiles of a town share one long list
    const at = new Int32Array(count).fill(-1), used: number[] = [], index = new Uint32Array(all.length);
    for (let i = 0; i < all.length; i++) { const v = all[i]; if (at[v] < 0) { at[v] = used.length; used.push(v); } index[i] = at[v]; }
    const instances = g.isInstancedBufferGeometry ? g.instanceCount : 1;
    this.pieces.push({ id: this.pieces.length, name, way, mesh, geometry: this.pick(g, Uint32Array.from(used), instances), index, instances });
  }

  /** The same geometry with these of its corners, in this order, and no index. */
  private pick(g: THREE.BufferGeometry, which: Uint32Array, instances: number): THREE.BufferGeometry {
    const out = (g as THREE.InstancedBufferGeometry).isInstancedBufferGeometry ? new THREE.InstancedBufferGeometry() : new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(g.attributes)) {
      if ((a as THREE.InstancedBufferAttribute).isInstancedBufferAttribute || (a as N).data?.isInstancedInterleavedBuffer) { out.setAttribute(k, a); continue; }
      const b = a as THREE.BufferAttribute, n = b.itemSize, to = new (b.array.constructor as Float32ArrayConstructor)(which.length * n);
      if ((a as unknown as THREE.InterleavedBufferAttribute).isInterleavedBufferAttribute) {
        const q = a as unknown as THREE.InterleavedBufferAttribute, s = q.data.stride, src = q.data.array;
        for (let i = 0; i < which.length; i++) for (let c = 0; c < n; c++) to[i * n + c] = src[which[i] * s + q.offset + c];
      } else for (let i = 0; i < which.length; i++) for (let c = 0; c < n; c++) to[i * n + c] = b.array[which[i] * n + c];
      out.setAttribute(k, new THREE.BufferAttribute(to, n, b.normalized));
    }
    if ((out as THREE.InstancedBufferGeometry).isInstancedBufferGeometry) (out as THREE.InstancedBufferGeometry).instanceCount = instances;
    return out;
  }

  private target(w: number, h: number, count: number, type: THREE.TextureDataType, names: string[]): THREE.RenderTarget {
    const t = new THREE.RenderTarget(w, h, { count, type, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false, colorSpace: THREE.NoColorSpace });
    names.forEach((n, i) => { t.textures[i].name = n; });
    return t;
  }

  /** A mesh's own material, drawing where it is told and handing back numbers in place of light. */
  private strip(m: THREE.Material, vertex: N, outputs: N, take: boolean): THREE.Material {
    const c = m.clone() as N;
    c.userData = { take };
    c.vertexNode = vertex;
    c.mrtNode = outputs;
    c.outputNode = null;
    c.lights = false;
    c.fog = false;
    c.transparent = false;
    c.blending = THREE.NoBlending;
    c.depthTest = c.depthWrite = false;
    c.side = THREE.DoubleSide;
    return c;
  }

  private async read(t: THREE.RenderTarget, i: number): Promise<ArrayBufferView & { length: number }> {
    return (await this.app.renderer.readRenderTargetPixelsAsync(t, 0, 0, t.width, t.height, i)) as never;
  }

  private async draw(o: THREE.Object3D[], t: THREE.RenderTarget, camera: THREE.Camera, clear = true): Promise<void> {
    const r = this.app.renderer, s = this.scene;
    s.clear();
    // parents keep what they have: a borrowed child would be missing from the page
    s.children.push(...o);
    s.updateMatrixWorld(true);
    const was = r.autoClear;
    r.autoClear = clear;
    r.setClearColor(0, 0);
    r.setRenderTarget(t);
    r.render(s, camera);
    r.setRenderTarget(null);
    r.setClearColor(0, 1);
    r.autoClear = was;
    s.children.length = 0;
  }

  /** Where every corner is, which way it faces, and for painted things its colour. */
  private async corners(p: Piece): Promise<void> {
    const nv = p.geometry.attributes.position.count, n = nv * p.instances, h = Math.max(1, Math.ceil(n / WIDE)), painted = p.way === 'paint' || p.way === 'leaf' || p.way === 'tuft';
    const id = int(instanceIndex).mul(nv).add(int(vertexIndex)).toVar(), x = id.mod(WIDE), y = id.div(WIDE);
    const vertex = vec4(float(x).add(0.5).div(WIDE).mul(2).sub(1), float(y).add(0.5).div(h).mul(2).sub(1).mul(this.flip ? 1 : -1), 0, 1);
    const names = painted ? ['place', 'way', 'colour', 'glow'] : ['place', 'way'];
    const all: Record<string, N> = { place: vec4(positionWorld, 1), way: vec4(normalWorld, metalness), colour: vec4(diffuseColor.rgb, roughness), glow: vec4(emissive, diffuseColor.a) };
    if (p.way === 'leaf') { // plants.ts works all of it out corner by corner
      const its = (kind: string, name: string) => TSL.varyingProperty(kind as 'vec3', name) as N, occ = its('vec3', 'vPlantOcc');
      Object.assign(all, { place: vec4(positionWorld, occ.z), way: vec4(its('vec3', 'vPlantNor'), occ.y), colour: vec4(its('vec3', 'vPlantCol').mul(TSL.mix(float(0.80), float(1.05), occ.x)), 1), glow: vec4(its('vec2', 'vPlantUv'), occ.x, 1) });
    }
    if (p.way === 'tuft') { // and plant-tuft.ts: how its living leaves look, and its withered ones, and how many of them are
      const its = (kind: string, name: string) => TSL.varyingProperty(kind as 'vec3', name) as N, at = its('vec4', 'vTuftUV'), straw = its('vec4', 'vTuftStraw'), up = its('vec4', 'vTuftUp');
      const out = TSL.cross(its('vec3', 'vTuftSide'), its('vec3', 'vTuftAlong')).normalize();
      Object.assign(all, { place: vec4(positionWorld, at.z), way: vec4(up.xyz.mul(0.8).add(out.mul(0.35)).normalize(), at.x.greaterThan(0.5).select(float(10), float(0)).add(at.y)), colour: vec4(its('vec3', 'vTuftGreen'), straw.w), glow: vec4(straw.xyz, up.w) });
    }
    const mat = this.strip(p.mesh.material as THREE.Material, vertex, mrt(Object.fromEntries(names.map((k) => [k, all[k]]))), false);
    const o = new THREE.Points(p.geometry, mat as never);
    o.frustumCulled = false;
    o.applyMatrix4(p.mesh.matrixWorld);
    const t = this.target(WIDE, h, names.length, THREE.FloatType, names);
    whole.value = 1;
    await this.draw([o], t, this.lens);
    whole.value = 0;
    const parts: BlobPart[] = [p.index as never];
    for (let i = 0; i < names.length; i++) parts.push(((await this.read(t, i)) as Float32Array).subarray(0, n * 4) as never);
    t.dispose();
    mat.dispose();
    await post(`piece?id=${p.id}&name=${encodeURIComponent(p.name)}&way=${p.way}&corners=${nv}&instances=${p.instances}&triangles=${p.index.length / 3}`, new Blob(parts));
  }

  /** One sheet: every piece that has a place on it, drawn there. */
  private async sheet(k: number, page: Plan['pages'][0], plan: Plan): Promise<void> {
    const names = ['colour', 'way', 'stuff', 'glow'], t = this.target(page.size, page.size, 4, THREE.UnsignedByteType, names), objects: THREE.Object3D[] = [], mats: THREE.Material[] = [];
    for (const q of plan.pieces.filter((q) => q.pages.includes(k))) {
      const p = this.pieces[q.id], corners = p.index.length;
      if (!p.plan) {
        // x, y, sheet, and for each corner the way its flat piece faces, folded into one number
        const raw = new Float32Array(await (await fetch(`take/plan/${p.id}`)).arrayBuffer()), h = Math.ceil(raw.length / 4 / WIDE), whole = new Float32Array(WIDE * h * 4);
        whole.set(raw);
        p.plan = new THREE.DataTexture(whole, WIDE, h, THREE.RGBAFormat, THREE.FloatType);
        p.plan.needsUpdate = true;
        p.geometry = this.pick(p.geometry, p.index, p.instances); // the old one is left as it is: its instances' numbers are the new one's too
      }
      const id = int(instanceIndex).mul(corners).add(int(vertexIndex)).toVar(), c = textureLoad(p.plan, ivec2(id.mod(WIDE), id.div(WIDE)), int(0)).toVar();
      const on = c.z.sub(k).abs().lessThan(0.5);
      const vertex = vec4(c.x.mul(2).sub(1), c.y.mul(2).sub(1).mul(this.flip ? 1 : -1), on.select(float(0), float(2)), 1);
      const shine = uniform(this.app.sky.exposure as number);
      // the small hollows of rock are darker than any lamp in another program would make them
      const hollow = p.name === 'Rock faces' ? TSL.mix(float(1), (p.mesh.material as N).aoNode, HOLLOW) : float(1);
      const mat = this.strip(p.mesh.material as THREE.Material, vertex, mrt({
        colour: vec4(diffuseColor.rgb.mul(hollow).max(0).pow(1 / 2.2), page.cut ? diffuseColor.a : 1), way: vec4(normalWorld.mul(0.5).add(0.5), 1), stuff: vec4(1, roughness, metalness, 1), glow: vec4(emissive.mul(shine).max(0).pow(1 / 2.2), 1),
      }), true);
      (mat as N).userData.facing = varying(TSL.vec3(...([0, 1, 2].map((i) => unfold(c.w, i)) as [N, N, N])));
      if (page.cut) (mat as N).alphaTest = 0;
      const o = new THREE.Mesh(p.geometry, mat);
      o.frustumCulled = false;
      o.applyMatrix4(p.mesh.matrixWorld);
      objects.push(o);
      mats.push(mat);
    }
    await this.draw(objects, t, this.lens);
    for (let i = 0; i < 4; i++) await post(`sheet?page=${k}&part=${names[i]}&size=${page.size}`, (await this.read(t, i)) as never);
    t.dispose();
    for (const m of mats) m.dispose();
  }

  /** A wall that was scanned from the ground, on a picture of its own as it was scanned: gltf.py has its shape from the world's files. */
  private async great(i: number): Promise<void> {
    const { meshes, size: [w, h] } = this.app.cliffs.great[i].whole(), names = ['colour', 'way'], t = this.target(w, h, 2, THREE.UnsignedByteType, names), mats: THREE.Material[] = [];
    const at = TSL.attribute('onWall', 'vec2') as N, out = varying(TSL.attribute('looks', 'vec3') as N) as N, F = TSL.vec3(out.x, 0, out.y).normalize(), n = normalWorld as N;
    const vertex = vec4(at.x.mul(2).sub(1), at.y.mul(2).sub(1).mul(this.flip ? 1 : -1), 0, 1);
    for (const m of meshes) {
      const own = m.material as N; // (one for all of them)
      if (!mats.length) mats.push(this.strip(own, vertex, mrt({
        colour: vec4(diffuseColor.rgb.mul(TSL.mix(float(1), own.aoNode, HOLLOW)).max(0).pow(1 / 2.2), 1),
        way: vec4(TSL.vec3(n.x.mul(F.z).sub(n.z.mul(F.x)), n.y, n.dot(F)).mul(0.5).add(0.5), roughness), // along the wall, up it and out of it
      }), true));
      m.material = mats[0];
      m.frustumCulled = false;
    }
    await this.draw(meshes, t, this.lens);
    for (let k = 0; k < 2; k++) await post(`wall?n=${i}&part=${names[k]}&width=${w}&height=${h}`, (await this.read(t, k)) as never);
    t.dispose();
    for (const m of mats) m.dispose();
  }

  /** The ground from straight above. */
  private async ground(g: Plan['ground'][0], i: number): Promise<void> {
    const a = this.app, names = ['colour', 'way', 'stuff', 'glow'], t = this.target(g.size, g.size, 4, THREE.UnsignedByteType, names), top = 30000;
    const c = new THREE.OrthographicCamera(-g.half, g.half, g.half, -g.half, 1, 60000);
    c.position.set(g.cx, top, g.cz);
    c.rotation.set(-Math.PI / 2, 0, 0);
    c.updateMatrixWorld();
    // the finer over the coarser, and none that lies wholly under a finer one or beside the square
    const rings = a.terrain.all, apart = (r: { cx: number; cz: number }) => Math.max(Math.abs(r.cx - g.cx), Math.abs(r.cz - g.cz));
    const last = rings.findIndex(({ ring: r }) => apart(r) + g.half < r.half - 8 * r.cell), objects = rings.slice(0, last < 0 ? undefined : last + 1).filter(({ ring: r }) => apart(r) < r.half + g.half).reverse().map((r, k) => {
      const o = this.lands.get(r.mesh) ?? new THREE.Mesh(r.mesh.geometry, this.bare(r.mesh.material as N));
      this.lands.set(r.mesh, o);
      o.frustumCulled = false;
      o.renderOrder = k;
      return o;
    });
    strewn.value = 0;
    await this.draw(objects, t, c);
    strewn.value = 1;
    for (let k = 0; k < 3; k++) await post(`ground?n=${i}&part=${names[k]}&size=${g.size}`, (await this.read(t, k)) as never);
    t.dispose();
    await this.froth(g, i, c);
  }
  private readonly lands = new Map<THREE.Mesh, THREE.Mesh>();

  /** What the ground is made of, without light on it. */
  private bare(m: N): THREE.Material {
    const own = m.clone();
    own.userData = { take: true, facing: TSL.vec3(0, 1, 0) };
    own.mrtNode = mrt({ colour: vec4(diffuseColor.rgb.max(0).pow(1 / 2.2), 1), way: vec4(normalWorld.mul(0.5).add(0.5), 1), stuff: vec4(1, roughness, metalness, 1), glow: vec4(0, 0, 0, 1) });
    own.outputNode = null;
    own.lights = own.fog = own.depthTest = own.depthWrite = false;
    return own;
  }

  /** The foam on the water over one square. */
  private async froth(g: Plan['ground'][0], i: number, c: THREE.Camera): Promise<void> {
    const a = this.app, w = a.water.froth(), n = Math.min(g.size, 2048);
    if (!w.length) return;
    const t = this.target(n, n, 1, THREE.UnsignedByteType, ['output']), sea = (a.doc.water as WaterDoc).sea;
    const objects = w.map(({ mesh, sea: open, material }) => {
      material.depthTest = material.depthWrite = false;
      material.blending = THREE.NoBlending;
      const o = new THREE.Mesh(open ? new THREE.PlaneGeometry(g.half * 2, g.half * 2).rotateX(-Math.PI / 2).translate(g.cx, sea!.level, g.cz) : mesh.geometry, material);
      o.frustumCulled = false;
      o.renderOrder = open ? 0 : 1;
      return o;
    });
    await this.draw(objects, t, c);
    await post(`ground?n=${i}&part=froth&size=${n}`, (await this.read(t, 0)) as never);
    t.dispose();
    for (const { material } of w) material.dispose();
  }

  /** The trees as numbers: where each stands and its colour, how each specimen is grown, the pictures of its twigs, and its bark laid flat. */
  private async trees(): Promise<void> {
    const t = this.app.trees as N;
    if (!t.count) return;
    const S = t.sheet, kinds = t.present.length, wide = 256, tall = 1024;
    const about = { count: t.count, kinds: t.present.map((k: number) => t.sorts[k].name ?? `tree ${k}`), sheet: [S.colour.image.width, S.colour.image.height], facts: [S.facts.image.width, S.facts.image.height], cols: S.cols, rows: S.rows, atlas: [t.atlas.width, t.atlas.height], bark: [wide, tall, BARK], grown: GROWN,
      // which library tree each kind is (none for one grown here), and whose twig, and which of its two, each quarter of the sheet shows
      library: t.present.map((k: number) => t.packs[k - BANK]?.doc.id ?? null), twigs: S.twigs.map((q: N) => (q ? [q[0].doc.id, q[1]] : null)) };
    await post('trees?part=about', JSON.stringify(about));
    const send = (part: string, a: ArrayBufferView) => post(`trees?part=${part}`, a as never);
    await send('stand', (t.data as Float32Array).subarray(0, t.count * 12));
    await send('wood', t.wood.image.data);
    await send('sheet', S.colour.image.data);
    await send('facts', S.facts.image.data);
    await send('atlas', await this.read(t.atlas, 0));
    const film = this.target(wide * kinds, tall, 1, THREE.UnsignedByteType, ['output']), m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, fog: false, blending: THREE.NoBlending });
    // one strip a kind, once round the trunk and BARK metres of it
    const at = (TSL.uv() as N).mul(TSL.vec2(kinds, 1)), skin = t.barkSkin(float(at.x.floor()).mul(4), TSL.vec3(at.y.mul(BARK), 0.2, 2), float(0.5), at.x.fract());
    m.colorNode = vec4(skin.rgb.max(0).pow(1 / 2.2), skin.a);
    const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    c.position.z = 1;
    await this.draw([o], film, c);
    await send('bark', await this.read(film, 0));
    film.dispose();
  }

  /** The sheet that brush and flowers are cut from, and the pictures of grass. */
  private async leaves(): Promise<void> {
    const grass = this.pieces.find((p) => p.way === 'tuft');
    if (grass) for (const part of ['colour', 'facts'] as const) { const t = (grass.mesh.material as THREE.Material).userData.tufts[part]; await post(`leaves?part=grass-${part}&width=${t.image.width}&even=${EVEN.join()}`, t.image.data as never); }
    if (!this.pieces.some((p) => p.way === 'leaf')) return;
    const { sheet, lean } = sprays();
    await settled();
    for (const [part, t] of [['sheet', sheet], ['lean', lean]] as const) await post(`leaves?part=${part}&width=${t.image.width}`, t.image.data as never);
  }

  /** The whole sky as light, without the sun's own disc: twice as wide as high, north in the middle. */
  private async sky(h: number): Promise<void> {
    const s = this.app.sky, t = this.target(h * 2, h, 1, THREE.FloatType, ['output']), m = new THREE.MeshBasicNodeMaterial({ depthTest: false, depthWrite: false, fog: false }), disc = s.showDisc, was = disc.value;
    const v = TSL.uv() as N, az = v.x.sub(0.5).mul(Math.PI * 2), el = v.y.sub(0.5).mul(Math.PI), d = TSL.vec3(az.sin().mul(el.cos()), el.sin(), az.cos().mul(el.cos()).negate());
    m.colorNode = TSL.Fn(() => vec4(s.shown(d), 1))();
    const o = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), m), c = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
    c.position.z = 1;
    disc.value = 0;
    await this.draw([o], t, c);
    disc.value = was;
const sun = s.sun, light = sun.color.toArray().map((v: number) => v * sun.intensity), from = sun.position.clone().normalize().toArray();
    await post(`sky?height=${h}&exposure=${s.exposure}&sun=${light.join()}&from=${from.join()}&balance=${s.balance.toArray().join()}&thin=${s.thin.value}&air=${[s.extAir, s.extHaze].map((q: N) => q.value.toArray().join()).join()}`, (await this.read(t, 0)) as never);
    t.dispose();
  }

  async all(): Promise<string> {
    const a = this.app, d = a.doc.photos[0], look = await (await fetch('take/ask')).json() as { eye?: V3 };
    const p = d?.pose.position ?? look.eye ?? [0, a.terrain.height(0, 0) + 1.7, 0];
    aim(a.camera, { position: p, yaw: d?.pose.yaw ?? a.doc.look ?? 0, pitch: 0, roll: 0, vfov: 50 });
    await a.cliffs.ready(a.camera.position, true);
    a.prepare(a.camera); // the sky and its light; a photo's own colours stay out of it, and nothing is drawn, for none of that is wanted
    const at: V3 = look.eye ?? p;
    await this.gather(at);
    this.collect();
    for (const p of this.pieces) await this.corners(p);
    const plan = (await (await post('plan', JSON.stringify({ eye: at }))).json()) as Plan;
    for (let k = 0; k < plan.pages.length; k++) await this.sheet(k, plan.pages[k], plan);
    for (let i = 0; i < a.cliffs.great.length; i++) await this.great(i);
    for (let i = 0; i < plan.ground.length; i++) await this.ground(plan.ground[i], i);
    for (const o of this.lands.values()) (o.material as THREE.Material).dispose();
    await this.trees();
    await this.leaves();
    if (plan.sky) await this.sky(plan.sky);
    await post('done', '');
    return `${this.pieces.length} pieces, ${plan.pages.length} sheets`;
  }
}

/** A direction in one number: which of 1024 by 1024 steps it is on an octahedron laid flat. */
function unfold(w: N, i: number): N {
  const x = w.mod(1024).div(1023).mul(2).sub(1), y = w.div(1024).floor().div(1023).mul(2).sub(1), up = float(1).sub(x.abs()).sub(y.abs()), t = up.negate().max(0);
  const v = TSL.vec3(x.sub(x.greaterThanEqual(0).select(t, t.negate())), up, y.sub(y.greaterThanEqual(0).select(t, t.negate()))).normalize();
  return i === 0 ? v.x : i === 1 ? v.y : v.z;
}
