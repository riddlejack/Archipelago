// The curtains: sheets of rays standing on slow, folded foot lines above and around the slab. Every sheet is a
// strip of two rows (under its lower border, over its tops) whose vertices carry only where they are along the
// sheet; the foot line, the rays' lean along the field and the heights are worked out in the vertex stage, so
// nothing is rebuilt on the CPU. Two draws: the sheets, and the ribbons an eye over them sees along their foot
// lines.
//
// The folds are a function of the replayed minute alone (and repeat after the four nights, so the record can
// wrap); the rays' shimmer and the ripple of light that runs along a curtain are on real time. No texture is
// read: a sheet's fragment costs eight evaluations of noise on a line (two integer hashes each), a ribbon's
// four. Nothing here reaches the island's frame directly: a fragment writes its colour (display-linear, the
// photograph's) times its depth of light, and its depth of light, and they are added up in a target of their
// own (aurora-compose.ts), which turns the sum into light on the frame.
//
// Who sees which curtain. From outside, a stretch of curtain is lit only where its own lower border shows
// above the line of the island's far rim (aurora-rule.ts): stretches on the camera's side of the slab, whose
// feet would hang in front of it, are dark, and a curtain that comes toward the camera fades out along its
// length as its foot sinks toward that line. So a curtain is never cut off along a ruled line: it ends as its
// own foot does. The rings round the slab are for the orbit's camera, the veils for an eye on or near the slab
// (the view from the pine), the bands over the slab for both.
import * as THREE from 'three/webgpu';
import {
  Fn, abs, attribute, cameraPosition, clamp, cos, cross, dot, exp, float, int, inverseSqrt, length, max, min, mix, normalize,
  positionWorld, sin, smoothstep, step, uniform, uniformArray, varying, vec2, vec3, vec4,
} from 'three/tsl';
import { frameWidth } from './aurora-compose';
import { gnoiseN, pnoise, pnoiseN, vnoiseN } from './aurora-maths';
import { BEYOND_M, OVER_RIM_M, skyRule, type SkyFrame } from './aurora-rule';
import { AURORA_HUES, PALETTE, type Env } from './env';
import { SPAN_MIN } from './record';
import type { F as N, V3, V4 } from './tsl-types';

export interface CurtainDef {
  /** a point on the unfolded foot line, slab metres */
  x: number;
  z: number;
  /** the run's direction, degrees from +x toward +z */
  dir: number;
  /** length of the run, metres */
  len: number;
  /** how far the arc's ends swing across, metres */
  bend: number;
  /** amplitude of the long folds, metres */
  fold: number;
  /** the lower border above the ice, and the rays' height, metres */
  foot: number;
  height: number;
  /** 0 a bright band, its lower border soft over a few pixels ... 1 a soft tall veil */
  kind: number;
  seed: number;
  /** activity at which it is fully lit, and its light below that */
  thr: number;
  floor: number;
  weight: number;
  /** who it is for: 'in' an eye on or near the slab only, 'out' the orbit's camera only; left out, both */
  for?: 'in' | 'out';
  /** the unfolded foot line turns toward its left by this many radians a metre (a ring: 1 / radius); 0 or left out, straight */
  curl?: number;
  /** how far along each half the light begins to fall away toward the end, 0 to 1 (default 0.55) */
  taper?: number;
  /** metres between the strip's samples (default 0.7; a far curtain needs fewer) */
  step?: number;
  /** how wide its rays are, over a band's (default 1; a far curtain's are wider, as through air) */
  rays?: number;
}

// Distances are metres for a slab 60 m wide; those that place the curtains about the slab are scaled with it.
/**
 * Sheets fade out between these distances from the slab's centre, so the idle orbit never stands in one. For a
 * camera on or near the slab (the view from the pine) they run on, out to the second pair, toward its skyline.
 */
export const REACH = [44, 82] as const;
const REACH_INSIDE = [108, 152] as const;
/** the foot line's direction and its turning are taken over this reach either way, metres */
const LIMB_REACH_M = 2.5;
/**
 * From outside, a stretch of curtain is lit as the line of sight to its lower border comes down to the ice
 * between these distances past the slab's centre (the rule itself shows nothing nearer than 55 m, and all
 * from 85 m), sooner or later by up to half the wobble with the curtain's own patches.
 */
const FOOT_SEEN_M = [50, 80] as const;
const FOOT_WOBBLE_M = 30;
/** the least of a ring's light along its dim stretches, as a share of its bright ones */
const RING_LEAST = 0.3;
/** the ribbon an eye over a curtain sees along its foot line is a bell this wide (its sigma), metres */
const RIBBON_M = 2.4;
/** a curtain is this thick where a fold turns its edge to the eye, metres */
const THICK_M = 1.5;
/**
 * A sheet's rows reach this far under its foot line, metres (a band's, and what a veil's reach further): room
 * for the feet of its rays, which stand at different heights, and for the glow they rise out of.
 */
const UNDER_M = [8, 10] as const;
/**
 * From outside, the rays thin out toward the line where the island's rule ends the sky, each by its own
 * amount, beginning this many metres (of where the line of sight comes down) above where the rule is done.
 */
const THIN_OVER_M = 70;
/**
 * A ray's light falls to 1/e of itself over this share of its own height on the way up (as exp(-x^1.5): under
 * a fiftieth is left at that height, and nothing ends there).
 */
