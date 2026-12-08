// The Duomo, Florence: the descent that opens the city and the ground of all of Florence's photographs (join-table rows
// 8 and 9, docs/photography-run/rooms/holy-cities-decisions.md, top section). Mounted in the room by duomoGround()
// (_light.ts) and on the lab page, /lab/holy-cities-duomo, by mountDuomo().
//
// October 7, 2026 (Jack: the modelled Duomo walls should not sit still behind; rather an elevator view down the bell tower to where its walls become the backdrop): the still, flat-toned dome fixed to the window and the
// flat-toned tiles of cladding that rose over it are gone from the page. What is here now is one rendered picture, a
// WebGL canvas laid in the page (_florence-view.ts): the cathedral from the bell tower in true perspective for an eye
// whose height is a pure function of the page's place (_florence-view.ts descent()), then the flank's own gallery,
// near, at the room's wall scale, coming up to take it, and under that the cladding in its three marbles, which stays
// as the ground of every Florence photograph. The stone is rendered, not drawn: _florence-glsl.ts. The model in
// triangles: _florence-mesh.ts (the dome, drum and lantern from _duomo-model.ts's figures; the cathedral's body added).
// The old painter (_duomo-model.ts's drawDome, _duomo-ground.ts) stays in the tree and is no longer called.
//
// WHAT IS DRAWN FROM WHAT
//   The view. From the east side of the top of Giotto's bell tower, 99 m from the dome's axis by the two
//     OpenStreetMap footprints, toward that axis: bearing 72.5°, level. The eye comes down that side of the tower
//     with the page: from 129 m (above the cross, 115 m) to a little under the nave's eave (42 m; it was 47.5 m,
//     the nave's ridge, until Jack asked for the pan to go lower down the building, October 7)
//     by the time the near gallery enters the window's foot, and on from there at the wall's rate. On the way the
//     nave's roof comes in from the left and the octagon's body, the exedra on its south-west side and the south
//     tribune's half-dome come up under the drum. The lens, the raised frame, what is licence and why the pan stops
//     where it does: _florence-view.ts's header and EYE_END.
//   The dome, the drum, the lantern: as measured and estimated on October 4 (the paragraphs below the sources, and
//     _duomo-model.ts). Estimated from frames -003, -004 and -006: every surface's colour and weathering, the
//     lantern's parts. The visitors on the gallery are in frame -004; here they walk.
//   The tiles (second round, October 7). 37 cm wide (Corazzi, below: "30000 tegoloni di terracotta rossa (37 x 50
//     cm) ... accostati lateralmente, sovrapposti lungo i margini inferiore e superiore"); the course that shows is
//     drawn square to that, as frame -003 has the tribune's, which is an estimate; laid in straight columns, not
//     breaking joint, as -003 and -006 have them. Their colours are frame -003's (the tribune's tiles in that
//     afternoon's sun), sampled and carried back through this renderer's light: the clay's orange, its paler and
//     deeper firings, the brown-black of the weather. Where the weather lies is drawn: no survey of it is behind a
//     patch or a run. The openings are drawn as -006 shows them, a square stone frame round a dark hole.
//   The ribs (second round). Sgrilli's measured section of them (below), the same all the way up (Corazzi: "a sezione
//     costante"): _florence-mesh.ts. Their blocks' length (1.4 m) is read off a photograph, not measured.
//   The cathedral's body: _florence-mesh.ts's header (the Nelli/Sgrilli elevation as _place.ts traced it, and the
//     OpenStreetMap footprint).
//   The sun. _sun.ts (NOAA's equations) for the tower's place at frame -003's minute (15:23 local on 15 February
//     2025: 21.3° up at 226.1°). One shadow map from that sun: the ribs' shadows on the fields, the cornices' on the
//     drum, the bell tower's own across the nave's roof.
//   The near gallery (second round). The gallery ("ballatoio", Sgrilli's "ringhiera") that crowns the south aisle's
//     wall, as triangles through the room's own camera with its own shadow map: _florence-gallery.ts, where its
//     sources (a photograph taken level with it from the bell tower; Sgrilli's engraved profile; the builders'
//     4 3/4 braccia for its height) and what is estimated are set out. From its top: the walk's floor, a red cornice
//     at its edge, a white string, an arcade of one cusped pointed arch to a bay with sunk triangles of the green, red
//     abaci, corbels in three tiers each ending in a rolled nose with two sunk squares on each cheek, between them
//     white slabs with inlaid roundels, a white sill. Left out, and why: the pierced parapet on the walk's edge and
//     the small frieze under it (with them the gallery would come into the window a third of a screen sooner and
//     stand over the drum and the roof: the descent's composition is not mine to change); the leaf under each nose;
//     the gargoyles; the roundels that are figures. Drawn at about seven eighths of the size Sgrilli's shares of
//     4 3/4 braccia give, to stand in the 1.31 m the page has between its top and the first photograph. It runs
//     from one edge of the window to the other (third round, October 7: the plain pier that filled the rail's
//     column is gone; the gallery starts off the window's left). Its marble's weather is drawn.
//   The cladding. White marble from Carrara, green from Prato, red from Siena (SOURCES), in the flank's scheme as
//     frame -006 has it: tiers of upright white panels each in a green border with a fine green line inside it and
//     a small red flower at its heart, white stiles between them, and a red course, a white roll and a green course
//     between tiers. Not measured: the panels' sizes are estimated from -006. Along the wall the scheme is set out by
//     the building and runs from one edge of the window to the other (third round, October 7; Jack, of the first
//     round's plain pier under the rail: the patterns did not match up): a panel to two bays
//     of the gallery over it, a white stile under every second corbel. No buttress is drawn: the nave's bays, by
//     the clerestory's round windows on the Nelli/Sgrilli elevation (_florence-mesh.ts), are some 19.5 m, four
//     times the window's width, and the stretch shown is taken between two of them. The one thing read from the
//     page along the wall is how far along the flank the window stands, within a panel's width: the whole wall is
//     slid so that no upright border lies in a 12 px gap between photographs (_florence-view.ts planFor). Down the
//     wall the tiers are still set to the page, so that the photographs keep the eye: a plain hand of white under
//     the gallery's sill, a tier from there to a plain white course laid under the label between the Duomo's rows
//     and the street's, the next from there to just under the last photograph, and its closing courses and the
//     tiers below them stand in the open; the two tiers set to the page begin behind the sill and the label's
//     course so that no border lies along a photograph's head. The borders are slim and drawn as stone long in
//     the weather. Under the rail's words the panels' dark end (the green, the red) is lifted to a floor so
//     that the words keep 4.5:1 on every painted pixel (_florence-glsl.ts quiet()); the gallery's bays behind the
//     words are built for it instead (fourth round, October 7: end bays, their arches blind, their inlay and their
//     red of paler marble, their shade open: _florence-gallery.ts; drawn, not from a source);
//     in a window with no rail (captions lie on the wall there) the wall is the white alone. The white is Carrara's own (second round): a clean, faintly cool
//     white with grey veining, lit as the eye has it standing close to a white wall in that sun, less given to the
//     low sun's yellow than the far view is. The wall is not drawn under a photograph that has arrived and come to
//     rest (it hides it).
//   The light on the flank: the same sun (the flank looks toward 181.3°; the sun stood 44.8° west of that), so the
//     gallery's shadows fall to the right and down. The piazza's shade at the foot is drawn: no survey of the
//     buildings across the piazza is behind its edge.
//   The wall's foot (fourth round, October 7). Under the last photograph's closing courses a dado of the white, a
//     base course, and a plinth of the green, the light falling down them, the plinth going into Elsewhere's dark
//     wall (_florence-view.ts footFor). Drawn: the cathedral's own base is not measured here, and the plinth's
//     top is set to the page (it is the one line at which the ground crosses the rail's inks' mark).
//   The sky: its blues from frame -004, top to horizon. The cirrus is after the wisps on -004's horizon; its drift is
//     drawn. The far hills are after the low blue hills in -004's corners and -005's background: no hill in them is
//     a real one, and the town under them is left in haze.
//
// SOURCES (read October 4, 2026)
//   Footprints, bearings and distances: OpenStreetMap, way 43768260 (Cattedrale di Santa Maria del Fiore) and way
//     251650632 (Campanile di Giotto), https://www.openstreetmap.org/way/43768260 and
//     https://www.openstreetmap.org/way/251650632 (read through https://api.openstreetmap.org/api/0.6/way/<id>/full.json).
//   The tower: "84.7 metres (277.9 ft) tall", "square in plan with 14.45 metre (47.41 ft) sides", "The top ... can be
//     reached by climbing 414 steps"; "white marble from Carrara, green marble from Prato and red marble from Siena":
//     Wikipedia, "Giotto's Campanile", https://en.wikipedia.org/wiki/Giotto%27s_Campanile .
//   The cathedral: "The exterior walls are faced in alternate vertical and horizontal bands of polychrome marble from
//     Carrara (white), Prato (green), Siena (red)"; "The height of the dome is 114.5 m (375.7 ft)"; the lantern
//     "octagonal ... with eight radiating buttresses and eight high arched windows", "a gilt copper ball and cross";
//     "the circular windows in the drum"; "The decorations of the drum gallery by Baccio d'Agnolo were never finished
//     after being disapproved of by Michelangelo": Wikipedia, "Florence Cathedral",
//     https://en.wikipedia.org/wiki/Florence_Cathedral .
//   The gallery's one side: "La decorazione con il ballatoio, visibile solo sullo spicchio di sud-est, fu progettata
//     tra il 1502 e il 1515 da Baccio d'Agnolo e Antonio da Sangallo il Vecchio": Italian Wikipedia, "Cattedrale di
//     Santa Maria del Fiore", https://it.wikipedia.org/wiki/Cattedrale_di_Santa_Maria_del_Fiore .
//   The dome: "il diametro massimo della cupola interna è di 45,5 metri, mentre quello dell'esterna è di 54,8"; "La
//     sua base d'imposta si trova a circa 55 metri dal suolo, la lanterna è alta 21 metri, il tamburo misura 13 metri";
//     "il profilo angolare esterno è un sesto di quarto acuto"; "un piano in cui si aprono otto grandi occhi"; the
//     ribs "convergono verso il serraglio"; the beds "seguivano una curva aperta verso l'alto, detta a corda blanda":
//     Italian Wikipedia, "Cupola del Brunelleschi", https://it.wikipedia.org/wiki/Cupola_del_Brunelleschi .
//   The tiles' size, the ribs' constant section: R. Corazzi, "Nel cuore della cupola del Brunelleschi", Disegnarecon
//     8/14 (2015), https://disegnarecon.univaq.it/ojs/index.php/disegnarecon/article/download/24/19 .
//   The ribs' section and the gallery's profile: B. S. Sgrilli, Descrizione e studj dell'insigne fabbrica di S. Maria
//     del Fiore (Florence, 1733), plate XIII, details B ("Modine delle Costole della Cupola", with a scale of 2
//     braccia) and C ("Ringhiera di Marmi"); the Rijksmuseum's impression, numbered "Fig. XIII A", RP-P-OB-39.197
//     (https://hdl.handle.net/10934/RM0001.COLLECT.65839, public domain; Commons tags the scan CC0),
//     https://commons.wikimedia.org/wiki/File:Dwarsdoorsnede_van_gewelf_en_zijbeuk_van_de_Santa_Maria_del_Fiore_te_Florence,_RP-P-OB-39.197.jpg .
//     The builders' programme for the ribs (1420), "scorniciate e a tetto": C. Guasti, La cupola di Santa Maria del
//     Fiore (Florence, 1857), p. 30, https://archive.org/details/lacupoladisantam00guas .
//   The gallery as it stands: Sailko, "Santa maria del fiore, doccione 01" (taken under CC BY 2.5 of the three
//     licences its page offers, GFDL, CC BY-SA 3.0 and CC BY 2.5; credited in the colophon),
//     https://commons.wikimedia.org/wiki/File:Santa_maria_del_fiore,_doccione_01.JPG . Its height, 4 3/4 braccia:
//     C. Guasti, Santa Maria del Fiore (Florence, 1887), document 425, https://archive.org/details/santamariadelfio00guas .
//   The sun: _sun.ts (NOAA Solar Calculator, https://gml.noaa.gov/grad/solcalc/calcdetails.html), checked there
//     against the US Naval Observatory for this place and afternoon.
//
// THE PAGE
//   The track (DUOMO_SCREENS long, the title pinned in it) opens Florence's first section; the rows follow it. The
//   canvas hangs from the track's top (under the track's own words, under every photograph and the rail) and covers
//   the window and a margin, placed and drawn again for the page's place each frame the page moves. Above the
//   track's top it paints nothing (LINES.florenceTop(): that join is Rome's). Since October 8 the sky and the far
//   cathedral are in two canvases of their own, fixed to the window under that one (_florence-view.ts's head). The
//   title shows from the lantern standing in the window until the gallery's edge comes under its lines, in a light
//   ink on the deep sky, its lines kept left of the dome.
//
// HOUSE RULES KEPT
//   Behind the photographs; nothing is drawn over one and nothing answers the pointer. Idle when off screen, when the
//   tab is hidden, and under the photographs whenever the page is still. governor.ts tiers 0 to 3: the canvas's
//   scale; 4, reduced motion and phones: the still (_florence-view.ts). Debug: ?t=<seconds> pins the clock,
//   ?tier=0..4, ?fpx=<megapixels>, ?fgrid. window.__duomo: state(), render(), eyeAt(scrollY).
//   The photographs' places are read as the page lays them out (layout offsets), not as they stand on screen: a row
//   that has not yet arrived is drawn 28 px low by a transform, and the first round's gallery was set out from that
//   box, so it stood 28 px lower than its own arithmetic meant whenever the layout was read before the row arrived.
import { TOWER_H } from './_duomo-model';
import { mountFlorence, FOOT_SCREENS, GALLERY_OVER_FIRST, type FlorenceHandle, type FlorenceLayout } from './_florence-view';
import { PX_PER_M } from './_elevator';
import type { LightContext, LightHandle } from './_light';
import { announce } from './_titles';
import { titleFloor } from './_join';

