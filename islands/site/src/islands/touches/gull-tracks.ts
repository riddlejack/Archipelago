// The gulls' footprints (the night swarm's whimsy lane, November 7, 2026; bead site-lklw): where a standing gull's
// foot comes down on the dry sand it leaves a print, kept and fading slowly, so a wandering line of small webbed
// three-toed tracks builds up behind the two silver gulls on Gibson Steps beach (australia/gull.ts). From two of his
// own frames of that beach: the gull resting on the dry sand (australia-20260317-001, 13:47) and the bird tracks across
// the rippled sand (australia-20260320-002): each print a shallow scoop, wide at the toes where the web fills between
// them and narrow at the heel, three toe grooves in it, a little sand pushed up round the front, a faint drag behind;
// read by its light, not by ink: the wall toward the sun in shade, the far wall and the rim catching it, the floor a
// touch greyer for the sky it no longer sees. Jack's bar: "photos first, not gimmicks"; found only up close; nothing
// new moves (a print appears under a foot as it lands, and that is all).
//
// WHERE THE FEET LAND. A standing bird's loop is baked on the CPU (gulls.ts, standLoop): its walk counter (row C.y)
// climbs by one for every two steps, and the vertex stage puts a foot down (lph 0, the stance's start) each time the
// counter, plus a half for the other foot, passes a whole number; the foot then stays put on the ground while the body
// walks over it (the stride matches the body's travel). So the prints are found here once, at the build, from the same
// rows: each crossing between two samples, interpolated as the shader interpolates them, gives the moment, the body's
// place and heading, and the foot's place (2.2 cm to its side, 3.3 cm ahead of the body: gulls.ts, Fg at lph 0). The
// landing after the bird's one flight a loop sets both feet down where they stand (its standing prints). Each print is
// laid on the ground as drawn there: the island's heights plus the beach's drifts, taken as the ground takes them
// (cdlod.ts's rule, the fade the gulls' own feet use), 6 mm over it with the depth test on and the depth unwritten, so
// it neither floats nor fights the sand (reversed-z; the toes, drawn 7 mm up, stay in front of it).
//
// TIME. The loop repeats (about two and a half minutes), so a print's age is the loop's clock since its moment, taken
// round the loop: full for the first 30 per cent of the loop, then fading out by 92 per cent, gone before the same
// foot lands there again. The age comes from the gulls' own clock uniform (a held ?t= or the lab's hold holds it too),
// so there is no work on the CPU at all once built: no buffer to write, nothing sent each frame but the clock the
// gulls already send. Every print of a loop is one instance of one quad (cap MAX_PRINTS, 512; 94 at Gibson Steps).
//
// THE PRINT, metres (the silver gull's foot, Menkhorst et al., The Australian Bird Guide, 2017: about 4 to 5 cm from
// heel to the middle toe's tip; his frame -002's tracks for the spread, wider than the drawn foot's): the heel 3 mm
// behind the foot's point, the middle toe 3.7 cm ahead of it, the outer toe 2.5 cm forward and 2.3 cm out, the inner
// 2.6 cm forward and 1.9 cm in, so about 4.6 cm long with its heel pad; toe grooves 3.2 mm deep and about 5 mm wide,
// the web 2.2 mm deep, scalloped back between the toes, the heel pad 2.8 mm, the rim 1.2 mm, the outline and the floor
// roughened a little by noise (each print its own, and up to 6 per cent larger or smaller and 5 degrees turned). The two
// feet straddle 4.5 cm and a foot's prints are 11 cm apart (the drawn walk's numbers). Shaded on the flat quad from
// that small height field (its slope by differences 0.8 mm apart, widened with the pixel): the sun's share (taken as
// 0.6 of the flat sand's light, when the sun reaches the bird's spot) by the slope against the flat sand's and by the
// dent's own shade (is the sand 2 or 4 mm toward the sun above the sun's ray?), the sky's dimmed by the depth (by half
// at the bottom), and the turned-over floor 16 per cent greyer, the rim 5 per cent lighter. Twice the result times the
// sand drawn under it (0.5 leaves it as it is), so the print takes the sand's own colour and grain. Drawn while a print
// spans about thirteen device pixels or more, gone by six (3.5 to 7 mm a pixel: within about 12 m at his window at 2x,
// 5 m at 1920 x 1080 at 1x), so it never shimmers.
//
// Switch: on with the gulls (?gulls=off leaves both out); ?gulltracks=0 leaves the prints out (australia/gull.ts).
import * as THREE from 'three/webgpu';
import {
  atan, attribute, cameraPosition, cameraProjectionMatrix, clamp, dot, float, fract, length, max, min, mix, normalize,
  mx_noise_float, screenSize, select, sin, smoothstep, step, uniform, varying, vec2, vec3, vec4,
} from 'three/tsl';
import type { IslandContext } from '../types';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** the most prints drawn (one loop of every standing bird's) */
export const MAX_PRINTS = 512;

/** One standing bird's baked loop, as gulls.ts made it (rows of `samples` x 4 floats). */
export interface TrackBird {
  period: number;
  /** the bird's clock offset (gulls.ts, aBird.z) */
  t0: number;
  A: Float32Array; B: Float32Array; C: Float32Array; D: Float32Array;
  /** 1 where the sun reaches the bird's spot */
  lit: number;
}

export interface TrackOptions {
  birds: TrackBird[];
  samples: number;
  /** a foot's travel against the body in one stance, world metres (gulls.ts STRIDE x k) */
  stride: number;
  /** the foot's place out from the body's middle, world metres */
  side: number;
  /** the beach's drifts at (x, z) and their fade (metres a device pixel: whole under the first, none past the second) */
  drift: (x: number, z: number) => number;
  fade: [number, number];
  /** the gulls' clock */
  time: ReturnType<typeof uniform>;
}

/** where each foot came down in one loop: x, z, the ground, the drift, heading x z, side, the moment, the bird */
export interface Print { x: number; z: number; h: number; d: number; fx: number; fz: number; side: number; t: number; bird: number }

/** The prints of every standing bird's loop (see the head comment, WHERE THE FEET LAND). */
export function findPrints(ctx: IslandContext, o: TrackOptions): Print[] {
  const out: Print[] = [];
  o.birds.forEach((b, bi) => {
    const S = o.samples, dt = b.period / S;
    const L = (r: Float32Array, n: number, c: number, w: number) => r[n * 4 + c] + (r[((n + 1) % S) * 4 + c] - r[n * 4 + c]) * w;
    const put = (n: number, w: number, side: number, lph: number) => {
      if (lph >= 0.6) return; // (in its swing: off the ground)
      const ax = L(b.A, n, 0, w), az = L(b.A, n, 2, w);
      let fx = L(b.B, n, 0, w), fz = L(b.B, n, 2, w);
      const fl = Math.hypot(fx, fz) || 1;
      fx /= fl; fz /= fl;
      // the body's across (gulls.ts: X = up x forward), the foot's place along (Fg's zf at lph)
      const zf = o.stride / 2 - (lph / 0.6) * o.stride;
      const x = ax + fz * side * o.side + fx * zf, z = az - fx * side * o.side + fz * zf;
      out.push({ x, z, h: ctx.heightAt(x, z), d: o.drift(x, z), fx, fz, side, t: (n + w) * dt, bird: bi });
    };
    for (let n = 0; n + 1 < S; n++) {
      const c0 = b.C[n * 4 + 1], c1 = b.C[(n + 1) * 4 + 1];
      if (c1 > c0 && c1 - c0 < 1) {
        for (const side of [1, -1]) {
          const off = side > 0 ? 0 : 0.5, v0 = c0 + off, v1 = c1 + off;
          for (let m = Math.floor(v0) + 1; m <= v1; m++) put(n, (m - v0) / (v1 - v0), side, 0);
        }
      }
      // the landing: both feet down where they stand
      if (b.D[n * 4 + 2] < 1 && b.D[(n + 1) * 4 + 2] >= 1) {
        for (const side of [1, -1]) put(n + 1, 0, side, (((c1 + (side > 0 ? 0 : 0.5)) % 1) + 1) % 1);
      }
    }
  });
  return out.slice(0, MAX_PRINTS);
}

export function createGullTracks(ctx: IslandContext, o: TrackOptions): { mesh: THREE.Mesh; prints: Print[] } {
  const prints = findPrints(ctx, o);
  const n = prints.length;
  const quad = new THREE.InstancedBufferGeometry();
  quad.setIndex([0, 2, 1, 0, 3, 2]); // (facing up)
  // the quad in the foot's frame: across (outer toe +) and along, metres
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-0.026, 0, -0.03, 0.029, 0, -0.03, 0.029, 0, 0.05, -0.026, 0, 0.05], 3));
  const a0 = new Float32Array(n * 4), a1 = new Float32Array(n * 4), a2 = new Float32Array(n * 4);
  let seed = 0x2545f491;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  prints.forEach((p, i) => {
    const b = o.birds[p.bird];
    a0.set([p.x, p.z, p.h, p.d], i * 4);
    a1.set([p.fx, p.fz, p.side, p.t], i * 4);
    a2.set([b.period, b.t0, b.lit, rnd()], i * 4);
  });
  quad.setAttribute('aPrint', new THREE.InstancedBufferAttribute(a0, 4));
  quad.setAttribute('aPrint2', new THREE.InstancedBufferAttribute(a1, 4));
  quad.setAttribute('aPrint3', new THREE.InstancedBufferAttribute(a2, 4));
  quad.instanceCount = n;

  const mat = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false });
  // twice the source times the sand (0.5 leaves it as it is): the print darkens and lights the sand drawn under it
  mat.blending = THREE.CustomBlending;
  mat.blendSrc = THREE.DstColorFactor;
  mat.blendDst = THREE.SrcColorFactor;
  mat.blendSrcAlpha = THREE.ZeroFactor;
  mat.blendDstAlpha = THREE.OneFactor;
  mat.fog = false;
  mat.toneMapped = false;

  const P0 = attribute('aPrint', 'vec4') as N, P1 = attribute('aPrint2', 'vec4') as N, P2 = attribute('aPrint3', 'vec4') as N;
  const time = o.time as N;
  // its age round the loop, and how much of it is left
  const period = P2.x;
  const age = fract(time.add(P2.y).sub(P1.w).div(period)).mul(period);
  const life = float(1).sub(smoothstep(period.mul(0.3), period.mul(0.92), age));
  const at = vec3(P0.x, P0.z, P0.y);
  const P11 = (cameraProjectionMatrix as N).element(1).element(1);
  const mPx = (cameraPosition as N).distance(at).mul(2).div(P11.mul((screenSize as N).y));
  const near = float(1).sub(smoothstep(o.fade[0], o.fade[1], mPx));
  const vis: N = life.mul(float(1).sub(smoothstep(0.0035, 0.007, mPx)));
  // the foot's frame: forward, and across mirrored by the side so that the outer toe is always +
  const fw = vec2(P1.x, P1.y), side = P1.z;
  const ac = vec2(fw.y, fw.x.negate()).mul(side);
  // a little of each print its own: up to 6 per cent larger or smaller, turned up to 5 degrees
  const sz = P2.w.sub(0.5).mul(0.12).add(1);
  const tw = fract(P2.w.mul(7.31)).sub(0.5).mul(0.17);
  const ct = tw.cos(), st = tw.sin();
  const fw2 = fw.mul(ct).add(ac.mul(st)), ac2 = ac.mul(ct).sub(fw.mul(st));
  // (the geometry's own corners: positionLocal is the placed point once positionNode is set)
  const loc = (attribute('position', 'vec3') as N).xz;
  const off = ac2.mul(loc.x).add(fw2.mul(loc.y)).mul(sz).mul(step(0.002, vis));
  mat.positionNode = vec3(at.x.add(off.x), at.y.add(P0.w.mul(near)).add(0.006), at.z.add(off.y));
  const vLoc = varying(loc, 'vPrintLoc') as N;
  const vFw = varying(fw2, 'vPrintFw') as N, vAc = varying(ac2, 'vPrintAc') as N;
  const vMisc = varying(vec4(vis, mPx.div(sz), P2.z, P2.w), 'vPrintMisc') as N;

  // ---- the print's height field, metres (u across, outer +; w along the foot)
  const HEEL = vec2(0, -0.003);
  const TOES: [number, number][] = [[0.023, 0.025], [0.001, 0.037], [-0.019, 0.026]];
  const polar = ([tu, tv]: [number, number]) => [Math.atan2(tu, tv + 0.003), Math.hypot(tu, tv + 0.003)];
  const [aO, sO] = polar(TOES[0]), [, sM] = polar(TOES[1]), [aI, sI] = polar(TOES[2]);
  /** soft inside (1) to outside (0) at distance d from a shape of radius r, the edge bw wide */
  const inside = (d: N, r: N, bw: N): N => float(1).sub(smoothstep(r.sub(bw), r.add(bw), d));
  const segD = (p: N, a: N, b: N): { d: N; t: N } => {
    const pa = p.sub(a), ba = b.sub(a);
    const t = clamp(dot(pa, ba).div(dot(ba, ba)), 0, 1);
    return { d: length(pa.sub(ba.mul(t))), t };
  };
  const heightAt = (p0: N, bw: N, seed: N): N => {
    // the outline wobbles a little (loose sand crumbles at the edge), each print its own way
    const p = p0.add(vec2(mx_noise_float(vec3(p0.div(0.004), seed.mul(17))), mx_noise_float(vec3(p0.div(0.004), seed.mul(17).add(5)))).mul(0.0007));
    let toes: N = float(0), halo: N = float(0);
    for (const [tu, tv] of TOES) {
      const { d, t } = segD(p, HEEL, vec2(tu, tv));
      const r = mix(float(0.003), float(0.0021), t);
      // a rounded groove, deepest along the toe and shallowing to its tip
      toes = max(toes, inside(d, r, bw.add(r.mul(0.8))).mul(float(1).sub(t.mul(0.3))));
      halo = max(halo, inside(d, r.add(0.004), bw.add(0.003)));
    }
    // the web: a scoop between the outer and inner toes, out to most of their length, scalloped back between each pair
    const q = p.sub(HEEL);
    const ang = atan(q.x, q.y), rad = length(q);
    const tO = clamp(ang.div(aO), 0, 1), tI = clamp(ang.div(aI), 0, 1);
    const reach = select(ang.greaterThan(0), mix(float(sM), float(sO), tO).mul(float(0.84).sub(sin(tO.mul(Math.PI)).pow(1.5).mul(0.24))),
      mix(float(sM), float(sI), tI).mul(float(0.84).sub(sin(tI.mul(Math.PI)).pow(1.5).mul(0.24))));
    const fan = smoothstep(aI - 0.12, aI + 0.1, ang).mul(float(1).sub(smoothstep(aO - 0.1, aO + 0.12, ang)));
    const web = inside(rad, reach, bw.add(0.0025)).mul(fan);
    // the heel's pad, and a faint drag back from it
    const heel = inside(length(p.sub(vec2(0, -0.001))), float(0.0045), bw.add(0.002));
    const drag = segD(p, HEEL, vec2(0.002, -0.02));
    const dragD = inside(drag.d, float(0.0016), bw.add(0.001)).mul(float(1).sub(drag.t));
    const dent = max(max(toes.mul(0.0032), web.mul(0.0022)), max(heel.mul(0.0028), dragD.mul(0.0006)));
    const body = max(max(toes, web), heel);
    // the sand pushed up round it, most round the toes' end
    const rimW = smoothstep(-0.006, 0.03, p.y).mul(0.7).add(0.3);
    const fanOut = smoothstep(aI - 0.45, aI, ang).mul(float(1).sub(smoothstep(aO, aO + 0.45, ang)));
    const rim = max(halo, inside(rad, reach.add(0.0045), bw.add(0.003)).mul(fanOut)).sub(body).max(0).mul(0.0012).mul(rimW);
    // and the floor's grains
    const grain = mx_noise_float(vec3(p0.div(0.0012), seed.mul(17).add(11))).mul(0.000125).mul(body);
    return rim.sub(dent).add(grain);
  };
  {
    const vis2 = vMisc.x, px = vMisc.y, lit = vMisc.z, seed = vMisc.w;
    const bw = max(px.mul(0.6), 0.0004);
    const e = max(px.mul(0.5), 0.0008);
    const h0 = heightAt(vLoc, bw, seed);
    const hu = heightAt(vLoc.add(vec2(e, 0)), bw, seed), hv = heightAt(vLoc.add(vec2(0, e)), bw, seed);
    const du = hu.sub(h0).div(e), dv = hv.sub(h0).div(e);
    // the slope in the world: up, less the height's rise along the across and along axes
    const gx = vAc.x.mul(du).add(vFw.x.mul(dv)), gz = vAc.y.mul(du).add(vFw.y.mul(dv));
    const nrm = normalize(vec3(gx.negate(), 1, gz.negate()));
    const L = uniform(ctx.sunDirection) as N;
    const flat = max(L.y, 0.08);
    // the dent's own shade: toward the sun in the print's frame, is the sand there higher than the sun's ray from here
    // (2 and 4 mm along it)?
    const Lh = max(length(L.xz), 1e-3);
    const toSun = vec2(dot(L.xz, vAc), dot(L.xz, vFw)).div(Lh), rise = flat.div(Lh);
    const shadeAt = (d: number): N => smoothstep(0, 0.0008, heightAt(vLoc.add(toSun.mul(d)), bw, seed).sub(h0).sub(rise.mul(d)));
    const inShade = max(shadeAt(0.002), shadeAt(0.004));
    const sunK = max(dot(nrm, L), 0).div(flat).mul(float(1).sub(inShade.mul(0.85)));
    // the sun's share of the flat sand's light where it is lit (taken as 0.6), the sky's the rest;
    // the sky's dimmed by the depth (by half at the toes' bottom)
    const share = lit.mul(0.6);
    const sky = float(1).sub(min(h0.negate().max(0).div(0.003), 1).mul(0.5));
    // and the sand turned over in it a little greyer (the grains under the dry top: his frame -002, the prints'
    // floors), the sand pushed up round it a little lighter
    const albedo = float(1).sub(clamp(h0.negate().div(0.0022), 0, 1).mul(0.16)).add(clamp(h0.div(0.0012), 0, 1).mul(0.05));
    const shade = clamp(share.mul(sunK).add(float(1).sub(share).mul(sky)).mul(albedo), 0.3, 1.7);
    mat.colorNode = vec3(mix(float(1), shade, vis2).mul(0.5));
  }

  const mesh = new THREE.Mesh(quad, mat);
  mesh.name = 'gulls (footprints in the sand)';
  mesh.frustumCulled = false;
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.renderOrder = ctx.order.afterWater;
  ctx.world.add(mesh);
  ctx.onDispose(() => { quad.dispose(); mat.dispose(); });
  return { mesh, prints };
}
