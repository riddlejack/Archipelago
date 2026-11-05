// Abisko's room in sound (the prototype, October 29, 2026; the map: docs/photography-run/SOUND-MAP-2026-10-29.md).
// The room's night has no snow and no wind on screen, so the night is near silence: the cold air barely moving, and
// now and then the lake's ice booming from far out, as Torneträsk does on a cold night. The whiteout's cloud
// rises as a white rush of wind; the day is the spindrift, its wind and hiss following each photograph's recorded
// wind (the same values the drawn flakes follow, [data-abisko-day]); the visitor's clicks crack the ice; dragging
// the aurora's scrubber is a soft sound of moving air. At dusk the day's wind falls away into the night again.
//
// The room's state comes the way every layer's does (registerRoomLayer): the ground's share of day, the gap's
// progress, the photograph in view. The visitor's input comes as cues from the room's own listeners (_ice.ts,
// _night.ts).
import { registerRoomLayer, type LayerState } from '../../components/room/layers';
import { type Bed, snow, wind } from '../beds';
import type { CueDetail } from '../cue';
import type { Scene, SceneEnv } from '../index';
import { placeMix, type Mix } from '../mix';
import { distantIce, dragVoice, iceCrack, type CrackKind } from '../shots';

export type DayKind = 'fine' | 'drift' | 'wind';
export type AuroraKind = 'none' | 'air' | 'fizz';
/** Jack's picks from the review page's candidates (October 29: day C, crack B, aurora B; verbatim in
 *  docs/ideation/2026-10-29-voice-sound-and-film-versions.verbatim.md). The others stay for ?soundpick=. */
export const ABISKO_DEFAULT = { day: 'wind' as DayKind, crack: 'boom' as CrackKind, aurora: 'air' as AuroraKind };

/** The day's three layers' weights by character: fine grains of snow, the drift's hiss, the wind's body. */
const DAY_MIX: Record<DayKind, { fine: number; drift: number; wind: number }> = {
  fine: { fine: 1, drift: 0.35, wind: 0.45 },
  drift: { fine: 0.6, drift: 1, wind: 0.7 },
  wind: { fine: 0.35, drift: 0.55, wind: 1 },
};

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

/** The sound of the room for a given state, apart from the visitor's: the night's share, the day's wind (m/s, as
 *  recorded for the photograph in view), how far into the whiteout. Kept separate from the room so the review
 *  page's samples (tools/sound/samples.ts) drive it with made-up states and sound as the room does. */
export function abiskoBeds(m: Mix, o: { day?: DayKind; startNight?: number } = {}) {
  const w8 = DAY_MIX[o.day ?? ABISKO_DEFAULT.day];
  const c = m.ctx;
  const night0 = o.startNight ?? 1;
  const night = wind(c, m.beds, { strength: 0.2, brightness: 0.12, whistle: 0, gustiness: 0.45, speed: 0.5, seed: 21, level: night0 });
  const ice = distantIce(c, m.fx, m.wet, { every: 26, gain: 0.12, first: 6 });
  const fine = snow(c, m.beds, { density: 1, seed: 22, level: 0 });
  const drift = snow(c, m.beds, { density: 0.3, drift: 1, seed: 23, level: 0 });
  const air = wind(c, m.beds, { strength: 0.55, brightness: 0.45, whistle: 0.25, gustiness: 0.7, seed: 24, level: 0 });
  const white = wind(c, m.beds, { strength: 0.9, brightness: 0.7, whistle: 0.15, gustiness: 0.3, speed: 1.6, seed: 25, level: 0 });
  const whiteHiss = snow(c, m.beds, { density: 1.6, drift: 1.2, brightness: 0.8, seed: 26, level: 0 });
  const beds: Bed[] = [night, fine, drift, air, white, whiteHiss];
  const last = { night: -1, day: 0, w: -1, white: -1 };
  return {
    /** night 0..1 (the ground's share of night), w the day's wind in m/s, whiteout 0..1 (the cloud's cover) */
    set(nightShare: number, w: number, whiteout: number, seconds = 0.8) {
      // called every frame by the room: only a real change is written
      if (Math.abs(nightShare - last.night) < 0.004 && Math.abs(w - last.w) < 0.01 && Math.abs(whiteout - last.white) < 0.004) return;
      const day = 1 - nightShare;
      // the drawn flakes' density, as _day.ts draws them (0.14 + w/4.2)
      const density = Math.min(1, 0.14 + w / 4.2);
      const windy = clamp01(w / 3.6) ** 1.2;
      const drifty = clamp01((w - 0.6) / 2.8);
      night.set(nightShare * (1 - whiteout), seconds);
      fine.set(day * (0.25 + 0.75 * density) * w8.fine * (1 - whiteout), seconds);
      drift.set(day * drifty * w8.drift * (1 - whiteout), seconds);
      air.set(day * (0.15 + 0.85 * windy) * w8.wind * (1 - whiteout), seconds);
      white.set(whiteout ** 1.2, seconds * 0.5);
      whiteHiss.set(whiteout ** 1.5 * 0.8, seconds * 0.5);
      Object.assign(last, { night: nightShare, day, w, white: whiteout });
    },
    last,
    stop() { for (const b of beds) b.stop(); ice.stop(); },
  };
}