const TOP_FALL = 0.415;
const SEGMENT_M = 0.7;
const TAPER = 0.55;
export const MAX_CURTAINS = 16;

// every fold's clock divides the four nights a whole number of times
const per = (minutesPerCell: number) => {
  const p = SPAN_MIN / minutesPerCell;
  if (Math.abs(p - Math.round(p)) > 1e-9) throw new Error(`aurora: ${minutesPerCell} does not divide the record`);
  return Math.round(p);
};
const CLOCK = { long: 30, mid: 12, along: 18, foot: 20, top: 24, patch: 15 };
const PERIOD = { long: per(CLOCK.long), mid: per(CLOCK.mid), along: per(CLOCK.along), foot: per(CLOCK.foot), top: per(CLOCK.top), patch: per(CLOCK.patch) };
const SWAY = (2 * Math.PI * 3) / SPAN_MIN;
/**
 * How far a fold may slide a sample along its own curtain, as a share of the fold's amplitude: small enough
 * that the foot line never doubles back on itself (a sheet lying on itself reads as panes of glass).
 */
const ALONG = 0.26;

/** The record's character, as the drawing reads it (the room's mapping, pacing.ts, restated). */
export const richOf = (activity: number) => Math.min(1, Math.max(0, (activity - 0.45) / 0.4));

/**
 * The folded foot line of a curtain at u metres along it, in numbers: the same arithmetic as the vertex stage,
 * for the key light's direction. Writes x, z into out.
 */
export function footAt(c: CurtainDef, u: number, g: number, activity: number, out: { x: number; z: number }): void {
  const a = (c.dir * Math.PI) / 180;
  const dx = Math.cos(a);
  const dz = Math.sin(a);
  const sway = 0.8 * Math.sin(g * SWAY + c.seed * 2.1);
  const amp = c.fold * (0.55 + 0.6 * activity);
  const s = (2 * u) / c.len;
  const across = c.bend * s * s
    + amp * (2 * pnoise(u / 88 + c.seed * 7.13 + sway, g / CLOCK.long, PERIOD.long) - 1)
    + amp * 0.42 * (2 * pnoise(u / 31 + c.seed * 1.71 - sway * 1.7, g / CLOCK.mid, PERIOD.mid) - 1);
  const slide = amp * ALONG * (2 * pnoise(u / 24 + c.seed * 5.31, g / CLOCK.along, PERIOD.along) - 1);
  // the unfolded line (straight, or an arc), and the folds laid on it along and across its own direction there
  const k = c.curl ?? 0;
  const th = u * k;
  const ct = Math.cos(th);
  const st = Math.sin(th);
  const h = Math.sin(th / 2);
  const baseAlong = Math.abs(k) > 1e-7 ? st / k : u;
  const baseAcross = Math.abs(k) > 1e-7 ? (2 * h * h) / k : 0;
  const al = baseAlong + ct * slide - st * across;
  const ac = baseAcross + st * slide + ct * across;
  out.x = c.x + dx * al - dz * ac;
  out.z = c.z + dz * al + dx * ac;
}

/** How much of a curtain's light there is at u: its patches, its ends, the reach (the vertex stage's weight). */
export function weightAt(c: CurtainDef, u: number, g: number, activity: number, x: number, z: number, scale: number): number {
  const sway = 0.8 * Math.sin(g * SWAY + c.seed * 2.1);
  const pn = pnoise(u / 48 + c.seed * 4.3 + sway * 0.5, g / CLOCK.patch, PERIOD.patch);
  const sm = (a: number, b: number, v: number) => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  const floor = Math.min(0.9, 0.42 - 0.25 * c.kind + 0.4 * (1 - activity));
  const patch = floor + (1 - floor) * sm(0.25, 0.75, pn);
  const ends = 1 - sm(c.taper ?? TAPER, 1, Math.abs((2 * u) / c.len));
  const reach = c.for ? 1 : 1 - sm(REACH[0] * scale, REACH[1] * scale, Math.hypot(x, z));
  return patch * ends * reach;
}

export interface Curtains {
  /** the sheets and the ribbons: they write (colour x depth of light, depth of light) and are added up (aurora-compose.ts) */
  object: THREE.Object3D;
  /** each curtain's light, 0 to 1, eased by the caller */
  lit: number[];
  /** seconds of ripple, integrated by the caller so a change of speed never makes the rays jump */
  uRayT: ReturnType<typeof uniform>;
}

/**
 * `ray` is the unit vector up the field line in the slab's frame (the rays stand along it, not along the
 * vertical, so from below they converge on the magnetic zenith); `size` the slab's width, metres. On a grown cut
 * (`frame`, aurora-rule.ts SkyFrame) the curtains are the inset's, drawn in its frame and set down scaled about
 * where he stood: everything here is worked out in that frame (the camera brought into it), and only the rule,
 * which is the larger slab's, is asked in the world's.
 */
