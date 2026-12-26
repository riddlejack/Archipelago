// Only for looking at vehicles: /cars.html?world=/@fs/.../ draws them on a plain road under that world's sky and light, by its
// country's rules, without opening the world. Not part of the built page. tools/cars-shot.mjs takes the pictures.
import './hypot';
import * as THREE from 'three/webgpu';
import { pass, renderOutput, screenUV, uniform, vec4 } from './nodes';
import { film } from './tone';
import { Sky } from './sky';
import { Source, type WorldDoc } from './load';
import { Cars, type CarAt, type CarKind } from './cars';
import { SIZES } from './vehicle-choice';
import type { Kit } from './vehicle-kit';
import { wall } from './cars-material';
import { makeFinish } from './finish';
import { holdRoots } from './held';
import { buildBlocksOnce } from './temporal';
import { moon, sun } from './astro';
import { castLamps, lampPower } from './lamplight';

export interface Ask { name?: string; kind?: CarKind; seed?: number; colour?: number; x: number; z: number; yaw?: number; lights?: 0 | 1; brake?: 0 | 1; speed?: number; steer?: number; parked?: boolean; pitch?: number; roll?: number; second?: number; /** which of its wheels, and wheels to try on it in place of its own */ wheel?: number; rims?: string[] }

class Bench {
  readonly q = new URLSearchParams(location.search);
  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(40, 1.6, 0.05, 5000);
  renderer!: THREE.WebGPURenderer;
  sky!: Sky; cars!: Cars; doc!: WorldDoc;
  private pipeline!: THREE.RenderPipeline;
  private finish!: ReturnType<typeof makeFinish>;
  private exposure = uniform(new THREE.Vector3(1, 1, 1));
  private clock = 0;

