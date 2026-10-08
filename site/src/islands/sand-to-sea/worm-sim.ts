// Sand to sea island, the worm toy: the sand round the thumper as a heightfield simulated on the GPU, after Sumner,
// O'Brien and Hodgins, "Animating sand, mud, and snow" (Computer Graphics Forum 18(1), 1999): columns of sand on a
// grid, material displaced by what moves through it, and every step each column that stands steeper over a neighbour
// than the angle of repose gives it part of the excess, so the sand slumps to repose by itself. Here the grid is the
// ground's own 2 m grid cut finer (a node every 0.5 to 0.67 m), over a rectangle that holds the wormsign's road, the
// hole the worm comes up through (A) and the one it dives into (B).
//
// The state, per node (an RGBA float32 texture, ping-ponged; texel (i, j) is node (i, j), row 0 at the rectangle's -z
// edge, on both backends):
//   r  the sand's surface, world y
//   g  how lately sand moved here, 0..1 (1 while it flows; it decays when it comes to rest)
//   b  sand being pushed by the worm's body (metres, only where the body stands in the sand)
//   a  how far the sand here has been turned over, 0..1 (no ripples on it; the heal takes it back to 0)
// The untouched surface is kept beside it (a float texture), and the end of the heal returns the state to it exactly.
//
// A step (1/60 s of the sequence) is one footprint pass and three slump passes; the first slump pass also applies what
// the sequence does to the sand in that step:
//   footprint  where the worm's body stands in the sand: a node is solid when its surface point is inside the body
//              (a chain of segments down the spine near the sand, each with the body's radius there). For each node
//              the direction away from the nearest point of the spine, for pushing.
//   slump      for each of the eight neighbours, the excess of the drop over the angle of repose times the distance
//              (one flux formula, the same seen from both sides, so no sand is made or lost), part of it moved per
//              pass. Hysteresis, as in real sand: still sand stands to 34 degrees, flowing sand runs on down to 31.5;
//              each node's angle is a degree and a half off by its own hash, so the rim of a funnel lets go in
//              sectors, not as a ring, and no grid direction is favoured. Solid nodes take no part.
//              The body's push: sand a solid node holds above a floor (WORM.push under the untouched sand) is taken
//              into its `b` and carried outward, node to node, along the direction away from the spine, and laid down
//              on the first node that is not solid: displaced, conserved, shouldered out to the rim, where the slump
//              spreads it.
//   forcing    the wormsign: the surface lifted by the body passing under it (the lift moves with it: what it raises
//              in front it lets down behind, and what slumped off its steep flanks in between stays beside its road
//              as levees); the sag over the rising maw and the drain into the open maw (sinks); the sand off the body
//              landing (the pour's own deposit, worked out from its grains: worm-dust.ts); the source that wells up
//              as the worm dives and the hole fills; the heal, which takes everything back to the untouched surface,
//              exactly, by the end.
import {
  DataTexture, FloatType, NearestFilter, NoBlending, NodeMaterial, QuadMesh, RGBAFormat, RedFormat, RenderTarget, Vector2, Vector3, Vector4,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Break, Fn, If, Loop, abs, clamp, dot, exp, float, fract, int, ivec2, length, max, min, mix, normalize, saturate, screenCoordinate, select,
  smoothstep, texture, uniform, vec2, vec3, vec4,
} from 'three/tsl';
import { WORM } from './worm-shape';

/** Seconds of the sequence a step covers, and passes in a step. */
export const SIM_DT = 1 / 60;
export const SLUMPS = 4;
/** Points of the spine near the sand the footprint pass reads at most. */
export const FOOT_MAX = 96;

/** Repose (degrees): what still sand stands to, what flowing sand runs on down to, and each node's own spread. */
const REPOSE = { still: 34, flowing: 31.5, spread: 1.5 };
/** The links a node slumps along: neighbours 1, 2 and 4 nodes off in the eight directions, and the share of the excess
 *  moved along each in a pass (edge, corner). The longer links carry sand down a long slope in fewer passes than
 *  neighbours alone could (a slump to repose is otherwise a diffusion, and a 30 m funnel would take seconds to cave);
 *  a slope at repose is at repose over any span, so they add no flow there. Their shares over a peak sum under 1. */
