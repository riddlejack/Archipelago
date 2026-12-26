// STEPPING INTO A PHOTO, from the moment there is a photo and a rough place to the moment one walks about in the copy: the photo lies in the window, the place
// stands behind it as a paper model within seconds, the two are brought together, by hand or by themselves, and when the copy is there it takes the paper's place.
// Everything happens in the visitor's browser; the photo goes nowhere.
import './reveal.css';
import type { App } from '../../../viewer/src/app';
import type { Blocks, Marks, Paper } from '../../../viewer/src/draft/paper';
import type { Begun } from '../begun';
import { calm, el, icon, wait } from '../dom';
import type { Shot } from '../photo';
import { where } from '../world';
import { Known, camera, cool, look } from './auto';
import { Frame } from '../../../viewer/src/draft/frame';
import { deckAt, spans } from './bridges';
import { Cone } from './cone';
import { hint, said, type Hint } from './hills';
import { live, there } from './look';
import { vouched } from './proof';
import { lifted, UP } from './tops';
import { Plan } from './plan';
import { prune } from './leaves';
import { cardless, Sheet, type Look } from './sheet';
import { tries, type Fit } from './tries';
import { solve, type Pin, type Trust } from './solve';
import { angle, axes, focal, laid, posed, seen, way, type Camera, type Rect } from './view';

const D = Math.PI / 180, EYE = 1.6;
const ROUND = Number(new URLSearchParams(location.search).get('round'));
/** The year a photo was taken, where the picture says so. A print was copied long after, and a camera whose clock was never set says the first of January. */
const year = (s: Shot): number | null => {
  const day = s.old ? null : s.clock ?? (s.ms === null ? null : new Date(s.ms).toISOString()), y = Number(day?.slice(0, 4));
  return day && y > 1990 && y <= new Date().getFullYear() && day.slice(5, 10) !== '01-01' ? y : null;
};
/** So far from where a photo is said to be taken its camera is looked for, meters (?round=60). A phone writes how sure it is of its spot, or at least a height;
 *  where there is only a place, somebody put it on a map, and of eleven such photos of Chicago three were 68 to 87 m off. */
const round = (s: Shot): number => ROUND || (!s.placed ? 30 : s.near ? Math.min(60, Math.max(15, 10 + 1.5 * s.near)) : typeof s.high === 'number' ? 30 : 100);
/** Where the visitor's AI is that sure of the spot, meters, it is taken at its word, and the camera is looked for there. */
const CLOSE = 300;
/** Many a place on a map is wrong by more than that: where nothing fits well, it is looked for once more this far round. A phone knows better where it was. */
const WIDE = 300, wide = (s: Shot): boolean => !ROUND && !(s.placed && (s.near || typeof s.high === 'number'));
/** So long is a camera looked for, milliseconds: a laptop's card takes two or three seconds, and the network has to come first. (?patient: as long as it takes, and also without a graphics card.) */
const patient = new URLSearchParams(location.search).has('patient'), PATIENCE = patient ? 6e5 : 20000;
export interface Spot { lat: number; lon: number }
/** The globe of the page, as far as this needs it: held fast while a place is being made, and let go for as long as somebody moves the map about under the cone. */
export interface Ground { pin(on: boolean): void; glide(p: Spot): void; readonly view: Spot & { /** pixels a meter */ px: number; w: number; h: number } }
export interface Ask {
  shot: Shot;
  /** where the photo says it was taken, or the place that was typed for it */
  spot: Spot;
  /** an empty sheet over the whole window, above the glass and under the page's own words. It is emptied and taken away when the photo is done with */
  layer: HTMLElement;
  /** somebody went elsewhere */
  signal: AbortSignal;
  globe: Ground;
  /** what the place is called, as soon as that is known */
  name: () => string;
  /** whether the place was finished before, and isn't made just now */
  finished: () => boolean;
  /** what the place is called, told by a guess that is looked at just now */
  called?: (name: string) => void;
  /** begins the whole copy round a spot that may be the one, before that is known (begun.ts); null where the computer is too small for that */
  begin?: (at: Spot) => Begun | null;
  /** the visitor wants to be somewhere else: back to the globe */
  home: () => void;
  /** the photo is wrong about where it was taken; missing where the visitor said it */
  elsewhere?: () => void;
  /** the visitor's AI only named the place: it is shown a map of it, or of where the visitor has moved it, and asked for the very spot */
  closer?: (at?: { lat: number; lon: number; km: number }) => void;
  /** the place is only looked at from here, not walked in: the button asks for a photo of the visitor's own instead */
  own?: () => void;
}
export interface Meeting {
  app: App;
  /** the frame the place is drawn in, already standing behind the glass */
  frame: HTMLIFrameElement;
  /** takes the glass away, with the globe and the plan on it: from then on the place is seen wherever the layer is clear */
  uncover: () => void;
}

/** A photo is to be stepped into. */
export function begin(ask: Ask): Reveal {
  const r = new Reveal(ask);
  if (new URLSearchParams(location.search).has('photo')) (window as unknown as { photocopyReveal: unknown }).photocopyReveal = { now: r, told: () => r.told(), bare: (look: Look) => r.bare(look) };
  return r;
}

type Doing = 'wait' | 'spot' | 'line' | 'slide' | 'in';
const clamp = (v: number, a: number, b: number): number => Math.max(a, Math.min(b, v));
const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2);

export class Reveal {
  private readonly head = el('h2', { tabindex: '-1' });
  private readonly line = el('p', { role: 'status' });
  private readonly more = el('p', { class: 'more' });
  private readonly go = el('button', { type: 'button', class: 'main' });
  private readonly bar = el('i');
  private readonly foot = el('div', { class: 'foot' }, el('div', {}, this.head, this.line, this.more), this.go, el('div', { class: 'bar_', 'aria-hidden': 'true' }, this.bar));
  private readonly pinned = el('div', { class: 'pins' });
  private readonly range = el('input', { type: 'range', class: 'slide', min: '0', max: '100', step: '1', 'aria-label': 'Slide between your photo and the place' });
  private readonly tags = [el('span', { class: 'tag' }, 'Your photo'), el('span', { class: 'tag' })];
  readonly root = el('section', { class: 'reveal', 'aria-label': 'Step into your photo' });
  private readonly stop = new AbortController();
  private readonly plan: Plan;
  private sheet: Sheet | null = null;
  private print: HTMLElement | null = null;
  private rect: Rect = { x: 0, y: 0, w: 1, h: 1 };
  private aspect = 1.5;
  private camera: Camera = { x: 0, y: EYE, z: 0, yaw: 0, pitch: 0, roll: 0, vfov: 50 };
  /** what was known before anybody pulled at anything */
  private first: Camera = this.camera;
  private trust: Trust = { ground: 12, height: 0.5, yaw: 90, pitch: 14, roll: 2, lens: 0.3 };
  private pins: Pin[] = [];
  private back: { camera: Camera; pins: Pin[] }[] = [];
  private lands: { half: number; cell: number; n: number; h: Float32Array }[] = [];
  private look = { split: 1, photo: 1, over: 1, paper: 1, lamp: 0 };
  private ring: [number, number] | null = null;
  private doing: Doing = 'wait';
  private app: App | null = null;
  private asked = 0;
  private far = 0;
  private lined = false;
  private stepIn: () => void = () => undefined;
  /** where the middle of the paper lies in the copy: a finished place has a middle of its own */
  private off: [number, number, number] = [0, 0, 0];
  private readonly spotted: Promise<Spot>;
  private tell!: (s: Spot) => void;
  private cone: Cone | null = null;

  /** The spot the place is to be made around: at once where the photo tells it, else when the visitor has shown it on the plan. */
  get spot(): Promise<Spot> { return this.spotted; }

  constructor(private readonly ask: Ask) {
    this.spotted = new Promise((f, no) => { this.tell = f; this.stop.signal.addEventListener('abort', () => no(new DOMException('', 'AbortError')), { once: true }); });
    const taken = year(ask.shot);
    this.spotted.then((s) => (taken ? this.parts.since(taken, s).then(() => { this.fade(); this.draw(); }) : undefined)).catch((e) => { if (!this.stop.signal.aborted) console.warn('no years', e); });
    this.plan = new Plan({
      move: (x, z) => { this.quiet(); this.remember(); const c = this.camera, high = c.y - this.ground(c.x, c.z); this.camera = { ...c, x, z, y: this.ground(x, z) + high }; this.hold(); this.draw(); },
      turn: (yaw) => { this.quiet(); this.remember(); this.pins = []; this.faced = true; this.camera = { ...this.camera, yaw }; this.draw(); },
      done: () => { this.first = { ...this.first, x: this.camera.x, z: this.camera.z, yaw: this.camera.yaw }; this.free = true; this.does('line'); },
    });
    const { signal } = this.stop;
    this.root.append(this.pinned, ...this.tags, this.range, this.plan.root, el('button', { type: 'button', class: 'away', 'aria-label': 'Back to the globe', title: 'Back to the globe', onclick: () => ask.home() }, icon('globe')), this.foot);
    this.range.addEventListener('input', () => this.slid(Number(this.range.value) / 100), { signal });
    addEventListener('resize', () => this.lay(), { signal });
    addEventListener('keydown', (e) => this.key(e), { signal });
    ask.signal.addEventListener('abort', () => this.end(), { once: true, signal });
    ask.layer.replaceChildren(this.root);
    void this.open();
  }