  async start(): Promise<void> {
    const src = new Source(this.q.get('world')!), doc = (this.doc = await src.json<WorldDoc>('world.json')), canvas = document.getElementById('view') as HTMLCanvasElement;
    const r = (this.renderer = new THREE.WebGPURenderer({ canvas, antialias: false, forceWebGL: this.q.has('webgl'), reversedDepthBuffer: true } as never));
    await r.init();
    buildBlocksOnce();
    holdRoots();
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    r.toneMapping = THREE.NoToneMapping;
    this.sky = new Sky(this.scene, r, doc);
    this.sky.groundColour.value.setRGB(0.12, 0.115, 0.11);
    await this.sky.like(null, src, doc.sun);
    await this.sky.dark.load(new Source(''));
    this.sky.dark.when(Date.parse(doc.time.utc));
    this.sky.set(doc.sun, doc.moon);
    if (this.q.has('cover')) this.sky.cover.value = Number(this.q.get('cover'));
    await this.sky.ready();
    this.sky.bake();
    (this.sky.sun as unknown as { shade?: unknown }).shade = undefined; // no hills here, and no clouds to wait for
    if (this.q.has('houses')) { // the world's own houses, statues and bridges instead, on nothing: one material in a quarter of the time that a whole world takes to open
      const [{ detailLayers }, { Surfaces }, { Buildings }, { Bridges }] = await Promise.all([import('./load'), import('./materials'), import('./facade'), import('./bridges')]);
      const layers = await detailLayers(new Source('')), lent = doc.facing && doc.buildings?.rows ? await Surfaces.load(src, doc.facing.list, doc.facing.steep) : null;
      if (lent) lent.footing = doc.facing!.foot;
      const [houses, spans] = await Promise.all([Buildings.load(src, doc, layers, this.sky, lent), Bridges.load(src, doc, layers, this.sky)]);
      if (this.q.get('houses') === 'none') houses.group.visible = false; // (what was built by hand or by rule, with nothing before it)
      this.scene.add(houses.group, spans.group);
      this.town = () => spans.update(this.camera.position, (this.camera.fov * Math.PI) / 180 / 900);
    }
    const D = Number(this.q.get('far') ?? 9), H = Number(this.q.get('high') ?? 10), add = (g: THREE.BufferGeometry, c: number[], x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(g, new THREE.MeshStandardNodeMaterial({ color: new THREE.Color(c[0], c[1], c[2]), roughness: 0.92 }));
      m.position.set(x, y, z); m.castShadow = m.receiveShadow = true; this.scene.add(m); return m;
    };
    add(new THREE.PlaneGeometry(1000, 1000).rotateX(-Math.PI / 2), [0.095, 0.092, 0.088], 0, Number(this.q.get('floor') ?? 0));
    const walls = [[0.42, 0.37, 0.3], [0.24, 0.13, 0.09], [0.5, 0.49, 0.46], [0.36, 0.40, 0.41]];
    if (H) for (let i = -8; i < 8; i++) for (const s of [-1, 1]) { const h = H * (0.8 + 0.3 * (((i * 7 + s * 3) % 5 + 5) % 5) / 5); add(new THREE.BoxGeometry(10, h, 7.6), walls[(((i + s) % 4) + 4) % 4], s * (D + 5), h / 2, i * 7.7); }
    if (H) for (const s of [-1, 1]) add(new THREE.BoxGeometry(3, 0.15, 130), [0.27, 0.262, 0.25], s * (D - 1.5), 0.0);
    this.cars = await Cars.load(this.sky, doc, { sides: (x) => (H ? [wall(D - x, H), wall(D + x, H)] : [wall(60, 4), wall(60, 4)]), hides: () => false });
    this.scene.add(this.cars.group);
    castLamps(Array.from({ length: 12 }, (_, i) => ({ x: (i % 2 ? 1 : -1) * (D - 4.6), y: 7.6, z: (i - 6) * 14 + 5, ground: 0, lumen: 1, tone: (i % 3 ? [1, 0.72, 0.42] : [1, 0.93, 0.82]) as [number, number, number] })), { half: 200, cx: 0, cz: 0 } as never);
    lampPower(this.sky);
    const p = pass(this.scene, this.camera, { samples: 0 });
    this.finish = makeFinish(p, this.camera, { reach: [0.2, 60], local: 0.24, middle: 0.55, sunLuminance: 1.3 });
    this.pipeline = new THREE.RenderPipeline(r);
    this.pipeline.outputColorTransform = false;
    this.pipeline.outputNode = renderOutput(vec4(film(this.sky.glare.over(this.finish.apply(p, screenUV), screenUV, p.getTextureNode('depth')).rgb, this.exposure, uniform(1)), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
  }

  /** The hours after the world's own. */
  hour(h: number): void {
    const ms = Date.parse(this.doc.time.utc) + h * 3600e3, { lat, lon } = this.doc.anchor;
    this.sky.dark.when(ms);
    this.sky.set(sun(lat, lon, ms), moon(lat, lon, ms));
    this.sky.bake();
    lampPower(this.sky);
  }

  /** Stand these cars there: by design (`name`), or by kind and seed. */
  async stand(list: Ask[]): Promise<{ design: string; kind: string }[]> {
    const c = this.cars.choice, { kit } = this.cars as unknown as { kit: Kit }, { index } = kit, all: CarAt[] = [], drive: CarAt[] = [];
    (c as unknown as { seen: Map<number, unknown> }).seen.clear();
    for (const a of list) if (a.name && a.rims) (await kit.get(a.name, c.other)).info.wheels = a.rims;
    list.forEach((a, i) => {
      const kind = a.name ? (a.kind ?? index[a.name.replace('+', '')].kind as CarKind) : a.kind ?? 'sedan';
      let seed = a.seed ?? 1 + i * 17;
      if (a.name) { const force = c as unknown as { by: Map<string, [string, number][]>; seen: Map<number, unknown> }; force.by.set(kind, [[a.name, 1]]); seed += i * 1000; c.look(kind, seed).design = a.name; }
      if (a.second !== undefined) c.look(kind, seed).second = a.second;
      if (a.wheel !== undefined) c.look(kind, seed).wheel = a.wheel;
      const at: CarAt = { x: a.x, y: 0, z: a.z, yaw: a.yaw ?? 0, pitch: a.pitch ?? 0, roll: a.roll ?? 0, kind, colour: a.colour ?? 0x9fa3a6, seed, lights: a.lights ?? 0, brake: a.brake ?? 0, speed: a.speed ?? 0, steer: a.steer ?? 0 };
      (a.lights || a.speed ? drive : all).push(at);
    });
    this.cars.setParked(all);
    this.cars.setMoving(drive);
    await this.cars.ready([...all, ...drive]);
    return [...all, ...drive].map((x) => ({ design: c.look(x.kind, x.seed).design, kind: x.kind }));
  }

  private town: (() => void) | null = null;
  private stuff: THREE.Group | null = null;
  private each: (() => void)[] = [];
  /** Stand street furniture there, or what people have with them: by the name props.ts or doings-props.ts gives it, for a country and its region. */
  async things(list: { name: string; cc?: string; rc?: string; x: number; z: number; y?: number; yaw?: number; one?: number; two?: number; far?: boolean }[]): Promise<number> {
    const P = (await import('./props')) as unknown as Record<string, unknown>, { Glow, Stock, propMaterial } = await import('./instances'), { Things } = await import('./doings-gear'), { GEAR } = await import('./doings-props');
    if (this.stuff) this.scene.remove(this.stuff);
    const g = (this.stuff = new THREE.Group()), glow = new Glow(this.sky, 0, false), mat = propMaterial(glow), glass = propMaterial(glow, true), gear = new Things(), dir = new THREE.Vector3();
    this.each = []; this.scene.add(g); g.add(gear.group);
    let n = 0;
    const put: Parameters<typeof gear.put>[] = [];
    for (const a of list) {
      if (a.name in GEAR) { gear.need(a.name as keyof typeof GEAR); put.push([a.name as keyof typeof GEAR, a.x, a.y ?? 0, a.z, new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a.yaw ?? 0), a.one ?? 0xffffff, a.two ?? 0xffffff]); continue; }
      const f = P[a.name] as (...q: unknown[]) => import('./props').Prop, s = new Stock(f(a.cc ?? 'US', a.rc ?? 'US-IL'));
      s.add(a.x, a.y ?? 0, a.z, a.yaw ?? 0, { tint: 0xfff4e2, power: 0.35 });
      s.build(a.name.endsWith('Glass') ? glass : mat, g);
      this.each.push(() => { this.camera.getWorldDirection(dir); s.fill(this.camera.position, dir, -1, a.far ? 0.01 : 1); });
      n += s.prop.near.index!.count / 3;
    }
    this.each.push(() => { gear.begin(this.camera); for (const q of put) gear.put(...q); gear.end(); });
    return n;
  }

  private draw(): void {
    for (const f of this.each) f();
    this.town?.();
    this.sky.update(this.camera);
    this.finish.sun.value.copy(this.sky.sun.position).normalize();
    this.finish.set({ middle: 0.16 / this.sky.exposure, sunLuminance: 0.17 / this.sky.exposure });
    this.exposure.value.copy(this.sky.balance).multiplyScalar(this.sky.exposure);
    this.cars.update(this.camera, this.clock);
    this.pipeline.render();
  }

  /** The mean of n frames, each a part of a pixel aside. */
  async shot(w: number, h: number, n: number, at: number[], to: number[], fov: number): Promise<{ url: string; tris: number; draws: number; ms: number }> {
    const { renderer: r, camera: c } = this, out = document.createElement('canvas'), g = out.getContext('2d', { willReadFrequently: true })!, sum = new Float32Array(w * h * 3);
    out.width = w; out.height = h;
    r.setPixelRatio(1); r.setSize(w, h, false);
    c.aspect = w / h; c.fov = fov;
    c.position.set(at[0], at[1], at[2]); c.lookAt(to[0], to[1], to[2]); c.updateProjectionMatrix(); c.updateMatrixWorld();
    let tris = 0, draws = 0, ms = 0;
    for (let i = 0; i < n; i++) {
      const f = (b: number) => { let v = 0, k = 1, j = i + 1; while (j) { k /= b; v += k * (j % b); j = Math.floor(j / b); } return v - 0.5; };
      c.setViewOffset(w, h, f(2), f(3), w, h);
      await new Promise((ok) => requestAnimationFrame(ok));
      const t = performance.now();
      this.draw();
      g.drawImage(r.domElement, 0, 0);
      const px = g.getImageData(0, 0, w, h).data;
      ms += performance.now() - t;
      tris = r.info.render.triangles; draws = r.info.render.drawCalls;
      for (let k = 0, j = 0; k < px.length; k += 4) { sum[j++] += px[k]; sum[j++] += px[k + 1]; sum[j++] += px[k + 2]; }
    }
    c.clearViewOffset();
    const im = g.createImageData(w, h);
    for (let k = 0, j = 0; k < im.data.length; k += 4) { for (let q = 0; q < 3; q++) im.data[k + q] = Math.round(sum[j++] / n); im.data[k + 3] = 255; }
    g.putImageData(im, 0, 0);
    return { url: out.toDataURL('image/png'), tris, draws, ms: ms / n };
  }
}

const b = new Bench();
b.start().then(() => { (window as unknown as { bench: Bench; sizes: unknown }).bench = b; (window as unknown as { sizes: unknown }).sizes = SIZES; }, (e: unknown) => { console.error(e); (window as unknown as { failed: string }).failed = String(e); });
