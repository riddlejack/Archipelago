import * as THREE from 'three/webgpu';
import { pass, renderOutput, screenUV, vec4 } from './nodes';
import { Source, detailLayers, type PhotoDoc, type Pose, type WorldDoc } from './load';
import { Sky } from './sky';
import { Terrain } from './terrain';
import { Buildings } from './facade';
import { Trees } from './trees';
import { Street } from './street';
import { PhotoLayer, aim, fovFor } from './photo';
import { makeFinish, type Finish } from './finish';

export class App {
  readonly q = new URLSearchParams(location.search);
  readonly src: Source;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, 0.3, 160000);
  renderer!: THREE.WebGPURenderer;
  doc!: WorldDoc;
  sky!: Sky;
  terrain!: Terrain;
  buildings!: Buildings;
  trees!: Trees;
  street!: Street;
  photo!: PhotoLayer;
  finish!: Finish;
  ready = false;
  /** seconds, for everything that moves; runs with the clock unless the page is held */
  time = 0;
  private pipeline!: THREE.RenderPipeline;

  constructor(base: string) {
    this.src = new Source(base);
  }

  async start(): Promise<void> {
    const doc = (this.doc = await this.src.json<WorldDoc>('world.json'));
    document.title = `${doc.title ?? 'Photocopy'} · Photocopy`;
    const canvas = document.getElementById('view') as HTMLCanvasElement;
    this.renderer = new THREE.WebGPURenderer({ canvas, antialias: true, forceWebGL: this.q.has('webgl'), powerPreference: 'high-performance', reversedDepthBuffer: !this.q.has('norev') } as never);
    await this.renderer.init();
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.sky = new Sky(this.scene, this.renderer, doc);
    const layers = await detailLayers(new Source(''));
    [this.terrain, this.buildings, this.trees] = await Promise.all([Terrain.load(this.src, doc, layers), Buildings.load(this.src, doc, layers, this.sky), Trees.load(this.src, doc, this.sky, this.renderer)]);
    this.street = await Street.load(doc, this.terrain, this.sky, this.buildings, this.trees);
    this.scene.add(this.terrain.group, this.buildings.group, this.trees.group, this.street.group);
    this.sky.set(doc.sun, doc.moon);
    this.sky.bake();

    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.pipeline.outputColorTransform = false;
    const p = pass(this.scene, this.camera, { samples: 0 });
    this.finish = makeFinish(p, this.camera, { reach: [0.2, 60], middle: 0.55, sunLuminance: 1.3 });
    this.photo = new PhotoLayer(this.src);
    const shown = renderOutput(this.finish.apply(p, screenUV));
    this.pipeline.outputNode = vec4(this.photo.over(shown.rgb, p.getTextureNode('depth').sample(screenUV).r).rgb, 1);
    this.resize();
    this.light();
    this.ready = true;
  }

  /** After the sun moves. */
  light(): void {
    this.finish.sun.value.copy(this.sky.sun.position).normalize();
    this.finish.set({ middle: 0.16 / this.sky.exposure, sunLuminance: 0.4 / this.sky.exposure });
  }

  resize(w = innerWidth, h = innerHeight): void {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  pose(p: Pose): void {
    aim(this.camera, p);
  }

  /** Stand exactly where a photo was taken. `fill` crops the photo to the window; otherwise all of it shows. */
  async stand(d: PhotoDoc, fill = false): Promise<void> {
    await this.photo.use(d, this.renderer, this.scene, (c) => this.prepare(c));
    aim(this.camera, { ...d.pose, vfov: fovFor(d, this.camera.aspect, fill) });
  }

  /** Match the world's colours to the photo it stands behind. */
  async grade(): Promise<void> {
    const d = this.photo.current;
    if (!d) return;
    const W = 96, H = Math.max(8, Math.round((96 * d.height) / d.width)), keep = this.camera.clone(), size = this.renderer.getSize(new THREE.Vector2());
    const m = this.photo.match.value, f = this.photo.fade.value;
    this.photo.match.value = this.photo.fade.value = 0;
    aim(this.camera, d.pose, d.width / d.height);
    const rt = new THREE.RenderTarget(W * 4, H * 4, { type: THREE.UnsignedByteType });
    this.renderer.setRenderTarget(rt);
    this.draw();
    this.renderer.setRenderTarget(null);
    const px = (await this.renderer.readRenderTargetPixelsAsync(rt, 0, 0, W * 4, H * 4)) as Uint8Array;
    rt.dispose();
    void size;
    const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage((await this.photo.load(d)).image as CanvasImageSource, 0, 0, W, H);
    const ph = g.getImageData(0, 0, W, H).data, small = new Uint8Array(W * H * 4), sky = new Uint8Array(W * H);
    const up = new THREE.Vector3();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += px[((y * 4 + j) * W * 4 + x * 4 + i) * 4 + c];
        small[k + c] = s / 16;
      }
      up.set((x + 0.5) / W * 2 - 1, 1 - ((y + 0.5) / H) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
      sky[y * W + x] = this.terrain.clear(this.camera.position, up) ? 1 : 0;
    }
    this.photo.fit(small, sky, ph);
    this.photo.match.value = m;
    this.photo.fade.value = f;
    this.camera.copy(keep);
  }

  private prepare(c: THREE.PerspectiveCamera): void {
    this.terrain.update(c.position);
    this.sky.update(c);
    this.trees.update(c, true);
  }

  draw(): void {
    if (!this.q.has('hold')) this.time = performance.now() / 1000;
    this.terrain.update(this.camera.position);
    this.sky.update(this.camera);
    this.trees.update(this.camera);
    this.street.update(this.camera, this.time);
    this.photo.update(this.camera);
    this.renderer.toneMappingExposure = this.sky.exposure;
    this.pipeline.render();
  }
}
