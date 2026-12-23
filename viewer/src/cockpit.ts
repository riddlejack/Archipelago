// The phone on the bars of a visitor's bicycle: a small map of the streets around, turned the way one rides, with the street's name, the
// speed and the hour. The holder, brakes and bell beside it are a thing like others (doings-props.ts `cockpit`); only the lit glass is here.
import * as THREE from 'three/webgpu';
import { float, texture, uniform, vec3 } from 'three/tsl';
import type { App } from './app';
import { solid } from './casters';
import { SCREEN } from './doings-props';
import { reach } from './errands';
import type { Stories } from './stories';

/** What is told on it. */
export interface Told { x: number; z: number; yaw: number; v: number; street: string | null; miles: boolean; hour: number; errand: { line: number[]; x: number; z: number; left: number } | null; stories: Stories | null }

const W = 640, H = Math.round((W * SCREEN.h) / SCREEN.w), SIDE = 196, EACH = 0.2, /** metres across the map */ ACROSS = 190;
const WIDTH: Record<string, number> = { motorway: 13, trunk: 12, primary: 11, secondary: 10, tertiary: 9 };
const FACE = 'system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif';
interface Line { p: Float32Array; wide: number; box: [number, number, number, number] }

export class Cockpit {
  readonly mesh: THREE.Mesh;
  private readonly g: OffscreenCanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly glow = uniform(1);
  private readonly turn = new THREE.Quaternion();
  private readonly at = new THREE.Vector3();
  private lines: Line[] | null = null;
  private last = -1;

