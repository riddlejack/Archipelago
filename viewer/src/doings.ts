// The people of a place and what they are doing there: sitting outside cafes, on the beach, at the market, up the path.
// The builder says who, where and how many (folk.ts); here parties are made up from seeds, and each frame those near
// enough to see are put where the clock says they are.
import * as THREE from 'three/webgpu';
import type { FolkDoc } from './folk';
import { Things } from './doings-gear';
import { Hands, type Party } from './doings-cast';
import { games } from './doings-games';
import { settle, type Ctx } from './doings-lay';
import { travel } from './doings-lines';
import type { Site } from './doings-site';
import type { People, PersonAt } from './people';
import { hash } from './roads';
import { byHour } from './traffic';

/** how far parties are drawn, how many people of them at most, and how far their things show without them */
const REACH = 250, MOST = 480;

interface Kept { party: Party; /** they are there once so many of their spot's people are, 0 to 1 of the busiest hour */ from: number; table: number[]; here: boolean; d: number }

export class Doings {
  readonly group: THREE.Group;
  /** how many there can be, in the busiest hour of each doing, and how many there are now */
  size = 0;
  here = 0;
  private readonly all: Kept[] = [];
  private readonly near: Kept[] = [];
  private readonly things = new Things();
  private readonly hands: Hands;
  private readonly frustum = new THREE.Frustum();
  private readonly m = new THREE.Matrix4();
  private readonly ball = new THREE.Sphere();

  constructor(readonly folk: FolkDoc, people: People, private readonly site: Site, cc: string, sun: number, hour: number) {
    this.group = this.things.group;
    this.hands = new Hands(people, this.things);
    const c: Ctx = { site, people, things: this.things, folk, cc, sun };
    // whoever needs a particular place comes first, and those who go about step round them
    const rank = (d: string): number => (/^(bench|guard|photo)$/.test(d) ? 0 : /^(football|basketball|tennis|market)$/.test(d) ? 1 : /^(stroll|play|swim|paddle|surf|hike|jog|cycle|ride|promenade|climb|row|ski|skate)$/.test(d) ? 3 : 2);
    folk.spots.map((spot, i) => ({ spot, i })).sort((a, b) => rank(a.spot.do) - rank(b.spot.do) || a.i - b.i).forEach(({ spot, i }) => {
      if (!(spot.n > 0)) return;
      const table = folk.hours[spot.hours] ?? folk.hours.street, key = i * 7919 + 17, parties = [...settle(c, spot, key), ...games(c, spot, key), ...travel(c, spot, key)];
      if (!table) return;
      let n = 0;
      parties.forEach((party, k) => { const m = party.people.length; this.all.push({ party, from: (n + m * hash(k, key)) / spot.n, table, here: false, d: 0 }); n += m; });
      this.size += n;
    });
    this.hour(hour);
  }

  /** Move the clock: who is out follows the hour. */
  hour(h: number): void {
    this.here = 0;
    for (const k of this.all) if ((k.here = k.from < byHour(k.table, h))) this.here += k.party.people.length;
  }

  /** Put everybody near enough where they are, add them to `out`, and draw what they have with them. */
  update(camera: THREE.PerspectiveCamera, time: number, out: PersonAt[]): void {
    const { near, things, hands } = this, e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), far = REACH * Math.max(1, zoom);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    near.length = 0;
    for (const k of this.all) {
      const p = k.party;
      if (!k.here && !p.stays) continue;
      p.find?.(time);
      const d = Math.hypot(p.x - e.x, p.z - e.z) - p.r;
      if (d > far) continue;
      // out of view and too far off for a shadow to reach in
      this.ball.center.set(p.x, this.level(p), p.z); this.ball.radius = p.r + 3;
      if (d > 40 && !this.frustum.intersectsSphere(this.ball)) continue;
      k.d = d;
      near.push(k);
    }
    near.sort(NEARER);
    things.begin(camera);
    hands.time = time;
    let n = 0;
    for (const k of near) {
      const p = k.party;
      p.stays?.(time, hands);
      if (!k.here || n + p.people.length > MOST) continue;
      p.move(time);
      p.show?.(time, hands);
      n += p.people.length;
      for (const q of p.people) out.push(q);
    }
    things.end();
  }
  private level(p: Party): number { return this.site.height(p.x, p.z); }
}
const NEARER = (a: Kept, b: Kept): number => a.d - b.d;
