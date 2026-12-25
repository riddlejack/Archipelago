// THE SMALL PLAN beside the photo: the houses from above, and a green cone where the camera stands. Dragging the cone moves it, dragging round it turns it.
import type { Blocks, Marks, Paper } from '../../../viewer/src/draft/paper';
import { el } from '../dom';
import type { Camera } from './view';

const D = Math.PI / 180, INK = '#131313', PAPER = '#f4f4f2', GO = '#087a3c';

export class Plan {
  private readonly cv = el('canvas');
  readonly root = el('div', { class: 'spot', role: 'group', 'aria-label': 'Where the camera stood. Drag the green cone to move it, drag around it to turn it.' }, this.cv);
  private houses: { path: Path2D } | null = null;
  private streets: { im: HTMLCanvasElement; half: number } | null = null;
  private at: [number, number] = [0, 0];
  /** meters from side to side */
  private wide = 170;
  private camera: Camera | null = null;
  private half = 25;

  constructor(private readonly on: { /** by hand: moved to, meters */ move: (x: number, z: number) => void; turn: (yaw: number) => void; done: () => void }) {
    let grip: 'move' | 'turn' | null = null, off = [0, 0];
    const spot = (e: PointerEvent): [number, number] => { const r = this.cv.getBoundingClientRect(), k = this.wide / r.width; return [this.at[0] + (e.clientX - r.left - r.width / 2) * k, this.at[1] + (e.clientY - r.top - r.height / 2) * k]; };
    this.cv.addEventListener('pointerdown', (e) => {
      if (!this.camera) return;
      e.preventDefault();
      this.cv.setPointerCapture(e.pointerId);
      const [x, z] = spot(e), { x: cx, z: cz } = this.camera;
      grip = Math.hypot(x - cx, z - cz) < this.wide * 0.13 ? 'move' : 'turn';
      off = [cx - x, cz - z];
      if (grip === 'turn') this.on.turn(Math.atan2(x - cx, cz - z) / D);
    });
    this.cv.addEventListener('pointermove', (e) => {
      if (!grip || !this.camera) return;
      const [x, z] = spot(e);
      if (grip === 'move') this.on.move(x + off[0], z + off[1]); else this.on.turn(Math.atan2(x - this.camera.x, this.camera.z - z) / D);
    });
    for (const k of ['pointerup', 'pointercancel'] as const) this.cv.addEventListener(k, () => { if (grip) { grip = null; if (this.camera) this.at = [this.camera.x, this.camera.z]; this.draw(); this.on.done(); } });
    this.cv.addEventListener('wheel', (e) => { e.preventDefault(); this.wide = Math.max(60, Math.min(1200, this.wide * Math.exp(Math.max(-60, Math.min(60, e.deltaY)) * 0.006))); this.draw(); }, { passive: false });
  }

  add(p: Paper): void {
    const near = p.marks?.find((m) => m.half < 600);
    if (near) this.streets = { im: picture(near), half: near.half };
    if (p.houses) this.houses = { path: roofs(p.houses) };
    this.draw();
  }
  /** Show where the camera stands; `half`: half of what it takes in from side to side, degrees. */
  show(c: Camera, half: number, follow = true): void {
    this.camera = c;
    this.half = half;
    if (follow || Math.max(Math.abs(c.x - this.at[0]), Math.abs(c.z - this.at[1])) > this.wide * 0.42) this.at = [c.x, c.z];
    this.draw();
  }
  private draw(): void {
    const { cv, camera: c } = this, r = Math.min(devicePixelRatio || 1, 2), w = cv.clientWidth, h = cv.clientHeight;
    if (!c || !w) return;
    if (cv.width !== Math.round(w * r)) { cv.width = Math.round(w * r); cv.height = Math.round(h * r); }
    const g = cv.getContext('2d')!, k = (cv.width / this.wide);
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.fillStyle = PAPER; g.fillRect(0, 0, cv.width, cv.height);
    g.setTransform(k, 0, 0, k, cv.width / 2 - this.at[0] * k, cv.height / 2 - this.at[1] * k);
    if (this.streets) { const s = this.streets.half; g.drawImage(this.streets.im, -s, -s, 2 * s, 2 * s); }
    if (this.houses) { g.fillStyle = INK; g.fill(this.houses.path, 'nonzero'); g.strokeStyle = PAPER; g.lineWidth = 0.8 / k * r; g.stroke(this.houses.path); }
    // the cone
    const far = this.wide * 0.4, a = (c.yaw - this.half) * D, b = (c.yaw + this.half) * D;
    g.beginPath(); g.moveTo(c.x, c.z); g.lineTo(c.x + Math.sin(a) * far, c.z - Math.cos(a) * far); g.arc(c.x, c.z, far, a - Math.PI / 2, b - Math.PI / 2); g.closePath();
    g.globalAlpha = 0.34; g.fillStyle = GO; g.fill(); g.globalAlpha = 1; g.lineWidth = (2 * r) / k; g.strokeStyle = GO; g.stroke();
    g.beginPath(); g.arc(c.x, c.z, (6 * r) / k, 0, 7); g.fill(); g.lineWidth = (2.5 * r) / k; g.strokeStyle = '#fff'; g.stroke();
  }
}

/** The houses within reach of the plan. (Closed by a line and not by closePath: Chrome goes through all of the path at each.) */
function roofs({ ring, start }: Blocks): Path2D {
  const p = new Path2D();
  for (let i = 0; i + 1 < start.length; i++) {
    const a = start[i], x = ring[2 * a], z = ring[2 * a + 1];
    if (Math.max(Math.abs(x), Math.abs(z)) > 700) continue;
    p.moveTo(x, z);
    for (let k = a + 1; k < start[i + 1]; k++) p.lineTo(ring[2 * k], ring[2 * k + 1]);
    p.lineTo(x, z);
  }
  return p;
}
function picture(m: Marks): HTMLCanvasElement {
  const c = el('canvas');
  c.width = c.height = m.n;
  const g = c.getContext('2d')!, d = g.createImageData(m.n, m.n);
  for (let i = 0; i < m.n * m.n; i++) { const v = 244 - Math.round((62 * m.px[2 * i] + 32 * m.px[2 * i + 1]) / 255); d.data.set([v, v, v - 2, 255], 4 * i); }
  g.putImageData(d, 0, 0);
  return c;
}
