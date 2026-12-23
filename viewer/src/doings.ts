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
import type { Doable } from './person-gait';
import { hash } from './roads';
import { byHour } from './traffic';

/** how far parties are drawn */
const REACH = 250;
/** metres the eye may go before everybody is gone through again, and faster than which nobody goes */
const SLACK = 12, FAST = 10;

export interface Kept { party: Party; /** they are there once so many of their spot's people are, 0 to 1 of the busiest hour */ from: number; table: number[]; here: boolean; /** how far off they are, less how far they spread */ d: number; /** a luck of their own, for who is drawn of a crowd too large for it */ luck: number; /** how high the ground is where they stay */ y: number; /** seconds before which they cannot have come into reach */ until: number }

export class Doings {
  readonly group: THREE.Group;
  /** how many there can be, in the busiest hour of each doing, and how many there are now */
  size = 0;
  here = 0;
  private readonly all: Kept[] = [];
  private readonly near: Kept[] = [];
  /** those within reach of where the eye was when they were last gone through, and when and with how wide a view that was */
  private some: Kept[] = [];
  private readonly from = { x: Infinity, z: 0, t: 0, far: 0 };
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
    const rank = (d: string): number => (/^(bench|guard|photo)$/.test(d) ? 0 : /^(football|basketball|tennis|market)$/.test(d) ? 1 : /^(stroll|play|swim|wade|paddle|surf|hike|jog|cycle|ride|promenade|climb|row|ski|skate)$/.test(d) ? 3 : 2);
    folk.spots.map((spot, i) => ({ spot, i })).sort((a, b) => rank(a.spot.do) - rank(b.spot.do) || a.i - b.i).forEach(({ spot, i }) => {
      if (!(spot.n > 0)) return;
      const table = folk.hours[spot.hours] ?? folk.hours.street, key = i * 7919 + 17, parties = [...settle(c, spot, key), ...games(c, spot, key), ...travel(c, spot, key)];
      if (!table) return;
      let n = 0;
      parties.forEach((party, k) => { const m = party.people.length; this.all.push({ party, from: (n + m * hash(k, key)) / spot.n, table, here: false, d: 0, luck: Math.sqrt(hash(k, key + 2)), y: NaN, until: -Infinity }); n += m; });
      this.size += n;
    });
    for (const { party } of this.all) if (!party.find) for (const p of party.people) p.brace = this.footing(p);
    this.hour(hour);
  }

  /** How somebody stands who stands on a slope: by which way it climbs as they face. */
  private footing(p: PersonAt): Doable | undefined {
    const e = 0.35, h = (x: number, z: number): number => this.site.height(p.x + x, p.z + z), gx = (h(e, 0) - h(-e, 0)) / (2 * e), gz = (h(0, e) - h(0, -e)) / (2 * e);
    if (gx * gx + gz * gz < 0.13 * 0.13) return undefined;
    const ahead = gx * Math.sin(p.yaw) + gz * Math.cos(p.yaw), left = gx * Math.cos(p.yaw) - gz * Math.sin(p.yaw);
    return Math.abs(ahead) > Math.abs(left) ? (ahead > 0 ? 'slopeUp' : 'slopeDown') : left > 0 ? 'slopeL' : 'slopeR';
  }

  /** Move the clock: who is out follows the hour. */
  hour(h: number): void {
    this.here = 0;
    this.from.x = Infinity;
    for (const k of this.all) if ((k.here = k.from < byHour(k.table, h))) this.here += k.party.people.length;
  }

  /** Those near enough to be seen, by now. Which of them are drawn is for the street to say, which has its walkers to draw too. */
  about(camera: THREE.PerspectiveCamera, time: number): Kept[] {
    const { near } = this, e = camera.position, zoom = Math.tan((25 * Math.PI) / 180) / Math.tan((camera.fov * Math.PI) / 360), far = REACH * Math.max(1, zoom);
    camera.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(this.m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), camera.coordinateSystem, camera.reversedDepth);
    near.length = 0;
    // whoever stays put is gone through again only when the eye has moved; whoever goes about, when they could have got here
    const f = this.from;
    if (Math.hypot(e.x - f.x, e.z - f.z) > SLACK || time < f.t || far > f.far) {
      f.x = e.x; f.z = e.z; f.t = time; f.far = far;
      this.some = this.all.filter((k) => { const p = k.party; k.until = -Infinity; return (k.here || p.stays) && (p.find || Math.hypot(p.x - e.x, p.z - e.z) < far + p.r + SLACK); });
    }
    for (const k of this.some) {
      const p = k.party;
      if (p.find) { if (time < k.until) continue; p.find(time); }
      const dx = p.x - e.x, dz = p.z - e.z, most = far + p.r, q = dx * dx + dz * dz;
      if (q > most * most) { if (p.find) k.until = time + Math.max(0, Math.sqrt(q) - most - SLACK) / FAST; continue; }
      const d = Math.sqrt(q) - p.r;
      // out of view and too far off for a shadow to reach in
      if (d > 40) {
        if (p.find || k.y !== k.y) k.y = this.site.height(p.x, p.z);
        this.ball.center.set(p.x, k.y, p.z); this.ball.radius = p.r + 3;
        if (!this.frustum.intersectsSphere(this.ball)) continue;
      }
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
}