export function createCurtains(defs: CurtainDef[], env: Env, ray: THREE.Vector3, size: number, frame?: SkyFrame): Curtains {
  if (defs.length > MAX_CURTAINS) throw new Error('aurora: too many curtains');
  const scale = size / 60;
  /** the rule's scale: the slab's whose rim the sky stands over */
  const rs = frame ? frame.slab : scale;
  /** the camera in the curtains' own frame, and a world length in it */
  const eye: V3 = frame ? (cameraPosition.sub(vec3(...frame.t)).div(frame.k) as unknown as V3) : (cameraPosition as unknown as V3);
  const insetM = (n: N): N => (frame ? n.div(frame.k) : n);

  // --- the strips: per vertex only where it is along its curtain (u), which row, and which curtain ---
  const strips = (coarser: number) => {
    const pos: number[] = [];
    const aP: number[] = [];
    const aQ: number[] = [];
    const aR: number[] = [];
    const aS: number[] = [];
    const index: number[] = [];
    defs.forEach((c, k) => {
      const n = Math.ceil(c.len / ((c.step ?? SEGMENT_M) * coarser)) + 1;
      const base = pos.length / 3;
      const a = (c.dir * Math.PI) / 180;
      for (let j = 0; j < n; j++) {
        const u = -c.len / 2 + (c.len * j) / (n - 1);
        for (let row = 0; row < 2; row++) {
          pos.push(u, row, k);
          aP.push(c.x, c.z, Math.cos(a), Math.sin(a));
          aQ.push(c.foot, c.height, c.kind, c.seed);
          aR.push(c.fold, c.bend, c.len, c.weight);
          aS.push(c.for === 'in' ? 1 : c.for === 'out' ? 2 : 0, c.curl ?? 0, c.taper ?? TAPER, 1 / (c.rays ?? 1));
        }
      }
      for (let j = 0; j < n - 1; j++) {
        const i = base + j * 2;
        index.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      }
    });
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aP', new THREE.Float32BufferAttribute(aP, 4));
    geo.setAttribute('aQ', new THREE.Float32BufferAttribute(aQ, 4));
    geo.setAttribute('aR', new THREE.Float32BufferAttribute(aR, 4));
    geo.setAttribute('aS', new THREE.Float32BufferAttribute(aS, 4));
    geo.setIndex(index);
    return geo;
  };

  // --- the vertex stage: where each sample of each sheet stands this minute ---
  const lit: number[] = new Array(MAX_CURTAINS).fill(0);
  const uLit = uniformArray<'float'>(lit, 'float');
  const uRayT = uniform(0);
  const g = env.uMinute as unknown as N;
  const act = env.uActivity as unknown as N;
  const restless = env.uRestless as unknown as N;
  const intensity = env.uIntensity as unknown as N;
  const rich = clamp(act.sub(0.45).div(0.4), 0, 1);
  const RAY = vec3(ray.x, ray.y, ray.z);

  const at = attribute('position', 'vec3');
  const p4 = attribute('aP', 'vec4');
  const q4 = attribute('aQ', 'vec4');
  const r4 = attribute('aR', 'vec4');
  const s4 = attribute('aS', 'vec4');
  const u = at.x;
  const row = at.y;
  const origin = p4.xy;
  const run = p4.zw;
  const acrossDir = vec2(p4.w.negate(), p4.z);
  const foot0 = q4.x;
  const height = q4.y;
  const kind = q4.z;
  const seed = q4.w;
  const fold = r4.x;
  const bend = r4.y;
  const len = r4.z;
  const weight = r4.w;
  const forIn = step(0.5, s4.x).mul(step(s4.x, 1.5));
  const forOut = step(1.5, s4.x);
  const curl = s4.y;
  const taper = s4.z;
  const curled = step(1e-7, abs(curl));
  const curlSafe = curl.add(curled.oneMinus());
  const rule = frame ? skyRule(frame.slab, frame.rimTop, true) : skyRule(scale);
  // (a grown cut's: the whole sky only near the ice, and a soft horizon; aurora-rule.ts HIGH_M)
  const open = frame ? rule.open : rule.inside;
  const rises = (v: V3): N => (frame ? rule.rising(normalize(v)) : step(0, v.y));

  const sway = sin(g.mul(SWAY).add(seed.mul(2.1))).mul(0.8);
  const amp = fold.mul(act.mul(0.6).add(0.55));
  const sgn = (n: N) => n.mul(2).sub(1);
  // the foot line: straight or an arc of a ring, bent, with long folds and shorter ones on the replayed minute,
  // each sample slid a little along the curtain. Nothing on real time and nothing finer than a curtain is
  // thick: what ripples is the light
  const footOf = (uu: N) => {
    const s = uu.mul(2).div(len);
    const across = bend.mul(s).mul(s)
      .add(sgn(pnoiseN(uu.div(88).add(seed.mul(7.13)).add(sway), g.div(CLOCK.long), PERIOD.long)).mul(amp))
      .add(sgn(pnoiseN(uu.div(31).add(seed.mul(1.71)).sub(sway.mul(1.7)), g.div(CLOCK.mid), PERIOD.mid)).mul(amp).mul(0.42));
    const slide = sgn(pnoiseN(uu.div(24).add(seed.mul(5.31)), g.div(CLOCK.along), PERIOD.along)).mul(amp).mul(ALONG);
    // the unfolded line, and the folds laid on it along and across its own direction there
    const th = uu.mul(curl);
    const ct = cos(th);
    const st = sin(th);
    const half = sin(th.mul(0.5));
    const baseAlong = mix(uu, st.div(curlSafe), curled);
    const baseAcross = half.mul(half).mul(2).div(curlSafe).mul(curled);
    const al = baseAlong.add(ct.mul(slide)).sub(st.mul(across));
    const ac = baseAcross.add(st.mul(slide)).add(ct.mul(across));
    return origin.add(run.mul(al)).add(acrossDir.mul(ac));
  };
  const p = footOf(u);
  const fore = footOf(u.add(LIMB_REACH_M)).sub(p);
  const back = p.sub(footOf(u.sub(LIMB_REACH_M)));
  const tangent = fore.add(back);
  const normal = normalize(cross(vec3(tangent.x, 0, tangent.y), RAY));
  // how fast the foot line turns here, radians a metre (for the softness of a fold's outline)
  const turn = length(normalize(fore).sub(normalize(back))).div(LIMB_REACH_M);

  // the lower border wanders in height by metres along the run, on three scales and on the replayed minute
  // like the folds (a veil's more than a band's on the longest), and so do the tops: nothing in the sky ends
  // level (from under, a level end is a straight dark bar across it; from the orbit, the edge of a pane of
  // glass). Three, because one scale of noise has flat stretches tens of metres long
  const footH = foot0
    .add(sgn(pnoiseN(u.div(55).add(seed.mul(2.9)), g.div(CLOCK.foot), PERIOD.foot)).mul(kind.mul(4.8).add(3.4)))
    .add(sgn(pnoiseN(u.div(17).add(seed.mul(6.7)), g.div(CLOCK.mid), PERIOD.mid)).mul(kind.mul(-1.2).add(2.4)))
    .add(sgn(pnoiseN(u.div(8.3).add(seed.mul(11.9)), g.div(CLOCK.along), PERIOD.along)).mul(kind.mul(-0.6).add(1.3)))
    .add(gnoiseN(u.div(14).add(seed).sub(uRayT.mul(0.05))).mul(0.5));
  const topN = pnoiseN(u.div(40).add(seed.mul(9.1)), g.div(CLOCK.top), PERIOD.top);
  const topRel = height.mul(mix(topN.mul(0.4).add(0.6), topN.mul(0.65).add(0.35), kind)).mul(rich.mul(0.25).add(1));

  const patchFloor = min(0.9, kind.mul(-0.25).add(0.42).add(act.oneMinus().mul(0.4)));
  const patchN = pnoiseN(u.div(48).add(seed.mul(4.3)).add(sway.mul(0.5)), g.div(CLOCK.patch), PERIOD.patch);
  const patch = mix(patchFloor, 1, smoothstep(0.25, 0.75, patchN));
  const ends = smoothstep(taper, 1, abs(u.mul(2).div(len))).oneMinus();
  // a ring is not lit evenly all the way round: long stretches of it come and go with the minute, never quite
  // to nothing, so the sky behind the island is arcs with dark between them, not a wall
  const presence = mix(float(1), mix(float(RING_LEAST), float(1), smoothstep(0.3, 0.62, pnoiseN(u.div(140).add(seed.mul(3.7)).sub(sway.mul(0.3)), g.div(CLOCK.long), PERIOD.long))), forOut);
  // who it is for: a veil for a camera on or near the slab, a ring for the orbit's; a band for both, and it
  // reaches further for the camera on the slab
  const inside = rule.inside;
  const reach = smoothstep(mix(float(REACH[0] * scale), float(REACH_INSIDE[0] * scale), inside), mix(float(REACH[1] * scale), float(REACH_INSIDE[1] * scale), inside), length(p)).oneMinus();
  const who = mix(mix(reach, inside, forIn), inside.oneMinus(), forOut);
  // from outside, this stretch is lit only where its own lower border shows above the line of the far rim
  const toFoot = vec3(p.x, footH, p.y).sub(eye);
  const footBeyond = rule.beyond(normalize(toFoot)).add(patchN.sub(0.5).mul(FOOT_WOBBLE_M * rs));
  const footSeen = mix(max(smoothstep(FOOT_SEEN_M[0] * rs, FOOT_SEEN_M[1] * rs, footBeyond), rises(toFoot)), float(1), open);
  // how far down toward the rule's line this stretch of the curtain reaches, 0 (further) to 1 (less far):
  // slow along the run on two scales, on the replayed minute like the folds
  const reachN = pnoiseN(u.div(23).add(seed.mul(8.7)), g.div(CLOCK.along), PERIOD.along).mul(0.58)
    .add(pnoiseN(u.div(8).add(seed.mul(3.1)), g.div(CLOCK.mid), PERIOD.mid).mul(0.42));
  const litK = uLit.element(int(at.z));
  // (the sheets take their ends, who they are for and footSeen ray by ray, in the fragment stage; the ribbons
  // whole)
  const lightK = litK.mul(weight).mul(patch).mul(presence);
  const endK = ends.mul(who);
  const w = lightK.mul(endK);

  // the strip's two rows: under the lower border (room for its rays' feet, its glow and the pink fringe), and
  // over the tops; a stretch with no light at all is folded flat, so it costs nothing
  const under = kind.mul(UNDER_M[1]).add(UNDER_M[0]);
  const over = rich.mul(14).add(3);
  const alive = step(0.002, litK.mul(who).mul(footSeen));
  const rel = mix(under.negate(), topRel.add(over), row).mul(alive);
  const local = vec3(p.x, footH, p.y).add(RAY.mul(rel.div(ray.y)));

  // --- what the fragment stage needs, interpolated ---
  const vA = varying(vec4(u.mul(s4.w).add(seed.mul(173.3)), rel, topRel, lightK));
  const vB = varying(vec4(normal, kind));
  const vSeed = varying(vec4(seed, turn, footSeen.mul(endK), reachN));

  // --- the fragment stage: the light of one sheet at one point ---
  const hueOf = (c: THREE.Color) => { const m = Math.max(c.r, c.g, c.b); return vec3(c.r / m, c.g / m, c.b / m); };
  // the body green and the dim veils' teal (the photograph's far aurora leaning to its snow's blue-green), each
  // taken most of the way to the room's (env.ts AURORA_HUES)
  const HUE_BODY = hueOf(AURORA_HUES.body);
  const HUE_TEAL = hueOf(AURORA_HUES.teal);
  const PINK = vec3(PALETTE.pink.r, PALETTE.pink.g, PALETTE.pink.b);
  const RED = vec3(PALETTE.red.r, PALETTE.red.g, PALETTE.red.b);
  const VIOLET = hueOf(PALETTE.violet);
  const RED_HUE = hueOf(PALETTE.red);

  // what a fragment writes: its colour times its depth of light, and its depth of light (aurora-compose.ts adds
  // them up and shows the sum a as a / (1 + a)). A sheet whose light alone should show as 1 - exp(-1.3 b)
  // writes the depth exp(1.3 b) - 1
  const depthOf = (b: N) => exp(b.mul(1.3).min(9)).sub(1);
  const written = (colour: V3, depth: N) => vec4(colour.mul(depth), depth);

  const light = Fn(() => {
    const uu0 = vA.x;
    const relV = vA.y;
    const top = vA.z;
    const wV = vA.w;
    const k = vB.w;
    const sd = vSeed.x;
    const du = frameWidth(uu0).max(1e-4);
    const dh = frameWidth(relV).max(1e-3);
    const t = uRayT;
    // an octave fades out as its wavelength nears a pixel
    const lim = (n: N, freq: number) => mix(float(0.5), n, smoothstep(0.16, 0.42, du.mul(freq)).oneMinus());
    const sharp = clamp(restless.pow(0.8).mul(0.55).add(act.mul(0.3)).add(0.2), 0, 1);

    // the rays: six scales along the sheet, each drifting at its own speed and leaning a little its own way
    // with height, so no two heights of a sheet carry quite the same stripes. The two finest only show from
    // close by (from the pine the sheets are a few tens of metres off, and without them a near band is a
    // smooth lit cloth); they are worked in as a swing about one, so a sheet too far to show them is unchanged
    const uu = uu0.add(gnoiseN(uu0.mul(0.11).add(sd.mul(1.3))).mul(1.6));
    const fa = lim(vnoiseN(uu.mul(16).add(relV.mul(0.2)).add(t.mul(1.9)).add(23)), 16);
    const f0 = lim(vnoiseN(uu.mul(6.3).add(relV.mul(0.08)).sub(t.mul(1.3)).add(90)), 6.3);
    const f1 = lim(vnoiseN(uu.mul(2.6).add(relV.mul(0.05)).add(t.mul(0.9))), 2.6);
    const f2 = lim(vnoiseN(uu.mul(0.92).sub(relV.mul(0.03)).sub(t.mul(0.4)).add(40)), 0.92);
    const f3 = lim(vnoiseN(uu.mul(0.3).add(relV.mul(0.012)).add(t.mul(0.13)).add(7)), 0.3);
    const f4 = vnoiseN(uu.mul(0.082).sub(t.mul(0.045)).add(3));
    const sh = sharp.mul(3).mul(k.mul(0.5).oneMinus()).add(1);
    const detail = clamp(fa.sub(0.5).mul(1.5).add(f0.sub(0.5).mul(1.3)).add(1), 0.12, 2.2);
    // a quiet field's arcs are nearly even along their length: the rays come out as it grows restless
    const rayed = smoothstep(0, 0.45, restless).mul(0.65).add(0.35);
    const fine = mix(float(0.5), f1.pow(sh).mul(0.56).add(f2.pow(sh.mul(0.8)).mul(0.44)).mul(detail).min(1), rayed);
    // which stretches of the sheet carry rays, and how strong each ray is: a strong ray is a tall one
    const bundle = smoothstep(0.22, 0.78, f3).mul(f4.mul(0.6).add(0.4));
    const strength = bundle.mul(fine.mul(0.75).add(0.25));

    // the lower border. It is not a line and not a step: it stands lower under some bundles than under others
    // by a metre or more (the rays' own two widest noises, so nothing more is worked out; a veil's by several),
    // on top of the foot line's own wandering, and the light comes up out of nothing over some tens of pixels,
    // slowly at first, more gently along some stretches than others. Nothing in it is as narrow as a ray: a
    // ray that ended lower or higher than its neighbours by more than its own width would be a tooth, and a
    // row of them a comb. What differs from ray to ray in the border is how bright it is. The hazier the sheet
    // the longer the way up (a veil's light has no outline at all: several of them one behind another, each
    // with an edge, are layers). It dies away again before the strip's own lower edge
    const r = relV.sub(f4.sub(0.5).mul(k.mul(7).add(2))).sub(f3.sub(0.5).mul(k.mul(2.3).add(0.5)));
    const edgeW = max(k.mul(k.mul(4).add(6)).add(f4.mul(1.2).add(1.3)), dh.mul(f4.mul(12).add(10)));
    const under = k.mul(UNDER_M[1]).add(UNDER_M[0]);
    const rise = smoothstep(edgeW.negate(), edgeW.mul(0.6), r);
    const edge = rise.mul(rise).mul(smoothstep(under.negate(), under.mul(-0.6), relV));
    const ab = max(r, 0);
    const toFrag = positionWorld.sub(cameraPosition);
    const view = normalize(toFrag);
    const alongRay = dot(view, RAY);
    // 1 for an eye looking down the rays from over them
    const fromOver = smoothstep(0.75, 0.97, alongRay.negate());
    // a band's core is the glow along its border that the rays rise out of: its brightest part, but light,
    // not a surface, so it is never deeper than some tens of pixels, and it swells and thins along the
    // border with the rays over it (the ribbon carries it for an eye looking along the rays). Over it the
    // rays stand, each to its own top, the strong ones tall, and between them there is next to nothing
    const coreDepth = mix(clamp(dh.mul(70), 0.5, 3.2), float(9), k);
    const core = exp(ab.div(coreDepth).negate()).mul(bundle.mul(0.75).add(0.3)).mul(f2.mul(0.5).add(f1.mul(0.3)).add(0.5)).mul(mix(float(1), detail, 0.3))
      .mul(k.mul(0.8).oneMinus()).mul(fromOver.mul(0.85).oneMinus());
    // 0 at the lower border, 1 at the sheet's tops
    const up = clamp(ab.div(top), 0, 1);
    // The tops. A ray has no top. Its light falls away on the way up, slowly at first and then by a larger share
    // every metre, and never along an edge; what differs from ray to ray is over how long. A strong ray's lasts
    // longer, and every ray's lasts its own length besides, by up to a third more or near half less (the rays' own
    // noises, as they stand before a quiet field evens them out: a quiet arc is even along its border and
    // comes apart into rays as it rises). So no two neighbours are done at one height and a bundle has no top
    // of its own; and the dark lanes between bundles, which are black at the border, are let fill a little on
    // the way up and their sides widen, so two bundles never stand as two planks with a ruled slit between
    // them. Where rays that differ so lie within a pixel (a stretch seen edge-on) the fade is the mean of
    // theirs. Over all the rays the light at each height is what it was when a bundle's rays ended together
    const own = clamp(f3.mul(0.34).add(f2.mul(0.36)).add(f1.mul(0.3)).sub(0.5).mul(1.9).add(0.5), 0, 1);
    const strengthUp = smoothstep(up.mul(-0.4).add(0.22), up.mul(0.15).add(0.78), f3).mul(f4.mul(0.6).add(0.4)).mul(fine.mul(0.75).add(0.25));
    const rayTop = top.mul(mix(strengthUp.pow(0.7).mul(0.8).add(0.2), strengthUp.mul(0.6).add(0.4), k)).mul(own.mul(0.75).add(0.55));
    const upRay = ab.div(rayTop.mul(TOP_FALL));
    const tails = exp(upRay.mul(upRay.sqrt()).negate())
      .mul(mix(strengthUp.pow(1.3).mul(1.8).add(0.03), strengthUp.mul(0.5).add(0.6).mul(detail.mul(0.5).add(0.5)), k));
    // what is left of the tallest is let go over the upper three fifths of the sheet, to nothing a little under
    // the strip's own upper edge
    const upper = smoothstep(top.mul(0.4), top.add(2.5), relV).oneMinus();
    // a slow wander with height, pushed along by the bundles, for whatever must not end along a line that
    // follows the rays
    const wander = sin(relV.mul(0.29).add(f4.mul(9)).add(sd.mul(3))).add(sin(relV.mul(0.77).sub(f3.mul(6)).add(sd.mul(7)))).mul(0.5);
    const holds = smoothstep(0.05, 0.6, strength);
    // the glow under the border belongs to the bundles over it, and it is gone within a few metres: an even
    // one, or a deep one, is a dim slab hanging under the curtain with an outline of its own
    const glow = exp(min(r, 0).div(k.mul(2).add(0.8))).mul(0.035).mul(rise.oneMinus())
      .mul(smoothstep(under.negate(), under.mul(-0.5), relV)).mul(bundle.mul(0.7).add(0.3));

    // optically thin: brighter where the eye looks along the sheet (a fold seen edge-on), without a ceiling
    // to flatten it, softer in a storm and softer still where the eye looks along the rays themselves (the
    // light there is only as deep as the rays are tall)
    const c = abs(dot(view, vB.xyz));
    const soft = mix(mix(float(0.2), float(0.32), rich), float(0.45), smoothstep(0.55, 0.95, abs(alongRay)));
    // a fold's outline: a sheet has no thickness to show at its limb, only a hard edge, so its light fades
    // out over the last THICK_M of it before the limb (the distance is the fold's radius times half the
    // square of the angle left to turn), as the edge of a curtain that thick would
    const across = view.sub(RAY.mul(alongRay));
    const limb = abs(dot(across, vB.xyz)).div(length(across).max(1e-4));
    // (a veil is thicker than a band: its fold's outline is soft over several metres, not the side of a pane)
    // Nor is that edge a line: how far before the limb a ray's light begins to go differs from ray to ray (the
    // weak ones further off, a strong one nearly at it), grows on the way up, and wanders with height, so a
    // fold's side is rays thinning out over several rays' width, sooner toward its tops, not a sheet's edge
    // ruled up the sky beside its rays
    const thick = k.mul(3).add(1).mul(THICK_M)
      .mul(holds.oneMinus().mul(0.9).add(own.oneMinus().mul(0.8)).add(up.mul(1.2)).add(1.6)).mul(wander.mul(0.35).add(1));
    const limbSoft = smoothstep(0, thick, limb.mul(limb).div(vSeed.y.max(0.004).mul(2)));
    // and from high over the curtains a sheet that runs away from the eye is only a bright spike beside the
    // island: there a sheet shows as it faces the eye, and the ribbon carries the rest
    const steep = smoothstep(0.55, 0.85, view.y.negate());
    const path = inverseSqrt(c.mul(c).add(soft)).mul(limbSoft).mul(mix(float(1), smoothstep(0.15, 0.6, limb), steep));
    // the border's glow does not pile up along a sheet seen edge-on as the rays do (it would be a bright hem);
    // and an eye over the curtains, looking down the rays, sees the ribbon instead of most of the sheet
    const body = edge.mul(core.mul(0.5).mul(min(path, 1.15).div(path.max(1e-3))).add(tails.mul(0.55)))
      .mul(upper).add(glow).mul(fromOver.mul(0.7).oneMinus());
    const near = smoothstep(6, 22, insetM(length(toFrag)));
    // the ripple that runs along a curtain, faster and deeper when the field is restless
    const running = gnoiseN(uu0.div(9.5).sub(t.mul(0.21))).mul(restless.mul(0.22).add(0.1)).add(1);
    // from outside, toward the line where the island's rule ends the sky (aurora-rule.ts; the frame's layer has
    // the last word there): the light thins out on the way down to it, over a long way, the dim light between
    // the rays first, then the weak rays, and the strong ones reach it; each stretch of a curtain a little
    // sooner or later than the next (worked out along the run in the vertex stage). So the light never ends
    // along one line across the window, and no ray ends in a point. And a curtain that comes toward the
    // camera, whose foot sinks to that line (footSeen, from the vertex stage), goes out the same way, ray by
    // ray, and is out where footSeen is nothing (there the strip is folded away)
    const down = min(
      smoothstep(BEYOND_M[0] * rs, (BEYOND_M[1] + THIN_OVER_M) * rs, rule.beyond(view)),
      smoothstep(OVER_RIM_M[0] * rs, (OVER_RIM_M[1] + THIN_OVER_M) * rs, rule.beyond(view, rule.rimTop)),
    );
    const endAt = holds.mul(-0.38).add(vSeed.w.mul(0.24)).add(0.23);
    // A curtain's own ends, for every eye: where it runs out along its length, where it passes out of the reach
    // of the camera it is for, and where its foot sinks to the rule's line (all three come as one number from
    // the vertex stage, 1 in the body of the curtain and 0 where it is out). Nothing is cut off there: all of
    // the light goes down with that number, the weak light between the rays faster than the strong rays, and
    // each ray's tops faster than its foot, a little sooner or later up the sheet. So a curtain ends as rays
    // that grow dimmer and shorter over the whole of the stretch where it goes out, never along a side that
    // follows them, and never as a few bright rays left standing with black between them
    const going = vSeed.z.mul(vSeed.z.oneMinus().add(1));
    const faster = holds.oneMinus().mul(1.1).add(own.oneMinus().mul(0.7)).add(up.mul(1.4)).add(wander.mul(0.3)).add(1).max(0.8);
    const reach = min(mix(smoothstep(endAt, endAt.add(0.6), max(down, rises(view))), float(1), open), going.pow(faster));
    const gain = intensity.pow(0.75).mul(0.75).add(0.34).mul(wV).mul(path).mul(near).mul(running).mul(reach);

    // colour, in display-linear light: the photograph's green, saturating toward its core as it brightens;
    // teal in the veils and up the rays; red-violet in the tops of a storm's tall rays
    const b = body.mul(gain);
    const lum = exp(b.mul(-1.3)).oneMinus();
    const relN = clamp(relV.div(top), 0, 1.3);
    // (the green deepens to the core's as the light brightens: that is done on the sum, in aurora-compose.ts)
    const green = HUE_BODY;
    const tealK = clamp(k.mul(0.5).add(smoothstep(0.2, 0.9, relN).mul(0.5)), 0, 0.85).mul(smoothstep(0.45, 0.95, lum).mul(0.7).oneMinus());
    const topK = smoothstep(0.45, 1.0, relN).mul(rich).mul(k.oneMinus());
    const hue = mix(mix(mix(green, HUE_TEAL, tealK), VIOLET, topK.mul(0.45)), RED_HUE, topK.mul(topK).mul(0.5));
    // a faint red glow over the tallest rays, for an eye below or beside them, not one looking down through them
    const redAt = relV.sub(top.mul(0.9)).div(top.mul(0.3));
    const redTop = top.add(rich.mul(14).add(3));
    const red = exp(redAt.mul(redAt).negate()).mul(rich).mul(rich).mul(0.035).mul(strength.mul(1.2).add(0.2)).mul(k.oneMinus()).mul(gain)
      .mul(smoothstep(mix(top, redTop, 0.35), redTop, relV).oneMinus()).mul(smoothstep(0.3, 0.85, view.y.negate()).oneMinus());
    // the pink fringe: the lowest of a storm's bright stretches, a tint in the border's glow (from on the slab
    // and from close by, where the border is many pixels deep, only a trace: a pink line there is a hem)
    // (as wide as the border is soft: a line of it along a soft border is an outline)
    const pkAt = r.sub(0.25).div(max(edgeW.mul(0.35).add(0.6), dh.mul(2)));
    const pinkK = exp(pkAt.mul(pkAt).negate()).mul(rich).mul(rich).mul(smoothstep(0.2, 0.7, bundle)).mul(k.oneMinus()).mul(clamp(dh.div(0.03), 0.2, 1))
      .mul(mix(float(0.45), float(0.25), rule.inside));
    // the red glow is a little more depth, in red
    const depth = depthOf(b);
    const redDepth = red.min(0.3);
    return vec4(mix(hue, PINK, pinkK).mul(depth).add(RED.mul(redDepth)), depth.add(redDepth));
  });

  // --- the ribbon: the same curtains for an eye that looks down their rays from over them. A sheet has no
  // thickness, so seen that way it would be a line; a curtain has some, and what such an eye sees is the light
  // of the whole height of the rays gathered onto the foot line, as wide as the curtain is thick. A flat strip
  // along the foot line carries that, and fades out as the eye turns aside and the sheet itself spreads out
  // again. (From under, the strip would be a pane of film across the sky; an eye on the ground gets none.)
  const HALF = RIBBON_M * 3;
  const side = row.mul(2).sub(1);
  const base = vec3(p.x, footH.add(1.5), p.y);
  const overAt = dot(normalize(base.sub(eye)), RAY).negate();
  const ribbonLocal = base.add(normalize(vec3(tangent.y.negate(), 0, tangent.x)).mul(side).mul(HALF).mul(alive).mul(step(0.74, overAt)));
  const vR = varying(vec4(u.mul(s4.w).add(seed.mul(173.3)), side, kind, w.mul(footSeen)));
  const vRSeed = varying(seed);
  const ribbon = Fn(() => {
    const uu0 = vR.x;
    const x = vR.y;
    const k = vR.z;
    const du = frameWidth(uu0).max(1e-4);
    const t = uRayT;
    const lim = (n: N, freq: number) => mix(float(0.5), n, smoothstep(0.16, 0.42, du.mul(freq)).oneMinus());
    // the sheet's own bundles, so the ribbon is bright where its rays are
    const uu = uu0.add(gnoiseN(uu0.mul(0.11).add(vRSeed.mul(1.3))).mul(1.6));
    const f2 = lim(vnoiseN(uu.mul(0.92).sub(t.mul(0.4)).add(40)), 0.92);
    const f3 = lim(vnoiseN(uu.mul(0.3).add(t.mul(0.13)).add(7)), 0.3);
    const f4 = vnoiseN(uu.mul(0.082).sub(t.mul(0.045)).add(3));
    // across it: a bell a third of the half-width wide, and exactly nothing at the strip's edges
    const x2 = x.mul(x);
    const bell = exp(x2.mul(-4.5)).mul(x2.oneMinus());
    const toFrag = positionWorld.sub(cameraPosition);
    const view = normalize(toFrag);
    const alongRays = smoothstep(0.76, 0.97, dot(view, RAY).negate());
    const gain = intensity.pow(0.75).mul(0.75).add(0.34).mul(vR.w).mul(smoothstep(6, 22, insetM(length(toFrag)))).mul(alongRays);
    const b = bell.mul(f4.mul(0.7).add(f3.mul(0.35)).add(f2.mul(0.15)).add(0.12)).mul(mix(float(0.75), float(0.4), k)).mul(gain);
    return written(mix(HUE_BODY, HUE_TEAL, k.mul(0.55)), depthOf(b));
  });

  // added up, channel by channel, with nothing in the way: the frame's depth is asked later, of the sum
  const adding = (position: V3, fragment: V4) => {
    const m = new THREE.MeshBasicNodeMaterial();
    m.positionNode = position;
    m.fragmentNode = fragment;
    m.transparent = true;
    m.blending = THREE.CustomBlending;
    m.blendEquation = THREE.AddEquation;
    m.blendSrc = m.blendSrcAlpha = THREE.OneFactor;
    m.blendDst = m.blendDstAlpha = THREE.OneFactor;
    m.depthWrite = false;
    m.depthTest = false;
    m.side = THREE.DoubleSide;
    m.forceSinglePass = true;
    m.fog = false;
    return m;
  };
  const drawn = (geo: THREE.BufferGeometry, m: THREE.Material, name: string) => {
    const mesh = new THREE.Mesh(geo, m);
    mesh.frustumCulled = false;
    mesh.castShadow = false;
    mesh.receiveShadow = false;
    mesh.name = name;
    return mesh;
  };
  const object = new THREE.Group();
  object.add(drawn(strips(1), adding(local, light()), 'aurora-sheets'), drawn(strips(2), adding(ribbonLocal, ribbon()), 'aurora-ribbons'));
  if (frame) {
    object.scale.setScalar(frame.k);
    object.position.set(...frame.t);
  }
  return { object, lit, uRayT };
}