const LINKS: [number, number, number][] = [[1, 0.08, 0.04], [2, 0.04, 0.02], [4, 0.025, 0.0125]];

export interface SimOptions {
  renderer: WebGPURenderer;
  backend: 'webgpu' | 'webgl2';
  /** nodes across (x) and along (z) */
  nx: number;
  nz: number;
  /** node (0, 0) in the world, and the distance between nodes, metres */
  x0: number;
  z0: number;
  cell: number;
  /** the untouched surface at each node, world y, row-major (j * nx + i) */
  base: Float32Array;
}

/** What the toy sets before each step. */
export interface SimForcing {
  tau: number;
  /** the wormsign's mound now and a step ago: centre x, z, direction of travel x, z; height */
  signNow: [number, number, number, number]; signHeightNow: number;
  signPrev: [number, number, number, number]; signHeightPrev: number;
  /** A: world x, y (untouched sand), z; the sag's rate at its centre (m/s) */
  a: [number, number, number]; sag: number;
  /** the open maw: its centre (world), the radius it drains within, how fast (m/s) */
  mouth: [number, number, number]; mouthR: number; drain: number;
  /** the hole round the rising body: how fast sand runs down past it (m/s), and how deep under the untouched sand */
  wake: number; wakeDepth: number;
  /** the source: its rate (m/s), and the capsule it works in (A to B, radius) */
  source: number; b: [number, number]; sourceR: number;
  /** what is left of the disturbance this step (1, then down to 0 through the heal) */
  keep: number;
  /** the spine near the sand: x, y, z, radius per point (radius < 0 breaks the chain); how many */
  foot: Float32Array; footCount: number;
  /** the lip's centre and the head's direction */
  lip: [number, number, number]; lipDir: [number, number, number];
  /** how deep under the untouched sand the body pushes the sand where it stands in it, metres */
  push: number;
}

const hash = (i: any, j: any): any => {
  // Dave Hoskins' hash12 without sine
  let p3: any = fract(vec3(i, j, i).mul(0.1031));
  p3 = p3.add(dot(p3, p3.yzx.add(33.33)));
  return fract(p3.x.add(p3.y).mul(p3.z));
};

