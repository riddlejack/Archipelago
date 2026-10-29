// The first-visit explainer's words (page/explainer.ts, Explainer.astro). DRAFT FOR JACK, all of it: worded by the
// explainer's builder on October 28 and 29, 2026, in the register of the page's own lines (words.ts LABEL), for him to
// rewrite. The first two headings are the orchestrator's, from his ruling of October 28 (he approved the proposal of three cards, shown only at a first visit: docs/ideation/2026-10-28-photography-rulings-and-
// devices.verbatim.md). The third card's are redrafted three ways from his review that night (the card's wording about the journey and touching put him off and did not make clear the rooms hold the photographs:
// 2026-10-28-site-review-popup-and-water.verbatim.md); a is shown, ?xpwords=b or c shows the others.
// Each line says only what the site does: every island is cut from survey data (words.ts LABEL, "Modelled from"),
// Enter plays the island's descent to his vantage and cuts to his photograph (page.ts, THE DOOR), and the rooms'
// pieces answer as the third card's film shows them (Abisko's ice, Sand to sea's thumper, High places' lake, the palms).
import { PLACE } from './words';

export interface Words {
  /** the card's heading */
  title: string;
  /** its line where a mouse or a trackpad is the pointer */
  line: string;
  /** its line on a touch screen, where it differs */
  touch?: string;
}

export interface Card extends Words {
  /** the third card's other drafts, by the letter ?xpwords= asks for (this card's own is 'a') */
  drafts?: Record<string, Words>;
  /** the film's caption: where it was recorded; on a card whose film is a run of places, one per cut, in its order */
  captions: string[];
}

export const CARDS: Card[] = [
  {
    title: 'Six islands, cut from the real places I travelled',
    line: 'Each one is built from survey data of the ground, with the weather and light of when I was there. Drag to look around, and fly with W A S D.',
    // a phone shows a picture of the island, not the live one (fallback.ts): no controls to name; the page's own touch
    // line names them once an island is live on a tablet
    touch: 'Each one is built from survey data of the ground, with the weather and light of when I was there.',
    captions: [PLACE['holy-cities']],
  },
  {
    title: 'Enter lands you where I stood',
    line: 'Enter flies down to the spot I took the photograph from, then opens the room of photographs from that trip.',
    // the descents' order in the film (tools/film/explainer/make.mjs, DESCENTS): Mallorca last, the island the page
    // opens on, whose descent the visitor is about to take
    captions: (['wyoming', 'australia', 'abisko', 'high-places', 'holy-cities', 'sand-to-sea'] as const).map((id) => PLACE[id]),
  },
  {
    title: 'Each room is one trip’s photographs',
    line: 'Scroll down through them. The scene drawn around them comes from the same place, and parts of it move when you click or drag.',
    touch: 'Scroll down through them. The scene drawn around them comes from the same place, and parts of it move when you tap or drag.',
    drafts: {
      b: {
        title: 'Inside are the photographs',
        line: 'Each room is the photographs from one trip, in a scene drawn from where they were taken. Scroll through, and try clicking on the scene as you go.',
        touch: 'Each room is the photographs from one trip, in a scene drawn from where they were taken. Scroll through, and try tapping the scene as you go.',
      },
      c: {
        title: 'The photographs are in the rooms',
        line: 'Scroll through a trip’s photographs. Some of what is drawn between them reacts when you click, like the ice in Abisko or the lake in Hallstatt.',
        touch: 'Scroll through a trip’s photographs. Some of what is drawn between them reacts when you tap, like the ice in Abisko or the lake in Hallstatt.',
      },
    },
    // the rooms' order in the film (tools/film/explainer/make.mjs, CUTS); the rooms keep their own names
    captions: ['Abisko', 'Sand to sea', 'High places', 'Holy Cities'],
  },
];

/** The dialog's own name, and the link that opens it again. */
export const TITLE = 'How this works';
export const BACK = 'Back';
export const NEXT = 'Next';
export const DONE = 'Done';
export const CLOSE = 'Close';
/** The film's button: Play while its poster stands (reduced motion), Play again once it has played. */
export const PLAY = 'Play';
export const AGAIN = 'Play again';
/** The first card's live island, for its frame's title. */
export const LIVE_TITLE = 'The Vatican island, turning';
/** "1 of 3": the card's place, {i} and {n} filled in (Explainer.astro, explainer.ts) */
export const STEP = '{i} of {n}';
export const step = (i: number, n: number): string => STEP.replace('{i}', String(i)).replace('{n}', String(n));
