// Sand to sea's descent, the light and the cover (arrival.ts is the door; descent-path.ts the camera).
//
// One progress, 0 to 1, and everything is a function of it (MARKS), so a held progress is the same picture every
// time and the flight back plays it in reverse:
//   the sun     sinks along a straight track in azimuth and elevation from the island's hour (16:43 on 3 April
//               at Tinfou, 25 degrees up) to the record's dusk (18:52 UTC on 6 April at Formentor, 7.4 under), and
//               crosses the horizon near 0.6; the light goes out through the air, never under the ground. The
//               shadow map follows it every frame (no steps in the long shadows).
//   the sky     the void becomes a dusk sky over a sea out to the horizon round the island: a sunset, then the
//               blue hour in his photograph's own hues a little darker (its sky 136 163 204 overhead, 60 112 149
//               at the horizon; its sea 1 41 87), then the night's dark.
//   the lamp    comes on as the sun goes (0.44 to 0.58), and its four beams turn with the light's character
//               (Fl(4) W 20 s: one turn in 20 s, beams 59.4 degrees apart), timed so a beam crosses the eye at
//               0.9, as the camera comes to rest on the hill.
//   the trails  the long exposure's light trails run up and down the hairpins (0.5 to 0.86): a warm white lane
//               one way, a red lane the other, each drawn by a moving head that leaves the lane lit behind it.
//               As in his frame, each lane is several cars' streaks side by side (a white core in an amber
//               glow), and the headlights wash the road and the rock beside it amber (a pool of light draped on
//               the ground along the road), so the trails sit on the hairpins and do not float.
//               THE ZIPPING CARS (November 6; Jack, November 5: "the time-lapse can play at the same speed, but it
//               should be cars zipping down because it was basically their headlights"): behind each lane's head,
//               cars zip along the lit lane as the time-lapse runs, each a bright lamp with a streak fading 90 m
//               behind it, three to a lane at their own paces (each about 1.3 s for the road's 1.7 km, about 1,300
//               m/s: the life's cars, life.ts, go from 1 to about 115 times as fast from 0.18 of the descent and
//               dissolve into these from 0.4). The descent's length, its marks and its last frame are as before.
//               THE TRAIL CAR (November 7, Jack: "it was a car in that long exposure that created those lights on the
//               trail"): with life.ts's trail car (and not `?trail=old`) the trails are one car's: its lane lit from
//               where it came into it down to the car, white in an amber glow (his frame has no red lane), drawn as it
//               drives down from the car park (0.49 to 0.78); no zipping cars, no heads of their own.
//   the sea     the dusk's sea comes in over the island's own and round it out to the horizon (0.12 to 0.36);
//               under it the island's sea (the engine's, def.ts) stays water and goes over to what stands behind
//               it only late (0.18 to 0.34), so its crests and swash never stand above the dusk's sea and the slab's
//               square edge goes with it, and the sea never vanishes into the day's sky before the dusk's has come.
//               (Until October 9 it went over first, 0 to 0.1: then the day's sky stood behind it and the cove
//               emptied to a bowl with the plinth bare beside it.)
//               (December 7, Jack: "when I press enter, the ocean just disappears in the background and turns black
//               ... it's almost like the cliff is floating on nothingness". Where the engine's sea runs on to the
//               horizon it was handed over whole by 0.34, to A's dusk sea, 10 14 22 under the eye: a void until C's
//               blue came. Now the engine's sea mirrors this dusk's sky (`ctx.water.mirrorSky`) and lays the air as
//               the scene does (`ctx.water.farAir`), so it can stay water: it goes SEA_HELD of the way over to the
//               dusk's sea through the middle (0.18 to 0.4), its waves kept, and the rest as the long exposure
//               gathers (0.66 to 0.86), to his frame's smooth sea. The dusk's sea itself darkens from the day's
//               blue to his frame's and never goes through a black: A and B's seas are blues now.)
//   the shade   after the sun the sky's own light is brightest over where it went: the fill is a hemisphere
//               tipped toward the afterglow, so faces turned west take its light and faces turned away the
//               darker east, and the ground's relief reads in the blue hour (his frame's land is grey rock with
//               dark maquis, not a flat dark).
//   the dark    (only with `?dissolve=off` since December 7) from 0.84 the dark of the night closes over everything
//               but the lamp's flare, which is the last light and goes at 0.985; at 1 the whole window is COVER
//               exactly (the engine lays the same colour over the canvas there, and the room opens under it).
//   the end     (December 7, Jack: "nothing interrupting the transition is much cooler... remove the dark screen")
//               no dark: the blue hour and the lamp hold as the camera comes to rest on his lens, and the engine
//               dissolves his photograph in over the live island (types.ts, THE DISSOLVE), lamp on lamp, on the
//               photography film's clock (its own join dips through a dark; this one never does). The flare
//               stays lit; the beams' shafts still go through the hold (his long exposure has none).
// COVER (the dark ending's) is where his photograph's own darks begin as the room's first screen shows it: the
// room's rail beside it (10 18 37, measured on the built room), his land at the foot of the frame 13 28 35, his sea 1 33 68. The room
// clears its cover evenly (Room.astro, one opacity over a second), so it cannot bring the lamp up first; with this
// colour the darks of his frame and the rail do not move as it clears, and what comes up out of the dark is his
// sky, his lamp and his trails.
import * as THREE from 'three/webgpu';
import { attribute, cameraPosition, exp, float, fract, mix, normalize, positionLocal, positionWorld, sin, smoothstep, uniform, vec3 } from 'three/tsl';
import { beforeToneMapping } from '../renderer';
import type { IslandContext, TslNode } from '../types';
import { EXPOSE, LAMP2 } from './lamp2';
import { createBeam } from './lighthouse';
import type { Pose } from './descent-path';
import { WARM_PIPES } from '../warm-pipelines';
import { createTrails2 } from './trails2';

/** How the descent ends (Seam.apply): the night's dark (before December 7), open for the dissolve, or the comparison. */
export type SeamEnding = 'dark' | 'open' | 'literal';
/** The window at progress 1 under the dark ending, as shown (sRGB). */
export const COVER: [number, number, number] = [10, 18, 37];
export const COVER_HEX = '#0a1225';
/** The flight's length, s. The move is 2 km from the opening orbit with a swing of up to half a turn, the day going to
 *  the night, the lamp coming on and a beam passing the eye: 6.5 s gives the lighthouse about 2.5 s of growing in the
 *  window (from 1 km out) and the dark a second to close as the camera comes to rest; the engine's 3.5 s would put
 *  the sun down in under two seconds and the camera through the swing at over a kilometre a second. */
