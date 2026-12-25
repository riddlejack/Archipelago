// What floats over the world: photo prints standing where they were taken, and names on what has one.
import * as THREE from 'three/webgpu';
import type { PhotoDoc, WorldDoc } from './load';
import { Horizon } from './horizon';
import type { Asked, Seen } from './in-sight';
import { OUT } from './roofs';
import type { Terrain } from './terrain';

const V = THREE.Vector3;
const el = <K extends keyof HTMLElementTagNameMap>(tag: K, cls: string, parent: HTMLElement): HTMLElementTagNameMap[K] => {
  const e = document.createElement(tag);
  e.className = cls;
  parent.append(e);
  return e;
};

/** The CSS matrix that lays a w by h box on four corners of the window (top left, top right, bottom right, bottom left). */
export function onto(w: number, h: number, q: [number, number][]): string | null {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2, dx2 = x3 - x2, dy1 = y1 - y2, dy2 = y3 - y2, sx = x0 - x1 + x2 - x3, sy = y0 - y1 + y2 - y3;
  const det = dx1 * dy2 - dx2 * dy1;
  if (Math.abs(det) < 1e-6) return null;
  const g = (sx * dy2 - dx2 * sy) / det, k = (dx1 * sy - sx * dy1) / det;
  const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3, d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
  const m = [a / w, d / w, 0, g / w, b / h, e / h, 0, k / h, 0, 0, 1, 0, x0, y0, 0, 1];
  return m.every(Number.isFinite) ? `matrix3d(${m.map((v) => v.toFixed(8)).join(',')})` : null;
}

interface Print { d: PhotoDoc; img: HTMLImageElement; at: THREE.Vector3; q: THREE.Quaternion; hidden: number; shown: number }
interface Name { e: HTMLElement; at: THREE.Vector3; kind: string; weight: number; clear: number; /** the picture shows it: 1 yes, 0 something stands before it, -1 not asked since it came into view */ drawn: number; /** what the picture said of it last */ said?: Seen; w: number; /** how far it stands out of what lies round it, metres */ tall: number }

export class Marks {
  readonly root: HTMLElement;
  private readonly wires: SVGPathElement;
  private readonly prints: Print[] = [];
  private readonly names: Name[] = [];
  private tick = 0;
  labels = true;
  /** the photo being looked through, whose print would only be in the way */
  through: PhotoDoc | null = null;
  onOpen: (d: PhotoDoc) => void = () => {};
  /** What the last picture shows at each of these spots (in-sight.ts); null while it is busy. */
  drawn: ((at: Asked[]) => Promise<Seen[] | null> | null) | null = null;

  constructor(doc: WorldDoc, private readonly land: Terrain, url: (f: string) => string, parent: HTMLElement) {
    this.root = el('div', 'marks', parent);
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
    this.wires = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    svg.append(this.wires);
    this.root.append(svg);
    for (const d of doc.photos) {
      const img = el('img', 'print', this.root);
      img.src = url(d.thumb ?? d.file);
      img.alt = d.title ? `Photo: ${d.title}` : 'A photo taken here';
      img.draggable = false;
      img.addEventListener('click', () => this.onOpen(d));
      const p = d.pose, q = new THREE.Quaternion().setFromEuler(new THREE.Euler((p.pitch * Math.PI) / 180, (-p.yaw * Math.PI) / 180, (-p.roll * Math.PI) / 180, 'YXZ'));
      this.prints.push({ d, img, at: new V(...p.position), q, hidden: 0, shown: 0 });
    }
    const add = (name: string, kind: string, x: number, y: number, z: number, weight: number) => {
      const e = el('div', `name of-${kind}`, this.root);
      e.textContent = name;
      this.names.push({ e, at: new V(x, y, z), kind, weight, clear: 0, drawn: -1, w: name.length * 6.6 + 14, tall: -1 });
    };
    for (const p of doc.peaks ?? []) add(p.name, 'peak', p.x, p.y, p.z, 3 + (p.elevation ?? 0) / 4000);
    for (const s of doc.stories ?? []) if (s.title) add(s.title, 'spot', s.x, s.y + 2.2, s.z, 1.5);
    for (const l of doc.labels) if (!(doc.peaks ?? []).some((p) => p.name === l.name)) add(l.name, l.kind === 'building' ? 'building' : 'spot', l.x, l.y, l.z, l.kind === 'building' ? 2 : 1);
  }

