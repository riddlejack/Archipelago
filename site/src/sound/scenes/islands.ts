// The islands page in sound (the prototype, October 29, 2026): the awake island's own air, under the page; a click
// on Abisko's ice cracks it (load.ts cues it); Enter's descent is a rush of air down to the vantage. Abisko has its
// bed, and Wyoming its recordings mixed by where the eye is (wyoming.ts, round three: silent until its set's files are
// in /_sound/); the others are silent until Jack picks (docs/photography-run/SOUND-MAP-2026-10-29.md).
//
// The page's state is read off <html> (data-island, data-live, data-entering, data-explaining: page.ts and
// explainer.ts write them), so the islands' code needs no wiring beyond the one cue.
import { type Bed, snow, wind } from '../beds';
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import type { Mix } from '../mix';
import { distantIce, iceCrack, whoosh, type CrackKind } from '../shots';
import { wyomingIsland } from './wyoming';

export type IslandBedKind = 'wind' | 'still';
/** Jack's picks (October 29): Abisko's island A; the crack his room pick, B (he did not want the lake's sound). Enter
 *  had no pick from him, so my recommendation stands. */
export const ISLANDS_DEFAULT = { abisko: 'wind' as IslandBedKind, enter: 'air' as 'air' | 'deep' | 'breath', crack: 'boom' as CrackKind };

/** Abisko's island: the wind over the frozen lake on the record's night (20 March, 3.7 to 4.7 m/s, the spindrift's
 *  streamers), the snow it carries, and the ice far out. `still` is the quieter night of the other three. */
export function abiskoIsland(m: Mix, kind: IslandBedKind = ISLANDS_DEFAULT.abisko) {
  const c = m.ctx;
  const beds: Bed[] = kind === 'wind'
    ? [
        wind(c, m.beds, { strength: 0.45, brightness: 0.35, whistle: 0.35, gustiness: 0.65, seed: 31 }),
        snow(c, m.beds, { density: 0.5, drift: 0.7, seed: 32, level: 0.8 }),
      ]
    : [wind(c, m.beds, { strength: 0.14, brightness: 0.15, whistle: 0, gustiness: 0.4, speed: 0.5, seed: 33 })];
  const ice = distantIce(c, m.fx, m.wet, { every: kind === 'wind' ? 30 : 18, gain: 0.12, first: 4 });
  return {
    set(v: number, s = 1) { for (const b of beds) b.set(v, s); ice.set(v, s); },
    stop(s = 1) { for (const b of beds) b.stop(s); ice.stop(); },
  };
}

type IslandSound = ReturnType<typeof abiskoIsland>;
const BEDS: Record<string, (m: Mix, env: SceneEnv) => IslandSound> = {
  abisko: (m, env) => abiskoIsland(m, (env.picks.abisko as IslandBedKind) ?? ISLANDS_DEFAULT.abisko),
  wyoming: (m, env) => wyomingIsland(m, env),
};

export default function islandsScene(m: Mix, env: SceneEnv): Scene {
  m.setSpace('lake');
  const html = document.documentElement;
  let current: { id: string; s: IslandSound } | null = null;
  let entered = false;

  const sync = () => {
    const id = html.dataset.island ?? '';
    const live = 'live' in html.dataset;
    const held = 'explaining' in html.dataset;
    if (current && current.id !== id) { current.s.stop(0.6); current = null; }
    if (!current && live && BEDS[id]) current = { id, s: BEDS[id](m, env) };
    if (current && !('entering' in html.dataset)) current.s.set(held ? 0.35 : 1, 0.8);
    if ('entering' in html.dataset && !entered) {
      entered = true;
      const h = (window as unknown as { __island?: { handle?: { ctx?: { def?: { descent?: { seconds?: number } } } } } }).__island;
      const secs = h?.handle?.ctx?.def?.descent?.seconds ?? 3.5;
      current?.s.set(0, secs * 0.7);
      if (!env.reducedMotion) {
        const kind = (env.picks.enter as 'air' | 'deep' | 'breath') ?? ISLANDS_DEFAULT.enter;
        whoosh(m.ctx, m.fx, m.ctx.currentTime + 0.02, { dur: secs + 0.4, kind, peak: 0.62, gain: 1.4 });
      }
    } else if (!('entering' in html.dataset)) entered = false;
  };
  const mo = new MutationObserver(sync);
  mo.observe(html, { attributes: true, attributeFilter: ['data-island', 'data-live', 'data-entering', 'data-explaining'] });
  sync();

  let crackAt = 0;
  return {
    cue(name: string, d: CueDetail) {
      if (name !== 'island-ice') return;
      const t = m.ctx.currentTime;
      if (t - crackAt < 0.15) return;
      crackAt = t;
      const pan = Math.max(-0.8, Math.min(0.8, (Number(d.x ?? innerWidth / 2) / innerWidth) * 2 - 1));
      const kind = (env.picks.crack as CrackKind) ?? ISLANDS_DEFAULT.crack;
      iceCrack(m.ctx, m.fx, m.wet, t + 0.005, { kind, strength: 0.85, pan, seed: Math.floor(Math.random() * 1e6) });
    },
    stop() { mo.disconnect(); current?.s.stop(0.3); },
  };
}