export function createSandSim(o: SimOptions) {
  const { renderer, cell } = o;
  let nx = o.nx, nz = o.nz;
  const target = (name: string) => {
    const t = new RenderTarget(nx, nz, { type: FloatType, format: RGBAFormat, minFilter: NearestFilter, magFilter: NearestFilter, depthBuffer: false, stencilBuffer: false, generateMipmaps: false });
    t.texture.name = name;
    return t;
  };
  const St = [target('worm sand 0'), target('worm sand 1')];
  const Ft = target('worm sand footprint');
  let cur = 0;
  const S: any = texture(St[0].texture);
  const F: any = texture(Ft.texture);

  const baseTex = new DataTexture(o.base, nx, nz, RedFormat, FloatType);
  baseTex.minFilter = baseTex.magFilter = NearestFilter;
  baseTex.generateMipmaps = false;
  baseTex.needsUpdate = true;
  const B: any = texture(baseTex);
  // the pour's deposit: metres, and the seconds it starts and ends landing (worm-dust.ts works it out)
  let pourData = new Float32Array(nx * nz * 4);
  const pourTex = new DataTexture(pourData, nx, nz, RGBAFormat, FloatType);
  pourTex.minFilter = pourTex.magFilter = NearestFilter;
  pourTex.generateMipmaps = false;
  pourTex.needsUpdate = true;
  const P: any = texture(pourTex);
  // which nodes take part (1) and which hold the untouched surface (0: outside the shape the sequence needs)
  let freeData: Float32Array<ArrayBuffer> = new Float32Array(nx * nz).fill(1);
  const freeTex = new DataTexture(freeData, nx, nz, RedFormat, FloatType);
  freeTex.minFilter = freeTex.magFilter = NearestFilter;
  freeTex.generateMipmaps = false;
  freeTex.needsUpdate = true;
  const FR: any = texture(freeTex);
  const footData = new Float32Array(FOOT_MAX * 4);
  const footTex = new DataTexture(footData, FOOT_MAX, 1, RGBAFormat, FloatType);
  footTex.minFilter = footTex.magFilter = NearestFilter;
  footTex.generateMipmaps = false;
  footTex.needsUpdate = true;
  const FL: any = texture(footTex);

  const U = {
    x0: uniform(o.x0), z0: uniform(o.z0), cell: uniform(cell),
    tau: uniform(0), dt: uniform(SIM_DT), force: uniform(0),
    signNow: uniform(new Vector4(0, 0, 1, 0)), signPrev: uniform(new Vector4(0, 0, 1, 0)), signH: uniform(new Vector2(0, 0)),
    a: uniform(new Vector3(0, 0, 0)), sag: uniform(0),
    mouth: uniform(new Vector4(0, -1e4, 0, 0)), drain: uniform(0),
    /** the hole the rising body leaves: sand just outside it, near A, runs down past it (rate, metres under the untouched
     *  sand it can go to) */
    wake: uniform(new Vector2(0, 0)),
    source: uniform(0), src: uniform(new Vector4(0, 0, 0, 0)), srcR: uniform(0),
    keep: uniform(1), footCount: uniform(0, 'int'),
    /** the lip's centre and the way the head points: nothing ahead of the lip's plane is body (the maw is open) */
    lip: uniform(new Vector3(0, -1e4, 0)), lipDir: uniform(new Vector3(0, 1, 0)),
    reset: uniform(0),
    push: uniform(WORM.push),
    nx: uniform(nx, 'int'), nz: uniform(nz, 'int'),
  };
  const nxI: any = U.nx, nzI: any = U.nz;

  // ---- the footprint pass
  const footprint = Fn(() => {
    const ij = ivec2(screenCoordinate.xy).toVar();
    const c = S.load(ij).x.toVar();
    const px = U.x0.add(float(ij.x).mul(U.cell)).toVar();
    const pz = U.z0.add(float(ij.y).mul(U.cell)).toVar();
    const p = vec3(px, c, pz).toVar();
    // the body stands in the sand where it crosses the surface, or the untouched surface a metre down: the second keeps a
    // node from slipping out of the footprint by holding sand above the body, collecting what is pushed and towering
    const pb = vec3(px, B.load(ij).x.sub(1), pz).toVar();
    const best = float(1e6).toVar();
    const qx = float(0).toVar(), qz = float(0).toVar();
    Loop(FOOT_MAX - 1, ({ i }: any) => {
      If(int(i).greaterThanEqual(U.footCount.sub(1)), () => { Break(); });
      const a = FL.load(ivec2(int(i), int(0))).toVar();
      const b = FL.load(ivec2(int(i).add(1), int(0))).toVar();
      If(a.w.greaterThan(0).and(b.w.greaterThan(0)), () => {
        const ab = b.xyz.sub(a.xyz).toVar();
        const t = clamp(dot(p.sub(a.xyz), ab).div(max(dot(ab, ab), 1e-6)), 0, 1).toVar();
        const q = a.xyz.add(ab.mul(t)).toVar();
        const tb = clamp(dot(pb.sub(a.xyz), ab).div(max(dot(ab, ab), 1e-6)), 0, 1);
        const d = min(length(p.sub(q)), length(pb.sub(a.xyz.add(ab.mul(tb))))).sub(mix(a.w, b.w, t)).toVar();
        If(d.lessThan(best), () => {
          best.assign(d);
          qx.assign(q.x);
          qz.assign(q.z);
        });
      });
    });
    // nothing ahead of the lip's plane is body (the segments' round ends would stand a hemisphere up out of the maw)
    best.assign(select(dot(p.sub(U.lip), U.lipDir).greaterThan(-0.3), float(1e6), best));
    const away = vec2(px.sub(qx), pz.sub(qz)).toVar();
    const dir = select(length(away).greaterThan(1e-4), normalize(away), vec2(1, 0));
    return vec4(select(best.lessThan(0), float(1), float(0)), dir.x, dir.y, best);
  });

  // ---- the slump pass (with the step's forcing on its first pass)
  const N8: [number, number][] = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, 1], [1, -1], [-1, -1]];
  const tanS = Math.tan((REPOSE.still * Math.PI) / 180), tanD = Math.tan((REPOSE.flowing * Math.PI) / 180);
  const spreadT = Math.tan(((REPOSE.still + REPOSE.spread) * Math.PI) / 180) - tanS;
  /** the wormsign's lift at a point for a mound s = (cx, cz, dirx, dirz) of height h: a flat-topped ridge 8 m to each
   *  side with steep flanks, short in front (6 m) and long behind (16 m) */
  const signLift = (xz: any, s: any, h: any): any => {
    const d = xz.sub(s.xy);
    const ahead = dot(d, s.zw);
    const across = d.x.mul(s.w).sub(d.y.mul(s.z));
    const q = across.div(8);
    const sideK = exp(q.mul(q).mul(q.mul(q)).negate());
    const sig = select(ahead.greaterThan(0), float(6), float(16));
    const r = ahead.div(sig);
    return h.mul(sideK).mul(exp(r.mul(r).negate()));
  };
  const slump = Fn(() => {
    const ij = ivec2(screenCoordinate.xy).toVar();
    const i = ij.x, j = ij.y;
    const s0 = S.load(ij).toVar();
    const f0 = F.load(ij).toVar();
    const b = B.load(ij).x.toVar();
    const c = s0.x, act = s0.y, carry = s0.z, dist = s0.w;
    const solid = f0.x;
    const free = float(1).sub(solid).toVar();
    const nself = hash(float(i), float(j)).sub(0.5).mul(2 * spreadT).toVar();
    const dc = float(0).toVar();
    const moved = float(0).toVar();
    const got = float(0).toVar();
    for (const [span, kEdge, kCorner] of LINKS) for (const [di0, dj0] of N8) {
      const di = di0 * span, dj = dj0 * span;
      const corner = di !== 0 && dj !== 0;
      const ni = i.add(di), nj = j.add(dj);
      const inb = ni.greaterThanEqual(0).and(ni.lessThan(nxI)).and(nj.greaterThanEqual(0)).and(nj.lessThan(nzI));
      const nij = (ivec2 as any)((clamp as any)(ni, int(0), nxI.sub(1)), (clamp as any)(nj, int(0), nzI.sub(1)));
      const sn = S.load(nij);
      const fn = F.load(nij);
      const ok = select(inb, float(1), float(0)).mul(free).mul(float(1).sub(fn.x));
      const nother = hash(float(ni), float(nj)).sub(0.5).mul(2 * spreadT);
      const th = mix(float(tanS), float(tanD), max(act, sn.y)).add(nself.add(nother).mul(0.5));
      const T = th.mul(U.cell).mul(span * (corner ? Math.SQRT2 : 1));
      const out = max(c.sub(sn.x).sub(T), 0);
      const inn = max(sn.x.sub(c).sub(T), 0);
      const k = corner ? kCorner : kEdge;
      dc.addAssign(inn.sub(out).mul(k * 1).mul(ok));
      moved.addAssign(inn.add(out).mul(k).mul(ok));
      if (span !== 1) continue;
      // the push: a solid neighbour sends its carried sand outward, by how well this node lies along its way out
      const l = Math.hypot(di, dj);
      const outN = fn.yz;
      const w = max(dot(vec2(-di / l, -dj / l), outN), 0);
      let W: any = float(0);
      for (const [ei, ej] of N8) { const le = Math.hypot(ei, ej); const e = max(dot(vec2(ei / le, ej / le), outN), 0); W = W.add(e.mul(e)); }
      got.addAssign(select(inb, float(1), float(0)).mul(sn.z).mul(w.mul(w)).div(max(W, 1e-6)));
    }
    // ---- the step's forcing (first pass of a step only)
    const xz = vec2(U.x0.add(float(i).mul(U.cell)), U.z0.add(float(j).mul(U.cell))).toVar();
    const lift = signLift(xz, U.signNow, U.signH.x).sub(signLift(xz, U.signPrev, U.signH.y));
    const ra = length(xz.sub(U.a.xz));
    const sag = U.sag.mul(U.dt).mul(exp(ra.mul(ra).div(-2 * 14 * 14)));
    const md = length(xz.sub(U.mouth.xz));
    const inMouth = float(1).sub(smoothstep(U.mouth.w.sub(1.5), U.mouth.w, md));
    // round the rising body near A the sand runs down into the hole it leaves behind it
    const nearBody = smoothstep(-0.5, 0.5, f0.w).mul(float(1).sub(smoothstep(2.0, 3.5, f0.w))).mul(float(1).sub(smoothstep(30, 36, ra)));
    const drained = min(max(c.sub(U.mouth.y), 0), U.drain.mul(U.dt)).mul(inMouth)
      .add(min(max(c.sub(b.sub(U.wake.y)), 0), U.wake.x.mul(U.dt)).mul(nearBody));
    const pour = P.load(ij).toVar();
    const span = max(pour.z.sub(pour.y), 1e-3);
    const landed = pour.x.mul(saturate(U.tau.sub(pour.y).div(span)).sub(saturate(U.tau.sub(U.dt).sub(pour.y).div(span))));
    // the source works in the capsule from A to B, where the sand stands under its untouched height
    const ab = U.src.zw.sub(U.src.xy);
    const t = clamp(dot(xz.sub(U.src.xy), ab).div(max(dot(ab, ab), 1e-6)), 0, 1);
    const inSrc = float(1).sub(smoothstep(U.srcR.mul(0.8), U.srcR, length(xz.sub(U.src.xy.add(ab.mul(t))))));
    const welled = min(max(b.sub(c), 0), U.source.mul(U.dt)).mul(inSrc);
    const forced = lift.sub(sag).sub(drained).add(welled).mul(free).add(landed).mul(U.force);
    // ---- the new surface
    let cn: any = c.add(dc).add(forced);
    // pushed sand travels on outward, node to node; a free node lays down a share of what reaches it each pass, so
    // what the body shoulders aside lies in a bank that runs out over a few metres (the slump spreads it on)
    const laid = got.mul(free).mul(0.3);
    cn = cn.add(laid);
    const pushed = (max as any)(cn.sub(b.sub(U.push)), 0).mul(solid);
    cn = cn.sub(pushed);
    const carried = got.sub(laid).add(pushed);
    const flowing = smoothstep(0.0004, 0.004, moved);
    let actN: any = max(act.mul(0.985), flowing);
    let distN: any = max(dist, max(flowing, saturate(abs(lift).mul(3).add(drained.mul(6)).add(landed.mul(25)).add(pushed.mul(4)).add(got.mul(4)))));
    // the heal: back towards the untouched surface by the share the clock leaves (exactly onto it at 0)
    cn = b.add(cn.sub(b).mul(U.keep));
    distN = distN.mul(U.keep);
    actN = actN.mul(U.keep);
    // the edge rows hold the untouched surface; a reset is the untouched surface everywhere
    const edge = i.lessThan(2).or(j.lessThan(2)).or(i.greaterThan(nxI.sub(3))).or(j.greaterThan(nzI.sub(3))).or(U.reset.greaterThan(0.5))
      .or(FR.load(ij).x.lessThan(0.5));
    return (select as any)(edge, (vec4 as any)(b, 0, 0, 0), (vec4 as any)(cn, actN, carried.mul(U.keep), distN));
  });

  const quad = (name: string, node: any) => {
    const m = new NodeMaterial();
    m.name = name;
    m.fragmentNode = node;
    m.blending = NoBlending;
    m.depthTest = false;
    m.depthWrite = false;
    m.toneMapped = false;
    return new QuadMesh(m);
  };
  const qFoot = quad('worm sand footprint pass', footprint());
  const qSlump = quad('worm sand slump pass', slump());

  const into = (t: RenderTarget, q: QuadMesh) => {
    renderer.setRenderTarget(t);
    q.render(renderer);
  };
  const flip = () => { cur = 1 - cur; S.value = St[cur].texture; };
  let steps = 0;

  /** One step: the footprint, then the slump passes, the first with the forcing. */
  const step = (f: SimForcing) => {
    const was = renderer.getRenderTarget();
    U.tau.value = f.tau;
    U.signNow.value.set(...f.signNow);
    U.signPrev.value.set(...f.signPrev);
    U.signH.value.set(f.signHeightNow, f.signHeightPrev);
    U.a.value.set(...f.a);
    U.sag.value = f.sag;
    U.mouth.value.set(f.mouth[0], f.mouth[1], f.mouth[2], f.mouthR);
    U.drain.value = f.drain;
    U.wake.value.set(f.wake, f.wakeDepth);
    U.source.value = f.source;
    U.src.value.set(f.a[0], f.a[2], f.b[0], f.b[1]);
    U.srcR.value = f.sourceR;
    footData.set(f.foot.subarray(0, Math.min(f.foot.length, FOOT_MAX * 4)));
    footTex.needsUpdate = true;
    U.footCount.value = Math.min(FOOT_MAX, f.footCount);
    U.lip.value.set(...f.lip);
    U.lipDir.value.set(...f.lipDir);
    U.push.value = f.push;
    into(Ft, qFoot);
    for (let k = 0; k < SLUMPS; k++) {
      U.force.value = k === 0 ? 1 : 0;
      // the heal's share is taken once a step, on its last pass
      U.keep.value = k === SLUMPS - 1 ? f.keep : 1;
      into(St[1 - cur], qSlump);
      flip();
    }
    steps++;
    renderer.setRenderTarget(was);
  };
  /** Back to the untouched surface, nothing moving. */
  const reset = () => {
    const was = renderer.getRenderTarget();
    U.reset.value = 1;
    U.force.value = 0;
    U.footCount.value = 0;
    into(St[1 - cur], qSlump);
    flip();
    into(St[1 - cur], qSlump);
    flip();
    U.reset.value = 0;
    into(Ft, qFoot);
    renderer.setRenderTarget(was);
    steps = 0;
  };
  /** The same passes a step makes, into the spare target, for timing a held moment (nothing changes). */
  const idle = () => {
    const was = renderer.getRenderTarget();
    U.force.value = 0;
    U.keep.value = 1;
    into(Ft, qFoot);
    for (let k = 0; k < SLUMPS; k++) into(St[1 - cur], qSlump);
    renderer.setRenderTarget(was);
  };
  /** A new rectangle: `nx` x `nz` nodes from (x0, z0), and its untouched surface; the sand is reset to it. */
  const place = (nx2: number, nz2: number, x0: number, z0: number, base: Float32Array, free: Float32Array) => {
    nx = nx2; nz = nz2;
    for (const t of [...St, Ft]) t.setSize(nx, nz);
    baseTex.dispose();
    baseTex.image = { data: base, width: nx, height: nz } as any;
    baseTex.needsUpdate = true;
    freeData = free as Float32Array<ArrayBuffer>;
    freeTex.dispose();
    freeTex.image = { data: freeData, width: nx, height: nz } as any;
    freeTex.needsUpdate = true;
    pourData = new Float32Array(nx * nz * 4);
    pourTex.dispose();
    pourTex.image = { data: pourData, width: nx, height: nz } as any;
    pourTex.needsUpdate = true;
    U.nx.value = nx; U.nz.value = nz;
    U.x0.value = x0; U.z0.value = z0;
    reset();
  };
  /** The pour's deposit: metres per node and the seconds it lands between. */
  const setPour = (data: Float32Array) => {
    pourData.set(data);
    pourTex.needsUpdate = true;
  };
  /** The state as rows of 4 nx floats in node order (for checking). */
  const read = async (): Promise<Float32Array> => {
    const raw = (await renderer.readRenderTargetPixelsAsync(St[cur], 0, 0, nx, nz)) as unknown as Float32Array;
    const tight = 4 * nx;
    const padded = (Math.ceil((nx * 16) / 256) * 256) / 4;
    const stride = o.backend === 'webgl2' || raw.length < padded * (nz - 1) + tight ? tight : padded;
    const out = new Float32Array(4 * nx * nz);
    for (let j = 0; j < nz; j++) {
      const src = (o.backend === 'webgl2' ? nz - 1 - j : j) * stride;
      out.set(raw.subarray(src, src + 4 * nx), j * 4 * nx);
    }
    return out;
  };
  const dispose = () => {
    for (const t of [...St, Ft]) t.dispose();
    for (const t of [baseTex, pourTex, footTex, freeTex]) t.dispose();
    for (const q of [qFoot, qSlump]) (q.material as NodeMaterial).dispose();
  };
  reset();
  return {
    cell,
    /** the state now, as a texture node that follows the ping-pong (read a node with `.load(ivec2(i, j))`) */
    state: S, footprint: F, baseTex: B,
    step, reset, idle, place, setPour, read, dispose,
    get steps() { return steps; },
  };
}
export type SandSim = ReturnType<typeof createSandSim>;
