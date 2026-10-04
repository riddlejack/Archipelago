// The light inside St Peter's dome: the measurements and the geometry of the sun through the drum's windows, for
// _shafts.ts (the ground of the room's dome section and of 21 April; lab page /lab/holy-cities-shafts/). Pure
// functions and numbers, no DOM: which of the sixteen windows the sun enters at a given azimuth and altitude, what
// part of each opening its rays clear, and the view the scene is drawn from. Metres here; nothing on screen is a figure.
//
// SOURCES (read October 4, 2026)
//  1. Paul Letarouilly, completed by Alphonse Simil, "Le Vatican et la basilique de Saint-Pierre de Rome", vol. 1,
//     Paris: Vve A. Morel et Cie, 1882 (public domain). Scan: ETH-Bibliothek Zürich, e-rara.
//     - Pl. 22, "Coupe sur le Tambour et la Grande Coupole", https://www.e-rara.ch/zut/content/zoom/7007573
//       (image https://www.e-rara.ch/i3f/v20/7007573/full/full/0/default.jpg), scale 1:125, 93.57 px per metre on the
//       scan (the first thread's measure, site/src/pages/lab/_holy-cities-dome-data.ts, whose levels for the drum,
//       its order, the ring over the pendentives and the gallery are reused here: DRUM there).
//       Measured for this file on the same scan, with that scale and datum:
//         * the window cut by the section: the wall 2.980 m thick as written (its faces 21.68 and 24.66 m from the
//           axis); the glazed frame 23.6 to 24.2 m out, its opening from 61.35 to 66.42 m (written 5.180 m high);
//           inside it the sill falls at 1 in 2 from 61.05 m (23.6 m out) to 60.5 m (22.5 m out); the inner frame's
//           clear opening 60.5 to 65.57 m, from 21.5 m out (its inside edge) to 22.55 m, where its lintel ends; a recess to 66.8 m between;
//         * the same window in the elevation beyond the cut (the one 67.5 degrees round, so drawn at 0.38 of its
//           width): the inner opening 3.3 m wide, the glazed opening about 3.05 m (read through the oblique reveal,
//           good to 0.2 m); the eared frame about 4.0 m wide; a pediment to 69.3 m;
//         * the pediments alternate: the windows 22.5 and 67.5 degrees from the cut are triangular, the one at 45
//           degrees segmental, so the windows on the building's axes and diagonals are segmental;
//         * "42.520, Diamètre pris sur le nu des Pilastres": the pilasters' faces stand 21.26 m from the axis;
//         * outside, between the windows, the buttresses with their coupled columns (a column 1.210 m as written),
//           out to 29.6 m from the axis, their entablature's top at 73.6 m.
//     - Pl. 7, "Coupe générale sur le grand axe", https://www.e-rara.ch/zut/content/zoom/7007558 : everything under
//       the drum, from the first thread's CROSSING: the arms' vaults spring at 33.6 m and are 12.3 m in radius, the
//       piers' entablature runs from 25.6 to 31.4 m, the pendentives' roundels are centred 41.0 m up.
//  2. Vatican, "Dome and Lantern", https://www.vatican.va/content/vatican/en/ra/cupolone-lanterna.html : internal
//     diameter 41.50 m; sixteen windows.
//  3. The basilica's orientation: its long axis runs at 89.5 degrees east of north (apse to the west): the
//     length-weighted mean bearing of the long edges of its footprint in OpenStreetMap, way 244159210
//     (https://www.openstreetmap.org/way/244159210, (c) OpenStreetMap contributors, ODbL), from the first thread.
//     The sixteen windows stand on the axes and every 22.5 degrees between (Pl. 22 cuts one on the long axis).
//  4. The sun: _sun.ts (NOAA's equations, checked against the US Naval Observatory), at the place and corrected
//     minute of each photograph (_sun-table.ts).
//  5. The baldacchino under the dome is 28.74 m tall (St. Peter's Baldachin, https://en.wikipedia.org/wiki/St._Peter%27s_Baldachin):
//     used only to keep it out of the frame (its top falls below the frame's foot). It is not drawn.
//  6. Colours: Jack's photographs IMG_1763 (rome-first-20250414-001: the windows' daylight, the pilasters, the
//     blue-grey strips between them, the gilding) and DSC_7143 (rome-first-20250414-002: the piers' grey stone).
//
// ESTIMATED, said once (and again in the lab page's colophon and the report):
//  - The window's jambs are taken straight through the wall (the plate shows the reveal only obliquely).
//  - The buttresses outside are taken as solid fins 2.8 m wide (two 1.21 m columns side by side and their spur wall)
//    on the lines between the windows: they trim the sun through the two windows furthest round from it.
//  - The crossing under the drum is set out from Pl. 7's levels and the drum's diameter, not traced: an octagon whose
//    arch faces stand 20.8 m from the axis with arches 12.3 m in radius, whose pier faces stand 23.4 m from it on the
//    diagonals, and pendentives on one sphere (centre on the axis at the springing, 33.6 m; radius 24.74 m, which
//    meets the ring over the pendentives at its foot, 47.05 m up and 20.77 m out).
//  - The gallery's rail (a modern one; it shows in IMG_1763) is taken 1.1 m high with a post every 4.5 degrees.
//  - The glazing bars are counted from IMG_1763: four uprights, six cross bars.
//  - Left out: the lettering of the frieze, the mosaics, all sculpture, the piers' pilasters and niches' statues, the
//    baldacchino (out of frame), and the dome above the attic (out of frame).

