// The Wyoming page's own script (_Wyoming.astro), October 9, 2026: the island's ground under the whole page
// (lab/_wyoming-room.ts: his river bend photograph over the window, the clocked tilt with the page held, then the
// ground drawn once into page-laid strips with wind and a pointer's gust), the rail's inks from that ground (_ink.ts),
// the caterpillar's strip in its slot, and the rail's sun path.
//
// The old ground (_world*.ts, _brush.ts, _sage.ts, _ground-field.ts) is unhooked here and stays in the tree.
//
// The sun path (lab/_wyoming-day.ts, the first version's rail drawing) is shown at the hour of the photograph the rail's
// caption names, and changes only when that photograph changes (and has stayed named for a moment, so a fling past a
// row does not walk the sun through every frame in it). With no photograph named it holds where it is.
// Switches: ?tilt=0 starts past the move (the photograph off, the page free on the ground; for checks that scroll by
// script); ?ground=0 leaves the ground out (the photograph stays the first screen of a plain page); ?day=0 leaves the
// sun path out; ?cat=0 the caterpillar; and the ground's own (lab/_wyoming-room.ts, head): ?top= ?trail=0 ?ppm= ...
// (p-wyoming; phones report B2, October 16) The ground starts only where the room's pieces can run: a WebGPU adapter
// AND device (lab/_wyoming-room.ts roomGpu), not `navigator.gpu` alone. Elsewhere (no adapter, no WebGPU, ?ground=0,
// or the room failing on the way) the page is the PLAIN PAGE (`plainPage`): the photographs on the olive, the open
// stretches the scenes would fill closed up (_Wyoming.astro, [data-wy-plain]). ?plain=old: as before (the room tried
// in every browser, the stretches left open).
import { createCaterpillar } from '../../lab/_wyoming-caterpillar';
import { NO_WEBGPU, roomGpu, roomGpuAnswer, startRoom } from '../../lab/_wyoming-room';
import { mountFilm, windowGuess } from '../../lab/_wyoming-room-film';
import { setEvening } from '../../lab/_wyoming-room-night';
import { createInks, DARK, frameRGB, LIGHT, lum, measure } from './_ink';
import { mountEdge } from './_edge';
import { mountAir, type Air } from './_air';
import { BEND_BAND, BEND_POSE } from '../../../islands/wyoming/bend';

/** (site-jjr) the air over the river under the rail (_air.ts): its blur (px) and its veil (the day's pale, alpha) */
const AIR_BLUR = 16, AIR_VEIL = 0.3;
// (the lead's sweeps, 2000x1200@2 and 1920x1080@1, scroll 600 to 2,200 by 100, the painted pixels with the words hidden)
// veil 0.2: 4.2 to 4.4:1 on the body lines over the river (the blurred ground at relative luminance 0.18); 0.24: 4.45 to
// 4.49 (0.19); 0.28 lifts it to about 0.21, clearing 4.5:1 for the dark ink. The column under the rail then reads as
// a level, paler field over the water: a look for Jack (?railair=0 shows the river under the rail as before).
/** (site-jjr) the air ends AIR_PAST px past the river's last wet row under the rail's words (the trail holds from there) */
const AIR_PAST = 90;
/** (site-jjr) the air is whole from this far (px) above the river's first wet row under the rail's words' column. With
 *  the air whole only from where the water shallows past AIR_DEEP, the top block ("Wyoming", the way back) stood in
 *  its fade over open water at 2000 x 1200, whose glints and dark (relative luminance 0.07 to 0.69 under one line)
 *  no ink holds: 1.2 to 3.3:1 at scroll 1,200 to 1,500 (the lead's sweep). The fade now lies over the bank above the
 *  river; over the whole river and the bar the veiled blur holds the dark ink. ?railairLead= */
const AIR_LEAD = 40;
/** how long the caption must name a photograph before the sun path goes to its hour, ms */
const SETTLE_MS = 450;
/** (site-t3z) the fire's cue under its foot, CSS px: the ring's front (0.8 m x 100 px/m x sin 45°, 57 px) and a gap */
const CALL_BELOW = 84;
/** the sun path's heading over the fire's open stretch (site-676), where it shows the fire photographs' hour */
const FIRE_LABEL = 'At the fire’s hour';

/** (p-wyoming) The page without its scenes: the open stretches (_room.ts OPEN), which hold nothing but the ground the
 *  room draws, close up, so no whole screen of plain olive stands where a scene would have been (the ride's title and
 *  the link to the next room stay, in the flow). ?plain=old: the stretches left open, as before. */
function plainPage(root: HTMLElement, q: URLSearchParams): void {
  root.dataset.wy = 'none';
  if (q.get('plain') !== 'old') keepPlace(root, () => void (root.dataset.wyPlain = '1'));
  cardOnOlive('page', true);
}

/** (site-b1ck, November 6, 2026) A LATE YES. The WebGPU probe that has not answered in 4 s is a no, so the page goes
 *  plain rather than hold a visitor at its top; on a loaded Mac the yes came at 7.5 s and the room never started. If
 *  the probe's own answer is a yes and the visitor is still at the page's top (nothing read yet, so nothing moves
 *  under them), the plain page is undone and the room starts then; anywhere further down the page stays plain, as a
 *  room swapped in under a reader would jump. ?lateyes=0: plain for good, as before. */
function lateYes(root: HTMLElement, q: URLSearchParams): void {
  void roomGpuAnswer().then((yes) => {
    if (!yes || window.scrollY > 0 || root.dataset.wy !== 'none' || !root.dataset.wyPlain) return;
    delete root.dataset.wyPlain;
    cardOnOlive('page', false);
    root.dataset.wyLate = '1';
    mountGround(root, q, () => false, Promise.resolve());
  });
}

/** the sage's start past the river's end, windows, at most (0.7 at 2000x1200 with the strip at the river's end) */
const SAGE_MOST = 0.75;

/** (site-q7y, November 6, 2026; WOW) HIS FAMILY ON THE RIDE. Jack: "If we could have my family (my sister, my stepmom,
 *  my dad, the people who are prominently featured in the photographs), and then model out our horses and have us kind
 *  of walking through this area, I think that'd be awesome." (2026-10-08-islands-review-2:76). The island's riders ride
 *  the track under the rail the ride's length single file (N43; the phone: the open stretch), on their own clock
 *  (lab/_wyoming-room-riders.ts, its head says how). Mounted once the room is on its ground and the ride (the phone:
 *  the stretch) is within a window and a half (riders.bin, 1.3 MB, is fetched then). ?family=0: none. */
let familyArmed = false;
function armFamily(root: HTMLElement, q: URLSearchParams): void {
  if (familyArmed || q.get('family') === '0') return;
  // (N43) from 960 px up they ride the track the whole ride long, so the ride's part arms them; the phone's open stretch
  const open = (window.innerWidth >= 960 && q.get('famWhere') !== 'stretch' ? document.getElementById('ride') : null) ?? root.querySelector<HTMLElement>('[data-slot="open-ride"]');
  if (!open || typeof IntersectionObserver === 'undefined') return;
  familyArmed = true;
  const io = new IntersectionObserver((es) => {
    if (!es.some((e) => e.isIntersecting)) return;
    io.disconnect();
    import('../../lab/_wyoming-room-riders')
      .then(({ mountFamily }) => {
        // the room's strips may still be coming: a few tries, half a second apart
        let fam: ReturnType<typeof mountFamily> = null;
        const go = (n: number): void => {
          fam = mountFamily({ room: (window as unknown as { __room?: unknown }).__room, q });
          if (fam || n <= 0) return;
          window.setTimeout(() => go(n - 1), 500);
        };
        go(12);
        // laid in page px for this window's width: a new width lays them again (the column and the stretch move)
        let w = window.innerWidth, timer = 0;
        window.addEventListener('resize', () => {
          if (Math.abs(window.innerWidth - w) < 2) return;
          clearTimeout(timer);
          timer = window.setTimeout(() => { w = window.innerWidth; fam?.dispose(); fam = null; go(4); }, 600);
        });
      })
      .catch((e) => console.error(e));
  }, { rootMargin: '150% 0px 150% 0px' });
  io.observe(open);
  // (N43, November 6, 2026) THE WORDS OVER THE RIDERS. The file rides the track under the rail's words, and a dark
  // horse under a line of the dark ink took it to about 1:1 where it passed (the riders' helper, Dell, scroll 6,200:
  // p3 6.5-9.4:1 without a rider, 1.0-1.4 with one; a rider under a line across the track's middle 49-63% of a pass).
  // So while the ride is in the window the rail's words and the card's names carry the halo too, in the TRAIL'S OWN
  // TONE (_ink.ts --wy-ground, the painted band under the words): on the dust it is the dust and does not show, over a
  // horse it is a ring of dust round each letter. The card's frost and veil go there too (it blurred a rider passing
  // under it). Light ink (over a bush's shade) keeps no halo here. ?ridehalo=0: neither, as before.
  // (the proxy's walk of c7cc34d7) The ring smudged his family: over the fourth rider's black horse a grey blotch of
  // dust round the caption's letters, cutting into the riders. His family is the picture and a word a horse passes
  // under for a moment is not, so the ring is off by default (the card's frost still goes along the ride). ?ridehalo=1: the ring.
  const rideRing = q.get('ridehalo') === '1';
  const ride = document.getElementById('ride');
  if (ride && open === ride && q.get('ridehalo') !== '0') {
    let on = false;
    const look = (): void => {
      const r = ride.getBoundingClientRect(), now = r.bottom > 0 && r.top < window.innerHeight;
      if (now === on) return;
      on = now;
      railHalo('ride', on && rideRing ? 'ride' : null);
      cardOnOlive('ride', on);
    };
    look();
    window.addEventListener('scroll', look, { passive: true });
    window.addEventListener('resize', look);
  }
}

