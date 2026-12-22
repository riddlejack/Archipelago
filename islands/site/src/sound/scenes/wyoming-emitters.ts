// Wyoming's riders and elk in sound (November 5, 2026; Jack: "there's no noise from the horses trotting or whatever,
// walking. So if I move the person or the camera right next to a horse, I mean, I'd expect to hear something.
// Especially as they're walking around the bend, I would expect them to get louder and then quieter as they kind of
// pass the original camera spot", and "if I was right next to the elk that we have, there'd be kind of elk noises, or
// one of them might do the little, I don't know what it's called when they let out that big noise"; the design:
// docs/photography-run/SOUND-DESIGN-2026-11-05.md, 1.6).
//
// THE RIDERS (islands/wyoming/riders.ts writes each horse's place and its walk's phase to touches/sources.ts 'riders').
// - Hooves on the dirt trail: every footfall of the four horses nearest the eye, laid on the audio clock ahead of the
//   frame that draws it (the look-ahead scheduler: each tick lays the next LOOKAHEAD seconds), at the walk clip's own
//   four beats (the near hind at 0.85 of its cycle, near fore 0.10, off hind 0.35, off fore 0.60), so a hoof is heard as
//   it lands. Each from a bank of twelve takes of two horses walking a dirt road, a take at random, its pitch and level
//   varied a little. `4 -> 120 m, -6, air 25`: from the start view the file's middle passes 38 m off about 21 s in,
//   heard under the river and sage, coming up as they walk round the bend and going as they walk off.
// - A snort now and then (each horse every 20 to 60 s), `3 -> 50 m`.
// THE ELK (islands/wyoming/elk.ts writes each elk's place and its bout to 'elk'): three cows, the calf and the bull.
// - Grazing: grass torn and chewed, one voice for the herd at the nearest grazing elk, as loud as all of them (the root
//   of their summed squares), `2 -> 25 m`.
// - Their hooves when one walks, quieter than a horse's, `2 -> 25 m`.
// - Soft calls: now and then a cow or the calf calls (every 25 to 70 s; one soon after the eye comes within 60 m of the
//   herd, then every 12 to 35 s while it stays), `5 -> 150 m`: not from the start view, 184 m
//   off.
// - THE BUGLE, the bull's, rare: as he lifts his head to look round or starts to walk, when the eye is within 150 m of
//   him (and has been for 3 s), at most once in four minutes. `20 -> 1500 m, -6, air 150`, 12 dB over the bed at 20 m.
//   8 August is about three weeks before the rut, when bulls bugle; Jack asked for it (his words above), so it is a
//   liberty with the date, kept rare. ?elkbugle=0 turns it off.
import { readSource } from '../../islands/touches/sources';
import type { SceneEnv } from '../index';
import type { Mix } from '../mix';
import { recording } from '../recorded';
import { audioTimeOf, bankOf, db, falloff, warm, type Falloff, type Space } from '../space';
import { emitters, switchedOff, type Emitters } from './emitters';

/** The recordings (credits in site/public/_sound/CREDITS.md); a bank's slot and takes as cut (bank.py). */
export const WY_FILES = {
  hooves: 'wy-hooves-159498.m4a',
  snorts: 'wy-snorts-437111.m4a',
  graze: 'wy-elk-graze-365138.m4a',
  mews: 'wy-elk-mews-nps.m4a',
  bugle: 'wy-elk-bugle-nps.m4a',
  eagle: 'wy-eagle-calls-nps.m4a',
};
export const WY_BANKS = { hooves: [0.3, 12], snorts: [1.4, 5], mews: [2.5, 3], bugle: [8.2, 3], eagle: [3.8, 4] } as const;

/** Levels (dB, a bank's take at its peak of 0.9, a loop at RMS 0.1; on the island's trim, mix.ts PLACE island-wyoming)
 *  and falloffs, set by measuring the island (tools/sound/emitters-check.mjs). */
