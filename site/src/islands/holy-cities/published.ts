// The Vatican's own figures for St Peter's and its square, and Bernini's for the oval: the published dimensions the
// Holy Cities island is set out to. Read October 7, 2026. Numbers only; metres unless a name says otherwise.
//
// SOURCES
//  V. The Vatican, "St. Peter's Basilica, augmented reality" (https://www.vatican.va/content/vatican/en/ra.html), one
//     page per part: facciata-basilica, obelisco, cupolone-lanterna, colonnato-statue-santi, fontana-destra,
//     fontana-sinistra, meridiana, rosa-venti, piastrelle-centro-del-colonnato (same folder, .html).
//  B. Bernini's own figures for the oval, 890 by 670 palmi, in the plan Leonardo Agostini sent to Leopoldo de' Medici
//     on 22 September 1657 ("dal sig.r Cavaliere Bernini medesimo"), the same in Carlo Fontana's Tempio Vaticano
//     (1694): M. Villani, "Il colonnato di piazza S. Pietro", Roma: Gangemi, 2016, p. 147, who shows they are those of
//     an oval drawn as Serlio's fourth figure (two circles, each through the other's centre). Each arm: "142 colonne
//     ed i 44 pilastri" (the same book, on the works of 1659 to 1667).
//  W. Italian Wikipedia, "Piazza San Pietro" (https://it.wikipedia.org/wiki/Piazza_San_Pietro): the rise of 3%
//     between the obelisk and the façade; the colonnade "sollevato di tre gradini uniformi".
// The colonnade's order (column, entablature, balustrade, the rows' diameters and intervals) is in the room's
// _rome-data.ts, from Villani; the dome's section in the lab's _holy-cities-dome-data.ts, from Letarouilly's plates.

/** One Roman palmo. */
export const PALMO = 0.2234;

/** The oval (B): its long axis, across the site axis, and its short axis, along it; the radius of each hemicycle's
 *  circle (a third of the long axis) and how far its centre lies from the obelisk (half that radius). */
export const OVAL = {
  long: 890 * PALMO,
  short: 670 * PALMO,
  radius: (890 / 3) * PALMO,
  centre: (890 / 6) * PALMO,
} as const;

/** The colonnade (V; the counts per arm from B). */
export const COLONNADE = {
  columns: 284,
  pillars: 88,
  rows: 4,
  columnsPerArm: 142,
  pillarsPerArm: 44,
  /** through the four rows */
  through: 16.77,
  /** an arm along its inner and its outer side */
  innerLength: 163,
  outerLength: 202,
  column: 13,
  statues: 140,
  statue: 3.1,
  arms: 6,
  steps: 3,
} as const;

/** Maderno's façade (V). */
export const FACADE = {
  /** without the statues */
  height: 45.5,
  width: 116,
  column: { height: 27.48, circumference: 8.7, diameter: 2.77 },
  pediment: { height: 7.5, length: 30 },
  /** the eleven Apostles and St John the Baptist; the Redeemer in the middle */
  statue: 5.65,
  redeemer: 6,
  arms: 6,
  entrances: 5,
  balconies: 5,
} as const;

/** The obelisk (V): the shaft, and its base. */
export const OBELISK = { shaft: 25.36, base: 8.25, tonnes: 330 } as const;

/** Each fountain (V): Maderno's (1614) to the right of the obelisk for someone facing the basilica, which is the
 *  north; Bernini's twin (1667, V has it under fontana-sinistra) to the south. */
export const FOUNTAIN = {
  height: 8,
  upperBasinCircumference: 16,
  octagonalBasinCircumference: 30,
} as const;

/** The dome (V, cupolone-lanterna). `crossTopFromStreet` is "from street level"; Letarouilly's plates 22 and 24 put
 *  the cross's top 132.75 m above the basilica's floor, and the figure long printed for it is 136.57 m. */
export const DOME = { inner: 41.5, outer: 58.9, ball: 2.5, cross: 3.33, crossTopFromStreet: 133.3 } as const;

/** The sundial of 1817 (V, meridiana): a strip of grey granite with seven marble discs, from the obelisk's foot
 *  toward the right-hand (north) colonnade; and the sixteen marble discs of the winds round the obelisk (V,
 *  rosa-venti); and the two round white marble plaques, 20 cm, at the centres of the hemicycles (V,
 *  piastrelle-centro-del-colonnato). */
export const PAVING = { meridian: 70.79, meridianDiscs: 7, windDiscs: 16, centreStone: 0.2 } as const;

/** The square's rise between the obelisk and the façade (W). */
export const RISE = 0.03;