  // -------------------------------------------------------------- the photo comes

  private async open(): Promise<void> {
    const { shot } = this.ask, typed = !shot.placed, im = el('img', { src: shot.url, alt: 'Your photo', draggable: 'false' });
    if (shot.whose) this.tags[0].textContent = im.alt = shot.whose;
    const ok = await im.decode().then(() => true, () => false);
    if (this.stop.signal.aborted) return;
    this.aspect = ok ? im.naturalWidth / im.naturalHeight : 1.5;
    this.image = ok ? im : null;
    const [, long] = shot.fov ?? [2 * Math.atan(12 / 27) / D, 2 * Math.atan(18 / 27) / D]; // (what most phones take in)
    // (the lens is told for the whole negative: a photo that is no 3 by 2 was cut, or has a sensor of another shape; the longer side is held to be right. One that is
    // nearly square lost the ends of its longer side: there the shorter one is, three quarters of the longer on a phone and two thirds on most other cameras)
    const tall = this.aspect < 1, shape = tall ? 1 / this.aspect : this.aspect, cut = shape < 1.3, up = (short: number): number => { const t = Math.tan((long * D) / 2) * (cut ? short * shape : 1); return (2 * Math.atan(tall ? t : t / this.aspect)) / D; };
    this.first = this.camera = { ...this.camera, yaw: shot.bearing ?? 0, vfov: up(0.75) };
    this.lenses = shot.fov ? (cut ? [up(0.75), up(2 / 3)] : [up(1)]) : null;
    this.trust = { ground: typed ? 14 : 9, height: 0.5, yaw: shot.bearing === null ? 90 : 14, pitch: 14, roll: 2, lens: shot.fov ? 0.05 : 0.3 };
    this.faced = shot.bearing !== null;
    if (ok) this.root.append(this.print = el('div', { class: 'print' }, im));
    this.lay();
    if (typed) this.choose(); else { this.tell(this.ask.spot); this.does('wait'); }
  }
  private image: HTMLImageElement | null = null;
  /** what the photo's lens may have taken in of its height, degrees, where the file tells */
  private lenses: number[] | null = null;
  /** so far off the spot may be, meters, where the hills or other photos told it */
  private room = 0;
  /** a person said where it was, or the photo did: then the lines only have to say how the camera stood */
  private placed = true;
  /** the camera, where the buildings of several places were tried and those here fit */
  private fit: Fit | null = null;
  /** how high the photo shows the houses to be: the place is to be made with that */
  get tops(): Fit['tops'] | undefined { return this.fit?.tops.length ? this.fit.tops : undefined; }

  /** On the plan of the streets: where in the place one stood, and which way one looked. */
  private choose(): void {
    const { globe } = this.ask, half = Math.atan(Math.tan((this.camera.vfov * D) / 2) * this.aspect) / D;
    this.cone = new Cone(half, () => undefined);
    if (this.ask.shot.bearing !== null) this.cone.turn(this.ask.shot.bearing);
    this.root.prepend(this.cone.root);
    globe.pin(true);
    this.does('spot');
    void this.hinted();
  }
  /** what other photos of the town or the line of hills say of the photo's spot, and which of their guesses the map shows; -1: none */
  private hint: Hint | null = null;
  private guess = -1;
  private looking = false;
  private async hinted(): Promise<void> {
    const { image } = this, { globe, shot, spot, signal } = this.ask, from = globe.view, stop = AbortSignal.any([signal, this.stop.signal, this.hand.signal]);
    if (!image) return;
    this.looking = true;
    this.does('spot');
    // (whoever named the spot within a kilometer mostly has it: the copy is on its way there while streets and hills are asked)
    if (shot.guesses && shot.guesses[0].radius <= 1) this.begins(shot.guesses[0]);
    try {
      // (a sight on the other side of the Earth from what somebody typed is another photo's)
      const seen = await shot.sight?.catch(() => null), far = seen && !shot.guesses && Math.hypot(seen.lat - spot.lat, (seen.lon - spot.lon) * Math.cos(spot.lat * D)) > 0.4;
      if (stop.aborted) return;
      const h: Hint | null = seen && !far ? { by: 'sight', sure: 'yes', spots: [seen] } : shot.second && shot.guesses ? said(shot.guesses) : await hint(image, spot, shot.fov ? shot.fov[this.aspect === 1 ? 0 : 1] : null, stop, shot.guesses, shot.eyed);
      this.looking = false;
      if (this.doing !== 'spot') return;
      if (!h) return this.does('spot');
      this.hint = h;
      // (whoever has moved the map already is asked first; and any street like it is a better guess than the middle of the town)
      const now = globe.view;
      if (this.cone?.turned || Math.abs(now.lat - from.lat) + Math.abs(now.lon - from.lon) >= 1e-5) return this.does('spot');
      if (h.sure !== 'yes') {
        const f = await this.twice(image, h, stop);
        if (f === undefined || stop.aborted || this.doing !== 'spot') return this.doing === 'spot' ? this.does('spot') : undefined;
        const { hint: by } = this;
        if (f) this.hint = { by: 'lines', sure: f.sure === 'yes' && vouched(by, f) ? 'yes' : 'maybe', spots: [f, ...by.spots] };
        else if (by.by === 'hills') return this.does('spot');
      }
      this.show(0);
      // (where it is as good as told, one is taken there; a hand on the map holds it back)
      const { by, sure, spots: [s] } = this.hint;
      if (sure !== 'yes' && by !== 'lines' && !(by === 'ai' && s.error <= CLOSE)) return;
      const hand = this.watched(stop);
      await wait(calm || by === 'lines' || by === 'sight' ? 600 : 2000);
      if (!stop.aborted && !hand.signal.aborted && this.doing === 'spot' && !this.guess) this.chosen(s);
      hand.abort();
    } catch (e) { if (!stop.aborted) console.warn('no hint', e); this.looking = false; }
  }
  /** the visitor's AI is looking a second time, with a map */
  private relook = false;
  /** Held against the buildings at once, and once more where the AI, which meanwhile looks at a map, has a better spot by then; whichever is sure first. */
  private async twice(image: HTMLImageElement, h: Hint, signal: AbortSignal) {
    const { shot, spot } = this.ask, { second } = shot;
    shot.second = undefined;
    if (!second) return this.tried(image, h, signal);
    const over = new AbortController(), early = this.tried(image, h, AbortSignal.any([signal, over.signal]));
    this.relook = true;
    this.does('spot');
    // (a hand on the map, or lines that leave no doubt: then there is nothing more to wait for)
    const settled = early.then((f) => (f === undefined || (f?.sure === 'yes' && vouched(h, f)) ? { f } : new Promise<never>(() => undefined)));
    const got = await Promise.race([settled, second]).finally(() => { this.relook = false; });
    if (got && 'f' in got) return got.f;
    if (got) { over.abort(); shot.guesses = got.all; shot.eyed = got.eyed; }
    const f = await early.catch(() => null);
    if (signal.aborted || (!got && f === undefined)) return f;
    // (nothing new from the AI: then streets and hills are asked too, which would have taken longer than its second look)
    const better = await hint(image, spot, shot.fov ? shot.fov[this.aspect === 1 ? 0 : 1] : null, signal, shot.guesses, shot.eyed);
    if (!better || signal.aborted || (!got && better.by === 'ai')) return f;
    this.hint = better;
    if (better.spots[0].name) this.ask.called?.(better.spots[0].name);
    return better.sure === 'yes' ? null : this.tried(image, better, signal);
  }
  /** Where the map has been moved to by hand, and how much of it is seen from its middle, kilometers; undefined where it lies as the page laid it. */
  private moved(): { lat: number; lon: number; km: number } | undefined {
    const { lat, lon, px, w, h } = this.ask.globe.view, km = Math.min(1, Math.max(0.3, Math.min(w, h) / 2 / px / 1000)), s = this.hint?.spots[Math.max(0, this.guess)] ?? this.ask.spot;
    return this.doing === 'spot' && Math.hypot(lat - s.lat, (lon - s.lon) * Math.cos(lat * D)) * 111195 > 20 ? { lat, lon, km } : undefined;
  }
  /** The visitor knows better about where it was: their AI looks at the map right there, by itself where there is a line to it (look.ts). */
  private shows(): void { const at = this.moved(); if (live && this.doing === 'spot') void this.here(at ?? { ...this.ask.globe.view, km: 0.3 }); else this.ask.closer?.(at); }
  private async here(at: { lat: number; lon: number; km: number }): Promise<void> {
    const { shot, signal } = this.ask, stop = AbortSignal.any([signal, this.stop.signal, this.hand.signal]);
    this.relook = true;
    this.does('spot');
    const hand = this.watched(stop), got = await there(shot.url, at, at.km, stop).catch((e: unknown) => { if (!stop.aborted) console.warn('no look there', e); return null; });
    this.relook = false;
    if (stop.aborted || this.doing !== 'spot') return;
    if (got) { shot.guesses = got.all; shot.eyed = got.eyed; this.hint = { ...said(got.all), sure: got.both ? 'yes' : 'maybe' }; this.guess = -1; }
    // (a hand that has gone on moving the map meanwhile isn't pulled away: what was found lies one press off)
    if (got && !hand.signal.aborted) this.show(0); else this.does('spot');
    hand.abort();
    if (!got) this.says('Your AI doesn\u2019t recognize anything there. Move the map until the green dot is where the camera was, and turn the cone the way it looked. Close is good enough.');
  }
  /** the copy that is begun already, at the likeliest spot */
  private begun: Begun | null = null;
  private begins({ lat, lon }: Spot): void { this.begun = this.ask.begin?.({ lat, lon }) ?? null; }
  /** which of how many places the photo is being held against, while it is */
  private trial: [number, number] | null = null;
  /** The spots that may be right, held against the buildings there; undefined where a hand has taken the map meanwhile, null where nothing fits. */
  private async tried(image: HTMLImageElement, h: Hint, signal: AbortSignal) {
    if (!patient && cardless()) return null;
    const { globe, shot } = this.ask, hand = this.watched(signal), stop = AbortSignal.any([signal, hand.signal]);
    try {
      const f = await tries(image, h.spots, this.lenses, shot.bearing, shot.eyed, stop, (f) => vouched(h, f), (g, i, of) => { this.trial = [i, of]; globe.glide(g); this.does('spot'); }, (g, i) => { if (!this.begun && !i) this.begins(g); return this.begun?.holds(g, 1) ? this.begun : null; });
      return hand.signal.aborted ? undefined : f;
    } finally { this.trial = null; hand.abort(); }
  }
  /** Aborted as soon as a hand is on the map or the cone. */
  private watched(signal: AbortSignal): AbortController {
    const hand = new AbortController(), took = (e: Event): void => { if (!this.foot.contains(e.target as Node)) hand.abort(); };
    for (const k of ['pointerdown', 'wheel', 'keydown']) addEventListener(k, took, { capture: true, passive: true, signal: AbortSignal.any([signal, hand.signal]) });
    return hand;
  }
  private show(i: number): void {
    const s = this.hint!.spots[(this.guess = i)];
    this.ask.globe.glide(s);
    if (s.name) this.ask.called?.(s.name);
    if (s.bearing !== undefined) this.cone!.turn(s.bearing);
    this.does('spot');
  }
  /** `at`: the spot the map is still gliding to */
  private chosen(at?: Spot): void {
    const { globe } = this.ask, c = this.cone!, { lat, lon } = at ?? globe.view, s = this.hint?.spots[this.guess];
    this.hand.abort();
    this.hand = new AbortController();
    // (as it was found, or nearly: then its lens holds as well, and how far off it may be)
    if (s && Math.hypot(lat - s.lat, (lon - s.lon) * Math.cos(lat * D)) * 111195 < Math.max(200, s.error)) { this.room = Math.max(30, Math.min(150, s.error)); if (!this.ask.shot.fov && s.vfov) { this.camera.vfov = s.vfov; this.trust.lens = 0.12; } }
    this.placed = !at && !this.room && (c.turned || Math.abs(lat - this.ask.spot.lat) + Math.abs(lon - this.ask.spot.lon) > 1e-4);
    // (its buildings were found to fit there: the camera is known, and nothing is looked for a second time)
    this.fit = this.room && (this.hint?.by === 'lines' || this.hint?.by === 'sight') && !this.guess && Math.abs(c.yaw - s!.bearing!) < 0.01 ? s as Fit : null;
    globe.pin(false);
    c.root.remove();
    this.cone = null;
    this.first = this.camera = { ...this.camera, yaw: c.yaw };
    if (c.turned) { this.trust.yaw = 25; this.faced = true; }
    this.does('wait');
    // (the copy that is begun lies round about: its middle is the paper's then, and the camera stands where it stands. Without a camera that is known, one looks for it from the middle)
    const { begun } = this;
    this.begun = null;
    if (begun?.holds({ lat, lon }, this.fit ? undefined : 2)) return this.tell({ lat: begun.lat, lon: begun.lon });
    begun?.drop();
    this.tell({ lat, lon });
  }