/** The track's length in screens (the title is pinned in it; the first row follows it). */
export const DUOMO_SCREENS = 2.3;
/** For a page that knows only where the marble's top is (the lab page): the first photograph's top stands this many screens under it. */
export const DUOMO_WALL_LEAD = 0.52;
/** For the lab page's own title: it shows from this far into the track (screens risen). */
export const DUOMO_TITLE_FROM = 1.05;
/** The photograph whose minute lights the scene. */
export const DUOMO_FIRST = 'florence-20250215-008';
/** The tower, as the colophon words it. */
export const TOWER = { feet: 277.9, metres: TOWER_H, steps: 414 } as const;
/** The title's ink on the deep sky. */
const TITLE_INK = '#f6f2e9';

export interface Rect { left: number; top: number; right: number; bottom: number }
export interface DuomoSun { utc: string; azimuth: number; altitude: number }
/** Where things stand in the page, document CSS px, read when the page's boxes move (never in a frame). */
export interface DuomoGeometry {
  /** the track's top, and its left edge in the window */
  trackTop: number;
  trackLeft: number;
  /** (the lab page's two: the marble's top, DUOMO_WALL_LEAD of a screen over the first photograph, and its foot) */
  marbleTop: number;
  marbleBottom: number;
  /** the rail's width; 0 where there is no rail */
  rail: number;
  /** the first photograph's top and the last one's foot; a label's rows among the rows; the pinned title's foot in the window */
  firstPhoto?: number;
  foot?: number;
  band?: [number, number] | null;
  titleBottom?: number;
  titleRight?: number;
  /** the upright gaps between photographs and beside their column, window px */
  gutters?: [number, number][];
  /** the photographs' boxes: left and right in the window, top and foot in the document */
  photos?: [number, number, number, number][];
  /** the head of the section that follows Florence, document px (the wall's foot is set out up from it) */
  next?: number;
}
export interface DuomoOptions {
  /** The scene's track in the page: the canvas is made a child of it (it must be positioned and stack its own). */
  track: HTMLElement;
  geometry: () => DuomoGeometry;
  /** The photographs' rectangles in the window (no longer read: nothing answers the pointer). */
  clear?: () => Rect[];
  /** Each photograph's corrected instant and sun (from _sun-table.ts at page build); DUOMO_FIRST's lights the scene. */
  suns: Record<string, DuomoSun>;
  /** True where no room loop reports frame times to the governor (the lab page). */
  reportFrames?: boolean;
}
export interface DuomoHandle extends FlorenceHandle {
  /** where the gallery's top stands in the window now (CSS px) */
  cornice: () => number;
  move: (x: number, y: number) => void;
  leave: () => void;
}