/** (site-gi44, N43) the halo's reasons (the river's span, the ride): the rail and the card carry data-wy-halo while any
 *  holds, the river's mode first (it chooses the inks over the water) */
const haloWhy = new Map<string, string>();
function railHalo(why: string, mode: string | null): void {
  if (mode) haloWhy.set(why, mode); else haloWhy.delete(why);
  const m = haloWhy.get('river') ?? haloWhy.get('ride');
  // (the closing screen's one ink, _page.ts footInk) the rail's alone: the card's names stand on the olive below it
  const end = haloWhy.get('end');
  for (const [i, el] of [document.querySelector<HTMLElement>('.room[data-room="wyoming"] .rail'), document.querySelector<HTMLElement>('[data-chapter-rail]')].entries()) {
    if (!el) continue;
    const mm = m ?? (i === 0 ? end : undefined);
    if (mm) el.dataset.wyHalo = mm; else delete el.dataset.wyHalo;
  }
}

/** (site-tjo, November 6) Closing the stretches moves all below them up the page, and Chrome's scroll anchoring did not
 *  follow, so a page that had already scrolled stayed where it was: /photography/wyoming/#fire (the chapter card's
 *  copied link) went plain once the WebGPU probe gave up (4 s: a loaded Mac's GPU), after the browser had put the page
 *  at the fire, and was left 2,176 px under it (arrive.mjs wyoming-hash). The window keeps what it shows: the address's
 *  place where it is in the window, else the first photograph in it. At the top of the page nothing moves. */
function keepPlace(root: HTMLElement, change: () => void): void {
  if (window.scrollY <= 0) return change();
  const seen = (e: Element | null): e is HTMLElement => { const r = e?.getBoundingClientRect(); return !!r && r.bottom > 0 && r.top < window.innerHeight; };
  const named = location.hash.length > 1 ? document.getElementById(decodeURIComponent(location.hash.slice(1))) : null;
  const el = seen(named) ? named : [...root.querySelectorAll('.scroll figure.photo')].find(seen) ?? null;
  const before = el?.getBoundingClientRect().top ?? 0;
  change();
  const by = el ? el.getBoundingClientRect().top - before : 0;
  if (Math.abs(by) >= 1) window.scrollBy({ top: by, behavior: 'instant' as ScrollBehavior });
}

/** (site-cbt, November 6, 2026; TASTE) THE CHAPTER CARD ON THE PLAIN OLIVE. The card (ChapterRail.astro) frosts what is
 *  behind it under a breath of a veil toward its words' contrast (8%), which on a picture adds nothing a visitor reads
 *  as a shape; on the page's flat olive (the first screen's rail, the plain page, the colophon's ground under the
 *  ground's foot) the frost has nothing to quiet and the veil is all there is: a darker patch with feathered edges
 *  round the three names (the proxy, after "it's the ugly dark box with the shadow on it. There's no need for that.",
 *  2026-10-02-australia-review-5:49). There the card has no veil and no frost ([data-wy-olive], _Wyoming.astro); the
 *  light ink keeps 5.2:1 on the olive by itself. ?wycard=veil: the veil everywhere, as before. Reasons are kept
 *  apart (the first screen, the plain page, the foot), and the card is on the olive while any holds. */
const olive = new Set<string>();
function cardOnOlive(why: string, on: boolean): void {
  const card = document.querySelector<HTMLElement>('[data-chapter-rail]');
  if (!card || new URLSearchParams(location.search).get('wycard') === 'veil') return;
  if (on) olive.add(why); else olive.delete(why);
  if (olive.size) card.dataset.wyOlive = [...olive].join(' ');
  else delete card.dataset.wyOlive;
}

