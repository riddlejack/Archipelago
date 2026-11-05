// Arrakis's room in sound (the room's code id is sand-to-sea; November 5, 2026). Jack, that day: "we can still get
// environmental noise for the desert part of the room. Probably a slightly different noise that it turns into during
// the greening section. Maybe some rain for the Barcelona section, and then probably just environmental water beach
// kind of noises for the Mallorca section" (the sandworm and the thumper are tabled: nothing here for them). Each of
// those is a bed where its picture is, cross-fading with the scroll (passages.ts), in the page's order:
// - the opener, the lighthouse at night: the sea far below the cape and a little wind (the island it was entered
//   from, carried on);
// - the night sky over Zagora: the desert at night, still, almost silent;
// - Morocco and the dunes, and the greening's dry sand: the desert, the wind's breeze and the grains' hiss (beds.ts
//   sand);
// - Barcelona's row in the greening's rain: rain on the ground and the standing water;
// - the greening after it: the wind through the coming grass, and the braided wash's water running (a soft close
//   stream, the Wyoming island's recording);
// - the shallows at the passage's end and Mallorca: the beach, the surf at the water's edge and the sea's breeze;
// - Cinque Terre: the same sea calmer and further off, lower again under the colophon.
// The worm, the thumper and the sea's own toys stay silent.
import { type Bed, rain, sage, sand, surf, wind } from '../beds';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { loopRecording, recording } from '../recorded';
import { every, middle, onPage, weightAt } from './passages';

export type ArrakisPassage = 'cape' | 'night' | 'desert' | 'rain' | 'green' | 'beach' | 'calm';
export type ArrakisLayer = 'capeSea' | 'capeAir' | 'nightAir' | 'sand' | 'rain' | 'grass' | 'wash' | 'beachSea' | 'beachAir' | 'calmSea';
export const ARRAKIS_PASSAGES: ArrakisPassage[] = ['cape', 'night', 'desert', 'rain', 'green', 'beach', 'calm'];

/** The recording the greening's wash plays (under /_sound/; CREDITS.md): kyles's close soft stream, CC0. */
export const ARRAKIS_FILES = { wash: 'wy-wade-637960.m4a' };

/** Each passage's layers, at their shares of the layer's designed level: set by measuring each passage alone
 *  (tools/sound/samples.ts level-arrakis-*), the main passages near -28 LUFS short-term, the night quieter. */
export const ARRAKIS_MIX: Record<ArrakisPassage, Partial<Record<ArrakisLayer, number>>> = {
  cape: { capeSea: 0.68, capeAir: 0.38 },
  night: { nightAir: 1.8, sand: 0.26 },
  desert: { sand: 3.6 },
  rain: { rain: 1.33 },
  green: { grass: 1.33, wash: 0.74 },
  beach: { beachSea: 0.92, beachAir: 0.37 },
  calm: { calmSea: 0.8 },
};

export interface ArrakisBufs { wash: AudioBuffer | null }
type Layer = Pick<Bed, 'set' | 'stop'>;

/** A recording as a layer: looped, levelled, silent until set. */
function recorded(m: Mix, buf: AudioBuffer, offset: number): Layer {
  const c = m.ctx;
  const l = loopRecording(c, buf, m.beds, { rms: 0.1, offset });
  return {
    set(v, s = 0.8) { l.out.gain.setTargetAtTime(v, c.currentTime, Math.max(0.01, s) / 3); },
    stop(s = 1) { l.out.gain.setTargetAtTime(0, c.currentTime, Math.max(0.01, s) / 3); l.stop(c.currentTime + s + 0.1); },
  };
}

/** Each layer made the first time a passage needs it (a visitor who never scrolls to the sea never makes it). */
const MAKE: Record<ArrakisLayer, (m: Mix, b: ArrakisBufs) => Layer | null> = {
  capeSea: (m) => surf(m.ctx, m.beds, { distance: 0.85, period: 5.9, seed: 91, level: 0 }),
  capeAir: (m) => wind(m.ctx, m.beds, { strength: 0.3, brightness: 0.35, whistle: 0.08, gustiness: 0.55, seed: 92, level: 0 }),
  nightAir: (m) => wind(m.ctx, m.beds, { strength: 0.12, brightness: 0.18, whistle: 0, gustiness: 0.4, speed: 0.5, seed: 94, level: 0 }),
  sand: (m) => sand(m.ctx, m.beds, { wind: 0.5, seed: 93, level: 0 }),
  rain: (m) => rain(m.ctx, m.beds, { heavy: 0.35, leaves: 0.25, seed: 96, level: 0 }),
  grass: (m) => sage(m.ctx, m.beds, { strength: 0.4, gustiness: 0.7, seed: 95, level: 0 }),
  wash: (m, b) => (b.wash ? recorded(m, b.wash, 5) : null),
  beachSea: (m) => surf(m.ctx, m.beds, { distance: 0.2, period: 5.9, seed: 97, level: 0 }),
  beachAir: (m) => wind(m.ctx, m.beds, { strength: 0.25, brightness: 0.45, whistle: 0, gustiness: 0.5, seed: 98, level: 0 }),
  calmSea: (m) => surf(m.ctx, m.beds, { distance: 0.6, period: 7, seed: 99, level: 0 }),
};