/** `host` (the room's fixed box for this ground) is left empty: the picture is laid in the page, hung from the track. */
export function mountDuomo(_host: HTMLElement, opts: DuomoOptions): DuomoHandle {
  const sun = opts.suns[DUOMO_FIRST] ?? { utc: '2025-02-15T14:23:01Z', azimuth: 226.14, altitude: 21.29 };
  const layout = (): FlorenceLayout => {
    const g = opts.geometry();
    const vh = window.innerHeight;
    return {
      trackTop: g.trackTop,
      trackLeft: g.trackLeft,
      rail: g.rail,
      firstPhoto: g.firstPhoto ?? g.marbleTop + DUOMO_WALL_LEAD * vh,
      foot: g.foot ?? g.marbleBottom - 100,
      band: g.band ?? null,
      titleBottom: g.titleBottom ?? 0.26 * vh,
      titleRight: g.titleRight ?? g.trackLeft + 24 + Math.min(590, 0.33 * window.innerWidth),
      gutters: g.gutters,
      photos: g.photos,
      next: g.next,
    };
  };
  // (another module looks for the old marble's element by this name: one is left, holding nothing)
  const marble = document.createElement('div');
  marble.setAttribute('aria-hidden', 'true');
  marble.dataset.duomoMarble = '';
  marble.style.display = 'none';
  opts.track.appendChild(marble);
  // a title in the track stands on the deep sky: a light ink
  const t = opts.track.querySelector<HTMLElement>('[data-hc-title], [data-duomo-title]');
  if (t) t.style.color = TITLE_INK;
  const h = mountFlorence({ track: opts.track, layout, sun, reportFrames: opts.reportFrames });
  return {
    ...h,
    cornice: () => h.plan().galleryTop - window.scrollY,
    move: () => {},
    leave: () => {},
    destroy() {
      h.destroy();
      marble.remove();
    },
  };
}

