// Sand to sea island: its one toy, behind `?worm=1`. One click on the dunes plants a thumper and the worm breaches
// there once, then the sand settles. Inspired by Denis Villeneuve's Dune films (the thumper and the sandworm are
// theirs, by name; Jack's ruling, docs/photography-run/rooms/sand-to-sea-status.md).
//
// One authored sequence on the island's clock (SEQ, the timings of the room's 2D worm that passed him). Clicks during
// it are ignored and nothing follows the pointer.
//   approach  the thumper plants and pumps; the sand trembles and a low swell comes in down the wind
//   sink      the surface sags and opens as a funnel under the thumper, its scalloped rim eating outward; from 60
//             percent of the sink the head is under the funnel's floor and the floor opens onto its teeth
//   breach    the worm rises straight up the hole's axis, maw first, sand pouring off it
//   hold      it stands (and leans a little: the hole goes with it)
//   dive      it goes back down the same hole; the sand closes over it and throws a billow
//   heal      the hole fills, a mound relaxes, the ripples come back; then the ground is the ground again
// The pieces: worm-sand.ts (the sand that moves, and how the hole is made), worm-body.ts (the worm, the thumper),
// worm-dust.ts (sand in the air, and the sequence's timings).
//
// Switches, for looking: `?wormX=<slab x>&wormZ=<slab z>` names a place; with `?wormAt=<seconds>` the sequence is
// held there at that moment, with `?wormAuto=1` it plays there once without a click.
import * as THREE from 'three/webgpu';
import { length, positionGeometry, step, vec3 } from 'three/tsl';
import type { IslandContext, PickEvent } from '../types';
import type { Layout } from './ground';
import { WORM, bendAt, bodyRadius, createThumper, createWorm } from './worm-body';
import { HEAD_AT, SEQ, THUMP, createWormDust, lipAt, rimAt } from './worm-dust';
import { R_PATCH, createSandPatch, groundTriangles, sunkAtCentre, wormUniforms } from './worm-sand';

export { SEQ, WORM };

export interface WormToyOptions {
  ctx: IslandContext;
  layout: Layout;
  L: number;
  W: number;
  /** the composed slab's x where the dune field ends */
  duneToX: number;
  toWorld: (xs: number, zs: number) => [number, number];
  /** the ground mesh's material (ground.ts), which the toy masks round the thumper */
  groundMaterial: THREE.Material & { positionNode?: unknown; sandUniforms?: any };
  normal: THREE.Texture;
  ripples: THREE.Texture;
  noise: THREE.Texture;
  windTo: [number, number];
  windMs: number;
  /** the ground's height as a texture, for the dust */
  ground: { tex: THREE.Texture; min: [number, number]; size: [number, number] };
  q: URLSearchParams;
}

const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const ss = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
/** How far the ground's own vertices are dropped inside the disc, metres. */
const GROUND_DROP = 70;
/** Metres under the sand about which the body leans. */
const PIVOT = 60;

