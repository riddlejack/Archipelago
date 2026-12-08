// Browser behaviour for Room.astro (T4). Reads the payload the page carries and:
// - blends the ambient colour from the photos in view, weighted by visible area
//   (ambient() from lib/ambient.ts), holding the last colour when none is in view;
// - moves the rail map's dot to the photo with the largest visible area, or to the
//   hovered or focused photo, and pulses it while a photo is hovered or focused;
// - stages the staggered arrival of photos that start below the fold;
// - runs the two-visits toggle and the keyboard-operable viewer.
// Motion is CSS only, inside prefers-reduced-motion: no-preference. With reduce, no
// photo is ever held back for arrival and every change lands as its end state.
import { accent, ambient, ambientCss, type InView, type Oklch } from '../../lib/ambient.ts';
import { arrivalDelay, holdNight, visibleArea, CAPTION_SHARE_HYSTERESIS, INK, INK_MUTED, type ClientPhoto, type RoomPayload } from './room.ts';
import { groundAt, hexToOklch, inksOn, INK_FLIP_L, parseOklch, type GapBox, type GroundState } from './ground.ts';
import { onRoomLayer, type LayerHosts, type LayerSection, type LayerState, type RoomLayer } from './layers.ts';
import { governor } from './governor.ts';
import { easeWheel } from './wheel-ease.ts';
import { nearLoad } from './near-load.ts';

const REDUCE = '(prefers-reduced-motion: reduce)';

export function mountRooms(): void {
  document.querySelectorAll<HTMLElement>('[data-room]').forEach((root) => {
    if (!root.dataset.roomReady) mountRoom(root);
  });
  // a mouse wheel's notches eased into the page's own movement (wheel-ease.ts)
  easeWheel();
  // the photographs load three screens ahead, so a fling lands on pictures (near-load.ts)
  nearLoad();
}

// The maps' dots say which photo they show with data-map-photo, never data-photo:
// in a room, [data-photo] means a photograph the visitor can hover, focus or open.
function setMapPhoto(maps: Iterable<HTMLElement>, p: ClientPhoto): void {
  for (const m of maps) {
    const dot = m.querySelector<SVGGElement>('[data-map-dot]');
    if (dot) {
      // a dot hidden while no photograph was in view (rooms whose caption clears) lands on its place
      // directly and fades in there, rather than travelling from where it was
      const wasOff = dot.dataset.off !== undefined;
      if (wasOff) dot.style.transition = 'none';
      dot.style.transform = `translate(${p.x}px, ${p.y}px)`;
      if (wasOff) {
        void (dot as SVGGElement).getBoundingClientRect();
        dot.style.transition = '';
        delete dot.dataset.off;
      }
      dot.dataset.mapPhoto = p.id;
      dot.querySelector('[data-map-halo]')?.setAttribute('r', String(p.halo));
      // Ping once for every photo the map takes, even at the same place.
      delete dot.dataset.ping;
      void (dot as SVGGElement).getBoundingClientRect();
      dot.dataset.ping = '';
    }
    const note = m.querySelector('[data-map-note]');
    if (note) note.textContent = p.note ?? '';
  }
}

// The relief map's zoom onto its line: the viewBox moves between the map's window (data-view) and
// the line's (data-zoom); --zk (how far in) keeps dots, labels and the line's stroke one size on
// screen. Reduced motion, or a hidden page, lands on the end state.
const tweens = new WeakMap<SVGSVGElement, number>();
function zoomMap(map: HTMLElement, on: boolean): void {
  const svg = map.querySelector<SVGSVGElement>('svg[data-zoom]');
  if (!svg) return;
  const parse = (s: string | undefined) => (s ?? '').split(/\s+/).map(Number);
  const home = parse(svg.dataset.view);
  const target = on ? parse(svg.dataset.zoom) : home;
  if (target.length !== 4 || home.length !== 4 || target.some((n) => !Number.isFinite(n))) return;
  const from = parse(svg.getAttribute('viewBox') ?? svg.dataset.view);
  const put = (v: number[]) => {
    svg.setAttribute('viewBox', v.map((n) => n.toFixed(2)).join(' '));
    svg.style.setProperty('--zk', (home[2] / v[2]).toFixed(4));
  };
  const prev = tweens.get(svg);
  if (prev) cancelAnimationFrame(prev);
  if (window.matchMedia(REDUCE).matches || document.hidden) {
    put(target);
    return;
  }
  const t0 = performance.now();
  const ms = 1100;
  const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
  const step = (now: number) => {
    const t = Math.min(1, (now - t0) / ms);
    const k = ease(t);
    put(from.map((a, i) => a + (target[i] - a) * k));
    if (t < 1) tweens.set(svg, requestAnimationFrame(step));
  };
  tweens.set(svg, requestAnimationFrame(step));
}