  constructor(private readonly app: App) {
    const cv = new OffscreenCanvas(W, H);
    this.g = cv.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(cv as unknown as HTMLCanvasElement);
    this.tex.colorSpace = THREE.SRGBColorSpace; this.tex.anisotropy = 8;
    this.tex.generateMipmaps = true; this.tex.minFilter = THREE.LinearMipmapLinearFilter;
    const m = solid(new THREE.MeshStandardNodeMaterial({ roughness: 0.16 }));
    m.userData.snow = false;
    m.colorNode = vec3(0.012);
    m.emissiveNode = texture(this.tex).rgb.mul(float(this.glow));
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(SCREEN.w, SCREEN.h), m);
    this.mesh.name = 'phone'; this.mesh.visible = false; this.mesh.frustumCulled = false;
    const c = Math.cos(SCREEN.tilt), s = Math.sin(SCREEN.tilt);
    this.turn.setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, s, c), new THREE.Vector3(0, c, -s)));
  }

  /** Where the bicycle is drawn in this frame. */
  readonly placed = (x: number, y: number, z: number, q: THREE.Quaternion, size: number): void => {
    this.at.set(0, SCREEN.y, SCREEN.z).multiplyScalar(size).applyQuaternion(q);
    this.mesh.position.set(x, y, z).add(this.at);
    this.mesh.quaternion.copy(q).multiply(this.turn);
    this.mesh.scale.setScalar(size);
    this.mesh.visible = true;
  };

  hide(): void { this.mesh.visible = false; this.last = -1; }

  /** `clock`: seconds, for drawing it only so often. */
  tell(t: Told, clock: number): void {
    // as bright as such glass sets itself: read well by day, and no lamp by night
    this.glow.value = 0.15 / Math.max(1e-6, this.app.sky.exposure);
    if (this.last >= 0 && Math.abs(clock - this.last) < EACH) return;
    this.last = clock;
    this.draw(t);
    this.tex.needsUpdate = true;
  }

  private streets(): Line[] {
    return (this.lines ??= this.app.doc.streets.filter((s) => s.w >= 2.6 && !/^(footway|steps|path|pedestrian|cycleway|corridor)$/.test(s.c)).map((s) => {
      const p = new Float32Array((s.p.length / 3) * 2), box: Line['box'] = [Infinity, Infinity, -Infinity, -Infinity];
      for (let i = 0, j = 0; i < s.p.length; i += 3) { const x = (p[j++] = s.p[i]), z = (p[j++] = s.p[i + 2]); box[0] = Math.min(box[0], x); box[1] = Math.min(box[1], z); box[2] = Math.max(box[2], x); box[3] = Math.max(box[3], z); }
      return { p, wide: WIDTH[s.c] ?? 7, box };
    }).sort((a, b) => a.wide - b.wide));
  }

  private draw(t: Told): void {
    const { g } = this, dark = this.app.sky.darkness.value > 0.5, k = (W - SIDE) / ACROSS, cx = SIDE + (W - SIDE) / 2, cy = H * 0.70, wide = ACROSS * 0.75;
    const ink = dark ? { ground: '#1c232b', road: '#46525e', edge: '#11161b', text: '#f2f5f7', soft: '#9fb0bf', panel: '#0c1014' } : { ground: '#d3d6cf', road: '#ffffff', edge: '#8f9690', text: '#0b0e11', soft: '#3c454d', panel: '#f4f3ef' };
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = ink.ground; g.fillRect(0, 0, W, H);
    g.save();
    g.beginPath(); g.rect(SIDE, 0, W - SIDE, H); g.clip();
    // ahead is up: the way it faces, (sin yaw, cos yaw), goes to -y, and what is on its right, (-cos yaw, sin yaw), to +x
    const s = Math.sin(t.yaw) * k, c = Math.cos(t.yaw) * k;
    g.setTransform(-c, -s, s, -c, cx, cy);
    g.translate(-t.x, -t.z);
    g.lineCap = g.lineJoin = 'round';
    const near = this.streets().filter((l) => l.box[0] < t.x + wide && l.box[2] > t.x - wide && l.box[1] < t.z + wide && l.box[3] > t.z - wide);
    for (const [colour, more] of [[ink.edge, 2.4], [ink.road, 0]] as const) {
      g.strokeStyle = colour;
      for (const l of near) { g.lineWidth = l.wide + more; g.beginPath(); for (let i = 0; i < l.p.length; i += 2) if (i) g.lineTo(l.p[i], l.p[i + 1]); else g.moveTo(l.p[i], l.p[i + 1]); g.stroke(); }
    }
    for (const q of t.stories?.all ?? []) { g.fillStyle = t.stories!.found.has(q) ? '#b7a98a' : '#f0a81c'; g.strokeStyle = '#ffffff'; g.lineWidth = 1.6; g.beginPath(); g.arc(q.x, q.z, 5, 0, 7); g.fill(); g.stroke(); }
    const e = t.errand;
    if (e) {
      for (const [colour, w] of [['#0d47a8', 7.5], ['#3b8bff', 5]] as const) { g.strokeStyle = colour; g.lineWidth = w; g.beginPath(); for (let i = 0; i < e.line.length; i += 2) if (i) g.lineTo(e.line[i], e.line[i + 1]); else g.moveTo(e.line[i], e.line[i + 1]); g.stroke(); }
      // where to: on the map, or at its edge while still off it
      const dx = e.x - t.x, dz = e.z - t.z, u = Math.max(-(W - SIDE) / 2 + 30, Math.min((W - SIDE) / 2 - 30, -c * dx + s * dz)), v = Math.max(100 - cy, Math.min(H - cy - 10, -s * dx - c * dz));
      g.setTransform(1, 0, 0, 1, cx + u, cy + v);
      g.fillStyle = '#e0352b'; g.strokeStyle = '#ffffff'; g.lineWidth = 4; g.beginPath(); g.arc(0, -26, 17, Math.PI * 0.86, Math.PI * 2.14); g.lineTo(0, 4); g.closePath(); g.stroke(); g.fill();
      g.fillStyle = '#ffffff'; g.beginPath(); g.arc(0, -26, 6.5, 0, 7); g.fill();
    }
    g.setTransform(1, 0, 0, 1, cx, cy);
    g.fillStyle = 'rgba(40,120,240,0.20)'; g.beginPath(); g.arc(0, 0, 40, 0, 7); g.fill();
    g.fillStyle = '#2878f0'; g.strokeStyle = '#ffffff'; g.lineWidth = 5; g.beginPath(); g.moveTo(0, -25); g.lineTo(18, 19); g.lineTo(0, 9); g.lineTo(-18, 19); g.closePath(); g.stroke(); g.fill();
    g.restore();
    // the street, over the top of the map
    if (t.street) {
      let size = 46;
      g.textBaseline = 'middle'; g.textAlign = 'center';
      do g.font = `600 ${size}px ${FACE}`; while (g.measureText(t.street).width > W - SIDE - 36 && (size -= 2) > 20);
      g.fillStyle = ink.panel; g.globalAlpha = 0.9; g.fillRect(SIDE, 0, W - SIDE, 66); g.globalAlpha = 1;
      g.fillStyle = ink.text; g.fillText(t.street, cx, 33, W - SIDE - 24);
    }
    g.fillStyle = ink.panel; g.fillRect(0, 0, SIDE, H);
    g.fillStyle = ink.text; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    // how warm it is: on the day one has asked for, or on the world's own
    const warm = this.app.now?.record.temperature_2m ?? this.app.doc.weather?.temperature_2m;
    if (warm !== undefined && warm !== null) { const f = /^(US|LR)$/i.test(this.app.doc.place.cc ?? ''); g.font = `600 40px ${FACE}`; g.fillText(`${Math.round(f ? warm * 1.8 + 32 : warm)}\u00b0`, SIDE / 2 + 5, H * 0.13); }
    g.font = `700 138px ${FACE}`; g.fillText(String(Math.round(Math.abs(t.v) * (t.miles ? 2.237 : 3.6))), SIDE / 2, H * 0.52, SIDE - 16);
    g.fillStyle = ink.soft; g.font = `700 44px ${FACE}`; g.fillText(t.miles ? 'mph' : 'km/h', SIDE / 2, H * 0.67);
    const m = Math.round((((t.hour % 24) + 24) % 24) * 60) % 1440;
    g.fillStyle = ink.text; g.font = `700 48px ${FACE}`; g.fillText(e ? reach(e.left, t.miles) : `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`, SIDE / 2, H * 0.90);
  }

  dispose(): void { this.tex.dispose(); this.mesh.geometry.dispose(); (this.mesh.material as THREE.Material).dispose(); this.mesh.removeFromParent(); }
}
