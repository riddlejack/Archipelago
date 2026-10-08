// Sand to sea island: its one toy, behind `?worm=1`. One click on the dunes plants a thumper and the worm breaches
// there once, then the sand settles. Inspired by Denis Villeneuve's Dune films (the thumper and the sandworm are
// theirs, by name; Jack's ruling, docs/photography-run/rooms/sand-to-sea-status.md).
//
// One authored sequence on the island's clock (SEQ, the timings of the room's 2D worm that passed him). Clicks during
// it are ignored and nothing follows the pointer.
//   approach  the thumper plants and pumps, each stroke sending a pale ring out over the sand; the wormsign comes
//             down the wind to it: a mound a few metres high with dust off its crest, two levees settling behind
//   sink      the surface sags and opens as a funnel under the thumper, its scalloped rim eating outward; from 60
//             percent of the sink the head is under the funnel's floor and the floor opens onto its teeth
//   breach    the worm rises leaning, maw first, sand pouring off it; its own bends slide up through the hole, and
//             the hole goes with them; as it tops out the head cants towards the sun
//   hold      it stands, swaying a little, and the head eases back
//   dive      it goes back down the way it came; the sand closes over it and throws a billow
//   heal      the hole fills, a mound relaxes, the ripples come back; then the ground is the ground again
// The pieces: worm-sand.ts (the sand that moves, and how the hole is made), worm-body.ts (the worm, the thumper),
// worm-dust.ts (sand in the air, and the sequence's timings).
//
// The shadow map is the island's dearest redraw, so the toy asks for it by the frame: not at all while only the
// thumper stands, every fourth frame while the funnel opens and fills, every other one while the worm climbs and
// dives, every sixth while it stands (SHADOW_EVERY). `headroom` is what `slab.headroom` must be for the map to hold
// the worm's top wherever a thumper can go.
//
// Switches, for looking: `?wormX=<slab x>&wormZ=<slab z>` names a place; with `?wormAt=<seconds>` the sequence is
// held there at that moment, with `?wormAuto=1` it plays there once without a click.
import * as THREE from 'three/webgpu';
import { length, positionGeometry, step, vec3 } from 'three/tsl';
import type { IslandContext, PickEvent } from '../types';
import type { Layout } from './ground';
import { WORM, bodyRadius, createThumper, createWorm, spineAt } from './worm-body';
import { HEAD_AT, SEQ, SIGN_RUN, THUMP, createWormDust, lipAt, rimAt, ringsNow } from './worm-dust';
import { R_PATCH, createSandPatch, createSignStrip, groundTriangles, sunkAtCentre, wormUniforms } from './worm-sand';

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
/** Frames between redraws of the shadow map, by what is moving (0: none). */
const SHADOW_EVERY = { thumper: 0, funnel: 4, worm: 2, standing: 6 };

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
  const strip = createSignStrip(patch.material, hf);
  const worm = createWorm({ U, noise: o.noise });
  const thumper = createThumper();
  const dust = createWormDust({ U, sunDir, windTo: o.windTo, ground: o.ground });
  dust.billow.renderOrder = dust.sign.renderOrder = dust.pour.renderOrder = ctx.order.afterWater;
  const all = new THREE.Group();
  all.name = 'worm toy';
  all.add(patch.mesh, patch.throat, strip.mesh, worm, thumper.group, dust.billow, dust.sign, dust.pour);
  all.visible = false;
  ctx.world.add(all);

  // the spine's bearings: it leans across the sun's light and a little into it (so the lean shows from most sides
  // and its lit flank is long), and the head cants towards the sun, which lights the teeth
  const sunFlat = Math.hypot(sunDir[0], sunDir[2]) || 1;
  const toSun: [number, number] = [sunDir[0] / sunFlat, sunDir[2] / sunFlat];
  const turned = (sgn: number): [number, number] => [toSun[0] * 0.5 - sgn * toSun[1] * 0.866, toSun[1] * 0.5 + sgn * toSun[0] * 0.866];
  const leanTo = turned(1)[1] > turned(-1)[1] ? turned(1) : turned(-1); // of the two, the one towards the island's front
  const swayTo: [number, number] = [-leanTo[1], leanTo[0]];

  /** Loose dune sand, clear of the slab's edge: the only ground that takes a thumper. */
  const takes = (wx: number, wz: number, clear = R_PATCH) => {
    const xs = o.layout === 'a' ? wx + o.L / 2 : o.L / 2 - wz;
    return xs < o.duneToX - 45 && Math.abs(wx) < hf.width / 2 - clear && Math.abs(wz) < hf.depth / 2 - clear;
  };
  // what `slab.headroom` must be: the highest sand a thumper can stand on, the rise, the teeth, the sand's heave
  let highest = -Infinity;
  for (let j = 0; j < hf.nz; j += 4) {
    for (let i = 0; i < hf.nx; i += 4) {
      const wx = (i / (hf.nx - 1) - 0.5) * hf.width, wz = (j / (hf.nz - 1) - 0.5) * hf.depth;
      if (takes(wx, wz)) highest = Math.max(highest, hf.y[j * hf.nx + i]);
    }
  }
  const headroom = Math.max(0, Math.ceil(highest + WORM.rise + WORM.crown + 4 - ctx.slab.maxY));

  let start: number | null = null;
  let centre: [number, number] = [0, 0];
  let groundY = 0;
  let held = q.has('wormAt') ? Number(q.get('wormAt')) : null;
  /** how far up the wind the wormsign sets out from, here */
  let signLen = SIGN_RUN.length;
  let frame = 0;
  let cadence = -1;

  const rest = () => {
    start = null;
    all.visible = false;
    U.cut.value = -1;
    ctx.shadows.invalidate();
    ctx.requestFrame();
  };

  /** Everything at second `tau` of the sequence. */
  const pose = (tau: number) => {
    const { approach: A, sink: K, breach: B, hold: H, dive: V, heal: E } = SEQ;
    U.tau.value = tau;
    // the wormsign: the mound grows as it sets out, runs down the wind at one speed, and goes down into the sag
    const run = Math.min(1, Math.max(0, (tau - SIGN_RUN.from) / (SIGN_RUN.to - SIGN_RUN.from)));
    U.signPos.value = signLen * (1 - run);
    U.sign.value = 5.5 * ss(SIGN_RUN.from, SIGN_RUN.from + 0.7, tau) * (1 - ss(SIGN_RUN.to - 0.25, SIGN_RUN.to + 0.5, tau));
    U.wake.value = 1.1 * ss(SIGN_RUN.from + 0.3, SIGN_RUN.from + 1.0, tau) * (1 - ss(SIGN_RUN.to - 0.6, SIGN_RUN.to + 1.0, tau));
    strip.mesh.visible = U.sign.value + U.wake.value > 0.004;
    dust.sign.visible = tau < SIGN_RUN.to + 2.6;
    const rings = ringsNow(tau);
    [U.ring0, U.ring1, U.ring2].forEach((u, k) => { const g = rings[k]; if (g) u.value.set(g[0], g[1], g[2]); else u.value.set(0, 0, 1); });
    U.tremble.value = 0.05 * ss(0.4, 2.2, tau) * (1 - ss(K - 0.8, K, tau)) + 0.06 * ss(K, K + 0.3, tau) * (1 - ss(B - 0.6, B, tau))
      + 0.09 * ss(H - 0.3, H + 0.6, tau) * (1 - ss(V, V + 0.9, tau));
    U.sag.value = 2.2 * ss(2.2, 3.6, tau) * (1 - ss(V + 0.2, V + 2.4, tau));
    U.rim.value = rimAt(tau);
    U.level.value = ss(A + 0.4, K - 0.4, tau) * (1 - ss(V + 0.4, E - 0.5, tau));
    // repose while it drains; the rising body heaves the funnel half full; it drains again behind the dive; it fills
    const heaved = ss(K, K + 1.5, tau) * (1 - ss(V - 1.3, V - 0.3, tau));
    const filled = ss(V, V + 2.5, tau);
    U.slope.value = 0.67 * (1 - 0.55 * heaved) * (1 - filled * (2 - filled));
    U.collar.value = 6.0 * ss(K, K + 1.0, tau) * (1 - 0.25 * ss(B, H, tau)) * (1 - ss(V - 1.4, V - 0.5, tau));
    U.mound.value = 2.4 * ss(V + 0.1, V + 1.1, tau) * (1 - ss(V + 1.3, E - 0.3, tau));
    U.flow.value = ss(A, A + 0.5, tau) * (1 - ss(E - 2.0, E - 0.2, tau));
    U.flowR.value = tau < K ? U.rim.value * 1.1 + 4 : 46;
    U.dusted.value = 1 - 0.75 * ss(K + 0.6, B + 0.6, tau);

    // the worm's spine. It comes up leaning 8 degrees and tips to 12 as its weight clears the sand (the lean turns
    // about the place it crosses the sand, so the hole stays put under it), sways a little while it stands, and
    // straightens some as it goes down. The head cants towards the sun as it tops out and is back before the dive.
    const lip = lipAt(tau);
    const tip = 0.145 + 0.075 * ss(K + 0.5, B + 0.5, tau) - 0.07 * ss(H - 0.2, H + 1.5, tau);
    const sway = 0.02 * Math.sin((tau - B) * 1.25) * ss(B - 0.6, B + 0.8, tau) * (1 - ss(H - 0.2, H + 0.9, tau));
    U.lean.value.set(leanTo[0] * tip + swayTo[0] * sway, leanTo[1] * tip + swayTo[1] * sway);
    const cant = 0.42 * ss(K + 1.3, B + 0.3, tau) * (1 - ss(H - 0.95, H + 0.05, tau));
    U.cant.value.set(toSun[0] * cant, toSun[1] * cant);
    U.lipY.value = groundY + lip;
    worm.visible = tau > HEAD_AT - 0.05 && tau < V + 0.4;
    worm.position.set(centre[0], groundY, centre[1]);
    // the hole is the body's own outline where it crosses the sand (a little inside it, so the sand lies against the
    // hide), an ellipse by as much as the body leans there
    const open = ss(HEAD_AT, K - 0.25, tau) * (1 - ss(V - 0.55, V + 0.25, tau));
    let hole = 19.4 * open, at = 0;
    for (let pass = 0; pass < 2; pass++) { // the sand's own height at the hole's edge, then the crossing there
      at = Math.min(lip, U.collar.value - U.sag.value * 0.7 - U.slope.value * Math.max(0, U.rim.value * 0.96 - hole));
      hole = mix(19.4, bodyRadius(lip - at) - 1.3, ss(K, K + 0.4, tau)) * open;
    }
    const cross = spineAt(at, lip - at, U.lean.value, U.cant.value);
    const above = spineAt(at + 1, lip - at - 1, U.lean.value, U.cant.value);
    const tilt = Math.hypot(above[0] - cross[0], above[1] - cross[1]);
    const squash = tilt > 1e-4 ? Math.sqrt(1 - 1 / Math.sqrt(1 + tilt * tilt)) / tilt : 0;
    U.hole.value = hole;
    U.off.value.set(cross[0], cross[1]);
    U.squash.value.set((above[0] - cross[0]) * squash, (above[1] - cross[1]) * squash);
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

    // the shadow map, by the frame
    const every = tau < A ? SHADOW_EVERY.thumper : tau < K ? SHADOW_EVERY.funnel : tau < B + 0.4 ? SHADOW_EVERY.worm
      : tau < H - 0.2 ? SHADOW_EVERY.standing : tau < V + 0.4 ? SHADOW_EVERY.worm : SHADOW_EVERY.funnel;
    if (every !== cadence || (every > 0 && ++frame % every === 0)) ctx.shadows.invalidate();
    cadence = every;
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
    // the wormsign's road: up the wind as far as the dunes and the slab go, and no further than its run
    signLen = 40;
    while (signLen < SIGN_RUN.length && takes(wx - o.windTo[0] * (signLen + 10), wz - o.windTo[1] * (signLen + 10), 50)) signLen += 10;
    U.signLen.value = signLen;
    strip.place(wx, wz, o.windTo, signLen);
    U.cut.value = R_PATCH - 8; // a 2 m grid: every triangle is whole again within 3 m of this, under the disc's raised edge
    all.visible = true;
    cadence = -1;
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
  return { pick, plant, hold, active: () => start !== null, uniforms: U, headroom };
}
export type WormToy = ReturnType<typeof createWormToy>;