export const SECONDS = 6.5;
const _dq = new URLSearchParams(location.search);
/** the land a touch lighter in the hold before the dark (proxy walk 3's pick, approved November 7: his 013's rock
 *  reads as grey stone, ours near black: 1.5 (proxy walk 4's pick; the land still darkens all the way down, the sun's
 *  going outweighs it: grey 74, 68, 67, 67 at 0.45, 0.6, 0.72, 0.82); `?holdlight=old` today's 0.7, `?duskFill=1.1` the first try) */
const HOLD_LIGHT_OLD = _dq.get('holdlight') === 'old';
/** The sky's light in the blue hour (the fill's intensity once the sun is gone; `?duskFill=` for looking). */
const DUSK_FILL = Number(_dq.get('duskFill') ?? (HOLD_LIGHT_OLD ? 0.7 : 1.5));
/** the beams in the air fade through the hold, before the dark, not into it (proxy walk 3's pick, approved November 7:
 *  in his 013's long exposure the turning beams leave no shafts; the flare and the flash at the eye stay;
 *  `?beamfade=old` today's) */
const BEAM_FADE_OLD = _dq.get('beamfade') === 'old';
/** THE TRAIL CAR's lit lane's brightness behind it (`?traillit=` for looking) */
const TRAIL_LIT = Number(new URLSearchParams(location.search).get('traillit') ?? 1.8);
/** its lamps' light on the road and the rock beside it (`?trailpool=` for looking) */
const TRAIL_POOL = Number(new URLSearchParams(location.search).get('trailpool') ?? 1.0);
/** the top of the trail's glare past the crest (`?trailglare=` for looking, 0 none) */
const TRAIL_GLARE = Number(new URLSearchParams(location.search).get('trailglare') ?? 1.4);
/** how far nearer the eye the glare is drawn, metres (`?trailglarepull=` for looking) */
const GLARE_PULL = Number(new URLSearchParams(location.search).get('trailglarepull') ?? 60);
/** round six (Jack's note #348, November 23): the trail car's streaks in two kinds, the road and the rock lit by its
 *  lamps, building up over the exposure (trails2.ts); the default since November 30 (`?trails2=0` as before) */
const TRAILS2 = new URLSearchParams(location.search).get('trails2') !== '0';

export const MARKS = {
  lightEnd: 0.86, // the sun is at the record's dusk (it crosses the horizon near 0.6)
  dome: [0.04, 0.42], // the dusk sky comes in round the island
  sea: [0.12, 0.36], // the dusk sea comes in round the island, over the island's own
  seaOut: [0.18, 0.4], // the island's own sea goes part of the way over to the dusk's (SEA_HELD), its waves kept
  seaLong: [0.66, 0.86], // and the rest, as the long exposure gathers: his frame's sea, smooth
  lamp: [0.44, 0.58], // the lamp comes on
  trails: [0.5, 0.86], // the trails' heads run the road
  dark: [0.84, 1.0], // the night's dark closes over everything but the lamp's flare
  flash: 0.9, // a beam is on the eye
  shafts: (BEAM_FADE_OLD ? [0.88, 0.97] : [0.72, 0.84]) as [number, number], // the beams in the air go, through the hold (old: into the dark)
  flare: [0.95, 0.985], // the flare, the last light, goes
};

/** How much of the island's sea goes over to the dusk's through the middle of the descent (`?seaheld=`): the rest
 *  stays the engine's water, waves and all, mirroring the dusk's sky (December 7). */
const SEA_HELD = Number(_dq.get('seaheld') ?? 0.55);

/** (`?lamp2=1`, `2`) the beams in the air go, the star builds up, the walls take the dusk's light; (`2`) the exposure gathers */
const L2 = { shafts: [0.62, 0.76], star: [0.58, 0.8], walls: [0.4, 0.8], glass: 0.03, gather: [0.5, 0.86] } as const;

type RGB = [number, number, number];
/** The dusk as shown, sRGB 0..255: overhead, 10 degrees up, on the horizon, the sea at the horizon and under the eye,
 *  and the glow over where the sun went. A: as the dome comes in; B: sunset; C: the blue hour (his frame's hues). */