export default function abiskoScene(m: Mix, env: SceneEnv): Scene {
  m.setSpace('lake');
  placeMix(m, 'abisko');
  const day = (env.picks.day as DayKind) ?? ABISKO_DEFAULT.day;
  const crack = (env.picks.crack as CrackKind) ?? ABISKO_DEFAULT.crack;
  const aurora = (env.picks.aurora as AuroraKind) ?? ABISKO_DEFAULT.aurora;
  const beds = abiskoBeds(m, { day });
  const voice = aurora === 'none' ? null : dragVoice(m.ctx, m.fx, aurora, 7);

  // the recorded wind for each day photograph, as the room bakes it for its drawn flakes
  let weather: Record<string, { w: number }> = {};
  try { weather = (JSON.parse(document.querySelector('[data-abisko-day]')?.textContent ?? '{}').weather ?? {}) as typeof weather; } catch {}
  let w = 1;

  let stopped = false;
  registerRoomLayer('abisko', {
    mount() {},
    frame(st: LayerState) {
      if (stopped) return;
      const id = st.active?.id;
      if (id && weather[id]) w = weather[id].w;
      const g = st.ground;
      const whiteout = g.phase === 'whiteout' && g.gap !== null ? Math.sin(Math.PI * clamp01(g.gap)) ** 0.8 : 0;
      beds.set(1 - g.t, w, whiteout);
    },
  });

  // the scrubber: speed from the change in replayed minutes between cues, let go after a pause
  let lastG = -1, lastT = 0, idle: ReturnType<typeof setTimeout> | null = null;
  let crackAt = 0;
  return {
    cue(name: string, d: CueDetail) {
      const t = m.ctx.currentTime;
      if (name === 'ice') {
        // no machine-gun of cracks from a hammered click: the ice needs a breath between them
        if (t - crackAt < 0.12) return;
        crackAt = t;
        const strength = clamp01(Number(d.strength ?? 0.7));
        const pan = Math.max(-0.8, Math.min(0.8, (Number(d.x ?? innerWidth / 2) / innerWidth) * 2 - 1));
        const kind = d.kind === 'dwell' || d.kind === 'trail' ? 'snap' : crack;
        iceCrack(m.ctx, m.fx, m.wet, t + 0.005, { kind, strength: kind === crack ? strength : strength * 0.6, pan, seed: Math.floor(Math.random() * 1e6) });
      } else if (name === 'aurora' && voice) {
        const g = Number(d.g);
        if (lastG >= 0 && t > lastT) {
          // a quick drag crosses a night (540 replayed minutes) in about a second
          const v = (g - lastG) / (t - lastT);
          voice.set(Math.min(1, Math.abs(v) / 600), Math.sign(v));
        }
        lastG = g; lastT = t;
        if (idle) clearTimeout(idle);
        idle = setTimeout(() => { voice.set(0); lastG = -1; }, 140);
      } else if (name === 'aurora-end' && voice) {
        voice.set(0); lastG = -1;
      }
    },
    stop() { stopped = true; beds.stop(); voice?.stop(); },
  };
}