export function createWormToy(o: WormToyOptions) {
  const { ctx, q } = o;
  const hf = ctx.heightfield!;
  const U = wormUniforms(o.windTo);
  const sunDir = ctx.sunDirection.toArray() as [number, number, number];
  const surface = groundTriangles(hf);

  // The ground lets go of a disc round the thumper while the toy runs: its vertices there are dropped under the
  // stand-in sand (and under the worm's lip at its deepest), so they neither show nor shade it. Done in the vertex
  // stage on purpose: a mask in the ground's pixel stage (a discard ahead of its branched taps) changed a few
  // thousand pixels of scrub across the whole slab with the toy at rest; this changes none.
  o.groundMaterial.positionNode = vec3(
    positionGeometry.x, positionGeometry.y.sub(step(length(positionGeometry.xz.sub(U.c)), U.cut).mul(GROUND_DROP)), positionGeometry.z,
  );
  o.groundMaterial.needsUpdate = true;

  const patch = createSandPatch({
    U, layout: o.layout, L: o.L, W: o.W, normal: o.normal, ripples: o.ripples, noise: o.noise, windTo: o.windTo, windMs: o.windMs,
    sunDir, heightAt: surface,
  });
  const worm = createWorm({ U, noise: o.noise });
  const lean = new THREE.Group();
  lean.add(worm);
  const thumper = createThumper();
  const dust = createWormDust({ U, sunDir, windTo: o.windTo, ground: o.ground });
  dust.billow.renderOrder = dust.pour.renderOrder = ctx.order.afterWater;
  const all = new THREE.Group();
  all.name = 'worm toy';
  all.add(patch.mesh, patch.throat, lean, thumper.group, dust.billow, dust.pour);
  all.visible = false;
  ctx.world.add(all);

  let start: number | null = null;
  let centre: [number, number] = [0, 0];
  let groundY = 0;
  let held = q.has('wormAt') ? Number(q.get('wormAt')) : null;

  const rest = () => {
    start = null;
    all.visible = false;
    U.cut.value = -1;
    ctx.shadows.dynamic = false;
    ctx.shadows.invalidate();
    ctx.requestFrame();
  };

  /** Everything at second `tau` of the sequence. */
  const pose = (tau: number) => {
    const { approach: A, sink: K, breach: B, hold: H, dive: V, heal: E } = SEQ;
    U.tau.value = tau;
    U.swell.value = 1.5 * ss(0.5, 1.3, tau) * (1 - ss(2.3, 3.1, tau));
    U.swellPos.value = -56 * (1 - Math.min(1, Math.max(0, (tau - 0.5) / 2.2)));
    U.tremble.value = 0.05 * ss(0.4, 2.2, tau) * (1 - ss(K - 0.8, K, tau)) + 0.06 * ss(K, K + 0.3, tau) * (1 - ss(B - 0.6, B, tau))
      + 0.09 * ss(H - 0.3, H + 0.6, tau) * (1 - ss(V, V + 0.9, tau));
    U.sag.value = 2.2 * ss(2.2, 3.6, tau) * (1 - ss(V + 0.2, V + 2.4, tau));
    U.rim.value = rimAt(tau);
    U.level.value = ss(A + 0.4, K - 0.4, tau) * (1 - ss(V + 0.4, E - 0.5, tau));
    // repose while it drains; the rising body heaves the funnel half full; it drains again behind the dive; it fills
    const heaved = ss(K, K + 1.5, tau) * (1 - ss(V - 1.3, V - 0.3, tau));
    const filled = ss(V, V + 2.5, tau);
    U.slope.value = 0.67 * (1 - 0.55 * heaved) * (1 - filled * (2 - filled));
    // the hole is the body's own outline where it crosses the sand (a little inside it, so the sand lies against the hide)
    const lip = lipAt(tau);
    const crossing = Math.max(0, lip);
    const bend = bendAt(crossing);
    U.hole.value = mix(19.4, bodyRadius(crossing) - 1.15, ss(K, K + 0.4, tau)) * ss(HEAD_AT, K - 0.25, tau) * (1 - ss(V - 0.55, V + 0.25, tau));
    U.collar.value = 6.0 * ss(K, K + 1.0, tau) * (1 - 0.25 * ss(B, H, tau)) * (1 - ss(V - 1.4, V - 0.5, tau));
    U.mound.value = 2.4 * ss(V + 0.1, V + 1.1, tau) * (1 - ss(V + 1.3, E - 0.3, tau));
    U.flow.value = ss(A, A + 0.5, tau) * (1 - ss(E - 2.0, E - 0.2, tau));
    U.flowR.value = tau < K ? U.rim.value * 1.1 + 4 : 46;
    U.dusted.value = 1 - 0.75 * ss(K + 0.6, B + 0.6, tau);

    // the worm: straight up the hole's axis; at the top it leans a degree, and the hole goes with it
    U.lipY.value = groundY + lip;
    worm.visible = tau > HEAD_AT - 0.05 && tau < V + 0.4;
    const a = 0.03 * ss(K + 1.2, B + 0.6, tau) * (1 - ss(H - 0.1, H + 1.0, tau)) * Math.sin((tau - K) * 0.95);
    lean.position.set(centre[0], groundY - PIVOT, centre[1]);
    lean.rotation.set(a * 0.55, 0, a * 0.83);
    worm.position.y = PIVOT + lip;
    U.off.value.set(bend[0] - PIVOT * Math.sin(a * 0.83), bend[1] + PIVOT * Math.sin(a * 0.55));
    patch.throat.visible = U.hole.value > 0.05 && lip < -4;

    // the thumper: pushed in, pumping, riding the sand down, and gone into the maw when the floor opens
    const sunk = sunkAtCentre(U);
    const fallen = Math.max(0, tau - HEAD_AT - 0.2);
    const phase = (((tau - THUMP.first) / THUMP.period) % 1 + 1) % 1;
    thumper.pump(tau < THUMP.first ? 0 : phase < 0.7 ? ss(0, 0.7, phase) : 1 - ss(0.7, THUMP.fall, phase));
    const ty = groundY - sunk + 0.55 * (1 - ss(0, 0.3, tau)) - 4.9 * fallen * fallen;
    thumper.group.position.set(centre[0], ty, centre[1]);
    thumper.group.rotation.set(fallen * 0.9 + 0.05 * ss(A + 0.6, HEAD_AT, tau), 0, fallen * 0.5);
    thumper.group.visible = fallen < 2.2;
    U.thump.value.set(centre[0], ty, centre[1]);
    U.thumpK.value = ss(0.05, 0.3, tau) * (1 - ss(HEAD_AT + 0.1, HEAD_AT + 0.4, tau));

    // the stand-in sand keeps the ground's own clock and settings
    const g = o.groundMaterial.sandUniforms;
    if (g) for (const k of ['time', 'blow', 'ripple', 'swell', 'sparkle'] as const) (patch.sandUniforms as any)[k].value = g[k].value;
  };

  /** Loose dune sand, clear of the slab's edge: the only ground that takes a thumper. */
  const takes = (wx: number, wz: number) => {
    const xs = o.layout === 'a' ? wx + o.L / 2 : o.L / 2 - wz;
    return xs < o.duneToX - 45 && Math.abs(wx) < hf.width / 2 - R_PATCH && Math.abs(wz) < hf.depth / 2 - R_PATCH;
  };
  /** Plant the thumper at a world point. False when nothing happens: a sequence is running, the island is a still
   *  (tier 4, reduced motion), or the place is not dune sand. */
  const plant = (wx: number, wz: number): boolean => {
    if (start !== null || ctx.governor.tier >= 4 || !takes(wx, wz)) return false;
    centre = [wx, wz];
    groundY = surface(wx, wz);
    U.c.value.set(wx, wz);
    U.groundY.value = groundY;
    patch.place(wx, wz);
    U.cut.value = R_PATCH - 4; // a 2 m grid: every triangle is whole again within 3 m of this
    all.visible = true;
    ctx.shadows.dynamic = true;
    start = NaN; // the next frame's time
    ctx.requestFrame();
    return true;
  };
  const pick = (e: PickEvent) => {
    if (e.type !== 'up' || !e.point) return;
    if (Math.abs(e.point.y - surface(e.point.x, e.point.z)) > 2) return; // a cut face, not the dunes
    plant(e.point.x, e.point.z);
  };

  ctx.onFrame((_dt, t) => {
    if (start === null) return;
    if (Number.isNaN(start)) start = t;
    const tau = held ?? t - start;
    if (tau >= SEQ.heal || tau < 0) { rest(); return; }
    pose(tau);
  });
  // an island that becomes a still mid-sequence puts the sand back
  ctx.governor.onChange((tier) => { if (tier >= 4 && start !== null) rest(); });

  if (q.has('wormX') && (held !== null || q.has('wormAuto'))) {
    const [wx, wz] = o.toWorld(Number(q.get('wormX')), Number(q.get('wormZ') ?? o.W / 2));
    if (held === null || held < SEQ.heal) plant(wx, wz);
  }
  /** For checking: hold the sequence at a moment, at the place it is at or the address names (null lets it run). */
  const hold = (sec: number | null) => {
    held = sec;
    if (start === null && sec !== null && sec < SEQ.heal && q.has('wormX')) plant(...o.toWorld(Number(q.get('wormX')), Number(q.get('wormZ') ?? o.W / 2)));
    ctx.requestFrame();
  };
  return { pick, plant, hold, active: () => start !== null, uniforms: U };
}
export type WormToy = ReturnType<typeof createWormToy>;