// ---- in the room ------------------------------------------------------------------------------------------------------

/**
 * In the room (_light.ts): the track is `[data-hc-passage="duomo"]`, the first thing in #florence, and holds the
 * title; the rows of #florence follow it and those of #florence-street follow them. The picture runs from the track's
 * top, down the wall's foot under #florence-street's last photograph (a dado, the plinth), to the head of Jerusalem,
 * over the room's gap (_florence-view.ts footFor).
 */
export function duomoGround(ctx: LightContext): LightHandle {
  const sec = ctx.section('florence');
  const track = ctx.room.querySelector<HTMLElement>('[data-hc-passage="duomo"]');
  const none: LightHandle = { relayout() {}, destroy() {} };
  if (!sec || !track) return none;
  const street = ctx.section('florence-street');
  // (what follows Florence: the wall's foot, its plinth, stands over Jerusalem's head, where the Sepulchre's wall
  // begins a quarter of a window over the section as Elsewhere's does over its own: _candles.ts `head`. It stood
  // over Elsewhere's until October 9, 2026.)
  const after = ctx.section('jerusalem');
  const title = track.querySelector<HTMLElement>('[data-hc-title]');
  let suns: Record<string, DuomoSun> = {};
  try {
    suns = JSON.parse(title?.dataset.suns ?? '{}');
  } catch {
    suns = {};
  }
  const desk = window.matchMedia('(min-width: 960px)');
  let g: DuomoGeometry & { vh: number } = { trackTop: 0, trackLeft: 0, marbleTop: 0, marbleBottom: 0, rail: 0, vh: 1 };
  // The photographs' boxes as the page lays them out, not as they stand on screen: a row waiting to arrive is drawn
  // 28 px low by a transform (the room's arrival), and a gallery set out from that box would stand 28 px low until the
  // layout was next read, and then jump (as _elevator.ts's lines: found by the Rome executor, October 7, 2026).
  const frames = (): HTMLElement[] => [sec, street].flatMap((s) => (s ? [...s.querySelectorAll<HTMLElement>('figure[data-photo] .photo__frame')] : []));
  const layTop = (el: HTMLElement): number => {
    let y = 0;
    for (let e: HTMLElement | null = el; e; e = e.offsetParent as HTMLElement | null) y += e.offsetTop;
    return y;
  };
  // (a photograph hides the wall under it once its row has arrived and come to rest: until then the wall is drawn there)
  const arrived = new WeakMap<Element, number>();
  const REST_MS = 1100;
  let again = 0;
  const hides = (el: HTMLElement, now: number): boolean => {
    const row = el.closest<HTMLElement>('[data-arrive-target]');
    if (!row || row.dataset.arrive === undefined) return true;
    if (row.dataset.arrive !== 'in') return false;
    if (!arrived.has(row)) arrived.set(row, now);
    return now - (arrived.get(row) ?? now) >= REST_MS;
  };
  const read = () => {
    const vh = window.innerHeight;
    const t = ctx.doc(track);
    const now = performance.now();
    const els = frames();
    const photos = els.map((el) => {
      const r = el.getBoundingClientRect(), top = layTop(el);
      return { left: r.left + window.scrollX, right: r.right + window.scrollX, top, bottom: top + el.offsetHeight, hides: hides(el, now) };
    });
    const first = photos.length ? Math.min(...photos.map((r) => r.top)) : t.bottom;
    const foot = photos.length ? Math.max(...photos.map((r) => r.bottom)) : ctx.doc(street ?? sec).bottom;
    let titleBottom = 0.26 * vh, titleRight = t.left - window.scrollX + 24 + Math.min(590, 0.33 * window.innerWidth);
    if (title) {
      // where its lines stand while it is pinned (measured at its own width, before fit() narrows it)
      const kept = title.style.maxWidth;
      title.style.maxWidth = '';
      const top = parseFloat(getComputedStyle(title).top) || 0;
      const r = title.getBoundingClientRect();
      titleBottom = top + r.height;
      if (r.width > 0) titleRight = r.right;
      title.style.maxWidth = kept;
    }
    // the label between the Duomo's rows and the street's: a plain course of marble lies under it
    // the upright gaps: between neighbours in a row, and each side of the column
    const gutters: [number, number][] = [];
    const sorted = [...photos].sort((a, b) => a.top - b.top || a.left - b.left);
    for (let i = 0; i < sorted.length; i++) {
      const a = sorted[i], b = sorted[i + 1];
      if (b && Math.abs(b.top - a.top) < 2 && b.left > a.right) gutters.push([a.right - window.scrollX, b.left - window.scrollX]);
    }
    if (photos.length) {
      const l = Math.min(...photos.map((r) => r.left)) - window.scrollX, r = Math.max(...photos.map((r) => r.right)) - window.scrollX;
      gutters.push([l - 12, l], [r, r + 12]);
    }
    const label = street?.querySelector<HTMLElement>(':scope > .visit__label');
    const lr = label && label.getBoundingClientRect().height > 0 ? ctx.doc(label) : null;
    g = {
      trackTop: t.top,
      trackLeft: t.left - window.scrollX,
      marbleTop: first - DUOMO_WALL_LEAD * vh,
      marbleBottom: foot + 100,
      rail: desk.matches ? t.left - window.scrollX : 0,
      firstPhoto: first,
      foot,
      band: lr ? [lr.top - 22, lr.bottom + 22] : null,
      titleBottom,
      titleRight,
      gutters,
      photos: photos.filter((r) => r.hides).map((r) => [r.left - window.scrollX, r.top, r.right - window.scrollX, r.bottom]),
      next: after ? layTop(after) : undefined,
      vh,
    };
  };
  read();
  const h = mountDuomo(ctx.host, { track, geometry: () => g, suns });
  (window as unknown as { __duomo: DuomoHandle }).__duomo = h;
  // The title: on from the lantern standing in the window until the gallery's edge nears its lines (in the still, while
  // the picture of the dome is whole in the window); its lines kept left of the dome.
  const range = (): [number, number] => {
    const p = h.plan();
    if (h.still()) return [p.stillTop - 0.12 * g.vh, p.stillTop + 0.2 * g.vh];
    // (the haze under Rome's foot lies over the head of this track: the title waits until it has left its lines)
    return [Math.max(p.titleFrom, Math.min(titleFloor(0.035 * g.vh), p.titleUntil - 1)), p.titleUntil];
  };
  const said = announce(title, { ramp: 380, until: () => range()[1] });
  const fit = () => {
    if (!title) return;
    const room = h.plan().titleRight - (g.trackLeft + 24);
    title.style.maxWidth = desk.matches && room > 200 && h.plan().titleRight < (g.titleRight ?? 0) - 1 ? `${Math.round(room)}px` : '';
    // (narrowed onto another line, it stands lower: the plan is told, once)
    const top = parseFloat(getComputedStyle(title).top) || 0;
    const now = top + title.getBoundingClientRect().height;
    if (now > (g.titleBottom ?? 0) + 4) {
      g.titleBottom = now;
      h.relayout();
    }
  };
  const sync = () => {
    const [from, until] = range();
    said.say(window.scrollY >= from && window.scrollY <= until ? 1 : 0);
  };
  window.addEventListener('scroll', sync, { passive: true });
  fit();
  sync();
  // when a row arrives, the wall under its photographs stops being drawn once they have come to rest
  const reread = () => {
    again = 0;
    read();
    h.relayout();
  };
  const watch = 'MutationObserver' in window ? new MutationObserver(() => {
    const now = performance.now();
    for (const el of frames()) hides(el, now);
    if (!again) again = window.setTimeout(reread, REST_MS + 60);
  }) : null;
  for (const s of [sec, street]) if (s && watch) watch.observe(s, { attributes: true, subtree: true, attributeFilter: ['data-arrive'] });
  if (!again) again = window.setTimeout(reread, REST_MS + 60);
  let box = '';
  return {
    relayout() {
      read();
      const now = [g.trackTop, g.trackLeft, g.firstPhoto, g.foot, g.rail, g.vh, g.band?.[0] ?? 0, g.titleBottom, g.titleRight, g.next].map((v) => Math.round(v ?? 0)).join(',');
      if (now !== box) {
        box = now;
        h.relayout();
        fit();
      }
      sync();
    },
    onScreen: () => h.looping(),
    destroy() {
      window.removeEventListener('scroll', sync);
      watch?.disconnect();
      if (again) window.clearTimeout(again);
      h.destroy();
    },
  };
}

/** What the page's foot needs to know (the later door into Elsewhere): how far the marble runs under the last photograph, and its scale. */
export const FLORENCE_FOOT = { screens: FOOT_SCREENS, pxPerM: PX_PER_M, galleryOverFirst: GALLERY_OVER_FIRST } as const;