function mountGround(root: HTMLElement, q: URLSearchParams, intent?: () => boolean, arrived?: Promise<void>): void {
  const cover = document.getElementById('cover') as HTMLImageElement | null;
  const figure = cover?.closest<HTMLElement>('figure') ?? null;
  const rail = root.querySelector<HTMLElement>('.rail');
  if (q.get('wycue') === 'old') document.documentElement.dataset.wycue = 'old';
  // (E25) a blur behind the words where their rings stood (_Wyoming.astro); ?wyhalo=ring: the rings, as before
  if (q.get('wyhalo') === 'ring') document.documentElement.dataset.wyhalo = 'ring';
  const scroll = root.querySelector<HTMLElement>('.scroll');
  if (!cover || !scroll) return;
  const desktop = matchMedia('(min-width: 960px)').matches;
  const railW = desktop && rail ? rail.getBoundingClientRect().width : 0;
  // the x-range the rail's words can stand in: its inner block's content box (the fixed rail, so window px)
  const inner = rail?.querySelector<HTMLElement>('.rail__inner') ?? rail;
  let words = { left: 28, right: Math.max(60, railW - 28) };
  if (inner && railW > 0) { const r = inner.getBoundingClientRect(), cs = getComputedStyle(inner); words = { left: r.left + parseFloat(cs.paddingLeft), right: r.right - parseFloat(cs.paddingRight) }; }
  const inks = rail && railW > 0 ? createInks(rail, document.querySelector<HTMLElement>('[data-chapter-rail]')) : null;
  const col = scroll.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  // The first screen (seventh builder; he asked for the placement every other room uses): the
  // photograph stands in the column, its left edge at the rail's right, on the page (it scrolls like any other); the
  // rail stands on the page's plain ground tone (#wy-railground, the page's own colour). At the first scroll, if the
  // scene is ready, `grow(true)` takes the photograph to the whole window: the figure is fixed over the window and
  // moved right by the rail's width, the picture inside it placed where the column showed it, and both transforms run
  // to none on the compositor (GROW ms); the move's clock starts after. `grow(false)` is the way back.
  // (r10-wyroom) and the bar stands on the same tone: the panel's second layer is the band from the window's top to
  // the photograph's (the site bar's 56 px), the whole width, so the strips drawn under the photograph (the river at
  // the page's top) are not seen through the bar before the move; grow hides the panel with the rail's column.
  const panel = document.getElementById('wy-railground');
  // (review 10) and the site bar's shade (SiteBar.astro, over="scene") off while that tone stands under it: on at the
  // grow to the whole window (the scene comes under the bar), off again at the way back. ?barground=old: always on.
  const bar = document.querySelector<HTMLElement>('[data-sitebar]');
  const shade = (on: boolean): void => { if (bar) bar.dataset.shade = on || q.get('barground') === 'old' ? 'on' : 'off'; };
  shade(false);
  const barH = figure?.parentElement ? Math.max(0, Math.round(figure.parentElement.getBoundingClientRect().top + window.scrollY)) : 0;
  // (call 8c) where the column is capped short of the window's width and centred right of the rail (Room.astro,
  // --col-x), the tone stands in the gaps either side of the photograph too: the first layer to the column's left edge
  // (the rail's width elsewhere), a third over the gap at its right (none elsewhere)
  const gapR = Math.max(0, document.documentElement.clientWidth - col.right);
  if (panel) {
    panel.style.setProperty('--wy-rail', `${railW > 0 ? col.left : 0}px`);
    panel.style.setProperty('--wy-gap', `${gapR > 0.5 ? gapR : 0}px`);
    panel.style.setProperty('--wy-bar', q.get('barground') === 'old' ? '0px' : `${barH}px`);
    panel.hidden = railW <= 0;
  }
  const GROW = 500, EASE = 'cubic-bezier(0.45, 0, 0.2, 1)';
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  // the rail's ground under its words on the first screen: the plain tone (rgb(111, 106, 85)), then the photograph
  const frame = frameRGB(), frameY = lum(frame[0], frame[1], frame[2]);
  const plain = { top: 0, h: window.innerHeight, lo: frameY, hi: frameY, sl: 1, sd: 0, mean: frame };
  /** (November 30) the photograph over the whole window: its 16:9 band filling it, the frame the move's films begin on
   *  (with his whole 3:2 frame filling it instead, the film's first frame was 6.7% larger at 2000 x 1200, and 63 px
   *  lower at 1920 x 1080, than the photograph dissolving over it). `iw`: the picture's own width, px */
  const whole = (W: number, H: number, iw: number): { s: number; x0: number; y0: number } => {
    const r = iw / BEND_BAND.width, s = Math.max(W / (BEND_BAND.width * r), H / (BEND_BAND.height * r));
    return { s, x0: (W - iw * s) / 2, y0: H / 2 - (BEND_BAND.top + BEND_BAND.height / 2) * r * s };
  };
  const coverBand = (full: boolean): void => {
    if (!inks) return;
    if (!full || !cover.naturalWidth) return inks.setCover(plain);
    const W = window.innerWidth, H = window.innerHeight, { s, x0, y0 } = whole(W, H, cover.naturalWidth);
    inks.setCover(measure(cover, -x0 / s, -y0 / s, railW / s, H / s, 0, H) ?? plain);
  };
  coverBand(false);
  let growRun = 0;
  const anims: Animation[] = [];
  const grow = async (full: boolean): Promise<void> => {
    const run = ++growRun;
    for (const a of anims.splice(0)) a.cancel();
    // (December 1) a phone grows too: its photograph stands under the title, 190 px down a 390 x 844 window, and the
    // move's film begins on the band over the whole window, so without the grow the two never lined up (on main as
    // well; with his 3:2 cover the band was 18% smaller besides). ?phonegrow=0: as before
    if (!figure || !cover.naturalWidth || (railW <= 0 && q.get('phonegrow') === '0')) return;
    const W = document.documentElement.clientWidth, H = document.documentElement.clientHeight, iw = cover.naturalWidth, ih = cover.naturalHeight;
    // the column the photograph stands in: from the rail's right to the window's, or capped and centred between them
    // on a wide window (call 8c: Room.astro, --col-x)
    const c = scroll.getBoundingClientRect(), colL = c.left, colW = c.width;
    const { s: s0, x0, y0 } = whole(W, H, iw), s1 = Math.max(colW / iw, H / ih);
    // where the column's block stands in the window (under the site bar, components/SiteBar.astro: 56 px down at the top)
    const top0 = figure.parentElement ? Math.round(figure.parentElement.getBoundingClientRect().top) : 0;
    // over the window, the picture laid out at its whole-window size; `rest` puts both where the column shows them
    figure.style.cssText += `;position:fixed;left:0;top:0;width:${W}px;height:${H}px;right:auto;bottom:auto`;
    cover.style.cssText += `;position:absolute;left:${x0}px;top:${y0}px;width:${iw * s0}px;height:${ih * s0}px;max-width:none;object-fit:fill;transform-origin:0 0`;
    const restF = `translate(${colL}px, ${top0}px)`, restI = `translate(${(colW - iw * s1) / 2 - x0}px, ${(H - ih * s1) / 2 - y0}px) scale(${s1 / s0})`;
    const frames = (rest: string): Keyframe[] => (full ? [{ transform: rest }, { transform: 'none' }] : [{ transform: 'none' }, { transform: rest }]);
    // a column short of the window's right: at rest the window-wide figure would show the picture's crop in the gap
    // beyond it (from 2560 x 1440 and narrower the figure's right edge is past the window's), so its clip is the
    // column's there and opens to the window with the move
    const clipR = W - colL - colW > 0.5 ? W - colW : 0;
    const figFrames = (): Keyframe[] => {
      const k = frames(restF);
      if (clipR > 0) for (const f of k) f.clipPath = f.transform === 'none' ? 'inset(0px 0px 0px 0px)' : `inset(0px ${clipR}px 0px 0px)`;
      return k;
    };
    if (!full && panel && railW > 0) panel.hidden = false;
    shade(full);
    if (full) coverBand(true);
    if (!still) {
      const opts: KeyframeAnimationOptions = { duration: GROW, easing: EASE, fill: 'both' };
      anims.push(figure.animate(figFrames(), opts), cover.animate(frames(restI), opts));
      await Promise.all(anims.map((a) => a.finished)).catch(() => undefined);
      if (run !== growRun) return;
    }
    if (full) { for (const a of anims.splice(0)) a.cancel(); if (panel) panel.hidden = true; return; }
    // back in the column: the layout's own place again (the same picture, the same pixels)
    for (const k of ['position', 'left', 'top', 'width', 'height', 'right', 'bottom']) figure.style.removeProperty(k);
    for (const k of ['position', 'left', 'top', 'width', 'height', 'max-width', 'object-fit', 'transform-origin']) cover.style.removeProperty(k);
    for (const a of anims.splice(0)) a.cancel();
    coverBand(false);
  };
  // The ground's height: the page down to the colophon (October 21, 2026: the room ends, as every room does, with its
  // colophon and the way on, on the page's plain olive under the ground; ?end=old hides it and the ground is the whole
  // page, as before). The ground's last window, where the ending tilts to the range, is the window above it.
  const colophon = root.querySelector<HTMLElement>('#colophon');
  const colTop = colophon && colophon.getClientRects().length ? Math.round(colophon.getBoundingClientRect().top + window.scrollY) : 0;
  const height = colTop > 0 ? colTop : document.documentElement.scrollHeight;
  const sections = (): Record<string, [number, number]> =>
    Object.fromEntries([...root.querySelectorAll<HTMLElement>('section[data-visit]')].map((s) => { const r = s.getBoundingClientRect(); return [s.id, [Math.round(r.top + scrollY), Math.round(r.bottom + scrollY)]]; }));
  Object.assign(window as unknown as Record<string, unknown>, { __wyRoom: { height, railW, words, column: [col.left, col.width], sections, heightNow: () => document.documentElement.scrollHeight } });
  const skip = q.get('tilt') === '0';
  // (wyend) The ground's edge over the olive: the sage goes into it as into a low haze over the ground's last few
  // hundred px (_edge.ts), over the strips and the ending's picture alike, under the rail. ?wyedge=old: the straight
  // line, as before; ?wyedge=lakes: the edge's first version.
  const edge = colTop > 0 && q.get('wyedge') !== 'old' && root.parentElement
    ? mountEdge({ foot: colTop, width: document.documentElement.clientWidth, height: window.innerHeight, words: railW > 0 ? words : undefined, parent: root.parentElement, before: root, look: q.get('wyedge') })
    : null;
  // the river ends where the bank's rows begin: the water's east edge, at the photographs' right edge (it runs
  // obliquely: further left it ends sooner, under the fishing row), arrives just above the caterpillar's slot
  const cat = scroll.querySelector<HTMLElement>('[data-slot="caterpillar"]');
  // (November 30: at the place the arrival's films were recorded for, whatever the rows above it or wherever Jack puts
  // the strip. The river's end sets the ground's top, v0, and a film plays only where the window's part of it is inside
  // its frame: with the strip further down, the move into the river fell back to the live draw. A strip above it ends
  // the river there, as before: the twig is never over water.)
  const catTop = ((r) => (r && r.height > 0 ? r.top + scrollY - 24 : Infinity))(cat?.getBoundingClientRect());
  const recorded = desktop ? windowGuess().waterEnd : undefined;
  const waterEnd = recorded && { x: col.right - 24, y: Math.min(catTop, recorded.y) };
  // the ordinary sage begins under the caterpillar photograph (the frame after the strip), a little past its middle:
  // the open band the drawn caterpillar crosses holds the cleared bank and its few big shrubs, and nothing else
  // (the next photograph down the page, if it stands close under the strip)
  const catPhoto = cat && [...scroll.querySelectorAll<HTMLElement>('figure.photo img')].find((i) => cat.compareDocumentPosition(i) & Node.DOCUMENT_POSITION_FOLLOWING && i.getBoundingClientRect().top - cat.getBoundingClientRect().bottom < 400);
  // (at most SAGE_MOST windows past the river's end, or a strip far down the room would leave the rows above it bare)
  const sageMost = waterEnd ? waterEnd.y + SAGE_MOST * document.documentElement.clientHeight : Infinity;
  const sageLine = !desktop ? undefined : ((r) => (r && r.height > 0 ? Math.min(sageMost, r.top + scrollY + r.height * 0.55) : Number.isFinite(sageMost) ? sageMost : undefined))(catPhoto?.getBoundingClientRect());
  // (November 30: past the bank the strip is in the sage itself, and its twig, its words and he were lost in the bushes:
  // the sage is kept out of the strip there, as it is out of the bank. ?catbare=0: not)
  const bare = cat && q.get('catbare') !== '0' ? ((r) => (r.height > 0 && r.bottom + scrollY > (sageLine ?? 0) ? { x0: r.left, y0: r.top + scrollY - 6, x1: r.right, y1: r.bottom + scrollY + 6 } : undefined))(cat.getBoundingClientRect()) : undefined;
  if (bare && cat) cat.dataset.wyBare = '';
  // the ride's title, in the scene: its ink from the painted ground under its words. At its size 3:1 is the measure:
  // the light ink keeps that on ground whose luminance is under 0.287, so light unless the ground's mean is over it
  const titleEl = scroll.querySelector<HTMLElement>('[data-wy-title]');
  const titleBox = (): { x: number; y: number; w: number; h: number } | null => { if (!titleEl) return null; const r = titleEl.getBoundingClientRect(); return r.width > 0 ? { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height } : null; };
  const titleShare = new Map<number, [number, number, number]>();
  const titleInk = (k: number, top: number, h: number, canvas: HTMLCanvasElement): void => {
    const b = titleBox();
    if (!titleEl || !b || top + h <= b.y || top >= b.y + b.h) return;
    const y0 = Math.max(b.y, top), y1 = Math.min(b.y + b.h, top + h);
    const m = measure(canvas, b.x * dpr, (y0 - top) * dpr, b.w * dpr, (y1 - y0) * dpr, y0, y1 - y0);
    if (!m) return;
    titleShare.set(k, [lum(m.mean[0], m.mean[1], m.mean[2]), m.hi, y1 - y0]);
    let Y = 0, hi = 0, n = 0;
    for (const [l, h97, w] of titleShare.values()) { Y += l * w; hi = Math.max(hi, h97); n += w; }
    titleEl.dataset.wyInk = Y / n > 0.287 ? 'dark' : 'light';
    Object.assign(window as unknown as Record<string, unknown>, { __wyTitle: { mean: Y / n, hi, ink: titleEl.dataset.wyInk } });
  };
  // (site-t3z, November 6, 2026) THE TOYS' CUES. Each "Click the ..." line stands in the page where its toy is, as in
  // every room, never fixed to the window (Jack, N5:47: "I don't want it to chase you as you scroll"): the caterpillar's
  // at his strip's upper left (lab/_wyoming-caterpillar.ts, title 'line'), the fire's under its ring (below, the
  // evening). The caterpillar's takes its ink from the painted ground under its words at 4.5:1 (at 16 px; the ride's
  // title, at 44 px, takes 3:1): of the light and the dark ink, the one that keeps more contrast on 97% of the pixels
  // (_ink.ts measure: the 3rd and 97th percentiles). Until a strip under it is drawn, the light ink (the plain olive's).
  const cueEls = [...scroll.querySelectorAll<HTMLElement>('.wy-cat__title, [data-wy-call]')];
  const cueSeen = new Map<HTMLElement, Map<number, [number, number]>>();
  const cueInk = (k: number, top: number, h: number, canvas: HTMLCanvasElement): void => {
    for (const el of cueEls) {
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) continue;
      const b = { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height };
      if (top + h <= b.y || top >= b.y + b.h) continue;
      const y0 = Math.max(b.y, top), y1 = Math.min(b.y + b.h, top + h);
      const m = measure(canvas, b.x * dpr, (y0 - top) * dpr, b.w * dpr, (y1 - y0) * dpr, y0, y1 - y0);
      if (!m) continue;
      const seen = cueSeen.get(el) ?? new Map<number, [number, number]>();
      seen.set(k, [m.lo, m.hi]);
      cueSeen.set(el, seen);
      let lo = 1, hi = 0;
      for (const [l, u] of seen.values()) { lo = Math.min(lo, l); hi = Math.max(hi, u); }
      const light = (LIGHT.y + 0.05) / (hi + 0.05), dark = (lo + 0.05) / (DARK.y + 0.05);
      // (site-ra46, November 6, 2026) his "the white is kind of jarring because the text on the left side is black"
      // (shot 13): the cue takes the rail's dark ink always, and where the ground under it is too dark for that ink
      // alone (under 4.5:1 on 97% of its pixels: the bush's shade), the dark ink's pale halo (_ink.ts DARK.halo), as the
      // rail's lines have over the river. ?wycue=old: the lighter or darker of the two inks, at 24 px, as before.
      // (the proxy, November 6) the fire's cue stands alone in the column's middle on the evening's brown ground, far from
      // the rail: there it takes whichever ink holds better (the dark one was 1.66:1 there at 17 px), with that ink's
      // halo where neither reaches 4.5:1. ?firecue=dark: the dark ink, as before
      if (el.matches('[data-wy-call]')) { if (q.get('firecue') === 'dark') continue; const k = dark >= light ? 'dark' : 'light'; el.dataset.wyInk = k; if ((k === 'dark' ? dark : light) < 4.5) el.dataset.wyHalo = ''; else delete el.dataset.wyHalo; }
      else if (q.get('wycue') === 'old') el.dataset.wyInk = dark > light ? 'dark' : 'light';
      else { el.dataset.wyInk = 'dark'; if (dark < 4.5) el.dataset.wyHalo = ''; else delete el.dataset.wyHalo; }
      Object.assign(window as unknown as Record<string, unknown>, { __wyCues: cueEls.map((e) => ({ ink: e.dataset.wyInk ?? '', text: e.textContent?.slice(0, 40) })), __wyCueKeeps: { light: +light.toFixed(2), dark: +dark.toFixed(2) } });
    }
  };
  // the rail's block in the window (it is fixed): its words' x-range, from its first line's top to its last line's foot
  const block = (): { x: number; y: number; w: number; h: number } | null => {
    if (!inner || railW <= 0) return null;
    let y0 = 1e9, y1 = -1e9;
    for (const e of inner.querySelectorAll<HTMLElement>('h1, p, li, summary, svg, text')) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.height > 0) { y0 = Math.min(y0, r.top); y1 = Math.max(y1, r.bottom); } }
    if (y1 <= y0) return null;
    return { x: words.left, y: y0, w: words.right - words.left, h: y1 - y0 };
  };
  // the evening (lab/_wyoming-room-night.ts): through the ride's last rows the day goes to the low sun, sunset, blue
  // dusk, and it is night as #fire's open stretch arrives; the fire stands in that stretch, in the column's middle
  {
    const H = document.documentElement.clientHeight;
    const open = scroll.querySelector<HTMLElement>('[data-slot="open-fire"]');
    const r = open?.getBoundingClientRect();
    if (r && r.height > 0 && desktop) {
      const top = r.top + scrollY;
      const fire = { x: col.left + col.width * 0.5, y: top + r.height * 0.6 };
      // (site-t3z) the fire's cue, "Click the fire" (_Wyoming.astro [data-wy-call], the lab strip's words, as the lab's
      // _WyomingFire.astro has them): centred under the ring of stones, on the clearing's bare ground (CALL_BELOW px
      // under the fire's foot: the ring's 0.8 m at the room's 100 px a metre, seen at 45 degrees, and a gap), in the
      // page, so it goes with the page; shown only where the fire is (never on the plain page or under 960 px)
      const call = open?.querySelector<HTMLElement>('[data-wy-call]');
      if (call && q.get('firecall') !== '0') {
        call.style.left = `${fire.x - (r.left + scrollX)}px`;
        call.style.top = `${fire.y - top + CALL_BELOW}px`;
        call.dataset.on = '';
      }
      // (tenth builder; at his third scroll he noted that all his photographs were taken by day) No night on the page. The ground
      // is full day to the ride's foot (its last block, over the fire's open stretch: "Talking with a wrangler" until
      // Jack cut it, November 29; the gate's range drawn now); from there the sun gets lower, and it is sunset a little
      // above the fire and stays so to the foot.
      // ?night=full: the evening as first built (low sun, sunset, dusk, night under the moon).
      // (the last photograph or the gate's range above the fire's stretch, in whatever part: the arranging page)
      const last = [...scroll.querySelectorAll<HTMLElement>('figure.photo img, [data-gatepen]')].map((e) => e.getBoundingClientRect()).filter((b) => b.height > 0 && b.bottom + scrollY <= top + 1).map((b) => b.bottom + scrollY);
      const from = last.length ? Math.max(...last) : top;
      const to = Math.max(from + 0.4 * H, fire.y - 0.12 * H);
      // (site-u2c, November 6, 2026; TASTE) THE SUNSET UNDER THE FIRE'S PHOTOGRAPHS. The sunset holds to the foot, so
      // the ground beside and between the eight family photographs of the fire was its full, saturated orange. His
      // bar for the ground under photographs: "it's not too bright, it's not there's not too much contrast, it's kind
      // of desaturated" (2026-10-05-holy-cities-review-2:25). ?wysun=half (the default): over the fire's rows the light
      // is held half way from the low sun to the sunset, full sunset in the open stretches either side (the fire's
      // clearing, and the foot, where the ending's recording is graded to the sunset); ?wysun=open: the low sun under
      // the rows, the sunset only in the open stretches; ?wysun=full: the sunset everywhere, as before. Each change
      // is ramped over a quarter window either side of the rows' edges, by the page's place (no clock).
      const rows = [...scroll.querySelectorAll<HTMLElement>('figure.photo')].map((f) => f.getBoundingClientRect()).filter((b) => b.height > 0 && b.top + scrollY >= top - 1);
      const sun = q.get('wysun') ?? 'half';
      const cap = rows.length && (sun === 'half' || sun === 'open')
        ? { y0: Math.min(...rows.map((b) => b.top)) + scrollY, y1: Math.max(...rows.map((b) => b.bottom)) + scrollY, stage: sun === 'open' ? 1 : 1.5, ramp: 0.25 * H }
        : null;
      Object.assign(window as unknown as Record<string, unknown>, { __wySun: { sun, cap } });
      if (q.get('night') === 'full') setEvening({ stops: [top - 3.7 * H, top - 2.7 * H, top - 1.8 * H, top - 0.95 * H, top - 0.2 * H], fire, full: true });
      else setEvening({ stops: [from, from + (to - from) * 0.5, to, to + 1e6, to + 2e6], fire, cap });
    } else setEvening(null);
  }
  root.dataset.wy = 'loading';
  if (inks) window.addEventListener('scroll', inks.update, { passive: true });
  // Under the ground's foot the rail stands on the plain olive, as on the first screen, where only the light ink holds
  // (no dark ink reaches 4.5:1 on it): each of the rail's lines whose middle is under the ground's edge takes the light
  // ink ([data-wy-foot-ink], _Wyoming.astro). The lines still over the ground keep the ink chosen from it: under the
  // rail the strips carry the riders' track, pale dust down to the foot, where the dark ink holds. And going on
  // down from the ending, its picture (laid on the page over the ground's last window, lab/_wyoming-room-ending.ts) goes
  // up under the rail: a line over its land (from the far forest under the range down: the trees, the sage at sunset)
  // takes the light ink too, which holds there and the dark does not; over its sky and the range the rail's ink stands.
  // The line between is in his bend pose, where the ending ends (BEND_POSE: its horizon through the lens the window
  // gives it, as the room's move does), 4.7 degrees over the horizon: measured on the held frame at 2000 x 1200 (rows
  // over it hold the dark ink on 79 to 100 % of their pixels, rows under it the light on 69 to 100 %).
  if (inner && railW > 0 && colTop > 0) {
    // (and the chapter card's names, at the rail's foot in the same column: _Wyoming.astro)
    const footLines = [...inner.querySelectorAll<HTMLElement>('h1, p, li, summary, .wy-rail__day'), ...document.querySelectorAll<HTMLElement>('.chapters__link')];
    const inkEdge = edge?.inkEdge;
    const islandEl = document.getElementById('island');
    const LAND_DEG = 4.7;
    const horizon = (): number => {
      const H = window.innerHeight, f = BEND_POSE.focalPx * Math.max(window.innerWidth / BEND_BAND.width, H / BEND_BAND.height);
      // (pitch under 0 looks down: the horizon above the middle); then up to where the land begins
      return H / 2 + f * Math.tan((BEND_POSE.pitch * Math.PI) / 180) - f * Math.tan((LAND_DEG * Math.PI) / 180);
    };
    Object.assign(window as unknown as Record<string, unknown>, { __wyFootInk: { horizon } });
    let any = false;
    // (N42 at the closing screen, November 6) ONE INK over the ending's picture: the lines over its land took the light
    // ink and those over its sky and range the dark, so the rail stood half white, half black at the closing screen (the
    // white beside the black Jack did not like in shot 13), and at his laptop and Dell, where the whole block is over
    // the range, the lowest lines' dark ink stood at 2.7 to 4.0:1 on the range's mauve. Now every line keeps the rail's
    // ink (dark there). The day block (the sun's path, the peaks, the hour's lines: low in the sundown's sky, over the
    // range and the trees, where no ink holds alone) goes quiet while the rail is over the picture: it fades out, as
    // the closing screen is the picture's, and the hour it named was whichever photograph the way down last passed (10
    // August 8:09 pm, the fire's 7:31 pm or 12 August 8:49 pm "Sun 4 degrees below the horizon" under a sun still over
    // the range). (The proxy's walk of c7cc34d7: the pale ring round those lines, c0ce9f86, read as outlined letters at
    // the Dell.) Under the picture, on the olive, the light ink as before. ?endink=ring: the ring and the day block
    // kept; ?endink=split: as before (light lines over the land).
    const endMode = q.get('endink') === 'split' ? 'split' : q.get('endink') === 'ring' ? 'ring' : 'quiet';
    const endOne = endMode !== 'split';
    const railEl = document.querySelector<HTMLElement>('.room[data-room="wyoming"] .rail');
    const footInk = (): void => {
      // (wyend) the edge where the olive covers most of the rail's words' column, in the soft edge (_edge.ts)
      const edge = (inkEdge ?? colTop) - window.scrollY;
      const scene = islandEl && document.documentElement.dataset.wyEnding === 'on' ? islandEl.getBoundingClientRect() : null;
      const sceneUp = scene && scene.top < 0.5 ? scene : null; // (held at the foot, or gone up the page)
      if (edge > window.innerHeight && !sceneUp && !any) return;
      any = false;
      const hz = sceneUp ? sceneUp.top + horizon() : Infinity;
      let onScene = false;
      for (const e of footLines) {
        const r = e.getBoundingClientRect();
        const mid = (r.top + r.bottom) / 2;
        // over the ending's picture (wherever it stands in the window): light only over its land (?endink=split), else the rail's ink
        const overScene = scene !== null && scene.bottom > 0 && mid >= scene.top && mid < scene.bottom;
        if (overScene && r.height > 0) onScene = true;
        const light = r.height > 0 && (overScene ? !endOne && sceneUp !== null && mid > hz : mid > edge);
        if (light) { any = true; if (e.dataset.wyFootInk === undefined) e.dataset.wyFootInk = ''; } else if (e.dataset.wyFootInk !== undefined) delete e.dataset.wyFootInk;
      }
      if (endOne) {
        if (endMode === 'ring') railHalo('end', onScene ? 'end' : null);
        else if (railEl) {
          // the chapter card goes quiet with the day block (the proxy's walk of e2ba807a, G2: at the hold it was there
          // or not by a few pixels, by ChapterRail's own foot rule, and faded in over the reversed film)
          const card = document.querySelector<HTMLElement>('.room[data-room="wyoming"] .chapters');
          for (const el of [railEl, card]) if (el) { if (onScene) el.dataset.wyEndQuiet = ''; else delete el.dataset.wyEndQuiet; }
        }
        if (onScene) any = true;
      }
    };
    footInk();
    window.addEventListener('scroll', footInk, { passive: true });
    // (site-cbt) under the ground's foot the card's names stand on the olive (each foot-inked): no veil there either
    const cardNames = [...document.querySelectorAll<HTMLElement>('.chapters__link')];
    const footCard = (): void => cardOnOlive('foot', cardNames.length > 0 && cardNames.every((e) => e.dataset.wyFootInk !== undefined));
    footCard();
    window.addEventListener('scroll', footCard, { passive: true });
    new MutationObserver(footInk).observe(document.documentElement, { attributes: true, attributeFilter: ['data-wy-ending'] });
  }
  // (wyfilm) the first scroll's move as a film (lab/_wyoming-room-film.ts), fetched now while the photograph is up, laid
  // beside the engine's window; null (the live move) where no film holds this window's part, or ?wyfilm=0
  const islandEl = document.getElementById('island');
  const film = islandEl?.parentElement && !skip ? mountFilm(islandEl.parentElement, { W: window.innerWidth, H: window.innerHeight, dpr: Math.min(window.devicePixelRatio || 1, 2), waterEnd }, q) : null;
  Object.assign(window as unknown as Record<string, unknown>, { __wyFilm: film });
  startRoom({
    film,
    v0: film?.v0,
    rideEl: document.getElementById('wy-ground') as HTMLElement,
    height,
    boxes: false,
    rail: railW > 0 ? words : undefined,
    waterEnd,
    sageLine,
    bare,
    // (r10-wymount) the room starts while the arrival's move is still running on the compositor (afterLaunch): a
    // scroll kept from the arrival, or made in it, grows the photograph once the overlay has gone, not under it
    grow: arrived ? async (full: boolean) => { await arrived; return grow(full); } : grow,
    intent,
    skipMove: skip,
    // the photographs (opaque over the ground): the river's water is not painted under them
    covers: () => [...scroll.querySelectorAll<HTMLElement>('figure.photo img')].map((i) => { const r = i.getBoundingClientRect(); return { x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height }; }).filter((r) => r.w > 0 && r.h > 0),
    // over the river: the ink by the water under the rail's words (and, only with ?calm=1, the dark slick under them, which he objected to)
    onRiver: (river) => {
      if (!inks) return;
      let riverEnd = Infinity;
      // (site-jjr, November 6, 2026) THE AIR OVER THE BAR (_air.ts): from where the water under the rail's words'
      // column first wets (less AIR_LEAD) to just past its last wet row (the earliest and the latest across the column,
      // the waterline runs obliquely), and every line over it takes the dark ink (a point under the air does not
      // count as water, below). ?railair=0: none, as before.
      // (site-gi44, November 6, 2026) NO AIR BY DEFAULT. His review of the air: "the left side of the bar is a lighter
      // color. And that even also happens during the river transition and on the actual river, which we need to fix.
      // We need it to just be in front of the water. There shouldn't be this bar separating it off." (2026-11-06-
      // morning-review, shots 11 and 12). So the rail's words stand straight on the water, and hold by their ink and a
      // halo instead: over the river's span (where the air was) every line takes the light ink, as on the cover's
      // olive just above, ringed close by the river's deep blue-black (_ink.ts LIGHT.halo; _Wyoming.astro
      // [data-wy-halo]), as a map's labels stand on its imagery: on the water the ring is the water's own tone and
      // hardly shows, on the bar's pale stones it is what the words stand on. One ink for the whole block, so no line
      // turns black beside a white one (his N42: "the white is kind of jarring because the text on the left side is
      // black"). ?railhalo=ground: each line the ink of what is under it (light on the water, dark on the bar and the
      // bank), its halo the opposite tone; ?railhalo=0: neither, as before the air; ?railair=1: the air, as this morning.
      const haloMode = q.get('railair') === '1' ? '0' : (q.get('railhalo') ?? 'map');
      let air: Air | null = null;
      let span: { from: number; to: number } | null = null;
      if (root.parentElement && (q.get('railair') === '1' || haloMode !== '0')) {
        let y0 = Infinity, y1 = -Infinity;
        for (let i = 0; i <= 6; i++) {
          const x = words.left + ((words.right - words.left) * i) / 6;
          let firstY = Infinity, wetY = -Infinity;
          for (let y = 0; y < 6000; y += 8) { const d = river.at(x, y).depth; if (d > 0) { wetY = y; if (y < firstY) firstY = y; } }
          if (wetY > 0) { y0 = Math.min(y0, firstY); y1 = Math.max(y1, wetY); }
        }
        if (Number.isFinite(y0) && Number.isFinite(y1) && y1 > y0) {
          const n = (k: string, d: number): number => (q.has(k) && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
          span = { from: Math.max(0, y0 - n('railairLead', AIR_LEAD)), to: y1 + AIR_PAST };
          if (q.get('railair') === '1') {
            air = mountAir({ from: span.from, to: span.to, right: railW, parent: root.parentElement, before: root, blur: n('railairBlur', AIR_BLUR), veil: n('railairVeil', AIR_VEIL) });
            Object.assign(window as unknown as Record<string, unknown>, { __wyAir: { top: air.top, full: air.full, end: air.end, foot: air.foot } });
          }
          Object.assign(window as unknown as Record<string, unknown>, { __wyHaloSpan: { ...span, mode: haloMode } });
        }
      }
      // the halo is on while any of the block stands over the river's span (document y), the card with it: and the
      // card's frost and veil go there, as on the plain olive (cardOnOlive), since over the water they made a paler box
      let haloOn = false;
      const setHalo = (on: boolean): void => {
        if (on === haloOn) return;
        haloOn = on;
        railHalo('river', on ? haloMode : null);
        // (E25) the card keeps its frost over the river (a blur in place of its names' rings); ?wyhalo=ring: as before
        if (q.get('wyhalo') === 'ring') cardOnOlive('river', on);
      };
      // any: some of the rail's column (its wordmark to its card) stands over the span; mid: the block's middle does
      const overSpan = (b: { y: number; h: number }): { any: boolean; mid: boolean } => {
        if (!span) return { any: false, mid: false };
        const m = window.scrollY + b.y + b.h / 2;
        return { any: window.scrollY < span.to && window.scrollY + window.innerHeight > span.from, mid: m >= span.from && m <= span.to };
      };
      const lay = (): void => {
        if (q.get('calm') !== '1') return;
        if (window.scrollY > riverEnd) return;
        const b = block();
        river.setCalm(b ? [{ x: b.x - 14, y: b.y - 12, w: b.w + 28, h: b.h + 24 }] : []);
      };
      lay();
      window.addEventListener('scroll', lay, { passive: true });
      window.addEventListener('resize', lay);
      new MutationObserver(lay).observe(rail as HTMLElement, { subtree: true, childList: true, characterData: true });
      // the share of a window rectangle that stands over water (deeper than `deep`, m)
      const wetShare = (x: number, y: number, w: number, h: number, deep = 0.1): number => {
        let wet = 0, n = 0;
        for (let j = 0; j <= 4; j++) for (let i = 0; i <= 4; i++) { n++; const py = window.scrollY + y + (h * j) / 4; if (river.at(x + (w * i) / 4, py).depth > deep && !(air && air.cover(py) >= 0.5)) wet++; }
        return wet / n;
      };
      // where the waterline crosses the block, each line takes the ink of what is under it (light on the slicked
      // water, dark on the bar and the bank); with the block all on water or all off it, the rail's one ink stands
      const lines = (): HTMLElement[] => [...(inner as HTMLElement).querySelectorAll<HTMLElement>('h1, p, li, summary, .wy-rail__day')];
      let own: HTMLElement[] = [];
      const perLine = (mixed: boolean): void => {
        for (const e of own) { e.style.removeProperty('--ink'); e.style.removeProperty('--ink-muted'); e.style.removeProperty('--accent'); e.style.removeProperty('--wy-halo'); }
        own = [];
        if (!mixed) return;
        for (const e of lines()) {
          const r = e.getBoundingClientRect();
          if (r.width <= 0 || r.height <= 0) continue;
          const k = wetShare(r.left, r.top, r.width, r.height) >= 0.5 ? LIGHT : DARK;
          e.style.setProperty('--ink', k.ink); e.style.setProperty('--ink-muted', k.muted); e.style.setProperty('--accent', k.accent); e.style.setProperty('--wy-halo', k.halo);
          own.push(e);
        }
      };
      // the chapter card's names, at the rail's foot below the block: over the river each takes the ink of what is
      // under it, as a line does where the waterline crosses the block (the block can stand all on water while the
      // foot stands on the bar); off the water the rail's one ink stands (_ink.ts gives it to the card). Water reads
      // dark only where it is deep (1.2 to 1.6 m under the card at the bend, measured at 2000 x 1200): over the
      // shallows the pale stones show through (0.2 to 0.4 m), and the dark ink holds there (NAME_DEEP)
      const NAME_DEEP = 0.6;
      const names = [...document.querySelectorAll<HTMLElement>('.chapters__link')];
      const card = document.querySelector<HTMLElement>('[data-chapter-rail]');
      let named = false;
      const nameInks = (blockWet: number, force?: 'light' | 'dark'): void => {
        const ws = names.map((a) => { if (force) return force === 'light' ? 1 : 0; const r = a.getBoundingClientRect(); return r.width > 0 && r.height > 0 ? wetShare(r.left, r.top, r.width, r.height, NAME_DEEP) : 0; });
        if (blockWet <= 0 && !ws.some((w) => w > 0)) {
          if (named) {
            for (const a of names) { a.style.removeProperty('--ink'); a.style.removeProperty('--ink-muted'); a.style.removeProperty('--accent'); a.style.removeProperty('--wy-halo'); delete a.dataset.nameInk; }
            if (card && rail?.dataset.wyInk) card.dataset.names = rail.dataset.wyInk;
          }
          named = false;
          return;
        }
        const sides = new Set<string>();
        names.forEach((a, i) => {
          const light = ws[i] >= 0.5;
          const k = light ? LIGHT : DARK;
          a.style.setProperty('--ink', k.ink); a.style.setProperty('--ink-muted', k.muted); a.style.setProperty('--accent', k.accent); a.style.setProperty('--wy-halo', k.halo);
          a.dataset.nameInk = '';
          sides.add(light ? 'light' : 'dark');
        });
        // the card's breath of a veil toward the names' side, none where they stand on both (ChapterRail.astro)
        if (card) card.dataset.names = sides.size === 1 ? [...sides][0] : 'none';
        named = true;
      };
      inks.setWater(() => {
        const b = block();
        if (!b) { setHalo(false); return null; }
        const at = overSpan(b);
        setHalo(at.any);
        // (site-gi44) the map's halo: one ink for the rail and the card's names while the column is over the river's
        // span: the light while the block's middle is over it, then the dark (the trail's), each ringed by its halo,
        // so a line still over the water or the stones holds by its ring and no line differs from the next
        // (the proxy, November 6) the light ink only while most of the block is over the water itself: its blue-black
        // ring read as an outline over the bar's pale stones and the trail's dust (laptop scroll 1,600 to 1,950), his
        // "I really don't like the white text with black outline" (2026-10-29). ?railflip=mid: at the span's middle, as before
        if (haloMode === 'map' && at.any) { const lit = q.get('railflip') === 'mid' ? at.mid : at.mid && wetShare(b.x, b.y, b.w, b.h) >= 0.6; perLine(false); nameInks(1, lit ? 'light' : 'dark'); return lit ? 1 : 0; }
        const wet = wetShare(b.x, b.y, b.w, b.h);
        perLine(wet > 0 && wet < 1);
        nameInks(wet);
        if (wet === 0) {
          if (riverEnd === Infinity && window.scrollY > 400) riverEnd = window.scrollY + 200;
          // (site-jjr) under the air: the dark ink, whatever the bands measured on the bar's cobbles say
          return air && air.cover(window.scrollY + b.y + b.h / 2) > 0.05 ? 0 : null;
        }
        return wet;
      });
    },
    onState: (state, free) => {
      root.dataset.wy = free ? 'free' : state;
      // the photograph out of the layout once the page is on the ground, so the caption does not go on naming it
      // (free: the page was scrolled before the scene was ready; the photograph stays where it is and scrolls)
      if (figure && !free) figure.style.display = state === 'end' ? 'none' : '';
      // past the move the page's own ground is under the bar and the rail (grow(true) has hidden the panel already;
      // the reduced motion's cut and ?tilt=0 come here without it); a free page keeps it while the photograph is up
      if (panel && state === 'end' && !free) panel.hidden = true;
      // (November 3) the shade follows the state both ways: off at 'cover', as on a first load. A free page re-armed at
      // its top (rearm: 'cover', the photograph in the column, the panel's tone under the bar) kept the shade its
      // going free had set, and the bar's nav was gone on the cover. The ways down and up still leave it to grow.
      if (free || state === 'end') shade(true);
      else if (state === 'cover') shade(false);
      inks?.onCover(state === 'cover' || state === 'loading');
      // (site-cbt) the first screen: the card over the panel's plain olive (#wy-railground) until the move
      cardOnOlive('cover', (state === 'cover' || state === 'loading') && !free);
      if (free || state === 'end') armFamily(root, q);
    },
    // the rail's band: the pixels under its words' range only (the track lies there; the sage beside it is not under any word)
    onPicture: (k, top, h, canvas) => { inks?.add(k, measure(canvas, words.left * dpr, 0, (words.right - words.left) * dpr, canvas.height, top, h)); titleInk(k, top, h, canvas); cueInk(k, top, h, canvas); },
  }).catch((e) => {
    edge?.remove();
    plainPage(root, q);
    if ((e as Error)?.name === NO_WEBGPU) console.info((e as Error).message);
    else console.error(e);
  });
}