  // -------------------------------------------------------------- the paper comes

  /** One more piece of the paper model (viewer/src/draft/paper.ts). */
  paper(p: Paper, /** made before the photo was read */ early = false): void {
    if (this.stop.signal.aborted) return;
    if (early && this.tops) p = lifted(p, this.tops, new Frame(this.ask.spot.lat, this.ask.spot.lon));
    try { this.sheet ??= this.unfold(); } catch (e) { console.warn('no paper', e); return; }
    if (p.ground && !this.lands.length) { this.lands = p.ground.lands.slice(0, 2); this.parts.floor(60, 3, (x, z) => { const g = this.ground(x, z); return this.deck(x, z, g) ? this.ground(0, 0) : NaN; }); this.up(p.ground.up); this.camera.y = this.ground(this.camera.x, this.camera.z) + this.eye; this.first = { ...this.camera }; }
    this.sheet.add(p);
    this.parts.add(p);
    this.streets ??= p.marks?.find((m) => m.half < 600) ?? null;
    if (this.streets && this.lands.length && !this.bridged) { // (either may come first)
      this.bridged = true;
      this.span = spans(this.streets, (x, z) => this.land(x, z));
      this.parts.marked(this.span);
      if (!this.touched && !this.pins.length && this.seeking === 'soon') { this.camera = { ...this.camera, y: this.ground(this.camera.x, this.camera.z) + this.eye }; this.first = { ...this.camera }; if (this.start) this.start = { ...this.camera }; }
    }
    if (p.houses || p.far) this.fade();
    void this.search();
    this.plan.add(p);
    if (p.houses) {
      this.houses = p.houses;
      // (what a phone says of its spot is some meters off, and often lies in a house)
      if (!this.touched && !this.pins.length) { const [x, z] = this.outside(this.camera.x, this.camera.z); this.camera = { ...this.camera, x, z, y: this.ground(x, z) + this.eye }; this.first = { ...this.camera }; if (this.start) this.start = { ...this.camera }; }
    }
    // (the houses come a moment after the ground, and are what one looks for)
    if (this.sheet.there && this.doing === 'wait' && !this.app) { if (p.houses) this.begin(); else setTimeout(() => this.begin(), 3000); }
    this.draw();
  }
  private houses: Blocks | null = null;
  /** some houses close by were built after the photo */
  private newer = false;
  /** What is younger than the photo comes off the paper. */
  private fade(): void {
    this.sheet?.without((b) => { const out = this.parts.young(b); this.newer ||= !!out?.some((v, i) => v && Math.hypot(b.ring[2 * b.start[i]], b.ring[2 * b.start[i] + 1]) < 400); return out; });
  }
  /** how high over the ground the camera was, meters */
  private eye = EYE;
  /** `sea`: how high the spot lies. Where the photo says it was taken well above that, it was taken from a roof, a window or the air. */
  private up(sea: number): void {
    const { shot } = this.ask, over = shot.placed && typeof shot.high === 'number' ? shot.high - sea : 0;
    if (over < 18 || over > 600) return;
    this.eye = over;
    this.trust = { ...this.trust, height: 12 };
  }
  private parts = new Known();
  /** it is looking for the camera by itself: not yet, just now, or done with it */
  private missed = false;
  /** what it found it is not sure of itself */
  private unsure = false;
  /** where the photo says it was taken, facing north where it doesn't say which way: how one starts by hand */
  private start: Camera | null = null;
  private seeking: 'soon' | 'now' | 'done' = 'soon';
  /** nothing fitted well close to the spot, and it looks farther round */
  private wider = false;
  /** other cameras that may be the right one */
  private others: Camera[] = [];
  /** Look for the camera, as soon as there is enough to tell it by. A hand on the drawing ends it. */
  private async search(): Promise<void> {
    if (this.seeking !== 'soon' || !this.image || this.touched) return;
    if (this.ask.shot.pose) { this.seeking = 'done'; return; }
    if (!this.parts.ready) return;
    if (this.fit) {
      this.seeking = 'now';
      this.begin();
      await this.parts.streets(2500); // (it may stand on a bridge)
      const f = this.fit, { lat, lon } = this.ask.spot, [x, z] = new Frame(lat, lon).plan(f.lat, f.lon);
      if (f.near !== undefined) {
        // (its place comes from other people's photos, which lie a few meters off our houses: close by, the view may fit ours still better)
        const at = { x, z, y: this.ground(x, z) + f.eye, yaw: f.bearing, pitch: f.pitch, roll: f.roll, vfov: f.vfov };
        void this.glide(at);
        const late = AbortSignal.any([this.stop.signal, this.hand.signal, AbortSignal.timeout(PATIENCE)]);
        const r = this.sheet?.slow && !patient ? null : await look(this.image!, this.parts, { x, z, error: Math.max(8, 1.5 * f.near), bearing: f.bearing, bearingError: 3, vfov: [f.vfov], eye: f.eye }, late, () => undefined).catch(() => null);
        if (this.touched || this.stop.signal.aborted) { this.seeking = 'done'; return; }
        const c = r && r.sure === 'yes' ? camera(r.pose) : null;
        this.seeking = 'done';
        // (its direction and lens hold to a tenth of a degree; only where it stands among our houses is mended)
        await this.found(c && Math.hypot(c.x - x, c.z - z) < Math.max(8, 2 * f.near) && Math.abs(((c.yaw - at.yaw + 540) % 360) - 180) < 2.5 ? { ...at, x: c.x, y: c.y, z: c.z } : at, 'yes');
        return cool();
      }
      this.seeking = 'done';
      this.loose = f.sure === 'yes' && f.loose > 25 ? Math.round(f.loose / 10) * 10 : 0;
      this.unsure = f.sure === 'no';
      const [ox, oz] = this.unsure && f.eye < UP ? this.outside(x, z) : [x, z]; // (somebody at a window stands in a house, and that one ends under their feet)
      await this.found({ x: ox, z: oz, y: this.ground(ox, oz) + f.eye, yaw: f.bearing, pitch: f.pitch, roll: f.roll, vfov: f.vfov }, this.unsure ? 'maybe' : f.sure);
      if (f.sure === 'yes') cool();
      return;
    }
    // (without a graphics card it takes minutes, and stops the whole page meanwhile)
    this.start = { ...this.first };
    if (!patient && this.sheet?.slow) { this.seeking = 'done'; if (this.doing === 'line') this.does('line'); return; }
    this.seeking = 'now';
    // (a slow card takes minutes: whoever has one gets the best guess so far, and the rest is done by hand)
    let best: Camera | null = null;
    const late = new AbortController(), clock = window.setTimeout(() => late.abort(), PATIENCE);
    this.begin();
    if (this.doing === 'line') this.does('line');
    const { shot } = this.ask, c = this.first, stop = AbortSignal.any([this.stop.signal, this.hand.signal, late.signal]);
    try {
      const image = this.image, at = (error: number, onGuess: (c: Camera) => void) => look(image, this.parts, { x: 0, z: 0, error, bearing: shot.bearing ?? (this.faced ? c.yaw : null), vfov: this.lenses, eye: this.eye }, stop, onGuess);
      let r = await at(this.room || round(shot), (g) => { best = g; void this.glide(g); });
      if (r.sure !== 'yes' && !this.room && wide(shot)) { // (whoever named the spot knows better than lines farther off)
        best = camera(r.pose);
        this.wider = true;
        this.does('line');
        // (what fits no better than the first is only one more guess; and what isn't found in time is not waited for)
        const far = await at(WIDE, () => undefined).catch((e: unknown) => { if (late.signal.aborted && !this.touched && !this.stop.signal.aborted) return null; throw e; });
        if (far && (far.sure === 'yes' || (far.sure === 'maybe' && r.sure === 'no'))) r = far;
        else if (far && far.sure === r.sure && Math.hypot(far.pose.position[0] - r.pose.position[0], far.pose.position[2] - r.pose.position[2]) > 20) r = { ...r, others: [...r.others, far.pose] };
      }
      this.seeking = 'done';
      // (also what it calls the best of nothing is shown: of the first three such, two looked the right way. Where it says yes, it was right
      // in 18 of 19 photos of Chicago)
      this.unsure = r.sure === 'no';
      this.others = r.others.map(camera);
      if (!this.unsure) this.sheet?.bend(this.parts.bent(r.houses));
      // (hills or a street told where it was, and nothing fits near it: then that holds, and the best that was found is only the next guess)
      const keep = this.unsure && !this.placed && this.room > 0 && this.start !== null;
      if (keep) this.others.unshift(camera(r.pose));
      this.loose = r.sure === 'yes' && r.loose > 25 ? Math.round(r.loose / 10) * 10 : 0;
      await this.found(keep ? { ...this.start! } : camera(r.pose), this.unsure ? 'maybe' : r.sure);
      // (the network and its place on the graphics card are given back while the copy is made; whoever wants to look once more waits a second longer)
      if (r.sure === 'yes') cool();
    } catch (e) {
      if (!stop.aborted) console.warn('no camera', e);
      this.missed = !best && !this.touched;
      this.seeking = 'done';
      if (late.signal.aborted && best) await this.found(best, 'maybe'); else if (this.doing === 'line') this.does('line');
    } finally { clearTimeout(clock); }
  }
  private hand = new AbortController();
  /** The same from where somebody has turned the view to by hand: only what is close to that is looked at. */
  private async snap(): Promise<void> {
    if (!this.image || this.seeking === 'now') return;
    this.free = true;
    this.remember();
    const c = this.camera, hand = (this.hand = new AbortController()), late = new AbortController(), clock = window.setTimeout(() => late.abort(), PATIENCE), stop = AbortSignal.any([this.stop.signal, hand.signal, late.signal]);
    this.seeking = 'now';
    this.pins = [];
    this.does('line');
    try {
      const r = await look(this.image, this.parts, { x: c.x, z: c.z, error: 12, bearing: ((c.yaw % 360) + 360) % 360, bearingError: 12, vfov: this.trust.lens < 0.1 ? c.vfov : null, eye: this.eye }, stop, (g) => { if (!stop.aborted) void this.glide(g, true); });
      this.seeking = 'done';
      this.unsure = r.sure === 'no';
      this.others = r.others.map(camera);
      if (!this.unsure) this.sheet?.bend(this.parts.bent(r.houses));
      await this.glide(camera(r.pose), true);
      if (stop.aborted) return;
      this.maybe = 1 + this.others.length;
      this.settle();
    } catch (e) { if (!stop.aborted) console.warn('no camera', e); this.seeking = 'done'; } finally { clearTimeout(clock); this.free = true; }
    if (this.doing === 'line') this.does('line');
  }
  /** Back to the map's own word for it, and on by hand. */
  private restart(): void { this.quiet(); this.free = true; this.remember(); this.faced = this.ask.shot.bearing !== null; this.pins = []; this.camera = { ...this.start! }; this.first = { ...this.start! }; this.does('line'); }
  private unfold(): Sheet {
    const s = new Sheet();
    s.canvas.className = 'sheet';
    s.canvas.tabIndex = 0;
    s.canvas.setAttribute('role', 'application');
    s.canvas.setAttribute('aria-label', 'Your photo over a paper model of the place. Arrow keys turn the view, W A S D move it, plus and minus change the lens.');
    this.root.prepend(s.canvas);
    if (this.image) s.photo(fitted(this.image, matchMedia('(pointer: coarse)').matches ? 1600 : 2560)); else this.look.photo = 0;
    this.hands(s.canvas);
    s.canvas.addEventListener('webglcontextlost', () => { if (!this.stop.signal.aborted && !this.app) { this.root.removeAttribute('data-sheet'); this.says('Your graphics card is busy. The real copy is still coming.'); } });
    this.lay();
    return s;
  }
  private begin(): void {
    if (this.doing !== 'wait' || this.stop.signal.aborted) return;
    this.root.setAttribute('data-sheet', '');
    if (this.ask.shot.pose) { this.exactly(); this.fits(); } else this.does('line');
  }

