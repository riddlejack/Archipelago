// The Holy Cities rail's place drawing (a pilot, October 5, 2026): while a city's sections are in view the rail shows,
// at its foot, a still ink drawing of the place the photographs were taken from, so that a title such as "The Duomo,
// from the bell tower" is understood without a sentence. Jack asked for a small, static sketch at the left showing the holy place he stood in; then, of the first sketch, that it be exact, true in shape and proportion
// (docs/ideation/2026-10-05-holy-cities-review-3 and -4.verbatim.md). _Place.astro renders each entry of PLACES as
// inline SVG in the rail's inks; this file draws them (at build: plain SVG paths) and, in the browser, says which one
// shows. One entry so far: Florence. Another place is another entry with its own sections, source and drawing.
//
// FLORENCE: the cathedral and Giotto's bell tower in elevation, traced from two measured plates. Every shape below is
// a point read off a plate (in the plate's own pixels, as written in the lists) and carried into metres by the plate's
// own scale bar; nothing is drawn from memory.
//   The church: Bernardo Sansone Sgrilli (engraver), after the survey of Giovan Battista Nelli, "Alzata Esteriore del
//     medesimo Tempio" (Fig. VI), in Sgrilli, Descrizione e studj dell'insigne fabbrica di S. Maria del Fiore, Florence,
//     1733. Rijksmuseum, Amsterdam, RP-P-OB-39.195 (https://hdl.handle.net/10934/RM0001.COLLECT.65837), public domain
//     (the museum's statement; Commons tags the scan CC0); the scan: https://commons.wikimedia.org/wiki/File:Exterieur_van_de_Santa_Maria_del_Fiore_te_Florence_Alzata_Esteriore_del_medesimo_Tempio_(titel_op_object),_RP-P-OB-39.195.jpg
//     (5430 by 4142 px). Coordinates below are in that scan scaled to 1600 px wide (×1600/5430). Its scale of 50
//     Florentine braccia measures 31.70 px a metre on the scan (9.341 here; a braccio taken as 0.5836 m); its scale of
//     120 Roman palms gives 32.08 (palmo 0.2234 m), 1.2% apart; the braccia, the survey's own unit, are used.
//   The tower: the same work, "Piante, et Alzati Esteriore, et interiore del Campanile" (Fig. XVI), drawn by
//     Ramponi ("Vincelaus Ramponi", as the Rijksmuseum reads the plate), engraved by Sgrilli. Rijksmuseum RP-P-OB-39.205 (https://hdl.handle.net/10934/RM0001.COLLECT.65847),
//     public domain (Commons: CC0); the scan: https://commons.wikimedia.org/wiki/File:Campanile_van_de_Santa_Maria_del_Fiore_te_Florence_Pianta,_et_Alzati_Esteriore,_et_interio_(titel_op_object),_RP-P-OB-39.205.jpg
//     (3914 by 5418 px). Coordinates below are in that scan scaled to 1200 px wide; its scales of 30 braccia and 60
//     palms agree at 17.31 px a metre there.
//   Against the cited figures (_duomo.ts's header, Wikipedia): the church's length on the plate is 152.8 m (cited
//     153); the dome's outline at its foot 52.0 m across (54.8 cited across the corners: a face-on view shows 50.6 of
//     them, the plate's cornice a little more); the ball's top 111.9 m (the cross, 114.5 to 116.5 cited, is not on the
//     plate and is not drawn); the dome springs from the gallery's top at 58.0 m (about 55 cited). The tower's plinth
//     is 14.7 m wide (14.45 cited) and its body 13.2; its parapet stands 81.6 m up (84.7 cited, 3.7% more).
//   What is not taken: the plate shows the north flank (the façade to the right); it is drawn mirrored, as the south
//     side seen from the south, west to the left, because the church is symmetrical about the nave's axis in its
//     outline, tribunes, drum and dome. The doors and windows of the flanks, which are not symmetrical, are left out,
//     and so is all ornament. The tower plate's low roof and pole over the terrace are left out (the terrace is open
//     today). The façade (built 1876 to 1887) is not on the 1733 plate; seen from the side it is the church's west end.
//   Where they stand: the tower's plinth from 0.2 m west of the façade's line, on its south side and in front of it,
//     after the OpenStreetMap footprints (ways 43768260 and 251650632). The mark: where Jack stood, the east side of the
//     tower's terrace, 1.7 m under its parapet's top (_duomo-model.ts's eye); the dotted line runs from there toward
//     the lantern's gallery and stops at the dome.
//
// Which shows (mountPlaces): the place whose sections hold the photograph the room marks as in view (`data-active`);
// with none in view, the section across the middle of the window. The room's root then carries data-hc-place, and CSS
// (_Place.astro) shows the drawing. No scroll handler, no layout read in a frame.

