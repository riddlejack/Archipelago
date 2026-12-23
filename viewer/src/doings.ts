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

/** how far parties are drawn */
const REACH = 250;

export interface Kept { party: Party; /** they are there once so many of their spot's people are, 0 to 1 of the busiest hour */ from: number; table: number[]; here: boolean; /** how far off they are, less how far they spread */ d: number; /** a luck of their own, for who is drawn of a crowd too large for it */ luck: number }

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
      parties.forEach((party, k) => { const m = party.people.length; this.all.push({ party, from: (n + m * hash(k, key)) / spot.n, table, here: false, d: 0, luck: Math.sqrt(hash(k, key + 2)) }); n += m; });
      this.size += n;
    });
    this.hour(hour);
  }

  /** Move the clock: who is out follows the hour. */
  hour(h: number): void {
    this.here = 0;
    for (const k of this.all) if ((k.here = k.from < byHour(k.table, h))) this.here += k.party.people.length;
  }

  /** Those near enough to be seen, by now. Which of them are drawn is for the street to say, which has its walkers to draw too. */
  about(camera: THREE.PerspectiveCamera, time: number): Kept[] {
    const { near } = this, e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), far = REACH * Math.max(1, zoom);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    near.length = 0;
    for (const k of this.all) {
      const p = k.party;
      if (!k.here && !p.stays) continue;
      p.find?.(time);
      const dx = p.x - e.x, dz = p.z - e.z, most = far + p.r, q = dx * dx + dz * dz;
      if (q > most * most) continue;
      const d = Math.sqrt(q) - p.r;
      // out of view and too far off for a shadow to reach in
      this.ball.center.set(p.x, this.level(p), p.z); this.ball.radius = p.r + 3;
      if (d > 40 && !this.frustum.intersectsSphere(this.ball)) continue;
      k.d = d;
      near.push(k);
    }
    return near;
  }
  /** Put these where they are, add them to `out`, and draw what they have with them, and what stays there when nobody is. */
  show(camera: THREE.PerspectiveCamera, time: number, drawn: (k: Kept) => boolean, out: PersonAt[]): void {
    const { near, things, hands } = this;
    things.begin(camera);
    hands.time = time;
    for (const k of near) {
      const p = k.party;
      p.stays?.(time, hands);
      if (!k.here || !drawn(k)) continue;
      p.move(time);
      p.show?.(time, hands);
      for (const q of p.people) out.push(q);
    }
    things.end();
  }
  private level(p: Party): number { return this.site.height(p.x, p.z); }
}
