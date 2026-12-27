import * as THREE from 'three/webgpu';
import { LESS } from './less';
import { landAbout, thrown } from './rock-light';
import { tellCopies } from './by-copies';
import { castPlainly, dropColours, sendOnce, steadyCasters } from './casters';
import { houses, onlySeen } from './houses-seen';
import { asKin, together } from './kin';
import { jointly, waited } from './joint';
import { pass, renderOutput, screenUV, time, uniform, vec4 } from './nodes';
import { film } from './tone';
import { noiseTexture } from './noise';
import { ahead, firstThings, hold, settled } from './aside';
import { Source, detailLayers, files, hand, type Coming, type Eve, type PhotoDoc, type Pose, type WorldDoc } from './load';
import { Sky } from './sky';
import { Terrain } from './terrain';
import { Cliffs } from './cliffs';
import { Grain } from './grain';
import { Floor } from './floor';
import { goodsAhead } from './goods';
import { Surfaces, squaresAhead } from './materials';
import { STONES } from './sward-sums';
import { barksAhead } from './tree-bank';
import { Relief } from './relief';
import { Bridges } from './bridges';
import { Buildings, Walls } from './facade';
import { Trees, ownSnow } from './trees';
import { Plants } from './plants';
import { Water } from './water';
import { Life } from './life';
import { Rocks } from './rocks';
import { Afar } from './afar';
import { Afield } from './afield';
import { NEAR, PhotoLayer, aim, standing } from './photo';
import { Show } from './show';
import { moon, sun } from './astro';
import { OuterStreets } from './outskirt-street';
import { FarHouses } from './far-houses';
import { Paving } from './paving';
import { People, posesAhead } from './people';
import { Cars } from './cars';
import { panesNear } from './cars-material';
import { loadKit } from './person-kit';
import { blind } from './person-look';
import { Rain } from './rain';
import { Street } from './street';
import { Bulbs } from './bulbs';
import { Fountains } from './fountains';
import { Flags } from './flags';
import { Sails } from './sails';
import { Screens } from './screens';
import { Trimmings } from './trimmings';
import { Rooftops } from './rooftops';
import { makeFinish, type Finish } from './finish';
import { nearLamps } from './glint';
import { sparing } from './lets';
import { plainMips } from './mips';
import { sentAfter } from './buffers';
import { inParcels, type Parcels } from './parcel';
import { slim } from './slim';
import { Horizon } from './horizon';
import { Roofs } from './roofs';
import { atOnce, between, breath, inSpells, livingIn, unseen } from './breath';
import { Raised } from './raised';
import { SideBySide, turn } from './side-by-side';
import { InSight } from './in-sight';
import { Shutter } from './shutter';
import { Snow } from './snow';
import { Hollow } from './hollow';
import { Pieces } from './pieces';
import { cardTime, due, type Look, margin, Pacer, bustle, strain, Tardy, Tenth, Whole } from './pacing';
import { writing } from './written';
import { Governor } from './govern';
import { layerByLayer } from './layers';
import { followers, type Follows } from './followers';
import { Scars } from './scar';
import { Sticks } from './sticks';
import type { KeptSunShadow } from './kept-shadow';
import { MOVERS, NEARBY, SunMaps } from './sun-maps';
import { chance } from './pick';
import { shopsLit } from './lamplight';
import { Weather, clockOf, moment, type Hour } from './weather';
import { setBack } from './traffic-past';
import { holdRoots } from './held';
import { beat } from './motion';
import { REUSE, Reuse } from './reuse';
import { buildBlocksOnce, makeTemporal, markMoving, type Temporal } from './temporal';

/** Pixels of the world drawn a frame while it is built up over frames, to begin with: fewer than a sharp screen has. */
const DRAWN = 2_200_000;
/** Whether the world may be drawn in pieces behind the picture that is shown (pieces.ts): `off`; `when` a card shows itself too slow (Tardy, pacing.ts); `auto`, from the start; a number, over so many frames always. */
// (off until films of a walk, a ride and a flight on a MacBook are clean frame by frame: a ride through Times Square tore who stood beside it, 2026-12-25. Then `PHONE ? 'when' : 'auto'` again)
const PIECES = new URLSearchParams(location.search).get('pieces') ?? 'off';
/** Whoever walks, rides or flies low passes people, poles and panes at arm's length, and what these covered a moment ago is in no picture: made up, a pole stood there twice and somebody behind
 *  it in slivers (Jack's MacBook, Times Square, 2026-12-25). So while one goes among things the world is drawn whole in every frame, however long that takes. `?rides=own`: the camera at its own
 *  pace there too. */
const RIDES = new URLSearchParams(location.search).get('rides') === 'own';
/** metres to what is near, under which one goes among things; and metres a second from which on one goes */
const AMONG = 8, GOES = 0.12;
/** `?few=off`: a fast flight has the whole world in every frame. */
const FEW = new URLSearchParams(location.search).get('few') !== 'off';
/** `?skyline=off`: whoever flies farther out than a kilometre is thought to be among the highest towers of the town. */
const SKYLINE = new URLSearchParams(location.search).get('skyline') !== 'off';
/** The world whole in each frame while somebody drives or cycles by close enough to uncover much between two worlds (pacing.ts, bustle). `?bustle=off` */
const BUSTLE = new URLSearchParams(location.search).get('bustle') !== 'off';
/** Whoever turns has the camera at its own pace too: what is far off only slides, and each world has a margin for its sides. `?turns=whole`: the whole world in every frame of a turn. */
const TURNS = new URLSearchParams(location.search).get('turns') !== 'whole';
/** The frames before the first picture, which nobody sees: drawn so small, pixels a CSS pixel, a side. A dozen of them at full size kept a weak or a busy card for a second or two each. */
const UNSEEN = 0.2;
/** What a frame may take when a place opens, milliseconds: over the first the pixels are cut until it takes the second, before anybody looks (App.fit). */
const HEAVY = 34, FITS = 20;

/** What is asked of the computer (App.quality). */
export interface Quality { people: 'all' | 'still' | 'none'; motion: boolean; look: Look | 'auto' }