  // -------------------------------------------------------------- what one is doing

  private does(d: Doing): void {
    this.doing = d;
    this.root.dataset.do = d;
    document.body.dataset.reveal = d === 'spot' || (d === 'wait' && !this.sheet) ? 'plan' : this.app ? 'copy' : 'paper';
    const word = (text: string, f: () => void) => el('button', { type: 'button', class: 'word', onclick: f }, text), touch = matchMedia('(pointer: coarse)').matches;
    this.more.replaceChildren();
    this.range.disabled = d !== 'slide';
    this.go.hidden = d === 'wait' || d === 'in';
    this.go.disabled = false;
    if (d === 'spot') {
      const { hint: far, guess } = this, more = far ? far.spots.length : 0, on = far?.spots[guess], famous = far?.by === 'sight' && !guess, told = on?.name !== undefined && !famous, hill = !told && far?.by === 'hills', by = on?.credit?.[0], lines = far?.by === 'lines' && !guess, { trial } = this;
      this.head.textContent = trial || this.relook ? 'Could it be here?' : lines && far!.sure === 'yes' ? 'The buildings fit here' : famous ? `This is ${on!.name}` : guess < 0 ? 'Where did you stand?' : far!.sure === 'yes' && !guess ? (hill ? 'The hills fit here' : 'It looks like this street') : hill ? 'The hills may fit here' : 'It may be here';
      this.says(trial ? `Your photo is being held against the buildings at ${trial[1] > 1 ? `${trial[1]} places. This is number ${trial[0] + 1}` : 'this place'}. ${this.relook ? 'Your AI is looking again, now with maps. ' : ''}If you know better, move the map.` : this.relook ? 'Your AI is looking again, now with three maps of the place beside your photo. If you know better, move the map.' : famous ? 'Many people have photographed it, and from their open photos the page knows where you stood.' : lines ? 'Your photo\u2019s lines were compared with the buildings here. If you know better, move the map and turn the cone.' : told ? `Your AI thinks it was here${on.error < 500 ? '' : `, give or take ${on.error < 1500 ? 'a kilometer' : `${Math.round(on.error / 1000)} km`}`}. ${live && on.error >= 300 && !this.looking ? 'If you remember roughly where, move the map there and let your AI look once more. Or move' : 'Move'} the map until the green dot is where the camera was, and turn the cone the way it looked. Close is good enough.` : guess < 0 ? 'Move the map until the green dot is where the camera was, and turn the cone the way it looked. Close is good enough.' + (this.looking ? ' Meanwhile it looks for the spot by itself.' : '') : hill ? 'The line of hills in your photo was compared with the land around here. If you know better, move the map and turn the cone.' : 'Other people\u2019s photos of this town show the same things as yours. If you know better, move the map. Turn the cone if you remember which way you looked.');
      if (trial) this.more.append(); else if (far && guess < 0) this.more.append(word(hill ? 'Show me where the hills fit' : 'Show me a street like it', () => this.show(0)));
      else if (more > 1) this.more.append(word('Next guess', () => this.show((this.guess + 1) % more)));
      if (!trial && !this.relook && (live ? !this.looking : this.ask.closer)) this.more.append(word(live ? 'Let my AI look here' : 'Show my AI a map', () => this.shows()));
      if (by) this.more.append(el('span', { class: 'like' }, 'Like ', /^https:\/\//.test(by.page) ? el('a', { class: 'word', href: by.page, target: '_blank', rel: 'noopener' }, `a photo by ${by.author}`) : `a photo by ${by.author}`, `, ${by.license}`));
      this.go.textContent = 'Look from here';
      this.go.onclick = () => this.chosen();
    } else if (d === 'wait') {
      this.head.textContent = this.ask.name() || 'On the way there';
      this.says('Folding it out of paper first');
    } else if (d === 'line') {
      const { seeking, maybe } = this;
      this.head.textContent = seeking === 'now' ? 'Finding where you stood' : maybe ? (this.unsure ? (this.sited ? 'You stood about here' : 'This is as close as it came') : 'Is this the spot?') : 'Make the lines meet';
      this.says(seeking === 'now' ? (this.wider ? 'Nothing fits well right there. Looking farther round.' : 'Your photo is being compared with the drawing. It never leaves your browser.') : maybe && this.unsure && this.sited ? `The lines don\u2019t lie on your photo yet. ${touch ? 'Drag' : 'Drag the sky or pull a corner'} until they do.` : maybe && this.unsure ? `It isn\u2019t sure of this one${this.ask.shot.old || this.ask.shot.eyed?.high ? '' : ', and never will be for a photo taken indoors'}. ${touch ? 'Drag' : 'Drag the sky or pull a corner'} until the lines lie on your photo.` : maybe ? `If the lines lie on your photo, it is.${maybe > 1 ? ' If not, look at the next guess, or' : ' If not,'} ${touch ? 'pull a corner with a finger' : 'pull a corner'} to where it belongs.` : this.pins.length ? this.held() : (this.missed && !this.touched ? 'It couldn\u2019t find the spot by itself (and never will for a photo taken indoors). ' : '') + (!this.faced ? `${this.missed ? 'You can: first' : 'First'} ${touch ? 'drag' : 'drag the sky'} sideways until it looks the way your photo does, or turn the cone on the plan.` : `${touch ? 'Put a finger on' : 'Take'} a corner of the drawing and pull it to where it is in your photo.`));
      this.go.textContent = seeking === 'now' ? 'Use this view' : 'It fits';
      this.go.onclick = () => this.fits();
      if (maybe > 1) this.more.append(word('Next guess', () => this.next()));
      if (maybe && this.ask.closer) this.more.append(word('Show my AI a map', () => this.shows()));
      if (maybe && this.unsure && this.start) this.more.append(word('Start from the map', () => this.restart()));
      const high = word('I was up high', () => this.climb());
      if (seeking === 'done' && !maybe && this.touched && this.back.length && this.parts.ready && (patient || !this.sheet?.slow)) this.more.append(word('Find it from here', () => void this.snap()));
      if (this.back.length) this.more.append(word('Undo', () => this.undo()), word('Start over', () => this.over()), ...(this.trust.height < 1 ? [high] : []));
      else if (this.ask.elsewhere) this.more.append(word('It wasn\u2019t taken here', this.ask.elsewhere), high); else this.more.append(high);
      this.sweep({ split: 1, over: 1, lamp: 0 }, 350);
    } else if (d === 'slide') {
      this.words();
      if (!this.ask.shot.pose) this.more.append(word('Line it up again', () => this.does('line')));
      this.go.textContent = this.ask.own ? 'Put in your own photo' : 'Step in';
      this.go.onclick = this.ask.own ?? (() => void this.enter());
      this.go.disabled = !this.app && !this.ask.own;
    }
    this.lay();
    this.draw();
  }
  private says(text: string): void { if (this.line.textContent !== text) this.line.textContent = text; }
  private held(): string { return ['', 'Good. Now pull a second corner, far from the first.', 'One more, near by if you can, and it knows where you stood.'][this.pins.length] ?? 'Pull at whatever is still off. When the lines meet, it fits.'; }
  /** What the strip says while one slides: whether this is only paper, or the copy. */
  private words(): void {
    if (this.doing !== 'slide') return;
    this.tags[1].textContent = this.app ? (this.ask.finished() ? 'The place' : 'Rough copy') : 'Paper';
    this.head.textContent = this.app ? 'There it is' : this.ask.name() || 'Only paper so far';
    this.says(this.app ? (this.ask.own ? 'The same view in 3D. Now try one of yours.' : this.ask.finished() ? 'The same view in 3D. Step in and walk around.' : `The same view as a 3D copy, made from maps just now${this.newer ? ', with houses that are newer than your photo' : ''}. ${this.loose && !this.touched ? `You may have stood about ${this.loose} m from here.` : 'Step in and walk around.'}`) : `This is only paper. The real copy is coming${this.part ? `: ${this.part}` : ''}.`);
  }
  private part = '';
  /** How far along the copy is, 0 to 1, and what is being made just now. */
  along(v: number, part = ''): void {
    this.far = Math.max(this.far, v);
    this.bar.style.transform = `scaleX(${this.far.toFixed(4)})`;
    if (part) this.part = part;
    if (this.doing === 'slide' && !this.app) this.words();
    if (this.doing === 'wait') this.head.textContent = this.ask.name() || this.head.textContent;
  }

  // -------------------------------------------------------------- lining it up

  /** What one stands on there: the land, or the bridge over the water. */
  private ground(x: number, z: number): number { const y = this.span(x, z); return y === y ? y : this.land(x, z); }
  private streets: Marks | null = null;
  private bridged = false;
  private span: (x: number, z: number) => number = () => NaN;
  private land(x: number, z: number): number {
    for (const l of this.lands) {
      if (Math.max(Math.abs(x), Math.abs(z)) > l.half - 2 * l.cell) continue;
      const u = (x + l.half) / l.cell - 0.5, v = (z + l.half) / l.cell - 0.5, i = Math.floor(u), j = Math.floor(v), s = u - i, t = v - j, o = j * l.n + i;
      return (l.h[o] * (1 - s) + l.h[o + 1] * s) * (1 - t) + (l.h[o + l.n] * (1 - s) + l.h[o + l.n + 1] * s) * t;
    }
    return 0;
  }
  /** Whether the street or the bridge one stands on probably runs on over a drop here: the map's ground knows nothing of quays and decks. A slope one could walk down is none. */
  private deck(x: number, z: number, g = this.ground(x, z)): boolean { const far = Math.hypot(x, z), deep = this.ground(0, 0) - g; return far < 60 && deep > 3 && deep > far * 0.3; }
  /** What one stands on there, for eyes at that height. */
  private stands(x: number, z: number, y: number): number { const g = this.ground(x, z), top = this.ground(0, 0); return this.deck(x, z, g) && y - this.eye > (g + top) / 2 ? top : g; }
  /** The nearest spot that is in no house, or over its roof. */
  private outside(x: number, z: number): [number, number] {
    const b = this.houses;
    if (!b) return [x, z];
    const y = this.ground(x, z) + this.eye, near: number[] = [], inside = (i: number, px: number, pz: number): boolean => { let is = false; for (let e = b.start[i + 1], k = b.start[i], j = e - 1; k < e; j = k++) { const ax = b.ring[2 * k], az = b.ring[2 * k + 1], bx = b.ring[2 * j], bz = b.ring[2 * j + 1]; if (az > pz !== bz > pz && px < ((bx - ax) * (pz - az)) / (bz - az) + ax) is = !is; } return is; };
    for (let i = 0; i + 1 < b.start.length; i++) { if (b.roof[i] < y) continue; let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity; for (let k = b.start[i]; k < b.start[i + 1]; k++) { const a = b.ring[2 * k], c = b.ring[2 * k + 1]; x0 = Math.min(x0, a); x1 = Math.max(x1, a); z0 = Math.min(z0, c); z1 = Math.max(z1, c); } if (x0 < x + 80 && x1 > x - 80 && z0 < z + 80 && z1 > z - 80) near.push(i); }
    const open = (px: number, pz: number): boolean => !near.some((i) => inside(i, px, pz));
    if (open(x, z)) return [x, z];
    for (let r = 1; r < 78; r++) for (let k = 0; k < 24; k++) { const s = Math.sin((k * Math.PI) / 12), c = Math.cos((k * Math.PI) / 12); if (open(x + r * s, z + r * c)) return open(x + (r + 2) * s, z + (r + 2) * c) ? [x + (r + 2) * s, z + (r + 2) * c] : [x + r * s, z + r * c]; }
    return [x, z];
  }
  /** Out of a window, or off a roof: over the highest house close by. */
  private climb(): void {
    const b = this.houses, { x, z } = this.camera;
    let top = this.ground(x, z) + 12;
    if (b) for (let i = 0; i + 1 < b.start.length; i++) for (let k = b.start[i]; k < b.start[i + 1]; k++) if (Math.hypot(b.ring[2 * k] - x, b.ring[2 * k + 1] - z) < 40) { top = Math.max(top, b.roof[i]); break; }
    this.quiet();
    this.remember();
    this.free = true;
    this.pins = [];
    this.trust = { ...this.trust, height: 25, ground: 25 };
    this.camera = { ...this.camera, y: top + 1.5 };
    this.first = { ...this.camera };
    this.does('line');
  }
  private free = true;
  /** Keep the way back, once for every pull. */
  private remember(): void {
    if (!this.free) return;
    this.free = false;
    this.back.push({ camera: this.camera, pins: this.pins });
    if (this.back.length > 60) this.back.shift();
  }
  private undo(): void { const b = this.back.pop(); if (b) { this.camera = b.camera; this.pins = b.pins; } this.does('line'); }
  private over(): void { this.back = []; this.pins = []; this.camera = { ...this.first }; this.does('line'); }
  /** Whoever stands elsewhere now still sees what is pinned where it was pinned. */
  private hold(): void { if (this.pins.length) this.camera = solve(this.camera, this.camera, this.pins, { ...this.trust, ground: 0.02, yaw: 60 }, (x, z) => this.stands(x, z, this.camera.y)); }

  private hands(c: HTMLCanvasElement): void {
    const down = new Map<number, { x: number; y: number }>();
    let pull: { p: [number, number, number] | null; dx: number; dy: number; from: Camera; x: number; y: number; moved: boolean } | null = null, two: { gap: number; turn: number; from: Camera } | null = null;
    const { signal } = this.stop;
    c.addEventListener('pointerdown', (e) => {
      if (e.button) return;
      c.setPointerCapture(e.pointerId);
      down.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (this.doing === 'slide') return this.slid((e.clientX - this.rect.x) / this.rect.w, true);
      if (this.doing !== 'line') return;
      this.quiet();
      if (down.size === 2) { const [a, b] = [...down.values()]; pull = null; this.free = true; this.remember(); two = { gap: Math.hypot(a.x - b.x, a.y - b.y), turn: Math.atan2(b.y - a.y, b.x - a.x), from: this.camera }; return; }
      const got = this.corner(e.clientX, e.clientY, e.pointerType === 'mouse' ? 18 : 30) ?? this.under(e.clientX, e.clientY);
      pull = { p: got?.p ?? null, dx: got ? got.x - e.clientX : 0, dy: got ? got.y - e.clientY : 0, from: this.camera, x: e.clientX, y: e.clientY, moved: false };
      this.root.setAttribute('data-held', '');
    }, { signal });
    c.addEventListener('pointermove', (e) => {
      const d = down.get(e.pointerId);
      if (d) { d.x = e.clientX; d.y = e.clientY; }
      if (this.doing === 'slide') { if (d) this.slid((e.clientX - this.rect.x) / this.rect.w, true); return; }
      if (this.doing !== 'line') return;
      if (two && down.size === 2) {
        const [a, b] = [...down.values()], k = Math.hypot(a.x - b.x, a.y - b.y) / two.gap, t = Math.atan2(b.y - a.y, b.x - a.x) - two.turn;
        this.pins = [];
        this.camera = { ...two.from, vfov: this.lens(two.from.vfov, k), roll: clamp(two.from.roll - Math.atan2(Math.sin(t), Math.cos(t)) / D, -40, 40) };
        return this.draw();
      }
      if (!pull) { if (e.pointerType === 'mouse') { const q = this.corner(e.clientX, e.clientY, 18); this.ring = q ? [q.x, q.y] : null; this.root.toggleAttribute('data-corner', !!q); this.draw(); } return; }
      if (!pull.moved && Math.hypot(e.clientX - pull.x, e.clientY - pull.y) < 3) return;
      if (!pull.moved) { pull.moved = true; this.free = true; this.remember(); }
      const x = e.clientX + pull.dx, y = e.clientY + pull.dy, r = this.rect;
      if (pull.p) {
        const pin: Pin = { p: pull.p, u: (x - r.x - r.w / 2) / r.h, v: (y - r.y - r.h / 2) / r.h }, others = this.pins.filter((q) => q !== this.pulled && Math.hypot(q.p[0] - pin.p[0], q.p[1] - pin.p[1], q.p[2] - pin.p[2]) > 0.05);
        this.pulled = pin;
        this.pins = [...others, pin];
        this.camera = solve(this.camera, this.first, this.pins, this.trust, (a, b) => this.stands(a, b, this.first.y));
        this.ring = [x, y];
      } else { // the sky, or nothing that could be held: the view turns with the hand
        const a = way(pull.from, r, pull.x, pull.y), b = way(pull.from, r, e.clientX, e.clientY), yaw = (d: number[]) => Math.atan2(d[0], -d[2]) / D, up = (d: number[]) => Math.asin(d[1]) / D;
        this.pins = [];
        this.camera = { ...pull.from, yaw: pull.from.yaw + yaw(a) - yaw(b), pitch: clamp(pull.from.pitch + up(a) - up(b), -89, 89) };
      }
      this.draw();
    }, { signal });
    for (const k of ['pointerup', 'pointercancel'] as const) c.addEventListener(k, (e) => {
      down.delete(e.pointerId);
      if (down.size) return;
      const was = pull?.moved || two;
      pull = two = null;
      this.pulled = null;
      this.free = true;
      this.ring = null;
      this.root.removeAttribute('data-held');
      if (was && !this.faced) { this.faced = true; this.first = { ...this.first, yaw: this.camera.yaw, pitch: this.camera.pitch }; }
      if (this.doing === 'line' && was) this.does('line');
    }, { signal });
    c.addEventListener('wheel', (e) => {
      e.preventDefault();
      if (this.doing !== 'line') return;
      this.quiet();
      this.remember();
      this.pins = [];
      this.camera = { ...this.camera, vfov: this.lens(this.camera.vfov, Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -60, 60) * (e.ctrlKey ? 0.006 : 0.0015))) };
      this.draw();
      clearTimeout(this.rest);
      this.rest = window.setTimeout(() => { this.free = true; if (this.doing === 'line') this.does('line'); }, 400);
    }, { passive: false, signal });
  }
  private rest = 0;
  private pulled: Pin | null = null;
  private lens(vfov: number, by: number): number { return clamp(angle(focal(vfov, 1) * by, 1), 4, 130); }

