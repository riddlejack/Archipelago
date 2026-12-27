// The show: the photo on the glass, the lamp passing over it, and the place coming out the other side.
import { Weather, moment, words } from './weather';
import * as THREE from 'three/webgpu';
import type { App } from './app';
import { broad, Rig, type Mode } from './controls';
import type { PhotoDoc, Pose, ViewDoc } from './load';
import { Guide } from './guide';
import { Marks } from './marks';
import { standing } from './photo';
import { upright } from './upright';
import { Errands } from './errands';
import { Horizon } from './horizon';
import { Stories } from './stories';
import { Clip, clipType } from './clip';
import { Ride } from './ride';
import { Sound } from './sound';
import { Slabs } from './slabs';
import { ASPHALT, BED, FOREST, GRASS, GRAVEL, MOWN, ROCK, SAND, SCRUB, SNOW, SOIL } from './plant-ground';
import { inside, plan, spot, Stage, type Baton } from './stage';
import { Ui } from './ui';
import { LESS } from './less';
import { kept, type Tunable } from './quality-sheet';

const HOUR = 3600000;
/** how far the place's colours lean to the photo's */
const MATCH = 0.7;
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;

/** How many metres farther one goes rather than come down in a wood, a bed or among bushes. */
const WILD = 150;
/** The same for the other kinds of ground: none on a path or a square, which is best. */
const FEET: Record<number, number> = { [ASPHALT]: 4, [MOWN]: 3, [SAND]: 4, [GRAVEL]: 4, [SNOW]: 6, [GRASS]: 12, [SOIL]: 25, [ROCK]: 25, [SCRUB]: WILD, [FOREST]: WILD, [BED]: WILD };

export class Show {
  readonly rig: Rig;
  readonly marks: Marks;
  readonly ui: Ui;
  readonly sound: Sound;
  readonly ride: Ride;
  private readonly errands: Errands;
  readonly stories: Stories;
  readonly guide: Guide;
  private readonly taken: number;
  private ms: number;
  private stick = false;
  /** somebody has said whether the day is to pass */
  private chosen = false;
  /** how bright it was outside when the photo was taken */
  private dayThen = 1;
  private comparing = false;
  private lampAt = 1;
  private run = 0;
  private anims = new Set<(dt: number) => boolean>();

