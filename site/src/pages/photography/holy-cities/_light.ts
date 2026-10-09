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
import { palmsGround } from './_palms';
import { romeShaft } from './_rome-shaft';
import { duomoGround } from './_duomo';
import { mountJoin } from './_join';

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

/**
 * Which ground for which city, in the room's order: three scenes, each opening its city with a title, then quiet
 * behind that city's photographs (Jack, October 5, 2026). Left out of the page that day and kept in the tree and on
 * their lab pages: _shafts.ts ("Inside the dome"), _climb.ts, _street.ts, _colour.ts.
 */
const GROUNDS: Record<string, LightGround> = {
  'holy-sepulchre': candleGround, // the candle scene that opens Jerusalem, and the candles' return at the room's end
  // (the Wall's own painted sheet, _wall.ts wallGround, left the page on October 7, 2026: the Wall's stone is the
  // candle ground's own masonry run on in daylight. It stays in the tree, and on /lab/holy-cities-wall.)
  'palm-sunday': palmsGround, // the palms that open Rome, then pale stone with fronds at the window's foot
  'rome-shaft': romeShaft, // Rome's world, laid in the page: the colonnade in travertine from the sky to the river wall
  florence: duomoGround, // the Duomo from the bell tower that opens Florence, then the marble behind its photographs
};

const mounted: LightHandle[] = [];
let unjoin: (() => void) | null = null;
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
      const handle = (() => {
        try {
          return ground({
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
          });
        } catch (err) {
          // one ground failing to mount must not take the others, or the photographs' page, with it
          console.error(`holy cities: the ${id} ground did not mount`, err);
          host.remove();
          return null;
        }
      })();
      if (handle) mounted.push(handle);
    }
    // Rome to Florence: the haze under Rome's foot, over the head of Florence's track (after Florence's ground)
    unjoin = mountJoin(room);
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
    unjoin?.();
    unjoin = null;
  },
});
