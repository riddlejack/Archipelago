// The first-visit explainer's words (page/explainer.ts, Explainer.astro). DRAFT FOR JACK, all of it: worded by the
// explainer's builder on October 28, 2026, in the register of the page's own lines (words.ts LABEL), for him to rewrite.
// The three headings are the orchestrator's, from his ruling that day (he approved the proposal of three cards, shown only at a first visit: docs/ideation/2026-10-28-photography-rulings-and-devices.verbatim.md).
// Each line says only what the site does: every island is cut from survey data (words.ts LABEL, "Modelled from"),
// Enter plays the island's descent to his vantage and cuts to his photograph (page.ts, THE DOOR), and the four rooms'
// pieces answer as the cards' clips show them (Abisko's ice, Sand to sea's thumper, High places' lake, the palms).

export interface Card {
  /** the card's heading */
  title: string;
  /** its line where a mouse or a trackpad is the pointer */
  line: string;
  /** its line on a touch screen, where it differs */
  touch?: string;
  /** the clip's caption: where it was recorded; on the rooms' card one per cut, in the clip's order */
  captions: string[];
}

export const CARDS: Card[] = [
  {
    title: 'Six islands, cut from the real places I travelled',
    line: 'Each one is built from survey data of the ground, with the weather and light of when I was there. Drag to look around, and fly with W A S D.',
    // a phone shows a picture of the island, not the live one (fallback.ts): no controls to name; the page's own touch
    // line names them once an island is live on a tablet
    touch: 'Each one is built from survey data of the ground, with the weather and light of when I was there.',
    captions: ['Vatican'],
  },
  {
    title: 'Enter lands you where I stood',
    line: 'Enter flies down to the spot I took the photograph from, then opens the room of photographs from that trip.',
    captions: ['Hallstatt'],
  },
  {
    title: 'Each room holds the trip, and things to touch',
    line: 'Scroll for the photographs. Most of what is drawn around them answers the pointer, so click around as you go.',
    touch: 'Scroll for the photographs. Most of what is drawn around them answers a tap, so try it as you go.',
    captions: ['Abisko · the ice', 'Sand to sea · the thumper', 'High places · the lake', 'Holy Cities · the palms'],
  },
];

/** The dialog's own name, and the link that opens it again. */
export const TITLE = 'How this works';
export const BACK = 'Back';
export const NEXT = 'Next';
export const DONE = 'Done';
export const CLOSE = 'Close';
export const PLAY = 'Play';
export const PAUSE = 'Pause';
/** "1 of 3": the card's place, {i} and {n} filled in (Explainer.astro, explainer.ts) */
export const STEP = '{i} of {n}';
export const step = (i: number, n: number): string => STEP.replace('{i}', String(i)).replace('{n}', String(n));