export class App {
  readonly q = new URLSearchParams(location.search);
  readonly src: Source;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 1, NEAR, 160000);
  renderer!: THREE.WebGPURenderer;
  doc!: WorldDoc;
  sky!: Sky;
  terrain!: Terrain;
  cliffs!: Cliffs;
  buildings!: Buildings;
  bridges!: Bridges;
  trees!: Trees;
  plants!: Plants;
  water!: Water;
  life!: Life;
  rocks!: Rocks;
  paving!: Paving;
  private outer: OuterStreets | null = null;
  far: FarHouses | null = null;
  private lamped = false;
  street!: Street;
  trimmings!: Trimmings;
  screens!: Screens;
  fountains!: Fountains;
  bulbs!: Bulbs;
  sails!: Sails;
  flags!: Flags;
  rooftops!: Rooftops;
  photo!: PhotoLayer;
  sticks = new Sticks();
  scars = new Scars();
  finish!: Finish;
  shutter!: Shutter;
  /** what the picture shows at a spot of the window */
  inSight!: InSight;
  rain!: Rain;
  snow!: Snow;
  show: Show | null = null;
  ready = false;
  /** how far it has been put up (raised.ts) */
  readonly up = new Raised();
  get raised(): number { return this.up.value; }
  /** what its card is busy with, for whoever waits for the place (side-by-side.ts) */
  get atWork(): string | null { return this.shaders?.atWork ?? null; }
  /** Told when the graphics card lets go of the page (out of memory, asleep, a new driver): nothing is drawn any more after that. */
  onLost: ((why: string) => void) | null = null;
  /** seconds, for everything that moves; runs with the clock unless the page is held */
  clock = 0;
  private shaders!: SideBySide;
  private busy = false;
  /** has there been a whole picture */
  private open = false;
  /** pixels a CSS pixel, a side: what the world is drawn at (`temporal`), or without it the window */
  private ratio = Math.min(devicePixelRatio, LESS ? 1 : 2);
  /** the picture built up over frames, smooth and as sharp as the window from fewer pixels; null under ?temporal=off */
  private temporal: Temporal | null = null;
  /** ground and rock worked out once and used again from frame to frame (reuse.ts) */
  private reuse: Reuse | null = null;
  /** what of the sky each place sees; null under ?hollow=off */
  private hollow: Hollow | null = null;
  private world!: ReturnType<typeof pass>;
  private readonly was = { at: new THREE.Vector3(1e9, 0, 0), turn: new THREE.Quaternion(), marked: new WeakSet<object>(), frames: 0 };
  private baked = 0;
  private slow = { t: 0, n: 0, wait: 0, top: 9 };
  private governor: Governor | null = null;
  /** told of every frame right after it is drawn, while the canvas still holds it */
  drawn: (() => void) | null = null;
  /** things drawn since the start, and how many of them came after another of their kind (followers.ts) */
  follows: Follows = { on: false, twins: false, drawn: 0, followed: 0, alike: 0 };
  parcels: Parcels = { on: false };
  private pipeline!: THREE.RenderPipeline;

  constructor(base: string) {
    this.src = new Source(base);
  }

  /** What needs no world: the graphics card, and what all worlds share. A frame that waits for its draft does it meanwhile (stage.ts). */
  static begin(q: URLSearchParams): Promise<THREE.WebGPURenderer> {
    return (App.begun ??= (async () => {
      const renderer = new THREE.WebGPURenderer({ canvas: document.getElementById('view') as HTMLCanvasElement, antialias: true, forceWebGL: q.has('webgl'), powerPreference: 'high-performance', reversedDepthBuffer: !q.has('norev') } as never), there = renderer.init();
      if (q.has('early')) {
        hold(true);
        noiseTexture(); posesAhead(); App.shared(); loadKit().catch(() => undefined);
        for (const job of ['strandPixels', 'heapPixels', 'bubblePixels', 'ripplePixels', 'lacePixels', 'patternPixels'] as const) ahead(job, undefined);
        STONES.forEach((_, i) => { ahead('pebbles', i); ahead('heap', i); });
      }
      await there;
      return renderer;
    })());
  }
  /** What will grow, lie and stand in a world that is still being made: open its pictures now, while the page has nothing else to do. */
  static ahead({ files, facing, materials, trees, city, life, eve }: Coming): void {
    hand(files);
    const src = new Source('');
    for (const { list } of [materials, facing]) squaresAhead(src, list);
    barksAhead(src, trees);
    if (eve) Trees.ahead(src, eve, trees);
    if (city) goodsAhead();
    // (what follows is work for the page itself, which has the globe or the plan of the streets to draw meanwhile. `?ahead=off` leaves it for later)
    if (new URLSearchParams(location.search).get('ahead') === 'off') return;
    const { cc, folk } = life, off = (): boolean => App.come;
    void (async () => {
      if (folk) await between(People.ahead(await loadKit(), { air: folk.air, kin: folk.kin, cc: cc.toUpperCase(), year: folk.year }), off);
      await Cars.ahead(life, off);
    })().catch((e: unknown) => console.warn('ahead of the world:', e));
  }
  /** its papers are here */
  private static come = false;
  private static begun: Promise<THREE.WebGPURenderer> | null = null;
  /** the close-up layers beside the page */
  private static shared(): ReturnType<typeof detailLayers> { return (App.layers ??= detailLayers(new Source(''))); }
  private static layers: ReturnType<typeof detailLayers> | null = null;

  /** The graphics card, and how this page draws with it. */
  private table(): Promise<void> {
    return (this.carded ??= (async () => {
      this.renderer = await App.begin(this.q);
          const lost = this.renderer.onDeviceLost;
      this.renderer.onDeviceLost = (info) => { lost.call(this.renderer, info); this.halt(); this.onLost?.(info.message); };
      buildBlocksOnce();
      holdRoots();
      castPlainly(this.renderer);
      dropColours(this.renderer);
      sendOnce(this.renderer);
      steadyCasters(this.renderer);
      layerByLayer(this.renderer);
      this.follows = followers(this.renderer);
      (globalThis as { __card?: { meet?(a: App): void } }).__card?.meet?.(this); // (somebody who wants to know what keeps the page busy: tools/mac/run.mjs)
      slim(this.renderer);
      sparing(this.renderer);
      sentAfter((this.renderer.backend as unknown as { device?: unknown }).device);
      this.parcels = inParcels((this.renderer.backend as unknown as { device?: unknown }).device);
      plainMips(this.renderer);
      tellCopies(this.renderer);
      jointly(this.renderer);
      asKin(this.renderer);
      onlySeen(this.renderer, (c) => (c === this.camera && this.terrain?.hiding ? this.terrain.horizon : null));
      const kept = () => (this.sky.sun as { kept?: KeptSunShadow }).kept;
      this.shaders = new SideBySide(this.renderer, this.scene, () => { kept()?.forget(); this.hollow?.forget(); this.temporal?.reset(); }, () => { kept()?.stale(); this.hollow?.again(); this.sky.street?.again(); });
      this.renderer.setClearColor(0x000000, 1);
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.renderer.toneMapping = THREE.NoToneMapping;
      this.camera.layers.enable(MOVERS);
      this.camera.layers.enable(NEARBY);
      noiseTexture(); // (asked for before anything draws with it)
      chance.on = this.builtUp && this.q.get('pick') !== 'off';
      // what sways in the shaders goes by the same clock as all else, so it holds still while a picture is taken
      time.onRenderUpdate(() => this.clock);
    })());
  }
  private carded: Promise<void> | null = null;
  /** a picture to keep is the mean of frames that differ */
  private get builtUp(): boolean { return this.q.get('temporal') !== 'off' || this.q.has('still'); }
  private heaven(doc: Omit<Eve, 'lies' | 'grows'>): void { this.sky = new Sky(this.scene, this.renderer, doc as unknown as WorldDoc); }
  /** What makes a picture of the world as it is drawn. */
  private lens(): void {
    this.pipeline = new THREE.RenderPipeline(this.renderer);
    this.pipeline.outputColorTransform = false;
    const p = (this.world = pass(this.scene, this.camera, { samples: 0 }));
    if (this.q.get('hollow') !== 'off') this.hollow = new Hollow();
    this.finish = makeFinish(p, this.camera, { reach: [0.2, 60], local: 0.24, middle: 0.55, sunLuminance: 1.3, hollow: this.hollow, lamps: nearLamps });
    this.rain = new Rain(p, this.renderer, this.camera, this.sky, () => this.terrain, () => this.street);
    this.snow = new Snow(this.renderer, this.scene, this.sky, () => [this.sky.dome, this.sky.dark.stars, this.trees.group, this.plants.group, this.water.group, this.life.group, ...this.street.goers, this.snow.group]);
    this.scene.add(this.snow.group);
    this.photo = new PhotoLayer(this.src);
    this.shutter = new Shutter(p.getTextureNode('output'));
    this.inSight = new InSight(p as unknown as { getTexture(name: string): THREE.Texture });
    // light into colour, and the photo stuck to the world, for a pixel of the world as drawn
    const develop = (c: unknown) => {
      const shown = renderOutput(vec4(film(this.sky.glare.over(this.finish.apply(c, screenUV), screenUV, p.getTextureNode('depth')).rgb, this.exposure, this.opened), 1), THREE.NoToneMapping, THREE.SRGBColorSpace);
      return this.photo.over(shown.rgb, p.getTextureNode('depth').sample(screenUV).r, (d, own, lacks, bare) => this.sky.low.over(d, own, lacks, bare));
    };
    waited.in = p.renderTarget;
    if (this.builtUp) {
      this.temporal = makeTemporal(p, this.camera, { shade: develop, spec: { sharpen: 0.6 } });
      p.contextNode = this.temporal.context;
      if (REUSE) this.temporal.aside = (this.reuse = new Reuse(this.renderer, p, this.camera, this.temporal.context.value)).aside;
      this.ratio *= Math.min(1, Math.max(0.5, Math.sqrt(DRAWN / (innerWidth * innerHeight)) / this.ratio));
    }
    if (this.temporal && PIECES !== 'off') { this.apace = PIECES !== 'when'; this.pieces = new Pieces(this.renderer, this.scene, p, this.temporal, this.finish, this.camera, this.rain); this.pieces.dropped = () => this.reuse?.forget(); this.pieces.every = Number(PIECES) || 1; }
    this.pipeline.outputNode = vec4(this.photo.print((this.temporal ? this.temporal.picture(screenUV) : develop(p)).rgb).rgb, 1);
  }
  /** THE LAST SECOND OF AN OPENING DONE IN THE SECONDS BEFORE. For as long as a rough copy's maps are on their way the page has nothing to do, and once they were there it wrote the
   *  shaders of the sky, the clouds and the lens, forty of them, while somebody waited (2026-12-25). None of those hangs on the place but for its hour and its weather, which the kit
   *  tells. So they are made as soon as that is there, a slice in each of the screen's frames, until the papers come. Switch: ?dawn=off. */
  dawn(eve: Eve, { facing, materials, city }: Pick<Coming, 'facing' | 'materials' | 'city'>): void {
    if (App.come || this.eve || this.q.get('dawn') === 'off' || this.q.has('hold') || this.q.has('still')) return;
    const enough = (): boolean => App.come;
    this.eve = (async () => {
      await this.table();
      this.heaven(eve);
      this.sky.shade.lies(eve.lies);
      await breath();
      await this.sky.like(null, this.src, eve.sun);
      await this.sky.dark.load(new Source(''));
      this.sky.dark.when(Date.parse(eve.time.utc));
      await this.sky.foresee(eve.sun);
      this.sky.set(eve.sun, eve.moon);
      await breath();
      await this.sky.ready();
      this.lens();
      this.resize();
      this.light();
      await breath();
      if (enough()) return;
      this.sky.bake();
      await breath();
      // (a wall of nothing far off, so that what draws the houses is asked for)
      if (facing.list.length) {
        this.skins = { as: JSON.stringify([facing.list, facing.steep]), lent: Surfaces.load(new Source(''), facing.list, facing.steep) };
        this.walls = new Walls(await App.shared(), this.sky, this.skins.lent, eve, city);
        this.blind = this.walls.blind();
        this.scene.add(this.blind);
        await breath();
        this.plain = Bridges.ahead(await App.shared(), this.sky);
        this.blind.add(this.plain.blind);
        this.soil = await this.bare(materials, eve.ground);
        if (this.soil) this.scene.add(this.soil.land.group);
      }
      await this.shaders.begin(() => this.pipeline.render(), enough);
      Raised.note(`dawn ${this.shaders.told()}`);
    })();
    this.eve.catch(() => undefined);
  }
  private eve: Promise<void> | null = null;
  private skins: { as: string; lent: Surfaces } | null = null;
  private walls: Walls | null = null;
  private blind: THREE.Object3D | null = null;
  private plain: ReturnType<typeof Bridges.ahead> | null = null;
  /** The ground with nothing known of it but what covers it in that region (Terrain.ahead), and all that hangs on; `as`: what of a place it hangs on. */
  private soil: { as: string; land: Terrain; surfaces: Surfaces; grain: Grain | null; lying: Floor | null; afar: Afar | null } | null = null;
  private async bare(of: Coming['materials'], g: Eve['ground']): Promise<App['soil']> {
    if (!g || !of.list.length || this.q.get('soil') === 'off' || this.q.get('rock') === 'old') return null;
    const surfaces = Surfaces.load(new Source(''), of.list, of.steep, g.cliffs?.kind), grain = this.grained(surfaces, g.cliffs), lying = g.floor ? new Floor(surfaces, g.floor, this.sky.sunDir, g.plants?.sward) : null;
    const afar = await this.fromAfar(new Source(''), g, surfaces);
    return { as: App.soilAs(of, g), surfaces, grain, lying, afar, land: Terrain.ahead(g.rings, await App.shared(), afar, lying, grain) };
  }
  private static soilAs(of: Coming['materials'], { cliffs: c, floor, plants }: Pick<WorldDoc, 'cliffs' | 'floor' | 'plants'>): string { return JSON.stringify([of.list, of.steep, c?.kind, c?.lie, c?.nature, c?.bedded, c?.whole, floor, plants?.kind, plants?.clings]); }
  private async fromAfar(src: Source, { column, cliffs, plants, snow }: Pick<WorldDoc, 'cliffs' | 'plants'> & Partial<Pick<WorldDoc, 'column' | 'snow'>>, s: Surfaces | null): Promise<Afar | null> {
    if (this.q.get('afar') === 'off') return null;
    const out = await Afar.load(src, column, s, cliffs?.kind, plants?.kind ?? '', plants?.bushes, this.sky.sunDir, snow, cliffs?.bedded, cliffs?.whole);
    out.clings = (plants?.clings ?? 0) > 0.3;
    return out;
  }
  private grained(s: Surfaces | null, c: WorldDoc['cliffs']): Grain | null { return s && c?.kind && s.at(c.kind) >= 0 ? new Grain(s, c.kind, c.lie, c.nature, this.sky.sunDir) : null; }

  /** once all of its papers are here: a draft may stand before they are (`lies`, load.ts), and whoever reads its sources or its stories waits for this */
  entire: Promise<void> = Promise.resolve();
  async start(): Promise<void> {
    const doc = (this.doc = await this.src.json<WorldDoc>('world.json'));
    for (const n of doc.lies?.late ?? []) this.src.awaited.add(n);
    document.title = `${doc.title ?? 'Photocopy'} · Photocopy`;
    App.come = true;
    this.up.done('papers');
    const late = this.q.get('late'), above = late === 'on' || (late !== 'off' && this.q.has('joined') && !unseen() && !doc.photos.length); // (see `furnish` below)
    firstThings(above);
    this.src.ahead(files(doc, true)); this.src.ahead(files(doc), true);
    // (a draft hands over its ground while all that stands on it is still being made. What does is waited for where it is read, `told`; its first views, the hour and who is about
    // before anything asks for those; and what follows with the plants, `later`)
    const when = this.q.get('when'), then = when ? moment(doc, when) : NaN, past = (): void => { if (Number.isFinite(then)) setBack(doc, then); };
    past();
    const { lies } = doc, takes = (all: Partial<WorldDoc>): void => { const was = doc as unknown as Record<string, unknown>; for (const [k, v] of Object.entries(all)) if (JSON.stringify(was[k]) !== JSON.stringify(v)) was[k] = v; past(); };
    const later = !lies ? Promise.resolve() : this.src.rest!.then((all) => {
      takes(all);
      delete doc.lies;
      document.title = `${doc.title ?? 'Photocopy'} · Photocopy`;
      this.src.ahead(files(doc, true)); this.src.ahead(files(doc), true);
    });
    this.entire = later;
    later.catch(() => undefined); // (whoever awaits it below hears of it)
    const told = <K extends keyof WorldDoc>(...keys: K[]): Promise<void> => (!lies ? Promise.resolve() : Promise.all(keys.map((k) => this.src.part(k))).then((v) => takes(Object.fromEntries(keys.map((k, i) => [k, v[i]])) as Partial<WorldDoc>)));
    const asked = Number.isFinite(then) ? told('buildings').then(() => Weather.load(doc, this.src, then)).catch(() => null) : null;
    const column = this.q.get('afar') === 'off' ? null : doc.column ?? null, lands = Terrain.survey(this.src, doc, column);
    if (doc.folk || doc.streets) void (lands.near ?? lands.rings[0]).then(posesAhead, () => undefined);
    if (this.eve) await this.eve.catch((e: unknown) => { console.warn('ahead of its papers:', e); this.pipeline = undefined as never; });
    await this.table();
    this.up.done('card');
    // (the lens right after the sky, whether they were made ahead or not: three.js lays out what shaders have in common by which of it was there first, and in another order they are others)
    if (this.pipeline) this.sky.of(doc); else { this.heaven(doc); this.lens(); }
    if (this.walls && !this.sky.shade.fits(doc.rings.slice(1, 4))) this.walls = null;
    // each asks at once for its work to be done aside (aside.ts), and what needs it waits; the longest wait, the trees, comes last
    const lent = doc.facing && (doc.buildings?.rows || lies?.houses) ? this.skins?.as === JSON.stringify([doc.facing.list, doc.facing.steep]) ? this.skins.lent : Surfaces.load(this.src, doc.facing.list, doc.facing.steep) : null, soil = this.soil && doc.materials && this.soil.as === App.soilAs(doc.materials, doc) ? this.soil : null, surfaces = soil ? soil.surfaces : doc.materials && this.q.get('rock') !== 'old' ? Surfaces.load(this.src, doc.materials.list, doc.materials.steep, doc.cliffs?.kind) : null;
    if (lent) lent.footing = doc.facing!.foot;
    const grain = soil ? soil.grain : this.grained(surfaces, doc.cliffs);
    const trees = told('trees').then(() => Trees.load(this.src, doc, this.sky, this.renderer));
    trees.catch(() => undefined);
    const tiles = Cliffs.tiles(this.src, doc, !!grain, column);
    tiles.catch(() => undefined);
    const [layers, reliefs] = await Promise.all([App.shared(), Relief.load(this.src, doc)]);
    Raised.note('layers');
    if (soil?.lying) soil.lying.grown(doc.plants?.sward ?? []);
    const lying = soil ? soil.lying : surfaces && doc.floor ? new Floor(surfaces, doc.floor, this.sky.sunDir, doc.plants?.sward) : null;
    const on = doc.cliffs?.coat?.kind, moss = surfaces && on && surfaces.at(on) >= 0 ? new Grain(surfaces, on) : null;
    const same = soil && !doc.column && !doc.snow, afar = same ? soil.afar?.grown(doc.plants?.bushes) ?? null : await this.fromAfar(this.src, doc, surfaces);
    Raised.note('afar');
    const rest = Promise.all(([Cliffs.load(this.src, doc, tiles, layers, reliefs, grain, this.sky.sunDir, afar, moss, above), told('buildings').then(() => { this.sky.town(doc); return Buildings.load(this.src, doc, layers, this.sky, lent, this.walls); }), Bridges.load(this.src, doc, layers, this.sky, this.plain), trees] as const).map((q, i) => q.then((v) => { Raised.note(['cliffs', 'walls', 'bridges', 'trees'][i]); return v; })) as unknown as [Promise<Cliffs>, Promise<Buildings>, Promise<Bridges>, Promise<Trees>]);
    rest.catch(() => undefined);
    const land = same && soil.land.fits(doc) ? soil.land : null;
    if (!land) this.soil?.land.group.removeFromParent();
    this.soil = null;
    this.terrain = await Terrain.load(this.src, doc, lands, layers, reliefs, afar, lying, grain, land);
    this.sky.ground = (x, z) => this.terrain.height(x, z);
    this.up.done('ground');
    await breath();
    this.paving = new Paving();
    this.water = await Water.load(this.src, doc, this.sky, this.renderer);
    this.up.done('water');
    await breath();
    this.plants = new Plants();
    this.terrain.shadeFor(this.sky.sun.shadow);
    [this.cliffs, this.buildings, this.bridges, this.trees] = await rest;
    this.up.done('houses');
    if (doc.trees) this.trees.ground((x, z) => this.terrain.height(x, z));
    if (this.terrain.hiding) this.trees.height = (x, z) => this.terrain.height(x, z);
    await breath();
    const roofs = this.q.get('roofs') !== 'off' && this.terrain.hiding ? new Roofs(this.buildings, (x, z) => this.terrain.height(x, z), this.bridges.parts, this.q.get('roofs') !== 'houses') : null;
    await breath();
    if (roofs) Horizon.roofs = roofs;
    const lift = (x: number, z: number): number => this.paving.lift(x, z), crown = (x: number, z: number): number => this.paving.crown(x, z);
    this.street = Street.bare(doc, this.terrain, this.sky, lift, crown);
    this.life = new Life();
    this.furnish = async (): Promise<void> => {
      const begun = lies && (doc.streets.length || doc.things.length) ? await Street.begin(doc, this.terrain, this.buildings) : null, add = (...g: { group: THREE.Object3D }[]): void => { this.scene.add(...g.map((q) => q.group)); this.was.frames = 0; };
      await later;
      const rising = this.cliffs.rise?.().then(() => { this.was.frames = 0; this.seen.land = -1; });
      rising?.catch(() => undefined);
      const paving = Paving.load(this.src, doc, this.terrain, layers); // (aside, and the street waits for it)
      paving.catch(() => undefined);
      const plants = await Plants.load(this.src, doc, this.sky, this.terrain, layers, this.water);
      this.plants = plants;
      add(plants);
      this.up.done('plants');
      this.paving = await paving;
      turn(this.paving.group, 'first');
      this.paving.group.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.renderOrder) o.renderOrder = 0.4; });
      add(this.paving);
      this.seen.land = -1;
      await breath();
      this.rooftops = await Rooftops.load(this.src, doc, this.sky);
      add(this.rooftops);
      await breath();
      this.rocks = Rocks.load(doc, this.plants, layers, grain, moss);
      add(this.rocks);
      this.up.done('rocks');
      await breath();
      this.life = await Life.load(doc, this.terrain, this.plants, this.trees, this.water, this.sky, (x, z) => lift(x, z) || crown(x, z));
      this.up.done('life');
      await breath();
      this.far = await FarHouses.load(this.src, doc.far_houses);
      await breath();
      for (let i = 0, S = this.buildings.spans ?? []; i + 7 < S.length; i += 8) this.far.skyline.take(S[i + 2], S[i + 4], S[i + 5], S[i + 7], S[i + 6]);
      for (const { geometry: { boundingBox: b } } of this.bridges.parts) if (b) this.far.skyline.take(b.min.x, b.min.z, b.max.x, b.max.z, b.max.y);
      add(this.far);
      this.outer = await OuterStreets.load(this.src, doc, this.terrain);
      await breath();
      const street = await Street.load(doc, this.terrain, this.sky, this.buildings, this.trees, this.water, lift, crown, begun, this.outer, this.plants?.planted);
      street.hard = () => Math.max(this.rain?.falling.value ?? 0, this.snow?.falling.value ?? 0);
      street.awnings = (x, z, r, each) => this.trimmings?.awnings(x, z, r, each);
      if (this.ms) street.hour(this.ms);
      // the quarter of a minute it has been going on for before anybody looks; and what went by on the clock meanwhile
      for (let i = 0; i < 2; i++) await inSpells(street.steps(this.camera, this.clock, true));
      this.street = street;
      if (this.outer) await this.terrain.rings[1].streets?.there;
      this.lampAfar();
      add(street, this.life);
      if (this.wears) this.dress(this.wears, true);
      this.up.done('streets');
      await breath();
      this.trimmings = new Trimmings(doc, this.buildings, this.terrain, (x, z) => this.street.plan?.solid(x, z) ?? false, layers, this.sky, this.q.has('hold') || this.q.has('still'), (x, z) => this.street.plan?.top(x, z) ?? -Infinity);
      add(this.trimmings);
      this.up.done('trimmings');
      await breath();
      this.screens = new Screens(doc, this.sky);
      this.flags = new Flags(doc.flags ?? [], this.sky);
      void this.screens.here.then(() => this.street.told());
      this.fountains = new Fountains(doc, this.sky);
      this.bulbs = await Bulbs.load(this.src, doc, this.sky);
      this.sails = new Sails(doc, this.sky, (x, z) => this.terrain.height(x, z), this.water.broad);
      this.sticks = this.q.get('sticks') === 'off' ? new Sticks() : await Sticks.load(doc.photos, this.src);
      if (this.q.get('scars') !== 'off' && doc.scars) {
        this.scars = Scars.load(doc.scars, this.terrain, this.plants.ground, lying);
        this.plants.brink.taken = (x, z) => this.scars.holds(x, z);
      }
      add(this.screens, this.flags, this.fountains, this.bulbs, this.sails, this.sticks, this.scars, await Afield.load(this.src, doc.afield));
      await rising;
      this.up.done('things');
    };
    // a town is a great many things, and nobody who falls into it out of the sky sees more of them at first than its ground, its houses, its trees and its water. So those are
    // shown, and the rest comes in on the way down (`furnish`). That is how the site opens a place (stage.ts `first`). Whoever begins on foot, a script, a picture, a photo that is laid over all that
    // stands there, and a world next door that nobody sees yet have it all before they begin. `?late=on` and `?late=off` say which
    const first = told('views', 'stands', 'folk', 'time', 'sun', 'moon');
    if (!above) { await Promise.all([first, this.terrain.there]); await (this.furnished = this.furnish()); this.full = true; }
    for (const g of [this.terrain, this.cliffs, this.buildings, this.bridges, this.trees, this.water]) turn(g.group, 'first');
    together(this.buildings.group, this.buildings.casters, this.bridges.group);
    // (the longest shader first, always: three.js writes what two of them share as the first of them has it, and in another order none of them is the one that was made ahead)
    if (!this.blind && this.buildings.walls) { this.blind = this.buildings.walls.blind(); this.scene.add(this.blind); }
    this.scene.add(this.terrain.group, this.cliffs.group, this.buildings.group, this.buildings.casters, this.bridges.group, this.trees.group, this.water.group);
    // what stands about is drawn before the houses, those before the pavement, and the ground last of all: whatever is behind something is then never painted
    if (this.q.get('order') !== 'off') for (const [g, k] of [[this.cliffs.group, 0.3], [this.terrain.group, 0.5]] as [THREE.Object3D, number][]) g.traverse((o) => { if ((o as THREE.Mesh).isMesh && !o.renderOrder) o.renderOrder = k; }); // (a group with an order of its own would come after everything else, the sky too)
    await breath();
    this.sky.shade.over(this.terrain);
    this.sky.groundColour.value.copy(this.terrain.mean);
    landAbout.value.copy(this.terrain.mean);
    thrown(doc.thrown ? await this.src.texture(doc.thrown.map, false) : null, doc.thrown ?? null);
    await this.sky.like(doc.photos[0] ?? null, this.src, this.sunAt(doc.photos[0]));
    // (where one stands first, and the picture of the near ground, are the last that a rough copy hears of. Meanwhile the shaders of all that stands there are written)
    if (above && lies && this.eve) {
      let is = false;
      void first.then(() => Raised.note('first')); void this.terrain.there.then(() => Raised.note('painted'));
      const all = Promise.all([first, this.terrain.there]).then(() => { is = true; });
      all.catch(() => { is = true; });
      if (!is) {
        const c = this.camera, g = this.terrain.height(0, 0);
        aim(c, { position: [0, Math.max(g, this.terrain.height(0, 900)) + 420, 900], yaw: 0, pitch: -24, roll: 0, vfov: 45 }); // (as whoever comes out of the sky sees it, near enough)
        this.terrain.update(c); this.trees.update(c, true);
        await this.shaders.begin(() => this.pipeline.render(), () => is);
      }
      Raised.note(`written ${this.shaders.told()}`);
      await all;
    }
    await Promise.all([first, this.terrain.there]);
    Raised.note('views');
    await Promise.all([settled(this.furnished ? 'near' : 'afar'), this.sky.dark.load(new Source(''))]);
    hold(false);
    Raised.note('settled');
    this.sky.dark.when(Date.parse(doc.time.utc));
    await breath();
    this.sky.set(doc.sun, doc.moon);
    await breath();
    await this.sky.ready();
    Raised.note('light');
    await breath();
    this.sky.bake();
    this.up.done('sky');

    await breath();
    this.rain.ring = doc.rings[0];
    this.photo.sun.value = this.sunAt(doc.photos[0]).alt;
    this.resize();
    this.light();
    if (when) { const w = await asked; if (w) await this.date(then, w); else console.warn(`no weather is known for ${when}`); }
    if (this.q.has('hold') || this.q.has('still')) await Promise.all([this.screens?.here, this.flags?.here, this.life?.whole()]); // a script waits for what the lit boards show, and for the animals as they are close up
    firstThings(false);
    this.up.done('ready');
    this.ready = true;
  }

  /** Where the sun stood when a photo was taken; the world's own where nobody knows. */
  private sunAt(d?: PhotoDoc | null): { alt: number; az: number } {
    const { lat, lon } = this.doc.anchor;
    return d?.when && Date.parse(d.when) !== Date.parse(this.doc.time.utc) ? sun(lat, lon, Date.parse(d.when)) : this.doc.sun;
  }

  /** Put up what is not there yet: people, cars, lamps, shop fronts, animals, stones. */
  private furnish: () => Promise<void> = () => Promise.resolve();
  /** when all of that is there; null before it is begun */
  furnished: Promise<void> | null = null;
  /** Whoever uncovers the place with something that must not falter (the site's lamp): what is still to come waits until this is over. */
  curtain: Promise<void> | null = null;
  /** Bring it in while the place is seen, in spells between its frames. */
  private bring(): void {
    if (this.furnished) return;
    livingIn(true);
    this.furnished = this.furnish().catch((e: unknown) => { console.error('not all of the place is there:', e); }).finally(() => { livingIn(false); this.shaders.written?.again(); this.full = true; });
  }

  /** Once everything is there: for whoever needs the whole street (Ride), or looks at all there is (tests/shaders.mjs). */
  all(): Promise<void> { this.bring(); return this.furnished!; }

  /** Bring back the clouds of a photo's own sky. */
  under(d: PhotoDoc): Promise<void> {
    this.photo.sun.value = this.sunAt(d).alt;
    return this.sky.like(this.weather ? null : d, this.src, this.sunAt(d)).then(() => this.sky.rain(this.asked));
  }

  /** the moment the sky is set to, once somebody has moved the clock */
  ms = 0;
  /** The sun alone, between one step of a passing day and the next. */
  creep(ms: number): void { this.sky.turn(sun(this.doc.anchor.lat, this.doc.anchor.lon, ms)); }
  /** Move the clock. The sky is worked out at once; the light it throws round corners follows when the hand rests, or while the
   *  day passes by itself (`slowly`) every other second. */
  time(ms: number, exact = false, slowly = false): void {
    const { lat, lon } = this.doc.anchor;
    this.ms = ms;
    if (this.weather) this.hour(ms);
    this.sky.dark.when(ms);
    if (!slowly) this.sky.set(exact ? this.doc.sun : sun(lat, lon, ms), exact ? this.doc.moon : moon(lat, lon, ms));
    else if (!this.sky.glide(sun(lat, lon, ms), moon(lat, lon, ms))) return;
    this.street.hour(ms);
    this.light();
    const now = performance.now();
    if (slowly && now - this.baked < 2000) return;
    if (now - this.baked > 90) { this.sky.bake(); this.baked = now; } else { clearTimeout(this.settle); this.settle = window.setTimeout(() => this.sky.bake(), 120); }
  }
  private settle = 0;
  /** seconds the clock is behind the page's */
  private lost = 0;
  /** Move the clock on to now. It starts with the first picture: a world that took a quarter of a minute to load had its whole street walk through that
   *  quarter before anybody saw it. And no picture is more than a tenth of a second after the last (on a slow page
   *  everybody goes slower, rather than in leaps): whatever holds the page up, or a tab that was left
   *  and is come back to, goes on from where it was, rather than having to make up for the time it lost, which holds it up again. */
  private tick(): void {
    const now = performance.now() / 1000;
    if (!this.moves && this.ticks) { this.lost = now - this.clock; return; }
    if (!this.ticks && !this.lost) this.lost = now - this.clock;
    this.ticks = true;
    this.lost = Math.max(this.lost, now - this.clock - 0.1);
    this.clock = now - this.lost;
  }
  private ticks = false;
  private readonly exposure = uniform(new THREE.Vector3(1, 1, 1));
  private readonly opened = uniform(1);
  private beside = 1;
  private besideNow = 1;
  private readonly graded = new Map<PhotoDoc, number>();

  /** Let it rain so hard (0 to 1) under a closed sky, or let it stop and give the sky back. `now`: with the street wet at once. */
  pour(hard: number, now = false): void {
    this.asked = hard;
    this.drops(now);
    this.sky.rain(hard);
    clearTimeout(this.settle);
    this.settle = window.setTimeout(() => this.sky.bake(), 120);
  }

  /** the rain that somebody asked for, over what the hour has */
  asked = 0;
  private drops(now: boolean): void {
    const h = this.now;
    this.rain.set(Math.max(this.asked, h ? Math.min(1, Math.sqrt(h.rain / 10)) : 0), now, h?.wet, h ? [Math.min(1, h.deep * 30), h.paved, h.road] : undefined);
  }

  // ---------------------------------------------------------------- the weather of any date (weather.ts)

  /** the days that were asked for, and the hour of them it is; null while the world keeps to its own */
  weather: Weather | null = null;
  now: Hour | null = null;
  private wears: Hour | null = null;
  private seeking = false;
  /** Hours the clocks there are before Greenwich's on that day. */
  offset(ms: number): number { return clockOf(this.doc, ms); }

  /** Have the real weather of a moment, or the world's own again with null. False if nobody has a record of it. */
  async date(ms: number | null, known: Weather | null = null): Promise<boolean> {
    const first = !this.weather, { doc } = this;
    if (ms === null) {
      if (first) return true;
      this.weather = this.now = this.wears = null;
      this.sky.weather(null);
      this.snow.set(null, true);
      ownSnow.value = 1;
      this.drops(true);
      if (doc.water) this.water.blow(doc.water.wind);
      if (doc.folk) this.street.weather({ air: doc.folk.air, day: doc.folk.day, out: doc.folk.out, sit: doc.folk.sit }, true);
      this.plants.group.position.y = this.paving.group.position.y = 0;
      this.street.shut = false;
      await this.grow(Date.parse(doc.time.utc));
      this.street.offset = doc.time.offset_h;
      const there = new Date(Date.parse(doc.time.utc) + doc.time.offset_h * 3600000);
      if (doc.weather) this.screens?.tell(there.getUTCHours(), there.getUTCMinutes(), doc.weather.temperature_2m);
      await this.under(this.photo.current ?? doc.photos[0]);
      return true;
    }
    const w = known ?? (this.weather?.has(ms) ? this.weather : await Weather.load(doc, this.src, ms));
    if (!w) return false;
    this.weather = w;
    ownSnow.value = 0;
    if (first) await this.sky.like(null, this.src, this.doc.sun); // (the sky of a photo is another day's)
    this.busy = true;
    try {
      this.wears = null;
      const anew = this.hour(ms, true);
      this.time(ms);
      await this.grown;
      if (this.open && anew) await this.whole();
    } finally { this.busy = false; }
    return true;
  }

  /** Go by the hour of the record that it is now. True when all shaders are to be made anew for it. */
  private hour(ms: number, now = false): boolean {
    const w = this.weather!, h = this.now = w.at(ms);
    // the day passes, and the next ones are wanted
    if (!w.has(ms + 6 * 3600000) && !this.seeking) {
      this.seeking = true;
      void Weather.load(this.doc, this.src, ms).then((n) => { if (n && this.weather === w) this.weather = n; }, () => undefined).finally(() => { setTimeout(() => { this.seeking = false; }, 5000); });
    }
    this.street.offset = this.offset(ms);
    this.sky.weather(h);
    this.drops(now);
    const anew = this.snow.set(h, now), was = this.wears;
    this.plants.group.position.y = -h.deep; // what is lower than the snow is deep is under it
    this.paving.group.position.y = h.lost * 0.24; // and nobody clears the streets of a great storm: wheels and feet stand in it
    this.street.shut = h.lost > 0.5;
    if (this.doc.water) this.water.blow(h.record.wind_speed_10m);
    if (now || !was || Math.abs(was.folk.feels - h.folk.feels) > 2.5 || was.folk.snow !== h.folk.snow || Math.abs(was.ms - ms) > 20 * 3600000) {
      this.wears = h;
      this.dress(h, now);
      void this.grow(ms);
      const there = new Date(ms + this.offset(ms) * 3600000);
      this.screens?.tell(there.getUTCHours(), there.getUTCMinutes(), h.record.temperature_2m);
    }
    return anew;
  }

  /** Dress whoever is about for that hour. */
  private dress(h: Hour, now: boolean): void {
    const week = new Date(h.ms + this.offset(h.ms) * 3600000).getUTCDay();
    this.street.weather({ air: h.folk, high: h.high, day: { week, rest: week === 0 || week === 6 }, out: h.out, sit: h.sit }, now);
  }

  private grown: Promise<unknown> = Promise.resolve();
  /** What grows, for that day of the year. (What cannot change yet stays as it is.) */
  private grow(ms: number): Promise<unknown> {
    const t = new Date(ms), month = t.getUTCMonth() + 1 + (t.getUTCDate() - 1) / 31;
    const turn = [this.plants, this.trees].map((g) => (g as { season?(month: number): Promise<void> | void }).season?.(month));
    return (this.grown = Promise.all(turn).catch((e: unknown) => console.warn('the season stays', e)));
  }

  /** Go by another world's clock from here on, with eyes as used to the light as they were there (stage.ts). */
  carry(clock: number, eye: number): void { this.clock = clock; this.lost = performance.now() / 1000 - clock; this.eye = eye; }
  get used(): number { return this.eye; }
  halt(): void { this.renderer.setAnimationLoop(null); }
  /** Let go of the graphics card and all that lies on it. */
  quit(): void {
    this.halt();
    this.onLost = null;
    this.show?.sound.stop();
    this.show = null;
    this.busy = true;
    const b = this.renderer.backend as unknown as { device?: { destroy(): void }; gl?: WebGL2RenderingContext };
    this.scene.clear();
    if (b.device) b.device.destroy(); else b.gl?.getExtension('WEBGL_lose_context')?.loseContext();
  }

  /** Run until the page goes: move, draw, and keep the pixels to what this machine can carry. */
  run(): void {
    let last = performance.now();
    this.renderer.setAnimationLoop((now: number) => {
      const dt = Math.max(0.001, (now - last) / 1000);
      last = now;
      if (this.busy || !this.open) return;
      const from = performance.now();
      this.anew = false;
      this.show?.update(dt);
      if (this.here < 1) this.here = this.show?.rig.flying ? 0 : this.here + Math.min(dt, 0.1);
      if (this.pieces) this.follow(dt);
      this.settled(dt);
      const wrote = writing.ms, stood = this.wrote / 1000;
      panesNear.value = this.apace && RIDES ? 10 : 0;
      this.govern(stood ? Math.max(dt - stood, Math.min(dt, this.going.beat)) : dt); // before the frame is drawn: another size wipes the picture, and after it a slow machine would look at black until the next
      if (this.apart) this.onward(dt);
      else { this.anew = true; this.shaders.moving(() => this.draw()); }
      this.drawn?.();
      if (this.odd) this.odd = false; else this.card?.ask(!this.anew);
      this.wrote = writing.ms - wrote;
      this.work = performance.now() - from - this.wrote;
    });
  }
  /** ms of the last frame that went to shaders for later (written.ts): no measure of what a picture costs */
  private wrote = 0;
  /** all of the place is there; seconds that the camera has rested, and where */
  private full = false;
  private calm = { s: 0, at: new THREE.Vector3(), look: new THREE.Quaternion() };
  /** Somebody stands and looks: the time for shaders that will be wanted when they go on. */
  private settled(dt: number): void {
    const k = this.calm, c = this.camera, still = this.full && !this.street.rider && !this.show?.rig.flying && c.position.distanceToSquared(k.at) < (0.02 * dt) ** 2 && 1 - Math.abs(c.quaternion.dot(k.look)) < 1e-9;
    k.at.copy(c.position); k.look.copy(c.quaternion);
    k.s = still ? k.s + Math.min(dt, 0.1) : 0;
    this.shaders.rest(k.s > 0.7 ? Math.min(dt * 1000, 100) : 0);
  }
  /** ms the page itself had to do in the last frame */
  private work = 0;
  /** something of the world was drawn in this frame, and not only shown */
  private anew = false;
  /** the world was drawn whole between two that are drawn in pieces */
  private odd = false;
  /** tells the pacer how long the card was at each frame */
  private card: { ask(shown: boolean): void } | null = null;

  /** the world in pieces, behind the picture that is shown (pieces.ts) */
  pieces: Pieces | null = null;
  private pacer: Pacer | null = null;
  private even: Whole | null = null;
  /** Is it used? `?pieces=when`: only once the card has shown itself too slow to draw the whole world in every frame, and from then on. Where it is not, all stays as it is without. */
  private apace = false;
  private readonly tardy = new Tardy();
  /** Has whoever visits the camera in hand for the first time? Until then, in the flight that opens a place, all of the world is drawn in every frame: it is what everybody sees first, it turns
   *  and climbs, and shaders come in that hold everything up. */
  private here = 0;
  private get apart(): boolean { return !!this.pieces && this.apace && this.here >= 1 && (!this.fast || this.few > 0) && (this.pieces.every > 1 || !!this.pacer?.listening || !this.moves) && !this.exposing && !this.posing && !this.drawn && !this.q.has('hold') && !this.q.has('still') && this.shutter.open.value <= 0; }
  /** Show the last picture of the world from where the camera is now, and go on with the next. */
  private onward(dt: number): void {
    const p = this.pieces!, t = this.temporal!, now = performance.now() / 1000 - this.lost;
    // nothing moves, nobody looks elsewhere, and all that is built up over frames has come to rest: the card has nothing to do. (Once a second one more, for what
    // comes in by itself: a shop's name, a picture for a screen)
    const c = this.camera, r = this.rest;
    c.updateMatrixWorld();
    if (!r.at.equals(c.matrixWorld) || !r.lens.equals(c.projectionMatrix)) { r.at.copy(c.matrixWorld); r.lens.copy(c.projectionMatrix); r.worlds = 0; r.shown = false; }
    if (!this.moves && r.worlds > t.settle && !p.on && r.shown && now - r.since < 1 && !(this.full && this.shaders.written?.left)) { this.pacer?.idle(dt); return; }
    this.beats.screen++;
    // however one got there (set down in the street out of the flight that opens a place, in one frame that took a second): a picture seen from too far off is streaks
    const off = t.away(c);
    // (and after the page stood still for a while the camera has gone on without a world: half the screen was a blur in a flight over Dumbo, where one more whole picture would not be noticed)
    // Nor is it shown from farther off, or turned farther, than it bears (pacing.ts, strain): then it is time for a whole one, now and as long as the camera goes on
    // like that. And no edge comes in empty by more than a hundredth of the window (over)
    const held = dt > 0.2 ? 0.4 : 1;
    if (off.turn > 0.25 * held || (!TURNS && t.over(c) > 0.02) || off.metres > 0.16 * held * this.clear(c.position)) { this.last = null; if (dt < 0.2) this.apartAt = performance.now(); }
    if (!this.last) {
      // (that is this frame's work, and no measure of what a piece costs)
      this.shaders.moving(() => this.draw());
      this.beats.screen--;
      this.anew = this.odd = true;
      r.worlds++; r.since = now; r.shown = false;
      return;
    }
    // (whoever begins to turn: one world at once, with a margin for the way that is yet to come, and from then on they are drawn in pieces again)
    let whole = false;
    if (TURNS && t.over(c) > 0.02) {
      const { every } = p;
      p.drop();
      p.every = 1;
      try { this.shaders.moving(() => p.step(() => { this.foresee(Math.max(p.told.took, every), true); return this.frame(true); })); } finally { p.every = every; }
      this.last = { clock: this.clock, dt: beat.dt };
      r.worlds++; r.since = now; this.beats.world++;
      whole = this.anew = this.odd = true;
    }
    this.photo.shifted(this.camera);
    t.held = true;
    t.late(this.camera, this.last.dt > 0 ? Math.min(3, Math.max(0, now - this.last.clock) / this.last.dt) : 0);
    try { this.pipeline.render(); } finally { t.held = false; t.late(null); }
    r.shown = r.worlds > t.settle;
    if (whole) return;
    if (this.pacer && (this.pacer.listening || (!p.on && this.pacer.hush()))) return;
    if (p.on && this.early()) return;
    this.anew = true;
    let done = false;
    this.shaders.moving(() => { done = p.step(() => { this.foresee(p.expected); return this.frame(true); }); });
    if (done) { this.last = { clock: this.clock, dt: beat.dt }; r.worlds++; r.since = now; this.beats.world++; }
  }
  /** Is the world that was begun not to go on in this frame, as it would be whole before the camera is there? (pacing.ts, due. `?early=on`: shown as soon as it is whole) */
  private early(): boolean {
    const { going: g, pieces: p, camera: c } = this, on = g.on, far = on.length();
    if (!far || (p!.left > 0.35 && p!.frames > 2) || this.q.get('early') === 'on') return false; // (so far from done nobody can tell when it will be)
    const lead = g.to.clone().sub(c.position).dot(on) / far, how = due(lead, g.v.dot(on) / far, p!.frames * g.beat, this.clear(c.position));
    if (how === 'anew') p!.drop();
    return how === 'wait';
  }
  /** how the camera, and whoever rides below it, have moved of late: metres, and turns about each axis, a second */
  private readonly going = { at: new THREE.Vector3(), look: new THREE.Quaternion(), v: new THREE.Vector3(), w: new THREE.Vector3(), yaw: 0, turn: 0, beat: 1 / 60, had: false, /** where the world that was begun is drawn from, and how far that was from the camera */ to: new THREE.Vector3(), on: new THREE.Vector3() };
  /** One goes so far while a world is drawn, for how near things are, that a picture shown from elsewhere comes apart: a rider among parked cars, a flight to another street
   *  (GitHub's Mac beside other work, 2026-12-25). Or turns so fast that a side of it comes in empty. Then every frame of the screen has the world whole, however few there are of them
   *  (pacing.ts, strain): softer or slower is forgiven, torn is not. */
  private fast = false;
  private fastAt = 0;
  /** ... but not so fast that a world could not have this many frames; and when that was last over */
  private few = 0;
  private fewAt = -1e9;
  /** when a picture was last found to be of no use from where the camera had come to */
  private apartAt = -1e9;
  private readonly ahead_ = new THREE.Vector3();
  /** Metres to what is near somebody there, or thereabouts: half as many as lie below; and in the air among houses half of those to the next wall or roof, beside, below or ahead. (Halved,
   *  as they end: behind an edge is what the last picture did not see. The street goes on.) */
  private clear(e: THREE.Vector3): number {
    // (whoever rides or walks has people and railings at their elbow, also on a bridge, where the ground is forty metres down: a ride over the one at Dumbo took heads and legs off who stood there)
    if (this.street.rider || this.show?.rig.mode === 'walk') return 3;
    const up = (e.y - this.terrain.height(e.x, e.z)) * 0.5, roofs = Horizon.roofs, { v } = this.going;
    if (up < 3) return 3;
    let near = up;
    if (roofs) for (const t of [0, 0.15, 0.3]) {
      const x = e.x + v.x * t, y = e.y + v.y * t, z = e.z + v.z * t;
      if (roofs.peak < y - near * 2) continue;
      if (Math.max(Math.abs(x), Math.abs(z)) > 1200) { near = Math.min(near, Math.max(SKYLINE ? this.far?.skyline.clear(x, y, z, near * 2) ?? 0 : 0, 15, y - roofs.peak) * 0.5); continue; } // (known by the block out there, and off the map not at all)
      // (`roughly`: whatever stands there. What nothing can be hidden behind is near all the same: Marina City's open floors and a tower on legs were not there at all for `at`, and a flight past
      // them at a ship's length had them in shreds, on GitHub's Mac, 2026-12-26)
      near = Math.min(near, Math.max(0, y - roofs.roughly(x, z)) * 0.5);
      for (const d of [6, 12, 20, 32, 50, 75]) {
        if (d * 0.5 >= near) break;
        for (let k = 0; k < 12; k++) near = Math.min(near, Math.hypot(d, Math.max(0, y - roofs.roughly(x + Math.sin(k * 0.5236) * d, z + Math.cos(k * 0.5236) * d))) * 0.5);
      }
    }
    return Math.max(3, near);
  }
  private follow(dt: number): void {
    const { going: g, camera: c } = this, k = 1 - Math.exp(-dt / 0.05), d = c.quaternion.clone().multiply(g.look.clone().invert()), rider = this.street.rider;
    if (d.w < 0) d.set(-d.x, -d.y, -d.z, -d.w);
    const half = Math.hypot(d.x, d.y, d.z), angle = 2 * Math.atan2(half, d.w), step = c.position.clone().sub(g.at);
    if (!g.had || angle > 0.4 || step.length() > 60) { g.v.set(0, 0, 0); g.w.set(0, 0, 0); if (angle > 0.8 || step.length() > 60) this.last = null; } // (put somewhere else at once: the last picture is of no use there)
    else {
      g.v.lerp(step.divideScalar(dt), k);
      g.w.lerp(new THREE.Vector3(d.x, d.y, d.z).multiplyScalar(half > 1e-9 ? angle / half / dt : 0), k);
    }
    const yaw = rider?.at.yaw ?? 0, by = Math.atan2(Math.sin(yaw - g.yaw), Math.cos(yaw - g.yaw));
    g.turn = rider && Math.abs(by) < 0.4 ? g.turn + (by / dt - g.turn) * k : 0;
    g.yaw = yaw; g.had = true;
    g.beat += (Math.min(dt, 0.2) - g.beat) * 0.1;
    g.at.copy(c.position); g.look.copy(c.quaternion);
    const p = this.pacer, own = this.pieces!, takes = Math.max(p?.apiece ?? 80, own.every > 1 ? own.expected * g.beat * 1000 : own.busy * 2.5), turning = g.w.length(), now = performance.now();
    const free = this.clear(c.position), speed = g.v.length(), past = BUSTLE && this.moves ? bustle(this.street.goesBy(c.position, c.getWorldDirection(this.ahead_)), takes) : 0, how = !RIDES && free < AMONG && speed > GOES ? 9 : Math.max(past, strain(speed, TURNS ? turning * 0.5 : turning, takes, free)), most = 1;
    // (and once it is so it stays so until the turn is over: a whole picture has no margin, so the next would only be whole again, and the sharpness would go up and down with every one)
    if (how > most || now - this.apartAt < 400 || this.show?.rig.flying) { this.fast = true; this.fastAt = now; } else if (how < most * 0.6 && (TURNS || turning * takes < 12) && now - this.fastAt > (past > most * 0.3 ? 1500 : 250)) this.fast = false;
    // Between the two: a flight too fast for pictures that are shown for 45 ms, and not for those that are for 25. On a screen of 120 a second that is three frames to a world, forty worlds a second as
    // sharp as the sixty whole ones, and twice the frames. Never near anything (AMONG). `?few=off`
    const set = Number(PIECES), n = !FEW ? 9 : set || (p ? Math.max(p.beat < 12 ? 3 : 2, Math.ceil(own.busy / 5.5)) : 9), brisk = n * (p?.beat ?? 17), few = strain(speed, TURNS ? turning * 0.5 : turning, Math.max(brisk, this.few && own.every > 1 ? own.expected * g.beat * 1000 : 0), free);
    if (!this.fast || free < AMONG || now - this.apartAt < 400 || this.show?.rig.flying || n > 5 || few > most || (!set && (!p || brisk > p.apiece * 0.8 || !p.fits(n)))) { if (this.few) this.fewAt = now; this.few = 0; }
    else if (this.few || (few < most * 0.8 && now - this.fewAt > 400)) this.few = n;
  }
  /** A world that will take `frames` of the screen's is shown for as many again: so it is drawn from where the camera will be when it comes, not from where it is now. Turning, one looks
   *  as far as the middle of that time, or the picture has a side missing; going on, no farther than its beginning, as a picture from ahead has all four missing. What somebody rides
   *  comes along (it is put into the world a few frames after this, and must not have gone on by itself meanwhile). `?foresee=off` */
  private foresee(frames: number, now = false): void {
    const { going: g, camera: c } = this, r = this.street.rider, on = this.q.get('foresee') !== 'off', till = on && !now ? Math.min(0.5, frames * g.beat) : 0;
    this.street.ridden = r ? { ...r.at } : null;
    g.on.set(0, 0, 0);
    if ((!till && !now) || (blind.value > 0 && !r)) return; // (the running board of a cable car goes by the clock of the world)
    const by = g.v.clone().multiplyScalar(till), most = r ? 12 : this.show?.rig.mode === 'air' ? 40 : 0.35, w = g.w.length();
    if (by.length() > most) by.setLength(most);
    // A MARGIN round it, as wide as the picture will be turned either way while it is shown, and a little: or a strip at the side has nothing in it (Jack's MacBook beside other work, arriving over
    // Naperville, 2026-12-25). It takes a few of the pixels while one turns or goes, and none where one stands. `?margin=off`
    const p = c.projectionMatrix.elements, wide = this.q.get('margin') !== 'off', swing = 0.65 * Math.min(0.6, (frames + 1) * g.beat), across = Math.abs(g.w.y), up = Math.hypot(g.w.x, g.w.z);
    const go = by.lengthSq() > 1e-4, m = margin(across * swing, up * swing, p[0], p[5]), { sideways, upward } = m, rim = (n: number): number => (wide && (go || n > 1.002) ? Math.min(1.25, n + 0.012) : 1), x = rim(m.x), y = rim(m.y);
    // (and ahead of where the camera will be when it is shown, no farther than that: the side one turns from was missing instead, a twenty-fifth of the picture with somebody in it mirrored, on GitHub's
    // Mac, whose worlds take a third of a second, 2026-12-26)
    const ahead = Math.min(frames * 0.5 * g.beat, (sideways + 0.004) / Math.max(1e-3, across), (upward + 0.004) / Math.max(1e-3, up));
    const turn = Math.min(0.35, w * Math.min(0.5, (now ? 0 : (frames - 0.5) * g.beat) + ahead));
    if (by.lengthSq() > 1e-6) {
      if (!r && by.y < 0) by.y = Math.min(0, Math.max(by.y, this.terrain.height(c.position.x + by.x, c.position.z + by.z) + 1.2 - c.position.y));
      c.position.add(by);
      g.to.copy(c.position); g.on.copy(by);
      if (this.street.ridden) { const m = this.street.ridden; m.x += by.x; m.y += by.y; m.z += by.z; m.yaw += Math.max(-0.35, Math.min(0.35, g.turn * till)); }
    }
    if (turn > 1e-4) c.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(g.w.clone().divideScalar(w), turn));
    // (`now`: it is shown at once)
    if (x > 1 || y > 1) { c.fov = (Math.atan(Math.tan((c.fov * Math.PI) / 360) * y) * 360) / Math.PI; c.aspect *= x / y; c.updateProjectionMatrix(); }
    c.updateMatrixWorld();
  }
  /** the world that is shown: when it was, and the seconds since the one before */
  private last: { clock: number; dt: number } | null = null;
  private readonly rest = { at: new THREE.Matrix4(), lens: new THREE.Matrix4(), worlds: 0, since: 0, shown: false };
  private readonly beats = { screen: 0, world: 0, since: 0 };
  /** Pictures a second: what the camera moves at, and whole new ones of the world. */
  pace = { screen: 0, world: 0 };

  // ---------------------------------------------------------------- how much is asked of the computer

  /** as somebody set it, and what has been taken out since because the computer cannot carry it: the people's walking, then all movement */
  private asked_: Quality = { people: 'still', motion: true, look: 'auto' };
  private shed = 0;
  /** what somebody set by hand: that is not taken away again */
  private readonly chosen = new Set<string>();
  private awake = 0;
  private strain = { since: 0, ease: 0, wait: 20 };
  /** Told whenever it changes: by whoever set it, or because the computer is busy. */
  onQuality: ((state: Quality, why: 'you' | 'busy') => void) | null = null;
  /** What is drawn now; and with something in hand, have it so. `auto` lets go of movement and people by itself where the computer cannot carry them. */
  quality(q?: Partial<Quality>): Quality {
    if (q) {
      Object.assign(this.asked_, q);
      for (const k of Object.keys(q)) this.chosen.add(k);
      this.shed = 0;
      this.strain = { since: 0, ease: 0, wait: 20 };
      this.settleOn('you');
    }
    const a = this.asked_, n = this.shed, people = this.chosen.has('people') ? a.people : n >= 1 && a.people === 'all' ? 'still' : a.people;
    return { people, motion: this.moves, look: a.look };
  }
  private get moves(): boolean { return this.asked_.motion && (this.shed < 2 || this.chosen.has('motion')); }
  private settleOn(why: 'you' | 'busy'): void {
    const s = this.quality(), street = this.street as unknown as { life?: string };
    if ('life' in street) street.life = s.people === 'all' ? 'move' : s.people;
    if (this.pacer) this.pacer.look = s.look === 'auto' ? 'balanced' : s.look;
    this.life.detailed = s.look === 'sharp'; // (animals close by as whole models)
    this.water.hold = s.motion ? null : this.water.hold ?? performance.now() / 1000;
    this.rest.worlds = 0;
    this.onQuality?.(s, why);
  }
  /** Once in a while: is it too much still, or has there been room to spare for long enough to give something back? */
  private bear(dt: number): void {
    const p = this.pacer, s = this.strain;
    if (!p || this.asked_.look !== 'auto' || !this.open || (this.awake += dt) < 6) return; // (while a place is still coming in, everything is slow)
    if (p.short > 1.6) { s.ease = 0; s.since += dt; } else { s.since = 0; s.ease += p.short <= 1 && p.ratio > 0.7 ? dt : 0; }
    // (never the people themselves: standing still they cost a card little, and of all who had come to Skógafoss nobody was there any more)
    if (s.since > 1.5 && this.shed < 2) { this.shed++; s.since = 0; s.wait = Math.min(300, s.wait * 1.5); this.settleOn('busy'); }
    else if (s.ease > s.wait && this.shed > 0) { this.shed--; s.ease = 0; this.settleOn('busy'); }
  }

  private govern(dt: number): void {
    const lo = this.temporal ? 0.4 : 0.55, hi = Math.min(devicePixelRatio, LESS ? 1 : 2), old = this.q.get('govern') === 'down', set = Number(this.q.get('pixels'));
    const b = this.beats;
    b.since += dt;
    if (b.since > 1) { this.pace = { screen: Math.round(b.screen / b.since), world: Math.round(b.world / b.since) }; b.screen = b.world = b.since = 0; }
    if (set) { if (this.ratio !== set) { this.ratio = set; this.resize(); } return; }
    if (this.pieces && this.apace && this.here >= 1 && !old && !Number(PIECES) && !this.drawn && !this.q.has('hold') && !this.q.has('still')) {
      const g = (this.pacer ??= new Pacer(this.ratio, lo, hi));
      this.card ??= cardTime((this.renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue, (ms, shown) => (this.pacer ? this.pacer.card(ms, shown) : this.even?.card(ms)));
      g.look = this.asked_.look === 'auto' ? 'balanced' : this.asked_.look;
      if (this.rest.shown && !this.moves) return; // (nothing was drawn, and that says nothing)
      const other = g.among(this.fast ? this.few || 1 : Infinity);
      if (g.frame(dt, this.work) || other) { this.ratio = g.ratio; this.resize(); }
      this.pieces.every = g.most === 1 ? 1 : this.few ? this.few : Math.max(g.every, this.pieces.busy > g.beat * 0.4 ? 2 : 1);
      this.pieces.page = this.few ? 5.5 : Math.min(9, Math.max(4, g.beat * (g.short > 1 ? 0.55 : 0.4)));
      g.least = Math.min(8, Math.ceil(this.pieces.busy / this.pieces.page));
      this.bear(dt);
      return;
    }
    const queue = (this.renderer.backend as unknown as { device?: { queue: { onSubmittedWorkDone(): Promise<unknown> } } }).device?.queue;
    if (!old && queue && this.temporal && this.q.get('govern') !== 'late') {
      const g = (this.even ??= new Whole(this.ratio, lo, hi));
      this.card ??= cardTime(queue, (ms, shown) => (this.pacer ? this.pacer.card(ms, shown) : this.even?.card(ms)));
      g.look = this.asked_.look;
      if (this.pieces && this.open && this.tardy.frame(dt, this.work, this.ratio, this.asked_.look === 'sharp')) { this.apace = true; this.rest.worlds = 0; }
      if (g.frame(dt, this.work)) { this.ratio = g.ratio; this.resize(); }
      return;
    }
    if (!old) {
      const g = (this.governor ??= new Governor(this.ratio, lo, hi));
      if (g.frame(dt)) { this.ratio = g.ratio; this.resize(); }
      return;
    }
    const s = this.slow;
    if (dt > 0.25) return;
    s.t += dt; s.n++;
    if (s.t < 0.7) return;
    const ms = (s.t / s.n) * 1000;
    s.t = s.n = 0;
    if (s.wait > 0) s.wait--;
    if (ms > 21 && this.ratio > lo) { s.top = this.ratio; this.ratio = Math.max(lo, this.ratio * Math.max(0.72, Math.sqrt(17 / ms))); s.wait = 14; this.resize(); }
    else if (ms < 17.6 && s.wait === 0 && this.ratio < Math.min(hi, s.top * 0.97)) { this.ratio = Math.min(hi, this.ratio * 1.08); s.wait = 3; this.resize(); }
  }

  /** After the sun moves. */
  light(): void {
    this.finish.sun.value.copy(this.sky.sun.position).normalize();
    this.finish.set({ middle: 0.16 / this.sky.exposure, sunLuminance: 0.17 / this.sky.exposure, white: 0.6 / this.sky.exposure, sunlit: 0.45 + 0.55 * this.sky.darkness.value }); // (what is bright after dark is not lit by the sun, and is hidden from its light like all else)
  }

  /** How many rows of pixels the world is drawn in, no more than the window has: what is thinner than one of them is held to its width (instances.ts). */
  private get rows(): number { return innerHeight * Math.min(1, this.ratio); }
  resize(w = innerWidth, h = innerHeight): void {
    this.pieces?.drop();
    const want = this.q.has('hold') || this.q.has('still') ? 1 : this.ratio;
    if (this.temporal) { // the window stays sharp down to where the world is drawn at half its size
      const window = this.q.has('hold') || this.q.has('still') ? 1 : Math.min(devicePixelRatio, 2, want * 2);
      this.renderer.setPixelRatio(window);
      this.world.setResolutionScale(Math.min(1, want / window));
    } else this.renderer.setPixelRatio(want);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  /** how many pixels tall the world is drawn */
  private tall(): number {
    if (this.asTall) return this.asTall;
    return this.renderer.getDrawingBufferSize(new THREE.Vector2()).y * (this.world?.getResolutionScale() ?? 1);
  }

  /** while it is drawn small: how tall it will be, by which is chosen how finely each thing is drawn */
  private asTall = 0;

  /** metres a drawn pixel covers, a metre away */
  private metres(c: THREE.PerspectiveCamera): number {
    return 2 / (c.projectionMatrix.elements[5] * Math.max(this.tall(), 1));
  }

  pose(p: Pose): void {
    aim(this.camera, p);
  }

  /** Stand exactly where a photo was taken. `fill` crops the photo to the window; otherwise all of it shows. */
  async stand(d: PhotoDoc, fill = false): Promise<void> {
    // the photo sticks to what stands still, so nothing that wanders may be there while it is measured
    await this.lay(d, () => { this.life.group.visible = false; this.street.empty(true); });
    this.life.group.visible = true;
    this.street.empty(false);
    await this.under(d);
    aim(this.camera, standing(d, this.camera.aspect, fill));
  }

  /** Open the shutter as far as the photo's was, and find what the photo's edit did to its colours. */
  async grade(): Promise<void> {
    const d = this.photo.current;
    if (!d) return;
    const done = this.graded.get(d);
    this.sky.exposure *= (done ?? 1) / this.sky.gain;
    this.sky.gain = done ?? 1;
    this.light();
    if (done) return this.photo.refit();
    this.busy = true;
    const W = 96, H = Math.max(8, Math.round((96 * d.height) / d.width)), keep = this.camera.clone();
    const m = this.photo.match.value, f = this.photo.fade.value, u = this.photo.up.value;
    this.photo.match.value = this.photo.fade.value = this.photo.up.value = 0; // the world alone, without the fronts the photo lends it
    this.camera.aspect = d.width / d.height;
    aim(this.camera, standing(d, this.camera.aspect));
    const rt = new THREE.RenderTarget(W * 4, H * 4, { type: THREE.UnsignedByteType });
    const cv = new OffscreenCanvas(W, H), g = cv.getContext('2d', { willReadFrequently: true })!;
    g.drawImage((await this.photo.load(d)).image as CanvasImageSource, 0, 0, W, H);
    const ph = g.getImageData(0, 0, W, H).data, open = this.sky.low.heaven;
    if (open) g.drawImage(open.image as CanvasImageSource, 0, 0, W, H);
    const above = g.getImageData(0, 0, W, H).data, small = new Uint8Array(W * H * 4), sky = new Uint8Array(W * H), near = new Uint8Array(W * H), way = new THREE.Vector3();
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      way.set(((x + 0.5) / W) * 2 - 1, 1 - ((y + 0.5) / H) * 2, 0.5).unproject(this.camera).sub(this.camera.position).normalize();
      const t = this.terrain.reach(this.camera.position, way);
      const over = t === Infinity && !d.skyless; // over the land, but what is there may be all housefronts
      const held = this.photo.hides((x + 0.5) / W, (y + 0.5) / H, Math.min(t, 1e5));
      sky[y * W + x] = held ? 2 : over ? 1 : 0;
      // nothing that stands before the photo's sky is to be mistaken for it
      if (over) for (let c = 0; c < 3; c++) ph[(y * W + x) * 4 + c] = above[(y * W + x) * 4 + c];
      // where the frame is all housefront, that is what the photo has most to say about
      const p = way.multiplyScalar(t < 5000 ? t : 0).add(this.camera.position), wet = t < 5000 && (this.water?.top(p.x, p.z) ?? -1e9) > p.y - 0.05;
      near[y * W + x] = (t < 5000 && !held) || (t === Infinity && d.skyless) ? (wet ? 2 : 1) : 0;
    }
    // WebGL hands pictures back from the bottom row up
    const up = !!(this.renderer.backend as unknown as { isWebGLBackend?: boolean }).isWebGLBackend;
    const look = async () => {
      this.renderer.setRenderTarget(rt);
      this.temporal?.reset(); // measured as it is now, not as it was at the last exposure
      await this.whole();
      this.renderer.setRenderTarget(null);
      const px = (await this.renderer.readRenderTargetPixelsAsync(rt, 0, 0, W * 4, H * 4)) as Uint8Array;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
        let s = 0;
        for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) s += px[((up ? H * 4 - 1 - y * 4 - j : y * 4 + j) * W * 4 + x * 4 + i) * 4 + c];
        small[(y * W + x) * 4 + c] = s / 16;
      }
    };
    // first the shutter, then what is left
    await look();
    // by day the light meter is as good a guide as the photo, whose editor may have lifted it; at night only the photo knows how long it was exposed
    const most = 1.5 + 0.2 * (this.sky.darkness.value as number), by = Math.min(most, Math.max(1 / most, this.photo.brighter(small, sky, ph) ** 0.7));
    this.sky.gain *= by;
    this.sky.exposure *= by;
    this.light();
    await look();
    rt.dispose();
    this.photo.fit(small, sky, ph, near);
    this.graded.set(d, this.sky.gain);
    this.photo.match.value = m;
    this.photo.fade.value = f;
    this.photo.up.value = u;
    this.camera.copy(keep);
    if (!keep.view?.enabled) this.camera.clearViewOffset();
    this.camera.updateProjectionMatrix();
    this.busy = false;
  }

  private exposing: { from: number; seconds: number; frames: number; n: number; done: (whole: boolean) => void } | null = null;

  /** Hold the shutter open: so many seconds of this place go into one picture, which stays until `shut`. False if something shut it early. */
  expose(seconds: number, frames = Math.min(420, Math.max(60, Math.round(seconds * 24)))): Promise<boolean> {
    this.shut();
    this.shutter.night.value = this.sky.darkness.value as number;
    this.shutter.white.value = 1 / this.sky.exposure;
    this.shutter.start();
    return new Promise((done) => { this.exposing = { from: this.clock, seconds, frames, n: 0, done }; });
  }

  shut(): void {
    const e = this.exposing;
    if (e) this.lost = performance.now() / 1000 - this.clock;
    this.exposing = null;
    this.shutter.shut();
    e?.done(false);
  }

  /** Draw what is in view now with nothing missing, its shaders made side by side. */
  async whole(): Promise<void> {
    this.pieces?.drop();
    if (unseen()) await this.shaders.sparing(() => this.frame());
    const rock = this.cliffs.ready(this.camera.position); // (cut aside while the shaders are made)
    const own = this.ratio, small = !this.open && !!this.temporal && !unseen() && !this.q.has('hold') && !this.q.has('still') && this.q.get('first') !== 'full';
    if (small) { this.asTall = this.tall(); this.ratio = Math.min(own, UNSEEN); this.resize(); }
    try {
      await this.shaders.whole(() => this.draw());
      Raised.note(`small ${this.shaders.told()}`);
      if (await rock) await this.shaders.whole(() => this.draw());
    } finally {
      if (small) {
        const few = this.ratio, ms = await this.takes();
        this.ratio = own; this.asTall = 0;
        this.resize();
        await this.fit(few, ms);
        Raised.note('fitted');
        await this.shaders.whole(() => this.draw());
        Raised.note(`full ${this.shaders.told()}`);
      }
    }
    this.sky.street?.again(); // (what glass mirrors was drawn first of all, with half the town still missing)
    this.blind?.removeFromParent(); this.blind = null;
    this.open = true;
    this.up.whole();
    if (this.curtain && this.q.get('bring') !== 'now') void this.curtain.then(() => this.bring()); else this.bring();
  }

  /** How long the card and the page take over one frame, milliseconds: the quickest of a few, for a card that was idle is slow at first. */
  private async takes(): Promise<number> {
    let best = Infinity;
    for (let i = 0; i < 4; i++) {
      const from = performance.now();
      this.shaders.moving(() => this.draw());
      await this.shaders.through();
      best = Math.min(best, performance.now() - from);
      if (best < HEAVY / 2 || (i && best > 400)) break;
    }
    return best;
  }

  /** With how many pixels it can begin: a weak card, or one that another program keeps busy, came down to those only while one was already flying, a second or two a frame.
   *  `few`: another number of them, and what a frame took with those; the rest of a frame is not the pixels' doing, and giving more of them up would bring nothing. */
  private async fit(few: number, ms: number): Promise<void> {
    if (Number(this.q.get('pixels'))) return;
    const all = await this.takes();
    if (all < HEAVY || few >= this.ratio) return;
    const each = Math.max(1e-6, (all - ms) / (this.ratio ** 2 - few ** 2)), room = Math.max(FITS, ms * 1.25) - ms;
    const to = Math.max(0.4, Math.min(this.ratio, Math.sqrt(few ** 2 + room / each)));
    this.fitted = { all: Math.round(all), few: Math.round(ms), from: this.ratio, to };
    if (to > this.ratio * 0.95) return;
    this.ratio = to;
    this.resize();
  }
  /** what that came to, for whoever asks */
  fitted: { all: number; few: number; from: number; to: number } | null = null;

  /** Lay a photo onto the world. `more`: what is to be done just before the world is measured from where it was taken. */
  async lay(d: PhotoDoc, more?: () => void): Promise<void> {
    await this.cliffs.ready(new THREE.Vector3(...d.pose.position), true);
    // (before anything is shown every shader in it is new: asked for all at once, they held up the page beside the Snake River for 5.6 s on a new MacBook)
    const draw = this.open ? undefined : (frame: () => void) => this.shaders.whole(() => this.shaders.again(frame));
    try { await this.photo.use(d, this.renderer, this.scene, (c) => { this.prepare(c); more?.(); }, (x, z) => this.terrain.height(x, z), draw); } finally { this.cliffs.hew?.let(); }
  }

  /** Once it is dark, the lamps of the streets past the near ring: from the air a town by night is its streets. */
  private lampAfar(): void {
    if (this.lamped || !this.outer?.ready || !((this.sky.darkness.value as number) > 0.01)) return;
    this.lamped = true;
    this.street.afar(this.outer.lamps());
  }

  prepare(c: THREE.PerspectiveCamera): void {
    this.aim();
    this.terrain.update(c);
    this.cliffs.update(c, this.tall());
    this.bridges.update(c.position, this.metres(c));
    if (this.sky.update(c)) { this.light(); this.aim(); this.terrain.update(c); }
    this.trees.update(c, true);
    this.plants.update(c, true);
    this.water.update(c, true);
    this.rocks?.update(c, true);
    this.scars.update(c.position, true);
    this.life.update(c, true);
  }

  /** metres round the eye where people have no head and chest: in the saddle, for one's own */
  set saddle(m: number) { blind.value = m; }

  /** With one's shoulder at a house wall it stands nearer than anything else may: left out, one would look right through it into an empty house. */
  private walled({ x, y, z }: THREE.Vector3): boolean {
    const plan = this.street?.plan, slabs = this.street?.slabs;
    for (let i = 0; i < 8; i++) { const u = x + Math.sin(i * 0.785) * 0.7, v = z + Math.cos(i * 0.785) * 0.7; if ((plan?.solid(u, v) && plan.top(u, v) > y - 0.7) || slabs?.low(u, v, y - 1.65)) return true; }
    return false;
  }

  /** A photo out of a window stands inside a house: draw what lies beyond its walls, until the camera has left them behind. */
  private lean(): void {
    const own = this.photo.current?.pose, c = this.camera;
    // in the saddle one's own hands and sleeves are nearer than that too; with the nose against a cliff its blocks stand nearer than anything else may; a depth kept the other way round loses nothing by it
    const least = (this.cliffs.near?.squares || blind.value > 0 || this.walled(c.position)) && this.renderer.reversedDepthBuffer ? NEAR / 5 : NEAR;
    const near = own?.clear ? Math.max(least, own.clear - Math.hypot(c.position.x - own.position[0], c.position.y - own.position[1], c.position.z - own.position[2])) : least;
    if (Math.abs(near - c.near) < 1e-3) return;
    c.near = near;
    c.updateProjectionMatrix();
  }

  /** Fit the sun's maps to the view, so that whoever is asked what to draw into them can tell. */
  private aim(): void {
    const { sun } = this.sky, c = this.camera, maps = sun.shadow as unknown;
    if (!(maps instanceof SunMaps)) return;
    c.updateMatrixWorld();
    sun.updateMatrixWorld();
    maps.above = this.street?.over(c.position) ?? Math.max(0, c.position.y - this.terrain.height(c.position.x, c.position.z));
    maps.updateMatrices(sun, c);
  }

  /** A picture that is gone in a sixtieth of a second, not one to keep. The water's mirror looks up from below its level, and streets lie on their backs: only a kerb's
   *  height of them could be in it, and they were 140 of the 370 things it drew by the Thames. */
  private get flying(): boolean { return !this.exposing && !this.posing && !this.q.has('still') && this.q.get('mirror') !== 'full'; }

  /** Tell the cliffs what the land hides, and the sun's far shadow map when it has to be drawn again (kept-shadow.ts). */
  private behind(): void {
    const { terrain, trees, plants, seen } = this, kept = (this.sky.sun as { kept?: KeptSunShadow }).kept;
    if (seen.land !== terrain.looks) { this.cliffs.behind(terrain.horizon); this.water.behind(terrain.horizon, (x, z) => terrain.height(x, z)); }
    const mirrors = !!this.water.mirrors;
    if (seen.land !== terrain.looks || seen.mirrors !== mirrors) { this.bridges.behind(mirrors ? null : terrain.horizon); this.paving.behind(mirrors && !this.flying ? null : terrain.horizon); }
    seen.mirrors = mirrors;
    // the nearest houses first
    if (seen.land !== terrain.looks && this.q.get('order') !== 'off') {
      const { x, z } = this.camera.position, at = (m: THREE.Object3D): number => { const b = (m as THREE.Mesh).geometry.boundingBox; return b ? Math.hypot(Math.max(b.min.x - x, 0, x - b.max.x), Math.max(b.min.z - z, 0, z - b.max.z)) : 0; };
      for (const m of this.buildings.group.children) m.renderOrder = 0.1 + Math.min(0.1, at(m) * 1e-5);
    }
    seen.land = terrain.looks;
    if (!kept) return;
    kept.hollow = this.hollow;
    kept.settled = (maps) => this.buildings.shade(maps);
    if (seen.trees !== trees.chosen) kept.stale(seen.turns === trees.turns);
    seen.trees = trees.chosen;
    seen.turns = trees.turns;
    if (seen.crowd !== this.street.thronged) kept.stale(true);
    seen.crowd = this.street.thronged;
    if (seen.sown !== plants.settled) kept.stale();
    seen.sown = plants.settled;
    // (from a little nearer than the third map begins, for the length of a shadow)
    const ends = (this.sky.sun.shadow as unknown as { _cascadeSplits: number[] })._cascadeSplits, off = (d: number) => this.street.beyond(this.camera.position, d) || this.life.beyond(this.camera.position, d);
    kept.lively[0] = off(ends[2] * 0.85 - 10);
    kept.lively[1] = off(ends[3] * 0.9);
    for (const g of [...this.street.goers, ...this.life.goers]) g.traverse((o) => { if (o.layers.mask === 1) o.layers.set(MOVERS); });
  }
  private readonly seen = { crowd: 0, mirrors: false, land: -1, trees: -1, turns: -1, sown: 0 };

  /** A frame of a picture that is built up over many. */
  private built(t: Temporal, exposing: boolean): void {
    this.begun(t, exposing);
    this.pipeline.render();
    this.reuse?.end();
    t.end();
  }
  private begun(t: Temporal, exposing: boolean): void {
    t.own = blind.value > 0 ? 1.7 : 0;
    const { was, camera, renderer } = this;
    // what moves by itself says so, and keeps a short memory (temporal.ts)
    if (was.frames++ % 40 === 0) for (const g of [this.water.group, this.life.group, this.snow.group, ...this.street.movers]) g.traverse((o) => {
      for (const m of [(o as THREE.Mesh).material ?? []].flat()) if (!was.marked.has(m)) { was.marked.add(m); markMoving(m); }
    });
    // another place altogether has nothing to remember, and a frame of a long exposure is held by the shutter alone
    if (exposing || this.posing || was.at.distanceTo(camera.position) > 60 || was.turn.angleTo(camera.quaternion) > 0.4) t.reset();
    was.at.copy(camera.position);
    was.turn.copy(camera.quaternion);
    const size = renderer.getDrawingBufferSize(new THREE.Vector2()), s = this.world.getResolutionScale();
    const w = Math.max(1, Math.floor(size.x * s)), h = Math.max(1, Math.floor(size.y * s)), kept = exposing || this.posing || this.shutter.open.value > 0;
    t.begin(renderer, w, h, kept);
    this.reuse?.begin(w, h, kept || this.q.has('still'));
    this.photo.shifted(camera);
    this.finish.phase.value = this.water.phase.value = t.phase.value;
    this.finish.thrift.value = exposing || this.posing || this.shutter.open.value > 0 || this.q.has('still') || this.q.get('shade') === 'whole' ? 0 : 1;
    if (this.hollow) this.hollow.thrift.value = this.finish.thrift.value;
    chance.turn.value = (chance.turn.value + 1) % 1024;
  }

  /** Draw until what is gathered from frame to frame has come to rest (tools/shoot.mjs). */
  async steady(): Promise<void> {
    for (let n = this.temporal ? this.temporal.settle : 1; n >= 0; n--) {
      await new Promise((r) => requestAnimationFrame(r)); // three draws the scene for its later passes once a browser frame
      this.draw();
    }
  }

  private posing = false;
  /** How much wider an eye opens in a shaded street, or closes on a white beach, than the sun's height alone would have it; and where it is on the way there. */
  private wide = 1;
  private eye = 1;
  private meters = 0;

  /** Look at what is in view. Only part of the way: shade should still be felt as shade. But under a closed forest nothing else is in sight, and there an
   *  eye, or a phone, opens nearly all the way and lets the few patches of sun go pale. By night it is the lamps that say how
   *  dark it is, and an eye among bright windows and lit boards closes for them, so that they are the brightest thing there and the street is not. */
  private async meter(): Promise<void> {
    const { over, best, fill, lost, sun } = await this.finish.meter(this.renderer).catch(() => ({ over: 0, best: 0, fill: 0, lost: 0, sun: 0 }));
    const dark = this.sky.darkness.value as number;
    // where something bright is in view, what is dark beside it stays so; deep in a wood there is nothing to be dark beside
    // (streets in full shade read two to three stops under the middle, the floor of a rainforest six)
    const wood = THREE.MathUtils.smoothstep(-fill, 3.4, 5.4);
    this.beside = THREE.MathUtils.smoothstep(best, -2.4, -1.5) * (1 - wood);
    // (a street deep in shade fills the picture, and a camera is set for it, and lets the one sunlit front at its end and the strip of sky go white)
    // moss and wet lava are dark in the best of light, and a camera held close to them that took them for shade would wash them out: the eye opens no further than
    // light is missing: the sun's, where it does not reach what is in view, what cloud keeps back, and what walls and hollows keep off. (Under trees it is the leaves that take it; and after sunset nobody can tell.)
    const missing = this.sky.shaded - sun * this.sky.sunShare - lost + 0.3 + 3 * wood + 3 * (1 - THREE.MathUtils.smoothstep(this.sky.sunDir.value.y, 0.02, 0.2));
    // a square full of lit boards is seen by them, as in any photo of one: they stay as light as paper, and the sky and the street go deeper
    const boards = 1.15 * THREE.MathUtils.smoothstep(this.screens?.glare(this.camera) ?? 0, 0.01, 0.07);
    this.wide = 2 ** (Math.min(3.4, missing, Math.max(-0.35, -0.5 * over, Math.min(2.4 + wood, -fill - 0.5), -0.85 * over - 0.5 + 0.6 * (1 - this.beside))) * (1 - dark) + Math.min(0, Math.max(-1.6, Math.min(0, -0.6 * over) - boards)) * dark);
  }

  /** A picture to keep, at any size: every pixel drawn in full `samples` times over, each time a part of a pixel aside, and the
   *  mean of them. What is thinner than a pixel comes out as faint as it is, where one frame has it there or not. */
  async still(width: number, height: number, samples = 24): Promise<HTMLCanvasElement> {
    const { renderer, camera } = this, view = renderer.domElement, sum = new Uint32Array(width * height * 3);
    const out = document.createElement('canvas'), g = out.getContext('2d', { willReadFrequently: true })!;
    out.width = width; out.height = height;
    this.busy = this.posing = true;
    renderer.setPixelRatio(1);
    this.world.setResolutionScale(1);
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    camera.updateProjectionMatrix();
    this.bridges.shine?.stale(); // who is before it now is to be seen in it
    const flows = this.water.hold;
    this.water.hold ??= performance.now() / 1000; // all of it at one moment, or falling water is a smear
    const patience = this.trees.patience;
    this.trees.patience = Math.max(patience, 4);
    this.trees.update(camera, true);
    if (this.outer && this.paving.paint) this.outer.paint(camera.position, this.paving.paint, this.paving.group, true);
    await this.plants.arrive(camera.position);
    this.plants.patience = 2.5;
    this.plants.high = height;
    this.plants.update(camera, true); // all at once: what comes up between one frame and the next is a smear
    this.rocks?.update(camera, true); // (and a stone laid down half way through is the ghost of one)
    await this.cliffs.ready(camera.position); // (the ledges are cut aside, and a picture taken before they were there was of another mountain)
    try {
      if ((renderer.backend as unknown as { isWebGPUBackend?: boolean }).isWebGPUBackend) { const mirrors = (): void => { this.sky.street?.again(); this.bridges.shine?.stale(); }; mirrors(); await this.shaders.whole(() => this.draw(), mirrors); mirrors(); } // (all at once, a first frame can keep the card so long that it is taken away)
      for (let n = 0; n < samples; n++) {
        await new Promise((r) => requestAnimationFrame(r));
        this.draw();
        // (the first drawing has no shade in the deep places yet, so the meter looks once more when it has)
        for (let k = 0; !n && k < 2; k++) { await this.meter(); await new Promise((r) => requestAnimationFrame(r)); this.draw(); }
        g.drawImage(view, 0, 0);
        const px = g.getImageData(0, 0, width, height).data;
        for (let i = 0, j = 0; i < px.length; i += 4) { sum[j++] += px[i]; sum[j++] += px[i + 1]; sum[j++] += px[i + 2]; }
      }
      const im = g.createImageData(width, height);
      for (let i = 0, j = 0; i < im.data.length; i += 4) { for (let c = 0; c < 3; c++) im.data[i + c] = Math.round(sum[j++] / samples); im.data[i + 3] = 255; }
      g.putImageData(im, 0, 0);
    } finally {
      this.water.hold = flows;
      this.trees.patience = patience;
      this.trees.update(camera, true);
      this.plants.patience = 1;
      this.plants.high = 0;
      this.plants.update(camera, true);
      this.busy = this.posing = false;
      this.temporal?.reset();
      this.resize();
      this.last = null;
    }
    return out;
  }

  /** Draw what polished steel mirrors, if it is due (shine.ts), and set the world back to the eye's own view. */
  private polish(way: unknown): void {
    const s = this.bridges.shine, n = s ? s.due(this.camera.position, this.sky.sunDir.value, this.frames++, this.posing || this.q.has('still') || !this.open) : 0;
    if (!s || !n || (n === 1 && !this.posing && this.open && !this.q.has('still') && !this.steel.ready)) return;
    const from = performance.now();
    const also = this.camera.userData.also;
    this.water.group.visible = false; // (it would look for a mirror of its own)
    this.shaders.again(() => s.draw(this.renderer, this.scene, n, (c) => { this.terrain.update(c, 0.002); this.trees.update(c, true); this.plants.update(c, true); this.rocks?.update(c, true); this.bridges.behind(null); this.paving.behind(null); this.street.update(c, this.clock); }, way));
    this.street.update(this.camera, this.clock, this.rows); // (who stands before the mirror was drawn as the mirror sees them)
    this.water.group.visible = true;
    this.camera.userData.also = also;
    this.terrain.update(this.camera);
    this.trees.update(this.camera, true); this.plants.update(this.camera, true); this.rocks?.update(this.camera, true);
    this.seen.land = -1;
    this.steel.spent(from);
  }
  private frames = 0;
  private readonly steel = new Tenth();

  /** Draw what the glass and metal of a street mirror, if it is due (probe.ts), and leave the world to be set right for the eye. */
  private reflect(way: unknown, open: boolean): void {
    const p = this.sky.street, c = this.camera.position, still = this.posing || open || this.q.has('still') || !this.open;
    if (!p || way === undefined || this.q.get('probe') === 'off') return;
    if (p.leapt(this.sky.exposure)) { this.street.update(this.camera, this.clock, this.rows); this.trimmings?.update(this.camera, this.clock); this.screens?.update(this.clock, this.eye); this.bulbs?.update(this.eye); shopsLit(this.eye); }
    const high = this.doc.buildings ? c.y - this.terrain.height(c.x, c.z) : null, n = p.due(c, high, still, !!this.water.mirrors, this.eye);
    if (!n || (n === 1 && !still && p.taken && !this.panes.ready)) return;
    const from = performance.now(), also = this.camera.userData.also, whole = still || n > 1;
    // (a square of it is 512 dots for a right angle, and is blurred: ground as fine as the eye's own was most of what it cost)
    const look = whole ? (v: THREE.PerspectiveCamera): void => { this.terrain.update(v, 0.005); this.trees.update(v); this.plants.update(v); this.rocks?.update(v); } : null;
    if (whole) for (const q of [this.bridges, this.paving]) q.behind(null);
    this.scene.updateMatrixWorld();
    // A square is 256 pixels wide, and blurred: what is on the roofs, a cornice's brackets and the paving far off come to nothing in it, and cost as much as in
    // the frame itself. A picture to keep has it all (and ?probe=full always)
    const off = (m: THREE.Object3D, far: number): boolean => { const b = (m as THREE.Mesh).geometry?.boundingBox; return !!b && b.distanceToPoint(c) > far; };
    const small = whole || this.q.get('probe') === 'full' ? [] : [...[this.rooftops, this.trimmings].flatMap((q) => (q ? [q.group] : [])), ...this.paving.group.children.filter((m) => off(m, 90)), ...this.bridges.group.children.filter((m) => off(m, 250)), ...this.buildings.group.children.filter((m) => off(m, 1200))];
    this.screens?.mirrored(true, this.eye);
    this.trees.apart.value = 14;
    if (small.length) houses.within = { all: new Set(this.paving.group.children), metres: 90 };
    this.shaders.again(() => p.draw(this.scene, c, n, this.sky.exposure, this.eye, this.sky.darkness.value, [this.sky.dome, this.sky.dark.stars, this.water.group, this.life.group, ...this.plants.grass, ...this.street.movers, ...small], look, way));
    houses.within = null;
    this.screens?.mirrored(false);
    this.trees.apart.value = 0;
    this.camera.userData.also = also;
    if (whole) this.seen.land = -1;
    this.panes.spent(from);
  }
  private readonly panes = new Tenth();

  draw(): void { this.street.ridden = null; if (this.pieces) this.pieces.atOnce(() => atOnce(this.frame())); else atOnce(this.frame()); this.last = { clock: this.clock, dt: 0 }; this.beats.screen++; this.beats.world++; }
  /** three.js counts the browser's frames, and draws what goes into a picture (the world itself, light, blur) once in each. Two pictures drawn within one, as
   *  whoever times them does, were both the first: the second cost next to nothing. */
  private another(): void {
    const f = (this.renderer as unknown as { _nodes?: { nodeFrame?: { frameId: number; time: number; update(): void } } })._nodes?.nodeFrame;
    if (f?.frameId === this.ticked) f.update();
    this.ticked = f?.frameId ?? -1;
    // a fine picture is many laid over one another. On a slow machine seconds pass from one to the next, and a bush in the wind was half there in all of them
    if (f && this.posing) f.time = this.stood ??= f.time; else this.stood = null;
  }
  private stood: number | null = null;
  private ticked = -1;
  /** One picture, which a world that nobody sees yet draws in spells (breath.ts). */
  private *frame(apart = false): Generator<void, void> {
    this.lean();
    this.another();
    const e = this.exposing;
    // the frame's own way of seeing materials is there once it has been drawn once
    const way = this.temporal ? (this.world as unknown as { _contextNodeCache: { context: unknown } | null })._contextNodeCache?.context : null;
    const full = this.q.get('mirror') === 'full'; // still water mirrors all of the world, and always, for comparing
    if (way !== undefined) this.polish(way);
    this.reflect(way, !!e && e.n === 0);
    yield;
    this.water.plan(this.camera, way !== undefined, !!e, full);
    if (e) this.clock = e.from + (e.seconds * e.n) / e.frames;
    else if (!this.q.has('hold') && !this.q.has('still') && !this.posing) this.tick();
    beat.begin(this.clock);
    this.aim();
    this.cliffs.update(this.camera, this.tall());
    yield;
    this.bridges.update(this.camera.position, this.metres(this.camera));
    yield;
    // (the ground may be out by as much as two pixels, half the width of one that the scene is really drawn at, wherever it is worst: a patch is mostly far nearer the truth than its worst corner)
    this.terrain.update(this.camera, Math.max(this.photo.fade.value > 0 || !this.show || this.show.rig.mode === 'stand' ? 0.0009 : 0.0022, this.temporal && !this.posing && !this.q.has('still') ? 2 * this.metres(this.camera) : 0));
    yield;
    if (this.sky.update(this.camera)) { this.light(); this.aim(); }
    yield;
    this.trees.update(this.camera);
    yield;
    this.plants.update(this.camera);
    yield;
    this.water.update(this.camera);
    yield;
    this.rocks?.update(this.camera);
    yield;
    this.scars.update(this.camera.position, this.posing || this.q.has('still'));
    this.life.held = this.clock; // still while a picture is taken
    this.life.update(this.camera);
    yield;
    Horizon.now = this.terrain.hiding && !this.water.mirrors ? this.terrain.horizon : null;
    this.far?.update(this.camera.position, this.metres(this.camera), Horizon.now);
    yield* this.street.steps(this.camera, this.clock);
    this.street.update(this.camera, this.clock, this.rows);
    this.lampAfar();
    if (this.outer && this.paving.paint) this.outer.paint(this.camera.position, this.paving.paint, this.paving.group);
    yield;
    this.trimmings?.update(this.camera, this.clock);
    yield;
    this.screens?.update(this.clock, this.eye);
    this.bulbs?.update(this.eye); shopsLit(this.eye);
    yield;
    this.fountains?.update(this.camera, this.clock);
    yield;
    this.sails?.update(this.camera, this.clock);
    this.flags?.update(this.clock);
    yield;
    this.rooftops?.update(this.camera);
    yield;
    this.photo.update(this.camera);
    yield;
    if (this.hollow) { this.hollow.whole = this.posing || this.q.has('hold'); this.sky.light(this.hollow); this.hollow.aim(this.camera, this.finish.sun.value); }
    this.behind();
    yield;
    this.snow.look(this.camera.position);
    if (!this.posing && !this.busy && !e && this.meters++ % 30 === 29 && !this.q.has('hold')) void this.meter();
    this.eye += (this.busy && !this.posing ? 1 - this.eye : (this.wide - this.eye) * (this.posing ? 1 : 0.035));
    this.exposure.value.copy(this.sky.balance).multiplyScalar(this.sky.exposure * this.eye);
    this.besideNow += (this.beside - this.besideNow) * (this.posing ? 1 : 0.035);
    this.finish.opened.value = Math.log2(Math.max(1, this.eye)) * this.besideNow;
    this.opened.value = 1 + (Math.min(5, Math.max(1, this.eye) ** 1.2) - 1) * this.besideNow;
    // where everything stands is worked out once a frame, and not again for each shadow map and mirror
    this.scene.updateMatrixWorld();
    this.scene.matrixWorldAutoUpdate = false;
    const mirror = (): void => {
      const m = this.water.mirrors;
      if (m) {
        this.terrain.mirror(this.camera, m, full);
        if (!full) this.trees.mirror(true);
        this.water.reflect(this.scene, this.tall(), [this.sky.dome, this.sky.dark.stars, ...this.terrain.own, ...(full ? [] : this.plants.grass), ...(this.flying ? [this.paving.group] : [])], way);
        if (!full) this.trees.mirror(false);
      }
    };
    if (apart && this.temporal && this.pieces) {
      this.scene.matrixWorldAutoUpdate = true;
      const each = (draw: () => void): void => { this.photo.shifted(this.camera); this.scene.matrixWorldAutoUpdate = false; try { this.shaders.again(draw); } finally { this.scene.matrixWorldAutoUpdate = true; } };
      each(mirror);
      yield;
      this.begun(this.temporal, false);
      yield* this.pieces.world(each);
      this.reuse?.end();
      this.temporal.end();
    } else this.shaders.again(() => {
      mirror();
      this.temporal ? this.built(this.temporal, !!e) : this.pipeline.render();
    });
    beat.end(this.clock);
    this.scene.matrixWorldAutoUpdate = true;
    if (!e || e !== this.exposing) return;
    this.shutter.add(this.renderer);
    if (++e.n < e.frames) return;
    this.exposing = null;
    this.lost = performance.now() / 1000 - this.clock; // what moves goes on from where it is
    e.done(true);
  }
}
