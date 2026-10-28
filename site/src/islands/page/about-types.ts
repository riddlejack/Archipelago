// The About panels (October 21, 2026): one per island (islands/page/about-text.ts, shown by the islands page) and one
// per room (components/room/about-text.ts, shown inline in the room). Each is about the place and the build facts,
// in the first person, in three short parts and about 200 words in all. The making-of as a story (agents, rounds) is
// told once, elsewhere; not here. Every number in a panel comes from the making-of dossier with a receipt; nothing
// marked open there goes on a page. Pictures live under site/public/about/<piece>/ with a SOURCES.md beside them.
export interface AboutPicture {
  /** site-relative path, e.g. /about/wyoming-island/skyline-map.jpg */
  src: string;
  width: number;
  height: number;
  alt: string;
  caption?: string;
  /** survey evidence: his photograph registered to the model or the survey (a photograph matched to its terrain, a
   *  ridgeline, a plate solve). Drawn with the kit Figure's registration marks at its corners; never on an ordinary
   *  picture */
  survey?: boolean;
}

export interface AboutCredit {
  /** what it is, e.g. "Bare earth, 1 m" */
  what: string;
  /** where it came from, e.g. "USGS 3DEP lidar, flown 23 September 2022" */
  from: string;
  /** the licence's own short name, e.g. "Public domain", "CC BY 4.0", "ODbL" */
  licence?: string;
  href?: string;
}

export interface AboutStood {
  text: string;
  number: string;
  picture: AboutPicture;
}

export interface AboutPanel {
  /** the island's or room's id (islands/page/words.ts IslandId) */
  id: string;
  /** "Where I stood": two or three first-person sentences, the one number, the proof picture */
  stood: AboutStood;
  /** "What it is made of": the datasets and models, as credits */
  made: AboutCredit[];
  /** "The hard part": one wall, as a before and an after (one to three sentences each), with pictures where they exist */
  hard: { before: string; after: string; pictures?: [AboutPicture, AboutPicture] };
  /** one optional line under it all, headed "You would not notice": a single precision fact */
  notice?: string;
}

/** A room's panel (components/room/about-text.ts): an island's, and two things only a room's has. */
export interface RoomAboutPanel extends Omit<AboutPanel, 'hard'> {
  /** "Where I stood" while one of the room's switches is on (`root`: a selector the root element matches then, e.g.
   *  [data-hp-stack='on'] for High places' ?stack=on), shown in place of `stood` */
  stoodWhen?: { root: string; stood: AboutStood };
  /** may be left out (Abisko's, since October 28, 2026) */
  hard?: AboutPanel['hard'];
}