  /** The corner of a house nearest to a spot of the window that one could mean: none that stands behind another. */
  private corner(px: number, py: number, reach: number): { p: [number, number, number]; x: number; y: number } | null {
    const P = this.houses?.position, { camera: c, rect: r, sheet } = this;
    if (!P || !sheet || !this.within(px, py)) return null;
    const A = axes(c), f = focal(c.vfov, r.h), X = r.x + r.w / 2, Y = r.y + r.h / 2, best: { d: number; i: number; x: number; y: number; w: number }[] = [];
    // (feet of houses are in the ground, and stand behind cars and hedges: only roofs, the odd ones)
    for (let i = 3; i < P.length; i += 6) {
      const x = P[i] - c.x, y = P[i + 1] - c.y, z = P[i + 2] - c.z, w = A[6] * x + A[7] * y + A[8] * z;
      if (w < 1.5 || w > 1200) continue;
      const sx = X + ((A[0] * x + A[1] * y + A[2] * z) * f) / w;
      if (Math.abs(sx - px) > reach) continue;
      const sy = Y - ((A[3] * x + A[4] * y + A[5] * z) * f) / w, d = Math.hypot(sx - px, sy - py);
      if (d < reach) best.push({ d: d + w * 0.004, i, x: sx, y: sy, w });
    }
    best.sort((a, b) => a.d - b.d);
    for (const b of best.slice(0, 5)) {
      // (in one of the four spots round it the house itself is seen, or what lies behind it)
      const seen_ = [[-2, 2], [2, 2], [0, 3], [0, -3]].some(([a, q]) => { const m = sheet.depth(b.x + a, b.y + q); return m > b.w * 0.97 - 0.4 && m < b.w * 1.05 + 1.5; });
      if (seen_) return { p: [P[b.i], P[b.i + 1], P[b.i + 2]], x: b.x, y: b.y };
    }
    return null;
  }
  /** What is seen in a spot of the window, or on the edge of the sky a little below it. */
  private under(px: number, py: number): { p: [number, number, number]; x: number; y: number } | null {
    const { sheet, camera: c, rect: r } = this;
    if (!sheet || !this.within(px, py)) return null;
    for (let k = 0; k <= 14; k += 2) {
      const d = sheet.depth(px, py + k);
      if (!Number.isFinite(d) || d < 0.5) continue;
      const v = way(c, r, px, py + k), A = axes(c), s = d / (v[0] * A[6] + v[1] * A[7] + v[2] * A[8]);
      return { p: [c.x + v[0] * s, c.y + v[1] * s, c.z + v[2] * s], x: px, y: py + k };
    }
    return null;
  }
  private within(x: number, y: number): boolean { const r = this.rect; return x > r.x - 40 && y > r.y - 40 && x < r.x + r.w + 40 && y < r.y + r.h + 40; }