/** (October 12, 2026) Coming down from the island, Room.astro's arrival holds his photograph over the window and then
 *  moves it into the cover's place in the column (850 ms on the animation clock). The island's mount and the first
 *  strips are long tasks on the main thread: started at once, they left that move two frames (headless, 2000x1200
 *  2x: the window still from 1.2 to 2.5 s after the room's load, then the photograph already in the column). So
 *  the ground waits for the arrival's overlay to go (at most 4 s). Any other way in shows no overlay and waits for
 *  nothing. ?arrivalWait=0: start at once, as before. */
function afterArrival(q: URLSearchParams): Promise<void> {
  const el = document.querySelector<HTMLElement>('[data-arrival]');
  if (!el || el.hidden || q.get('arrivalWait') === '0') return Promise.resolve();
  return new Promise((done) => {
    const mo = new MutationObserver(() => { if (el.hidden) finish(); });
    const timer = window.setTimeout(() => finish(), 4000);
    const finish = (): void => { mo.disconnect(); window.clearTimeout(timer); done(); };
    mo.observe(el, { attributes: true, attributeFilter: ['hidden'] });
  });
}

/** (r10-wymount) The room starts as soon as the arrival's move is SET GOING on the compositor (Room.astro, COMPOSITED:
 *  `data-arrival-launched`, about 0.1 to 0.3 s after the room's first frame, before the move's hold is out), not when
 *  the overlay goes (some 1.5 s after the first frame): the island's mount, whose steps hold the page's thread for up
 *  to a second, then runs under the arrival without stopping its move (the move's frames are the compositor's). A
 *  way in with no overlay, or an arrival that is not composited (a fade, ?arrival=old's colour), waits as before.
 *  ?wymount=old: the room waits for the overlay to go, as before (afterArrival). */
