// The dune passage in the room: the dune scene (lab/_sand-to-sea-cast.ts mountDuneScene) mounted in the dunes slot
// (_Dunes.astro), full screen under the rail.
//
// October 5 2026, after Jack's review. Scroll decides only where the scene is: it comes up with the page (its top edge
// feathered into the ground's sky tone), pins at the window's top by CSS for a short hold (sticky; the wheel always
// scrolls), then goes up with the page like anything else on it. Nothing dims or cross-fades. Everything in the scene
// runs on the scene's own clock, which runs while any of it is on screen and stops when it is not or the page is hidden.
//
// The scene is alive by itself (the blowing sand, Jack's figure walking). One click plants a thumper and plays the
// one sequence (the scene's own: a click during it is ignored); nothing follows the pointer and nothing is planted for
// the visitor, but for the ghost pointer's one thumper (October 28, 2026; at the foot of this file). The toy is armed
// only while the scene is whole in the window: from when the foot of DSC_5106 has left the window's top (the scene
// pinned with nothing over it) until the scene has gone up out of the window (November 6 2026, the proxy review: it
// pinned while the photograph still stood over its top 30 percent, so a thumper planted then sent the worm into the
// photograph's straight foot and it was cut flat; Jack, of the film, October 29: "we scroll so that the dunes and the
// click to plant the thumper section is actually full screen before we click to plant the thumper"). Until then a
// click plants nothing, the cursor is the page's, the ghost does not come and the prompt is not shown. The prompt
// (data-announce) is up from then until the first thumper, and leaves with the scene's foot (October 24;
// _Dunes.astro, the call).
// Clicks on the rail's empty ground under its last block are passed on to the scene (the rail lies over it); the
// rail's blocks are not the scene's. Where the
// window is short the scene's host is taller than the window, so the photograph's left crest stays under the rail's
// last line and the rail's words stand on sky; the worm comes up to the right of the rail (the scene's clearLeft).
// The rail's ink over the scene is computed from the photograph's pixels behind each block (_dunes-field.ts
// dunesRailInk, asked by _ground.ts).
//
// Quality tiers (components/room/governor.ts): the canvas at 2, 1.5, 1, 1, 1 pixels per CSS pixel at tiers 0 to 4;
// the toy never stops. Reduced motion: the same passage with the still scene (Jack standing, no toy). Phones (under
// 960 px): the still scene as a block.
// Debug: the scene's own (?seq=<s>&at=<u>,<v>, ?worm=, ?t=, ?jp=, ...), ?tier=0..4, ?dunes=off (the slot's ground
// alone), ?thumpercall=old (the prompt where it stood until October 16), ?thumpercall=sky (its run out with the scene's
// sky, as from October 16 to 24), ?secondthumper=wait (a second thumper only once the sand has healed), ?thumperhold=on (flung past, the prompt held for its reading time over whatever
// comes). window.__stsDunes has the state.
import { governor } from '../../../components/room/governor';
import { mountDuneScene, DUNE_WORDS, inkOn } from '../../lab/_sand-to-sea-cast';
import { LEAD, TAIL, PHOTO_AR, SKY_RGB, SKY_V, dunesFoot, lumOfLab, setDunesCardRange, setDunesRailInk, type DunesInk } from './_dunes-field';
import { ghost, glide, rest, openAt, CONTROLS, WORDS } from '../../../components/room/ghost';

const RENDITIONS = [1100, 2200, 4400].map((w) => ({ w, src: `/photos/sand-to-sea/dunes-5107-${w}.jpg` }));
const TIER_DPR = [2, 1.5, 1, 1, 1];

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const smooth = (x: number) => {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
};

const q = new URLSearchParams(location.search);
const room = document.querySelector<HTMLElement>('.room[data-room="sand-to-sea"]');
const slot = room?.querySelector<HTMLElement>('[data-sts-slot="dunes"]') ?? null;
const stage = slot?.querySelector<HTMLElement>('[data-sts-dunes-stage]') ?? null;
const host = slot?.querySelector<HTMLElement>('[data-sts-dunes-scene]') ?? null;

