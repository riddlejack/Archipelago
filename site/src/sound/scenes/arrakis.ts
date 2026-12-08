// Arrakis's room in sound (the room's code id is sand-to-sea; November 5, 2026). Jack, that day: "we can still get
// environmental noise for the desert part of the room. Probably a slightly different noise that it turns into during
// the greening section. Maybe some rain for the Barcelona section, and then probably just environmental water beach
// kind of noises for the Mallorca section" (the sandworm and the thumper are tabled: nothing here for them). Each of
// those is a bed where its picture is, cross-fading with the scroll (passages.ts), in the page's order:
// - the opener, the lighthouse at night: the sea far below the cape and a little wind (the island it was entered
//   from, carried on: the same two recordings);
// - the night sky over Zagora: the desert at night, still, almost silent;
// - Morocco and the dunes, and the greening's dry sand: the desert, the wind's breeze and the grains' hiss (a
//   recording since November 6, below);
// - Barcelona's row in the greening's rain: steady rain in Barcelona (a recording made there);
// - the greening after it: the wind through the coming grass, and the braided wash's water running (a soft close
//   stream, the Wyoming island's recording);
// - the shallows at the passage's end and Mallorca: the beach, the waves at the water's edge of a Mallorcan bay;
// - Cinque Terre: the cape's sea calmer and further off, lower again under the colophon.
// The worm, the thumper and the sea's own toys stay silent.
// Later on November 5 the sea, the cape's wind and the rain became recordings (they had been noise through filters;
// sources in site/public/_sound/CREDITS.md); the night and the grass are still made here.
// November 6 (Jack, the night before, verbatim §9 of docs/ideation/2026-11-05-launch-day-recording-and-site-review
// .verbatim.md: "the sand sounds too much like maybe light hail or rain. It doesn't really sound like sand kind of
// gliding along a dune ... a thin layer of the sand to kind of be getting blown around. Not overly aggressively, it's
// not a sandstorm ... the same way spice scatters in Dune"): the sand is a recording now, wind-blown grains running
// over a dune, only their hiss (above 1 kHz; the wind on the phone's microphone below it is cut away) with its gusts
// evened, over the night's soft breeze. The synthesized sand (beds.ts sand) was grains drawn one by one, about 1400 a
// second, and each was heard: a crackle (kurtosis 5.5 above 2.5 kHz, where a hiss is 3), the hail he heard.
import { type Bed, sage, wind } from '../beds';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { recordedLayer, recording } from '../recorded';
import { every, middle, onPage, weightAt } from './passages';

export type ArrakisPassage = 'cape' | 'night' | 'desert' | 'rain' | 'green' | 'beach' | 'calm';
export type ArrakisLayer = 'capeSea' | 'capeAir' | 'nightAir' | 'sand' | 'rain' | 'grass' | 'wash' | 'beachSea' | 'calmSea';
export const ARRAKIS_PASSAGES: ArrakisPassage[] = ['cape', 'night', 'desert', 'rain', 'green', 'beach', 'calm'];

/** The recordings the room plays (under /_sound/; source, author, licence and cut of each in CREDITS.md), all CC0:
 *  - sand: Vrymaa's wind-blown sand running over a dune, its hiss;
 *  - wash: the greening's braided wash, kyles's close soft stream (the Wyoming island's);
 *  - sea: the coast of Mallorca at night, pulswelle's Santa Ponsa coast, the waves breaking on its rocks: the cape's
 *    sea from above it, Cinque Terre's further off, and Mallorca's island's (islands.ts);
 *  - wind: bruno.auzet's strong sea wind through the brush of a coastal path (Porz Merrien, Brittany): the cape's
 *    wind, and the island's;
 *  - beach: SKrafft's waves close up in a Mallorcan bay, the water's edge;
 *  - rain: Hal9000's rain in Barcelona, steady, no thunder or traffic standing out. */