function afterLaunch(q: URLSearchParams): Promise<void> {
  const el = document.querySelector<HTMLElement>('[data-arrival]');
  if (!el || el.hidden || el.dataset.arrivalMove !== 'compositor') return afterArrival(q);
  return new Promise((done) => {
    const ok = (): boolean => el.hidden || el.dataset.arrivalLaunched === '1';
    if (ok()) return done();
    const mo = new MutationObserver(() => { if (ok()) finish(); });
    const timer = window.setTimeout(() => finish(), 4000);
    const finish = (): void => { mo.disconnect(); window.clearTimeout(timer); done(); };
    mo.observe(el, { attributes: true, attributeFilter: ['hidden', 'data-arrival-launched'] });
  });
}

/** (r10-wyroom) While an arrival's overlay is up the page is held at its top: a wheel, a touch or a key that would
 *  scroll is cancelled. Before, the page scrolled under the overlay (the photograph followed the cover up and the
 *  rows came in on the plain olive, so to Jack the photographs appeared abruptly), and then the room's
 *  start (lab/_wyoming-room.ts, scrollTo(0, 0)) threw it back to the top. Released once the room's own hold is on
 *  (startRoom holds from its start, ?nearly=start). ?arrivalHold=0: not held, as before.
 *  (r10-wyfast) A scroll down made while held is KEPT (`intent`) and handed to the room, which answers it as soon as it
 *  starts (the photograph grows, the move plays once the scene is ready); before, it was lost, and the room sat on
 *  its photograph until another scroll (headless: a scroll in the arrival's first 1.5 s never got its move).
 *  ?wyfast=old: not kept. */
