import * as THREE from 'three/webgpu';
import { pass } from './nodes';
import { Source, detailLayers, type Pose, type WorldDoc } from './load';
import { Sky } from './sky';
import { Terrain } from './terrain';
import { Buildings } from './facade';
import { Trees } from './trees';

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
  ready = false;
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
    this.scene.add(this.terrain.group, this.buildings.group, this.trees.group);
    this.sky.set(doc.sun, doc.moon);
    this.sky.bake();
    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.pipeline.outputNode = pass(this.scene, this.camera, { samples: 0 });
    this.resize();
    this.ready = true;
  }

  resize(w = innerWidth, h = innerHeight): void {
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  pose(p: Pose): void {
    this.camera.position.set(...p.position);
    this.camera.rotation.set((p.pitch * Math.PI) / 180, (-p.yaw * Math.PI) / 180, (-p.roll * Math.PI) / 180, 'YXZ');
    this.camera.fov = p.vfov;
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
  }

  async draw(): Promise<void> {
    this.terrain.update(this.camera.position);
    this.sky.update(this.camera);
    this.trees.update(this.camera);
    this.renderer.toneMappingExposure = this.sky.exposure;
    this.pipeline.render();
  }
}
