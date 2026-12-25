// Which squares of a wall are cut finer, and when: the more, the nearer the eye. The cutting itself (hew.ts) takes 25 thousandths of a second for a
// square, and a second for a large one, and somebody who comes down to the rim of the Grand Canyon needs two hundred of them. On the page's own thread
// that was seconds of standing still. A worker does it instead (hew-worker.ts), and a square that is done takes the place of the coarser one, one to a
// frame, or all at once where the eye has jumped. A picture that has to have everything in it waits for them (`ready`): it is the same as before.
//
// Switch: ?hewn=here cuts on the page's thread, as a browser does that can't start the worker.
import * as THREE from 'three/webgpu';
import { fine } from './cliff-sums';
import Hewer from './hew-worker?worker&inline';
import { Hew, REST, loose, meet, widthOf, type Cut, type Known, type Rock, type Wall } from './hew';
import type { HewAnswer, HewAsk } from './hew-worker';

/** metres from the eye within which a square is at most so wide */
const RINGS: readonly [number, number][] = [[24, 0.15], [45, 0.3], [130, 0.65], [220, 1.3], [360, 2.6]];
/** and past those, out to where a ledge is still a few pixels of an outline; a mesh coarser than that keeps its own squares */
const AFAR: readonly [number, number] = [950, 1.1], COARSE = 2.4;
const CUTS = 8, FINE = 0.6;
const TRIANGLES = 700_000;
/** squares the worker has at once: the one it cuts, and the next */
const DEEP = 2;

interface Tile {
  mesh: THREE.Mesh; which: number;
  /** the mesh as it came, how wide its squares are, and into how many each is cut now (0: left as it came, 1: carved but not cut) */
  plain: THREE.BufferGeometry; cell: number; cuts: number;
  box: number[];
}

export class Hewn {
  private readonly tiles: Tile[] = [];
  /** it comes away in blocks, and those have chips at every size */
  private readonly free: boolean;
  private readonly last = new THREE.Vector3(1e9, 0, 0);
  private todo: Tile[] = [];
  /** triangles that have been added */
  triangles = 0;
  private worker: Worker | null = null;
  /** does the same on the page, where there is no worker */
  private hew: Hew | null = null;
  private asked = 0;
  private readonly out = new Map<number, { t: Tile; cuts: number }>();
  private readonly come: { t: Tile; cut: Cut; cuts: number }[] = [];
  /** whoever waits for the next answer */
  private waits: (() => void)[] = [];
  /** the eye has jumped, and what comes goes in at once */
  private hurry = false;
  /** a picture is being made ready from here, whatever eye the page draws for meanwhile */
  private from: THREE.Vector3 | null = null;

  /** `changed` is told of every tile that gets another mesh. */
  constructor(private readonly wall: Wall, private readonly changed: (from: THREE.BufferGeometry, to: THREE.BufferGeometry) => void) {
    const q = new URLSearchParams(location.search);
    this.free = loose(wall.doc);
    if (typeof Worker !== 'undefined' && q.get('hewn') !== 'here' && q.get('aside') !== 'off') try {
      this.worker = new Hewer();
      this.worker.onmessage = (e: MessageEvent<HewAnswer>) => this.took(e.data);
      this.worker.onerror = () => this.alone();
      this.worker.postMessage({ wall } satisfies HewAsk);
    } catch { this.worker = null; }
    if (!this.worker) this.hew = new Hew(wall);
  }

  add(mesh: THREE.Mesh, far: Float32Array): void {
    const g = mesh.geometry, rock = this.rock(g, far), b = g.boundingBox!;
    this.tiles.push({ mesh, which: this.tiles.length, plain: g, cell: widthOf(rock.at, rock.idx), cuts: 0, box: [...b.min.toArray(), ...b.max.toArray()] });
    this.fars.push(far);
    if (this.worker) this.worker.postMessage({ rock } satisfies HewAsk); else this.hew!.add(rock);
  }
  private readonly fars: Float32Array[] = [];

  private rock(g: THREE.BufferGeometry, far: Float32Array): Rock {
    const all = (n: string) => { const a = g.getAttribute(n) as THREE.BufferAttribute | undefined; return a ? [{ name: n, a: a.array as Known['a'], w: a.itemSize, norm: a.normalized }] : []; };
    return { at: g.getAttribute('position').array as Float32Array, idx: fine(g), far, rest: [...REST, 'bk'].flatMap(all) };
  }

  /** The worker is gone: the page cuts from now on. */
  private alone(): void {
    if (this.hew) return;
    this.worker?.terminate();
    this.worker = null;
    this.hew = new Hew(this.wall);
    this.tiles.forEach((t, i) => this.hew!.add(this.rock(t.plain, this.fars[i])));
    this.todo = [...[...this.out.values()].map((q) => q.t).filter((t) => !this.todo.includes(t)), ...this.todo];
    this.out.clear();
    this.wake();
  }

  private wake(): void { for (const f of this.waits.splice(0)) f(); }

  private took({ id, cut, error }: HewAnswer): void {
    const q = this.out.get(id);
    if (!q) return;
    this.out.delete(id);
    if (cut) this.come.push({ ...q, cut }); else console.warn(`a wall stays as it came: ${error}`);
    this.hand();
    this.wake();
  }

