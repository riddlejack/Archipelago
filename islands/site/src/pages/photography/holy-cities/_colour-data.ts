// Coloured light (the Sagrada Família's floor, the ground of "Elsewhere", the room's ending): what is sourced, what
// is sampled from Jack's two photographs, and what is estimated. No drawing here; _colour.ts and _colour-glsl.ts read
// this file.
//
// SOURCES (read October 4, 2026)
//
//   [B9] Junta Constructora del Temple de la Sagrada Família, "Information booklet 9: Interior of the Basilica",
//        https://sagradafamilia.org/documents/20142/1000561/Booklet_09.pdf/283a74b1-9c07-cedb-6211-cf3cb4db7aad
//        - the plan: "a Latin-cross floor plan"; "one central nave and two side naves on either side"; every
//          dimension a multiple of 7.5 m: "30 metres for the side naves; 15 metres, the central nave; 45 metres" the
//          width of the main nave; the side naves 30 m high, "the choir on the side naves is 15 metres high".
//        - the glass: Joan Vila-Grau's; "the stained-glass windows on the Nativity façade have bluer tones,
//          corresponding to the morning light, while on the opposite side, facing the west, they are more orangey,
//          like the evening light"; the side naves' windows "darkest at the bottom and more transparent as they moved
//          up".
//        - the columns: "tree-like columns (structural trees)" that "branch out at different heights"; "the double
//          twist column, with a polygon or star base that twists to the right and the left as it moves upwards, to
//          become a circle"; "The column is the intersection of two helicoidal twists. From the capital, which has
//          the shape of a knot in a tree, the columns branch out"; "the columns on the side naves, of sandstone from
//          Montjuïc; those on the central nave, of granite".
//   [VG] Blog Sagrada Família, "The Sagrada Família's stained-glass windows: captivating light",
//        https://blog.sagradafamilia.org/en/stained-glass-light-colour-creation/ (through a search engine's summary;
//        the page itself refused the fetch): Vila-Grau began the windows in 1999 and worked on them for over twenty
//        years, in leaded glass.
//   [CO] Blog Sagrada Família, on the columns,
//        https://blog.sagradafamilia.org/en/columnes-sagrada-familia-geometria-mecanica-materials-bosc-pedra/ (through
//        a search engine's summary; the page refused the fetch): the eight-pointed star is two squares laid over each
//        other; a column's height in metres is twice its number of points, and its base is as many decimetres high as
//        it has points.
//   [OSM] OpenStreetMap relation 9194723, "Basílica de la Sagrada Família" (outline through Nominatim,
//        https://nominatim.openstreetmap.org/search?q=Sagrada+Familia+Barcelona&format=json&polygon_geojson=1 ;
//        © OpenStreetMap contributors, ODbL): the long walls of the outline run at 134° / 314° from north (141 m of
//        edges within a degree of that; the next direction, 44°, is the transept's). So the nave's axis runs
//        134° (the Glory façade, south-east) to 314° (the apse, north-west); the Nativity side looks to 44°
//        (north-east) and the Passion side to 224° (south-west).
//   [SUN] _sun.ts (NOAA's equations, checked there against the US Naval Observatory), for the frames' own GPS
//        (41.4036° N 2.1745° E) and corrected minutes: 12:02 on 10 March 2025, the sun at 159.6°, 42.7° up; 12:37, at
//        171.7°, 44.4° up. Sunset that day 18:52.
//   [ERA5] _colour-cloud.json (Open-Meteo's archive, ERA5; modelled): cloud 99 to 100 percent through his hours, with
//        2 to 12 percent of the light direct; clearing to 39 percent cloud and three quarters direct by 15:00 UTC.
//
// WHICH SIDE'S LIGHT, AT HIS MINUTES
//
//   The sun passes the plane of the Nativity side's wall when its azimuth passes 134° (about 10:35 that morning);
//   after that no direct sun reaches that side's glass. At 12:02 the sun stood 64° off the Passion wall's normal and
//   at 12:37, 52° off it: a glancing sun on the Passion side's (warm) glass, none on the Nativity side's (cool) glass.
//   So the lozenges of direct light here come from the Passion side only, slanting down the nave from the Glory end at
//   25.6° (12:02) and 37.7° (12:37) off its axis; the Nativity side's blue and green is drawn as what it would have
//   been: the dimmer, shadowless light of the sky through that glass. The model says the sky was overcast at those
//   minutes ([ERA5]); the direct light is drawn veiled and breathing, stronger than the model's hourly share.
//
// THE VIEW
//
//   Looking down at the floor from between the central nave and the inner side nave on the Passion side, facing the Glory façade (as IMG_1223
//   faces: St George on his balcony over the door, blue glass on the left, orange on the right) and turned a little
//   toward the Passion wall, which is to the right, out of frame. The central nave is to the left.
//
// ESTIMATED (not sourced): where the viewer stands and the eye's height; the windows' tracery (lancets with round
// heads, round lights and a rose of petals in each bay, in two tiers, after what IMG_1223 shows; their sizes and
// heights); which piece of glass is which colour (each leaded piece is given one of the frames' colours, the foot of a
// window leaning red and its head yellow and green as IMG_1223 and IMG_1191 show, with a few blue and green pieces
// among them as IMG_1223 has; the booklet gives only "bluer" and "more orangey"); the pieces' size and shape; the columns' diameters, the six points given to
// the side naves' row, how fast the two twists part, the shape of the base above its sourced height; the floor's
// slabs and joints; how soft the light's edges are; the dust; the sun's fast clock (it swings four minutes either side
// of the frame's minute in a minute and a half); the candle. Light through the Glory façade's own windows, which the
// noon sun also faced, is left out. The sun's light is followed across the side naves and about three metres into
// the central nave and no further (so the rail's column stays dark); in the building a low afternoon sun would cross
// the whole floor.

