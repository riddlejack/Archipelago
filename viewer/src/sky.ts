// Sun, moon, sky, clouds, stars and the air between things.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, acos, clamp, dot, exp, float, length, log2, max, min, mix, normalize, oneMinus, output, positionWorld, cameraPosition, pow, renderGroup, select, sign,
  smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4,
} from './nodes';
import { SunLight } from 'three/addons/lights/SunLight.js';
import { PHONE, LESS } from './less';
import { reaches, recorded, supposed } from './afterglow';
import { aside } from './aside';
import { Atmosphere, PLAIN, type AirTables } from './atmosphere';
import { mulberry, noiseTexture, strandTexture } from './noise';
import { Clouds, reach } from './clouds';
import { Glare } from './glare';
import type { Hollow } from './hollow';
import { Night } from './night';
import { Probe } from './probe';
import { Shade, ShadedSun } from './shade';
import { SunMaps, asOne } from './sun-maps';
import type { PhotoDoc, Source, WorldDoc } from './load';
import type { Hour } from './weather';

/** Brightness of the sun above the air, in scene units. Everything lit in the scene follows from it. */
export const SUN = 20;
/** An overcast sky where it meets the land, beside what it is on the whole, weighed by the light it sends down (the CIE's: thrice as bright overhead) */
const LID = 3 / 7;
/** The table: the clear sky above, and under it the light of the air between here and things, out to FAR metres. */
const W = 64, H = 96, A = 32, FAR = 200000;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** Haze drinks from damp air and swells: how much more it hides at this humidity than when dry. */
const swell = (rh: number) => Math.max(1, Math.min(5, (0.65 / Math.max(0.02, 1 - rh / 100)) ** 0.6));

/** What a metre of falling rain takes, by millimetres an hour. */
const wet = (mm: number) => (mm > 0 ? 2.5e-4 * mm ** 0.63 : 0);

export function dirOf(alt: number, az: number, out = new THREE.Vector3()): THREE.Vector3 {
  const a = (alt * Math.PI) / 180, b = (az * Math.PI) / 180;
  return out.set(Math.cos(a) * Math.sin(b), Math.sin(a), -Math.cos(a) * Math.cos(b));
}

export class Sky {
  readonly sun = new SunLight(0xffffff, 1);
  readonly dome: THREE.Mesh;
  readonly sunDir = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
  readonly moonDir = uniform(new THREE.Vector3(0, -1, 0)).setGroup(renderGroup);
  private readonly discLight = uniform(new THREE.Vector3()).setGroup(renderGroup);
  readonly key = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** what a metre of air at the ground takes: the air's own share, the haze's, and both */
  readonly extAir = uniform(new THREE.Vector3()).setGroup(renderGroup);
  readonly extHaze = uniform(new THREE.Vector3()).setGroup(renderGroup);
  private readonly ext = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** metres up at which a third of the haze is left */
  readonly thin = uniform(1500).setGroup(renderGroup);
  private readonly night = uniform(0).setGroup(renderGroup);
  private readonly townGlow = uniform(0).setGroup(renderGroup);
  private readonly moonLit = uniform(0).setGroup(renderGroup);
  /** how much light the clouds leave to the air under them, 1 on a fair day */
  private readonly airLit = uniform(1);
  /** how far cloud has shut the whole sky, 0 to 1: such a sky is three times as bright overhead as where it meets the land */
  private readonly lid = uniform(0);
  /** how much of a town's light the air sends back, beside what as much haze would: a raindrop lets nearly all of it straight on, so a wet night stays dark */
  private readonly sent = uniform(1).setGroup(renderGroup);
  /** how much of the air is falling snow, 0 to 1: with a town under it all of the sky glows then, and not only what lies low */
  private readonly flurry = uniform(0).setGroup(renderGroup);
  /** the part of what the air takes that is falling rain */
  private drops = 0;
  /** the part of the sky that low cloud covers */
  readonly cover = uniform(0.3);
  /** how far the finish darkens what sees little of the sky */
  hollowed = 0;
  /** What a dull thing takes off the hue of the sky's light. By the numbers shade under a blue sky is three times as blue as sunlight, but an eye gets
   *  used to it, a camera too, and in photos sand and paint in the shade keep nearly all the colour they have in the sun. */
  readonly mild = uniform(new THREE.Vector3(1, 1, 1)).setGroup(renderGroup);
  readonly high = uniform(0.2);
  readonly wind = uniform(new THREE.Vector2(6, 2));
  readonly showDisc = uniform(1);
  /** sunlight, or moonlight, up where the clouds are, and where it comes from; and what reaches them from all round and from below */
  private readonly aloft = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** how much of that reaches the ice, against what reaches the cloud below it */
  private readonly iced = uniform(1).setGroup(renderGroup);
  private readonly aloftDir = uniform(new THREE.Vector3(0, 1, 0)).setGroup(renderGroup);
  private readonly skyLight = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** the part of the ground's light that it has straight from the sun */
  private sunny = 0;
  private readonly groundLight = uniform(new THREE.Vector3()).setGroup(renderGroup);
  /** What comes from all round, sky above and ground below, onto a face whose slope up is `y`. */
  around(y: N): N { return mix(this.groundLight, this.skyLight, y.mul(0.5).add(0.5)); }
  /** Tell those who ask what is hidden from the sky how much light comes from where. */
  /** how much of the sky is cloud, thin or thick, whose light is white */
  private white(): number { return 1 - (1 - (this.cover.value as number)) * (1 - 0.7 * (this.high.value as number)); }
  light(h: Hollow): void {
    this.hollowed = h.amount.value as number;
    h.sky.value.copy(this.skyLight.value);
    h.ground.value.copy(this.groundLight.value);
    h.sunny.value = this.sunny;
    h.sun.value.copy(this.key.value);
    h.tone(this.white(), this.mild.value, this.balance);
  }
  private readonly drift = uniform(new THREE.Vector2()).setGroup(renderGroup);
  private readonly strands = strandTexture();
  private at: [{ alt: number; az: number }, { alt: number; az: number; lit: number }] | null = null;
  private setFor = -1;
  /** the photo whose sky this is */
  private under: PhotoDoc | null | undefined;
  readonly low: Clouds;
  readonly dark: Night;
  readonly glare: Glare;
  /** mountains and clouds between the land and the sun */
  readonly shade: Shade;
  private readonly table: THREE.DataTexture;
  private readonly envScene = new THREE.Scene();
  private readonly pmrem: THREE.PMREMGenerator;
  private env: THREE.RenderTarget | null = null;
  readonly groundColour = uniform(new THREE.Color(0.16, 0.15, 0.12));
  /** what the haze takes from green light in a metre at the ground */
  haze = 2e-5;
  exposure = 0.25;
  /** How many stops darker open ground is where only the sky lights it, than what the exposure is set for: the sun's share, and what cloud keeps to itself. */
  shaded = 0;
  /** And how many of those are the sun's. */
  sunShare = 0;
  /** What a camera set by itself makes of the light's own colour: how much more or less of red, green and blue it lets count. */
  readonly balance = new THREE.Vector3(1, 1, 1);
  /** what the light of the sky comes to on the film, and how far the hour lets the sky be printed for itself */
  private readonly prints = uniform(new THREE.Vector2(1, 0)).setGroup(renderGroup);
  /** How much longer or shorter the photo's own camera held its shutter open than this eye would. */
  gain = 1;
  /** Daylight outside, 1 in full sun: how bright a room by a window is. */
  day = uniform(1).setGroup(renderGroup);
  /** 0 by day, 1 at night: what lamps and windows follow. */
  darkness = uniform(0).setGroup(renderGroup);
  /** how much street lamps count beside what the sky still sends: they are lit long before that */
  lamplit = uniform(0).setGroup(renderGroup);

