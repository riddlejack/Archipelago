// The Holy Cities rail's place drawing (a pilot, October 5, 2026): while a city's sections are in view the rail shows,
// where the sundial stands, a still ink drawing of the place the photographs were taken from, so that a title such as
// "The Duomo, from the bell tower" is understood without a sentence. Jack asked for a small, static sketch at the left showing the holy place he stood in
// (docs/ideation/2026-10-05-holy-cities-review-3.verbatim.md). _Place.astro renders each entry of PLACES as inline SVG
// in the rail's inks; this file draws them (at build: the markup is plain SVG paths) and, in the browser, says which
// one shows. One entry so far: Florence. Another place is another entry with its own sections and drawing.
//
// FLORENCE: the cathedral seen from the south, in elevation (no perspective), west to the left, at true relative
// heights and lengths. What is drawn, and from what:
//   cited, through _duomo-model.ts (addresses in _duomo.ts's header): the bell tower 84.7 m tall and 14.45 m square;
//     the dome springing at 55 m from a drum of 13 m, 54.8 m across its corners outside, its corners rising on an arc
//     whose radius is three quarters of that span; the nave's axis (91.3°) and where the tower, the façade and the
//     dome's axis stand, from the OpenStreetMap footprints (ways 43768260 and 251650632): the façade 108 m west of the
//     dome's axis, the tower's west face in line with the façade and on its south side;
//   cited here: the church 153 m long ("length 153 m (502 ft)", Wikipedia, "Florence Cathedral",
//     https://en.wikipedia.org/wiki/Florence_Cathedral), so its east end stands 45 m east of the dome's axis, as the
//     crossing's 90 m width ("width at the crossing 90 m", the same page) has it; the nave's vaults spring at 23 m and
//     their extrados stands at about 45 m ("Altezza dell'imposta delle volte nella navata è di 23 metri, al sommo
//     dell'estradosso delle volte di circa 45 metri", Italian Wikipedia, "Cattedrale di Santa Maria del Fiore",
//     https://it.wikipedia.org/wiki/Cattedrale_di_Santa_Maria_del_Fiore): the roofline is drawn at 45 m, the vaults'
//     springing as a fine line at 23 m;
//   estimated (after the frames and common photographs, not measured): the lantern's parts (as _duomo-model.ts reads
//     them off frame -004); the drum's round windows; the tower's storeys, its windows, its corner pilasters and the
//     cornice of its terrace. Left out: the tribunes round the crossing, the façade's own height, every ornament.
//   where Jack stood: the model's eye, on the east side of the tower's terrace, 1.7 m under its top; the hairline is
//     the line from there to the lantern's gallery, ending where it meets the dome.
//
// Which shows (mountPlaces): the place whose sections hold the photograph the room marks as in view (`data-active`);
// with none in view, the section across the middle of the window. The room's root then carries data-hc-place, and CSS
// (_Place.astro) swaps the drawing for the dial in the same box. No scroll handler, no layout read in a frame.

const f = (n: number) => n.toFixed(2);

/** The drawing's box, the sundial dial's own (_sundial.ts GEO: 216 by 230), so the two swap with nothing moving. */
export const VIEW = { W: 216, H: 230 } as const;

export interface PlaceLabel {
  text: string;
  /** where its left edge and its baseline stand, in the drawing's units */
  x: number;
  y: number;
}
export interface Place {
  id: string;
  /** the room's sections (anchors) in which it shows */
  sections: string[];
  /** for a screen reader */
  label: string;
  svg: string;
  labels: PlaceLabel[];
}

// --- Florence -----------------------------------------------------------------------------------------------------------