function holdArrival(q: URLSearchParams): { release: () => void; intent: () => boolean } {
  const el = document.querySelector<HTMLElement>('[data-arrival]');
  let intent = false;
  if (!el || el.hidden || q.get('arrivalHold') === '0') return { release: () => undefined, intent: () => false };
  const keep = q.get('wyfast') !== 'old';
  const KEYS = new Set(['ArrowDown', 'PageDown', 'End', 'ArrowUp', 'PageUp', 'Home', 'Space']), DOWN = new Set(['ArrowDown', 'PageDown', 'End']);
  let touchY: number | null = null;
  const stop = (e: Event): void => {
    if (e instanceof WheelEvent && e.ctrlKey) return;
    if (e.cancelable) e.preventDefault();
    if (e instanceof WheelEvent && e.deltaY > 0) intent ||= keep;
    if (typeof TouchEvent !== 'undefined' && e instanceof TouchEvent) { const y = e.touches[0]?.clientY ?? null; if (touchY !== null && y !== null && y - touchY < -8) intent ||= keep; touchY ??= y; }
  };
  const keys = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey || !KEYS.has(e.code)) return;
    e.preventDefault();
    if (DOWN.has(e.code) || (e.code === 'Space' && !e.shiftKey)) intent ||= keep;
  };
  const top = (): void => { if (window.scrollY !== 0) window.scrollTo(0, 0); };
  window.addEventListener('wheel', stop, { passive: false });
  window.addEventListener('touchmove', stop, { passive: false });
  window.addEventListener('keydown', keys);
  window.addEventListener('scroll', top, { passive: true });
  const release = (): void => {
    window.removeEventListener('wheel', stop);
    window.removeEventListener('touchmove', stop);
    window.removeEventListener('keydown', keys);
    window.removeEventListener('scroll', top);
  };
  return { release, intent: () => intent };
}