export const RAD = Math.PI / 180;

/** The long axis's bearing, degrees east of north. Building bearings below are compass bearings plus AXIS_TURN. */
export const AXIS_BEARING = 89.5;
/** Add to a compass bearing to get the bearing in the building's frame (its long axis at exactly 90). */
export const AXIS_TURN = 90 - AXIS_BEARING;
export const WINDOWS = 16;
/** Window k's bearing in the building's frame: 0 is the one over the nave (east), going clockwise seen from above. */
export const windowBearing = (k: number) => 90 + 22.5 * k;

/** The window in section (source 1), radial distances from the axis and heights above the floor. */
export const WIN = {
  inner: 21.5, // the inner frame's inside edge: the beam is measured here
  innerHalf: 1.65,
  innerSill: 60.5,
  innerHead: 65.57,
  lintelOut: 22.55, // the inner lintel runs out to here at 65.6 m
  lintelHead: 65.6,
  recessHead: 66.8,
  slopeFrom: 22.5,
  glassIn: 23.6, // the glazed frame's inner edge: the sill's top corner
  glassOut: 24.2, // its outer edge: the outer lintel
  glass: 23.9, // the glazing's own plane, as drawn
  glassHalf: 1.52,
  glassSill: 61.35,
  glassHead: 66.42,
  wallIn: 21.65,
  wallOut: 24.66,
} as const;

/** The buttresses outside (estimated as fins): from the wall's face to their columns' far side, and half their width. */
export const FIN = { from: 24.9, to: 29.6, half: 1.4, top: 73.6 } as const;

/** The sun's half-width in the sky, degrees: what softens a shaft's edge as it travels. */
export const SUN_RADIUS = 0.2665;

/**
 * The view: from the inside gallery (53.23 m; the eye 1.65 m above it, at the rail) on its west side, looking
 * east-north-east across the drum and 14 degrees down, through a wide lens (104 degrees across a 5:3 window). The
 * rail column's inner edge keeps one direction at every window size (the lens shifts sideways), so the rail's upper
 * part always looks at the near wall under the windows there.
 */
export const VIEW = {
  /** where the eye is, as a bearing from the axis in the building's frame, its distance out and its height */
  bearing: 285,
  r: 19.1,
  z: 54.88,
  /** where it looks: bearing in the building's frame and degrees above the horizon */
  yaw: 76,
  pitch: -14,
  /** focal length as a share of the window's height (104 degrees across at 5:3) */
  focal: 0.5 / (0.6 * Math.tan(52 * RAD)),
  /** the tangent of the angle, left of the view's middle, at the rail column's inner edge */
  railTan: 0.845,
} as const;

export interface Beam {
  /** the window, 0 to 15 */
  k: number;
  /** its bearing in the building's frame, degrees */
  bearing: number;
  /** the sun's bearing less the window's, degrees (negative: the sun is anticlockwise of it) */
  off: number;
  /** what the rays clear at the inner frame's plane: across (metres from the window's middle, positive clockwise) and height */
  u0: number;
  u1: number;
  h0: number;
  h1: number;
  /** square metres of that opening, 0 where no sun comes through */
  area: number;
}

