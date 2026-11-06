// The islands page: how each island is woken. One dynamic import each, so an island's code and data are asked for
// only when it is chosen, and a file another thread has half saved breaks that island alone.
//
// Each loader does what the island's own lab page does (site/src/pages/lab/island-<name>.astro) and no more: it
// makes the def and, after the mount, wires the island's one touch to a click on the slab. The islands' folders are
// their threads'; nothing here reaches past what each def exports.
import type { IslandDef, IslandHandle } from '../types';
import type { IslandId } from './words';
import { cue } from '../../sound/cue';

export interface Woken {
  def: IslandDef;
  /** After the mount: a click on the slab is the island's toy (ISLANDS.md, section 9). */
  wire?: (handle: IslandHandle) => void;
}

export const LOAD: Record<IslandId, (q: URLSearchParams) => Promise<Woken>> = {
  abisko: async () => {
    const { abiskoDef } = await import('../abisko/def');
    const def = abiskoDef({});
    return {
      def,
      wire: (handle) => {
        handle.onPick((e) => {
          // (the crack's sound: sound/scenes/islands.ts, when the click landed on the ice)
          if (e.type === 'up' && def.abisko.click(e.point)) {
            cue('island-ice', { x: e.client[0], px: e.point?.x, py: e.point?.y, pz: e.point?.z });
            // the click sent the sled team: it gets up barking (sound/team-start.ts)
            const team = def.abisko.teamSent();
            if (team) cue('island-team', { metres: team.metres, pan: team.pan, t0: performance.now() });
          }
        });
      },
    };
  },

  australia: async () => {
    // the engine hands the pointer to the island's sea by itself
    const { default: def } = await import('../australia/def');
    return { def };
  },

  'sand-to-sea': async (q) => {
    const { loadSandToSea } = await import('../sand-to-sea/def');
    // the island's own default layout (the Tinfou cut, 't'), or ?layout=a|b as its lab page reads it
    const asked = q.get('layout');
    const { def, places } = await loadSandToSea(asked === 'a' || asked === 'b' ? asked : 't', q);
    return {
      def,
      wire: (handle) => {
        // the thumper and the worm, where the island's thread has them switched on (`?worm=1` for now)
        if (places.worm) handle.onPick(places.worm.pick);
      },
    };
  },

  'high-places': async (q) => {
    const { loadHighPlaces } = await import('../high-places/def');
    // the island's own default cut, and its ?cut= (High places' thread, October 8: the village)
    const { def } = await loadHighPlaces(undefined, q);
    return { def };
  },

  'holy-cities': async () => {
    const { holyCities } = await import('../holy-cities/def');
    return {
      def: holyCities(location.search),
      wire: (handle) => {
        // a gust over the square (islands/holy-cities/fronds.ts), as the island's lab page reaches it
        handle.onPick((e) => {
          if (e.type !== 'up' || !e.point) return;
          (globalThis as { __holyCities?: { gust?: (p: { x: number; z: number }) => void } }).__holyCities?.gust?.(e.point);
        });
      },
    };
  },

  wyoming: async () => {
    const { default: makeDef, setPoses, setSheetsBase } = await import('../wyoming/def');
    // where he stood, when the poses run has written it (the island has a fallback)
    const poses = Object.values(import.meta.glob('../wyoming/data/poses.json', { import: 'default' }))[0];
    if (poses) setPoses(await poses());
    setSheetsBase(`${import.meta.env.BASE_URL.replace(/\/$/, '')}/_islands/wyoming/`);
    return { def: makeDef() };
  },
};