  private key(e: KeyboardEvent): void {
    const on = document.activeElement;
    if (e.defaultPrevented || e.metaKey || e.altKey || this.doing !== 'line' || (on && on !== document.body && on !== this.sheet?.canvas && on !== this.head)) return;
    if (e.ctrlKey) { if (e.key === 'z') { e.preventDefault(); this.undo(); } return; }
    const c = this.camera, k = e.shiftKey ? 8 : 1, a = c.yaw * D, step = (f: number, s: number): Camera => { const x = c.x + (Math.sin(a) * f + Math.cos(a) * s) * 0.25 * k, z = c.z + (-Math.cos(a) * f + Math.sin(a) * s) * 0.25 * k; return { ...c, x, z, y: this.ground(x, z) + c.y - this.ground(c.x, c.z) }; };
    const to: Camera | null = ({
      ArrowLeft: () => ({ ...c, yaw: c.yaw - 0.15 * k }), ArrowRight: () => ({ ...c, yaw: c.yaw + 0.15 * k }), ArrowUp: () => ({ ...c, pitch: clamp(c.pitch + 0.15 * k, -89, 89) }), ArrowDown: () => ({ ...c, pitch: clamp(c.pitch - 0.15 * k, -89, 89) }),
      w: () => step(1, 0), s: () => step(-1, 0), d: () => step(0, 1), a: () => step(0, -1), e: () => ({ ...c, y: c.y + 0.1 * k }), q: () => ({ ...c, y: c.y - 0.1 * k }),
      '+': () => ({ ...c, vfov: this.lens(c.vfov, 1.01 ** k) }), '=': () => ({ ...c, vfov: this.lens(c.vfov, 1.01) }), '-': () => ({ ...c, vfov: this.lens(c.vfov, 0.99) }), ',': () => ({ ...c, roll: c.roll - 0.15 * k }), '.': () => ({ ...c, roll: c.roll + 0.15 * k }),
    } as Record<string, () => Camera>)[e.key.length === 1 ? e.key.toLowerCase() : e.key]?.() ?? null;
    if (!to) return;
    e.preventDefault();
    this.quiet();
    this.free = !e.repeat && this.free;
    this.remember();
    this.free = true;
    if (e.repeat) this.back.pop();
    this.pins = [];
    this.camera = to;
    this.draw();
  }