  constructor(readonly app: App, back: string | null = null) {
    const { doc, src } = app, url = (f: string) => src.url(f);
    this.taken = Date.parse(doc.time.utc);
    this.ms = app.now?.ms ?? this.taken;
    this.rig = new Rig(app.camera, app.renderer.domElement, app.terrain);
    app.street.slabs = new Slabs(app.bridges.parts, app.bridges.bars);
    app.street.deep = (x, z, y) => app.water?.deep(x, z, y) ?? 0;
    this.rig.floor = (x, z, by) => app.street.footing(x, z, by);
    this.rig.depth = app.street.deep;
    this.rig.room = (x, z) => !app.street.plan?.solid(x, z) && !this.ride.wood(x, z) && !app.street.slabs?.low(x, z, app.street.footing(x, z, this.rig.pos.y - 1.65)) && inside(app.doc.rings[0], x, z) > 1;
    this.rig.crown = (x, z) => app.trees?.foliage(x, z, 2)?.[1] ?? -Infinity;
    // (only over what was laid for walking: in a wood one goes in among the leaves)
    this.rig.leafy = (x, z, y) => { const l = app.street.laid(x, z) ? app.trees?.foliage(x, z, 0.8) : null; return !!l && l[0] < y + 2 && l[1] > y + 1; };
    this.rig.rock = (x, z, y) => app.cliffs?.rock(x, z, y) ?? false;
    this.rig.house = (x, z) => (app.street.plan?.top(x, z) ?? -Infinity) > this.rig.pos.y;
    this.rig.rail = (x, z, y) => app.street.slabs?.rail(x, z, y) ?? false;
    this.rig.hurdle = (x, z, y) => this.ride.wood(x, z) || (app.street.plan?.solid(x, z) && app.street.plan.top(x, z) > y + 0.6) || (app.street.slabs?.low(x, z, y) ?? false);
    this.rig.low = (x, z) => this.ride.wood(x, z) || (app.street.plan?.top(x, z) ?? 1e9) < this.rig.pos.y + 1;
    // (what grows higher than a knee within two steps, or a young tree's leaves, would fill the picture)
    let young: Map<number, number[]> | null = null;
    const square = (x: number, z: number): number => Math.floor(x / 8) * 65536 + Math.floor(z / 8), saplings = (tree: ArrayLike<number>, young = new Map<number, number[]>()): Map<number, number[]> => {
      for (let i = 0; i < tree.length; i += 12) if (tree[i + 3] < 7) { const k = square(tree[i], tree[i + 2]), l = young.get(k), t = [tree[i], tree[i + 2], Math.abs(tree[i + 4]) + 1.2]; if (l) l.push(...t); else young.set(k, t); }
      return young;
    };
    const rails = new Set<number>();
    for (const { line } of doc.elevated?.tracks ?? []) for (const [x, , z] of line) for (const i of [-8, 0, 8]) for (const j of [-8, 0, 8]) rails.add(square(x + i, z + j));
    this.rig.rough = (x, z) => {
      const c = app.terrain.classAt(x, z), cost = (app.street.isRoad(c) ? FEET[c] : app.street.laid(x, z) ? 0 : FEET[c] ?? 12) + (rails.has(square(x, z)) ? 45 : 0); // (it is dark between the posts of an elevated railway)
      if (cost >= WILD) return cost;
      if (app.trees?.data) young ??= saplings(app.trees.data);
      // (two metres from the water, or a wave is over one's feet)
      if ([0, 1, 2, 3, 4, 5, 6, 7].some((k) => { const u = x + Math.sin(k * 0.785) * 2, v = z + Math.cos(k * 0.785) * 2; return app.street.deep(u, v, app.street.upper(u, v)) > 0; })) return WILD;
      for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) { const l = young?.get(square(x + i * 8, z + j * 8)); if (l) for (let k = 0; k < l.length; k += 3) if (Math.hypot(l[k] - x, l[k + 1] - z) < l[k + 2]) return WILD; }
      if (this.ride.wood(x, z, 1.5) || app.street.set(x, z, 1.2)) return WILD;
      return app.plants?.thickets?.(x, z, 4).some(([u, v, , half, high]) => high > 0.4 && Math.hypot(u - x, v - z) < 2 + half) ? WILD : cost;
    };
    this.rig.wild = (x, z) => !app.street.laid(x, z);
    this.rig.top = (x, z) => app.street.upper(x, z);
    this.rig.taken = (x, z, y) => this.ride.car(x, z, y);
    this.rig.yard = app.doc.rings[0];
    this.rig.view = (x, z, yaw) => {
      const a = yaw * (Math.PI / 180), fx = Math.sin(a), fz = -Math.cos(a), y = app.street.upper(x, z), bushes = app.plants?.thickets?.(x, z, 8) ?? [];
      for (let d = 0.5; d < 20; d += 0.5) {
        const u = x + fx * d, v = z + fz * d;
        if (app.street.plan?.solid(u, v) || app.terrain.height(u, v) > y + 1.3 || app.cliffs?.rock(u, v, y) || app.street.slabs?.low(u, v, y) || this.ride.wood(u, v, 0.1) || this.ride.car(u, v, y) || bushes.some(([p, q, top, half]) => top > y + 1 && Math.hypot(p - u, q - v) < half)) return d;
      }
      return 20;
    };
    // a wall beside one, and a lamp close by or in the middle of the view ahead
    this.rig.tight = (x, z) => {
      const a = this.rig.yaw * (Math.PI / 180), fx = Math.sin(a), fz = -Math.cos(a);
      const y = app.street.upper(x, z), round = (d: number, is: (u: number, v: number) => boolean): number => [0, 1, 2, 3, 4, 5, 6, 7].filter((k) => is(x + Math.sin(k * 0.785) * d, z + Math.cos(k * 0.785) * d)).length;
      return round(4, (u, v) => !this.rig.room(u, v)) * 2 + round(2.5, (u, v) => this.ride.car(u, v, y)) * 4 + ([0, 1, 2, 3, 4, 5, 6, 7].every((k) => this.rig.view(x, z, k * 45) < 9) ? 60 : 0) + ([0, 2, 4, 6, 8, 10].some((d) => !app.street.clear(x + fx * d, z + fz * d, d ? 0.4 + d * 0.12 : 1.5)) ? 8 : 0);
    };
    this.rig.over = (x, z) => Math.max(app.street.plan?.top(x, z) ?? -Infinity, Horizon.roofs?.at(x, z) ?? -Infinity, app.far?.over(x, z) ?? -Infinity);
    this.rig.onDid = (what) => this.guide.did(what, this.rig.mode);
    let warned = -1e9;
    this.rig.onEdge = () => { const t = performance.now(); if (t - warned > 9000) { warned = t; this.ui.say(this.rig.mode === 'air' ? 'This is as far as the place goes. Turn round' : 'That\u2019s the edge. Fly goes on from here', 3200); } };
    this.rig.still = calm;
    this.marks = new Marks(doc, app.terrain, url, document.body);
    const see = app.inSight;
    this.marks.drawn = (at) => { if (see.lost) { this.marks.drawn = null; return null; } return see.ask(app.renderer, app.camera, at, innerWidth, innerHeight); };
    this.sound = new Sound(app);
    this.ride = new Ride(app, this.rig);
    this.ride.hour = () => this.localHour();
    const errands = (this.errands = this.ride.errands = new Errands(app, this.ride));
    this.stories = this.ride.stories = new Stories(doc);
    this.stories.onTell = (s, n, of, fresh) => { if (fresh) this.sound.found(); this.ui.story(s.title, s.text, of > 1 ? `${n} of ${of} found here` : ''); };
    errands.onSay = (t, ms) => this.ui.say(t, ms);
    errands.onDone = () => { this.sound.bell(); this.ride.reroute(); };
    this.rig.driver = (dt, y, p) => { if (this.hop) return this.carried(dt, y, p); this.ride.glance(y, p); this.ride.update(dt); };
    this.ride.onBump = () => this.sound.step('stone');
    this.ride.onStray = () => void this.putBack();
    this.ride.onEnd = () => this.ui.say('The ride ends here. Walk or fly on, or steer it yourself', 5000);
    doc.receipt.push({ part: 'rain when asked for', how: 'invented', source: 'Photocopy', detail: 'the switch under More; puddles lie where the ground measured lowest, but it did not rain so at that hour unless the weather record says it did' });
    if (!doc.year) { // (one that brings no year along reads each day from the public archive)
      doc.receipt.push({ part: 'the weather of other days', how: 'surveyed', source: 'ERA5 reanalysis', detail: 'hour by hour, when somebody asks for a day; how deep snow lies and where is worked out from what fell' });
      doc.credits.push({ name: "Other days' weather: ERA5, ERA5-Land and CAMS, Copernicus, as kept by Open-Meteo.com (CC BY 4.0)", url: 'https://open-meteo.com/en/license' });
    }
    doc.receipt.push({ part: 'errands', how: 'invented', source: 'Photocopy', detail: 'a game; the streets are the real ones, but nobody there is waiting for anything' });
    doc.receipt.push({ part: 'sounds', how: 'invented', source: 'Photocopy', detail: 'worked out from what is there, the country, the month and the hour; none of them was recorded here' });
    this.ui = new Ui(doc, {
      photo: (d) => void this.open(d),
      view: (v) => void this.visit(v),
      mode: (m) => this.go(m),
      thumb: (x, y) => { this.rig.thumb.x = x; this.rig.thumb.y = y; },
      rise: (up) => { this.rig.thumb.up = up; },
      stick: (on) => { this.stick = on; },
      people: (on) => { app.photo.people.value = on ? 1 : 0; },
      unfold: (on) => { app.photo.up.value = on ? 1 : 0; },
      names: (on) => { this.marks.labels = on; },
      hour: (h) => { this.pass(false); this.hour(h); },
      pass: (on) => { this.chosen = true; this.pass(on); },
      rain: (on) => app.pour(on ? 0.7 : 0),
      date: (d) => { this.pass(false); void this.date(d); },
      asItWas: () => { this.pass(false); if (app.weather) void this.date(null); else this.time(this.then(app.photo.current)); },
      link: () => void this.link(),
      still: () => void this.still(),
      truth: (on) => { this.plain = on; },
      shutter: () => void this.expose(),
      film: () => this.shoot(),
      errand: () => void this.errand(),
      board: () => (this.hop ? this.rig.setMode('walk') : this.board()),
      sound: (on) => { if (on) void this.sound.start(); else this.sound.stop(); },
    }, url, back);
    this.guide = new Guide(this.ui);
    this.marks.onOpen = (d) => void this.open(d);
    this.rig.onMode = (m) => {
      if (m !== 'ride' && this.ride.on && !this.mounting) this.dismount();
      if (m !== 'ride' && this.hop) this.alight();
      if (m !== 'stand' && this.comparing) this.leave();
    };
    this.rig.onTap = (x, y, ask) => this.tap(x, y, ask);
    this.rig.onPull = (way) => { if (this.ride.on) this.ride.own = way < 0; };
    this.lampHandle();
    const able = app as unknown as Partial<Tunable>;
    if (able.quality) { // (what was chosen on this computer last time holds again)
      const q = kept();
      if (Object.keys(q).length) able.quality(q);
      this.ui.tunes(able as Tunable);
    }
    if (app.q.has('sound')) this.listen();
    if (app.q.has('rain')) { this.ui.pressed('rain'); app.pour(Number(app.q.get('rain')) || 0.7, true); }
    if (app.q.has('day')) { this.chosen = true; this.pass(app.q.get('day') !== 'hold'); }
    this.hour(this.localHour(), false);
    this.tell();
    if (app.now) this.chosen = true;
    addEventListener('keydown', (e) => {
      if (e.metaKey || e.ctrlKey || e.altKey || (e.target as HTMLElement).tagName === 'INPUT') return;
      const n = Number(e.key);
      if (e.code === 'KeyJ') this.shoot();
      else if (e.code === 'KeyE' && this.rig.mode !== 'air') void this.errand();
      else if (e.code === 'KeyB' && !this.ride.on) { if (this.hop) app.street.trams?.bell(); else this.board(); }
      else if (this.hop && /^(Key[WASD]|Escape)$/.test(e.code)) this.rig.setMode('walk');
      else if (e.code === 'KeyR') this.go(this.ride.on ? 'walk' : 'ride');
      else if (this.ride.on && this.riding(e.code)) e.preventDefault();
      else if (e.code === 'KeyF') this.go(this.rig.heading === 'air' ? 'walk' : 'air');
      else if (e.code === 'KeyP') this.ui.pressed('photo');
      else if (e.code === 'KeyU') this.ui.pressed('unfold');
      else if (e.code === 'KeyN') this.ui.pressed('names');
      else if (e.code === 'KeyC') this.ui.pressed('truth');
      else if (e.code === 'KeyL') void this.expose();
      else if (e.code === 'KeyM') this.ui.pressed('sound');
      else if (e.code === 'KeyT') this.ui.pressed('pass');
      else if (e.code === 'KeyK') this.ui.pressed('rain');
      else if (e.code === 'KeyO') this.ui.open();
      else if (e.code === 'KeyH') document.body.toggleAttribute('data-ui');
      else if (e.code === 'Space' && this.comparing) { this.rig.drop('Space'); void this.sweep(this.lampAt > 0.5 ? 0 : 1); } // (elsewhere it takes one up: controls.ts)
      else if (n >= 1 && doc.photos[n - 1]) void this.open(doc.photos[n - 1]);
      else if (n >= 1 && doc.views?.[n - 1 - doc.photos.length]) void this.visit(doc.views[n - 1 - doc.photos.length]);
    });
  }

  /** `&sound` in the address: on at the first touch, for no page may make a noise before one. */
  private listen(): void {
    const off = () => { for (const t of ['pointerup', 'keydown'] as const) removeEventListener(t, first, true); };
    const first = (e: Event) => { off(); if (!this.sound.on && !(e instanceof KeyboardEvent && e.code === 'KeyM') && !(e.target as Element).closest?.('[data-k="sound"]')) this.ui.pressed('sound'); };
    for (const t of ['pointerup', 'keydown'] as const) addEventListener(t, first, true);
  }

  // ---------------------------------------------------------------- time and light

  private localHour(ms = this.ms): number {
    return (((ms / HOUR + this.app.offset(ms)) % 24) + 24) % 24;
  }

  /** When a photo was taken; the world's own hour where nobody knows. */
  private then(d: PhotoDoc | null): number {
    return d?.when ? Date.parse(d.when) : this.taken;
  }

  hour(h: number, move = true): void {
    if (move) { const t = this.app.weather ? this.ms : this.then(this.app.photo.current); this.time(t + (h - this.localHour(t)) * HOUR); };
    this.ui.hour(this.localHour(), Math.abs(this.ms - this.then(this.app.photo.current)) < 60000);
  }

  time(ms: number, slowly = false): void {
    this.ms = ms;
    this.app.time(ms, ms === this.taken, slowly);
    this.ui.hour(this.localHour(), Math.abs(ms - this.then(this.app.photo.current)) < 60000);
    this.tell();
    this.app.photo.dim.value = Math.min(1, 0.12 + 0.88 * this.app.sky.day.value / Math.max(0.2, this.dayThen));
    // the photo's colours only fit its own light
    this.app.photo.match.value = Math.max(0, 1 - Math.abs(ms - this.then(this.app.photo.current)) / HOUR) * MATCH;
  }

  // ---------------------------------------------------------------- the weather of a date

  /** Show the place as it was on a date and at an hour by its own clocks: "2020-12-17T09:30", "2020-12-17" at the hour it is now, or "now"; null for the
   *  weather it was made with. `dry`: it is the day of a photo (weather.ts), as is any with `?dry` on the page. False if nobody has a record of that. This is what a page round the world calls (`photocopy.show.date`). */
  async date(said: string | null, dry = this.app.q.has('dry')): Promise<boolean> {
    const a = this.app, run = ++this.dating;
    if (said === null) {
      if (!a.weather) return true;
      await a.date(null);
      this.time(this.then(a.photo.current));
      return true;
    }
    if (said.length === 10) said += `T${new Date(this.localHour() * HOUR).toISOString().slice(11, 16)}`;
    const ms = moment(a.doc, said);
    this.ui.reading(true);
    try {
      const w = Number.isFinite(ms) ? a.weather?.has(ms) ? a.weather : await Weather.load(a.doc, a.src, ms).catch(() => null) : null;
      if (run !== this.dating) return false;
      if (!w) { this.ui.say('No record of the weather was found for that day.', 5000); return false; }
      if (this.comparing) this.leave();
      a.photo.fade.value = 0;
      this.chosen = true;
      w.dry = dry;
      await a.date(ms, w);
      this.time(ms);
      return true;
    } finally { this.ui.reading(false); this.tell(); }
  }
  private dating = 0;
  /** What day it is there and what weather. */
  private tell(): void {
    const { now, offset } = { now: this.app.now, offset: this.app.offset(this.ms) };
    this.ui.weather(new Date(this.ms + offset * HOUR).toISOString().slice(0, 10), now && words(now, this.ui.miles));
  }

  /** a whole day in so many minutes, while it passes by itself */
  private static readonly DAY = 24;
  private passing = false;
  private due = 0;
  /** Let the day pass, or hold it. */
  pass(on: boolean): void {
    this.passing = on;
    this.ui.passing(on);
  }
  private elapse(dt: number): void {
    if (!this.passing || this.comparing || this.rig.flying) return;
    this.due += dt;
    if (this.due < 0.5) return this.app.creep(this.ms + this.due * (1440 / Show.DAY) * 1000);
    this.time(this.ms + this.due * (1440 / Show.DAY) * 1000, true);
    this.due = 0;
  }

  // ---------------------------------------------------------------- on into the next place (stage.ts)

  private readonly stage = Stage.of(new URLSearchParams(location.search));
  private looked = 0;
  private last = { x: 1e9, z: 1e9 };
  private leaving = false;
  private baton(x = this.rig.pos.x, z = this.rig.pos.z): Baton {
    const { rig, app, ride } = this, a = app.doc.anchor;
    return { ...spot(a, x, z), up: a.elevation, mode: ride.on ? 'ride' : 'walk', pose: rig.pose(), ride: ride.on ? ride.state : null, keys: rig.holding, ms: this.ms, passing: this.passing, chosen: this.chosen, clock: app.clock, eye: app.used, sound: this.sound.on, rain: app.asked, date: app.weather ? new Date(this.ms + app.offset(this.ms) * HOUR).toISOString().slice(0, 16) : null, bare: !document.body.hasAttribute('data-ui') };
  }
  /** Look ahead for the edge, have what lies beyond it opened, and go over once there is more to see there than here. */
  private onward(dt: number): void {
    const { stage, rig, app, ride } = this;
    if (!stage || this.leaving || (rig.mode !== 'ride' && rig.mode !== 'walk') || app.shutter.open.value || this.hop) return;
    if ((this.looked += dt) < 0.4) return;
    const { x, z } = rig.pos, pace = Math.hypot(x - this.last.x, z - this.last.z) / this.looked;
    this.looked = 0;
    this.last = { x, z };
    const r = app.doc.rings[0], way = ride.on ? ride.state.yaw : Math.PI - (rig.yaw * Math.PI) / 180, fx = Math.sin(way), fz = Math.cos(way), here = inside(r, x, z);
    const n = stage.next?.ready;
    if (n) {
      const at = spot(app.doc.anchor, x, z), p = plan(n.doc.anchor, at.lat, at.lon);
      // (a clip is this world's, and ends with it: so one that is being taken goes on nearly to the edge, and is saved before the other takes over)
      if (inside(n.doc.rings[0], p.x, p.z) > Math.max(here, 40) + 12 && !(this.cut && here > 40)) {
        this.leaving = true;
        this.cut?.();
        app.halt();
        void (this.filmed ?? Promise.resolve()).then(() => stage.over(app, this.baton())).catch((e) => { console.warn(e); this.leaving = false; app.run(); });
        return;
      }
    }
    // metres to the edge the way one goes
    const off = Math.min(fx ? (r.half + Math.sign(fx) * (r.cx - x)) / Math.abs(fx) : 1e9, fz ? (r.half + Math.sign(fz) * (r.cz - z)) / Math.abs(fz) : 1e9);
    // (another whole place beside this one is work for the page and room on the card, so only for somebody who is on the way there: a minute and more before
    // they come to the edge, and never for one who stands and looks, however near it is, nor for the leap of an arrival)
    if (pace < 0.5 || pace > 60 || off > Math.min(460, Math.max(170, pace * 75))) return;
    const to = Math.max(off, 0) + 170, a = spot(app.doc.anchor, x + fx * to, z + fz * to), seen = Math.max(0, off - 160);
    // (the one that is ready stays, unless one has turned towards another edge)
    if (n) { const p = plan(n.doc.anchor, a.lat, a.lon); if (inside(n.doc.rings[0], p.x, p.z) > 60) return; }
    void stage.ahead(a.lat, a.lon, app.src.base, this.baton(x + fx * seen, z + fz * seen));
  }
  /** Out of sight yet: stand where the other world will hand over, at its hour, and draw until nothing new is left to make. */
  async warm(b: Baton): Promise<void> {
    this.settle(b);
    if (b.ride) await this.app.street.mount(b.ride.kind).catch(() => null);
    this.app.carry(b.clock, b.eye);
    const yaw = this.rig.yaw;
    for (const d of [0, 95, 180, -95, 0]) { this.rig.yaw = yaw + d; this.rig.set(this.rig.pose(), 'stand'); await this.app.whole(); }
  }
  /** Take over from the other world, from this frame on. */
  async take(b: Baton): Promise<void> {
    this.settle(b);
    this.chosen = b.chosen;
    this.pass(b.passing);
    if (b.ride) {
      const p = this.rig.pos.clone();
      this.rig.setMode('ride');
      await this.ride.resume({ ...b.ride, x: p.x, z: p.z, y: b.ride.y + b.up - this.app.doc.anchor.elevation });
    } else this.rig.setMode('walk');
    this.rig.hold(b.keys);
    this.ui.show(!b.bare);
    this.app.carry(b.clock, b.eye);
    if (b.sound) this.ui.pressed('sound');
    if (this.app.q.has('hold')) return this.app.draw();
    this.app.run();
    for (let i = 0; i < 3; i++) await new Promise((r) => requestAnimationFrame(r));
  }
  private settle(b: Baton): void {
    const p = plan(this.app.doc.anchor, b.lat, b.lon), y = b.pose.position[1] + b.up - this.app.doc.anchor.elevation;
    this.rig.set({ ...b.pose, position: [p.x, y, p.z] }, 'stand');
    this.time(b.ms);
    if (b.date) void this.date(b.date);
    if (b.rain !== this.app.asked) { if (b.rain) this.ui.pressed('rain'); this.app.pour(b.rain, true); }
  }

  // ---------------------------------------------------------------- moving through it

  private animate(seconds: number, f: (k: number) => void): Promise<void> {
    if (calm) seconds = 0.01;
    return new Promise((done) => {
      let t = 0;
      const step = (dt: number) => {
        t = Math.min(1, t + dt / seconds);
        f(t < 0.5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2);
        if (t >= 1) done();
        return t < 1;
      };
      this.anims.add(step);
    });
  }

  /** asked to show the place in its own colours, and the photo without its edit */
  private plain = false;

  /** Move the lamp to x: the photo lies to its left, the place to its right. */
  private lampTo(x: number, light: number): void {
    this.lampAt = x;
    const L = this.app.photo;
    L.lamp.value.set(x, light);
    L.behind.value = 1;
    L.ahead.value = 0;
    this.ui.lamp(this.comparing ? x : null);
  }

  private async sweep(to: number, seconds = 1.7): Promise<void> {
    const from = this.lampAt, id = ++this.run;
    await this.animate(seconds, (k) => { if (this.run === id) this.lampTo(from + (to - from) * k, Math.sin(Math.PI * Math.min(1, k * 1.02)) * 0.9 + 0.25); });
    if (this.run === id) this.lampTo(to, to <= 0 || to >= 1 ? 0 : 0.35);
  }

  /** Where one stands for a view, and how one looks. */
  from(v: ViewDoc): Pose {
    const a = this.app;
    return upright({ position: [v.x, Math.max(v.y, a.street.footing(v.x, v.z, a.terrain.height(v.x, v.z)) + 1.6), v.z], yaw: v.yaw, pitch: v.pitch, roll: 0, vfov: broad(v.lens ?? 48, a.camera.aspect) });
  }

  /** Go and stand at one of the good spots. */
  async visit(v: ViewDoc, seconds?: number): Promise<boolean> {
    this.leave();
    const id = this.run, a = this.app, was = a.photo.fade.value;
    this.ui.current(null, v);
    if (was && !this.stick) void this.animate(0.6, (k) => { if (this.run === id) a.photo.fade.value = was * (1 - k); });
    await this.rig.fly(this.from(v), 'walk', seconds);
    if (this.run !== id) return false;
    this.ui.say(v.name);
    return true;
  }

  /** Go to where a photo was taken, and look through it. */
  async open(d: PhotoDoc, cut = false): Promise<void> {
    const id = ++this.run, a = this.app;
    this.comparing = false;
    this.ui.lamp(null);
    this.ui.tip(null);
    this.ui.current(d);
    if (a.weather) await this.date(null); // (a photo is seen in its own weather)
    const there = standing(d, a.camera.aspect);
    if (a.photo.current !== d) {
      if (!cut) await this.animate(0.3, (k) => { a.photo.fade.value = (1 - k) * a.photo.fade.value; });
      if (this.run !== id) return;
      await a.lay(d);
      await a.under(d);
    }
    const then = this.then(d);
    if (cut) { this.rig.set(there, 'stand'); this.time(then); }
    else {
      // the sun comes round to the photo's own hour on the way
      const from = then + (((this.localHour() - this.localHour(then) + 36) % 24) - 12) * HOUR;
      let last = 0;
      if (Math.abs(from - then) > 60000 || this.ms !== then) void this.animate(1.1, (k) => { if (this.run === id && (k - last > 0.07 || k === 1)) { last = k; this.time(k === 1 ? then : from + (then - from) * k); } });
      a.photo.ahead.value = a.photo.behind.value = 1;
      a.photo.lamp.value.set(-1, 0);
      await this.rig.fly(there, 'stand');
    }
    if (this.run !== id) return;
    this.time(then);
    this.dayThen = a.sky.day.value as number;
    this.time(then);
    await a.grade();
    a.photo.match.value = MATCH;
    this.marks.through = d;
    this.comparing = true;
    if (cut) return;
    this.lampTo(0, 0.3);
    a.photo.fade.value = 1;
    // a photo of seconds shows seconds of the place
    if (d.shutter && !calm) { this.ui.tip(`The shutter is open, as it was for ${Math.round(d.shutter) || 'half a'} second${d.shutter >= 1.5 ? 's' : ''}.`); await a.expose(d.shutter); }
    if (this.run !== id) return;
    await this.sweep(1);
    if (this.comparing) this.ui.tip('Drag the light across. Fly takes you up from here.');
  }

  /** Off the spot: the photo stays on what it saw, and thins as one goes. */
  private leave(): void {
    this.run++;
    this.comparing = false;
    this.ui.lamp(null);
    this.ui.tip(null);
    const L = this.app.photo;
    L.ahead.value = L.behind.value = 1;
    L.lamp.value.set(-1, 0);
    if (this.lampAt < 0.5) L.fade.value = 0;
    this.marks.through = null;
  }

  /** Walk, ride or fly from here on: what the switch, F and R do. In mid-flight too; one never waits to land. */
  private go(m: Mode): void {
    const { rig } = this;
    if (m === 'ride') { if (this.hop) rig.setMode('walk'); return void this.mountUp(true); }
    if (rig.flying) {
      this.awaited = false;
      if (rig.heading === m) return;
      rig.halt();
      if (m === 'air') return this.leave();
    }
    if (this.hop) rig.setMode('walk');
    this.leave();
    if (m === 'air') { if (rig.mode !== 'air') rig.takeOff(); } else if (rig.mode === 'air') rig.comeDown(); else rig.setOff(true);
  }

  private mounting = false;
  /** a ride was asked for in flight */
  private awaited = false;
  /** Get on a bicycle, or whatever two wheels most people ride here, on the nearest street. */
  async mountUp(led = false): Promise<void> {
    if (this.ride.on || this.awaited) return;
    if (this.rig.flying) { // a place begins with a long flight, and whoever asks for a ride meanwhile gets it on landing
      this.awaited = true;
      this.ui.say('You ride as soon as you land');
      for (let i = 0; i < 100 && this.awaited && this.rig.flying; i++) await new Promise((r) => setTimeout(r, 200));
      if (!this.awaited) return; // (it has been asked for something else since)
      this.awaited = false;
      if (this.rig.flying || this.ride.on) return;
    }
    this.leave();
    const id = this.run, from = this.rig.pose();
    if (!(await this.ride.start(undefined, led)) || this.run !== id) { this.ride.stop(); return this.ui.say('There is no room to ride here'); }
    this.ride.led = led;
    // where no photo holds the hour, the day goes by as one rides
    if (!this.chosen && !this.app.doc.photos.length) this.pass(true);
    const to = this.ride.pose;
    this.rig.set(from, this.rig.mode);
    // (on the way to the saddle one neither walks nor rides, and whoever came on foot was taken off the bicycle again by that)
    this.mounting = true;
    await this.rig.fly(to, 'ride', Math.hypot(from.position[0] - to.position[0], from.position[2] - to.position[2]) < 12 ? 0.9 : undefined).finally(() => { this.mounting = false; });
    if (this.rig.mode !== 'ride') return void (this.ride.on && this.dismount()); // (taken somewhere else meanwhile)
    this.guide.start();
  }
  /** Off its street and shut in: back onto the nearest one, the eye along with it. */
  private async putBack(): Promise<void> {
    const from = this.rig.pose();
    if (this.mounting || this.rig.mode !== 'ride' || !this.ride.again()) return;
    const to = this.ride.pose;
    this.rig.set(from, 'ride');
    this.mounting = true;
    await this.rig.fly(to, 'ride', 0.9).finally(() => { this.mounting = false; });
    if (this.rig.mode !== 'ride' && this.ride.on) this.dismount();
  }
  /** On the running board of a cable car: how one has turned one's head, and how far one has got from where one stood. */
  private hop: { yaw: number; pitch: number; in: number; from: THREE.Vector3; turn: number } | null = null;
  /** Hop on the nearest cable car. */
  private board(): void {
    const { rig, app } = this;
    if (rig.flying || this.hop) return;
    if (this.ride.on) this.go('walk');
    if (!app.street.trams?.board(rig.pos.x, rig.pos.z)) return this.ui.say('No cable car runs here');
    this.leave();
    this.hop = { yaw: 0, pitch: 0, in: 0, from: rig.pos.clone(), turn: rig.yaw };
    if (!this.chosen && !app.doc.photos.length) this.pass(true);
    rig.setMode('ride');
    app.saddle = 0.01; // posts and people are at one's elbow: this lets one see things that near
    app.street.trams.bell();
    this.ui.tip('Hold on. Drag to look around; Walk lets you off.');
    setTimeout(() => this.ui.tip(null), 7000);
  }
  private alight(): void {
    const at = this.app.street.aboard(this.app.clock), p = this.rig.pos;
    // down onto the street, on one's own side
    if (at) { p.x += Math.cos(at.yaw) * at.side * 0.9; p.z -= Math.sin(at.yaw) * at.side * 0.9; }
    this.hop = null;
    this.app.saddle = 0;
    this.app.street.trams?.alight();
    this.ui.dash(null);
  }
  /** Each frame on the running board. */
  private carried(dt: number, dyaw: number, dpitch: number): void {
    const { rig } = this, h = this.hop!, at = this.app.street.aboard(this.app.clock), r = this.app.doc.rings[0];
    if (!at || Math.max(Math.abs(at.x - r.cx), Math.abs(at.z - r.cz)) > r.half - 60) { rig.setMode('walk'); return this.ui.say('Here the streets end. All change'); }
    if (Math.abs(rig.thumb.y) > 0.5) return rig.setMode('walk');
    h.yaw += dyaw; h.pitch = Math.max(-70, Math.min(70, h.pitch + dpitch)); h.in = Math.min(1, h.in + dt / 1.1);
    const k = h.in * h.in * (3 - 2 * h.in), D = Math.PI / 180, to = 180 - at.yaw / D + h.yaw + at.side * 4, turn = ((((to - h.turn) % 360) + 540) % 360) - 180;
    rig.pos.set(h.from.x + (at.x - h.from.x) * k, h.from.y + (at.y - h.from.y) * k + Math.sin(Math.PI * k) * 0.12, h.from.z + (at.z - h.from.z) * k);
    rig.yaw = h.turn + turn * k;
    const ahead = Math.cos((h.yaw + at.side * 4) * D);
    rig.pitch += ((at.pitch / D) * 0.75 * ahead - 4 + h.pitch - rig.pitch) * (k < 1 ? k : 1);
    rig.roll = (at.pitch / D) * 0.5 * Math.sin((h.yaw + at.side * 4) * D);
    rig.fov += (66 - rig.fov) * (1 - Math.exp(-dt * 2));
    this.ui.dash(at.v, at.next ? `Next stop ${at.next}` : null);
  }
  /** Something to bring to somebody a few streets away; again to give it up. */
  private async errand(): Promise<void> {
    if (this.errands.on) { this.errands.end(); this.ride.reroute(); return this.ui.say('Another time, then'); }
    if (!this.ride.on) await this.mountUp(true);
    if (!this.ride.on) return;
    if (!this.errands.begin(this.ui.miles)) return this.ui.say('Nobody near here is waiting for anything');
    this.ride.reroute();
  }
  private dismount(): void { this.errands.end(); this.cut?.(); this.ride.stop(); this.ui.dash(null); this.sound.ride = null; }
  /** Keys that mean something else in the saddle. */
  private riding(code: string): boolean {
    const r = this.ride;
    if (code === 'KeyV') r.own = !r.own;
    else if (code === 'KeyG') { r.led = !r.led && r.leads; r.loose = !r.led; this.ui.say(r.led ? 'Hands off. Steer to take over' : r.leads ? 'Yours to steer' : 'No way on from here'); }
    else if (code === 'KeyB') this.sound.bell();
    else return false;
    return true;
  }

  /** Two clicks go there; one alone only says so, for whoever means to look about must not be sent off. */
  private tap(x: number, y: number, ask: boolean): void {
    if (this.ride.on || this.hop) return;
    if (ask) return this.ui.say(`Double-${this.ui.touch ? 'tap' : 'click'} to ${this.rig.mode === 'air' ? 'land' : 'go'} there`, 1600);
    const { camera, terrain, renderer, street } = this.app, r = renderer.domElement.getBoundingClientRect();
    const d = new THREE.Vector3(((x - r.left) / r.width) * 2 - 1, 1 - ((y - r.top) / r.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
    const hit = terrain.hit(camera.position, d, this.rig.mode === 'air' ? 20000 : 260);
    const air = this.rig.mode === 'air', far = hit ? hit.distanceTo(camera.position) : air ? 1500 : 260, o = camera.position;
    // who points at a house goes to the foot of its wall
    let at = hit;
    for (let s = 1; s < Math.min(far, 1500); s += 0.5) {
      const x = o.x + d.x * s, y = o.y + d.y * s, z = o.z + d.z * s;
      if ((street.plan?.top(x, z) ?? -Infinity) < y) continue;
      const k = s - 1.5 / Math.max(0.2, Math.hypot(d.x, d.z));
      if (k < 1) return;
      at = new THREE.Vector3(o.x + d.x * k, 0, o.z + d.z * k);
      at.y = terrain.height(at.x, at.z);
      break;
    }
    if (!at) return;
    if (air) { this.leave(); this.rig.comeDown(at); this.guide.did('there', 'air'); } else this.rig.walk(at);
  }

  private lampHandle(): void {
    const k = this.ui.handle;
    let on = false;
    k.addEventListener('pointerdown', (e) => { on = true; this.run++; this.ui.tip(null); k.setPointerCapture(e.pointerId); e.stopPropagation(); });
    k.addEventListener('pointermove', (e) => { if (on) this.lampTo(Math.max(0, Math.min(1, e.clientX / innerWidth)), 0.9); });
    for (const t of ['pointerup', 'pointercancel'] as const) k.addEventListener(t, () => { if (on) { on = false; this.lampTo(this.lampAt < 0.02 ? 0 : this.lampAt > 0.98 ? 1 : this.lampAt, 0.35); } });
    k.addEventListener('keydown', (e) => {
      const s = e.key === 'ArrowLeft' ? -0.04 : e.key === 'ArrowRight' ? 0.04 : 0;
      if (s) { e.preventDefault(); e.stopPropagation(); this.run++; this.lampTo(Math.max(0, Math.min(1, this.lampAt + s)), 0.5); }
    });
  }

  /** Each frame. */
  update(dt: number): void {
    for (const a of [...this.anims]) if (!a(dt)) this.anims.delete(a);
    this.rig.update(dt);
    this.ui.mode(this.rig.heading);
    this.guide.update(dt, this.rig.flying ? 'stand' : this.hop ? 'stand' : this.rig.mode, this.ride.led, this.ride.on && !this.ride.led && this.ride.came > 6);
    this.elapse(dt);
    this.app.rain.step(dt, this.app.clock);
    this.app.snow.step(dt, this.app.clock);
    this.onward(dt);
    if (!this.comparing) { const p = this.rig.pos; this.stories.update(dt, p.x, p.z, this.rig.mode === 'air' ? 99 : p.y - this.app.terrain.height(p.x, p.z)); }
    if (this.ride.on && this.rig.mode === 'ride') {
      const r = this.ride;
      this.ui.dash(r.phone ? null : r.v, r.street);
      this.errands.update(dt, this.ui.miles);
      this.sound.ride = { v: Math.abs(r.v), pedalling: r.pushed, kind: r.kind, brake: r.brake, surface: r.surface };
    }
    this.sound.update(dt);
    const a = this.app, L = a.photo;
    if (a.shutter.open.value && this.rig.moving) { a.shut(); this.ui.tip(null); }
    if (!this.comparing && L.current && this.rig.mode !== 'stand') {
      const want = this.stick ? 1 : 0;
      L.fade.value += (want - L.fade.value) * (1 - Math.exp(-dt * 3));
    }
    // once the photo has been drawn right off its edit goes too, and what it laid on the place stays in the place's colours
    const bare = this.plain || (this.comparing && this.lampAt <= 0 && !this.anims.size);
    L.truth.value += ((bare ? 1 : 0) - L.truth.value) * (1 - Math.exp(-dt * (bare && !this.plain ? 1.6 : 7)));
    this.marks.update(a.camera, innerWidth, innerHeight, dt);
  }

  /** How far off the middle of the photo is: what counts as "near the spot" grows with it. */
  private get seen(): number {
    const d = this.app.photo.current;
    if (!d) return 100;
    const y = (d.pose.yaw * Math.PI) / 180, p = ((d.pose.pitch - d.pose.vfov * 0.15) * Math.PI) / 180;
    const h = this.app.terrain.hit(new THREE.Vector3(...d.pose.position), new THREE.Vector3(Math.cos(p) * Math.sin(y), Math.sin(p), -Math.cos(p) * Math.cos(y)), 8000);
    return h ? h.distanceTo(new THREE.Vector3(...d.pose.position)) : 1000;
  }

  // ---------------------------------------------------------------- opening

  /** `cover` is lifted once the first frame behind it is drawn. */
  async intro(cover: () => void, first: PhotoDoc | null): Promise<void> {
    const { doc } = this.app, hash = this.fromLink();
    if (hash) { this.rig.set(hash, hash.position[1] - this.app.terrain.height(hash.position[0], hash.position[2]) > 7 ? 'air' : 'walk'); if (first) await this.app.lay(first); await this.app.whole(); cover(); this.ui.show(true); this.guide.start(); return; }
    if (!first) {
      const l = doc.look ?? 0, y = (l * Math.PI) / 180, g = this.app.terrain.height(0, 0);
      const far = 900, x = -Math.sin(y) * far, z = Math.cos(y) * far;
      this.rig.set({ position: [x, Math.max(g, this.app.terrain.height(x, z)) + 420, z], yaw: l, pitch: -24, roll: 0, vfov: 45 }, 'stand');
      const best = doc.views?.[0];
      // (a slow card takes its time over whatever is new to it. It opens on the first view itself, with what grows there: the town from above as well cost
      // GitHub's Mac another twenty seconds behind the cover, for a flight of four pictures a second)
      if (best && LESS) {
        this.rig.set(this.from(best), 'walk');
        await this.app.whole();
        cover();
        this.ui.current(null, best);
        this.ui.show(true);
        this.ui.say(best.name);
        return this.guide.start();
      }
      await this.app.whole();
      cover();
      if (best) {
        this.ui.show(true);
        if (!(await this.visit(best, 6.5))) return;
        return this.guide.start();
      }
      const n = 130, px = -Math.sin(y) * n, pz = Math.cos(y) * n;
      await this.rig.fly({ position: [px, Math.max(g, this.app.terrain.height(px, pz)) + 48, pz], yaw: l, pitch: -16, roll: 0, vfov: 45 }, 'air', 5);
      this.ui.show(true);
      return this.guide.start();
    }
    await this.open(first, true);
    this.app.photo.fade.value = 1;
    this.lampTo(1, 0);
    this.ui.lamp(null);
    await this.app.whole();
    const t0 = performance.now(), id = this.run;
    cover();
    const cut = () => this.run !== id && !this.comparing;
    await this.animate(0.7, () => {});
    // the lamp crosses, and behind it the photo has become the place
    await this.animate(2.8, (k) => { if (!cut()) { this.lampTo(1 - k, Math.sin(Math.PI * k) ** 0.4); this.ui.lamp(null); } });
    await this.animate(1.1, () => {});
    if (this.rig.touched > t0 || cut()) { this.ui.show(true); return; }
    // then step back, with the photo hanging where it was taken
    const p = first.pose, y = (p.yaw * Math.PI) / 180, B = Math.max(9, Math.min(60, this.seen * 0.10));
    this.leave();
    const x = p.position[0] - Math.sin(y) * B * 1.25 + Math.cos(y) * B * 0.5, z = p.position[2] + Math.cos(y) * B * 1.25 + Math.sin(y) * B * 0.5;
    const top = Math.max(p.position[1], this.app.terrain.height(x, z)) + B * 0.62;
    void this.rig.fly({ position: [x, top, z], yaw: p.yaw - 9, pitch: -11, roll: 0, vfov: 50 }, 'air', 4.2);
    await this.animate(2.4, () => {});
    this.ui.show(true);
    this.guide.start('Click the photo to step back into it.');
  }

  // ---------------------------------------------------------------- taking it away

  private fromLink(): Pose | null {
    const v = new URLSearchParams(location.hash.slice(1)).get('v')?.split(',').map(Number);
    if (!v || v.length < 6 || !v.every(Number.isFinite)) return null;
    if (v[6]) this.time(v[6] * 60000);
    return { position: [v[0], v[1], v[2]], yaw: v[3], pitch: v[4], roll: 0, vfov: v[5] };
  }

  /** The view as it is, said in the part of an address after the #. */
  get view(): string {
    const p = this.rig.pose(), v = [...p.position.map((x) => x.toFixed(1)), p.yaw.toFixed(1), p.pitch.toFixed(1), p.vfov.toFixed(1)];
    if (this.ms !== this.taken) v.push(String(Math.round(this.ms / 60000)));
    return `v=${v.join(',')}`;
  }

  private async link(): Promise<void> {
    const u = new URL(this.stage?.address?.(this.app) ?? location.href);
    u.hash = this.view;
    if (!this.stage?.address) history.replaceState(null, '', u);
    try { await navigator.clipboard.writeText(u.href); this.ui.say('Link to this exact view copied'); } catch { this.ui.say('The address bar now links to this exact view'); }
  }

  private save(b: Blob, name: string): void {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(b);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 20000);
  }

  /** Fifteen seconds in one picture, or as long as this photo's own shutter took. It stays until one moves or asks again. */
  private async expose(): Promise<void> {
    const a = this.app;
    if (a.shutter.open.value) { a.shut(); this.ui.tip(null); return; }
    const s = (this.comparing && a.photo.current?.shutter) || 15;
    this.ui.tip(`The shutter is open for ${s < 1.5 ? 'a second' : `${Math.round(s)} seconds`}. Stand still.`);
    this.ui.tip((await a.expose(s)) ? 'A long exposure. Move to let time run again.' : null);
  }

  /** The view as it is, drawn finer than any screen; standing at a photo, the photo and the place side by side. */
  private async still(): Promise<void> {
    const a = this.app, d = this.comparing ? a.photo.current : null, own = a.renderer.domElement;
    const g = document.createElement('canvas').getContext('2d')!, k = Math.max(1, 1920 / own.width), w = Math.round(own.width * k), hi = Math.round(own.height * k);
    this.ui.tip('Drawing a fine picture. A moment.');
    if (d) {
      const r = d.width / d.height, W = Math.round(Math.min(w, hi * r)), h = Math.round(W / r), keep = this.lampAt, gap = Math.round(W * 0.012);
      const tall = r > 1.15;
      g.canvas.width = tall ? W : W * 2 + gap; g.canvas.height = tall ? h * 2 + gap : h;
      g.fillStyle = '#fbfaf6'; g.fillRect(0, 0, g.canvas.width, g.canvas.height);
      g.drawImage((await a.photo.load(d)).image as CanvasImageSource, 0, 0, W, h);
      this.lampTo(0, 0);
      g.drawImage(await a.still(w, hi), (w - W) / 2, (hi - h) / 2, W, h, tall ? 0 : W + gap, tall ? h + gap : 0, W, h);
      this.lampTo(keep, 0.35);
    } else { const c = await a.still(w, hi); g.canvas.width = w; g.canvas.height = hi; g.drawImage(c, 0, 0); }
    this.ui.tip(null);
    g.canvas.toBlob((b) => b && this.save(b, `${this.slug()}.jpg`), 'image/jpeg', 0.93);
  }

  private slug(): string {
    return (this.app.doc.title ?? 'photocopy').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'photocopy';
  }

  /** ends the clip that is being taken of a ride */
  private cut: (() => void) | null = null;
  /** the clip that is being taken, until it is saved */
  private filmed: Promise<void> | null = null;
  private shoot(): void {
    const f = this.film().catch((e) => { this.app.drawn = null; this.cut = null; console.warn('no clip', e); this.ui.say('The clip could not be saved'); });
    this.filmed ??= f.finally(() => { this.filmed = null; });
  }

  /** Twelve seconds: the photo, the lamp, the place, and a slow turn round it. While riding: the ride itself with its sound, until asked again. */
  private async film(): Promise<void> {
    if (this.cut) return this.cut();
    if (this.app.drawn) return; // (the one round a photo ends by itself)
    const a = this.app, d = a.photo.current ?? a.doc.photos[0], going = this.ride.on || !!this.hop, heard = going ? this.sound.track() : null;
    const type = clipType(!!heard);
    if (!type) { heard?.stop(); return this.ui.say('This browser cannot record'); }
    const clip = new Clip(a.renderer.domElement, type, heard);
    const keep = async (): Promise<void> => {
      const b = await clip.stop();
      a.drawn = null;
      heard?.stop();
      if (!b.size) return this.ui.say('The clip was too short to save');
      this.save(b, `${this.slug()}.${clip.ending}`);
      this.ui.say('Clip saved');
    };
    a.drawn = () => clip.frame();
    if (going) {
      this.ui.say('Filming the ride. Choose it again under More to stop');
      const stop = new Promise<void>((r) => { this.cut = r; }), most = setTimeout(() => this.cut?.(), 90_000);
      clip.start();
      await stop;
      clearTimeout(most);
      this.cut = null;
      return keep();
    }
    this.ui.show(false);
    if (d) { await this.open(d, true); a.photo.fade.value = 1; this.lampTo(1, 0); this.ui.lamp(null); }
    await this.animate(0.6, () => {});
    clip.start();
    if (d) {
      await this.animate(1.2, () => {});
      await this.animate(2.6, (k) => { this.lampTo(1 - k, Math.sin(Math.PI * k) ** 0.4); this.ui.lamp(null); });
      await this.animate(1, () => {});
      const B = Math.max(9, Math.min(80, this.seen * 0.13)), y = (d.pose.yaw * Math.PI) / 180, p = d.pose.position;
      this.leave();
      const x = p[0] - Math.sin(y) * B * 1.3, z = p[2] + Math.cos(y) * B * 1.3;
      await this.rig.fly({ position: [x, Math.max(p[1], a.terrain.height(x, z)) + B * 0.7, z], yaw: d.pose.yaw, pitch: -13, roll: 0, vfov: 50 }, 'air', 3.4);
    } else if (this.rig.mode !== 'air') this.rig.setMode('air');
    let was = 0;
    this.rig.round(0, 0, true);
    await this.animate(4.6, (k) => { this.rig.round(34 * (k - was)); was = k; });
    await keep();
    this.ui.show(true);
  }
}
