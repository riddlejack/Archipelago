// Australia's gulls (round six, the touches; Jack, review 3b, asked for gulls on the beach or in the air above). Silver
// gulls, Chroicocephalus novaehollandiae, the gull of his frame at Gibson Steps beach (australia-20260317-001, 13:47:
// one resting on the dry sand, white with a pale grey mantle, black wingtips with white mirrors, a red bill), drawn by
// the shared gull (../touches/gulls.ts: the form, the paths, the shader; its head comment). Here only this island's
// numbers:
//   - three along the cliffs' brink on the record's onshore wind (2.96 m/s from 199 degrees, water.ts; light for
//     slope soaring, so they flap more than Sand to sea's do), and one low over the surf along the waterline;
//   - two standing on the dry upper beach above the swash's reach (about 2 m over the datum, sand.ts's dry band; the
//     sun reaches it at the island's minute) near x 9.5, z -62, a few metres apart: looking round, pecking, a few steps
//     now and then, and once in each loop of about two and a half minutes up into a low circle over the beach and the
//     surf and down again;
//     drawn with the shared gull's standing form (round seven: a round body and head, a slender bill, short legs, the
//     wingtips closed over the tail; ../touches/gulls.ts, THE STANDING BIRD'S OWN FORM);
//   - their feet on the sand as drawn: the beach's drifts (sand.ts, sandRelief: swells of 11 m and lumps of 2.5 m, up
//     to 15 cm, laid into the ground's geometry near the camera) computed here on the CPU from the engine's own noise
//     (ground.ts, noiseTexture and GroundInputs.noise, copied: the same seeded value noise, the same rungs' angles
//     and offsets, read bilinearly at its full size as the ground's vertex stage reads it), faded as the ground
//     fades them (cdlod.ts: whole while a device pixel is under 2.5/144 m, gone past 2.5/72 m). If the engine's
//     noise or the beach's drifts change, this copy must change with them.
//   - each step the two on the sand take prints a track where the foot lands, kept and fading slowly (the whimsy lane,
//     November 7; bead site-lklw; ../touches/gull-tracks.ts, from his frames -001 and -002 of this beach).
// On by default (touches/switch.ts); ?gulls=off (or ?touches=off) leaves them out; ?gulls=<n> sets how many fly;
// ?gulltracks=0 leaves the footprints out.
import { SILVER, createGulls } from '../touches/gulls';
import type { IslandContext } from '../types';

/** The engine's ground noise (ground.ts, noiseTexture), the same bytes: 256 x 256, four channels. */
function groundNoise(): Uint8Array {
  const S = 256;
  const data = new Uint8Array(S * S * 4);
  let seed = 0x9e3779b9;
  const rnd = (): number => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const field = (cells: number): ((u: number, v: number) => number) => {
    const g = new Float32Array(cells * cells);
    for (let k = 0; k < g.length; k++) g[k] = rnd();
    const fade = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
    return (u, v) => {
      const x = u * cells, y = v * cells;
      const i = Math.floor(x), j = Math.floor(y);
      const fx = fade(x - i), fy = fade(y - j);
      const at = (a: number, b: number): number => g[(((b % cells) + cells) % cells) * cells + (((a % cells) + cells) % cells)];
      const top = at(i, j) + (at(i + 1, j) - at(i, j)) * fx;
      const bot = at(i, j + 1) + (at(i + 1, j + 1) - at(i, j + 1)) * fx;
      return top + (bot - top) * fy;
    };
  };
  for (let c = 0; c < 4; c++) {
    const a = field(16), b = field(32);
    for (let y = 0; y < S; y++) {
      for (let x = 0; x < S; x++) {
        const v = a(x / S, y / S) * 0.68 + b(x / S, y / S) * 0.32;
        data[(y * S + x) * 4 + c] = Math.max(0, Math.min(255, Math.round(((v - 0.5) * 1.9 + 0.5) * 255)));
      }
    }
  }
  return data;
}

/** The beach's drifts at (x, z), metres (sand.ts, sandRelief's first line), on the CPU. */
function makeDrift(ctx: IslandContext): (x: number, z: number) => number {
  const N = groundNoise(), S = 256;
  const LADDER = [2.5, 11, 45, 170];
  /** channel c of the rung nearest `wavelength` at world (x, z): GroundInputs.noise, read bilinearly (repeat) */
  const noise = (wavelength: number, c: number, x: number, z: number): number => {
    const k = LADDER.indexOf(wavelength) + 1;
    const a = 0.6 + k * 1.93, ca = Math.cos(a), sa = Math.sin(a);
    const u = (x * ca - z * sa) / (16 * wavelength) + 0.137 * k, v = (x * sa + z * ca) / (16 * wavelength) + 0.719 * k;
    const fx = u * S - 0.5, fy = v * S - 0.5, i = Math.floor(fx), j = Math.floor(fy), tx = fx - i, ty = fy - j;
    const at = (ii: number, jj: number) => N[((((jj % S) + S) % S) * S + (((ii % S) + S) % S)) * 4 + c] / 255;
    return (at(i, j) * (1 - tx) + at(i + 1, j) * tx) * (1 - ty) + (at(i, j + 1) * (1 - tx) + at(i + 1, j + 1) * tx) * ty;
  };
  const ss = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  return (x, z) => {
    const h = ctx.heightAt(x, z);
    // (the ground's steepness from the heights round the point: its "level" is 1 on the flat beach)
    const gx = (ctx.heightAt(x + 0.5, z) - ctx.heightAt(x - 0.5, z)), gz = (ctx.heightAt(x, z + 0.5) - ctx.heightAt(x, z - 0.5));
    const steep = 1 - 1 / Math.sqrt(1 + gx * gx + gz * gz);
    const upper = ss(0.7, 1.9, h) * (1 - ss(5, 7, h)) * (1 - ss(0.08, 0.2, steep));
    return ((noise(11, 2, x, z) - 0.5) * 0.24 + (noise(2.5, 1, x, z) - 0.5) * 0.06) * upper;
  };
}

/** The record's wind in the slab's frame (sand.ts: -z faces bearing 40, +x 130): 2.96 m/s toward bearing 19. */
const TOWARD = ((19 - 40) * Math.PI) / 180;

export function build(ctx: IslandContext): void {
  createGulls(ctx, {
    species: SILVER,
    count: 4,
    surf: 1,
    coast: { from: [-417.5, -105], to: [202.5, -105], seaward: [0, 1] },
    wind: { toward: [Math.sin(TOWARD), -Math.cos(TOWARD)], speed: 2.96 },
    standing: { spots: [[8.5, -63], [12, -61.2]], drift: { at: makeDrift(ctx), fade: [2.5 / 144, 2.5 / 72] }, period: 150,
      tracks: !['0', 'off'].includes(ctx.query.get('gulltracks') ?? '') },
    seed: 3121,
  });
}