const f = (n: number) => n.toFixed(2);

export interface PlaceLabel {
  text: string;
  /** where its left edge and its baseline stand, as shares of the drawing's box */
  x: number;
  y: number;
}
export interface Place {
  id: string;
  /** the room's sections (anchors) in which it shows */
  sections: string[];
  /** for a screen reader */
  label: string;
  /** the SVG's viewBox: x, y, width, height (metres; y down from the top of the box, the ground at 0) */
  view: [number, number, number, number];
  svg: string;
  /** the ids the SVG defines (a mask): the drawing's second copy, which carries the other ink where a light and a
   *  dark ground meet behind it (_Place.astro, _inks.ts), is given its own */
  ids: string[];
  labels: PlaceLabel[];
}

type Pt = [number, number];

// --- Florence: the plates' points ------------------------------------------------------------------------------------

/** The church plate (Fig. VI, 1600 px wide): its ground line, the façade's line, px a metre. */
const E0 = { ground: 1113, west: 1493, k: 9.341 };
/** The tower plate (Fig. XVI, 1200 px wide): the plinth's foot and its west edge, px a metre; where the plinth's
 *  west edge stands east of the façade's line (m). */
const T0 = { ground: 1572, west: 135, k: 17.31, at: -0.2 };

/** Church plate px to metres, mirrored (the plate's north flank drawn as the south): x east of the façade, z up. */
export const E = ([x, y]: Pt): Pt => [(E0.west - x) / E0.k, (E0.ground - y) / E0.k];
/** Tower plate px to metres. */
export const T = ([x, y]: Pt): Pt => [T0.at + (x - T0.west) / T0.k, (T0.ground - y) / T0.k];

/** Everything traced, in plate px, by plate: closed shapes and open lines, and circles/ellipses [cx, cy, rx, ry]. */
export const FLORENCE_TRACE = {
  church: {
    // the outline: up the east end's chapels and roofs, over the east tribune's half-dome, up the drum's corner, round
    // the gallery under the dome, down the drum's west corner to the nave's roof, along it, down the west end
    mass: [[66, 1113], [66, 918], [85, 917], [115, 881], [116, 837], [125, 830], [140, 826], [147, 799], [153, 787], [164, 771], [170, 763], [185, 750], [199, 741], [215, 735], [232, 730], [246, 727], [248, 727], [248, 590], [245, 590], [253, 571], [748, 571], [757, 590], [752, 590], [752, 680], [1493, 680], [1493, 1113]] as Pt[],
    dome: [[430, 284], [421, 290], [408, 300], [393, 312], [379, 325], [364, 340], [350, 356], [337, 372], [324, 390], [311, 410], [301, 430], [291, 450], [284, 470], [277, 490], [271, 510], [267, 530], [264, 550], [263, 562], [258, 571], [741, 571], [738, 562], [736, 550], [733, 530], [728, 510], [725, 490], [718, 470], [708, 450], [700, 430], [690, 410], [677, 390], [664, 372], [651, 356], [638, 340], [623, 325], [609, 312], [594, 300], [581, 290], [572, 284]] as Pt[],
    lantern: [[435, 282], [442, 276], [442, 270], [449, 262], [449, 242], [459, 236], [464, 228], [470, 215], [470, 196], [463, 186], [472, 175], [472, 158], [480, 152], [484, 140], [489, 125], [494, 110], [498, 98], [510, 98], [513, 110], [518, 125], [523, 140], [526, 152], [534, 158], [534, 175], [542, 186], [535, 196], [535, 215], [541, 228], [545, 236], [557, 242], [556, 262], [563, 270], [563, 276], [567, 282]] as Pt[],
    ball: [503, 75.5, 9.5, 9.5],
    // the central (north, drawn south) tribune's half-dome and its middle edge; the two small exedrae and their drums
    halfDome: [[400, 827], [407, 800], [423, 773], [446, 750], [473, 736], [496, 732], [523, 736], [550, 755], [573, 782], [586, 805], [591, 827]] as Pt[],
    exedrae: [
      [[268, 775], [314, 736], [364, 775]],
      [[632, 775], [682, 735], [736, 775]],
    ] as Pt[][],
    lines: [
      // the dome's two ribs facing the eye, from the lantern's gallery to the dome's foot
      [[471, 291], [439.5, 395], [422.5, 478], [407, 562], [406, 571]],
      [[531, 291], [567.5, 395], [587, 478], [601, 562], [602, 571]],
      // the lantern's tiers: its gallery, the volutes' top, the cornices, the top of its upper storey; the ball's stem
      [[442, 270], [563, 270]],
      [[449, 242], [557, 242]],
      [[470, 196], [535, 196]],
      [[463, 186], [542, 186]],
      [[472, 158], [534, 158]],
      [[503, 98], [503, 85]],
      // the drum: its cornice and its lower band; the edges of the face toward the eye
      [[248, 610], [752, 610]],
      [[248, 722], [752, 722]],
      [[397, 610], [397, 722]],
      [[591, 610], [591, 722]],
      // the central half-dome's middle edge; the exedrae's drums
      [[497, 732], [497, 827]],
      [[272, 775], [272, 827]],
      [[358, 775], [358, 827]],
      [[636, 775], [636, 827]],
      [[730, 775], [730, 827]],
      // the gallery that runs round the church (C), top and foot
      [[125, 830], [1493, 830]],
      [[125, 850], [1493, 850]],
      // the tribunes' chapels' cornice
      [[66, 916], [752, 916]],
      // the nave: its roof's edge, the clerestory's cornice, the aisle's cornice, the plinth's band; the bays
      [[752, 697], [1493, 697]],
      [[752, 713], [1493, 713]],
      [[752, 730], [1493, 730]],
      [[752, 893], [1493, 893]],
      [[66, 1052], [1493, 1052]],
      [[910, 713], [910, 1113]],
      [[1095, 713], [1095, 1113]],
      [[1285, 713], [1285, 1113]],
    ] as Pt[][],
    rounds: [
      [501, 676, 39, 39], [501, 676, 28, 28], [329, 677, 26, 37.5], [673, 676, 26, 37.5],
      [831, 785, 25, 25], [1015, 785, 25, 25], [1200, 785, 25, 25], [1380, 785, 25, 25],
    ],
  },
  tower: {
    plinth: [[135, 1572], [135, 1545], [390, 1545], [390, 1572]] as Pt[],
    body: [[148, 1545], [148, 215], [377, 215], [377, 1545]] as Pt[],
    crown: [[142, 215], [142, 160], [385, 160], [385, 215]] as Pt[],
    lines: [
      [[142, 195], [385, 195]], // the corbels under the parapet
      [[168, 215], [168, 1545]], // the corner pilasters' inner edges
      [[358, 215], [358, 1545]],
      ...[590, 845, 1060, 1205, 1338, 1445].map((y) => [[148, y], [377, y]]), // the string courses between the storeys
      [[200, 330], [266, 250], [332, 330]], // the gable over the great window
    ] as Pt[][],
    // openings: [left, right, bottom, top of the arch] (round-headed)
    openings: [
      [232, 300, 545, 335],
      [222, 264, 790, 655],
      [268, 310, 790, 655],
      [219, 261, 1030, 895],
      [269, 311, 1030, 895],
    ],
  },
};