/** Cited (see the header): metres. */
const TOWER_H = 84.7;
const TOWER_W = 14.45;
const R0 = 54.8 / 2;
const SPRING = 55;
const DRUM_FOOT = SPRING - 13;
const ARC_R = 0.75 * 54.8;
const ARC_OFF = ARC_R - R0;
const FACADE = -108.2; // m east of the dome's axis
const EAST_END = FACADE + 153;
const NAVE_TOP = 45;
const VAULT_SPRING = 23;
/** The model's (estimated) lantern: the platform where the corner arc has come in to 7.4 m, and its parts above it. */
const PLATFORM_R = 7.4;
const TOP_T = Math.acos((PLATFORM_R + ARC_OFF) / ARC_R);
const PLATFORM = SPRING + ARC_R * Math.sin(TOP_T);
const EYE = { x: -93.8, z: TOWER_H - 1.7 };
const C8 = Math.cos((22.5 * Math.PI) / 180);

function florence(): Place {
  const { W } = VIEW;
  // the scale: the church's length and the tower across the box, a little margin either side; the ground near the foot
  const west = FACADE - 2, east = EAST_END + 2;
  const k = (W - 12) / (east - west);
  const GROUND = 222;
  const X = (x: number) => 6 + (x - west) * k;
  const Y = (z: number) => GROUND - z * k;
  const P = (x: number, z: number) => `${f(X(x))} ${f(Y(z))}`;
  const poly = (pts: [number, number][], close = true) => `M${pts.map(([x, z]) => P(x, z)).join('L')}${close ? 'Z' : ''}`;
  const rect = (x0: number, z0: number, x1: number, z1: number) => poly([[x0, z0], [x1, z0], [x1, z1], [x0, z1]]);

  // the dome's corner arc: radius from the axis and height, for t from the springing (0) to the platform (TOP_T)
  const arc = (t: number) => ({ r: ARC_R * Math.cos(t) - ARC_OFF, z: SPRING + ARC_R * Math.sin(t) });
  const N = 40;
  const side: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const a = arc((i / N) * TOP_T);
    side.push([-a.r * C8, a.z]);
  }
  const dome = poly([...side, ...[...side].reverse().map(([x, z]) => [-x, z] as [number, number])]);
  // the two corners facing south, seen between the outline's: at 247.5° and 292.5° from the axis
  const rib = (sgn: number) => poly(side.map(([x, z]) => [(sgn * x * Math.cos((67.5 * Math.PI) / 180)) / C8, z] as [number, number]), false);
  // the drum, its faces' edges and round windows
  const drum = rect(-R0 * C8, DRUM_FOOT, R0 * C8, SPRING);
  const fe = R0 * Math.cos((67.5 * Math.PI) / 180);
  const drumEdges = `M${P(-fe, DRUM_FOOT)}L${P(-fe, SPRING)}M${P(fe, DRUM_FOOT)}L${P(fe, SPRING)}`;
  const oz = DRUM_FOOT + 6.5, or = 2.3 * k;
  const ocul = [
    `<ellipse cx="${f(X(0))}" cy="${f(Y(oz))}" rx="${f(or)}" ry="${f(or)}"/>`,
    `<ellipse cx="${f(X(-R0 * C8 * Math.SQRT1_2))}" cy="${f(Y(oz))}" rx="${f(or * Math.SQRT1_2)}" ry="${f(or)}"/>`,
    `<ellipse cx="${f(X(R0 * C8 * Math.SQRT1_2))}" cy="${f(Y(oz))}" rx="${f(or * Math.SQRT1_2)}" ry="${f(or)}"/>`,
  ].join('');
  // the lantern (the model's parts, metres above the platform)
  const L = (h: number) => PLATFORM + h;
  const lantern = [
    rect(-PLATFORM_R * C8, L(-0.6), PLATFORM_R * C8, L(0)), // the gallery's floor
    rect(-3.9, L(0), 3.9, L(9.9)), // the core
    // the buttresses, each a scroll from the gallery up to the core
    `M${P(-6.55, L(0))}L${P(-6.55, L(2.2))}Q${P(-6.4, L(6.6))} ${P(-3.9, L(8.55))}`,
    `M${P(6.55, L(0))}L${P(6.55, L(2.2))}Q${P(6.4, L(6.6))} ${P(3.9, L(8.55))}`,
    rect(-4.8, L(9.9), 4.8, L(10.9)), // the cornice
    rect(-3.95, L(10.9), 3.95, L(13.2)), // the attic
    poly([[-3.2, L(13.2)], [0, L(19.7)], [3.2, L(13.2)]]), // the cone
  ].join('');
  const lanternWin = `M${P(-1.1, L(1.7))}L${P(-1.1, L(6.75))}Q${P(0, L(8.2))} ${P(1.1, L(6.75))}L${P(1.1, L(1.7))}`;
  const ball = `<circle cx="${f(X(0))}" cy="${f(Y(L(21.5)))}" r="${f(1.19 * k)}"/>`;
  const cross = `M${P(0, L(20.3))}L${P(0, L(24.7))}M${P(-0.9, L(23.85))}L${P(0.9, L(23.85))}`;
  // the nave and the east end: one long mass to the roofline, behind the tower
  const tx0 = FACADE, tx1 = FACADE + TOWER_W;
  const nave = rect(tx1, 0, EAST_END, NAVE_TOP);
  const naveLine = `M${P(tx1, VAULT_SPRING)}L${P(EAST_END, VAULT_SPRING)}`;
  // the tower, in front: its storeys (estimated), corner pilasters, windows, the terrace's cornice standing out a little
  const tower = rect(tx0, 0, tx1, TOWER_H - 2.6);
  const cornice = rect(tx0 - 0.8, TOWER_H - 2.6, tx1 + 0.8, TOWER_H);
  const storeys = [16.5, 31, 45.5, 61].map((z) => `M${P(tx0, z)}L${P(tx1, z)}`).join('');
  const pil = 1.5;
  const pilasters = `M${P(tx0 + pil, 0)}L${P(tx0 + pil, TOWER_H - 2.6)}M${P(tx1 - pil, 0)}L${P(tx1 - pil, TOWER_H - 2.6)}`;
  const lancet = (cx: number, z0: number, z1: number, w: number) => `M${P(cx - w / 2, z0)}L${P(cx - w / 2, z1 - w * 0.6)}Q${P(cx - w / 2, z1)} ${P(cx, z1)}Q${P(cx + w / 2, z1)} ${P(cx + w / 2, z1 - w * 0.6)}L${P(cx + w / 2, z0)}Z`;
  const mid = (tx0 + tx1) / 2;
  const windows = [
    lancet(mid - 2.2, 34.5, 42.5, 2.6),
    lancet(mid + 2.2, 34.5, 42.5, 2.6),
    lancet(mid - 2.2, 49, 57.5, 2.6),
    lancet(mid + 2.2, 49, 57.5, 2.6),
    lancet(mid, 64.5, 78.5, 6.4),
  ].join('');
  // the sightline: from the eye toward the lantern's gallery, ending where it meets the dome's outline
  const target = { x: -PLATFORM_R * C8, z: PLATFORM };
  let end = target;
  for (let i = 0; i <= 400; i++) {
    const u = i / 400;
    const x = EYE.x + (target.x - EYE.x) * u, z = EYE.z + (target.z - EYE.z) * u;
    if (z < SPRING) continue;
    const t = Math.asin(Math.min(1, (z - SPRING) / ARC_R));
    if (x >= -arc(t).r * C8) {
      end = { x, z };
      break;
    }
  }
  const sight = `M${P(EYE.x + 1.4, EYE.z + 0.15)}L${P(end.x - 0.6, end.z - 0.05)}`;
  const ground = `M${P(west + 0.5, 0)}L${P(east - 0.5, 0)}`;

  const svg = [
    `<path class="hc-place__ground" d="${ground}"/>`,
    `<path class="hc-place__mass" d="${nave}"/>`,
    `<path class="hc-place__fine" d="${naveLine}"/>`,
    `<path class="hc-place__mass" d="${drum}"/>`,
    `<path class="hc-place__fine" d="${drumEdges}"/>`,
    `<g class="hc-place__fine">${ocul}</g>`,
    `<path class="hc-place__dome" d="${dome}"/>`,
    `<path class="hc-place__fine" d="${rib(-1)}${rib(1)}"/>`,
    `<path class="hc-place__mass" d="${lantern}"/>`,
    `<path class="hc-place__fine" d="${lanternWin}"/>`,
    `<g class="hc-place__line">${ball}</g>`,
    `<path class="hc-place__line" d="${cross}"/>`,
    `<path class="hc-place__tower" d="${tower}"/>`,
    `<path class="hc-place__fine" d="${storeys}${pilasters}"/>`,
    `<path class="hc-place__fine" d="${windows}"/>`,
    `<path class="hc-place__tower" d="${cornice}"/>`,
    `<path class="hc-place__sight" d="${sight}"/>`,
    `<circle class="hc-place__mark" cx="${f(X(EYE.x))}" cy="${f(Y(EYE.z))}" r="3.6"/>`,
  ].join('');
  return {
    id: 'florence',
    sections: ['florence', 'florence-street'],
    label: 'Florence cathedral from the south: the nave, the dome and its lantern, and the bell tower beside the façade, with a mark on the tower’s top terrace where the photographs of the dome were taken',
    svg,
    labels: [{ text: 'Where I stood', x: X(tx0 - 0.8), y: Y(TOWER_H) - 9 }],
  };
}

