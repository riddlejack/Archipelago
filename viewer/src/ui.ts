// The page round the world: what this is, the photos, the light, the clock, and what is known and what is made up.
import type { PhotoDoc, ViewDoc, WorldDoc } from './load';
import { qualitySheet, type Tunable } from './quality-sheet';

const h = (html: string): HTMLElement => {
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  return t.content.firstElementChild as HTMLElement;
};
const ICON: Record<string, string> = {
  quality: '<path d="M4 7h9M17 7h3M4 12h3M11 12h9M4 17h7M15 17h5"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="12" r="2"/><circle cx="13" cy="17" r="2"/>',
  walk: '<path d="M13 4.5a1.5 1.5 0 1 0 0-.01M9 21l2.2-6L9 12.5l1.2-4.7 3 .6L15 11l3 1M7 12l1-3.4 2.2-.8M14 21l-1.4-4.6-1.4-1.4"/>',
  ride: '<circle cx="5.500" cy="16" r="3.700"/><circle cx="18.500" cy="16" r="3.700"/><path d="M5.500 16l4-7.500h6l3 7.500M9.500 8.500l3.200 7.500 3-7.500M8 6h3M15.500 8.500L14.600 5.500h2.700"/>',
  board: '<path d="M3 7.500l2-3h14l2 3zM5 7.500V17M10 7.500V17M14.500 7.500V17M19 7.500V17M4 13h10.500M4 17h16M7.500 17v2.500M16.500 17v2.500M12 4.500V3"/>',
  fly: '<path d="M2.500 9.500c3.600-2.600 7-1.600 9.500 3.500 2.500-5.100 5.900-6.100 9.500-3.500-3.900.200-6.700 2.300-9.500 7-2.800-4.700-5.600-6.800-9.500-7z"/>',
  unfold: '<path d="M3 20h18M5 20V9l6-3v14M14 20V5l5 2.500V20"/>',
  people: '<circle cx="9" cy="8" r="3"/><path d="M3.5 20c0-3.600 2.300-6 5.500-6s5.500 2.400 5.500 6M15.500 5.300a3 3 0 0 1 0 5.400M17 14.300c2.200.700 3.500 2.900 3.500 5.700"/>',
  names: '<path d="M4 6h16M4 12h10M4 18h7"/>',
  receipt: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
  link: '<path d="M10 14a4 4 0 0 0 6 .4l3-3a4 4 0 0 0-5.700-5.700l-1.300 1.300M14 10a4 4 0 0 0-6-.4l-3 3a4 4 0 0 0 5.700 5.700l1.300-1.300"/>',
  help: '<circle cx="12" cy="12" r="8.500"/><path d="M9.600 9.700a2.500 2.500 0 1 1 3.700 2.200c-.9.500-1.300 1-1.300 2M12 16.600v.100"/>',
  still: '<path d="M4 7h4l1.500-2h5L16 7h4v12H4z"/><circle cx="12" cy="13" r="3.500"/>',
  shutter: '<circle cx="12" cy="12" r="8.500"/><path d="M12 3.500l4 7M20 9.500h-8M18.500 17.500l-4-7M12 20.500l-4-7M4 14.500h8M5.500 6.500l4 7"/>',
  truth: '<path d="M2.500 12S6 5.500 12 5.500 21.500 12 21.500 12 18 18.500 12 18.500 2.500 12 2.500 12z"/><circle cx="12" cy="12" r="3"/>',
  pass: '<path d="M8 5.500v13l11-6.500z"/>',
  rain: '<path d="M7 14.500a4 4 0 0 1 .6-7.950 5 5 0 0 1 9.500 1.400A3.300 3.300 0 0 1 17 14.500M8.500 17l-1 3M12.500 17l-1 3M16.500 17l-1 3"/>',
  errand: '<path d="M4 9l8-4 8 4v8l-8 4-8-4zM4 9l8 4 8-4M12 13v8M8 7l8 4"/>',
  film: '<rect x="3" y="6" width="12" height="12" rx="2"/><path d="M15 11l6-3v8l-6-3z"/>',
  sound: '<path d="M4 9.500v5h3.500L12 18.500v-13L7.500 9.500zM15 9.200a4 4 0 0 1 0 5.600M17.600 6.600a7.700 7.700 0 0 1 0 10.800"/>',
  photo: '<rect x="4" y="5" width="16" height="14" rx="1.500"/><path d="M4 16l5-5 4 4 2-2 5 4"/>',
};
const icon = (n: string) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICON[n]}</svg>`;
const KNOWN = {
  surveyed: 'Measured there, by laser, satellite or survey.',
  mapped: 'Drawn by people who mapped it.',
  inferred: 'Worked out from what surrounds it.',
  invented: 'Made up to fill in. Do not trust it.',
} as const;

export interface Handlers {
  photo(d: PhotoDoc): void;
  view(v: ViewDoc): void;
  mode(m: 'walk' | 'air' | 'ride'): void;
  /** a thumb on the stick, to the right and ahead, -1 to 1 */
  thumb(x: number, y: number): void;
  /** the buttons up and down, while they are held: 1, -1 or 0 */
  rise(up: number): void;
  stick(on: boolean): void;
  people(on: boolean): void;
  unfold(on: boolean): void;
  names(on: boolean): void;
  hour(h: number): void;
  pass(on: boolean): void;
  rain(on: boolean): void;
  /** the weather of a day, "2020-12-17" or "now"; null for the world's own */
  date(day: string | null): void;
  asItWas(): void;
  link(): void;
  still(): void;
  truth(on: boolean): void;
  shutter(): void;
  film(): void;
  errand(): void;
  board(): void;
  sound(on: boolean): void;
}

export class Ui {
  readonly root = h('<div class="ui"></div>');
  readonly over = h('<div class="over"></div>');
  private readonly knob = h('<div class="knob" role="slider" aria-label="Slide between the photo and the place" aria-valuemin="0" aria-valuemax="100" tabindex="0"><i></i></div>');
  private readonly dock: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly clock: HTMLInputElement;
  private readonly time: HTMLElement;
  private readonly toast = h('<div class="toast" role="status"></div>');
  private readonly hint = h('<div class="hint"></div>');
  /** the three ways of getting about */
  private readonly ways = h('<div class="ways" role="group" aria-label="How to get around"></div>');
  private readonly stick = h('<div class="stick" aria-hidden="true"><i></i></div>');
  private readonly lift = h('<div class="lift"><button type="button" aria-label="Up"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 15l7-7 7 7"/></svg></button><button type="button" aria-label="Down"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 9l7 7 7-7"/></svg></button></div>');
  /** Whether the hand last seen here was a finger on glass. */
  touch = matchMedia('(pointer: coarse)').matches;
  private readonly speed = h('<div class="dash"><b></b><i></i><span></span></div>');
  private readonly sky = h(`<form class="sky" onsubmit="return false" aria-label="The real weather of any day"><b></b><p></p><div><input type="date" min="1940-01-10" aria-label="Day"><button type="button" class="now">Now</button><button type="button" class="own">As made</button></div></form>`);
  private readonly pick = this.sky.querySelector('input') as HTMLInputElement;
  readonly miles: boolean;
  private readonly sheet: HTMLElement;
  private readonly help: HTMLElement;
  /** the quality sheet, while it is open */
  private tune: HTMLElement | null = null;
  /** the good spots, and one panel for all else: the hour, the weather of a day, sound, pictures. Both open over the bar. */
  private readonly views = h('<div class="list views" role="group" aria-label="Views"></div>');
  private readonly tools = h('<div class="list tools" role="group" aria-label="More"></div>');
  private readonly lists = new Map<HTMLElement, HTMLButtonElement>();
  private readonly buttons = new Map<string, HTMLButtonElement>();
  private readonly spots = new Map<ViewDoc, HTMLElement>();
  private readonly card = h('<aside class="story" role="status"><b></b><p></p><small></small></aside>');
  private cardAt = 0;
  private sleep = 0;
  private toastAt = 0;

  constructor(readonly doc: WorldDoc, readonly on: Handlers, url: (f: string) => string, back: string | null = null) {
    document.body.append(this.over, this.root);
    for (const e of ['pointermove', 'pointerdown', 'focusin']) addEventListener(e, () => this.wake(), { passive: true });
    this.miles = /^(US|GB|LR|MM)$/i.test(doc.place.cc ?? '');
    const place = [doc.place.locality ?? doc.place.park ?? doc.place.county, doc.place.region, doc.place.country].filter((v, i, a) => v && a.indexOf(v) === i).join(', ');
    const head = h('<header><h1></h1><p></p></header>');
    head.querySelector('h1')!.textContent = doc.title ?? doc.place.locality ?? 'Somewhere real';
    head.querySelector('p')!.textContent = place === doc.title ? '' : place;
    if (back) { const a = h('<a class="back">All places</a>') as HTMLAnchorElement; a.href = back; head.append(a); }
    this.dock = h('<div class="dock"></div>');
    this.strip = h('<div class="strip"></div>');
    for (const d of doc.photos) {
      const b = h('<button class="thumb"><img alt=""><span></span></button>') as HTMLButtonElement;
      b.querySelector('img')!.src = url(d.thumb ?? d.file);
      b.setAttribute('aria-label', `Stand where ${d.title ?? 'this photo'} was taken`);
      b.addEventListener('click', () => on.photo(d));
      b.dataset.file = d.file;
      this.strip.append(b);
    }
    for (const v of doc.views ?? []) {
      const b = h('<button type="button" class="spot"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 12 5.5 3.5A12 12 0 0 1 18.5 3.5Z"/><circle cx="12" cy="15" r="3.2"/></svg><span></span></button>') as HTMLButtonElement, n = doc.photos.length + this.spots.size + 1;
      b.querySelector('svg')!.style.transform = `rotate(${v.yaw}deg)`;
      b.querySelector('span')!.textContent = v.name;
      if (n < 10) b.setAttribute('aria-keyshortcuts', String(n));
      b.addEventListener('click', () => { this.lay(null); on.view(v); });
      this.views.append(b);
      this.spots.set(v, b);
    }
    const day = h(`<label class="day"><output></output><input type="range" min="0" max="24" step="0.05" aria-label="Time of day"><button type="button" class="pass" title="Let the day pass" aria-label="Let the day pass" aria-pressed="false">${icon('pass')}</button><button type="button" class="was" title="The light when it was taken">as it was</button></label>`);
    this.clock = day.querySelector('input')!;
    this.time = day.querySelector('output')!;
    this.clock.addEventListener('input', () => on.hour(Number(this.clock.value)));
    day.querySelector('.was')!.addEventListener('click', (e) => { e.preventDefault(); on.asItWas(); });
    const pass = day.querySelector('.pass') as HTMLButtonElement;
    pass.addEventListener('click', (e) => { e.preventDefault(); on.pass(pass.getAttribute('aria-pressed') !== 'true'); });
    this.buttons.set('pass', pass);
    this.pick.max = new Date().toISOString().slice(0, 10);
    this.pick.addEventListener('change', () => { if (this.pick.value >= this.pick.min && this.pick.value <= this.pick.max) on.date(this.pick.value); });
    this.sky.querySelector('.now')!.addEventListener('click', () => on.date('now'));
    this.sky.querySelector('.own')!.addEventListener('click', () => on.date(null));
    const flip = (b: HTMLButtonElement) => { const v = b.getAttribute('aria-pressed') !== 'true'; b.setAttribute('aria-pressed', String(v)); return v; };
    const tool = this.tool.bind(this);
    this.tools.append(day, this.sky);
    tool('sound', 'Sound', 'M', (b) => on.sound(flip(b))).setAttribute('aria-pressed', 'false');
    tool('rain', 'Rain', 'K', (b) => on.rain(flip(b))).setAttribute('aria-pressed', 'false');
    tool('names', 'Names on buildings and peaks', 'N', (b) => on.names(flip(b))).setAttribute('aria-pressed', 'true');
    if (doc.trams?.tracks.some((t) => t.make === 'cable')) tool('board', 'Hop on a cable car', 'B', () => { this.lay(null); on.board(); });
    if (doc.photos.length) tool('photo', 'Keep the photo on the place', 'P', (b) => on.stick(flip(b))).setAttribute('aria-pressed', 'false');
    if (doc.photos.some((p) => p.people)) tool('people', 'The people in the photo', '', (b) => on.people(flip(b))).setAttribute('aria-pressed', 'true');
    if (doc.photos.some((p) => p.unfold)) tool('unfold', 'Stand up what the photo shows', 'U', (b) => on.unfold(flip(b))).setAttribute('aria-pressed', 'true');
    if (doc.photos.length) tool('truth', 'The photo without its edit', 'C', (b) => on.truth(flip(b))).setAttribute('aria-pressed', 'false');
    tool('errand', 'Deliver something by bicycle', 'E', () => { this.lay(null); on.errand(); });
    tool('still', 'Save a picture', '', () => { this.lay(null); on.still(); });
    if (typeof MediaRecorder !== 'undefined') tool('film', 'Film a short clip, or the ride', 'J', () => { this.lay(null); on.film(); });
    tool('shutter', 'Long exposure', 'L', () => { this.lay(null); on.shutter(); });
    tool('link', 'Copy a link to this exact view', '', () => { this.lay(null); on.link(); });
    tool('receipt', 'What is real here', '', () => { this.lay(null); this.help.removeAttribute('open'); this.sheet.toggleAttribute('open'); });
    tool('help', 'How to get around', '?', () => { this.lay(null); this.sheet.removeAttribute('open'); this.help.toggleAttribute('open'); });
    const open = (word: string, list: HTMLElement): HTMLButtonElement => {
      const b = h(`<button type="button" class="open" aria-expanded="false">${word}<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6"/></svg></button>`) as HTMLButtonElement;
      b.addEventListener('click', () => this.lay(list.hasAttribute('open') ? null : list));
      this.lists.set(list, b);
      return b;
    };
    const views = open('Views', this.views), more = open('More', this.tools);
    // a click beside a list puts it away; but the panel stays at the side, so that one can look about while the light changes
    addEventListener('pointerdown', (e) => { const t = e.target as Element; if (!t.closest?.('.list, .open, .quality') && !((this.tune || this.tools.hasAttribute('open')) && !this.touch && innerWidth > 1000)) this.lay(null); }, { capture: true });
    addEventListener('keydown', (e) => { if (e.key === 'Escape') { this.lay(null); this.help.removeAttribute('open'); this.sheet.removeAttribute('open'); } else if (e.key === '?') this.pressed('help'); });
    if (doc.photos.length) this.views.prepend(this.strip);
    this.dock.append(this.ways, ...(this.spots.size || doc.photos.length ? [views] : []), more);
    this.sheet = this.receipt();
    this.help = this.howTo();
    this.hands();
    this.root.append(head, this.dock, this.stick, this.lift, this.knob, this.speed, this.hint, this.toast, this.card, this.views, this.tools, this.help, this.sheet);
  }

  /** A line of the panel behind "More": what it does in words; the key that does it too is told to nobody but a reader of screens. `first`: before the
   *  other lines, under the hour and the day. */
  tool(k: string, label: string, key: string, f: (b: HTMLButtonElement) => void, first = false): HTMLButtonElement {
    const b = h(`<button type="button">${icon(k)}<span>${label}</span></button>`) as HTMLButtonElement;
    b.addEventListener('click', () => f(b));
    b.dataset.k = k;
    if (key) b.setAttribute('aria-keyshortcuts', key);
    this.buttons.set(k, b);
    if (first) this.sky.after(b); else this.tools.append(b);
    return b;
  }

  /** The line for how much is asked of the computer, and its sheet, which lies where the panel lay. */
  tunes(app: Tunable): void {
    this.tool('quality', 'Quality', '', () => {
      this.lay(null);
      this.help.removeAttribute('open'); this.sheet.removeAttribute('open');
      this.root.append((this.tune = qualitySheet(app, () => this.lay(null))));
    }, true);
  }

  /** The panel behind "More", for a key that means something in it. */
  open(): void { this.lay(this.tools.hasAttribute('open') ? null : this.tools); }

  /** Open one of the lists over the bar, and put the other away. */
  private lay(list: HTMLElement | null): void {
    this.tune?.remove(); this.tune = null;
    for (const [l, b] of this.lists) { l.toggleAttribute('open', l === list); b.setAttribute('aria-expanded', String(l === list)); }
    if (!list) return;
    if (list === this.tools && innerWidth > 1000) return void (list.style.left = ''); // (at the right, out of the picture's middle: style.css)
    const r = this.lists.get(list)!.getBoundingClientRect(), wide = list.offsetWidth;
    list.style.left = `${Math.max(8, Math.min(innerWidth - wide - 8, r.left + r.width / 2 - wide / 2))}px`;
  }

  /** How to get around, all of it, for whoever asks. */
  private howTo(): HTMLElement {
    const s = h(`<aside class="sheet help" aria-label="How to get around"><button type="button" class="shut" aria-label="Close">×</button><h2>How to get around</h2></aside>`);
    s.querySelector('button')!.addEventListener('click', () => s.removeAttribute('open'));
    const part = (kind: string, rows: [string, string][]): void => { const d = h(`<dl class="${kind}"></dl>`); for (const [a, b] of rows) d.append(h(`<dt>${a}</dt>`), h(`<dd>${b}</dd>`)); s.append(d); };
    part('hand', [['Look around', 'Drag'], ['Go on, or back', 'Scroll, with a wheel or two fingers'], ['Closer, or back and up', 'Pinch'], ['Walk, ride or fly', 'The switch below'], ['Go to a spot', 'Double-click it'], ['With keys', 'W A S D go, Space and Q up and down, Shift faster']]);
    part('thumb-ways', [['Look around', 'Drag'], ['Closer, or back and up', 'Pinch'], ['Go to a spot', 'Double-tap it'], ['Go on, or back', 'Push the stick'], ['Up and down', 'Tap Fly, then hold the arrows']]);
    return s;
  }

  private receipt(): HTMLElement {
    const d = this.doc, s = h('<aside class="sheet" aria-label="What is real here"><button type="button" class="shut" aria-label="Close">×</button><h2>What is real here</h2></aside>');
    s.querySelector('button')!.addEventListener('click', () => s.removeAttribute('open'));
    const best = d.photos[0]?.fit;
    if (best) {
      const p = h('<p class="fit"></p>');
      const off = best.median_px;
      p.textContent = best.confidence === 'low' || best.confidence === 'none'
        ? 'The photo is placed roughly. It has not been locked to the terrain.'
        : `The photo lines up to about ${off && off < 1 ? 'a pixel' : `${Math.round(off ?? 0)} pixels`} at ${best.at_px} across.`;
      s.append(p);
    }
    for (const how of Object.keys(KNOWN) as (keyof typeof KNOWN)[]) {
      const rows = d.receipt.filter((r) => r.how === how);
      if (!rows.length) continue;
      const g = h(`<section class="${how}"><h3>${how}</h3><p>${KNOWN[how]}</p><dl></dl></section>`), dl = g.querySelector('dl')!;
      for (const r of rows) {
        const dt = document.createElement('dt'), dd = document.createElement('dd');
        dt.textContent = r.part;
        dd.textContent = [r.source, r.detail].filter(Boolean).join('. ');
        dl.append(dt, dd);
      }
      s.append(g);
    }
    const c = h('<section class="credits"><h3>Credits</h3><ul></ul></section>'), ul = c.querySelector('ul')!;
    for (const k of [...d.credits, ...d.photos.filter((p) => p.credit).map((p) => ({ name: `Photo: ${p.credit}${p.licence ? `, ${p.licence}` : ''}`, url: p.url ?? '' }))]) {
      const li = document.createElement('li');
      if (/^https:\/\//.test(k.url)) { const a = document.createElement('a'); a.href = k.url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = k.name; li.append(a); } else li.textContent = k.name;
      ul.append(li);
    }
    s.append(c);
    return s;
  }

  /** What moves one: the three ways, and under a thumb the stick. */
  private hands(): void {
    const { on, ways, stick, lift, root } = this, nub = stick.firstElementChild as HTMLElement;
    let tapped = -1e9;
    for (const [m, word, sign, key] of [['walk', 'Walk', 'walk', 'F'], ['ride', 'Ride', 'ride', 'R'], ['air', 'Fly', 'fly', 'F']] as const) {
      const b = h(`<button type="button" data-way="${m === 'air' ? 'fly' : m}" aria-keyshortcuts="${key}" aria-pressed="false">${icon(sign)}<span>${word}</span></button>`) as HTMLButtonElement;
      // (a button that a mouse has pressed would keep the space bar to itself)
      b.addEventListener('click', (e) => { if (e.detail) b.blur(); if (performance.now() - tapped > 700) on.mode(m); });
      // (a second finger, beside the thumb on the stick, brings no click)
      b.addEventListener('pointerup', (e) => { const r = b.getBoundingClientRect(); if (e.pointerType !== 'touch' || e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) return; tapped = performance.now(); on.mode(m); });
      this.buttons.set(m, b);
      ways.append(b);
    }
    const tell = (): void => { root.toggleAttribute('data-touch', this.touch); };
    addEventListener('pointerdown', (e) => { if (this.touch !== (e.pointerType === 'touch')) { this.touch = e.pointerType === 'touch'; tell(); } }, { passive: true, capture: true });
    tell();
    let id = -1;
    const push = (e: PointerEvent): void => {
      const r = stick.getBoundingClientRect(), R = r.width * 0.36;
      let x = (e.clientX - r.left - r.width / 2) / R, y = (r.top + r.height / 2 - e.clientY) / R;
      const l = Math.max(1, Math.hypot(x, y));
      x /= l; y /= l;
      nub.style.translate = `${x * R}px ${-y * R}px`;
      const near = Math.hypot(x, y) < 0.12;
      on.thumb(near ? 0 : x, near ? 0 : y);
    };
    stick.addEventListener('pointerdown', (e) => { e.preventDefault(); if (id >= 0) return; id = e.pointerId; stick.setPointerCapture(id); push(e); });
    stick.addEventListener('pointermove', (e) => { if (e.pointerId === id) push(e); });
    for (const t of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) stick.addEventListener(t, (e) => { if ((e as PointerEvent).pointerId !== id) return; id = -1; nub.style.translate = ''; on.thumb(0, 0); });
    for (const [k, up] of [[0, 1], [1, -1]]) {
      const b = lift.children[k];
      b.addEventListener('pointerdown', (e) => { e.preventDefault(); b.setPointerCapture((e as PointerEvent).pointerId); on.rise(up); });
      for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => on.rise(0));
    }
    for (const e of [stick, lift]) e.addEventListener('contextmenu', (c) => c.preventDefault());
    // everything over the bar stands on it, however high it has grown on a narrow screen
    const stand = (): void => { const r = this.dock.getBoundingClientRect(); if (r.height) root.style.setProperty('--foot', `${Math.round(innerHeight - r.top)}px`); };
    new ResizeObserver(stand).observe(this.dock);
    addEventListener('resize', stand);
  }

  private way = '';
  mode(m: 'stand' | 'walk' | 'air' | 'ride'): void {
    if (m === 'stand') m = 'walk'; // (on one's feet, before a view)
    if (m === this.way) return;
    this.way = m;
    for (const k of ['walk', 'air', 'ride']) this.buttons.get(k)!.setAttribute('aria-pressed', String(m === k));
    this.root.toggleAttribute('data-riding', m === 'ride');
    this.root.toggleAttribute('data-flying', m === 'air');
    if (m !== 'air') this.on.rise(0);
    this.wake();
  }

  pressed(k: string): boolean {
    const b = this.buttons.get(k);
    b?.click();
    return b?.getAttribute('aria-pressed') === 'true';
  }

  current(d: PhotoDoc | null, v: ViewDoc | null = null): void {
    for (const b of this.strip.children) (b as HTMLElement).toggleAttribute('data-on', (b as HTMLElement).dataset.file === d?.file && !!d);
    for (const [k, b] of this.spots) b.toggleAttribute('data-on', k === v);
  }

  hour(v: number, asItWas: boolean): void {
    this.clock.value = String(v);
    const m = Math.round(v * 60) % 1440;
    this.time.textContent = `${Math.floor(m / 60)}:${String(m % 60).padStart(2, '0')}`;
    this.tools.toggleAttribute('data-was', asItWas);
  }

  /** The day it is there, "2020-12-17", and the weather that was recorded for the hour; null while the world shows the hour it was made for. */
  weather(day: string, w: { sky: string; degrees: string; wind: string } | null): void {
    const said = new Date(`${day}T12:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' }), [head, line] = this.sky.children;
    if (document.activeElement !== this.pick) this.pick.value = day;
    head.textContent = w ? `${w.sky}, ${w.degrees}` : 'The day it was made for';
    line.textContent = w ? `${said}. Wind ${w.wind}, as recorded.` : `${said}. Pick any day since 1940 for its real weather.`;
  }
  /** While the record is fetched. */
  reading(on: boolean): void { this.sky.toggleAttribute('data-busy', on); }

  /** In the saddle the bar goes away until a hand moves: the phone sits just behind it. */
  private wake(): void {
    this.root.setAttribute('data-awake', '');
    clearTimeout(this.sleep);
    this.sleep = window.setTimeout(() => this.root.removeAttribute('data-awake'), 3500);
  }

  passing(on: boolean): void { this.buttons.get('pass')!.setAttribute('aria-pressed', String(on)); }

  /** How fast it goes, and along which street; null when nobody rides. */
  dash(v: number | null, street: string | null = null): void {
    this.speed.toggleAttribute('data-on', v !== null);
    if (v === null) return;
    const n = String(Math.round(Math.abs(v) * (this.miles ? 2.237 : 3.6))), [a, b, c] = this.speed.children as unknown as HTMLElement[];
    if (a.textContent !== n) a.textContent = n;
    if (!b.textContent) b.textContent = this.miles ? 'mph' : 'km/h';
    if (c.textContent !== (street ?? '')) c.textContent = street ?? '';
  }

  /** The lamp's handle, or none. */
  lamp(x: number | null): void {
    this.knob.toggleAttribute('data-on', x !== null);
    if (x !== null) { this.knob.style.left = `${x * 100}%`; this.knob.setAttribute('aria-valuenow', String(Math.round(x * 100))); }
  }

  get handle(): HTMLElement {
    return this.knob;
  }

  say(text: string, ms = 2600): void {
    this.toast.textContent = text;
    this.toast.setAttribute('data-on', '');
    clearTimeout(this.toastAt);
    this.toastAt = window.setTimeout(() => this.toast.removeAttribute('data-on'), ms);
  }

  /** What happened here, for as long as it takes to read. */
  story(title: string, text: string, count: string): void {
    const [a, b, c] = this.card.children as unknown as HTMLElement[];
    a.textContent = title; a.hidden = !title;
    b.textContent = text; c.textContent = count;
    this.card.setAttribute('data-on', '');
    clearTimeout(this.cardAt);
    this.cardAt = window.setTimeout(() => this.card.removeAttribute('data-on'), 5000 + text.length * 65);
  }

  tip(text: string | null): void {
    this.told = text;
    this.hinted();
  }
  /** How to get about, while nothing else is to be said. */
  coach(text: string | null): void {
    if (text === this.taught) return;
    this.taught = text;
    this.hinted();
  }
  private told: string | null = null;
  private taught: string | null = null;
  private hinted(): void {
    const text = this.told ?? this.taught;
    if (text) this.hint.textContent = text;
    this.hint.toggleAttribute('data-on', !!text);
  }

  show(on: boolean): void {
    document.body.toggleAttribute('data-ui', on);
  }
}