  /** the light a town throws at its own sky, by how many houses it has */
  town(doc: WorldDoc): void { this.townGlow.value = doc.buildings ? Math.min(1, doc.buildings.count / 5000) : 0; }

  constructor(readonly scene: THREE.Scene, private readonly renderer: THREE.WebGPURenderer, public doc: WorldDoc) {
    (renderer as unknown as { library: { addLight(n: unknown, l: unknown): void } }).library.addLight(ShadedSun, SunLight);
    this.pmrem = new THREE.PMREMGenerator(renderer as never);
    this.table = new THREE.DataTexture(new Uint16Array(W * (H + A) * 4), W, H + A, THREE.RGBAFormat, THREE.HalfFloatType);
    this.table.magFilter = this.table.minFilter = THREE.LinearFilter;

    const w = doc.weather;
    this.amount(null);
    this.blow();
    this.town(doc);

    const q = new URLSearchParams(location.search), seed = mulberry(Math.round((doc.anchor.lat + doc.anchor.lon * 7) * 1000));
    // a still is worked out whole; a phone gets a smaller picture of the sky; everyone else what their machine turns out to manage
    this.low = new Clouds(renderer, q.has('hold'), Number(q.get('clouds')) || (q.has('hold') ? 1280 : PHONE || LESS ? 1024 : 2048), new THREE.Vector2(seed() * 30000, seed() * 30000), () => this.cover.value);
    this.low.record(w);
    this.amount(null);
    this.glare = new Glare(this.low);
    this.dark = new Night(renderer, doc, this.low, q.has('hold'));
    this.shade = new Shade(renderer, this.low, PHONE || LESS ? 512 : 1024);
    (this.sun as unknown as { shade: Shade }).shade = this.shade;

    // four maps, the far two kept between frames (sun-maps.ts); `?farshadow=every` for three's own two, all drawn in every frame
    if (q.get('farshadow') !== 'every') (this.sun as unknown as { shadow: SunMaps }).shadow = new SunMaps(LESS ? 1024 : PHONE ? 1536 : 2048);
    else asOne(this.sun.shadow);
    this.sun.castShadow = true;
    scene.add(this.sun);

    const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: true, fog: false });
    m.colorNode = Fn(() => {
      const d = normalize(positionWorld.sub(cameraPosition)).toVar();
      return vec4(this.shown(d), 1);
    })();
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), m);
    this.dome.frustumCulled = false;
    this.dome.renderOrder = 1000; // last, so that only the sky one sees is worked out
    scene.add(this.dome, this.dark.stars);
    scene.fogNode = this.fog();
  }

  /** Go by these papers from now on, where it was begun with no more than the hour and the weather (App.dawn). */
  of(doc: WorldDoc): void {
    const other = JSON.stringify(doc.weather) !== JSON.stringify(this.doc.weather);
    this.doc = this.dark.doc = doc;
    if (other) { this.low.record(doc.weather); this.blow(); }
    this.amount(null);
    this.town(doc);
    this.setFor = -1;
  }

  /** the weather of another hour than the world's own (weather.ts), while somebody has asked for it */
  private told: Hour | null = null;
  private get record(): WorldDoc['weather'] { return this.told ? this.told.record : this.doc.weather; }
  /** how warm it is outside, degrees, and how damp, 0 to 1 */
  get outside(): { warm: number; damp: number } { const w = this.record as Record<string, number> | null | undefined; return { warm: w?.temperature_2m ?? 12, damp: (w?.relative_humidity_2m ?? 60) / 100 }; }
  private blow(): void {
    const w = this.record;
    if (w?.wind_speed_10m === undefined) return;
    const a = ((w.wind_direction_10m + 180) * Math.PI) / 180;
    this.wind.value.set(Math.sin(a) * w.wind_speed_10m, -Math.cos(a) * w.wind_speed_10m);
  }

  /** Go by the weather of this hour, or by the world's own again with null. May be called as often as the hour changes: cloud changes by steps, each of
   *  which dissolves into the next, and the light is worked out again only when there is something to see of it. */
  weather(h: Hour | null): void {
    const was = this.told, near = this.haze, high = this.high.value, own = this.falling;
    if (!h && !was) return;
    if (h) {
      const r = { ...h.record };
      for (const k of ['cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high']) r[k] = Math.round(r[k] / 2.5) * 2.5;
      // haze in steps of a twentieth
      const step = 1.05 ** Math.round(Math.log(h.haze) / Math.log(1.05));
      h = { ...h, record: r, haze: step, drops: (h.drops * step) / h.haze };
    }
    this.told = h;
    this.blow();
    if (own) this.low.pour(false);
    this.low.record(this.record, !!was && !!h);
    this.falling = 0;
    this.amount(this.under ?? null);
    if (own) this.rain(own);
    if (!was || !h || Math.abs(was.deep - h.deep) > 0.005 || near !== this.haze || Math.abs(high - this.high.value) > 0.02) this.setFor = -1;
  }

  /** How much cloud there is: by the photo's own sky, or the weather of the hour, or a fair day. */
  private amount(d: PhotoDoc | null): void {
    const w = this.record, s = this.told || d?.sky?.cover === undefined ? null : d.sky;
    this.cover.value = Math.min(1, s ? s.cover! : w ? Math.max((w.cloud_cover_low ?? 0) / 100, ((w.cloud_cover_mid ?? 0) / 100) ** (this.low?.tallHeaps ? 1 : 1.3)) : 0.28);
    const rh = w?.relative_humidity_2m ?? 55;
    // what the photo's far ridges say of the air near the ground comes first; then the record of that day
    const near = this.doc.air?.near ?? 1.6e-5 * swell(rh) + wet(w?.precipitation ?? 0);
    this.drops = this.doc.air?.near ? 0 : wet(w?.precipitation ?? 0);
    // though a photo printed pale can pass for a hazy one, so it is not let stray far from the record
    this.haze = s?.air ? THREE.MathUtils.clamp(Atmosphere.hazeFor(s.air, Math.max(0, this.doc.anchor.elevation)), near / 2.5, near * 2.5) : near;
    if (this.told) { this.haze = this.told.haze; this.drops = this.told.drops; }
    this.high.value = s ? s.high ?? 0 : w ? (w.cloud_cover_high ?? 0) / 100 : 0.25;
  }

  private falling = 0;
  /** Let it rain, 0 for dry to 1 for a downpour: a low closed sky, no sun, and air that hides what is far. At 0 the sky is as it was. */
  rain(strength: number): void {
    const s = THREE.MathUtils.clamp(strength, 0, 1);
    if (s === this.falling) return;
    this.falling = s;
    this.amount(this.under ?? null);
    this.low.pour(s > 0);
    if (s > 0) {
      this.cover.value = THREE.MathUtils.lerp(Math.max(this.cover.value, 0.9), 1, Math.min(1, s * 4));
      this.haze += Math.max(0, wet(12 * s) - this.drops); // (12 mm in an hour is a downpour)
      this.drops = Math.max(this.drops, wet(12 * s));
      this.high.value = 0;
    }
    this.setFor = -1; // the light is worked out again before the next frame
  }

  /** Bring back the sky a photo was taken under. */
  async like(d: PhotoDoc | null, src: Source, sun: { alt: number; az: number }): Promise<void> {
    if (this.under === d) return;
    this.under = d;
    this.falling = 0;
    this.amount(d);
    this.dark.like(d?.sky?.glow);
    await this.low.like(d, src, dirOf(sun.alt, sun.az));
  }

  /** Clear sky radiance toward d. */
  clear(d: N): N {
    const sxz = normalize(vec2(this.sunDir.x, this.sunDir.z).add(1e-5));
    const h = normalize(vec2(d.x, d.z).add(1e-6));
    const a = acos(clamp(dot(h, sxz), -1, 1)).div(Math.PI);
    const el = float(d.y).clamp(-1, 1).asin().div(Math.PI / 2);
    const u = pow(a, 1 / 1.5), t = sign(el).mul(sqrt(abs(el))).mul(0.5).add(0.5); // (as `table` in atmosphere.ts lays its rows: by the square of t)
    return texture(this.table, vec2(u, clamp(t.mul(H), 0.5, H - 0.5).div(H + A))).level(0).rgb.mul(SUN);
  }

  /**
   * How much more or less of the sky's light the picture takes. A clear sky is several times dimmer than the sunlit land under it, and the
   * air round the sun several times brighter; an eye, and any phone, sees both for what they are: the deep blue is lifted and the glare held
   * back. Cloud and pale sky stand between the two and stay as they are.
   */
  private printed(c: N): N {
    const l = max(dot(c, vec3(0.2126, 0.7152, 0.0722)).mul(this.prints.x), 1e-4);
    return mix(float(1), clamp(pow(float(0.5).div(l), 0.5), 1, 1.9).mul(clamp(pow(float(1.5).div(l), 0.65), 0.25, 1)), this.prints.y);
  }

  /** The sky toward `d` as the dome shows it, and as take.ts takes it to other programs. */
  shown(d: N): N {
    const c = this.whole(d).toVar();
    return c.mul(this.printed(c));
  }

  private glow(d: N): N {
    // what a dark sky still holds: airglow, and the town's lamps on its haze
    const y = max(d.y, 0);
    const base = mix(vec3(0.0013, 0.0017, 0.0025), vec3(0.00035, 0.00055, 0.0011), sqrt(y));
    const town = vec3(0.0042, 0.0031, 0.0022).mul(this.cover.mul(0.9).add(0.7)).mul(exp(y.mul(this.flurry.mul(4.3).sub(5)))).mul(this.townGlow).mul(this.sent);
    return base.add(town).mul(this.night);
  }

  /** Low cloud seen toward d over radiance `back`, and high ice above it. */
  private clouds(d: N, back: N, open: N): N {
    return Fn(() => {
      const m = this.low.at(d).toVar(), c0 = dot(d, this.aloftDir).toVar();
      // a lit cloud flares round the sun and glows a little straight away from it; light that has wandered inside has forgotten most of that
      const lobe = (g: number) => float(1 - g * g).div(pow(float(1 + g * g).sub(c0.mul(2 * g)), 1.5));
      const straight = min(lobe(0.8).mul(0.5).add(lobe(-0.2).mul(0.5)), 9).mul(0.07), wandered = lobe(0.25).mul(0.6).add(0.4).mul(0.17);
      const y = max(d.y, 0.003), own = oneMinus(m.a);

      // blue from above and brown from below go astray in there together, and what comes out is nearly grey
      const stray = (l: N) => mix(l, vec3(dot(l, vec3(0.2126, 0.7152, 0.0722))), 0.65);

      // high ice: fibres in the light, brightest round the sun; not looked for where nothing of it could show
      const col = vec3(back).toVar();
      If(this.high.greaterThan(0.001).and(d.y.greaterThan(0)).and(m.a.greaterThan(0.01)), () => {
        const p = d.xz.div(y.add(0.05)).mul(9000).sub(this.drift).toVar();
        const w = normalize(this.wind.add(vec2(0.01, 0))), q = vec2(dot(p, w), p.y.mul(w.x).sub(p.x.mul(w.y))).toVar();
        // a pixel takes in more of it the lower it lies
        const blur = log2(float(0.075).div(y.add(0.05).pow(2))).clamp(0, 6).toVar();
        const where = texture(this.strands, q.div(vec2(150000, 96000))).level(0).g, strand = texture(this.strands, q.div(vec2(64000, 40000))).level(blur).r.mul(0.65).add(texture(this.strands, q.div(vec2(27000, 15000)).add(0.4)).level(blur.add(1.3)).r.mul(0.35));
        const ice = smoothstep(oneMinus(this.high.mul(1.1)), float(1.45).sub(this.high.mul(0.6)), where.add(strand.sub(0.5).mul(0.4))).mul(strand.mul(0.5).add(0.35)).mul(this.high.mul(0.45).add(0.3)).mul(smoothstep(0.0, 0.16, d.y)).mul(oneMinus(this.low.known(d)));
        col.assign(mix(back, open.mul(0.75).add(this.aloft.mul(this.iced).mul(min(lobe(0.6).mul(0.6).add(0.45), 5)).mul(0.22)), ice));
      });

      // under broken cloud most of what lights the dark sides, and the air before them, is other cloud, and that is not blue
      const dull = (c: N) => mix(c, vec3(dot(c, vec3(1 / 3))), oneMinus(this.airLit).mul(1.7));
      const lit = vec3(0).toVar();
      lit.assign(this.aloft.mul(m.r.mul(straight).add(m.g.mul(wandered))).add(stray(dull(this.skyLight)).mul(m.b)).add(stray(this.groundLight).mul(own.sub(m.b.mul(0.8)).max(0)).mul(this.airLit).mul(0.6)));
      // the air before it takes some and adds its own, until far cloud is only the horizon's haze
      const up = this.low.floor, part = (h: N) => float(h).mul(oneMinus(exp(up.negate().div(h))));
      lit.mulAssign(mix(float(1), y.mul(2).add(1).mul(LID), this.lid));
      const clean = exp(this.extAir.mul(part(8000)).add(this.extHaze.mul(part(this.thin))).mul(reach(y, up).div(up)).negate()).toVar();
      // (under a lid of cloud the light that air takes and the light it gives are one grey, and there is no blue rim to it)
      const far = mix(clean, vec3(dot(clean, vec3(1 / 3))), this.lid.mul(0.9)).toVar();
      // the whole sky's light has thinned itself on its way through the whole of the air; what lies before the cloud has not
      const whole = oneMinus(exp(this.extAir.mul(8000).add(this.extHaze.mul(this.thin)).mul(reach(y, 8000).div(-8000)))).toVar(), all = mix(whole, vec3(dot(whole, vec3(1 / 3))), this.lid.mul(0.9));
      const seen = lit.mul(far).add(dull(open.add(this.glow(d))).mul(own).mul(this.airLit).mul(min(oneMinus(far).div(max(all, 0.02)), 1.5))).toVar();
      // the air before a gap lies in the same shade: far off, where air is all one sees, cloud and gap are one (else they stand over the sea like bars)
      col.assign(mix(dull(col).mul(this.airLit), col, far));
      // three colours stand in for all of light, and white cloud behind blue air comes out pink of them, which by day it never is
      seen.y.assign(mix(seen.y, max(seen.y, seen.x.add(seen.z).mul(0.5)), this.prints.y));
      return col.mul(m.a).add(seen);
    })();
  }

  /** Everything overhead. */
  whole(d: N): N {
    return Fn(() => {
      const open = this.clear(d).toVar(), col = open.add(this.glow(d)).toVar();
      If(this.night.greaterThan(0), () => { col.addAssign(this.dark.far(d)); });
      const c0 = dot(d, this.sunDir);
      const disc = smoothstep(0.9999891, 0.9999925, c0).mul(this.showDisc).mul(step(0, d.y));
      col.addAssign(this.discLight.mul(disc).mul(900));
      const m = dot(d, this.moonDir);
      If(m.greaterThan(0.9999), () => {
        const face = texture(noiseTexture(), d.xz.mul(22)).level(0).r.mul(0.5).add(0.6);
        col.addAssign(vec3(1, 0.96, 0.88).mul(smoothstep(0.9999891, 0.9999925, m)).mul(face).mul(this.moonLit).mul(mix(float(1.5), float(0.35), this.night)));
      });
      return this.clouds(d, col, open);
    })();
  }

  /** Air: each colour fades on its own, blue first, and the light gathered on the way comes in its place. */
  private fog(): N {
    return Fn(() => { const { left, gained } = this.between(); return vec4(output.rgb.mul(left).add(gained), output.a); })();
  }

  /** The air between the eye and this pixel's place: how much of each colour is left on the way, and what the way adds. (Inside a Fn.) */
  between(): { left: N; gained: N } {
    const v = positionWorld.sub(cameraPosition), dist = length(v).toVar(), d = v.div(max(dist, 0.001));
    const a = cameraPosition.y.max(-2000), b = positionWorld.y.max(-2000), dy = b.sub(a).toVar(), level = abs(dy).lessThan(2).toVar(), rise = select(level, float(1), dy).toVar();
    // how thick the air is on the whole along the way: it thins with height, and haze much the faster
    const mean = (h: N) => { const ea = exp(a.negate().div(h)), eb = exp(b.negate().div(h)); return select(level, ea, ea.sub(eb).mul(h).div(rise)).clamp(0, 4); };
    const deep = this.extAir.mul(mean(8000)).add(this.extHaze.mul(mean(this.thin))).mul(dist).toVar();
    const sxz = normalize(vec2(this.sunDir.x, this.sunDir.z).add(1e-5)), c = acos(clamp(dot(normalize(vec2(d.x, d.z).add(1e-6)), sxz), -1, 1)).div(Math.PI);
    const far = sqrt(clamp(deep.y.div(this.ext.y).div(FAR), 0, 1));
    const own = texture(this.table, vec2(pow(c, 1 / 1.5), far.mul(A - 1).add(H + 0.5).div(H + A))).level(0).rgb.mul(SUN);
    const thin = exp(deep.negate()).toVar(), t = mix(thin, vec3(dot(thin, vec3(1 / 3))), this.lid.mul(0.9)).toVar(), closed = oneMinus(t.y).toVar();
    // (the sky is printed lighter than it is; but air that a mountain a mile off is seen through is no sky yet, and printed so it would paint every shaded wall blue)
    const print = mix(float(1), this.printed(own.div(max(closed, 0.02))), smoothstep(0, 0.6, closed));
    // (down in a gorge the first of that air sees a strip of sky and dark walls: lit like the open country's it would lie over every shadow as milk)
    const lit = mix(oneMinus(this.sunk), float(1), smoothstep(80, 600, dist));
    return { left: t, gained: own.mul(print).mul(lit).add(this.glow(vec3(d.x, 0.02, d.z)).mul(oneMinus(t))).toVar() };
  }

  private air(): ConstructorParameters<typeof Atmosphere>[0] {
    const a = { ...PLAIN, ...(this.told ? this.told.air : this.doc.air), near: this.haze, altitude: Math.max(0, this.doc.anchor.elevation) };
    // drops and flakes take all colours alike, and send nearly all of it on
    if (this.told) { const k = Math.min(1, this.drops / this.haze); a.tint = a.tint.map((t) => t + (1 - t) * k) as typeof a.tint; a.white = a.white.map((t) => t + (0.99 - t) * k) as typeof a.white; }
    return a;
  }
  private kept: Atmosphere | null = null;
  private atmosphere(): Atmosphere {
    const a = this.air();
    return this.kept && JSON.stringify(this.kept.air) === JSON.stringify(a) ? this.kept : (this.kept = new Atmosphere(a));
  }
  /** the sky's colours, worked out aside for a sun about as high as it is */
  private worked: AirTables | null = null;
  private workedFor = NaN;
  private working = false;
  private foreseen: { as: string; tables: AirTables } | null = null;
  private readonly asking = (air: ConstructorParameters<typeof Atmosphere>[0], d: THREE.Vector3) => JSON.stringify([air, d.x, d.y, d.z]);
  /** Have a worker do the sums for a sun and an air that `set` will be asked for next: on the page they held the paper model up for a third of a second. */
  async foresee(sun: { alt: number; az: number }): Promise<void> {
    const air = this.air(), d = dirOf(sun.alt, sun.az);
    const tables = await aside('airTables', { air, sun: [d.x, d.y, d.z], w: W, h: H, a: A, far: FAR, all: true }).catch(() => null);
    if (!tables?.air) return; // (then `set` does them itself)
    this.kept = new Atmosphere(air, tables.air);
    this.foreseen = { as: this.asking(air, d), tables };
  }
  /** The same as `set` for a sun that goes its way by itself: the long sums, which hang on how high it stands and change slowly, are done aside
   *  and come a moment late, while the sun and the light it throws are where they are to be. False until the first of them are there. */
  glide(sun: { alt: number; az: number }, moon: { alt: number; az: number; lit: number }): boolean {
    if (!this.working && !(Math.abs(sun.alt - this.workedFor) < (Math.abs(sun.alt) < 12 ? 0.12 : 0.5))) {
      const d = dirOf(sun.alt, sun.az);
      this.working = true;
      aside('airTables', { air: this.air(), sun: [d.x, d.y, d.z], w: W, h: H, a: A, far: FAR }).then((t) => { this.worked = t; this.workedFor = sun.alt; }, () => undefined).finally(() => { this.working = false; });
    }
    if (!this.worked) return false;
    this.set(sun, moon, this.worked);
    return true;
  }

  /** The sun goes on a little between one `glide` and the next, so that shadows creep and do not tick. Only where it stands: the light stays. */
  turn(sun: { alt: number; az: number }): void {
    if (!this.at || Math.abs(sun.alt - this.at[0].alt) > 1) return;
    const byDay = this.sun.position.distanceToSquared(this.sunDir.value as THREE.Vector3) < 1e-9;
    dirOf(sun.alt, sun.az, this.sunDir.value as THREE.Vector3);
    if (byDay) this.sun.position.copy(this.sunDir.value as THREE.Vector3);
  }

  /** Put the sun and moon somewhere and work the sky out again. */
  set(sun: { alt: number; az: number }, moon: { alt: number; az: number; lit: number }, worked: AirTables | null = null): void {
    if (!worked) this.workedFor = NaN; // (moved by hand: what was worked out belongs to another hour)
    const d = dirOf(sun.alt, sun.az), md = dirOf(moon.alt, moon.az);
    this.at = [{ ...sun }, { ...moon }];
    this.setFor = this.cover.value;
    const drip = this.told && this.told.snowfall > 0 && !this.falling ? this.told.rain / (this.told.rain + this.told.snowfall) : 1; // (a flake throws a town's light about, a drop lets it by)
    this.flurry.value = 1 - drip;
    this.sent.value = 1 - 0.5 * this.flurry.value - 0.85 * drip * Math.min(1, this.drops / this.haze);
    this.sunDir.value.copy(d);
    this.moonDir.value.copy(md);
    this.moonLit.value = moon.lit;
    const over = THREE.MathUtils.smoothstep(this.cover.value, 0.72, 1);
    const air = this.atmosphere();
    if (!worked && this.foreseen?.as === this.asking(air.air, d)) worked = this.foreseen.tables;
    const t = worked ? worked.sky.slice() : air.table([d.x, d.y, d.z], W, H);
    // three colours cannot tell the blue that ozone leaves overhead after sunset from violet, so lean it back
    const dusk = THREE.MathUtils.smoothstep(-d.y, 0.0, 0.06);
    if (dusk > 0) for (let j = H / 2; j < H; j++) {
      const k = dusk * Math.min(1, (((j + 0.5) / H) * 2 - 1) * 1.6);
      for (let i = 0; i < W; i++) { t[(j * W + i) * 4] *= 1 - 0.42 * k; t[(j * W + i) * 4 + 1] *= 1 + 0.12 * k; }
    }
    // where the red light is shut out the air has none to scatter either, and what is left is the blue from high overhead
    const [under, ice] = this.afterglow(d, sun.az), dull = 0.75 * (1 - ice);
    if (dull > 0.01) for (let i = 0; i < t.length; i += 4) {
      const y = 0.3 * t[i] + 0.6 * t[i + 1] + 0.1 * t[i + 2];
      [0.74, 1.04, 1.34].forEach((c, k) => { t[i + k] += (y * c - t[i + k]) * dull; });
    }
    // an overcast sky is bright and grey: blend the clear one toward its own mean
    const px = this.table.image.data as unknown as Uint16Array;
    let mr = 0, mg = 0, mb = 0;
    for (let i = (H / 2) * W * 4; i < t.length; i += 4) { mr += t[i]; mg += t[i + 1]; mb += t[i + 2]; }
    const n = (H / 2) * W, deepest = this.told ? Math.min(1, this.told.rain / 3 + this.told.snowfall / 9) : 0, gloom = 1 - 0.55 * Math.min(1, Math.max(this.falling * 3, deepest)), grey = ((mr + mg + mb) / 3 / n) * 0.95 * gloom; // (rain cloud is deep)
    for (let i = 0; i < t.length; i += 4) {
      const q = ((Math.floor(i / 4 / W) + 0.5) / H) * 2 - 1, high = LID * (1 + 2 * Math.sin(Math.max(0, q) ** 3 * (Math.PI / 2)));
      for (let c = 0; c < 3; c++) px[i + c] = THREE.DataUtils.toHalfFloat(t[i + c] * (1 - over * 0.96) + grey * high * [1, 1, 1.01][c] * over * 0.96);
    }
    const near = worked ? worked.near : air.between([d.x, d.y, d.z], W, A, FAR), sunny = 1 - 0.6 * THREE.MathUtils.smoothstep(this.cover.value, 0.15, 1.1); // the air before far mountains, and before far cloud, lies in the clouds' shade too: as much of it as there is cloud, and what lights it there is white
    this.airLit.value = over + (1 - over) * sunny;
    this.lid.value = over;
    for (let i = 0; i < near.length; i += 4) for (let c = 0, g = (near[i] + near[i + 1] + near[i + 2]) / 3; c < 3; c++) px[W * H * 4 + i + c] = THREE.DataUtils.toHalfFloat((near[i + c] * sunny + (g - near[i + c]) * (1 - sunny) * 0.7) * (1 - over * 0.96) + grey * LID * [1, 1, 1.01][c] * over * 0.96 * (1 - near[i + 3]));
    this.table.needsUpdate = true;
    const T = air.sunlight([d.x, d.y, d.z]);
    // thin high cloud lets the sun through and scatters part of it: shadows go softer and are better lit
    const strewn = 0.28 * (this.high.value as number) * THREE.MathUtils.smoothstep(d.y, 0.05, 0.2) * (1 - over), veil = (1 - over * 0.99) * (1 - strewn);
    this.discLight.value.set(T[0], T[1], T[2]).multiplyScalar(SUN);
    const { air: own, haze } = air.near();
    this.extAir.value.set(...own);
    this.extHaze.value.set(...haze);
    this.thin.value = air.thin;
    this.ext.value.set(own[0] + haze[0], own[1] + haze[1], own[2] + haze[2]);
    this.shade.under = 1 - over;

    // moon and stars are outshone until the last of the twilight goes
    const late = THREE.MathUtils.smoothstep(-d.y, 0.09, 0.24);
    // and a town's glow and what little light the night has of its own come after them: while the sky is still blue they are lost in it
    const night = late * late;
    this.night.value = night;
    this.dark.set(late, (1 - 0.8 * moon.lit * THREE.MathUtils.smoothstep(md.y, -0.02, 0.3)) * (1 - 0.8 * this.townGlow.value));
    const green = this.dark.cast * 0.0022;
    this.darkness.value = THREE.MathUtils.smoothstep(-d.y, -0.09, 0.07);
    this.lamplit.value = THREE.MathUtils.smoothstep(-d.y, 0, 0.17) ** 1.3;
    const L = Math.max(...T);
    if (L > 0.004) {
      this.sun.position.copy(d);
      this.sun.color.setRGB(T[0] / L, T[1] / L, T[2] / L);
      this.sun.intensity = SUN * L * veil;
      this.key.value.set(T[0], T[1], T[2]).multiplyScalar(SUN * veil);
    } else {
      this.sun.position.copy(md.y > 0.03 ? md : new THREE.Vector3(0.2, 1, 0.1).normalize());
      this.sun.color.setRGB(0.72, 0.82, 1);
      this.sun.intensity = md.y > 0.03 ? 0.05 * moon.lit * late : 0;
      this.key.value.set(0.036, 0.041, 0.05).multiplyScalar(moon.lit * late);
    }
    // the clouds keep the sun a little longer than the ground does
    const up = air.transmittance(6362e3 + Math.max(0, this.doc.anchor.elevation), Math.max(d.y, -0.022), [0, 0, 0]), still = THREE.MathUtils.smoothstep(d.y, -0.034, -0.016);
    // the last light has also come through and off a great deal of other air, so it is never as red as one straight ray
    const pale = (up[0] + up[1] + up[2]) / 3, wash = 0.28 * (1 - THREE.MathUtils.smoothstep(d.y, -0.02, 0.06));
    if (still > 0) this.aloft.value.set(up[0], up[1], up[2]).lerp(new THREE.Vector3(pale, pale, pale), wash).multiplyScalar(SUN * still);
    else this.aloft.value.set(0.02, 0.023, 0.028).multiplyScalar(moon.lit * late * THREE.MathUtils.smoothstep(md.y, -0.02, 0.08));
    this.low.sun.copy(still > 0 ? d : md);
    this.low.day.copy(d);
    this.aloftDir.value.copy(this.low.sun);
    // the eye opens as the light goes, though not all the way: dusk should look like dusk
    let sky = 0;
    const mean = [0, 0, 0];
    for (let j = H / 2; j < H; j++) {
      const q = ((j + 0.5) / H) * 2 - 1, el = q ** 3 * (Math.PI / 2);
      for (let i = 0; i < W; i++) {
        sky += t[(j * W + i) * 4 + 1] * Math.sin(el) * Math.cos(el) * q * q * 3;
        // columns crowd toward the sun, so each counts for the width of sky it stands for
        for (let c = 0; c < 3; c++) mean[c] += (t[(j * W + i) * 4 + c] * Math.cos(el) * q * q * 3 * (Math.PI / 2) * 1.5 * Math.sqrt((i + 0.5) / W)) / W / (H / 2);
      }
    }
    sky = (sky / ((H / 2) * W)) * 2 * Math.PI * (Math.PI / 2) * SUN;
    const E = this.sun.intensity * Math.max(0, this.sun.position.y) * 0.8 + sky + 0.0042 + (0.0078 + 0.024 * this.townGlow.value) * night + green * 12; // (what the lamps throw counts once the sky no longer does)
    const town = this.townGlow.value * night;
    const shut = 0.85 * (1 - over * over * 0.8);
    this.skyLight.value.set(mean[0] * SUN + 0.0014 * night + 0.0006 * town, mean[1] * SUN + green + 0.0021 * night + 0.0001 * town, mean[2] * SUN + 0.0030 * night - 0.0008 * town).multiplyScalar(shut);
    for (let c = 0; c < 3; c++) this.skyLight.value.setComponent(c, this.skyLight.value.getComponent(c) + (T[c] * SUN * strewn * Math.max(0, d.y) * 0.5) / Math.PI);
    // the same lean from violet to blue for what it throws on things
    const lean = dusk * (1 - night);
    const leant = [1 - 0.18 * lean, 1 + 0.03 * lean, 1];
    this.skyLight.value.multiply(new THREE.Vector3(...leant));
    for (let c = 0; c < 3; c++) mean[c] *= leant[c]; // (and what the ground sends back came from there: left as it was, every street lay violet at dusk)
    this.skyLight.value.lerp(new THREE.Vector3().setScalar(this.skyLight.value.toArray().reduce((a: number, b: number) => a + b) / 3), over * 0.97);
    // cloud has no blue of its own to throw on the ground either
    const pall = (mean[0] + mean[1] + mean[2]) / 3;
    for (let c = 0; c < 3; c++) mean[c] = THREE.MathUtils.lerp(mean[c], pall, over * 0.97);
    // white ground lights the clouds from below; a town keeps its streets dark
    const snow = THREE.MathUtils.smoothstep(this.told?.deep ?? 0, 0.002, 0.06) * (1 - 0.35 * this.townGlow.value), g = this.groundColour.value.clone().lerp(new THREE.Color(0.72, 0.74, 0.77), snow * 0.8);
    [g.r, g.g, g.b].forEach((a, c) => this.groundLight.value.setComponent(c, a * (T[c] * SUN * veil * Math.max(0, d.y) / Math.PI + mean[c] * SUN) + [0.0015, 0.0011, 0.0007][c] * town));
    { const s = T[1] * SUN * veil * Math.max(0, d.y) / Math.PI; this.sunny = (g.g * s) / Math.max(1e-6, this.groundLight.value.y); }
    { const light = (v: THREE.Vector3): number => Math.max(1e-6, 0.2126 * v.x + 0.7152 * v.y + 0.0722 * v.z), k = light(this.skyLight.value); this.shaded = Math.max(0, Math.log2(E / Math.PI / k)); this.sunShare = Math.log2(1 + (light(this.key.value) * Math.max(0, d.y)) / Math.PI / k); }
    this.day.value = Math.min(1.2, E / 17);
    // and with the sun on the horizon a camera is set for the sky, not for the ground
    const low = THREE.MathUtils.smoothstep(d.y, -0.16, -0.04) * (1 - THREE.MathUtils.smoothstep(d.y, 0.05, 0.3));
    // A white card that faces the sun should come out just under white, and rock of middling grey in the middle: so the meter
    // reads what faces the sun as well as what lies flat, or a low sun would bleach every wall it strikes.
    const facing = E + this.sun.intensity * (1 - Math.max(0, this.sun.position.y) * 0.8), meter = Math.sqrt(E * facing);
    const open = 0.128 * Math.pow(17 / meter, 0.95) * (1 - 0.34 * low) * (1 + snow * over * (1 - night)); // (left to itself a camera makes snow under cloud grey, and whoever holds it opens it up)
    this.exposure = open * this.gain;
    // sunlight has lost blue on its way down, and an eye or a camera takes what it falls on for white all the same; the gold of a low sun it lets stand
    const lit = [0, 1, 2].map((c) => T[c] * veil + mean[c] * Math.PI * 0.5), grey1 = 0.2126 * lit[0] + 0.7152 * lit[1] + 0.0722 * lit[2], trust = 0.6 * THREE.MathUtils.smoothstep(d.y, 0.02, 0.6);
    this.balance.fromArray(lit.map((x) => (grey1 / Math.max(x, 1e-6)) ** trust));
    const hue = this.skyLight.value.toArray() as number[], mean1 = 0.2126 * hue[0] + 0.7152 * hue[1] + 0.0722 * hue[2], used = 0.48 * THREE.MathUtils.smoothstep(d.y, 0.02, 0.25);
    this.mild.value.fromArray(hue.map((x) => { const own = x / Math.max(mean1, 1e-6); return (own + (1 - own) * this.white()) ** -used; }));
    this.prints.value.set(open * 1.65, THREE.MathUtils.smoothstep(d.y, 0, 0.25));
    // sheets lie thick enough that little comes through; and an eye opened for dim ground must not bleach the cloud that still has the sun
    const glare = Math.max(...this.aloft.value.toArray()) * open;
    this.aloft.value.multiplyScalar((1 - over * over * 0.6) * Math.min(1, ((5.5 - 2 * low) / Math.max(glare, 1e-6)) ** 0.8));
    this.aloft.value.multiplyScalar(still > 0 ? under : 1); // the moon stands elsewhere
    this.aloft.value.multiplyScalar(gloom);
    // light that has gone astray in a lid of cloud is that of sun and blue sky together, which is white
    const plain = over * 0.92 * THREE.MathUtils.smoothstep(d.y, 0.05, 0.3), one = this.aloft.value.dot(new THREE.Vector3(0.2126, 0.7152, 0.0722));
    this.aloft.value.lerp(new THREE.Vector3(one, one, one * 1.01), plain);
    this.iced.value = still > 0 ? ice / Math.max(under, 1e-3) : 1;
  }

  /** The share of a low sun's light that gets in under the cloud, to the cloud overhead and to the ice above it. By day, all. */
  private afterglow(d: THREE.Vector3, az: number): [number, number] {
    const day = THREE.MathUtils.smoothstep(d.y, 0.05, 0.2), sky = this.told ? undefined : this.under?.sky, w = this.record, t = this.told ? null : this.doc.toward_sun;
    if (day >= 1) return [1, 1];
    // at its own hour the photo has the last word: it shows whether the cloud burned
    const then = sky?.blush === undefined ? 0 : THREE.MathUtils.smoothstep(d.dot(this.low.sunThen), 0.9945, 0.9986);
    const near = t && Math.abs(((az - t.az + 540) % 360) - 180) < 40;
    const way = near ? recorded(t) : sky?.cover !== undefined ? supposed(0, sky.cover, sky.high ?? 0) : w ? supposed((w.cloud_cover_low ?? 0) / 100, (w.cloud_cover_mid ?? 0) / 100, (w.cloud_cover_high ?? 0) / 100) : null;
    const [a, b] = [this.low.floor.value as number, 9000].map((h) => { const x = way ? reaches(h, Math.tan(Math.asin(d.y)), way) : 1; return THREE.MathUtils.lerp(THREE.MathUtils.lerp(x, sky?.blush ?? 1, then), 1, day); });
    return [a, b];
  }

  /** what is mirrored: the sky, and in a street the street before it */
  street: Probe | null = null;

  /** Light from all round, taken from the dome itself with the ground's own colour under it. */
  bake(): void {
    if (!this.envScene.children.length) {
      const m = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, depthWrite: false, fog: false });
      m.colorNode = Fn(() => {
        const d = normalize(positionWorld.sub(cameraPosition)).toVar();
        const open = this.clear(d).toVar();
        return vec4(mix(this.groundLight, this.clouds(d, open.add(this.glow(d).mul(1.2)).add(this.dark.shine(d)), open), smoothstep(-0.02, 0.01, d.y)), 1);
      })();
      this.envScene.add(new THREE.Mesh(new THREE.SphereGeometry(50, 32, 24), m));
    }
    this.env = this.pmrem.fromScene(this.envScene, 0, 0.1, 100, { renderTarget: this.env } as never) as unknown as THREE.RenderTarget;
    this.street ??= new Probe(this.renderer, () => this.env!.texture, this.mild);
    this.street.bake();
    this.scene.environment = this.street.sheet.texture;
    this.scene.environmentIntensity = 1;
  }

  /** Clouds that are ready to be seen. */
  ready(): Promise<void> {
    return this.low.ready();
  }

  /** How high the ground stands somewhere, and how much of the sky walls of rock take from where the eye is: 0 in the open, near 1 in a cleft. */
  ground: ((x: number, z: number) => number) | null = null;
  private readonly sunk = uniform(0).setGroup(renderGroup);
  private readonly sunkAt = new THREE.Vector3(NaN, 0, 0);
  private gorge(p: THREE.Vector3): void {
    if (!this.ground || p.distanceToSquared(this.sunkAt) < 1) return;
    this.sunkAt.copy(p);
    let open = 0;
    for (let i = 0; i < 16; i++) {
      let steep = 0;
      for (let r = 4; r < 300; r *= 1.5) steep = Math.max(steep, (this.ground(p.x + Math.cos(i * Math.PI / 8) * r, p.z + Math.sin(i * Math.PI / 8) * r) - p.y) / r);
      open += 1 / (1 + steep * steep) / 16;
    }
    this.sunk.value = 0.92 * THREE.MathUtils.smoothstep(1 - open, 0.3, 0.75);
  }

  /** Call before drawing. True when the light had to be worked out again, because somebody changed how much cloud there is. */
  update(camera: THREE.PerspectiveCamera): boolean {
    this.gorge(camera.position);
    this.dome.position.copy(camera.position);
    this.dome.scale.setScalar(camera.far * 0.999);
    this.dome.updateMatrixWorld();
    const again = !!this.at && this.setFor !== this.cover.value;
    if (again) this.set(...this.at!);
    this.low.wind.copy(this.wind.value).multiplyScalar(1.5); // it blows harder up there
    const shown = this.low.shown;
    this.low.update();
    this.dark.update();
    this.glare.update(camera, this.sunDir.value as THREE.Vector3, this.discLight.value as THREE.Vector3, this.renderer.reversedDepthBuffer);
    this.shade.update(this.sun.position, this.sun.intensity > 0);
    this.drift.value.copy(this.wind.value).multiplyScalar(this.low.clock * 2.5);
    if (again || shown !== this.low.shown) this.bake();
    return again;
  }
}