export const PLACES: Place[] = [florence()];

// --- in the browser -----------------------------------------------------------------------------------------------------

/**
 * Sets `data-hc-place` on the room's root to the place whose sections are in view (else removes it). In view: the
 * section holding the photograph the room marks as active; with none, the section across the middle of the window
 * (an IntersectionObserver on a band 1% of the window high there; the lower one where two meet it). Desk only: on a phone the rail is not pinned and no drawing shows.
 */
export function mountPlaces(root: HTMLElement): () => void {
  const bySection = new Map<string, string>();
  for (const p of PLACES) for (const s of p.sections) bySection.set(s, p.id);
  const sectionOf = new Map([...root.querySelectorAll<HTMLElement>('section[data-visit] figure[data-photo]')].map((fig) => [fig.dataset.photo!, fig.closest('section')!.id]));
  const desk = window.matchMedia('(min-width: 960px)');
  /** the sections on a thin band across the middle of the window, in the page's order */
  const onLine = new Set<string>();
  const order = [...root.querySelectorAll<HTMLElement>('section[data-visit]')].map((s) => s.id);
  const pin = new URLSearchParams(location.search).get('place');
  const apply = () => {
    const active = root.dataset.active ?? '';
    const middle = order.filter((id) => onLine.has(id)).pop() ?? null;
    const sec = sectionOf.get(active) ?? middle;
    const want = pin ?? (desk.matches && sec ? bySection.get(sec) ?? null : null);
    if ((root.dataset.hcPlace ?? null) !== want) {
      if (want) root.dataset.hcPlace = want;
      else delete root.dataset.hcPlace;
    }
  };
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const id = (e.target as HTMLElement).id;
        if (e.isIntersecting) onLine.add(id);
        else onLine.delete(id);
      }
      apply();
    },
    { rootMargin: '-50% 0px -49% 0px', threshold: 0 },
  );
  for (const s of root.querySelectorAll<HTMLElement>('section[data-visit]')) io.observe(s);
  const mo = new MutationObserver(apply);
  mo.observe(root, { attributes: true, attributeFilter: ['data-active'] });
  desk.addEventListener('change', apply);
  apply();
  return () => {
    io.disconnect();
    mo.disconnect();
    desk.removeEventListener('change', apply);
  };
}