export const ARRAKIS_FILES = {
  sand: 'arrakis-sand-825860.m4a',
  wash: 'wy-wade-637960.m4a',
  sea: 'mallorca-sea-876663.m4a',
  wind: 'cape-wind-706471.m4a',
  beach: 'mallorca-beach-681374.m4a',
  rain: 'bcn-rain-385734.m4a',
};
/** How the sea recording is heard: from the top of the cape (`above`, a low-pass in Hz, darker), and calmer and
 *  further off at Cinque Terre (`far`); each recording's loop crossfaded over `fade` seconds. */
export const ARRAKIS_SEA = { above: 2400, far: 1300, fade: 3 };

/** Each passage's layers, at their shares of the layer's designed level: set by measuring each passage alone
 *  (tools/sound/samples.ts level-arrakis-*), the main passages near -28 LUFS short-term, the night quieter. */
export const ARRAKIS_MIX: Record<ArrakisPassage, Partial<Record<ArrakisLayer, number>>> = {
  cape: { capeSea: 0.44, capeAir: 0.245 },
  night: { nightAir: 1.8, sand: 0.1 },
  desert: { sand: 0.6, nightAir: 1.8 },
  rain: { rain: 0.66 },
  green: { grass: 1.33, wash: 0.74 },
  beach: { beachSea: 0.74 },
  calm: { calmSea: 0.8 },
};

export type ArrakisBufs = Partial<Record<keyof typeof ARRAKIS_FILES, AudioBuffer | null>>;
type Layer = Pick<Bed, 'set' | 'stop'>;

/** A recording as a layer: looped, levelled, silent until set; null until its file has arrived (the layer is made at
 *  the next read after it does). */
function recorded(m: Mix, buf: AudioBuffer | null | undefined, offset: number, lowpass?: number): Layer | null {
  return buf ? recordedLayer(m.ctx, buf, m.beds, { rms: 0.1, offset, lowpass, fade: buf.duration > 40 ? ARRAKIS_SEA.fade : 1.5 }) : null;
}

/** Each layer made the first time a passage needs it (a visitor who never scrolls to the sea never makes it). */
const MAKE: Record<ArrakisLayer, (m: Mix, b: ArrakisBufs) => Layer | null> = {
  capeSea: (m, b) => recorded(m, b.sea, 0, ARRAKIS_SEA.above),
  capeAir: (m, b) => recorded(m, b.wind, 0),
  nightAir: (m) => wind(m.ctx, m.beds, { strength: 0.12, brightness: 0.18, whistle: 0, gustiness: 0.4, speed: 0.5, seed: 94, level: 0 }),
  sand: (m, b) => recorded(m, b.sand, 0),
  rain: (m, b) => recorded(m, b.rain, 0),
  grass: (m) => sage(m.ctx, m.beds, { strength: 0.4, gustiness: 0.7, seed: 95, level: 0 }),
  wash: (m, b) => recorded(m, b.wash, 5),
  beachSea: (m, b) => recorded(m, b.beach, 0),
  calmSea: (m, b) => recorded(m, b.sea, 30, ARRAKIS_SEA.far),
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
  // the opener's two recordings first (often already in the cache: the island it was entered from plays them), then
  // the rest in the page's order
  const bufs: ArrakisBufs = {};
  const get = (k: keyof typeof ARRAKIS_FILES) => recording(m.ctx, ARRAKIS_FILES[k]).then((b) => { bufs[k] = b; });
  void Promise.all([get('sea'), get('wind')]).then(() => Promise.all([get('sand'), get('rain'), get('wash'), get('beach')]));
  const beds = arrakisBeds(m, bufs);
  const q = (s: string) => document.querySelector(s);
  const el: ArrakisMarks = { opener: q('#opener'), sky: q('[data-sts-slot="night-sky"]'), pass: q('[data-sts-slot="greening"]'), bcn: q('.sts-bcn'), ct: q('#cinque-terre'), colophon: q('#colophon') };
  let last: Partial<Record<ArrakisPassage, number>> = {};
  const stop = every(() => { last = arrakisWeights(el); beds.set(last); }, 250);
  // debug: window.__arrakisSound() is the passages' weights at the last read
  (window as unknown as { __arrakisSound?: () => unknown }).__arrakisSound = () => last;
  return { stop() { stop(); beds.stop(0.5); } };
}