// The ambient colour on the page, to about the precision an 8-bit display shows (1/300 in lightness, 1/500
// in chroma, a degree of hue): it changes less often during a scroll, and every change restyles the room.
const quant = (c: Oklch): Oklch => ({ l: Math.round(c.l * 300) / 300, c: Math.round(c.c * 500) / 500, h: Math.round(c.h) });

function mountRoom(root: HTMLElement): void {
  const raw = root.querySelector('[data-room-payload]')?.textContent;
  if (!raw) return;
  const payload = JSON.parse(raw) as RoomPayload;
  const byId = new Map(payload.photos.map((p) => [p.id, p]));
  const reduce = window.matchMedia(REDUCE);
  const viewerEl = root.querySelector<HTMLDialogElement>('[data-viewer]');
  // The pinned map (basemap or relief) says data-variant="rail"; a locator inside a story is not moved.
  const railMaps = [...root.querySelectorAll<HTMLElement>('[data-map][data-variant="rail"]')].filter((m) => !viewerEl?.contains(m));
  const now = root.querySelector<HTMLElement>('[data-room-now]');
  const focusEls = [...root.querySelectorAll<HTMLElement>('[data-map-focus]')];

  // The room's photographs: the figures RoomPhoto draws in the visits and in the pair
  // stages. Only these take hover and focus as a photo. The rail map (and its dot) is
  // a picture of where the photo in view was taken; it never takes hover or focus.
  const scrollFigures = [...root.querySelectorAll<HTMLElement>('[data-visit] figure[data-photo]:not([data-pair-item])')];
  const pairFigures = [...root.querySelectorAll<HTMLElement>('[data-pair-stage] figure[data-photo]')];

  // What counts as "in view": each photo of the scroll, and each pair stage as its shown photo.
  interface Item {
    el: HTMLElement;
    photo: () => string | undefined;
    /** the ground of its section, in a room with grounds */
    ground?: string;
    /** the picture itself, whose share on screen RoomConfig.captionMinShare reads */
    frame?: HTMLElement;
  }
  const items: Item[] = [];
  scrollFigures.forEach((el) => items.push({ el, photo: () => el.dataset.photo }));
  // A story (or anything else) the page marks with data-room-photo counts as that photo while it is in view.
  root.querySelectorAll<HTMLElement>('[data-room-photo]').forEach((el) => items.push({ el, photo: () => el.dataset.roomPhoto }));
  root.querySelectorAll<HTMLElement>('[data-pair]').forEach((sec) => {
    const stage = sec.querySelector<HTMLElement>('[data-pair-stage]');
    if (stage) items.push({ el: stage, photo: () => sec.querySelector<HTMLElement>('[data-pair-item][data-shown="true"]')?.dataset.photo });
  });
  for (const it of items) it.ground = it.el.closest<HTMLElement>('[data-ground]')?.dataset.ground;
  const minShare = payload.captionMinShare;
  if (minShare) for (const it of items) it.frame = it.el.querySelector<HTMLElement>('.photo__frame') ?? it.el;

  // --- grounds (a room whose sections declare dark or light): see ground.ts -------------
  const gp = payload.grounds;
  const grounds = gp
    ? {
        day: parseOklch(gp.day),
        blue: parseOklch(gp.blue),
        start: (root.querySelector<HTMLElement>('[data-ground]')?.dataset.ground === 'light' ? 'light' : 'dark') as 'dark' | 'light',
        // the first section's fixed colour (RoomSection.groundColor), if it has one
        startColor: ((c) => (c ? parseOklch(c) : undefined))(root.querySelector<HTMLElement>('[data-ground]')?.dataset.groundColor),
        gaps: [...root.querySelectorAll<HTMLElement>('[data-ground-gap]')],
        sections: [...root.querySelectorAll<HTMLElement>('section[data-visit]')],
      }
    : null;
  // A dusk (RoomSection.gap.dusk, ground.ts): its anchors and path, per gap; with one, the inks are computed every frame.
  type DuskSpec = { from: { el: HTMLElement; at: number }; to: { el: HTMLElement; at: number }; path: Oklch[]; start?: Oklch };
  const dusks = new Map<HTMLElement, DuskSpec>();
  for (const el of grounds?.gaps ?? []) {
    if (!el.dataset.dusk) continue;
    const d = JSON.parse(el.dataset.dusk) as { from: { sel: string; at: number }; to: { sel: string; at: number }; path: Oklch[]; start?: Oklch };
    const a = root.querySelector<HTMLElement>(d.from.sel);
    const b = root.querySelector<HTMLElement>(d.to.sel);
    if (a && b) dusks.set(el, { from: { el: a, at: d.from.at }, to: { el: b, at: d.to.at }, path: d.path, start: d.start });
  }
  const computedInks =
    gp && dusks.size
      ? { day: [hexToOklch(gp.dayInk), hexToOklch(gp.dayInkMuted), hexToOklch(gp.dayAccent)], night: [hexToOklch(INK), hexToOklch(INK_MUTED)] }
      : null;
  // ink, muted ink, accent: the contrast each keeps on the ground (the ink more, for the rail's words drawn at 0.86 of it)
  const INK_WANT = [7.5, 4.7, 4.7];
  const vars = new Map<string, string>();
  const setVar = (k: string, v: string): void => {
    if (vars.get(k) === v) return;
    vars.set(k, v);
    root.style.setProperty(k, v);
  };
  let night: Oklch | null = null;
  let lastGround: (GroundState & { css: string }) | null = null;
  let ink: 'night' | 'day' | '' = '';
  const applyGround = (g: GroundState): void => {
    const q = quant(g.bg);
    const css = ambientCss(q);
    lastGround = { ...g, css };
    // Every write below is skipped when its value has not changed: a custom property set on the room
    // invalidates the style of everything under it, and the layers read layout right after this.
    setVar('--rise', g.rise.toFixed(3));
    setVar('--day', g.t.toFixed(3));
    if (root.dataset.groundPhase !== g.phase) root.dataset.groundPhase = g.phase;
    // The rail sits over the rising whiteness as well as the ground, so the whiteness counts toward the flip.
    const lEff = g.bg.l + (grounds!.day.l - g.bg.l) * g.rise * (1 - g.t) * 0.6;
    const wantInk = lEff > INK_FLIP_L ? 'day' : 'night';
    if (g.rise > 0.05 && g.t < 0.99) {
      if (root.dataset.rising === undefined) root.dataset.rising = '';
    } else if (root.dataset.rising !== undefined) delete root.dataset.rising;
    if (computedInks) {
      // computed from the ground as painted (quantised), polarity switching once
      const acc = accent(q);
      const r = inksOn(q, computedInks.day, [...computedInks.night, acc], INK_WANT);
      if (r.polarity !== ink) {
        ink = r.polarity;
        root.dataset.ink = ink;
        setVar('--halo', ink === 'day' ? 'rgb(255 255 255 / 0.85)' : 'rgb(0 0 0 / 0.75)');
      }
      setVar('--ink', ambientCss(r.inks[0]));
      setVar('--ink-muted', ambientCss(r.inks[1]));
      setVar('--accent', ambientCss(r.inks[2]));
    } else if (wantInk !== ink && gp) {
      ink = wantInk;
      root.dataset.ink = ink;
      root.style.setProperty('--ink', ink === 'day' ? gp.dayInk : INK);
      root.style.setProperty('--ink-muted', ink === 'day' ? gp.dayInkMuted : INK_MUTED);
      root.style.setProperty('--halo', ink === 'day' ? 'rgb(255 255 255 / 0.85)' : 'rgb(0 0 0 / 0.75)');
    }
    if (!computedInks) setVar('--accent', ink === 'day' && gp ? gp.dayAccent : ambientCss(quant(accent(night ?? g.bg))));
    if (css === lastAmbient) return;
    lastAmbient = css;
    root.style.setProperty('--ambient', css);
    document.documentElement.style.backgroundColor = css;
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', css);
    root.dataset.ambient = css;
  };

  // --- generated layers (layers.ts) ------------------------------------------------------
  const mounted: RoomLayer[] = [];
  let pointer: { x: number; y: number } | null = null;
  const hosts: LayerHosts = {
    room: root,
    sky: root.querySelector<HTMLElement>('[data-layer-sky]'),
    slots: new Map([...root.querySelectorAll<HTMLElement>('[data-layer-slot]')].map((el) => [el.dataset.layerSlot!, el])),
    instrument: root.querySelector<HTMLElement>('[data-instrument]'),
  };
  // The sections' places on the page, read once per layout change (the ResizeObserver below, a resize,
  // the load) rather than every frame: a layer's frame then costs no layout read for them.
  const sectionEls = grounds?.sections ?? [...root.querySelectorAll<HTMLElement>('section[data-visit]')];
  let sectionGeo: { id: string; ground: LayerSection['ground']; top: number; bottom: number }[] | null = null;
  const readGeo = (): void => {
    const y = window.scrollY;
    sectionGeo = sectionEls.map((el) => {
      const r = el.getBoundingClientRect();
      return { id: el.id, ground: (el.dataset.ground as LayerSection['ground']) ?? null, top: r.top + y, bottom: r.bottom + y };
    });
  };
  const layerState = (): LayerState => {
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    const y = window.scrollY;
    if (!sectionGeo) readGeo();
    const sections: LayerSection[] = sectionGeo!.map((g) => {
      const top = g.top - y;
      const bottom = g.bottom - y;
      return {
        id: g.id,
        ground: g.ground,
        top: g.top,
        bottom: g.bottom,
        progress: Math.min(1, Math.max(0, (vh - top) / (bottom - top + vh))),
        visible: Math.max(0, Math.min(bottom, vh) - Math.max(top, 0)) / vh,
      };
    });
    const fig = active ? root.querySelector<HTMLElement>(`[data-visit] [data-photo="${active}"]`) : null;
    const max = document.documentElement.scrollHeight - vh;
    return {
      scrollY: y,
      vw,
      vh,
      progress: max > 0 ? Math.min(1, Math.max(0, y / max)) : 0,
      sections,
      ground: lastGround ?? { t: 0, phase: 'night', gap: null, rise: 0, bg: { l: 0, c: 0, h: 0 }, css: '' },
      // the photo's rect is read only when a layer asks for it (a hovered photo): a layout read here would
      // force the style the room has just changed to be recomputed on every frame
      active:
        active && fig
          ? {
              id: active,
              section: fig.closest<HTMLElement>('section[data-visit]')?.id ?? null,
              get rect() {
                const fr = fig.getBoundingClientRect();
                return { left: fr.left, top: fr.top, width: fr.width, height: fr.height };
              },
              hovered: override !== null,
            }
          : null,
      pointer,
      reducedMotion: reduce.matches,
      now: performance.now(),
    };
  };
  // One animation-frame loop for the room and its layers. A layer that animates says, through wants(),
  // whether it has anything to move at this scroll position; when none has, the loop stops altogether and
  // the next scroll, resize or hover starts it again. A scroll inside a running loop is handled by the loop's
  // own frame (one pass over the layers per frame, never two).
  let lastSt: LayerState | null = null;
  const wanting = (st: LayerState): boolean => mounted.some((l) => l.animate && (!l.wants || l.wants(st)));
  const drawLayers = (): void => {
    if (!mounted.length) return;
    const st = layerState();
    lastSt = st;
    for (const l of mounted) l.frame(st);
    if (!looping && wanting(st)) startLoop();
  };
  let looping = false;
  let lastTick = 0;
  const gov = governor();
  const loop = (t: number): void => {
    if (document.hidden || reduce.matches || !mounted.some((l) => l.animate) || (lastSt && !wanting(lastSt))) {
      looping = false;
      lastTick = 0;
      gov.reset();
      // a scroll that arrived on this frame still needs its pass
      if (scheduled) requestAnimationFrame(frame);
      return;
    }
    // the governor (governor.ts) sees every frame interval while something animates
    if (lastTick) gov.frame(t - lastTick, t);
    lastTick = t;
    if (scheduled) frame();
    else drawLayers();
    requestAnimationFrame(loop);
  };
  const startLoop = (): void => {
    if (looping || reduce.matches || document.hidden || !mounted.some((l) => l.animate)) return;
    looping = true;
    lastTick = 0;
    requestAnimationFrame(loop);
  };
  document.addEventListener('visibilitychange', startLoop);
  window.addEventListener('pointermove', (e) => (pointer = e.pointerType === 'touch' ? null : { x: e.clientX, y: e.clientY }), { passive: true });
  document.documentElement.addEventListener('pointerleave', () => (pointer = null));

  // --- active photo, map dot and ambient ---------------------------------------------
  let override: string | null = null;
  let active: string | null = null;
  let lastAmbient = '';

  const setActive = (id: string): void => {
    if (id === active) return;
    const p = byId.get(id);
    if (!p) return;
    active = id;
    setMapPhoto(railMaps, p);
    if (now) delete now.dataset.empty;
    if (now) {
      const set = (sel: string, text: string) => {
        const el = now.querySelector(sel);
        if (el) el.textContent = text;
      };
      set('[data-now-title]', p.title);
      set('[data-now-sig]', p.signature);
      set('[data-now-exp]', p.exposure);
    }
    root.dataset.active = id;
  };

  const clearActive = (): void => {
    if (active === null && now?.dataset.empty !== undefined) return;
    active = null;
    // with no photograph in view the map shows no place either, where the room asks (RoomConfig.mapDotClears)
    if (payload.mapDotClears) for (const m of railMaps) m.querySelector<SVGGElement>('[data-map-dot]')?.setAttribute('data-off', '');
    if (now) {
      now.dataset.empty = '';
      for (const sel of ['[data-now-title]', '[data-now-sig]', '[data-now-exp]']) {
        const el = now.querySelector(sel);
        if (el) el.textContent = '';
      }
    }
    delete root.dataset.active;
  };

  const setAmbient = (c: Oklch): void => {
    const css = ambientCss(quant(c));
    if (css === lastAmbient) return;
    lastAmbient = css;
    root.style.setProperty('--ambient', css);
    root.style.setProperty("--accent", ambientCss(quant(accent(c))));
    document.documentElement.style.backgroundColor = css;
    root.dataset.ambient = css;
  };

  if (payload.ambient === 'palette-fixed') {
    setAmbient(ambient(payload.photos.map((p) => ({ palette: p.palette, area: 1 }))));
  }

  let catchUp: (vw: number, vh: number) => void = () => {};
  let scheduled = false;
  const frame = (): void => {
    if (!scheduled) return;
    scheduled = false;
    const vw = window.innerWidth;
    const vh = window.innerHeight;
    catchUp(vw, vh);
    const inView: InView[] = [];
    let best: string | null = null;
    let bestArea = 0;
    let activeArea = 0;
    const inNight: InView[] = [];
    // RoomConfig.captionMinShare: the largest photograph in view with at least that share of its picture on screen
    let named: string | null = null;
    let namedArea = 0;
    for (const it of items) {
      const area = visibleArea(it.el.getBoundingClientRect(), vw, vh);
      if (area <= 0) continue;
      const id = it.photo();
      const p = id ? byId.get(id) : undefined;
      if (!p) continue;
      inView.push({ palette: p.palette, area });
      if (p.id === active) activeArea = Math.max(activeArea, area);
      if (it.ground !== 'light') inNight.push({ palette: p.palette, area });
      if (area > bestArea) {
        bestArea = area;
        best = p.id;
      }
      if (minShare && it.frame) {
        const fr = it.frame.getBoundingClientRect();
        const seen = visibleArea(fr, vw, vh);
        // from an empty caption a photograph is taken a little over the share, so one sitting near it cannot flicker
        if (seen / Math.max(1, fr.width * fr.height) >= (active !== null ? minShare : minShare + CAPTION_SHARE_HYSTERESIS) && seen > namedArea) {
          namedArea = seen;
          named = p.id;
        }
      }
    }
    // The map's focus: an element marked data-map-focus (the climb story) filling a good part of the
    // screen zooms the map to its line; the line is drawn the first time, and stays drawn.
    // Once the element's top passes the middle of the screen the map stays on its line until the
    // visitor scrolls back above it (the climb is the room's last section).
    let focus: string | null = null;
    for (const el of focusEls) if (el.getBoundingClientRect().top < vh * 0.55) focus = el.dataset.mapFocus ?? null;
    for (const m of railMaps) {
      if (focus && m.dataset.focus !== focus) {
        m.dataset.focus = focus;
        m.dataset.drawn = '';
        zoomMap(m, true);
      } else if (!focus && m.dataset.focus) {
        delete m.dataset.focus;
        zoomMap(m, false);
      }
    }
    // Nothing in view (a header, a gap): hold the last colour rather than flash to neutral.
    if (grounds) {
      // Night is the live ambient of the night photographs in view, held when none is.
      if (inNight.length || !night) night = gp?.night ? holdNight(ambient(inNight), gp.night) : ambient(inNight);
      const gaps: GapBox[] = grounds.gaps.map((el) => {
        const r = el.getBoundingClientRect();
        const swap = el.dataset.swap !== undefined ? Number(el.dataset.swap) : NaN;
        // a fixed colour's gap (RoomSection.groundColor) says its colours
        const { fromColor, toColor } = el.dataset;
        const dk = dusks.get(el);
        if (dk) {
          // the scrollY at which each anchor's top stands at its share of the window (its place in the layout, by
          // offsets: a row's arrival transform must not move the ground)
          const at = (a: { el: HTMLElement; at: number }) => {
            let y = 0;
            for (let e: HTMLElement | null = a.el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
            return y - a.at * vh;
          };
          return { top: r.top + window.scrollY, height: r.height, from: 'light', to: 'dark', dusk: { start: at(dk.from), end: at(dk.to), path: dk.path, ...(dk.start ? { from: dk.start } : {}) } };
        }
        return { top: r.top + window.scrollY, height: r.height, from: el.dataset.from as 'dark', to: el.dataset.to as 'light', ...(Number.isFinite(swap) ? { swap } : {}), ...(fromColor ? { fromColor: parseOklch(fromColor) } : {}), ...(toColor ? { toColor: parseOklch(toColor) } : {}) };
      });
      applyGround(groundAt(window.scrollY, vh, gaps, grounds.start, night, grounds.day, grounds.blue, grounds.startColor));
    } else if (payload.ambient === 'palette-live' && inView.length) setAmbient(ambient(inView));
    if (minShare) {
      // Only a photograph a real part of which is on screen is named; with none, the caption is empty.
      if (!override) {
        if (named) setActive(named);
        else clearActive();
      }
    } else if (payload.captionClears) {
      // A photograph counts for the caption once a real part of it is on screen (a sliver at an edge does
      // not), and with none in view the caption clears rather than naming what has gone.
      const minArea = vw * vh * 0.04;
      if (!override) {
        if (best && bestArea >= minArea) setActive(best);
        else if (!(active && activeArea > 0)) clearActive();
      }
    } else if (!override && best) setActive(best);
    drawLayers();
  };
  const schedule = (): void => {
    if (scheduled) return;
    scheduled = true;
    if (!looping) requestAnimationFrame(frame);
  };
  // A tap pins the map to the tapped photo until the visitor scrolls on.
  let tapPinned = false;
  window.addEventListener(
    'scroll',
    () => {
      if (tapPinned) {
        tapPinned = false;
        override = null;
        railMaps.forEach((m) => delete m.dataset.pulse);
      }
      schedule();
    },
    { passive: true },
  );
  window.addEventListener(
    'resize',
    () => {
      sectionGeo = null;
      schedule();
    },
    { passive: true },
  );
  window.addEventListener('load', () => {
    sectionGeo = null;
    schedule();
  });
  // Any layout change (a photograph loading, a disclosure opening, a panel in the rail) re-reads the
  // sections and gaps on the next frame, without waiting for a scroll.
  if ('ResizeObserver' in window) {
    const ro = new ResizeObserver(() => {
      sectionGeo = null;
      schedule();
    });
    ro.observe(root.querySelector('.scroll') ?? root);
    // the rail's size (its caption and readouts change every few frames) moves no section: only redraw
    const rail = root.querySelector('.rail__inner');
    if (rail) new ResizeObserver(schedule).observe(rail);
  }
  // A disclosure the visitor opens or closes stays where it was on screen: whatever the browser's own
  // scroll anchoring did, the page is moved by what is left of the summary's displacement.
  root.addEventListener(
    'click',
    (e) => {
      const summary = (e.target as Element | null)?.closest?.('summary');
      const details = summary?.parentElement;
      if (!summary || !(details instanceof HTMLDetailsElement)) return;
      // (a disclosure in the pinned rail that moves its own summary opts out: the page's scroll cannot put it back;
      // Abisko's About this sky, data-page-stays)
      if (details.hasAttribute('data-page-stays')) return;
      const before = summary.getBoundingClientRect().top;
      details.addEventListener(
        'toggle',
        () => {
          const dy = summary.getBoundingClientRect().top - before;
          if (Math.abs(dy) > 0.5) window.scrollBy({ top: dy, behavior: 'instant' as ScrollBehavior });
          schedule();
        },
        { once: true },
      );
    },
    true,
  );

  // --- hover and focus: exposure (CSS), dot pulse and position (here) ------------------
  const hoverOn = (id: string): void => {
    override = id;
    setActive(id);
    railMaps.forEach((m) => (m.dataset.pulse = ''));
    if (now) now.dataset.hover = '';
    drawLayers();
  };
  const hoverOff = (): void => {
    override = null;
    railMaps.forEach((m) => delete m.dataset.pulse);
    if (now) delete now.dataset.hover;
    active = null;
    schedule();
  };
  for (const fig of [...scrollFigures, ...pairFigures]) {
    const id = fig.dataset.photo;
    if (!id) continue;
    fig.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') hoverOn(id);
    });
    fig.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch' && !fig.contains(document.activeElement)) hoverOff();
    });
    fig.addEventListener('focusin', () => hoverOn(id));
    fig.addEventListener('focusout', (e) => {
      if (!fig.contains(e.relatedTarget as Node | null)) hoverOff();
    });
  }

  // Anything else that stands for a photo (a story's setup photo, the stack as it builds) takes
  // hover and focus for it the same way.
  root.querySelectorAll<HTMLElement>('[data-hover-photo]').forEach((el) => {
    const id = el.dataset.hoverPhoto;
    if (!id || !byId.has(id)) return;
    el.addEventListener('pointerenter', (e) => {
      if (e.pointerType !== 'touch') hoverOn(id);
    });
    el.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch' && !el.contains(document.activeElement)) hoverOff();
    });
    el.addEventListener('focusin', () => hoverOn(id));
    el.addEventListener('focusout', (e) => {
      if (!el.contains(e.relatedTarget as Node | null)) hoverOff();
    });
  });

  // --- pair toggles ---------------------------------------------------------------------
  root.querySelectorAll<HTMLElement>('[data-pair]').forEach((sec) => {
    const buttons = [...sec.querySelectorAll<HTMLButtonElement>('[data-pair-pick]')];
    const figs = [...sec.querySelectorAll<HTMLElement>('[data-pair-item]')];
    for (const b of buttons) {
      b.addEventListener('click', () => {
        const pick = b.dataset.pairPick;
        for (const x of buttons) x.setAttribute('aria-pressed', String(x === b));
        for (const f of figs) {
          const on = f.dataset.pairItem === pick;
          f.dataset.shown = String(on);
          f.toggleAttribute('inert', !on);
          if (on) f.removeAttribute('aria-hidden');
          else f.setAttribute('aria-hidden', 'true');
        }
        const id = sec.querySelector<HTMLElement>('[data-pair-item][data-shown="true"]')?.dataset.photo;
        if (id) setActive(id);
        schedule();
      });
    }
  });

  // --- viewer -----------------------------------------------------------------------------
  const viewer = viewerEl ? makeViewer(viewerEl, payload, byId) : null;
  let touched = false;
  root.addEventListener('pointerdown', (e) => (touched = e.pointerType === 'touch'), { capture: true, passive: true });
  root.addEventListener('keydown', () => (touched = false), { capture: true });
  root.querySelectorAll<HTMLAnchorElement>('[data-open]').forEach((a) => {
    a.addEventListener('click', (e) => {
      if (!viewer || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      const fig = a.closest<HTMLElement>('[data-photo]');
      e.preventDefault();
      // Touch: the first tap shows the exposure, the second opens the viewer.
      if (touched && fig && !fig.hasAttribute('data-revealed')) {
        root.querySelectorAll('[data-revealed]').forEach((x) => x.removeAttribute('data-revealed'));
        fig.setAttribute('data-revealed', '');
        if (fig.dataset.photo) hoverOn(fig.dataset.photo);
        tapPinned = true;
        return;
      }
      viewer.open(a.dataset.open ?? '', a);
    });
  });

  // --- staggered arrival --------------------------------------------------------------------
  // Only photos that start below the fold are held back, so nothing on the first screen
  // (the LCP photo included) waits. Under reduced motion nothing is held back at all, and a
  // page opened hidden (a background tab, a closed preview pane) holds nothing back either.
  // A held-back photo can never stay dimmed: the observer brings it in as it approaches, the
  // scroll loop brings in anything already on screen, and hiding the page releases them all.
  const pending = new Set<HTMLElement>();
  const bring = (el: HTMLElement, delay = 0): void => {
    if (!pending.delete(el)) return;
    el.style.transitionDelay = `${delay}ms`;
    el.dataset.arrive = 'in';
    el.addEventListener('transitionend', () => (el.style.transitionDelay = ''), { once: true });
  };
  const releaseAll = (): void => {
    for (const el of [...pending]) {
      pending.delete(el);
      el.style.transitionDelay = '';
      el.dataset.arrive = 'in';
    }
  };
  if (!reduce.matches && !document.hidden && 'IntersectionObserver' in window) {
    const vh = window.innerHeight;
    for (const el of root.querySelectorAll<HTMLElement>('[data-arrive-target]')) {
      if (el.getBoundingClientRect().top >= vh) {
        el.dataset.arrive = 'pending';
        pending.add(el);
      }
    }
    const io = new IntersectionObserver(
      (entries) => {
        entries
          .filter((e) => e.isIntersecting)
          .map((e) => e.target as HTMLElement)
          .sort((x, y) => (x.compareDocumentPosition(y) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1))
          .forEach((el, i) => {
            io.unobserve(el);
            bring(el, arrivalDelay(i));
          });
      },
      { threshold: 0, rootMargin: '0px 0px 8% 0px' },
    );
    pending.forEach((el) => io.observe(el));
    reduce.addEventListener('change', () => {
      if (reduce.matches) {
        io.disconnect();
        releaseAll();
      }
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) releaseAll();
    });
  }
  // Anything held back that is already on screen comes in now (called from the scroll loop).
  catchUp = (vw: number, vh: number): void => {
    for (const el of pending) if (visibleArea(el.getBoundingClientRect(), vw, vh) > 0) bring(el);
  };

  scheduled = true;
  frame();
  root.dataset.roomReady = '1';
  onRoomLayer(payload.room, (layer) => {
    layer.mount(hosts, layerState());
    mounted.push(layer);
    layer.frame(layerState());
    startLoop();
  });
}