/** (r10-wyfast; Jack, review 10: a fast scroll outran the loading, and photographs went undrawn) The photographs ahead of the scroll are asked for and decoded before they
 *  arrive, by the scroll's speed: within max(1.5 windows, 1.2 s of travel) ahead (and a window behind) each is fetched
 *  at once (its loading lazy made eager), and within max(1.5 windows, 0.6 s of travel) decoded (img.decode()), so
 *  Chrome does not meet it undecoded at the window's edge. And a row the staggered arrival (room-client.ts) still
 *  holds back is let in at once (no fade, no rise) when a fast scroll (over 1,500 px/s) would bring it into the
 *  window within 1.2 s, so a fast scroll never shows a photograph see-through (a fade begun ahead was overtaken: the
 *  scroll speeds up through a fling). At an ordinary pace the arrival is as it was. ?wyfast=old: none of this. */
function aheadOfScroll(root: HTMLElement): void {
  const imgs = [...root.querySelectorAll<HTMLImageElement>('.scroll figure.photo img')];
  const rows = [...root.querySelectorAll<HTMLElement>('[data-arrive-target]')];
  const FAST = 1500, FETCH_S = 1.2, DECODE_S = 0.6;
  // page boxes, measured once and again after a resize (the photographs hold their boxes from their aspect ratios)
  let boxes: Map<HTMLElement, [number, number]> | null = null;
  const box = (el: HTMLElement): [number, number] => {
    boxes ??= new Map();
    let b = boxes.get(el);
    if (!b) { const r = el.getBoundingClientRect(); b = [r.top + window.scrollY, r.bottom + window.scrollY]; boxes.set(el, b); }
    return b;
  };
  window.addEventListener('resize', () => { boxes = null; });
  // (p-wyoming) and when the plain page closes up the open stretches (the boxes below them move up)
  new MutationObserver(() => { boxes = null; }).observe(root, { attributes: true, attributeFilter: ['data-wy-plain'] });
  const fetched = new WeakSet<HTMLImageElement>(), decoded = new WeakSet<HTMLImageElement>();
  let lastY = window.scrollY, lastT = performance.now(), v = 0, queued = false;
  const tick = (): void => {
    queued = false;
    const y = window.scrollY, t = performance.now(), dt = t - lastT;
    if (dt > 0) { const now = ((y - lastY) / dt) * 1000; const a = Math.min(1, dt / 60); v = v + (now - v) * a; }
    lastY = y; lastT = t;
    const H = document.documentElement.clientHeight, sp = Math.abs(v), down = v >= 0;
    const span = (s: number): [number, number] => { const d = Math.max(1.5 * H, sp * s); return down ? [y - H, y + H + d] : [y - d, y + 2 * H]; };
    const [f0, f1] = span(FETCH_S), [d0, d1] = span(DECODE_S);
    for (const img of imgs) {
      if (decoded.has(img)) continue;
      const [a, b] = box(img);
      if (b < f0 || a > f1) continue;
      if (!fetched.has(img)) { fetched.add(img); if (img.loading === 'lazy') img.loading = 'eager'; }
      if (b >= d0 && a <= d1) { decoded.add(img); img.decode?.().catch(() => undefined); }
    }
    if (sp < FAST) return;
    for (const el of rows) {
      if (el.dataset.arrive !== 'pending') continue;
      const [a, b] = box(el);
      const dist = down ? a - (y + H) : y - b;
      if (dist > sp * FETCH_S || (down ? b < y : a > y + H)) continue;
      el.style.transition = 'none';
      el.dataset.arrive = 'in';
      void el.offsetWidth;
      requestAnimationFrame(() => el.style.removeProperty('transition'));
    }
  };
  window.addEventListener('scroll', () => { if (!queued) { queued = true; requestAnimationFrame(tick); } }, { passive: true });
  queued = true;
  requestAnimationFrame(tick); // the first rows under the first screen, before any scroll
  Object.assign(window as unknown as Record<string, unknown>, { __wyAhead: { get v() { return v; } } });
}