  update(cam: THREE.PerspectiveCamera, w: number, h: number, dt: number): void {
    const p = new V(), k = 1 - Math.exp(-dt * 8);
    const toScreen = (v: THREE.Vector3): [number, number, number] => {
      p.copy(v).applyMatrix4(cam.matrixWorldInverse);
      const z = -p.z;
      p.applyMatrix4(cam.projectionMatrix);
      return [(p.x * 0.5 + 0.5) * w, (0.5 - p.y * 0.5) * h, z];
    };
    let wires = '';
    const n = ++this.tick;
    this.prints.forEach((r, i) => {
      const dist = cam.position.distanceTo(r.at);
      if ((n + i) % 12 === 0) r.hidden = dist > 8 && dist < 20000 && !this.sees(cam.position, r.at) ? 1 : 0;
      const want = r.d === this.through || dist < 2.5 ? 0 : 1;
      r.shown += (want - r.shown) * k;
      if (r.shown < 0.02) { r.img.style.display = 'none'; return; }
      // as big as the photo's own view a little way ahead, and never too small to find
      const t = Math.tan((r.d.pose.vfov * Math.PI) / 360), a = r.d.width / r.d.height;
      const D = Math.max(0.9, (dist * Math.tan((cam.fov * Math.PI) / 360) * 2 * 62) / h / (2 * t));
      const c = [[-1, 1], [1, 1], [1, -1], [-1, -1]].map(([x, y]) => toScreen(new V(x * t * a, y * t, -1).multiplyScalar(D).applyQuaternion(r.q).add(r.at)));
      const o = toScreen(r.at);
      const m = c.every((q) => q[2] > 0.3) ? onto(240, 240 / a, c.map((q) => [q[0], q[1]]) as [number, number][]) : null;
      if (!m) { r.img.style.display = 'none'; return; }
      Object.assign(r.img.style, { display: '', width: '240px', height: `${240 / a}px`, transform: m, opacity: String(r.shown * (r.hidden ? 0.55 : 1)) });
      if (o[2] > 0.3) for (const q of c) wires += `M${o[0].toFixed(1)} ${o[1].toFixed(1)}L${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
    });
    this.wires.setAttribute('d', wires);

    Horizon.roofs?.more();
    const boxes: [number, number, number, number][] = [];
    const list: { n: Name; x: number; y: number; s: number; z: number }[] = [];
    this.names.forEach((m, i) => {
      const s = toScreen(m.at), d = m.at.distanceTo(cam.position);
      const reach = m.kind === 'peak' ? 60000 : m.kind === 'building' ? 5000 : 160;
      const inside = this.labels && s[2] > 1 && d < reach && d > (m.kind === 'spot' ? 4 : 40) && s[0] > 20 && s[0] < w - 20 && s[1] > 30 && s[1] < h - 90 && (m.kind === 'spot' || (this.tall(m) / d) * h > 8 * 2 * Math.tan((cam.fov * Math.PI) / 360)); // (nor what is less than 8 pixels tall: a mound five kilometers off)
      if (inside && (n + i) % 10 === 0) m.clear = this.sees(cam.position, m.at) ? 1 : 0;
      if (inside && m.clear) list.push({ n: m, x: s[0], y: s[1], s: m.weight - Math.log10(d) * 0.8, z: s[2] });
      else { m.e.toggleAttribute('data-on', false); m.drawn = -1; }
    });
    list.sort((a, b) => b.s - a.s);
    if (n % 9 === 0 && this.drawn) this.look(list, this.drawn, (m) => { const [x, y] = toScreen(new V(m.at.x, m.at.y - 0.3 * this.tall(m), m.at.z)); return [x, y]; });
    let shown = 0;
    for (const { n: m, x, y } of list) {
      if (this.drawn && m.drawn < 1) { m.e.toggleAttribute('data-on', false); continue; }
      const b: [number, number, number, number] = [x - m.w / 2, y - 34, x + m.w / 2, y - 10];
      const free = shown < 14 && !boxes.some((q) => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]);
      m.e.toggleAttribute('data-on', free); // (it comes slowly and goes at once: one that lingers would lie over the next)
      if (!free) continue;
      shown++;
      boxes.push(b);
      m.e.style.transform = `translate(${x.toFixed(1)}px,${(y - 12).toFixed(1)}px) translate(-50%,-100%)`;
    }
  }

  /** Whatever was drawn at a name's own spot and is far nearer than what it names hides it: a rock in one's face, a bush, a bus. A bit of sky between leaves is not the
   *  thing either: some of it has to be there. */
  private look(list: { n: Name; x: number; y: number; z: number }[], ask: NonNullable<Marks['drawn']>, low: (m: Name) => [number, number]): void {
    // (a church's front stands far before its middle, where its name is; a name for a spot on the ground floats over it, with whatever lies behind)
    const some = list.slice(0, 64).map(({ n, x, y, z }) => ({ n, x, y, z, from: n.kind === 'building' ? 0.45 : 0.7, to: n.kind === 'spot' ? 1e9 : 1.5, low: n.kind === 'building' ? low(n) : ([x, y] as const) }));
    void ask(some)?.then((all) => all?.forEach((s, i) => { const { n: m } = some[i]; m.said = s; m.drawn = s.open > 0.55 && s.there > 0 ? 1 : 0; }));
  }

  private tall(m: Name): number {
    if (m.tall >= 0) return m.tall;
    const { x, y, z } = m.at, round = m.kind === 'peak' ? 1200 : 0;
    let sum = 0;
    for (let k = 0; k < 8; k++) sum += this.land.height(x + round * Math.cos((k * Math.PI) / 4), z + round * Math.sin((k * Math.PI) / 4)) / 8;
    return (m.tall = Math.max(0, y - sum));
  }

  private sees(a: THREE.Vector3, b: THREE.Vector3): boolean {
    // step by step from the eye, short ones first: a wall in one's face is as high as a mountain
    const all = a.distanceTo(b);
    for (let d = 1.5; d < all * 0.985; d += Math.max(1.5, d * 0.05)) {
      const t = d / all;
      if (a.y + (b.y - a.y) * t < this.land.height(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t) - 0.5) return false;
    }
    // Houses hide a name too, all but the one it belongs to: that is what lies under it without a gap, for 25 metres, or for 70 where it is no higher than the name.
    const roofs = Horizon.roofs, far = Math.hypot(b.x - a.x, b.z - a.z);
    if (!roofs) return true;
    for (let own = true, m = Math.min(far, far < 1 ? 0 : reach(a, b) * far); m > 3; m -= 3) {
      const t = m / far, roof = roofs.roughly(a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t), over = roof > a.y + (b.y - a.y) * t;
      own &&= over && (far - m < 25 || (far - m < 70 && roof < b.y + 3));
      if (over && !own) return false;
    }
    return true;
  }
}

/** How far along the way from `a` to `b` the houses are known (roofs.ts looks 1200 metres out). */
function reach(a: THREE.Vector3, b: THREE.Vector3): number {
  const out = (p: number, q: number) => (Math.abs(q) <= OUT || p === q ? 1 : (Math.sign(q) * OUT - p) / (q - p));
  return Math.max(0, Math.min(1, out(a.x, b.x), out(a.z, b.z)));
}