/**
 * The sun through each window: for the sun at a compass azimuth and an altitude (degrees), what part of each inner
 * opening its rays reach after the outer lintel, the glazed frame's sill and jambs, the inner lintel and the
 * buttresses either side. A ray is followed outward from a point (u, h) of the inner frame's plane.
 */
export function beams(azimuth: number, altitude: number): Beam[] {
  const out: Beam[] = [];
  const az = azimuth + AXIS_TURN;
  const ta = Math.tan(altitude * RAD);
  for (let k = 0; k < WINDOWS; k++) {
    const bearing = windowBearing(k);
    const off = ((((az - bearing) % 360) + 540) % 360) - 180;
    const none = { k, bearing: bearing % 360, off, u0: 0, u1: 0, h0: 0, h1: 0, area: 0 };
    if (altitude <= 1 || Math.abs(off) > 75) {
      out.push(none);
      continue;
    }
    const c = Math.cos(off * RAD);
    const tau = Math.tan(off * RAD); // sideways per metre outward (toward the sun)
    const m = ta / c; // rise per metre outward
    // height: the inner opening, under the inner lintel's outer corner, over the glazed sill's corner, under the outer lintel
    const h0 = Math.max(WIN.innerSill, WIN.glassSill - (WIN.glassIn - WIN.inner) * m);
    const h1 = Math.min(WIN.innerHead, WIN.lintelHead - (WIN.lintelOut - WIN.inner) * m, WIN.glassHead - (WIN.glassOut - WIN.inner) * m);
    // across: the inner jambs, the glazed frame's jambs at both its edges, and the fins outside
    const clear = (u: number): boolean => {
      for (const x of [WIN.glassIn, WIN.glassOut]) if (Math.abs(u + (x - WIN.inner) * tau) > WIN.glassHalf) return false;
      for (let x = FIN.from; x <= FIN.to; x += 0.1) {
        const y = u + (x - WIN.inner) * tau; // across, in the window's own frame
        if (h1 + (x - WIN.inner) * m > FIN.top + 6) break; // the ray is over the buttress by here
        for (const side of [-1, 1]) {
          const a = side * 11.25 * RAD; // the fin's line
          const along = x * Math.cos(a) + y * Math.sin(a);
          const across = -x * Math.sin(a) + y * Math.cos(a);
          const top = WIN.innerSill + (x - WIN.inner) * m;
          if (along >= FIN.from && along <= FIN.to && Math.abs(across) < FIN.half && top < FIN.top) return false;
        }
      }
      return true;
    };
    let u0 = NaN;
    let u1 = NaN;
    const N = 330;
    for (let i = 0; i <= N; i++) {
      const u = -WIN.innerHalf + (2 * WIN.innerHalf * i) / N;
      if (clear(u)) {
        if (Number.isNaN(u0)) u0 = u;
        u1 = u;
      }
    }
    if (Number.isNaN(u0) || h1 - h0 < 0.05 || u1 - u0 < 0.05) {
      out.push(none);
      continue;
    }
    out.push({ k, bearing: bearing % 360, off, u0, u1, h0, h1, area: (u1 - u0) * (h1 - h0) });
  }
  return out;
}

/** The direction sunlight travels (unit, building frame: x along the long axis toward the nave, y to its left, z up). */
export function travel(azimuth: number, altitude: number): [number, number, number] {
  const a = (azimuth + AXIS_TURN) * RAD;
  const c = Math.cos(altitude * RAD);
  return [-c * Math.sin(a), -c * Math.cos(a), -Math.sin(altitude * RAD)];
}

/** A point of a beam: the inner plane's point (u, h) of window k, carried s metres along the sun's travel. */
export function beamPoint(k: number, u: number, h: number, s: number, d: readonly number[]): [number, number, number] {
  const b = windowBearing(k) * RAD;
  const er = [Math.sin(b), Math.cos(b)];
  const et = [Math.cos(b), -Math.sin(b)];
  return [WIN.inner * er[0] + u * et[0] + s * d[0], WIN.inner * er[1] + u * et[1] + s * d[1], h + s * d[2]];
}