function makeViewer(dlg: HTMLDialogElement, payload: RoomPayload, byId: Map<string, ClientPhoto>) {
  const q = <T extends Element>(sel: string): T | null => dlg.querySelector<T>(sel);
  const img = q<HTMLImageElement>('[data-viewer-img]');
  const avif = q<HTMLSourceElement>('[data-viewer-avif]');
  const webp = q<HTMLSourceElement>('[data-viewer-webp]');
  const title = q<HTMLElement>('[data-viewer-title]');
  const sig = q<HTMLElement>('[data-viewer-sig]');
  const exposure = q<HTMLElement>('[data-viewer-exposure]');
  const count = q<HTMLElement>('[data-viewer-count]');
  const maps = [...dlg.querySelectorAll<HTMLElement>('[data-map]')];
  const order = payload.order.filter((id) => byId.has(id));
  const n = order.length;
  let index = 0;
  let opener: HTMLElement | null = null;

  const show = (i: number): void => {
    index = ((i % n) + n) % n;
    const p = byId.get(order[index]);
    if (!p || !img) return;
    if (avif) avif.srcset = p.avif;
    if (webp) webp.srcset = p.webp;
    img.src = p.src;
    img.width = p.width;
    img.height = p.height;
    img.alt = p.alt;
    if (title) title.textContent = p.title;
    if (sig) sig.textContent = p.signature;
    if (exposure) exposure.textContent = p.exposure;
    if (count) count.textContent = `${index + 1} / ${n}`;
    const amb = ambient([{ palette: p.palette, area: 1 }]);
    const gp = payload.grounds;
    // A photograph from a day section is shown on the day ground, with its inks.
    const day = !!gp && p.ground === 'light';
    dlg.dataset.ground = day ? 'light' : 'dark';
    dlg.style.setProperty('--ambient', day ? gp!.day : ambientCss(amb));
    dlg.style.setProperty('--accent', day ? gp!.dayAccent : ambientCss(accent(amb)));
    if (gp) {
      dlg.style.setProperty('--ink', day ? gp.dayInk : INK);
      dlg.style.setProperty('--ink-muted', day ? gp.dayInkMuted : INK_MUTED);
    }
    dlg.dataset.photo = p.id;
    setMapPhoto(maps, p);
  };

  q<HTMLButtonElement>('[data-viewer-prev]')?.addEventListener('click', () => show(index - 1));
  q<HTMLButtonElement>('[data-viewer-next]')?.addEventListener('click', () => show(index + 1));
  q<HTMLButtonElement>('[data-viewer-close]')?.addEventListener('click', () => dlg.close());
  dlg.addEventListener('keydown', (e) => {
    const step: Record<string, () => number> = {
      ArrowRight: () => index + 1,
      ArrowLeft: () => index - 1,
      Home: () => 0,
      End: () => n - 1,
    };
    const to = step[e.key];
    if (!to) return;
    e.preventDefault();
    show(to());
  });
  dlg.addEventListener('close', () => {
    opener?.focus();
    opener = null;
  });

  return {
    open(id: string, from: HTMLElement): void {
      const i = order.indexOf(id);
      if (i < 0 || n === 0) return;
      opener = from;
      show(i);
      dlg.showModal();
      q<HTMLButtonElement>('[data-viewer-close]')?.focus();
    },
  };
}