export function mountWyoming(): void {
  const q = new URLSearchParams(location.search);
  const root = document.querySelector<HTMLElement>('.room[data-room="wyoming"]');
  // (site-cbt) the card arrives over the first screen's olive: no veil from its first frame (?wycard=veil: as before)
  cardOnOlive('cover', true);
  if (root && q.get('wyfast') !== 'old') aheadOfScroll(root);

  const cat = document.querySelector<HTMLElement>('[data-slot="caterpillar"]');
  // (site-t3z) his line, the toy's cue, at the strip's upper left: "Click the twig ahead of him and a leaf grows for
  // him. Click him and he dances." (lab/_wyoming-caterpillar.ts WORDS, Jack's words of 2026-10-19). ?catline=0: none.
  if (cat && q.get('cat') !== '0') createCaterpillar(cat, { title: q.get('catline') === '0' ? false : 'line', ghost: true });

  // (after the caterpillar: its strip has its height, so the page's height is the layout's)
  if (root && q.get('ground') !== '0') {
    const hold = holdArrival(q);
    // (p-wyoming) the probe runs beside the arrival's wait; the ground starts on a yes, the page is plain on a no
    const can: Promise<boolean> = q.get('plain') === 'old' ? Promise.resolve(true) : roomGpu();
    // (wyseam, October 29) the ground is laid from the page's places (the river's end, the sage, the fire, the seam),
    // so it is measured once the page's fonts are in: a face that came later moved the rows under a ground already
    // laid. At most 1.5 s.
    const fonts: Promise<unknown> = Promise.race([document.fonts?.ready ?? Promise.resolve(), new Promise((r) => setTimeout(r, 1500))]);
    const go = (arrived?: Promise<void>) => ([, ok]: [void, boolean, unknown]): void => {
      if (ok) mountGround(root, q, hold.intent, arrived);
      else { plainPage(root, q); if (q.get('plain') !== 'old' && q.get('lateyes') !== '0') lateYes(root, q); }
      hold.release();
    };
    if (q.get('wymount') === 'old') void Promise.all([afterArrival(q), can, fonts]).then(go());
    else { const arrived = afterArrival(q); void Promise.all([afterLaunch(q), can, fonts]).then(go(arrived)); }
  }
  else if (root) plainPage(root, q);

  const host = document.querySelector<HTMLElement>('[data-slot="rail-day"]');
  const times = JSON.parse(document.querySelector('[data-wy-times]')?.textContent ?? '{}') as Record<string, number>;
  if (!root || !host || q.get('day') === '0' || !matchMedia('(min-width: 960px)').matches) return;
  import('../../lab/_wyoming-day')
    .then(({ createDay }) => {
      const first = times[root.dataset.active ?? ''] ?? Object.values(times)[0];
      const day = createDay(host, { instant: first, draft: false });
      let shown = first;
      let timer = 0;
      // (site-676, November 6, 2026) THE FIRE'S HOUR. Through the fire's open stretch the ground goes to the sunset
      // and the fire is lit (lab/_wyoming-room-night.ts), with no photograph in view, so the rail held the last one
      // named, the ride's last (8 August, the sun 50° up) over the sunset light. While
      // the window's middle is in that stretch the rail shows the hour of the first photograph under it, the fire's
      // (DSC_8480, "Branding a boot": 10 August 2025, 7:31:44 pm MDT by its corrected time), under its own heading;
      // the fire's rows then name their own. Jack: "the sun getting lower and then turning into sunset with that
      // illumination on the sagebrush should kind of happen around the time we're getting to the campfire."
      // (2026-10-09-wyoming-room-review:89) ?firehour=0: as before.
      const fireOpen = q.get('firehour') === '0' ? null : root.querySelector<HTMLElement>('[data-slot="open-fire"]');
      const fireIds = new Set([...root.querySelectorAll<HTMLElement>('figure[data-photo]')].filter((f) => fireOpen && fireOpen.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING).map((f) => f.dataset.photo ?? ''));
      const fireFirst = [...fireIds][0] ?? '';
      const fireMs = times[fireFirst];
      const inFire = (): boolean => {
        if (!fireOpen || fireMs === undefined || fireIds.has(root.dataset.active ?? '')) return false;
        const r = fireOpen.getBoundingClientRect(), mid = document.documentElement.clientHeight / 2;
        return r.height > 0 && r.top <= mid && r.bottom > mid;
      };
      let fireShown = false;
      const sync = () => {
        const fire = inFire();
        const ms = fire ? fireMs : times[root.dataset.active ?? ''];
        if (ms === undefined || (ms === shown && fire === fireShown)) return;
        shown = ms;
        fireShown = fire;
        day.setInstant(ms, fire ? { label: FIRE_LABEL } : undefined);
      };
      const later = (): void => {
        clearTimeout(timer);
        timer = window.setTimeout(sync, SETTLE_MS);
      };
      new MutationObserver(later).observe(root, { attributes: true, attributeFilter: ['data-active'] });
      if (fireOpen) window.addEventListener('scroll', () => { if (inFire() !== fireShown) later(); }, { passive: true });
      Object.assign(window as unknown as Record<string, unknown>, { __wyDay: day });
    })
    .catch((e) => console.error(e));
}