  /** So many meters one may have stood from the camera that was found, though the view fits: where everything in a photo is far away, a few steps hardly show.
   *  0 where the spot is told well enough. */
  private loose = 0;
  /** How many cameras are left to be shown where it isn't sure of one; 0 once somebody has taken over. */
  private maybe = 0;
  /** A camera was found: the view goes there, unless a hand has been at it since. */
  private async found(c: Camera, sure: 'yes' | 'maybe' | 'no'): Promise<void> {
    if (sure === 'yes' && !this.placed) { const [lat, lon] = new Frame(this.ask.spot.lat, this.ask.spot.lon).spot(c.x, c.z); if (!vouched(this.hint, { lat, lon })) sure = 'maybe'; }
    if (this.touched || this.stop.signal.aborted || (this.doing !== 'line' && this.doing !== 'wait')) return;
    this.maybe = sure === 'maybe' ? 1 + this.others.length : 0;
    if (sure !== 'no') this.faced = true;
    await this.glide(c);
    if (this.touched || this.stop.signal.aborted) return;
    if (sure !== 'no') this.settle();
    if (sure === 'yes') { this.does('line'); this.head.textContent = this.loose ? 'The view fits' : 'Found it'; this.says('The lines lie on your photo.'); await wait(calm ? 0 : 900); if (!this.touched && this.doing === 'line') this.fits(); } else this.does('line');
  }
  /** What was found counts as known, and corners pulled from now on change it only a little. */
  private settle(): void {
    this.first = { ...this.camera };
    this.trust = { ...this.trust, ground: 4, yaw: 8, pitch: 4, lens: Math.min(this.trust.lens, 0.08) };
  }
  private next(): void {
    this.others.push(this.camera);
    void this.glide(this.others.shift()!, true).then(() => this.settle());
  }
  private gliding = 0;
  private async glide(c: Camera, asked = false): Promise<void> {
    const n = ++this.gliding, from = this.camera, turn = ((((c.yaw - from.yaw + 180) % 360) + 360) % 360) - 180, ln = Math.log(focal(from.vfov, 1)), lm = Math.log(focal(c.vfov, 1)), m = (a: number, b: number, t: number) => a + (b - a) * t;
    await this.play(calm ? 1 : 1100, (t) => { if (n === this.gliding && (asked || !this.touched)) this.camera = { x: m(from.x, c.x, t), y: m(from.y, c.y, t), z: m(from.z, c.z, t), yaw: from.yaw + turn * t, pitch: m(from.pitch, c.pitch, t), roll: m(from.roll, c.roll, t), vfov: angle(Math.exp(m(ln, lm, t)), 1) }; });
  }
  private touched = false;
  /** which way the photo looks is known, if only roughly */
  private faced = false;
  private quiet(): void { this.touched = true; this.maybe = 0; this.gliding++; this.hand.abort(); }

  // -------------------------------------------------------------- the slider

  private fits(): void {
    if (this.seeking === 'now') { this.gliding++; this.hand.abort(); }
    this.lined = true;
    this.clear();
    this.does('slide');
    this.range.focus({ preventScroll: true });
    this.sweep({ split: 0.5, over: 0, lamp: 1 }, 1100);
  }
  private slid(v: number, hand = false): void {
    this.moving++;
    this.look.split = clamp(v, 0, 1);
    this.look.lamp = 1; this.look.over = 0;
    if (hand) this.range.value = String(Math.round(this.look.split * 100));
    this.draw();
  }
  private moving = 0;
  private sweep(to: Partial<Reveal['look']>, ms: number): void {
    const from = { ...this.look }, n = ++this.moving;
    void this.play(calm ? 1 : ms, (t) => { if (n === this.moving) { for (const k of Object.keys(to) as (keyof Look & keyof Reveal['look'])[]) this.look[k] = from[k] + (to[k]! - from[k]) * t; this.range.value = String(Math.round(this.look.split * 100)); } });
  }
  private play(ms: number, f: (t: number) => void): Promise<void> {
    return new Promise((done) => {
      const t0 = performance.now(), step = (now: number): void => {
        if (this.stop.signal.aborted) return done();
        const t = clamp((now - t0) / ms, 0, 1);
        f(ease(t));
        this.paint();
        if (t < 1) requestAnimationFrame(step); else done();
      };
      requestAnimationFrame(step);
    });
  }

  // -------------------------------------------------------------- the copy comes