export const WY = {
  hoof: { r0: 4, rMax: 120, air: 25 } as Falloff,
  /** November 6, 5 dB up (Jack, after midnight on the 5th: "If there is horse audio, it is very, very quiet ... Even
   *  when I zoom my camera into right beneath the hooves of the horses as they're walking, I can barely hear anything
   *  ... definitely increase the sound of the horse hooves"; q9 had them +4.8 dB over the bed under a horse) */
  hoofDb: -2,
  snort: { r0: 3, rMax: 50, air: 30 } as Falloff,
  snortDb: -6,
  graze: { r0: 2, rMax: 25, air: 30 } as Falloff,
  /** 2 dB up November 6 ("When I go right next to the elk and they're eating, there's no sound of them eating"; q9 had
   *  the chewing +1.2 dB over the bed 4 m from a cow) */
  grazeDb: -6,
  /** a walking elk's hooves ("When they move, there's no sound"): from November 6 a falloff of their own, heard to 60 m,
   *  and 14 dB up; before, the grazing's 25 m and -20 dB, nothing 5 m off */
  elkHoof: { r0: 3, rMax: 60, air: 25 } as Falloff,
  elkHoofDb: -6,
  mew: { r0: 5, rMax: 150, air: 60 } as Falloff,
  mewDb: -14,
  bugle: { r0: 20, rMax: 1500, air: 150 } as Falloff,
  bugleDb: -5,
  /** the bugle's gate: the eye within this many metres of the bull, for this long; at most once in this long */
  bugleNear: 150,
  bugleSettle: 3000,
  bugleEvery: 240000,
  /** THE EAGLE (November 6; Jack: "I did not notice a bald eagle over the bend"): a bald eagle's call is a thin high
   *  chitter, not the hawk's scream films give it. Heard at moments of its loop (islands/wyoming/eagle.ts writes its
   *  place and loop time to 'eagle'): `at` (loop seconds) as it comes up the river into the start view, at the
   *  thermal's top before the peel-off, over the north reach; and once soon after the eye comes within `near` m of
   *  it, at most once in `every` ms. */
  eagleCall: { r0: 15, rMax: 500, air: 200 } as Falloff,
  eagleDb: -2,
  /** (eagle.ts START: from the hand-over pose it is in the view from 28.0 to 69.5, circling over the water 48 to 67) as
   *  it has dropped into the view's top (380 m off), twice in its circle (89 and 97 m), over the north reach */
  eagleAt: [30, 51, 63.5, 105] as number[],
  /** each moment's gain over eagleDb: its two calls in the circle 4 dB up (November 6, the proxy's walk: +3.2 dB over
   *  the bed at their loudest from 103 m, too faint to turn a head to it) */
  eagleAtDb: [0, 4, 4, 0] as number[],
  eagleNear: 60,
  eagleEvery: 20000,
};
/** the walk clip's four footfalls, as phases of its cycle (riders.ts SOUND) */
const BEATS = [0.1, 0.35, 0.6, 0.85];
/** seconds of footfalls laid ahead each tick (the tick is 0.1 s; a late timer still finds them laid) */
const LOOKAHEAD = 0.22;
/** horses whose hooves are laid: the nearest */
const NEAREST = 4;
/** the bull's index in the herd (data/elk.json: three cows, the calf, the bull) */
const BULL = 4, CALF = 3;
/** metres from the nearest cow or the calf within which the eye is among the herd (their calls come sooner) */
const HERD_NEAR = 60;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

