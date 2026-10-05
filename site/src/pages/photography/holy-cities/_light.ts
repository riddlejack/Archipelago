// The room's light: which generated ground is mounted for which section. One import and one line per scene.
//
// A ground is a function of the room (LightContext) that mounts its scene in a host of its own, fixed to the window
// behind the photographs and under the rail, and returns a handle. The room's layer hook (components/room/layers.ts)
// gives the fixed host; this file gives each ground its own box in it, tells it when the page's boxes have moved, and
// keeps the room's loop (which feeds the quality governor) running while any ground is on screen. A ground owns the
// passage into its section too, and stays within its section: it is black and idle outside it.
//
// _HolyCities.astro imports this file and nothing else of the room's light.
import { registerRoomLayer, type LayerHosts, type LayerState } from '../../../components/room/layers';
import { candleGround } from './_candles';
import { wallGround } from './_wall';
import { palmsGround } from './_palms';
import { shaftsGround } from './_shafts';
import { climbGround } from './_climb';
import { duomoGround } from './_duomo';
import { streetGround } from './_street';
import { colourGround } from './_colour';

export { PASSAGE_SCREENS as LIGHTS_SCREENS } from './_candles';

export interface LightRect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}
export interface LightContext {
  /** the room's root, .room[data-room="holy-cities"] */
  room: HTMLElement;
  /** this ground's own box: fixed, the whole window, behind the photographs and under the rail */
  host: HTMLElement;
  /** a section by its anchor */
  section(id: string): HTMLElement | null;
  /** an element's box in document px */
  doc(el: Element): LightRect;
  /** the boxes of the photographs in these sections, document px */
  photos(...sections: string[]): LightRect[];
  /** one photograph's frame, by id */
  photo(id: string): HTMLElement | null;
  /** the boxes of the rail's text and instrument while it is pinned, WINDOW px (empty where the rail is not beside the photographs) */
  railText(): LightRect[];
}
export interface LightHandle {
  relayout(): void;
  /** whether it has anything on screen now (keeps the room's loop, and so the governor, running) */
  onScreen?(): boolean;
  destroy(): void;
}
export type LightGround = (ctx: LightContext) => LightHandle;

/** Which ground for which section, in the room's order. */
const GROUNDS: Record<string, LightGround> = {
  'holy-sepulchre': candleGround, // with its passage from the opener, "the lights go down"
  'western-wall': wallGround, // with its passage out of the church, the door of daylight (laid over the candles until they are out)
  'palm-sunday': palmsGround, // with its passage, the palms coming up under the last of the Wall's stone
  'st-peters-dome': shaftsGround, // with the way in from the square, the light in the dome, and the same light stopped for 21 April
  climb: climbGround, // between the two shells: the dome in section and the climb, after the dome's rows (laid over the light inside the dome)
  florence: duomoGround, // with its passage out of 21 April's still dark, the Duomo from the bell tower, and the marble wall behind the rows
  street: streetGround, // the way in from the wall's foot and the four grounds seen looking down, on a sheet of its own in the page
  elsewhere: colourGround, // with the way in from the street's gravel, the Sagrada Família's coloured light on a floor, and the room's ending
};

const mounted: LightHandle[] = [];
let boxes = '';
registerRoomLayer('holy-cities', {
  animate: true,
  wants: () => mounted.some((h) => h.onScreen?.() ?? false),
  mount(hosts: LayerHosts) {
    if (!hosts.sky) return;
    const room = hosts.room;
    const doc = (el: Element): LightRect => {
      const r = el.getBoundingClientRect();
      return { left: r.left + window.scrollX, top: r.top + window.scrollY, right: r.right + window.scrollX, bottom: r.bottom + window.scrollY };
    };
    const desk = window.matchMedia('(min-width: 960px)');
    for (const [id, ground] of Object.entries(GROUNDS)) {
      const host = document.createElement('div');
      host.dataset.light = id;
      host.style.cssText = 'position:absolute;inset:0;overflow:hidden;pointer-events:none;';
      hosts.sky.appendChild(host);
      mounted.push(
        ground({
          room,
          host,
          section: (s) => room.querySelector<HTMLElement>(`section.visit[id="${s}"]`),
          doc,
          photos: (...sections) => sections.flatMap((s) => [...room.querySelectorAll<HTMLElement>(`section.visit[id="${s}"] figure[data-photo] .photo__frame`)].map(doc)),
          photo: (pid) => room.querySelector<HTMLElement>(`figure[data-photo="${pid}"] .photo__frame`),
          railText: () =>
            desk.matches
              ? [...room.querySelectorAll<HTMLElement>('.rail__inner > *')].flatMap((el) => {
                  const r = el.getBoundingClientRect();
                  return r.width > 0 && r.height > 0 ? [{ left: r.left, top: r.top, right: r.right, bottom: r.bottom }] : [];
                })
              : [],
        }),
      );
    }
  },
  frame(state: LayerState) {
    // a photograph arriving moves the sections: tell the grounds
    const now = state.sections.map((s) => `${Math.round(s.top)},${Math.round(s.bottom)}`).join(';') + `|${state.vw}x${state.vh}`;
    if (now === boxes) return;
    boxes = now;
    for (const h of mounted) h.relayout();
  },
  unmount() {
    for (const h of mounted.splice(0)) h.destroy();
  },
});
