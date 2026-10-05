// The dune passage in the room: the dune scene (lab/_sand-to-sea-cast.ts mountDuneScene) mounted in the dunes slot
// (_Dunes.astro), pinned full screen under the rail.
//
// Scroll decides only where the scene is and how strong: it comes up with the page (its top edge feathered into the
// ground's sky tone), pins at the window's top by CSS (sticky; the wheel always scrolls), is whole for WHOLE screens,
// then dims to nothing over the Atlas's own ground while the Atlas's label and first photograph come up over it
// (the dimming is a function of the page's position, the same from above and from below). Everything in the scene
// runs on the scene's own clock, which runs while any of it is on screen and stops when it is not or the page is hidden.
//
// The title (data-announce) comes up once the scene is whole and leaves after TITLE_S seconds of the scene's clock or
// on the first click; "About this" brings it back. It comes up again on a later visit unless a click put it away.
// If nobody has clicked AUTOPLAY_S seconds after the scene is whole, one thumper is planted on the far dune.
// Clicks and pointer moves over the rail's empty ground under its last block are passed on to the scene (the rail lies
// over it); the rail's blocks (title, lines, gauge, "About this", readout, caption) are not the scene's. Where the window is short the scene's host is taller than the window, so
// the photograph's left crest stays under the rail's last line and the rail's words stand on sky; the worm comes up
// and rides to the right of the rail (the scene's clearLeft). The rail's ink over the scene is computed from the
// photograph's pixels behind each block (_dunes-field.ts dunesRailInk, asked by _ground.ts); the caption slot shows the
// thumper's readout while no photograph is named there.
//
// Quality tiers (components/room/governor.ts): the canvas at 2, 1.5, 1, 1, 1 pixels per CSS pixel at tiers 0 to 4;
// the toy never stops. Reduced motion: the same pinned passage with the still scene (Jack standing, no toy), its title
// up the whole time it is whole. Phones (under 960 px): the still scene as a block, the title as text under it.
// Debug: the scene's own (?worm=, ?at=, ?t=, ?ride=1, ?jp=, ...), ?tier=0..4, ?dtitle=1 (the title stays) or 0 (away),
// ?dunes=off (the slot's ground alone). window.__stsDunes has the state.
import { governor } from '../../../components/room/governor';
import { mountDuneScene, DUNE_WORDS, inkOn } from '../../lab/_sand-to-sea-cast';
import { FADE_FROM, FADE_LEN, LEAD, TAIL, PHOTO_AR, SKY_RGB, SKY_V, dunesFoot, lumOfLab, setDunesRailInk, type DunesInk } from './_dunes-field';