function florence(): Place {
  const P = ([x, z]: Pt) => `${f(x)} ${f(-z)}`;
  const path = (pts: Pt[], map: (p: Pt) => Pt, close: boolean) => `M${pts.map((p) => P(map(p))).join('L')}${close ? 'Z' : ''}`;
  const ell = ([cx, cy, rx, ry]: number[], map: (p: Pt) => Pt, k: number) => {
    const [x, z] = map([cx, cy]);
    return `<ellipse cx="${f(x)}" cy="${f(-z)}" rx="${f(rx / k)}" ry="${f(ry / k)}"/>`;
  };
  const arch = ([l, r, b, t]: number[]) => {
    // a round-headed opening: its sides up to where the half circle springs, the half circle over it
    const rad = (r - l) / 2, spring = t + rad;
    const [x0, z0] = T([l, b]), [x1] = T([r, b]), [, zs] = T([l, spring]);
    const rm = rad / T0.k;
    return `M${f(x0)} ${f(-z0)}V${f(-zs)}A${f(rm)} ${f(rm)} 0 0 1 ${f(x1)} ${f(-zs)}V${f(-z0)}`;
  };
  const C = FLORENCE_TRACE.church, Tw = FLORENCE_TRACE.tower;
  // the mark and the sightline
  const [towerEast] = T([377, 0]);
  const [, parapet] = T([0, 160]);
  const eye: Pt = [towerEast, parapet - 1.7];
  const domeW = C.dome.filter(([x]) => x > 501).map((p) => E(p)); // the dome's west outline, drawn on the left
  const target = E([567, 282]); // the lantern's gallery, its west end
  let end: Pt = target;
  for (let i = 1; i <= 600; i++) {
    const u = i / 600;
    const x = eye[0] + (target[0] - eye[0]) * u, z = eye[1] + (target[1] - eye[1]) * u;
    // the outline's x at this height (it rises to the east): inside the dome once past it
    for (let j = 0; j + 1 < domeW.length; j++) {
      const [xa, za] = domeW[j], [xb, zb] = domeW[j + 1];
      if ((z - za) * (z - zb) <= 0 && za !== zb) {
        const xo = xa + ((xb - xa) * (z - za)) / (zb - za);
        if (x >= xo) end = [x, z];
        break;
      }
    }
    if (end !== target) break;
  }
  const sight = `M${P([eye[0] + 1.6, eye[1] + 0.12])}L${P([end[0] - 0.8, end[1] - 0.06])}`;

  const view: [number, number, number, number] = [-3, -115, 159, 117];
  // the tower stands in front of the church's west end: the church is masked out behind its silhouette
  const towerShape = `${path(Tw.plinth, T, true)}${path(Tw.body, T, true)}${path(Tw.crown, T, true)}`;
  const towerMask = 'hc-place-florence-tower';
  const svg = [
    `<defs><mask id="${towerMask}" maskUnits="userSpaceOnUse" x="${view[0]}" y="${view[1]}" width="${view[2]}" height="${view[3]}"><rect x="${view[0]}" y="${view[1]}" width="${view[2]}" height="${view[3]}" fill="#fff"/><path d="${towerShape}" fill="#000"/></mask></defs>`,
    `<path class="hc-place__ground" d="M-2.5 0H155.5"/>`,
    `<g mask="url(#${towerMask})">`,
    `<path class="hc-place__mass" d="${path(C.mass, E, true)}"/>`,
    `<path class="hc-place__fine" d="${C.lines.map((l) => path(l, E, false)).join('')}"/>`,
    `<g class="hc-place__fine">${C.rounds.map((r) => ell(r, E, E0.k)).join('')}</g>`,
    `<path class="hc-place__line" d="${path(C.halfDome, E, false)}${C.exedrae.map((x) => path(x, E, false)).join('')}"/>`,
    `<path class="hc-place__dome" d="${path(C.dome, E, true)}"/>`,
    `<path class="hc-place__fine" d="${C.lines.slice(0, 2).map((l) => path(l, E, false)).join('')}"/>`,
    `<path class="hc-place__mass" d="${path(C.lantern, E, true)}"/>`,
    `<path class="hc-place__fine" d="${C.lines.slice(2, 8).map((l) => path(l, E, false)).join('')}"/>`,
    `<g class="hc-place__line">${ell(C.ball, E, E0.k)}</g>`,
    `</g>`,
    `<path class="hc-place__tower" d="${path(Tw.plinth, T, true)}${path(Tw.body, T, true)}"/>`,
    `<path class="hc-place__tower" d="${path(Tw.crown, T, true)}"/>`,
    `<path class="hc-place__fine" d="${Tw.lines.map((l) => path(l, T, false)).join('')}${Tw.openings.map(arch).join('')}"/>`,
    `<path class="hc-place__sight" d="${sight}"/>`,
    `<circle class="hc-place__mark" cx="${f(eye[0])}" cy="${f(-eye[1])}" r="2.1"/>`,
  ].join('');
  const share = ([x, z]: Pt): [number, number] => [(x - view[0]) / view[2], (-z - view[1]) / view[3]];
  const [lx, ly] = share([T([142, 0])[0], parapet + 5.5]);
  return {
    id: 'florence',
    sections: ['florence', 'florence-street'],
    label: 'Florence cathedral and its bell tower from the south, after the measured plates of 1733: the nave, the tribunes, the drum and the dome with its lantern, and the bell tower in front of the west end, with a mark on the tower’s terrace where the photographs of the dome were taken',
    view,
    svg,
    ids: [towerMask],
    labels: [{ text: 'Where I stood', x: lx, y: ly }],
  };
}

export const PLACES: Place[] = [florence()];

// --- in the browser -----------------------------------------------------------------------------------------------------

/**
 * Sets `data-hc-place` on the room's root to the place whose sections are in view (else removes it). In view: the
 * section holding the photograph the room marks as active; with none, the section across the middle of the window
 * (an IntersectionObserver on a band 1% of the window high there; the lower one where two meet it). Desk only: on a
 * phone the rail is not pinned and no drawing shows. `?place=<id>` pins one.
 */
export function mountPlaces(root: HTMLElement): () => void {
  // The drawings leave the rail's pinned column for the rail itself (the aside, which is never moved): while the site
  // bar is back over the window the column is translated down by the bar's height (Room.astro), and a transformed
  // box holds its position: fixed children to itself, not to the window, so the drawing stood over the room's title
  // and dates (1440x900, scrolling up past the Rome-to-Florence join) instead of at the window's foot.
  const rail = root.querySelector<HTMLElement>('aside.rail');
  if (rail) for (const fig of root.querySelectorAll<HTMLElement>('.rail__inner .hc-place')) rail.append(fig);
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