export function wyomingEmitters(m: Mix, env: SceneEnv, bufs: Partial<Record<keyof typeof WY_FILES, AudioBuffer | null>> = {}): Emitters {
  const c = m.ctx;
  const get = (k: keyof typeof WY_FILES) => (bufs[k] !== undefined ? Promise.resolve(bufs[k]!) : recording(c, WY_FILES[k]));
  const bugleOn = !switchedOff(env.query, 'elkbugle');
  return emitters(c, m.beds, 'wyoming', async () => {
    const [hooves, snorts, graze, mews, bugle, eagle] = await Promise.all([get('hooves'), get('snorts'), get('graze'), get('mews'), get('bugle'), get('eagle')]);
    await warm(c, [graze], [[hooves, ...WY_BANKS.hooves], [snorts, ...WY_BANKS.snorts], [mews, ...WY_BANKS.mews], [bugle, ...WY_BANKS.bugle], [eagle, ...WY_BANKS.eagle]]);
    const E = eagle ? bankOf(c, eagle, ...WY_BANKS.eagle) : [];
    const H = hooves ? bankOf(c, hooves, ...WY_BANKS.hooves) : [];
    const S = snorts ? bankOf(c, snorts, ...WY_BANKS.snorts) : [];
    const M = mews ? bankOf(c, mews, ...WY_BANKS.mews) : [];
    const B = bugle ? bankOf(c, bugle, ...WY_BANKS.bugle) : [];
    return (space: Space) => {
      const grazing = space.loop('elk grazing', graze, WY.graze, { gainDb: WY.grazeDb, prio: 1 });
      // the riders' look-ahead: each horse's footfalls laid up to `until` (audio seconds)
      const until = new Float64Array(6).fill(0);
      const snortAt = new Float64Array(6).map(() => performance.now() + rand(8000, 40000));
      const order = [0, 1, 2, 3, 4, 5];
      const dist = new Float64Array(6);
      // the elk: their last bouts seen, when the eye came near the bull, the last bugle, the herd's next call, walking hooves
      const boutWas = new Float64Array(5).fill(-1);
      let nearSince = -1, lastBugle = -Infinity, bugles = 0, steps = 0, mewAt = performance.now() + rand(6000, 30000), mews = 0, amongWas = false;
      const elkStep = new Float64Array(5);
      // the eagle: its loop time at the last tick, when the eye came near it, its last call, its calls
      let eagleU = -1, eagleNearSince = -1, eagleLast = -Infinity, eagleCalls = 0, eagleD = Infinity;
      let lastState: Record<string, unknown> = {};
      return {
        tick(sp, now) {
          const e = sp.ear;
          const t = c.currentTime;
          // ---- the riders
          const r = readSource('riders');
          let heardHorses = 0, nearest = Infinity;
          if (r && now - r.at < 500) {
            for (let i = 0; i < r.n; i++) dist[i] = r.on[i] ? Math.hypot(r.p[i * 3] - e.x, r.p[i * 3 + 1] - e.y, r.p[i * 3 + 2] - e.z) : Infinity;
            order.sort((a, b) => dist[a] - dist[b]);
            nearest = dist[order[0]];
            const aw = audioTimeOf(c, r.at, now);
            const horizon = t + LOOKAHEAD;
            for (let j = 0; j < Math.min(NEAREST, r.n); j++) {
              const i = order[j];
              if (!r.on[i] || falloff(dist[i], WY.hoof) * db(WY.hoofDb) < 0.002) { until[i] = horizon; continue; }
              heardHorses++;
              const ph = r.v[i * 2], w = r.v[i * 2 + 1];
              if (!(w > 0.05)) continue;
              const from = Math.max(until[i], t);
              for (const f of BEATS) {
                // the k-th time the phase passes f after `from`: aw + (f - ph + k) / w
                let n = Math.floor((from - aw) * w + ph - f) + 1;
                for (let at = aw + (f - ph + n) / w; at <= horizon; n++, at = aw + (f - ph + n) / w) {
                  if (at <= from || !H.length) continue;
                  space.shot(H[(Math.random() * H.length) | 0], r.p[i * 3], r.p[i * 3 + 1] + 0.1, r.p[i * 3 + 2], WY.hoof, at, { gainDb: WY.hoofDb + rand(-2, 1.5), rate: rand(0.95, 1.05) });
                }
              }
              until[i] = horizon;
            }
            for (let i = 0; i < r.n; i++) {
              if (now < snortAt[i]) continue;
              snortAt[i] = now + rand(20000, 60000);
              if (r.on[i] && S.length) space.shot(S[(Math.random() * S.length) | 0], r.p[i * 3], r.p[i * 3 + 1] + 1.6, r.p[i * 3 + 2], WY.snort, t + 0.02, { gainDb: WY.snortDb + rand(-3, 1), rate: rand(0.94, 1.06) });
            }
          }
          // ---- the elk
          const k = readSource('elk');
          let gsum = 0, gnear = Infinity, gx = 0, gy = 0, gz = 0, dBull = Infinity;
          if (k && now - k.at < 1500) {
            for (let i = 0; i < k.n; i++) {
              if (!k.on[i]) continue;
              const x = k.p[i * 3], y = k.p[i * 3 + 1], z = k.p[i * 3 + 2];
              const d = Math.hypot(x - e.x, y + 1 - e.y, z - e.z);
              const kind = k.v[i * 2], bout = k.v[i * 2 + 1];
              if (kind === 0) {
                const g = falloff(d, WY.graze);
                gsum += g * g;
                if (d < gnear) { gnear = d; gx = x; gy = y + 0.3; gz = z; }
              } else if (kind === 2 && H.length && now >= elkStep[i]) {
                // a walking elk's hooves: about 2.3 a second, a little irregular (not laid to its clip)
                elkStep[i] = now + rand(330, 520);
                if (space.shot(H[(Math.random() * H.length) | 0], x, y + 0.1, z, WY.elkHoof, t + 0.02, { gainDb: WY.elkHoofDb + rand(-3, 1), rate: rand(1.05, 1.15) })) steps++;
              }
              if (i === BULL) {
                dBull = d;
                const started = boutWas[i] >= 0 && bout !== boutWas[i];
                if (d <= WY.bugleNear) { if (nearSince < 0) nearSince = now; } else nearSince = -1;
                if (bugleOn && started && (kind === 1 || kind === 2) && nearSince >= 0 && now - nearSince >= WY.bugleSettle && now - lastBugle >= WY.bugleEvery && B.length) {
                  if (space.shot(B[bugles % B.length], x, y + 2, z, WY.bugle, t + 0.05, { gainDb: WY.bugleDb, rate: rand(0.97, 1.03) })) { lastBugle = now; bugles++; }
                }
              }
              boutWas[i] = bout;
            }
            // the cows' and the calf's calls: one soon after the eye comes among them (within HERD_NEAR of one), then
            // every 12 to 35 s while it stays, every 25 to 70 s otherwise
            let herd = Infinity;
            for (let i = 0; i < 4; i++) if (k.on[i]) herd = Math.min(herd, Math.hypot(k.p[i * 3] - e.x, k.p[i * 3 + 1] - e.y, k.p[i * 3 + 2] - e.z));
            const among = herd <= HERD_NEAR;
            if (among && !amongWas) mewAt = Math.min(mewAt, now + rand(3000, 8000));
            amongWas = among;
            if (now >= mewAt) {
              mewAt = now + (among ? rand(12000, 35000) : rand(25000, 70000));
              const i = (Math.random() * 4) | 0;
              if (k.on[i] && M.length && space.shot(M[(Math.random() * M.length) | 0], k.p[i * 3], k.p[i * 3 + 1] + 1.4, k.p[i * 3 + 2], WY.mew, t + 0.02, { gainDb: WY.mewDb + rand(-3, 1), rate: i === CALF ? rand(0.98, 1.04) : rand(0.84, 0.92) })) mews++;
            }
          }
          // ---- the eagle
          const g = readSource('eagle');
          if (g && now - g.at < 1500 && g.on[0] && E.length) {
            const u = g.v[0], L = g.v[1], x = g.p[0], y = g.p[1], z = g.p[2];
            eagleD = Math.hypot(x - e.x, y - e.y, z - e.z);
            let call = false, callDb = 0;
            if (eagleU >= 0 && L > 0) {
              // a moment of the loop crossed since the last tick (a held or reset clock, a jump of 2 s or more, calls nothing)
              const du = ((((u - eagleU) % L) + 1.5 * L) % L) - 0.5 * L;
              if (du > 0 && du < 2) WY.eagleAt.forEach((m, k) => { if ((((m - eagleU) % L) + L) % L <= du) { call = true; callDb = WY.eagleAtDb[k] ?? 0; } });
            }
            eagleU = u;
            if (eagleD <= WY.eagleNear) { if (eagleNearSince < 0) eagleNearSince = now; } else eagleNearSince = -1;
            if (eagleNearSince >= 0 && now - eagleNearSince >= 1500) call = true;
            if (call && now - eagleLast >= (eagleNearSince >= 0 ? WY.eagleEvery : 8000)) {
              if (space.shot(E[eagleCalls % E.length], x, y, z, WY.eagleCall, t + 0.03, { gainDb: WY.eagleDb + callDb + rand(-2, 1), rate: rand(0.97, 1.03) })) { eagleLast = now; eagleCalls++; }
            }
          } else { eagleU = -1; eagleD = Infinity; }
          const gtot = Math.sqrt(gsum);
          if (gnear < Infinity) { grazing.x = gx; grazing.y = gy; grazing.z = gz; grazing.d = gnear; grazing.level = gtot / Math.max(1e-4, falloff(gnear, WY.graze)); } else grazing.level = 0;
          lastState = { riders: { t: r ? Math.round(r.t * 10) / 10 : null, heard: heardHorses, nearest: Math.round(nearest * 10) / 10 }, elk: { bull: Math.round(dBull * 10) / 10, grazing: Math.round(gtot * 1e3) / 1e3, steps, mews, bugles, bugleOn }, eagle: { d: Math.round(eagleD * 10) / 10, u: Math.round(eagleU * 10) / 10, calls: eagleCalls } };
        },
        state: () => lastState,
      };
    };
  }, { loops: 6, shots: 10 });
}