  /** Give the worker what is to be cut next. */
  private hand(): void {
    while (this.worker && this.out.size < DEEP) {
      const t = this.todo.find((q) => ![...this.out.values()].some((o) => o.t === q)); // (one that is being cut and has to be cut again waits: its answers must not pass each other)
      if (!t) return;
      this.todo.splice(this.todo.indexOf(t), 1);
      if (!t.cuts) { this.come.push({ t, cuts: 0, cut: null as never }); continue; }
      const id = ++this.asked;
      this.out.set(id, { t, cuts: t.cuts });
      this.worker.postMessage({ id, which: t.which, cuts: Uint8Array.from(this.tiles, (q) => q.cuts) } satisfies HewAsk);
    }
  }

  /** Cuts what the eye has come near. */
  update(eye: THREE.Vector3): void {
    if (this.from) { if (this.from.distanceTo(eye) > 0.01) { this.put(); return; } this.from = null; }
    this.want(eye);
    if (this.hew) {
      do {
        const t = this.todo.shift();
        if (!t) break;
        this.set(t, t.cuts ? this.hew.finer(t.which, this.tiles.map((q) => q.cuts)) : null);
      } while (this.hurry);
      if (!this.todo.length) this.hurry = false;
      return;
    }
    this.hand();
    this.put();
  }

  /** What has come takes its place. */
  private put(): void {
    do {
      const q = this.come.shift();
      if (!q) break;
      if (q.t.cuts === q.cuts) this.set(q.t, q.cuts ? q.cut : null); // (else it is wanted otherwise by now, and waits for that)
    } while (this.hurry);
    if (!this.busy) this.hurry = false;
  }

  /** Whether some of what is wanted is still to come. */
  get busy(): boolean { return !!(this.todo.length || this.out.size || this.come.length); }

  /** All that is to be seen from a place, cut. `alone`: until `update` comes for that eye, no other one changes it. Says whether anything had to be. */
  async ready(eye: THREE.Vector3, alone: boolean): Promise<boolean> {
    if (alone) this.from = eye.clone();
    this.want(eye);
    const some = this.busy, at = this.last.clone();
    if (this.hew) return some; // (`update` cuts it)
    this.hurry = true;
    this.hand();
    for (this.put(); this.busy && this.last.equals(at); this.put()) { this.hurry = true; if (this.hew) break; if (!this.come.length) await new Promise<void>((ok) => this.waits.push(ok)); }
    return some;
  }

  /** The page's own eye counts again. */
  let(): void { this.from = null; }

  /** Which are to be cut, and how fine, for an eye that has gone some way. */
  private want(eye: THREE.Vector3): void {
    const step = this.last.distanceTo(eye);
    if (step <= 6) return;
    if (step > 40) this.hurry = true;
    this.last.copy(eye);
    let sum = 0;
    const want = this.tiles.map((t) => ({ t, d: Math.max(0, t.plain.boundingBox!.distanceToPoint(eye)) })).sort((a, b) => a.d - b.d).map(({ t, d }) => {
      // (what has been cut stays so a little longer than it takes to be cut)
      const back = t.cuts ? 1.15 : 1, ring = RINGS.find(([r]) => d < r * back) ?? (d < AFAR[0] * back ? AFAR : undefined);
      let cuts = ring ? 1 : 0;
      // (a mesh in courses that came this fine has all its ledges, and near-face.ts cuts it for its grain: squares of a hand's breadth, thousands to a stride, left that no reach)
      while (ring && (this.free || t.cell > FINE) && (ring !== AFAR || t.cell < COARSE) && cuts < CUTS && t.cell / cuts > ring[1] * 1.4) cuts *= 2;
      const n = (fine(t.plain).length / 3) * cuts * cuts;
      if (cuts > 1 && sum + n > TRIANGLES) cuts = 1; else if (cuts > 1) sum += n;
      return { t, cuts };
    });
    this.triangles = sum;
    const turned = want.filter(({ t, cuts }) => t.cuts !== cuts).map(({ t }) => t);
    if (!turned.length) return;
    for (const { t, cuts } of want) t.cuts = cuts;
    // whoever meets one of them has to meet its new edge
    const again = new Set(want.filter(({ t }) => turned.includes(t) || (t.cuts && turned.some((q) => meet(q.box, t.box)))).map(({ t }) => t));
    this.todo = [...again, ...this.todo.filter((t) => !again.has(t))];
  }

  private set(t: Tile, cut: Cut | null): void {
    const was = t.mesh.geometry, g = cut ? shape(cut) : t.plain;
    if (was === g) return;
    t.mesh.geometry = g;
    this.changed(was, g);
    if (was !== t.plain) was.dispose();
  }
}

function shape({ at, idx, rest, box, ball }: Cut): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(at, 3));
  for (const q of rest) g.setAttribute(q.name, new THREE.BufferAttribute(q.a, q.w, q.norm));
  g.setIndex(new THREE.BufferAttribute(idx, 1));
  g.boundingBox = new THREE.Box3(new THREE.Vector3().fromArray(box), new THREE.Vector3().fromArray(box, 3));
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(ball), ball[3]);
  return g;
}