/** The eye, building frame. */
export function eye(): [number, number, number] {
  const b = VIEW.bearing * RAD;
  return [VIEW.r * Math.sin(b), VIEW.r * Math.cos(b), VIEW.z];
}
/** The view's axes, building frame: forward, right, up. */
export function axes(): { fwd: [number, number, number]; right: [number, number, number]; up: [number, number, number] } {
  const y = VIEW.yaw * RAD;
  const p = VIEW.pitch * RAD;
  return {
    fwd: [Math.cos(p) * Math.sin(y), Math.cos(p) * Math.cos(y), Math.sin(p)],
    right: [Math.cos(y), -Math.sin(y), 0],
    up: [-Math.sin(p) * Math.sin(y), -Math.sin(p) * Math.cos(y), Math.cos(p)],
  };
}

export interface Frame {
  /** the lens's middle in the window, css px, and its focal length, css px */
  cx: number;
  cy: number;
  f: number;
}

/** The frame for a window of w by h css px with a rail column `rail` px wide at its left (0: none). */
export function frame(w: number, h: number, rail: number): Frame {
  const f = VIEW.focal * h;
  // with a rail: its inner edge looks along railTan; without: the sun's windows (right of the middle) come to the middle
  const cx = rail > 0 ? Math.max(w / 2, rail + VIEW.railTan * f) : w / 2 - 0.45 * f;
  return { cx, cy: h / 2, f };
}

/** Where a point of the building falls in the frame, css px (x right, y down), and how far it is from the eye (null: behind). */
export function project(p: readonly number[], fr: Frame): { x: number; y: number; dist: number } | null {
  const e = eye();
  const a = axes();
  const d = [p[0] - e[0], p[1] - e[1], p[2] - e[2]];
  const z = d[0] * a.fwd[0] + d[1] * a.fwd[1] + d[2] * a.fwd[2];
  if (z < 0.05) return null;
  return {
    x: fr.cx + (fr.f * (d[0] * a.right[0] + d[1] * a.right[1])) / z,
    y: fr.cy - (fr.f * (d[0] * a.up[0] + d[1] * a.up[1] + d[2] * a.up[2])) / z,
    dist: Math.hypot(d[0], d[1], d[2]),
  };
}

/** Where a landing is, in words, from its place in the building's frame (the octagon of the header). */
export function landingWords(p: readonly number[]): string {
  const [x, y, z] = p;
  const ft = Math.round((z * 3.28084) / 5) * 5;
  const compass = (bx: number, by: number) => ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'][Math.round((((Math.atan2(bx, by) / RAD - AXIS_TURN) % 360) + 360) % 360 / 45) % 8];
  const r = Math.hypot(x, y);
  if (z > 53) return `the drum's wall on the ${compass(x, y)} side, about ${ft} ft up`;
  if (z > 47) return `the ring over the pendentives on the ${compass(x, y)} side, about ${ft} ft up`;
  const ax = Math.abs(x);
  const ay = Math.abs(y);
  const inArm = Math.max(ax, ay) > 20.9 && Math.min(ax, ay) < 12.4;
  if (inArm) {
    const arm = ax > ay ? (x > 0 ? 'nave (the east arm)' : 'west arm') : y > 0 ? 'north arm' : 'south arm';
    if (z < 0.4) return `the floor of the ${arm}, ${Math.round((Math.max(ax, ay) - 20.8) * 3.28084)} ft inside its arch`;
    return `a side wall of the ${arm}, about ${ft} ft up`;
  }
  if (z < 0.4) return `the floor of the crossing, by the ${compass(x, y)} pier (${Math.round(r * 3.28084)} ft from the axis)`;
  if (z > 33.6) return `the ${compass(x, y)} pendentive, about ${ft} ft up`;
  return `the ${compass(x, y)} pier's face, about ${ft} ft up`;
}

// `node _shafts-data.ts <azimuth> <altitude>` prints the beams (Node 22.18 or later strips the types).
declare const process: { argv: string[] } | undefined;
if (typeof process !== 'undefined' && process.argv?.[1]?.endsWith('_shafts-data.ts')) {
  const [az, alt] = process.argv.slice(2).map(Number);
  for (const b of beams(az, alt)) if (b.area > 0) console.log(`window ${b.k} (bearing ${b.bearing}): sun ${b.off.toFixed(1)} deg off its axis; clear ${(b.u1 - b.u0).toFixed(2)} m by ${(b.h1 - b.h0).toFixed(2)} m, ${b.area.toFixed(1)} sq m`);
}