export type RGB = readonly [number, number, number];

/** The nave's axis toward the Glory façade, degrees from north ([OSM]); the scene's +z. +x is the Passion wall's side (224°). */
export const GLORY_BEARING = 134;
/** The frames' own GPS (content.json), to four places. */
export const SAGRADA = { lat: 41.4036, lon: 2.1745 } as const;
/** The day, and the two frames' corrected instants ([SUN]). */
export const DAY = '2025-03-10';
export const FRAME_UTC = { light: '2025-03-10T11:02:06Z', nave: '2025-03-10T11:37:39Z' } as const;

/** The plan ([B9]), metres. The walls stand 22.5 m either side of the axis; the column rows 7.5 and 15 m. */
export const PLAN = {
  module: 7.5,
  wall: 22.5,
  rows: [-15, -7.5, 7.5, 15] as const,
  /** the choir's level in the side naves, which parts the two tiers of glass; the side naves' height */
  choir: 15,
  sideNave: 30,
} as const;

/** The columns. Points and base heights from [CO] (the assignment of six points to the side naves' row and the
 *  diameters are estimates). */
export const COLUMNS = {
  nave: { points: 8, base: 0.8, radius: 0.7 }, // the central nave's rows (granite, [B9]); the rows at ±7.5 m
  side: { points: 6, base: 0.6, radius: 0.53 }, // the side naves' rows (Montjuïc sandstone, [B9]); the rows at ±15 m
} as const;

/** Colours of the light, sampled from the two frames' 2200 px renditions (mean of the brightest saturated pixels in
 *  each 20° band of hue). sRGB 0 to 255. Bottom of a window to its head. */
export const WARM: readonly (readonly [number, RGB])[] = [
  [0.0, [211, 55, 18]], // IMG_1223, the red at the foot of the Passion side's lancets
  [0.2, [251, 110, 20]], // IMG_1191, the orange low on the vault (254 116 1) toward its salmon (251 115 57)
  [0.42, [250, 142, 22]], // IMG_1191, amber
  [0.62, [247, 189, 35]], // IMG_1191, yellow
  [0.8, [192, 212, 81]], // IMG_1191, yellow-green
  [1.0, [140, 223, 53]], // IMG_1223, the roses' green
];
export const COOL: readonly (readonly [number, RGB])[] = [
  [0.0, [64, 83, 169]], // IMG_1223, the far blue on the Nativity side
  [0.3, [66, 129, 193]],
  [0.55, [51, 178, 195]],
  [0.78, [25, 226, 181]], // IMG_1223, the roses' cyan
  [1.0, [47, 231, 82]], // IMG_1223, green
];
/** The leaded pieces, one colour each (_colour-glsl.ts picks them piece by piece): `main` from a window's foot to its
 *  head, and `flecks`, the few pieces of the other side's colours ([share of the pieces up to which it is picked,
 *  colour]). In IMG_1223 one Passion-side lancet holds red, orange, yellow, green and blue pieces side by side; the
 *  colours are the stops above (the same sampling); how many pieces are which is estimated by eye from that frame. */
export const PANES_WARM = {
  main: [WARM[0][1], WARM[1][1], WARM[2][1], WARM[3][1], WARM[4][1]] as readonly RGB[],
  flecks: [[0.045, COOL[1][1]], [0.13, WARM[5][1]]] as readonly (readonly [number, RGB])[], // blue, then the roses' green
} as const;
export const PANES_COOL = {
  main: [COOL[0][1], COOL[1][1], COOL[2][1], COOL[3][1], COOL[4][1]] as readonly RGB[],
  flecks: [[0.05, WARM[3][1]], [0.09, WARM[4][1]]] as readonly (readonly [number, RGB])[], // yellow, then yellow-green
} as const;
/** The stone: IMG_1191's unlit grey (116 116 111, its paler fifth 141 142 138). */
export const STONE = { column: [141, 142, 138] as RGB, floor: [106, 106, 100] as RGB } as const;
/** The pale neutral ground the lab page stands on above the passage (a stand-in for the street's last ground; the
 *  lab page's own background, not drawn by the scene). */
export const DAYLIGHT: RGB = [226, 224, 217];
/** The room's dark, which the ending fades to. */
export const DARK: RGB = [9, 8, 7];

/** The scene's camera: metres across from the axis (+ toward the Passion wall), eye height, metres along a bay,
 *  yaw (degrees, + to the right) and pitch down (degrees). Estimates. */
export const CAMERA = { x: 7.95, eye: 2.0, z: 0, yaw: 4.5, pitch: 27.5, z0: 7.4 } as const;