const SKY: Record<'A' | 'B' | 'C', Record<'zen' | 'mid' | 'hor' | 'seaH' | 'seaD' | 'glow', RGB>> = {
  A: { zen: [22, 28, 40], mid: [30, 38, 54], hor: [56, 64, 80], seaH: [20, 58, 105], seaD: [0, 48, 112], glow: [150, 112, 82] },
  B: { zen: [34, 52, 88], mid: [64, 86, 122], hor: [150, 136, 132], seaH: [48, 66, 98], seaD: [2, 40, 92], glow: [240, 146, 76] },
  C: { zen: [96, 122, 166], mid: [72, 104, 142], hor: [52, 90, 126], seaH: [3, 34, 72], seaD: [2, 22, 50], glow: [112, 114, 142] },
};
const STOPS = ['zen', 'mid', 'hor', 'seaH', 'seaD', 'glow'] as const;

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const ss = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const smoother = (x: number) => {
  const t = clamp01(x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerp3 = (a: RGB, b: RGB, t: number): RGB => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const RAD = Math.PI / 180;

export interface SeamOptions {
  ctx: IslandContext;
  /** where he stood, eye height included; the lamp */
  vantage: THREE.Vector3;
  lamp: THREE.Vector3;
  /** the lantern's glow, 0..1 (lighthouse.ts) */
  lampGlow: { value: number };
  /** (`?lamp2=1`) the long exposure's light on the lighthouse, 0..1 (lamp2.ts) */
  exposed?: { value: number } | null;
  /** the record's dusk: the sun's compass azimuth and elevation, degrees, and the slab's up bearing */
  dusk: { azimuth: number; elevation: number };
  upBearing: number;
  /** the sand's and the veil's own uniforms, which hold the sun apart from the engine's light */
  sand: any;
  plumes: any;
  /** the road's centrelines in world metres, [x, y, z] (the long exposure's trails); may be empty */
  roads?: [number, number, number][][];
  /** THE TRAIL CAR (life.ts): the one car whose lamps draw the long exposure, at a progress: its station (road.json's,
   *  the road's first line's even points), the station where it came into its lane, whether it has set off. With it
   *  (and not `?trail=old`) the trails are its lane alone, lit from there down to it. */
  trailCar?: { at: (p: number) => { s: number; laneS: number; going: boolean } } | null;
  /** the island's own sea (def.ts): its hand-over to what stands behind it outside the slab, 0 to 1 */
  standInSea?: { toBackdrop: { value: number } };
  /** under the day's dome (def.ts): the environment's day strength, and the haze's share (1 by day). The seam takes
   *  the environment down with the sun (the dome is a day sky and does not darken by itself) and the haze out as its
   *  own dusk comes in, so neither holds the day into the night; the hemisphere fill is the blue hour's light. */
  dome?: { env: number; haze: { value: number } } | null;
}

export interface Seam {
  /** Everything at progress p. `ending`: 'dark' the night closing to COVER (`?dissolve=off`, as before December 7);
   *  'open' (the door's default since December 7) the light and the lamp as his photograph has them, with no dark and
   *  the flare held, for the engine's dissolve into his photograph; 'literal' as 'open' with the beams' shafts held
   *  (`?descent=literal`, the comparison). */
  apply: (p: number, ending?: SeamEnding) => void;
  /** Put the camera at a pose (a free vantage drawn this frame; the rig's own state is left as it is). */
  placeCamera: (pose: Pose) => void;
  /** The photograph's own light for a page that lays it under the dark (the lab's ?arrive=1), 0 to 1. */
  photoAt: (p: number) => number;
  /** For the checks. */
  probe: () => Record<string, unknown>;
}

export function createSeam(o: SeamOptions): Seam {
  const { ctx } = o;

  // ---- the dusk round the camera: a sky over a sea out to the horizon, in six colours the frame sets
  const U = {
    zen: uniform(new THREE.Vector3()), mid: uniform(new THREE.Vector3()), hor: uniform(new THREE.Vector3()),
    seaH: uniform(new THREE.Vector3()), seaD: uniform(new THREE.Vector3()), glow: uniform(new THREE.Vector3()),
    cover: uniform(new THREE.Vector3()),
    sunFlat: uniform(new THREE.Vector3(1, 0, 0)),
    dip: uniform(0), // the sine of the sea horizon's dip under the eye's level
    domeIn: uniform(0),
    seaIn: uniform(0),
    dark: uniform(0),
  };
  // (where the engine's sea runs on to the horizon, `water.far`, the sea under the horizon is that one, which goes over
  // to this dusk with the slab's: the dome is the sky alone, and the sheet below is not drawn. October 29: the sheet,
  // 0.69 of the far plane across and coming in on its own clock, drew its rim as a dark ellipse round the island.)
  const farSea = ctx.water?.far === true;
  const ray = positionWorld.sub(cameraPosition).normalize();
  const h = ray.y.add(U.dip); // 0 on the sea horizon
  const sky = mix(mix(U.hor, U.mid, smoothstep(0.0, 0.16, h)), U.zen, smoothstep(0.1, 0.75, h));
  const sea = mix(U.seaH, U.seaD, smoothstep(0.0, 0.22, h.negate()));
  const toward = smoothstep(0.15, 1.0, vec3(ray.x, 0, ray.z).normalize().dot(U.sunFlat));
  const glow = toward.mul(toward).mul(exp(h.abs().mul(-8)));
  const dusk = mix(mix(sea, U.glow, glow.mul(0.3)), mix(sky, U.glow, glow.mul(0.9)), smoothstep(-0.0007, 0.0007, h));

  const domeMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, transparent: true });
  domeMaterial.colorNode = dusk;
  // (under the horizon the far sea is the dusk's sea; where Jack's `?seacut=` leaves none, the dome's own, so the day
  // dome's air goes with the day there too)
  const farMask = ctx.water?.farMask ?? null;
  const under: TslNode | null = farSea && farMask ? farMask(cameraPosition.xz.add(ray.xz.mul(cameraPosition.y.div(ray.y.negate().max(1e-6))))) : null;
  domeMaterial.opacityNode = farSea ? U.domeIn.mul(under ? smoothstep(-0.0007, 0.0007, h).max(float(1).sub(under)) : smoothstep(-0.0007, 0.0007, h)) : U.domeIn;
  // the engine's sea takes the dusk along each ray where the slab's water meets what stands behind it (core d9eac22);
  // where it runs on to the horizon (`water.far`), under the horizon the dusk's sea whatever the dome's share: the day
  // dome's air there is no sea, and mixed in as the dusk came in it paled the whole sea to a blue-grey
  if (ctx.water) ctx.water.backdrop = (behind) => mix(behind, dusk, farSea ? U.domeIn.max(float(1).sub(smoothstep(-0.0007, 0.0007, h))) : U.domeIn);
  // the sky the sea mirrors (`ctx.water.mirrorSky`): this dusk's sky along the mirror ray, coming in with the dome, so
  // the engine's sea keeps its waves under the dusk and is handed over late (December 7, Jack: "when I press enter,
  // the ocean just disappears in the background and turns black... like the cliff is floating on nothingness": it
  // mirrored the day's dome, so it was handed over to a flat dusk sea by 0.34, which went black in A's colours)
  const duskSky = (dir: TslNode): TslNode => {
    const up = dir.y.max(0);
    const over = mix(mix(U.hor, U.mid, smoothstep(0.0, 0.16, up)), U.zen, smoothstep(0.1, 0.75, up));
    const at = smoothstep(0.15, 1.0, vec3(dir.x, 0, dir.z).normalize().dot(U.sunFlat));
    return mix(over, U.glow, at.mul(at).mul(exp(up.mul(-8))).mul(0.9));
  };
  if (ctx.water) ctx.water.mirrorSky = (day, dir) => mix(day, duskSky(dir), U.domeIn);
  const dome = new THREE.Mesh(new THREE.SphereGeometry(ctx.camera.far * 0.7, 48, 24), domeMaterial);
  dome.name = 'descent dusk';
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  dome.visible = false;
  ctx.world.add(dome);

  // the sea of that dusk, from the island out to the horizon: one sheet at the sea's level in the dome's own colour
  // along each ray, so it has no edge against the dome; it lies over the stand-in sea and the slab's foot
  const seaMaterial = new THREE.MeshBasicNodeMaterial({ fog: false, depthWrite: false, transparent: true });
  seaMaterial.colorNode = dusk;
  seaMaterial.opacityNode = U.seaIn;
  const seaSheet = new THREE.Mesh(new THREE.CircleGeometry(ctx.camera.far * 0.69, 64).rotateX(-Math.PI / 2), seaMaterial);
  seaSheet.name = 'descent sea';
  seaSheet.renderOrder = ctx.order.water + 1;
  seaSheet.frustumCulled = false;
  seaSheet.visible = false;
  ctx.world.add(seaSheet);

  // the dark: a sphere round the eye over everything drawn (but the lamp's flare), of the dusk's colour going to
  // COVER; drawn last of all, so nothing transparent comes after it
  const veilMaterial = new THREE.MeshBasicNodeMaterial({ side: THREE.BackSide, fog: false, depthWrite: false, depthTest: false, transparent: true });
  veilMaterial.colorNode = mix(dusk, U.cover, smoothstep(0.55, 1.0, U.dark));
  veilMaterial.opacityNode = U.dark;
  const veil = new THREE.Mesh(new THREE.SphereGeometry(6, 24, 12), veilMaterial);
  veil.name = 'descent dark';
  veil.renderOrder = ctx.order.afterWater + 30;
  veil.frustumCulled = false;
  veil.visible = false;
  ctx.world.add(veil);

  // ---- the lamp's light in the air: the shafts under the dark, the flare over it
  const beam = createBeam(o.lamp);
  beam.children.forEach((c, i) => { c.renderOrder = ctx.order.afterWater + (i === 0 ? 2 : 31); });
  beam.visible = false;
  ctx.world.add(beam);

  // ---- the long exposure's trails on the road: one lane warm white, the other red, each run by a head; and the light
  // the headlamps throw on the road and the rock beside it
  const trailGlow = uniform(0);
  const head = uniform(0); // 0..1 of each line, from its start for the white lane and from its end for the red
  const zip = uniform(0); // the zipping cars' clock: the descent's seconds since the trails began
  const trailMeshes: THREE.Mesh[] = [];
  /** THE TRAIL CAR: its place along the road's first line (0 at its start, the land cut; 1 the car park's end), where
   *  it came into its lane, and its lamps' glow on the road coming in over its first 10 m */
  const one = !!o.trailCar && ctx.query.get('trail') !== 'old';
  const headU = uniform(0), topU = uniform(0), tipK = uniform(0), glareU = uniform(0);
  /** a station of the road's first line as its share of the line's length (stations under 0 run on past its start) */
  let stationU = (_s: number) => 0;
  let lineTotal = 1;
  if (o.roads?.length) {
    // each line resampled at 2 m (the draped light follows the ground between the survey's points)
    const lines = o.roads.filter((l) => l.length >= 2).map((line) => {
      const out: [number, number, number][] = [line[0]];
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[2] - a[2]) / 2));
        for (let k = 1; k <= n; k++) out.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n, a[2] + ((b[2] - a[2]) * k) / n]);
      }
      return out;
    });
    /** a ribbon along every line: `across` offsets (m) from the centreline, each vertex given (offset, lane), its
     *  run along the line (0..1, metres in all), its height from `y` and how far that is over the ground (`lift`) */
    const ribbon = (across: [number, number][], y: (p: [number, number, number], x: number, z: number) => number, which = lines) => {
      const pos: number[] = [], lane: number[] = [], run: number[] = [], lift: number[] = [], rise: number[] = [], idx: number[] = [];
      const k = across.length;
      for (const line of which) {
        const base = pos.length / 3;
        const cum = [0];
        for (let i = 1; i < line.length; i++) cum.push(cum[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][2] - line[i - 1][2]));
        const total = cum[cum.length - 1] || 1;
        for (let i = 0; i < line.length; i++) {
          const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)];
          const dx = b[0] - a[0], dz = b[2] - a[2], n = Math.hypot(dx, dz) || 1;
          const px = -dz / n, pz = dx / n;
          for (const [off, l] of across) {
            const x = line[i][0] + px * off, z = line[i][2] + pz * off;
            const yy = y(line[i], x, z);
            pos.push(x, yy, z);
            lift.push(Math.max(0, yy - 0.35 - ctx.heightAt(x, z)));
            rise.push(yy - line[i][1]);
            lane.push(off, l);
            run.push(cum[i] / total, total);
          }
          if (i < line.length - 1) {
            const v = base + i * k;
            for (let j = 0; j < k - 1; j++) idx.push(v + j, v + k + j, v + j + 1, v + j + 1, v + k + j, v + k + j + 1);
          }
        }
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('lane', new THREE.Float32BufferAttribute(lane, 2));
      g.setAttribute('run', new THREE.Float32BufferAttribute(run, 2));
      g.setAttribute('lift', new THREE.Float32BufferAttribute(lift, 1));
      g.setAttribute('rise', new THREE.Float32BufferAttribute(rise, 1));
      g.setIndex(idx);
      return g;
    };
    const which: TslNode = attribute('lane', 'vec2'); // x: metres across from the centreline, y: the lane (0 white, 1 red)
    const along: TslNode = attribute('run', 'vec2');
    /** a car's streak `at` metres from the centreline, 0.18 m wide, its brightness changing along the road (each
     *  car's lamps came and went over the exposure) */
    const metresAt = (u: TslNode): TslNode => u.mul(along.y);
    const streakAt = (metres: TslNode) => (at: number, seed: number, w = 0.18): TslNode => {
      const d: TslNode = which.x.abs().sub(at).div(w);
      const along1: TslNode = fract(sin(metres.mul(0.021).add(seed).floor().mul(12.9898).add(seed * 7.1)).mul(43758.5453));
      return exp(d.mul(d).negate()).mul(float(0.55).add(along1.mul(0.45)));
    };
    const glowX: TslNode = which.x.abs().sub(1.15).div(0.9);
    const halo: TslNode = exp(glowX.mul(glowX).negate());
    const acrossLanes: [number, number][] = [];
    for (const side of [-1, 1]) for (const m of [0.25, 0.55, 0.75, 0.95, 1.15, 1.35, 1.6, 1.9, 2.2]) acrossLanes.push([side * m, side < 0 ? 0 : 1]);
    acrossLanes.sort((a, b) => a[0] - b[0]);
    const acrossPool: [number, number][] = [-10, -7, -5, -3.5, -2.2, -1, 0, 1, 2.2, 3.5, 5, 7, 10].map((m) => [m, 0]);
    const poolY = (p: [number, number, number], x: number, z: number) => Math.max(ctx.heightAt(x, z), p[1] - 0.6) + 0.35;
    if (one) {
      // THE TRAIL CAR (Jack's review of November 7: "it was a car in that long exposure that created those lights on
      // the trail, so it'd be great if the animation showed the car driving down and it turning into the long exposure
      // instead of the lights kind of coming out of nowhere"). One car's lane, the one going down (the white lane's
      // side), lit from where the car came into it down to the car (a 2 m soft edge at each end), its streaks a warm
      // white core in an amber glow as his frame's are (20250406-013 has no red lane: one car came down toward the
      // lens), its lamps brightest on the road at the car, and their light on the road and the rock beside it from
      // there up, and 20 m ahead of it (the headlamps' throw).
      const line0 = o.roads![0];
      const cum = [0];
      for (let i = 1; i < line0.length; i++) cum.push(cum[i - 1] + Math.hypot(line0[i][0] - line0[i - 1][0], line0[i][2] - line0[i - 1][2]));
      lineTotal = cum[cum.length - 1] || 1;
      stationU = (st: number) => {
        // (road.ts halves each step of road.json's: a station is every second point of the line)
        const k = 2 * st;
        if (k <= 0) return (k * (cum[1] ?? 1)) / lineTotal;
        const k0 = Math.min(cum.length - 2, Math.floor(k)), w = Math.min(1, k - k0);
        return (cum[k0] + (cum[k0 + 1] - cum[k0]) * w) / lineTotal;
      };
      // (for the checks: the car on the road at a progress, and where it is on the screen now)
      (window as any).__trailHead = (pp: number) => {
        const c = o.trailCar!.at(pp), k = Math.max(0, 2 * c.s), k0 = Math.min(line0.length - 2, Math.floor(k)), w = Math.min(1, k - k0);
        const a = line0[k0], b = line0[k0 + 1];
        const v = new THREE.Vector3(a[0] + (b[0] - a[0]) * w, a[1] + (b[1] - a[1]) * w, a[2] + (b[2] - a[2]) * w);
        ctx.camera.updateMatrixWorld();
        const n = v.clone().project(ctx.camera);
        return { s: Math.round(c.s * 10) / 10, going: c.going, ndc: [n.x, n.y, n.z].map((x) => Math.round(x * 1000) / 1000) };
      };
      const e: TslNode = along.y.reciprocal().mul(2);
      const span: TslNode = smoothstep(headU.sub(e), headU.add(e), along.x).mul(float(1).sub(smoothstep(topU.sub(e), topU.add(e), along.x)));
      const at: TslNode = along.x.sub(headU).mul(along.y).div(6);
      const tip: TslNode = exp(at.mul(at).negate()).mul(tipK).mul(1.4);
      const streak = streakAt(metresAt(along.x));
      const core: TslNode = streak(0.75, 1.3).add(streak(1.15, 4.7, 0.14).mul(0.8)).add(streak(1.6, 9.2, 0.2).mul(0.6));
      const white: TslNode = vec3(1.0, 0.88, 0.66).mul(core).add(vec3(1.0, 0.46, 0.14).mul(halo).mul(0.35));
      const lane = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      lane.colorNode = white.mul(span.mul(TRAIL_LIT).add(tip)).mul(trailGlow);
      const t = new THREE.Mesh(ribbon(acrossLanes.filter((a) => a[1] === 0), (p) => p[1] + 0.7, [lines[0]]), lane);
      t.name = 'descent trails: the trail car\'s lamps';
      t.renderOrder = ctx.order.afterWater;
      t.visible = false;
      // (round six, `?trails2=1`: its streaks, the road and the rock lit by its lamps are trails2.ts's)
      if (!TRAILS2) {
        ctx.world.add(t);
        trailMeshes.push(t);
      }
      // its glare past the crest: from the descent's end the first stretch below the car park runs behind the crest's
      // lip and its scrub, where his photograph (fifteen seconds) has the light unbroken from the red flare to the
      // first bend, the lamps' glare over the lip; the top 90 m of the lit lane drawn again, softer and wider, each
      // vertex 60 m nearer the eye along its own line of sight (the same place on the screen; the lip and its scrub
      // no longer in front of it, the hill's bulk still)
      const glare = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const topStretch: TslNode = smoothstep(glareU, glareU.add(along.y.reciprocal().mul(30)), along.x);
      glare.colorNode = white.mul(0.55).add(vec3(1.0, 0.5, 0.18).mul(halo).mul(0.5)).mul(span).mul(topStretch).mul(TRAIL_GLARE).mul(trailGlow);
      glare.positionNode = positionLocal.add(normalize(cameraPosition.sub(positionLocal)).mul(GLARE_PULL));
      const tg = new THREE.Mesh(t.geometry, glare);
      tg.name = 'descent trails: the trail car\'s glare past the crest';
      tg.renderOrder = ctx.order.afterWater;
      tg.visible = false;
      tg.frustumCulled = false;
      ctx.world.add(tg);
      trailMeshes.push(tg);
      const pool = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const fall: TslNode = which.x.abs().div(3.4);
      const ahead: TslNode = along.y.reciprocal().mul(20);
      const poolLit: TslNode = smoothstep(headU.sub(ahead), headU, along.x).mul(float(1).sub(smoothstep(topU.sub(e), topU.add(e), along.x)));
      // (none where the ribbon leaves the ground: past the road's edge over a drop it is held at the road's height, and
      // that flat sheet hung over the wall below the middle hairpin read as a hard peach shape with teeth where the
      // rock rose through it; the light lies on what is there, the road and the rock at its height)
      // (and only up to about three metres of the rock over the road: the ribbon draped between its points up a wall
      // cut in and out of the rock's bumps, hard peach shapes with teeth on the wall over the hairpin below)
      const onGround: TslNode = float(1).sub(smoothstep(0.25, 1.2, attribute('lift', 'float'))).mul(float(1).sub(smoothstep(1.0, 3.2, attribute('rise', 'float'))));
      pool.colorNode = vec3(1.0, 0.3, 0.04).mul(exp(fall.mul(fall).negate())).mul(TRAIL_POOL).mul(poolLit.max(tip.mul(0.5))).mul(trailGlow).mul(onGround);
      const ground = new THREE.Mesh(ribbon(acrossPool, poolY, [lines[0]]), pool);
      ground.name = 'descent trails, their light on the ground';
      ground.renderOrder = ctx.order.afterWater;
      ground.visible = false;
      if (!TRAILS2) {
        ctx.world.add(ground);
        trailMeshes.push(ground);
      } else {
        const t2 = createTrails2({ ctx, line: lines[0], glow: trailGlow, head: headU, top: topU, tipK });
        trailMeshes.push(...t2.meshes);
        (window as any).__trails2 = { ...t2.stats, set: t2.set };
      }
    } else {
      const along: TslNode = attribute('run', 'vec2');
      // the white lane runs from the line's start, the red from its end
      const u: TslNode = mix(along.x, along.x.oneMinus(), which.y);
      // lit behind the head (a 25 m soft edge), and the head itself brighter, as a car's lamps are
      const soft: TslNode = along.y.reciprocal().mul(25);
      const lit: TslNode = smoothstep(head.sub(soft), head.add(soft), u).oneMinus();
      const off: TslNode = u.sub(head).div(soft.mul(1.4));
      const tip: TslNode = exp(off.mul(off).negate()).mul(1.6);
      const metres: TslNode = u.mul(along.y);
      /** a car's streak `at` metres from the centreline, 0.18 m wide, its brightness changing along the road (each
       *  car's lamps came and went over the exposure) */
      const streak = (at: number, seed: number, w = 0.18): TslNode => {
        const d: TslNode = which.x.abs().sub(at).div(w);
        const along1: TslNode = fract(sin(metres.mul(0.021).add(seed).floor().mul(12.9898).add(seed * 7.1)).mul(43758.5453));
        return exp(d.mul(d).negate()).mul(float(0.55).add(along1.mul(0.45)));
      };
      const lanes = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      // lanes from 0.25 to 2.2 m either side of the centreline: three streaks each, in a soft amber glow
      const core: TslNode = streak(0.75, 1.3).add(streak(1.15, 4.7, 0.14).mul(0.8)).add(streak(1.6, 9.2, 0.2).mul(0.6));
      const glowX: TslNode = which.x.abs().sub(1.15).div(0.9);
      const halo: TslNode = exp(glowX.mul(glowX).negate());
      const white: TslNode = vec3(1.0, 0.88, 0.66).mul(core).add(vec3(1.0, 0.46, 0.14).mul(halo).mul(0.35));
      const red: TslNode = vec3(0.95, 0.16, 0.06).mul(core.mul(0.7).add(halo.mul(0.3)));
      // the zipping cars: (pace in laps of the line a second, phase) a lane; each a lamp at its head and a streak behind
      const ZIP: [number, number][][] = [[[0.78, 0.05], [0.66, 0.41], [0.9, 0.73]], [[0.72, 0.22], [0.84, 0.58], [0.63, 0.9]]];
      const tailU: TslNode = along.y.reciprocal().mul(90);
      const zipLane = (cars: [number, number][]): TslNode => cars.reduce((sum: TslNode, [pace, ph]) => {
        const at: TslNode = fract(zip.mul(pace).add(ph));
        const behind: TslNode = at.sub(u);
        const streak: TslNode = exp(behind.div(tailU).negate()).mul(smoothstep(-0.002, 0.0, behind.negate()).oneMinus());
        const lamp: TslNode = exp(behind.div(tailU.mul(0.08)).pow(2).negate()).mul(1.8);
        // only where the long exposure has already lit the lane (behind its head)
        return sum.add(streak.add(lamp).mul(smoothstep(head.sub(soft), head, at).oneMinus()));
      }, float(0) as TslNode);
      const zips: TslNode = mix(zipLane(ZIP[0]), zipLane(ZIP[1]), which.y);
      lanes.colorNode = mix(white, red, which.y).mul(lit.mul(0.6).add(tip).add(zips.mul(1.4))).mul(trailGlow);
      const acrossLanes: [number, number][] = [];
      for (const side of [-1, 1]) for (const m of [0.25, 0.55, 0.75, 0.95, 1.15, 1.35, 1.6, 1.9, 2.2]) acrossLanes.push([side * m, side < 0 ? 0 : 1]);
      acrossLanes.sort((a, b) => a[0] - b[0]);
      // the two lanes are two ribbons (a ribbon across the centreline would blend white into red)
      for (const l of [0, 1]) {
        const t = new THREE.Mesh(ribbon(acrossLanes.filter((a) => a[1] === l), (p) => p[1] + 0.7), lanes);
        t.name = 'descent trails';
        t.renderOrder = ctx.order.afterWater;
        t.visible = false;
        ctx.world.add(t);
        trailMeshes.push(t);
      }
      // the headlamps' light on the road and the rock beside it, draped on the ground (a little over it), amber, from
      // both lanes (his frame: the walls of the cuttings and the scree beside the road washed orange)
      const pool = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending });
      const fall: TslNode = which.x.abs().div(5);
      const litBoth: TslNode = smoothstep(head.sub(soft), head.add(soft), along.x).oneMinus().max(smoothstep(head.sub(soft), head.add(soft), along.x.oneMinus()).oneMinus());
      pool.colorNode = vec3(1.0, 0.42, 0.12).mul(exp(fall.mul(fall).negate())).mul(0.3).mul(litBoth).mul(trailGlow);
      const acrossPool: [number, number][] = [-10, -7, -5, -3.5, -2.2, -1, 0, 1, 2.2, 3.5, 5, 7, 10].map((m) => [m, 0]);
      const ground = new THREE.Mesh(ribbon(acrossPool, (p, x, z) => Math.max(ctx.heightAt(x, z), p[1] - 0.6) + 0.35), pool);
      ground.name = 'descent trails, their light on the ground';
      ground.renderOrder = ctx.order.afterWater;
      ground.visible = false;
      ctx.world.add(ground);
      trailMeshes.push(ground);
    }
  }
  // ---- everything the descent draws is drawn once, with nothing to show, in the island's first frame (which the
  // engine draws unseen before the reveal), so no pipeline is first built in the middle of the flight (a 150 ms frame
  // when the trails came on), nor in a frame on the screen (it was the second, a long frame as the island appeared)
  {
    const warm: THREE.Object3D[] = [dome, seaSheet, veil, beam, ...trailMeshes];
    let n = 0;
    const off = ctx.onFrame(() => {
      n++;
      if (last > 0) { off(); return; }
      if (n === 1) for (const m of warm) m.visible = true;
      if (n === 2) { for (const m of warm) m.visible = false; off(); }
    });
    // (speed build, lever 3) shown in the reveal's compile too, so their pipelines are asked for there with the rest,
    // asynchronously, and the first frame's showing makes none on the page's thread (13 on a first visit: a frame of
    // seconds with no shader cache). ?warmpipes=off: not
    if (WARM_PIPES) {
      ctx.onDispose(ctx.forCompile(() => {
        if (n > 0) return;
        const was = warm.map((m) => m.visible);
        for (const m of warm) m.visible = true;
        return () => warm.forEach((m, i) => (m.visible = was[i]));
      }));
    }
  }

  // ---- the day as it stood before the descent touched anything (taken now, at mount, after build)
  const day = {
    sunDir: ctx.sunDirection.clone(),
    sunColor: ctx.sun.color.clone(), sunIntensity: ctx.sun.intensity,
    fillSky: ctx.fill.color.clone(), fillGround: ctx.fill.groundColor.clone(), fillIntensity: ctx.fill.intensity, fillPos: ctx.fill.position.clone(),
    exposure: ctx.exposure, voidCentre: ctx.void.centre.clone(), voidCorner: ctx.void.corner.clone(),
    veil: o.plumes?.amount?.value ?? 1, sparkle: o.sand?.sparkle?.value ?? 1,
    sandSun: o.sand?.sun?.value?.clone?.() ?? null, plumeSun: o.plumes?.sun?.value?.clone?.() ?? null,
  };
  const dayA = Math.atan2(day.sunDir.x, -day.sunDir.z), dayH = Math.asin(Math.max(-1, Math.min(1, day.sunDir.y)));
  const duskA = (o.dusk.azimuth - o.upBearing) * RAD;
  const duskH = o.dusk.elevation * RAD;
  let dA = duskA - dayA;
  if (dA > Math.PI) dA -= 2 * Math.PI;
  if (dA < -Math.PI) dA += 2 * Math.PI;
  // The sun's light by its elevation (degrees) as the descent takes it down: what the air lets through, the day sky's
  // light, and the sun's colour going to the sunset's. Each is taken as a share of where it stood at the island's own
  // hour (October 30: the cape's sun is 8 degrees up, under where these ramps begin, so the first descent frame took
  // the sun to 0.15 of the day's, the sky's light to 0.15 and the sun's colour to the sunset's at once: the whole
  // frame a third darker between the start view and the descent's first frame, for every visitor). So each starts
  // at the day's own value and ends where it did: none of the sun once it is under the air, the sunset's red (the
  // colour goes from the day's to the ramps' own as the air's share goes).
  const dayDeg = dayH / RAD;
  const throughAt = (deg: number) => Math.pow(ss(-2, 30, deg), 1.3);
  const skyAt = (deg: number) => Math.pow(ss(-1, 25, deg), 1.5);
  const throughDay = Math.max(1e-4, throughAt(dayDeg));
  const skyDay = Math.max(1e-4, skyAt(dayDeg));
  /** (lab: ?descentstep=1, the ramps as they were, from 0 to 1 whatever the day's elevation) */
  const steps = ctx.query.get('descentstep') === '1';
  /** the beam's heading toward the eye, and its turn */
  const toEye = Math.atan2(o.vantage.z - o.lamp.z, o.vantage.x - o.lamp.x);
  let last = -1;
  let lastEnding: SeamEnding = 'dark';

  const set = (name: (typeof STOPS)[number] | 'cover', rgb: RGB, exposure: number) => {
    (U[name].value as THREE.Vector3).fromArray(beforeToneMapping(rgb, exposure));
  };
  const shown = new THREE.Color();
  const sunNow = new THREE.Vector3();

  const restore = () => {
    ctx.sunDirection.copy(day.sunDir);
    ctx.sun.color.copy(day.sunColor);
    ctx.sun.intensity = day.sunIntensity;
    ctx.fill.color.copy(day.fillSky);
    ctx.fill.groundColor.copy(day.fillGround);
    ctx.fill.intensity = day.fillIntensity;
    ctx.exposure = day.exposure;
    ctx.void.centre.copy(day.voidCentre);
    ctx.void.corner.copy(day.voidCorner);
    if (day.sandSun) o.sand.sun.value.copy(day.sandSun);
    if (o.sand?.sparkle) o.sand.sparkle.value = day.sparkle;
    if (day.plumeSun) o.plumes.sun.value.copy(day.plumeSun);
    if (o.plumes?.amount) o.plumes.amount.value = day.veil;
    o.lampGlow.value = 0;
    if (o.exposed) o.exposed.value = 0;
    dome.visible = seaSheet.visible = veil.visible = beam.visible = false;
    for (const t of trailMeshes) t.visible = false;
    if (o.standInSea) o.standInSea.toBackdrop.value = 0;
    ctx.fill.position.copy(day.fillPos);
    if (o.dome) {
      ctx.scene.environmentIntensity = o.dome.env;
      o.dome.haze.value = 1;
      if (ctx.water) ctx.water.farAir.value = 1;
    }
  };

  const apply = (p: number, ending: SeamEnding = 'dark') => {
    if (p === last && ending === lastEnding) return;
    last = p;
    lastEnding = ending;
    const literal = ending === 'literal';
    if (p <= 0) {
      restore();
      return;
    }
    const M = MARKS;

    // -- the sun, along its track from the island's hour to the record's dusk
    const w = lerp(clamp01(p / M.lightEnd), smoother(p / M.lightEnd), 0.6);
    const a = dayA + dA * w, el = dayH + (duskH - dayH) * w;
    const elDeg = el / RAD;
    const lit = Math.max(el, 1 * RAD); // the light itself never goes under the ground: it goes out
    ctx.sunDirection.set(Math.cos(lit) * Math.sin(a), Math.sin(lit), -Math.cos(lit) * Math.cos(a));
    const through = steps ? throughAt(elDeg) : throughAt(elDeg) / throughDay; // what the air lets through, of the day's
    ctx.sun.intensity = day.sunIntensity * through;
    ctx.sun.color.copy(day.sunColor).lerp(shown.setRGB(1, 0.74, 0.46), ss(26, 8, elDeg)).lerp(shown.setRGB(1, 0.45, 0.2), ss(9, 0, elDeg));
    if (!steps) ctx.sun.color.lerp(day.sunColor, Math.min(1, through));
    const set1 = ss(0.35, 0.82, w), blue = ss(0.8, 1, w);
    ctx.fill.color.copy(day.fillSky).lerp(shown.setRGB(0.62, 0.62, 0.82), set1).lerp(shown.setRGB(0.3, 0.44, 0.82), blue);
    ctx.fill.groundColor.copy(day.fillGround).lerp(shown.setRGB(0.22, 0.2, 0.24), set1).lerp(shown.setRGB(0.07, 0.1, 0.18), blue);
    // the sky's own light stays through the sunset and the blue hour (a long exposure's: his land reads as grey rock),
    // tipped toward the afterglow so the ground's relief reads by it (up to 60 degrees from overhead, toward where the
    // sun went: west faces take the sky's colour, east faces the darker east)
    ctx.fill.intensity = lerp(day.fillIntensity, DUSK_FILL, ss(0.35, 1, w));
    const tip = ss(0.3, 0.8, w) * 60 * RAD;
    ctx.fill.position.set(Math.sin(a) * Math.sin(tip), Math.cos(tip), -Math.cos(a) * Math.sin(tip));
    const exposure = day.exposure * lerp(1, 1.12, w);
    // (`?lamp2=2`) the long exposure gathers while the cars go by: the whole frame rises together, the sky and the sea
    // with the land; what the cars' lamps and the trails add is already as his frame has it, so it is held
    const gather = lerp(1, EXPOSE, ss(L2.gather[0], L2.gather[1], p));
    ctx.exposure = exposure * gather;
    // the sand and the veil hold the sun themselves
    sunNow.set(Math.cos(lit) * Math.sin(a), Math.sin(lit), -Math.cos(lit) * Math.cos(a));
    o.sand?.sun?.value.copy(sunNow);
    if (o.sand?.sparkle) o.sand.sparkle.value = day.sparkle * through;
    o.plumes?.sun?.value.copy(sunNow);
    if (o.plumes?.amount) o.plumes.amount.value = day.veil * (1 - ss(0.3, 0.78, w));
    U.sunFlat.value.set(Math.sin(a), 0, -Math.cos(a));

    // -- the dusk round the island, and the dark
    const dark = ending === 'dark' ? ss(M.dark[0], M.dark[1], p) : 0;
    const ab = ss(0.25, 0.8, w), bc = ss(0.8, 1, w);
    for (const name of STOPS) set(name, lerp3(lerp3(SKY.A[name], SKY.B[name], ab), SKY.C[name], bc), exposure);
    set('cover', COVER, exposure * gather);
    U.domeIn.value = ss(M.dome[0], M.dome[1], p);
    U.seaIn.value = ss(M.sea[0], M.sea[1], p);
    if (o.standInSea) o.standInSea.toBackdrop.value = lerp(SEA_HELD * ss(M.seaOut[0], M.seaOut[1], p), 1, ss(M.seaLong[0], M.seaLong[1], p));
    if (o.dome) {
      // the day sky's light goes as the sun goes down through the air (none once it is under: the fill above is
      // the twilight's), and its haze goes as the dusk's own sky comes in behind the island
      ctx.scene.environmentIntensity = o.dome.env * (steps ? skyAt(elDeg) : skyAt(elDeg) / skyDay);
      o.dome.haze.value = 1 - U.domeIn.value;
      // (the far sea lays its air itself: it goes with the scene's, or a pale day band stood at its horizon)
      if (ctx.water) ctx.water.farAir.value = o.dome.haze.value;
    }
    U.dark.value = dark;
    U.dip.value = Math.sqrt((2 * Math.max(0, ctx.camera.position.y)) / 6371000);
    const round = ss(0, 0.5, p);
    ctx.void.centre.copy(day.voidCentre).lerp(shown.setRGB(14 / 255, 22 / 255, 36 / 255, THREE.SRGBColorSpace), round);
    ctx.void.corner.copy(day.voidCorner).lerp(shown.setRGB(6 / 255, 10 / 255, 18 / 255, THREE.SRGBColorSpace), round);

    // -- the lamp: lit from the dusk, its four beams turning so that one crosses the eye at the flash
    const on = ss(M.lamp[0], M.lamp[1], p);
    const angle = toEye + beam.turn * (p - M.flash) * SECONDS;
    const flash = beam.onEye(ctx.camera.position, angle);
    const flareOut = ending === 'dark' ? 1 - ss(M.flare[0], M.flare[1], p) : 1;
    beam.beamUniforms.angle.value = angle;
    beam.beamUniforms.power.value = on * 0.075 * (literal ? 1 : 1 - ss(M.shafts[0], M.shafts[1], p));
    // through the dark the flare holds on a little (the last light), then goes
    beam.beamUniforms.flare.value = on * (0.05 + 0.95 * flash + 0.25 * dark) * flareOut;
    o.lampGlow.value = on * Math.min(1, 0.22 + flash);
    if (LAMP2) {
      // as in his long exposure: the beams turn on the way in and are gone before he is at the tripod's hold (held to
      // the end they leave no shafts in his frame), the lamp builds up into a steady star, and the walls keep the
      // afterglow the exposure gathers as the sun's own light goes
      const built = ss(L2.star[0], L2.star[1], p);
      beam.beamUniforms.power.value = on * 0.075 * (1 - ss(L2.shafts[0], L2.shafts[1], p));
      beam.beamUniforms.flare.value = (on * lerp(0.1 + 0.4 * flash, 1 + 0.3 * flash, built) * flareOut) / exposure;
      o.lampGlow.value = on * lerp(Math.min(1, 0.22 + flash), L2.glass, built);
      if (o.exposed) o.exposed.value = ss(L2.walls[0], L2.walls[1], p);
    }
    if (one) {
      // THE TRAIL CAR's lamps: lit from its start, its lane from where it came into it down to it
      const c = o.trailCar!.at(p);
      headU.value = stationU(c.s);
      topU.value = stationU(c.laneS);
      glareU.value = stationU(c.laneS - 90);
      tipK.value = ss(0, 10, (topU.value - headU.value) * lineTotal);
      trailGlow.value = c.going ? 0.85 / gather : 0;
    } else {
      trailGlow.value = (ss(M.trails[0], M.trails[0] + 0.08, p) * 0.85) / gather;
      head.value = smoother((p - M.trails[0]) / (M.trails[1] - M.trails[0])) * 1.05;
      zip.value = Math.max(0, p - M.trails[0]) * SECONDS;
    }
    // nothing is drawn that shows nothing (each comes in from 0, so there is no step when it starts to be drawn)
    dome.visible = U.domeIn.value > 0 && dark < 1;
    seaSheet.visible = !farSea && U.seaIn.value > 0 && dark < 1;
    veil.visible = dark > 0;
    beam.visible = on > 0 && flareOut > 0;
    // (the shafts add their light, so at no power they show nothing: from the end of their fade through the hold, not drawn)
    beam.shafts.visible = beam.beamUniforms.power.value > 0;
    for (const t of trailMeshes) t.visible = trailGlow.value > 0 && dark < 1;
  };

  const cam = ctx.camera;
  const placeCamera = (pose: Pose) => {
    cam.position.fromArray(pose.position);
    cam.up.set(0, 1, 0);
    cam.lookAt(pose.target[0], pose.target[1], pose.target[2]);
    if (pose.roll) cam.rotateZ(pose.roll * RAD);
    // a near plane for where the camera is (the engine's is set for its own flight's point): half its height over
    // the ground, never above what the engine gave
    const over = cam.position.y - ctx.heightAt(cam.position.x, cam.position.z);
    const near = Math.min(cam.near, Math.max(0.05, over * 0.5));
    if (cam.fov !== pose.fov || cam.near !== near) {
      cam.fov = pose.fov;
      cam.near = near;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    // the dusk and the dark stand round the eye, the dusk's sea under it
    dome.position.copy(cam.position);
    veil.position.copy(cam.position);
    seaSheet.position.set(cam.position.x, 0.05, cam.position.z);
    U.dip.value = Math.sqrt((2 * Math.max(0, cam.position.y)) / 6371000);
  };

  return {
    apply,
    placeCamera,
    photoAt: (p: number) => ss(0.9, 1.0, p),
    probe: () => {
      const ndc = o.lamp.clone().project(cam);
      return {
        progress: last, position: cam.position.toArray().map((x) => Math.round(x * 10) / 10), fov: cam.fov, near: cam.near,
        overGround: Math.round((cam.position.y - ctx.heightAt(cam.position.x, cam.position.z)) * 100) / 100,
        lampInWindow: [ndc.x * 0.5 + 0.5, 0.5 - ndc.y * 0.5],
        sunIntensity: ctx.sun.intensity, exposure: ctx.exposure, dark: U.dark.value,
      };
    },
  };
}