if (room && slot && stage && host && q.get('dunes') !== 'off') {
  const todo = slot.querySelector<HTMLElement>('[data-sts-dunes-do]')!;
  const credit = slot.querySelector<HTMLElement>('[data-sts-dunes-credit]')!;
  // the prompt's place (_Dunes.astro, the call): on the scene's sky from the moment the scene shows; ?thumpercall=old
  // puts it back in the words layer, where it stood under DSC_5106 until the photograph had gone
  const callOld = q.get('thumpercall') === 'old';
  if (callOld) slot.querySelector('.sts-dunes__words')?.prepend(todo);
  // its run: down the whole scene to where its foot feathers into the Atlas's ground; ?thumpercall=sky, out with the
  // scene's sky, as from October 16 (_Dunes.astro)
  const callSky = q.get('thumpercall') === 'sky';
  if (callSky) slot.dataset.callRun = 'sky';
  const railEl = room.querySelector<HTMLElement>('.rail');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const desk = window.innerWidth >= 960;
  const still = reduced || !desk;
  const pinnedLayout = desk;
  const gov = governor();

  // ---- the geometry (page px), read on layout changes only
  const G = { top: 0, bottom: 0, photoFoot: 0, vh: window.innerHeight, vw: window.innerWidth, left: 0, hostH: window.innerHeight, railBottom: 0, callM: 0, callTop: 0, featherTop: 0, featherH: 0, footH: 0 };
  /** the prompt's line (px: 20 px at 1.4, _Dunes.astro), and the sky it keeps under it over the crest (px) */
  const CALL_H = 28;
  const CALL_CLEAR = 20;
  /** the photograph's sky line (photo v of the first warm row, the crest's blown sand) by photo u, measured on
   *  dunes-5107-1100.jpg (October 16 2026); flat at 0.436 left of u 0.25 */
  const WARM: [number, number][] = [[0.25, 0.436], [0.3, 0.415], [0.35, 0.401], [0.4, 0.391], [0.45, 0.381], [0.5, 0.375]];
  const warmV = (u: number) => {
    if (u <= WARM[0][0]) return WARM[0][1];
    for (let i = 1; i < WARM.length; i++) if (u <= WARM[i][0]) { const [u0, v0] = WARM[i - 1], [u1, v1] = WARM[i]; return v0 + ((v1 - v0) * (u - u0)) / (u1 - u0); }
    return WARM[WARM.length - 1][1];
  };
  const measure = () => {
    const Y = window.scrollY;
    const r = slot.getBoundingClientRect();
    G.top = r.top + Y;
    G.bottom = r.bottom + Y;
    // the foot of the photograph or row over the scene's top (as coded DSC_5106, straight before the slot; the slot's top if none)
    const ph = slot.previousElementSibling;
    G.photoFoot = ph instanceof HTMLElement && ph.matches('.photo, .row, .row-wrap, .duo') ? ph.getBoundingClientRect().bottom + Y : G.top;
    G.vh = window.innerHeight;
    G.vw = document.documentElement.clientWidth;
    G.left = pinnedLayout ? r.left : 0;
    // the feathers (_Dunes.astro): the top one into the sky tone, on the page; the foot into the Atlas's ground, at
    // the stage's foot (it moves with the stage)
    const fe = slot.querySelector<HTMLElement>('.sts-dunes__feather')?.getBoundingClientRect();
    G.featherTop = fe ? fe.top + Y : 0;
    G.featherH = fe ? fe.height : 0;
    G.footH = slot.querySelector<HTMLElement>('.sts-dunes__foot')?.getBoundingClientRect().height ?? 0;
    if (pinnedLayout) slot.style.setProperty('--sts-dunes-left', `${G.left}px`);
    // the rail's last line over the scene: the foot of its last block of words
    let rb = 0;
    if (pinnedLayout && railEl) {
      const top = railEl.querySelector('.rail__inner')?.getBoundingClientRect().top ?? 0;
      for (const el of railEl.querySelectorAll<HTMLElement>('.rail__title, .rail__titles, .rail__instrument')) {
        if (!el.textContent?.trim()) continue;
        const lr = el.getBoundingClientRect();
        if (lr.height > 1) rb = Math.max(rb, lr.bottom - top);
      }
    }
    G.railBottom = rb;
    // the host: as tall as the window, or taller where the window is short, until the photograph's left crest
    // (SKY_V) lies under the rail's last line
    let hh = G.vh;
    if (pinnedLayout && rb > 0) {
      const crest = (h: number) => h / 2 + (SKY_V - 0.5) * Math.max(h, G.vw / PHOTO_AR);
      while (crest(hh) < rb + 8 && hh < G.vh * 1.5) hh += 4;
    }
    G.hostH = hh;
    slot.style.setProperty('--sts-dunes-host-h', pinnedLayout ? `${hh}px` : '100%');
    // the call's gap under DSC_5106's foot as the scene comes up: the gap it keeps from the window's top once pinned,
    // or less where the window is short, so that where it rides (the stage's |LEAD| screens down, then the gap) it
    // stays CALL_CLEAR above the crest's blown sand under its right end (the crest rises to the right); never under
    // 24 px, so that it does not sit under the photograph like a caption (at 1280 x 720 that leaves 12 px of sky)
    if (pinnedLayout && !callOld) {
      const callTop = clamp(0.055 * G.vh, 20, 66);
      const s = Math.max(G.vw / PHOTO_AR, hh);
      const right = G.left + 24 + Math.max(todo.offsetWidth, 180);
      const crest = hh / 2 + (warmV(0.5 + (right - G.vw / 2) / (s * PHOTO_AR)) - 0.5) * s;
      G.callM = clamp(crest - CALL_CLEAR - CALL_H - -LEAD * G.vh, 24, callTop);
      G.callTop = callTop;
      slot.style.setProperty('--sts-call-m', `${G.callM.toFixed(1)}px`);
    }
    const f = dunesFoot();
    if (f) slot.style.setProperty('--sts-dunes-foot', `oklab(${f[0].toFixed(4)} ${f[1].toFixed(4)} ${f[2].toFixed(4)})`);
    inkCache.clear();
  };

  // ---- the photograph's luminance, small (for the rail's ink)
  const LW = 440;
  const LH = Math.round(LW / PHOTO_AR);
  let lumTable: Float32Array | null = null;
  {
    const img = new Image();
    img.decoding = 'async';
    img.src = RENDITIONS[0].src;
    img
      .decode()
      .then(() => {
        const c = document.createElement('canvas');
        c.width = LW;
        c.height = LH;
        const x = c.getContext('2d', { willReadFrequently: true })!;
        x.drawImage(img, 0, 0, LW, LH);
        const d = x.getImageData(0, 0, LW, LH).data;
        const f = (v: number) => {
          const s = v / 255;
          return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        const t = new Float32Array(LW * LH);
        for (let i = 0; i < t.length; i++) t[i] = 0.2126 * f(d[i * 4]) + 0.7152 * f(d[i * 4 + 1]) + 0.0722 * f(d[i * 4 + 2]);
        lumTable = t;
        inkCache.clear();
      })
      .catch(() => {});
  }
  const SKY_LUM = 0.2126 * (SKY_RGB[0] / 255) ** 2.2 + 0.7152 * (SKY_RGB[1] / 255) ** 2.2 + 0.0722 * (SKY_RGB[2] / 255) ** 2.2;

  // ---- where the scene is at a scroll position
  /** the stage's top in the window (it comes up with the page, holds at the window's top, goes up with the page);
   *  op is always 1 (the scene no longer dims: kept for the ink's arithmetic) */
  const place = (y: number) => {
    if (!pinnedLayout) return { top: G.top - y, op: 1, pinned: false, p: 0 };
    const start = G.top + LEAD * G.vh;
    const end = G.bottom + tailPx - G.vh; // the track's foot less a window
    const top = y < start ? start - y : y > end ? end - y : 0;
    return { top, op: 1, pinned: y >= start - 0.5 && y <= end + 0.5, p: 0 };
  };
  /** the scene is whole in the window at this scroll position: nothing stands over its top (DSC_5106's foot is at or
   *  above the window's top), so the toy may act; a phone's still scene has no toy */
  const whole = (y: number) => !pinnedLayout || y >= G.photoFoot - 1;
  // (the track's tail past the slot's foot, px)
  let tailPx = TAIL * window.innerHeight;
  const readTail = () => {
    tailPx = TAIL * window.innerHeight;
  };

  // ---- the rail's ink over the scene
  const inkCache = new Map<string, DunesInk>();
  const BLACK_L = 0.0065;
  const railInk = (top: number, bottom: number, left: number, y: number): DunesInk => {
    if (!pinnedLayout) return null;
    const P = place(y);
    if (P.op < 0.02 || bottom <= P.top || top >= P.top + G.vh) return null;
    const key = `${Math.round(top)}|${Math.round(bottom)}|${Math.round(P.top / 4)}|${P.op.toFixed(2)}`;
    const hit = inkCache.get(key);
    if (hit !== undefined) return hit;
    let lo = Infinity;
    let hi = -Infinity;
    const groundL = lumOfLab(dunesFoot() ?? [0.87, 0.012, 0.045]);
    if (lumTable) {
      // the host is G.vw by G.hostH at the stage's top left; the photograph covers it
      const s = Math.max(G.vw / PHOTO_AR, G.hostH); // the photograph's shown height
      const w = s * PHOTO_AR;
      const right = Math.max(left + 40, G.left - 8);
      for (let yy = Math.max(top, P.top) - 2; yy <= Math.min(bottom, P.top + G.vh) + 2; yy += 2) {
        const v = 0.5 + (yy - P.top - G.hostH / 2) / s;
        const j = clamp(Math.round(v * LH), 0, LH - 1);
        for (let xx = left - 2; xx <= right; xx += 3) {
          const u = 0.5 + (xx - G.vw / 2) / w;
          const l = lumTable[j * LW + clamp(Math.round(u * LW), 0, LW - 1)];
          if (l < lo) lo = l;
          if (l > hi) hi = l;
        }
      }
    } else {
      lo = 0.55;
      hi = 0.8;
    }
    // the feather's veil of the sky tone over the scene's top, and the ground above the scene, are as light as its sky
    hi = Math.max(hi, SKY_LUM);
    // dimming: the ground shows through
    lo = lo * P.op + groundL * (1 - P.op);
    hi = hi * P.op + Math.max(groundL, hi) * (1 - P.op);
    const black = (lo + 0.05) / (BLACK_L + 0.05);
    const white = 1.05 / (hi + 0.05);
    const ink: DunesInk = black >= white ? 'black' : 'white';
    if (inkCache.size > 400) inkCache.clear();
    inkCache.set(key, ink);
    return ink;
  };

  // ---- what is painted behind a line of the chapter card's words (window px)
  // The photograph's luminance at each place, under the top feather's sky (its fall, _Dunes.astro FALL) and the
  // foot's ground (55% at 38% up its height, all of it at its foot) where they reach: they lie over the photograph in
  // the screen's own (sRGB) values, so the luminance is mixed in those.
  const FALL = [1, 0.97, 0.88, 0.74, 0.57, 0.4, 0.25, 0.13, 0.05, 0.01, 0];
  const toS = (l: number) => (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055);
  const toL = (s: number) => (s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4);
  const SKY_L = 0.2126 * toL(SKY_RGB[0] / 255) + 0.7152 * toL(SKY_RGB[1] / 255) + 0.0722 * toL(SKY_RGB[2] / 255);
  const over = (l: number, c: number, a: number) => (a <= 0 ? l : toL(toS(l) * (1 - a) + toS(c) * a));
  const featherA = (t: number) => {
    if (t <= 0) return 1;
    if (t >= 1) return 0;
    const k = t * (FALL.length - 1);
    const i = Math.floor(k);
    return FALL[i] + (FALL[i + 1] - FALL[i]) * (k - i);
  };
  const footA = (t: number) => (t <= 0 ? 0 : t >= 1 ? 1 : t < 0.62 ? (0.55 * t) / 0.62 : 0.55 + (0.45 * (t - 0.62)) / 0.38);
  const cardRange = (top: number, bottom: number, left: number, right: number, y: number): [number, number] | null => {
    if (!pinnedLayout || !lumTable) return null;
    const P = place(y);
    if (P.op < 0.02 || bottom <= P.top || top >= P.top + G.vh) return null;
    const groundL = lumOfLab(dunesFoot() ?? [0.87, 0.012, 0.045]);
    const s = Math.max(G.vw / PHOTO_AR, G.hostH);
    const w = s * PHOTO_AR;
    let lo = Infinity;
    let hi = -Infinity;
    for (let yy = Math.max(top, P.top); yy <= Math.min(bottom, P.top + G.vh); yy += 2) {
      const v = 0.5 + (yy - P.top - G.hostH / 2) / s;
      const j = clamp(Math.round(v * LH), 0, LH - 1);
      const fa = G.featherH > 0 ? featherA((yy + y - G.featherTop) / G.featherH) : 0;
      const ga = G.footH > 0 ? footA((yy - (P.top + G.vh - G.footH)) / G.footH) : 0;
      for (let xx = left - 2; xx <= right + 2; xx += 3) {
        const u = 0.5 + (xx - G.vw / 2) / w;
        const l = over(over(lumTable[j * LW + clamp(Math.round(u * LW), 0, LW - 1)], SKY_L, fa), groundL, ga);
        if (l < lo) lo = l;
        if (l > hi) hi = l;
      }
    }
    return lo <= hi ? [lo, hi] : null;
  };
  setDunesCardRange(cardRange);

  // ---- the scene
  readTail();
  measure();
  let lastState = 'idle';
  let live = false; // on screen and whole (armed): a click plays
  let planted = false;
  /** the ghost pointer's click is planting (below): its thumper leaves the prompt up */
  let ghostPlant = false;
  const toy = mountDuneScene(host, {
    renditions: RENDITIONS,
    manualVisibility: true,
    autoplay: false,
    still,
    toy: !still,
    startU: desk ? undefined : 0.42,
    pixelRatio: () => TIER_DPR[Math.min(4, gov.tier)],
    clearLeft: () => (pinnedLayout ? G.left + 12 : 0),
    // a second thumper once the worm has dived, the sand's heal overlapping it (site-5y1, November 6 2026: it waited
    // about 18 s, the heal included, with only the cursor saying so); ?secondthumper=wait, after the heal as before
    thumperInHeal: q.get('secondthumper') !== 'wait',
    // a click before the scene is whole plants nothing (read afresh: the scroll may have moved since the last frame)
    claim: () => {
      const y = window.scrollY;
      const P = place(y);
      return !(whole(y) && P.top < G.vh && P.top + G.vh > 0);
    },
    // the prompt stays until a thumper has been planted
    onThumper: () => {
      if (ghostPlant) return;
      planted = true;
      if (q.get('dtitle') !== '1') todo.classList.add('is-away');
    },
    onState: (s) => {
      lastState = s.state;
    },
  });
  const canvas = host.querySelector('canvas');
  if (q.get('dtitle') === '0' || still) todo.classList.add('is-away');
  let onScreen = false;

  /** the scene's place for this scroll position (no layout is read) */
  const update = () => {
    const P = place(window.scrollY);
    const on = P.top < G.vh && P.top + G.vh > 0;
    if (on !== onScreen) {
      onScreen = on;
      toy.setVisible(on);
    }
    const nowLive = on && !still && whole(window.scrollY);
    if (nowLive !== live) {
      live = nowLive;
      if (railEl) railEl.style.cursor = live ? 'crosshair' : '';
      // the prompt and the canvas's crosshair (_Dunes.astro) follow it
      slot.toggleAttribute('data-armed', live);
    }
  };

  // ?thumperhold=on (Jack's to rule on; off by default, see _Dunes.astro): a prompt carried out of the window before
  // it has been readable for preflight's fling mark (1.5 s) is held where it stood, at the window's top, until
  // HOLD_MS after it was first whole, then fades: whatever has come under it by then, the Atlas's label and its
  // photograph among them. The default ends with its scene, as a title flung past does in the other rooms.
  if (q.get('thumperhold') === 'on' && pinnedLayout && !still && !callOld) {
    const MARK_MS = 1500, HOLD_MS = 2400, FADE_MS = 350;
    let wholeAt = -1, held = false, lastY = window.scrollY, holdRaf = 0;
    const letGo = (): void => {
      held = false;
      todo.classList.remove('is-held');
      todo.style.transition = 'none';
      todo.style.opacity = '';
      void todo.offsetWidth;
      todo.style.transition = '';
    };
    const tick = (now: number): void => {
      holdRaf = 0;
      const up = window.scrollY < lastY;
      lastY = window.scrollY;
      if (planted || (!onScreen && !held) || (!live && !held)) return;
      if (held) {
        const age = now - wholeAt;
        if (up || age > HOLD_MS + FADE_MS) { letGo(); wholeAt = -2; return; }
        if (age > HOLD_MS && todo.style.opacity !== '0') { todo.style.transition = `opacity ${FADE_MS}ms ease`; todo.style.opacity = '0'; }
        holdRaf = requestAnimationFrame(tick);
        return;
      }
      const r = todo.getBoundingClientRect();
      const whole = r.top >= 0 && r.bottom <= G.vh;
      if (whole && wholeAt === -1) wholeAt = now;
      else if (!whole && wholeAt >= 0) {
        if (!up && now - wholeAt < MARK_MS) { held = true; todo.classList.add('is-held'); holdRaf = requestAnimationFrame(tick); }
        else wholeAt = -2;
      }
      if (!whole && wholeAt === -2 && (r.bottom < -40 || r.top > G.vh + 40)) wholeAt = -1;
    };
    window.addEventListener('scroll', () => { if (!holdRaf) holdRaf = requestAnimationFrame(tick); }, { passive: true });
  }

  let first = true;
  toy.onFrame((dt) => {
    if (first) {
      first = false;
      host.setAttribute('data-drawn', '');
    }
    if (!still && dt > 0 && onScreen) gov.frame(dt * 1000, performance.now());
  });

  // ---- the rail lies over the scene: what falls on its empty areas is the scene's
  if (railEl && canvas && pinnedLayout && !still) {
    // the foot of the rail's last block of words (window px), read on a click or a move, at most four times a second
    const BLOCKS = '.rail__title, .rail__titles, .rail__instrument, .rail__now';
    let blocksFoot = 0;
    let blocksAt = -1e9;
    const railFoot = () => {
      const now = performance.now();
      if (now - blocksAt > 250) {
        blocksAt = now;
        blocksFoot = 0;
        for (const el of railEl.querySelectorAll<HTMLElement>(BLOCKS)) {
          if (!el.textContent?.trim()) continue;
          const r = el.getBoundingClientRect();
          if (r.height > 1) blocksFoot = Math.max(blocksFoot, r.bottom);
        }
      }
      return blocksFoot;
    };
    const mine = (e: MouseEvent) => {
      if (!live) return false;
      // (only where the scene is behind the rail just now)
      const P = place(window.scrollY);
      if (e.clientY < P.top || e.clientY > P.top + G.vh) return false;
      const t = e.target as Element | null;
      if (!t || t.closest(`a, button, summary, details, input, select, textarea, label, ${BLOCKS}`)) return false;
      return e.clientY > railFoot() + 10;
    };
    railEl.addEventListener('click', (e) => {
      if (!mine(e) || e.button !== 0) return;
      canvas.dispatchEvent(new MouseEvent('click', { clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true }));
    });
  }

  // ---- the words' inks, from the photograph under each
  const inks = () => {
    if (!pinnedLayout) return;
    for (const el of [todo, credit]) {
      let r: { left: number; top: number; right: number; bottom: number } = el.getBoundingClientRect();
      if (r.right - r.left < 2) continue;
      // the prompt moves over the scene: what it crosses, from its place at the window's top to its place as the
      // scene comes up (host px down from the scene's top), and on down the scene to where the foot's feather begins
      // as the scene leaves (the stage's 0.88 of a window: _Dunes.astro, the call's run), its sky and then its sand
      if (el === todo && !callOld) {
        const h = host.getBoundingClientRect();
        const end = callSky ? -LEAD * G.vh + G.callM + CALL_H : Math.max(-LEAD * G.vh + G.callM + CALL_H, 0.88 * G.vh);
        r = { left: r.left, right: r.right, top: h.top + G.callTop, bottom: h.top + end };
      }
      const c = toy.colourUnder(r);
      if (c) el.style.color = inkOn(c);
    }
  };
  toy.whenColours(inks);

  setDunesRailInk(railInk);
  let raf = 0;
  const onScroll = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      update();
    });
  };
  window.addEventListener('scroll', onScroll, { passive: true });
  const again = () =>
    requestAnimationFrame(() => {
      readTail();
      measure();
      update();
      inks();
    });
  if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
  window.addEventListener('resize', again);
  window.addEventListener('load', again);
  document.fonts?.ready.then(again);
  update();

  // ---- the ghost pointer (components/room/ghost.ts): the thumper shown, once
  // The first time the scene fills the window, at rest and idle, a faint pointer comes up from the window's foot to
  // the dune right of the rail and clicks: a decoy thumper goes in there, at half a real one's strength, thumps its
  // rings for three beats and is gone, and no worm comes (Jack, October 29, 2026: the aim is to show that thumpers can be planted, though it is better when the visitor plants one, the worm left as the
  // surprise for the visitor's own click). The prompt stays up. Nothing is shown to a visitor who has planted one
  // already. ?ghostthumper=real: the ghost plants a real thumper and the worm comes (as on October 28).
  const ghostReal = q.get('ghostthumper') === 'real';
  if (canvas && pinnedLayout && !still) {
    ghost({
      name: 'thumper',
      el: stage,
      frame: canvas,
      where: () => {
        if (!live || planted || lastState !== 'idle') return null;
        const P = place(window.scrollY);
        if (Math.abs(P.top) > 0.04 * G.vh) return null;
        const w = G.vw;
        const h = G.vh;
        const pts: [number, number][] = [[0.79 * w, 0.95 * h], [0.72 * w, 0.8 * h], [0.66 * w, 0.71 * h]];
        const [x, y] = pts[pts.length - 1];
        if (!openAt(x, y, `${CONTROLS}, ${WORDS}, .rail`)) return null;
        // up from the foot, a breath over the sand, the click, the thumper going in
        return rest(rest([{ x: pts[0][0], y: pts[0][1], ms: 0 }, ...glide(pts, 300, 950)], 1750), 3000, true);
      },
      move: () => {},
      press: (x, y) => {
        if (!ghostReal) {
          toy.plantDecoy(x, y);
          return;
        }
        ghostPlant = true;
        canvas.dispatchEvent(new MouseEvent('click', { clientX: x, clientY: y, bubbles: false, cancelable: true }));
        ghostPlant = false;
      },
    });
  }

  (window as unknown as { __stsDunes: unknown }).__stsDunes = {
    toy,
    words: DUNE_WORDS,
    geom: () => ({ ...G }),
    place: () => place(window.scrollY),
    state: () => ({ onScreen, live, armed: live, whole: whole(window.scrollY), planted, toy: lastState, tier: gov.tier }),
    railInk,
    cardRange,
  };
}