/** The room's beds for given passage weights (0..1 each). Shared by the room and the level renders. */
export function arrakisBeds(m: Mix, bufs: ArrakisBufs) {
  const layers: Partial<Record<ArrakisLayer, Layer>> = {};
  const last: Partial<Record<ArrakisLayer, number>> = {};
  return {
    set(w: Partial<Record<ArrakisPassage, number>>, seconds = 0.8) {
      const lv: Partial<Record<ArrakisLayer, number>> = {};
      for (const p of ARRAKIS_PASSAGES) {
        const x = w[p] ?? 0;
        if (x <= 0) continue;
        for (const [k, g] of Object.entries(ARRAKIS_MIX[p]) as [ArrakisLayer, number][]) lv[k] = Math.min(4, (lv[k] ?? 0) + x * g);
      }
      for (const k of Object.keys(MAKE) as ArrakisLayer[]) {
        const v = lv[k] ?? 0;
        if (v > 0.001 && !layers[k]) { const l = MAKE[k](m, bufs); if (l) layers[k] = l; }
        const l = layers[k];
        if (l && Math.abs((last[k] ?? -1) - v) > 0.003) { l.set(v, seconds); last[k] = v; }
      }
    },
    stop(s = 1) { for (const l of Object.values(layers)) l?.stop(s); },
  };
}

export interface ArrakisMarks { opener: Element | null; sky: Element | null; pass: Element | null; bcn: Element | null; ct: Element | null; colophon: Element | null }

/** The passages' weights for where the window's middle is. The greening's shore is 3.72 of its 4.5 screens down
 *  (lab/_sand-to-sea-greening.ts SHORE_U), so 0.78 of a screen above the passage's foot. */
export function arrakisWeights(el: ArrakisMarks): Partial<Record<ArrakisPassage, number>> {
  const { y, vh } = middle();
  const op = onPage(el.opener), sky = onPage(el.sky), pass = onPage(el.pass), bcn = onPage(el.bcn), ct = onPage(el.ct), col = onPage(el.colophon);
  if (!op || !sky || !pass || !bcn || !ct) return { desert: 1 };
  const shore = pass.bottom - 0.78 * vh;
  const end = col ? 1 - 0.6 * weightAt(y, { a: col.top - 0.3 * vh, b: col.top + 0.5 * vh, c: Infinity, d: Infinity }) : 1;
  return {
    cape: weightAt(y, { a: -Infinity, b: -Infinity, c: op.bottom - 0.3 * vh, d: op.bottom + 0.5 * vh }),
    night: weightAt(y, { a: op.bottom - 0.3 * vh, b: op.bottom + 0.5 * vh, c: sky.bottom - 0.8 * vh, d: sky.bottom + 0.2 * vh }),
    desert: weightAt(y, { a: sky.bottom - 0.8 * vh, b: sky.bottom + 0.2 * vh, c: pass.top + 0.4 * vh, d: bcn.top - 0.2 * vh }),
    rain: weightAt(y, { a: pass.top + 0.4 * vh, b: bcn.top - 0.2 * vh, c: bcn.bottom, d: bcn.bottom + 0.8 * vh }),
    green: weightAt(y, { a: bcn.bottom, b: bcn.bottom + 0.8 * vh, c: shore - 0.6 * vh, d: shore + 0.3 * vh }),
    beach: weightAt(y, { a: shore - 0.6 * vh, b: shore + 0.3 * vh, c: ct.top - 0.3 * vh, d: ct.top + 0.5 * vh }),
    calm: weightAt(y, { a: ct.top - 0.3 * vh, b: ct.top + 0.5 * vh, c: Infinity, d: Infinity }) * end,
  };
}

export default function arrakisScene(m: Mix, _env: SceneEnv): Scene {
  m.setSpace('open');
  placeMix(m, 'sand-to-sea');
  const bufs: ArrakisBufs = { wash: null };
  void recording(m.ctx, ARRAKIS_FILES.wash).then((b) => { bufs.wash = b; });
  const beds = arrakisBeds(m, bufs);
  const q = (s: string) => document.querySelector(s);
  const el: ArrakisMarks = { opener: q('#opener'), sky: q('[data-sts-slot="night-sky"]'), pass: q('[data-sts-slot="greening"]'), bcn: q('.sts-bcn'), ct: q('#cinque-terre'), colophon: q('#colophon') };
  let last: Partial<Record<ArrakisPassage, number>> = {};
  const stop = every(() => { last = arrakisWeights(el); beds.set(last); }, 250);
  // debug: window.__arrakisSound() is the passages' weights at the last read
  (window as unknown as { __arrakisSound?: () => unknown }).__arrakisSound = () => last;
  return { stop() { stop(); beds.stop(0.5); } };
}