const TITLE_S = 6;
const AUTOPLAY_S = 6;
const HOME: [number, number] = [0.47, 0.43]; // the far dune spot the toy plays itself at (the scene's TOY.home)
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
  const say = slot.querySelector<HTMLElement>('[data-sts-dunes-say]')!;
  const about = slot.querySelector<HTMLButtonElement>('[data-sts-dunes-about]')!;
  const credit = slot.querySelector<HTMLElement>('[data-sts-dunes-credit]')!;
  const railEl = room.querySelector<HTMLElement>('.rail');
  const readout = room.querySelector<HTMLElement>('[data-sts-dunes-readout]');
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const desk = window.innerWidth >= 960;
  const still = reduced || !desk;
  const pinnedLayout = desk;
  const gov = governor();

  // ---- the geometry (page px), read on layout changes only
  const G = { top: 0, bottom: 0, vh: window.innerHeight, vw: window.innerWidth, left: 0, hostH: window.innerHeight, railBottom: 0 };
  const measure = () => {
    const Y = window.scrollY;
    const r = slot.getBoundingClientRect();
    G.top = r.top + Y;
    G.bottom = r.bottom + Y;
    G.vh = window.innerHeight;
    G.vw = document.documentElement.clientWidth;
    G.left = pinnedLayout ? r.left : 0;
    if (pinnedLayout) slot.style.setProperty('--sts-dunes-left', `${G.left}px`);
    // the rail's last line over the scene: the readout's foot (the caption slot), or the instrument's
    let rb = 0;
    if (pinnedLayout && railEl) {
      const last = readout ?? railEl.querySelector<HTMLElement>('[data-sts-greening]');
      const lr = last?.getBoundingClientRect();
      if (lr) rb = lr.bottom + (readout ? 18 : 0) - (railEl.querySelector('.rail__inner')?.getBoundingClientRect().top ?? 0);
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
  /** the stage's top in the window, and the scene's strength (1 whole .. 0 gone) */
  const place = (y: number) => {
    if (!pinnedLayout) return { top: G.top - y, op: 1, pinned: false, p: 0 };
    const start = G.top + LEAD * G.vh;
    const end = G.bottom + tailPx - G.vh; // the track's foot less a window
    const top = y < start ? start - y : y > end ? end - y : 0;
    const p = clamp((FADE_FROM * G.vh - (G.bottom - y)) / (FADE_LEN * G.vh), 0, 1);
    return { top, op: 1 - smooth(p), pinned: y >= start - 0.5, p };
  };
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

  // ---- the scene
  readTail();
  measure();
  let lastState = 'idle';
  let out = '';
  let line = '';
  const ft = (n: number) => Math.round(n / 10) * 10;
  const setLine = (s: string) => {
    line = s;
    showLine();
  };
  let shownLine = '';
  let live = false; // on screen and strong enough to play with
  const showLine = () => {
    if (!readout) return;
    const s = live && room.dataset.active === undefined ? line : '';
    if (s !== shownLine) {
      shownLine = s;
      readout.textContent = s;
    }
  };
  const toy = mountDuneScene(host, {
    renditions: RENDITIONS,
    manualVisibility: true,
    autoplay: false,
    still,
    toy: !still,
    startU: desk ? undefined : 0.42,
    pixelRatio: () => TIER_DPR[Math.min(4, gov.tier)],
    clearLeft: () => (pinnedLayout ? G.left + 12 : 0),
    onThumper: (t) => {
      out = `Thumper ${ft(t.distanceFt).toLocaleString('en-US')} ft out`;
      setLine(`${out} · worm ${t.etaSeconds.toFixed(1)} s away`);
    },
    onState: (s) => {
      lastState = s.state;
      if (s.state === 'idle' && !s.thumper) setLine('');
      else if (s.state === 'approach') setLine(`${out} · worm ${s.etaLeft.toFixed(1)} s away`);
      else if (s.state === 'breach' || s.state === 'hold') setLine(`${out} · worm here`);
    },
  });
  const canvas = host.querySelector('canvas');
  // a photograph named in the caption (arriving, leaving) takes the slot back
  new MutationObserver(showLine).observe(room, { attributes: true, attributeFilter: ['data-active'] });

  // ---- the title, "About this", the thumper of its own
  const hold = q.get('dtitle');
  let up = false; // the title is showing
  let armed = true; // it comes up when the scene is next whole
  let dismissed = hold === '0'; // a click put it away
  let auto = hold !== '1'; // its timer runs
  let shownFor = 0;
  let wholeFor = 0;
  let clicked = false;
  let autoplayed = false;
  let whole = false;
  let onScreen = false;
  let lastOp = -1;
  let sayOp = -1;
  let creditOp = -1;
  const setUp = (v: boolean) => {
    if (up === v) return;
    up = v;
    say.classList.toggle('is-up', v);
    about.setAttribute('aria-expanded', String(v));
    placeAbout();
  };
  const placeAbout = () => {
    about.style.transform = up ? `translateY(${say.offsetHeight + 6}px)` : '';
  };
  const showAbout = () => {
    const v = pinnedLayout && !still && whole && (!up || !auto);
    about.classList.toggle('is-shown', v);
  };

  /** the scene's place and strength for this scroll position (no layout is read) */
  const update = () => {
    const y = window.scrollY;
    const P = place(y);
    const on = P.top < G.vh && P.top + G.vh > 0 && P.op > 0.004;
    if (pinnedLayout) {
      if (P.op !== lastOp) {
        lastOp = P.op;
        host.style.opacity = P.op.toFixed(3);
        stage.toggleAttribute('data-gone', P.op <= 0.004);
        stage.toggleAttribute('data-faint', P.op < 0.5);
      }
    }
    if (on !== onScreen) {
      onScreen = on;
      toy.setVisible(on);
      if (!on) {
        // gone from the window: the title is put away at once, and comes up afresh next time unless a click put it away
        if (!dismissed && hold !== '1') {
          armed = true;
          auto = true;
        }
        if (!reduced) setUp(false);
        shownFor = 0;
      }
    }
    const nowLive = on && P.op >= 0.5 && !still;
    if (nowLive !== live) {
      live = nowLive;
      if (railEl) railEl.style.cursor = live ? 'crosshair' : '';
      showLine();
    }
    // (whole: pinned, not yet dimming, and DSC_5106's foot, which the scene comes up from behind, gone from the window)
    const clearTop = y >= G.top - 1 + Math.max(0, LEAD) * G.vh;
    const w = pinnedLayout && P.pinned && clearTop && P.p === 0 && on;
    if (w !== whole) {
      whole = w;
      if (whole && (reduced || (armed && !dismissed))) {
        armed = false;
        shownFor = 0;
        setUp(true);
      }
      showAbout();
    }
    // above the scene's pin the title is not shown; through the dimming it leaves ahead of the Atlas's label
    if (pinnedLayout) {
      const o = !P.pinned || !clearTop ? 0 : 1 - smooth((P.p - 0.58) / 0.3);
      if (o !== sayOp) {
        sayOp = o;
        say.style.opacity = o.toFixed(3);
        about.style.visibility = o < 0.5 ? 'hidden' : '';
      }
      // (the credit leaves at the start of the dimming, while the scene under it is still nearly whole: a line that
      // fades with the scene spends half a screen under 4.5:1)
      const co = P.pinned ? 1 - smooth(P.p / 0.12) : 0;
      if (co !== creditOp) {
        creditOp = co;
        credit.style.opacity = co.toFixed(3);
      }
    }
  };

  let first = true;
  toy.onFrame((dt) => {
    if (first) {
      first = false;
      host.setAttribute('data-drawn', '');
    }
    if (!still && dt > 0 && onScreen) gov.frame(dt * 1000, performance.now());
    if (still) return;
    if (up && auto && whole) {
      shownFor += dt;
      if (shownFor > TITLE_S) {
        auto = false;
        setUp(false);
        showAbout();
      }
    }
    if (whole && !clicked && !autoplayed) {
      wholeFor += dt;
      if (wholeFor > AUTOPLAY_S) {
        autoplayed = true;
        const r = host.getBoundingClientRect();
        const c = toy.toClient(HOME[0], HOME[1]);
        if (c[1] > r.top && c[1] < r.top + G.vh) toy.plantThumper(c[0], c[1]);
      }
    }
  });
  stage.addEventListener('click', () => {
    clicked = true;
    if (hold === '1' || still) return;
    auto = false;
    dismissed = true;
    setUp(false);
    showAbout();
  });
  about.addEventListener('click', (e) => {
    e.stopPropagation();
    auto = false;
    dismissed = up;
    setUp(!up);
    about.classList.add('is-shown');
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
      const t = e.target as Element | null;
      if (!t || t.closest(`a, button, summary, details, input, select, textarea, label, ${BLOCKS}`)) return false;
      return e.clientY > railFoot() + 10;
    };
    railEl.addEventListener('click', (e) => {
      if (!mine(e) || e.button !== 0) return;
      canvas.dispatchEvent(new MouseEvent('click', { clientX: e.clientX, clientY: e.clientY, bubbles: true, cancelable: true }));
    });
    railEl.addEventListener(
      'pointermove',
      (e) => {
        if (!mine(e) || e.pointerType !== 'mouse') return;
        canvas.dispatchEvent(new PointerEvent('pointermove', { clientX: e.clientX, clientY: e.clientY, pointerType: 'mouse', bubbles: true }));
      },
      { passive: true },
    );
  }

  // ---- the words' inks, from the photograph under each
  const inks = () => {
    if (!pinnedLayout) return;
    for (const el of [say, about, credit]) {
      const r = el.getBoundingClientRect();
      if (r.width < 2) continue;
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
      lastOp = -1;
      sayOp = -1;
      creditOp = -1;
      update();
      inks();
    });
  if ('ResizeObserver' in window) new ResizeObserver(again).observe(room);
  window.addEventListener('resize', again);
  window.addEventListener('load', again);
  document.fonts?.ready.then(again);
  update();

  (window as unknown as { __stsDunes: unknown }).__stsDunes = {
    toy,
    words: DUNE_WORDS,
    geom: () => ({ ...G }),
    place: () => place(window.scrollY),
    state: () => ({ whole, onScreen, live, up, armed, dismissed, auto, shownFor, wholeFor, clicked, autoplayed, toy: lastState, line: shownLine, tier: gov.tier }),
    railInk,
  };
}