  /** The copy stands behind the glass, hidden still: it takes the paper's place in the very same view. Done when the visitor has stepped in. */
  async meet({ app, uncover }: Meeting): Promise<void> {
    this.app = app;
    this.place(app);
    this.exactly();
    this.clear();
    this.follow();
    if (!this.sheet) { uncover(); return this.end(); } // (nothing to draw a photo with)
    const done = new Promise<void>((f) => { this.stepIn = f; this.stop.signal.addEventListener('abort', () => f(), { once: true }); });
    await new Promise(requestAnimationFrame);
    uncover();
    document.body.dataset.reveal = 'copy';
    if (this.seeking === 'done') cool();
    if (this.doing === 'wait') this.begin();
    this.along(1);
    this.sweep({ paper: 0 }, 900);
    if (this.doing === 'slide') this.does('slide');
    return done;
  }
  /** Whether the spot itself is known well, though the lines may not lie on the photo yet: read off a map, by an AI that named the very corner. */
  private get sited(): boolean { const on = this.hint?.spots[Math.max(0, this.guess)], said = this.ask.shot.guesses?.[0]; return this.hint?.by === 'lines' && !this.guess && !!on && !!said && said.radius <= 0.03; }
  /** Nothing stands before the lens that wasn't there: no traffic, and of a rough copy's trees those go that hide what the photo shows. (A finished place has its trees from people who looked.) */
  private clear(): void {
    if (!this.app || !this.image) return;
    const c = this.there(this.camera);
    this.app.street?.photographed(c.x, c.z);
    if (!this.app.trees || this.ask.finished() || !(this.lined || this.sited)) return;
    const n = prune(this.app.trees, this.image, c);
    if (n) console.debug('trees:', n, 'that the photo does not have');
  }
  /** Where the camera is known beforehand. */
  private exactly(): void {
    const p = this.ask.shot.pose;
    if (!p || this.touched) return;
    const [x, y, z] = p.position, { off } = this;
    this.camera = { x: x - off[0], y: y - off[1], z: z - off[2], yaw: p.yaw, pitch: p.pitch, roll: p.roll ?? 0, vfov: p.vfov };
    this.first = { ...this.camera };
  }
  private place(app: App): void { const { lat, lon } = this.ask.spot, { x, z } = where(app, lat, lon); this.off = [x, this.level(app, x, z), z]; }
  /** The copy is there, but not all that is seen of it: it is turned to the photo's view, as far as that is known, so that this is what comes first. */
  face(app: App): void {
    if (!this.sheet || !app.show) return;
    this.place(app);
    this.exactly();
    app.show.rig.set(posed(this.there(this.camera, app), this.rect, innerWidth, innerHeight), 'stand');
  }
  /** How much higher the copy's ground lies than the paper's. At the spot itself, unless the two disagree there: a copy digs its rivers out, and a photo from a
   *  bridge would open from the river's bed. Land lies the same in both, so most of what is round about tells it, also at a shore. */
  private level(app: App, x: number, z: number): number {
    const here = app.terrain.height(x, z) - this.land(0, 0), all: number[] = [];
    for (let i = -200; i <= 200; i += 25) for (let j = -200; j <= 200; j += 25) all.push(app.terrain.height(x + i, z + j) - this.land(i, j));
    all.sort((a, b) => a - b);
    const at = (k: number): number => all[Math.floor(all.length * k)];
    return here < at(0.7) - 1.5 && at(0.85) - at(0.6) < 1 ? at(0.7) : here;
  }
  /** What the copy calls the spot of a camera on the paper. */
  private there(c: Camera, app = this.app): Camera {
    const x = c.x + this.off[0], z = c.z + this.off[2], span = this.span(c.x, c.z), up = c.y - span;
    // (a bridge lies a little higher or lower in the copy, and one stands on it, not in it)
    const y = c.y + this.off[1], deck = up > 0 && up < 4 ? deckAt(app?.doc.decks, x, z, y - up) : NaN;
    if (Math.abs(deck - (y - up)) < 5) return { ...c, x, y: deck + up, z };
    // (nor under the copy's ground, where that lies higher than the paper's, nor under water: a beach between the tides is the sea's on most maps. Brittany)
    const land = app?.terrain.height(x, z) ?? NaN, floor = land + (app?.water?.deep(x, z, land) ?? 0);
    return { ...c, x, y: up > 0 && y < floor + Math.min(up, 1.2) ? floor + up : y, z };
  }
  /** The copy is seen from where the photo is. */
  private follow(): void { this.app?.show?.rig.set(posed(this.there(this.camera), this.rect, innerWidth, innerHeight), 'stand'); }
  private async enter(): Promise<void> {
    const app = this.app, show = app?.show;
    if (!app || !show) return;
    this.does('in');
    const { x, y, z, yaw, pitch } = this.there(this.camera), w = posed(this.camera, this.rect, innerWidth, innerHeight);
    this.moving++;
    const from = { ...this.look };
    const gone = this.play(calm ? 1 : 1100, (t) => { this.look.split = from.split * (1 - t); this.look.lamp = 1 - t; this.look.photo = from.photo; });
    // the picture opens to the whole window, as far as eyes take it in
    void show.rig.fly({ position: [x, y, z], yaw, pitch: pitch * 0.6, roll: 0, vfov: clamp(Math.max(w.vfov, 50), 40, 75) }, 'walk', calm ? 0.05 : 1.6);
    await gone;
    if (this.stop.signal.aborted) return;
    this.stepIn();
    this.end();
  }

  // -------------------------------------------------------------- drawing

  private lay(): void {
    const foot = this.foot.offsetHeight || 100, w = innerWidth, h = innerHeight;
    document.body.style.setProperty('--foot', `${foot}px`);
    this.rect = laid(this.aspect, w, h, foot + (Math.min(w, h) < 600 ? 10 : 22));
    const r = this.rect, free = w - (this.plan.root.offsetWidth || Math.max(150, Math.min(220, w * 0.15))) - 28;
    // (beside the small plan, not under it)
    if (w > 760 && r.x + r.w > free) { const k = Math.min(1, (free - 24) / r.w); r.y += (r.h * (1 - k)) / 2; r.w *= k; r.h *= k; r.x = free - r.w; }
    // (on a phone below it, as far as there is room above the makers of the map)
    else if (w <= 760) r.y = Math.max(r.y, Math.min(this.plan.root.offsetTop + this.plan.root.offsetHeight + 8, h - foot - 36 - r.h));
    if (this.print) {
      // on the plan it lies in the corner, out of the way of the map
      const small = this.doing === 'spot' || this.doing === 'wait', k = small ? Math.min(1, (Math.min(w, h) < 600 ? 120 : 250) / Math.max(r.w, r.h)) : 1, up = Math.min(w, h) < 600 ? 66 : 80;
      Object.assign(this.print.style, { width: `${r.w + 12}px`, height: `${r.h + 12}px`, transform: small ? `translate(14px, ${up}px) scale(${k})` : `translate(${r.x - 6}px, ${r.y - 6}px)` });
    }
    Object.assign(this.range.style, { left: `${r.x}px`, top: `${r.y}px`, width: `${r.w}px`, height: `${r.h}px` });
    this.tags[0].style.transform = `translate(${r.x}px, ${r.y + r.h}px) translateY(-100%)`;
    // (and above the makers of the map, where those stand over the photo's corner)
    const maps = document.querySelector('.maps')?.getBoundingClientRect(), low = maps?.width && maps.left < r.x + r.w && maps.top < r.y + r.h ? maps.top : r.y + r.h;
    this.tags[1].style.transform = `translate(${r.x + r.w}px, ${low}px) translate(-100%, -100%)`;
    this.sheet?.size(w, h);
    this.draw();
  }
  /** Drawn once a frame at the most, however often it is asked for. */
  private draw(): void { this.asked ||= requestAnimationFrame(() => { this.asked = 0; this.paint(); }); }
  private paint(): void {
    if (this.stop.signal.aborted) return;
    const { camera: c, rect: r, look } = this;
    // (the sun shines on the paper where it stands for itself; over the photo it is a drawing of lines)
    if (this.sheet) this.sheet.sun = this.doing === 'slide' || this.doing === 'in';
    if (this.sheet?.there) this.sheet.draw({ camera: c, rect: r, ...look, ring: this.doing === 'line' ? this.ring : null });
    this.tags[0].style.opacity = look.split < 0.12 ? '0' : '';
    this.tags[1].style.opacity = look.split > 0.88 ? '0' : '';
    this.plan.show(c, Math.atan(Math.tan((c.vfov * D) / 2) * this.aspect) / D, !this.root.hasAttribute('data-held'));
    this.pinned.replaceChildren(...(this.doing === 'line' ? this.pins.filter((p) => p !== this.pulled).map((p) => { const [x, y] = seen(c, r, p.p); return el('button', { type: 'button', style: `transform:translate(${x.toFixed(1)}px,${y.toFixed(1)}px)`, 'aria-label': 'Take this pin out', title: 'Take this pin out', onclick: () => { this.remember(); this.free = true; this.pins = this.pins.filter((q) => q !== p); this.does('line'); } }); }) : []));
    if (this.app) this.follow();
  }

  /** The camera as it stands now, on the globe; and the bare layers, without a word over them: for whoever measures how well they lie on each other (tools/photo.mjs). */
  told(): object {
    const { x, y, z, yaw, pitch, roll, vfov } = this.camera, [lat, lon] = new Frame(this.ask.spot.lat, this.ask.spot.lon).spot(x, z);
    return { lat, lon, eye: y - this.ground(x, z), x, y, z, yaw: ((yaw % 360) + 360) % 360, pitch, roll, vfov };
  }
  bare(look: Look): { x: number; y: number; width: number; height: number } {
    this.moving++;
    this.root.setAttribute('data-bare', '');
    if (this.doing === 'line') this.does('slide');
    Object.assign(this.look, look);
    this.draw();
    const { x, y, w: width, h: height } = this.rect;
    return { x, y, width, height };
  }

  /** Where the photo was taken from and how it looked, once it is lined up: what a link or an agent's prompt can hold. */
  get pose(): Camera | null { return this.lined ? this.camera : null; }

  /** Back to the photo's own view, after one has walked about: where in the window the photo lies then. */
  again(): Rect | null {
    const rig = this.app?.show?.rig;
    if (!rig || !this.lined) return null;
    const r = laid(this.aspect, innerWidth, innerHeight, 0);
    void rig.fly(posed(this.there(this.camera), r, innerWidth, innerHeight), 'stand', calm ? 0.05 : 1.2);
    return r;
  }

  end(): void {
    if (this.stop.signal.aborted) return;
    this.stop.abort();
    if (this.cone) this.ask.globe.pin(false);
    cancelAnimationFrame(this.asked);
    this.sheet?.quit();
    this.sheet = null;
    // (the print in the corner still knows of this, for the way back to the photo's view)
    this.lands = [];
    this.parts = new Known();
    this.houses = null;
    this.image = null;
    cool();
    document.body.style.removeProperty('--foot');
    this.root.remove();
    delete document.body.dataset.reveal;
  }
}

/** A picture no larger than it has to be: a phone's forty-eight million points would take a fifth of a gigabyte on the card. */
function fitted(im: HTMLImageElement, most: number): HTMLImageElement | HTMLCanvasElement {
  const k = most / Math.max(im.naturalWidth, im.naturalHeight);
  if (k >= 1) return im;
  const c = el('canvas');
  c.width = Math.round(im.naturalWidth * k); c.height = Math.round(im.naturalHeight * k);
  c.getContext('2d')!.drawImage(im, 0, 0, c.width, c.height);
  return c;
}
