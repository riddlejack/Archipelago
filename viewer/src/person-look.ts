// Adapted from slop-newyork (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob
// How each person is painted: the shader that makes cloth, skin, faces and hair from the row person-dress.ts wrote. The way a
// jacket, a face or a pair of jeans is painted in the modelled pose began as slop-newyork's.
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, attribute, cameraPosition, clamp, cos, cross, dot, float, floor, fract, fwidth, int, ivec2, length, max, min, mix, normalize, oneMinus, positionWorld, property, select, sin, smoothstep, step, texture,
  textureLoad, transformNormalToView, varyingProperty, vec2, vec3, vec4,
} from './nodes';
import { TEX_W, Part, Set } from './person-body';
import { HIP_X } from './person-gait';
import { BONE } from './person-rig';
import { Cut, Low, ShoePaint, paintBag, paintBottom, paintDrape, paintHat, paintShoe, paintTop, type Paint } from './person-weave';
import { lampLight } from './lamplight';
import { mulberry, noiseTexture } from './noise';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

const unpack = (f: N): N => {
  const b = floor(f.div(65536)), rg = f.sub(b.mul(65536)), g = floor(rg.div(256)), c = vec3(rg.sub(g.mul(256)), g, b).div(255);
  return c.mul(c);
};

// ------------------------------------------------------------------------------------------------ cloth

let cloth: THREE.DataTexture | null = null;
/** Creases in a square of cloth, tileable: rg the slope across and along, b how deep it lies. Most run across. */
function clothTexture(): THREE.DataTexture {
  if (cloth) return cloth;
  const S = 256, h = new Float32Array(S * S), r = mulberry(77);
  for (let i = 0; i < 150; i++) {
    // one crease: a bent line with a crest beside a valley
    const cx = r() * S, cy = r() * S, a = (r() - 0.5) * 1.5 + (r() < 0.18 ? 1.3 : 0), L = 16 + r() * 60, w = 2.6 + r() * 5.5, bend = (r() - 0.5) * 0.02, amp = (0.4 + r() * 0.6) * w * 0.17, c = Math.cos(a), s = Math.sin(a), R = Math.ceil(L + w * 4);
    for (let y = -R; y <= R; y++) for (let x = -R; x <= R; x++) {
      const u = x * c + y * s, v = -x * s + y * c - bend * u * u;
      if (Math.abs(u) > L || Math.abs(v) > w * 3.5) continue;
      const k = ((Math.floor(cy) + y + S * 4) % S) * S + ((Math.floor(cx) + x + S * 4) % S);
      h[k] += amp * (1 - (u / L) ** 2) ** 2 * (Math.exp(-((v / w) ** 2)) - 0.7 * Math.exp(-(((v - w * 1.5) / w) ** 2)));
    }
  }
  const d = new Uint8Array(S * S * 4);
  for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
    const q = (i: number, j: number) => h[((j + S) % S) * S + ((i + S) % S)], k = (y * S + x) * 4;
    d[k] = Math.max(0, Math.min(255, 128 + (q(x + 1, y) - q(x - 1, y)) * 150));
    d[k + 1] = Math.max(0, Math.min(255, 128 + (q(x, y + 1) - q(x, y - 1)) * 150));
    d[k + 2] = Math.max(0, Math.min(255, 160 + q(x, y) * 60));
    d[k + 3] = 255;
  }
  cloth = new THREE.DataTexture(d, S, S);
  cloth.wrapS = cloth.wrapT = THREE.RepeatWrapping;
  cloth.magFilter = THREE.LinearFilter;
  cloth.minFilter = THREE.LinearMipmapLinearFilter;
  cloth.generateMipmaps = true;
  cloth.anisotropy = 4;
  cloth.needsUpdate = true;
  return cloth;
}

// ------------------------------------------------------------------------------------------------ shaders

export interface Tables { shapes: THREE.DataTexture; poses: THREE.DataTexture; looks: THREE.DataTexture; clock: N }

const qrot = (q: N, v: N): N => v.add(cross(q.xyz, cross(q.xyz, v).add(v.mul(q.w))).mul(2));

/** Per person: pa = x y z yaw, pb = the two frames of the pose, how far between them, scale, pc = look, hands, a standing frame and how much of it. */
export const pa = () => attribute('pa', 'vec4') as N, pb = () => attribute('pb', 'vec4') as N, pc = () => attribute('pc', 'vec4') as N;

const pose = (T: Tables, bone: N, k: number, row: N): N => textureLoad(T.poses, ivec2(bone.mul(2).add(k), row), int(0));

/** What a bone does to the body now: a turn and a shift. */
function boneAt(T: Tables, bone: N, B: N, C: N): { q: N; t: N } {
  const r0 = int(B.x.add(0.5)), r1 = int(B.y.add(0.5));
  const q = mix(pose(T, bone, 0, r0), pose(T, bone, 0, r1), B.z).toVar(), t = mix(pose(T, bone, 1, r0).xyz, pose(T, bone, 1, r1).xyz, B.z).toVar();
  If(C.w.greaterThan(0.001), () => {
    const s = int(C.z.add(0.5)), qs = pose(T, bone, 0, s).toVar();
    q.assign(mix(q, qs.mul(select(dot(q, qs).lessThan(0), float(-1), float(1))), C.w));
    t.assign(mix(t, pose(T, bone, 1, s).xyz, C.w));
  });
  return { q: normalize(q), t };
}

const look = (T: Tables, k: number, row: N): N => textureLoad(T.looks, ivec2(int(k), row), int(0));

export function personMaterial(T: Tables, level: 0 | 1 | 2): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({ metalness: 0 }), near = level === 0;
  const vP = varyingProperty('vec4', 'pP') as N, vN = varyingProperty('vec3', 'pN') as N, vU = varyingProperty('vec4', 'pU') as N, vA = varyingProperty('vec3', 'pA') as N, vW = varyingProperty('float', 'pW') as N;

  mat.positionNode = Fn(() => {
    const at = attribute('at', 'vec4') as N, A = pa(), B = pb().toVar(), C = pc().toVar(), row = int(C.x.add(0.5)), which = int(at.z.add(0.5));
    const l0 = look(T, 0, row), l1 = look(T, 1, row).toVar(), l9 = look(T, 9, row).toVar(), lH = look(T, 7, row).toVar(), l16 = look(T, 16, row).toVar(), part = at.w.toVar(), isV = (k: number) => part.equal(k);
    const hands = C.y, right = floor(hands.div(8)), left = hands.sub(right.mul(8));
    const model = select(which.lessThan(Set.SHOE), select(which.lessThan(Set.HAIR), select(which.equal(Set.TOP), l0.x, l0.y), select(which.equal(Set.HAIR), l0.z, l0.w)),
      select(which.lessThan(Set.HAND_L), select(which.equal(Set.SHOE), l1.x, l1.y), select(which.lessThan(Set.BOTTOM), select(which.equal(Set.HAND_L), left, right), select(which.equal(Set.BOTTOM), l9.x, l9.y))));
    const first = int(at.x.add(0.5)).add(int(model.add(0.5)).mul(int(at.y.add(0.5)))).toVar(), tx = first.mod(TEX_W), ty = first.div(TEX_W);
    const shape = (k: number) => textureLoad(T.shapes, ivec2(tx.add(k), ty), int(0));
    const s0 = shape(0).toVar(), s1 = shape(1).toVar(), s2 = shape(2).toVar(), s3 = shape(3).toVar();
    const p = s0.xyz.add(s2.xyz.mul(l1.z)).toVar(), n = s1.xyz.toVar(), y0 = s0.y.toVar(), ease = look(T, 8, row).x.toVar(), loose = floor(s3.x).div(1000).toVar();
    // hair lies flat under a hat
    If(isV(Part.HAIR).and(l0.w.greaterThan(0.5)), () => { p.assign(p.sub(vec3(0, 1.63, -0.012)).mul(mix(float(1), float(0.82), smoothstep(1.585, 1.63, p.y))).add(vec3(0, 1.63, -0.012))); });
    // whatever is worn below keeps inside what hangs over it, and trousers go into boots
    If(isV(Part.PANTS).or(isV(Part.SKIRT)).or(isV(Part.LEG)), () => {
      const open = step(9.5, look(T, 11, row).w).toVar();
      p.subAssign(vec3(n.x.mul(step(0.002, abs(p.x))), n.yz).mul(smoothstep(lH.x.sub(0.035), lH.x.sub(0.004), y0).mul(step(lH.x, 0.8).mul(0.008).add(0.016)).mul(mix(float(1), float(0.3), open))));
      const axis = vec2(p.x.sign().mul(HIP_X), -0.004).toVar();
      If(isV(Part.SKIRT), () => { p.xz.mulAssign(oneMinus(smoothstep(lH.x.sub(0.01), lH.x.add(0.05), y0).mul(0.07))); });
      If(isV(Part.LEG), () => { const end = fract(look(T, 11, row).z).mul(2); p.xz.assign(mix(p.xz, axis, smoothstep(end.min(lH.x), end.min(lH.x).add(0.07), y0).mul(0.45))); });
      If(isV(Part.PANTS).and(lH.x.lessThan(0.8)).and(open.lessThan(0.5)), () => { p.xz.assign(mix(p.xz, axis, smoothstep(lH.x.sub(0.13), lH.x.add(0.05), y0).mul(0.34))); });
      If(isV(Part.PANTS).and(l16.x.greaterThan(0.1)), () => { p.xz.assign(mix(p.xz, axis, smoothstep(l16.x.add(0.03), l16.x.sub(0.03), p.y).mul(0.5))); });
    });
    // a bare waist goes into whatever begins there
    If(isV(Part.TOP).and(look(T, 5, row).x.equal(Cut.SWIM)), () => { p.xz.mulAssign(oneMinus(smoothstep(1.018, 0.985, y0).mul(0.08))); });
    // and a shirt inside a cloak
    If(isV(Part.TOP).and(l9.y.greaterThan(0.5)), () => { const lay = look(T, 14, row).w; p.xz.mulAssign(oneMinus(smoothstep(1.40, 1.15, y0).mul(select(abs(lay.sub(0.3)).lessThan(0.05), float(0.26), select(abs(lay.sub(0.4)).lessThan(0.05), float(0.07), float(0)))))); });
    // a strap or a shawl lies on whatever is worn under it; a hood that is up is not also down
    If(isV(Part.STRAP).or(isV(Part.BAG)).or(isV(Part.DRAPE)), () => { p.xz.addAssign(normalize(p.xz).mul(ease.sub(0.013).max(0).mul(step(1.05, p.y)))); });
    If(isV(Part.VEIL), () => { p.xz.addAssign(normalize(p.xz).mul(ease.sub(0.010).max(0).mul(smoothstep(1.54, 1.46, p.y)))); });
    If(isV(Part.COLLAR).and(l16.z.greaterThan(0.5)), () => { p.assign(vec3(0, 1.45, -0.01)); });
    if (level) p.addAssign(n.mul(level === 1 ? 0.0025 : 0.006));
    If(isV(Part.HEAD).or(isV(Part.EAR)).or(isV(Part.HAIR)).or(isV(Part.HAT)).or(isV(Part.VEIL).and(p.y.greaterThan(1.52))), () => { p.assign(p.sub(vec3(0, 1.52, -0.012)).mul(l1.w).add(vec3(0, 1.52, -0.012))); });
    const code = int(s1.w.add(0.5)).toVar(), wb = s2.w.toVar(), wc = fract(s3.x).toVar(), wa = oneMinus(wb.add(wc)).toVar(), b1 = code.div(32).mod(32).toVar(), b2 = code.div(1024).toVar();
    const a = boneAt(T, code.mod(32), B, C), out = qrot(a.q, p).add(a.t).mul(wa).toVar(), no = qrot(a.q, n).mul(wa).toVar(), up = qrot(a.q, vec3(0, 1, 0)).mul(wa).toVar();
    // straight out from the leg, or from both side by side
    const from = isV(Part.PANTS).select(p.x.sign().mul(HIP_X), p.x.clamp(-HIP_X, HIP_X)), ray = vec3(p.x.sub(from), 0, p.z), rad = ray.div(length(ray).max(0.001)).toVar(), away = qrot(a.q, rad).mul(wa).toVar();
    const more = (b: N, w: N) => If(w.greaterThan(0.002), () => {
      const g = boneAt(T, b, B, C);
      out.addAssign(qrot(g.q, p).add(g.t).mul(w)); no.addAssign(qrot(g.q, n).mul(w)); up.addAssign(qrot(g.q, vec3(0, 1, 0)).mul(w)); away.addAssign(qrot(g.q, rad).mul(w));
    });
    // cloth over the knees goes with the shins from there down
    const shin = isV(Part.TOP).or(isV(Part.SKIRT)).or(isV(Part.DRAPE)).select(smoothstep(0.60, 0.40, y0), 0).mul(select(b1.equal(BONE.THIGH_L), 1, 0)).toVar();
    more(b1, wb.mul(oneMinus(shin)));
    more(b2, wc.mul(oneMinus(shin)));
    If(shin.greaterThan(0.01), () => { more(b1.add(1), wb.mul(shin)); more(b2.add(1), wc.mul(shin)); });
    // and falls: where a leg lies down, what stood off it comes to rest on it, and hangs at its sides
    If(loose.greaterThan(0.001), () => {
      const lie = smoothstep(0.92, 0.35, normalize(up).y).mul(loose).toVar(), nn = away;
      // below a bent knee it hangs from the knee, and no longer from the hips
      If(shin.greaterThan(0.3).and(loose.greaterThan(0.03)), () => { const lap = smoothstep(0.90, 0.40, qrot(boneAt(T, b1, B, C).q, vec3(0, 1, 0)).y); lie.assign(max(lie, lap.mul(loose).mul(0.62))); });
      out.subAssign(nn.mul(lie)); out.y.subAssign(lie.mul(oneMinus(abs(nn.y)).mul(0.55)));
    });
    out.y.assign(max(out.y, float(0.010)).toVar());
    const cs = cos(A.w), sn = sin(A.w), turn = (v: N) => vec3(v.x.mul(cs).add(v.z.mul(sn)), v.y, v.z.mul(cs).sub(v.x.mul(sn)));
    vP.assign(vec4(s0.xyz, s0.w));
    vU.assign(vec4(s3.yzw, at.w));
    vN.assign(turn(normalize(no)));
    vA.assign(turn(up));
    vW.assign(C.x);
    return turn(out).mul(B.w).add(A.xyz);
  })();

  // what the painting leaves for the light
  const row = int(vW.add(0.5)), l = (k: number) => look(T, k, row);
  const part = floor(vU.w.add(0.5)), q = vP.xyz, ao = vP.w, is = (k: number) => part.equal(k);
  const rough = property('float', 'oR'), slope = property('vec2', 'oS'), worn = property('vec3', 'oC');

  mat.colorNode = Fn(() => {
    const lC = l(2).toVar(), lE = l(4).toVar(), lF = l(5).toVar(), lG = l(6).toVar(), lH = l(7).toVar(), foot = floor(l(11).z).toVar();
    const facing = dot(normalize(vN), normalize(cameraPosition.sub(positionWorld))).clamp(0, 1).toVar();
    const c = vec3(0.5).toVar(), ax = abs(q.x).toVar(), y = q.y.toVar(), w = max(fwidth(y), 0.00035).toVar(), seed = lF.w, bared = float(0).toVar();
    const front = smoothstep(0.02, 0.06, q.z).toVar();
    const edge = (d: N, soft: N | number = 0) => smoothstep(w.add(soft), w.negate().sub(soft), d); // 1 where d < 0
    const line = (d: N, half: number) => smoothstep(w.mul(1.2).add(half), float(half).sub(w.mul(0.2)).max(0), abs(d)).mul(clamp(float(half * 2.5).div(w), 0.15, 1));
    const fine = near ? smoothstep(0.0035, 0.0012, w).toVar() : float(0);
    rough.assign(0.86);
    slope.assign(vec2(0));
    const uv = vU.xy, fuzz = near ? texture(noiseTexture(), uv.mul(9.5).add(seed)).b.toVar() : float(0.5);

    // skin is less yellow than a picture of it
    const tone = unpack(lC.x), flesh = mix(vec3(dot(tone, vec3(0.3, 0.6, 0.1))), tone, 1.06).max(0.005).mul(0.94).toVar();

    const K: Paint = { l, unpack, c, flesh, rough, slope, uv, q, ax, y, w, front, seed, fuzz, fine, near, facing, is, edge, line, bared };
    If(is(Part.TOP).or(is(Part.SLEEVE)).or(is(Part.COLLAR)), () => { paintTop(K); })
      .ElseIf(is(Part.PANTS).or(is(Part.SKIRT)), () => { paintBottom(K);
    }).ElseIf(is(Part.LEG).or(is(Part.ARM)).or(is(Part.HAND)), () => {
      c.assign(flesh);
      rough.assign(0.62);
      If(is(Part.LEG), () => {
        c.mulAssign(vec3(1.0, 0.98, 0.97).mul(oneMinus(smoothstep(0.03, 0.0, abs(y.sub(0.50))).mul(smoothstep(0.0, 0.04, q.z)).mul(0.10))));
        // socks, in shoes that hide the foot
        c.assign(mix(c, unpack(lE.w), step(y, mix(float(0.165), float(0.118), lG.w)).mul(foot.lessThan(ShoePaint.FLAT).or(foot.greaterThan(ShoePaint.SLIPPER)).select(1, 0))));
        If(lE.z.greaterThan(-0.5), () => { c.assign(mix(unpack(lE.z), unpack(lC.x), facing.pow(2).mul(0.16))); });
      }).ElseIf(is(Part.HAND), () => {
        // knuckles and finger ends are a little redder, the gaps between fingers dark
        c.mulAssign(mix(vec3(1), vec3(1.06, 0.88, 0.84), step(0.09, uv.x).mul(smoothstep(0.7, 1.0, uv.y)).mul(0.6).add(0.15)));
        const glove = l(15).w; If(glove.greaterThan(-0.5), () => { c.assign(unpack(glove)); rough.assign(0.7); });
      });
    }).ElseIf(is(Part.HEAD).or(is(Part.EAR)), () => {
      const skin = flesh.toVar(), hair = unpack(lC.y).mul(0.75).toVar();
      c.assign(skin);
      rough.assign(0.60);
      If(is(Part.EAR), () => { c.mulAssign(vec3(1.05, 0.86, 0.82)); }).Else(() => {
        const fx = abs(uv.x).toVar(), fy = uv.y.toVar(), ahead = smoothstep(0.035, 0.055, q.z).toVar(), side = step(0, uv.x);
        // blood under the skin: cheeks, nose, chin
        const blush = smoothstep(0.024, 0.0, length(vec2(fx.sub(0.041), fy.sub(1.600).mul(1.2)))).add(smoothstep(0.016, 0.0, length(vec2(fx, fy.sub(1.590)))).mul(0.8)).mul(ahead);
        c.mulAssign(mix(vec3(1), vec3(1.06, 0.88, 0.86), blush.mul(0.5)));
        c.mulAssign(near ? fuzz.sub(0.5).mul(0.14).add(1) : 1);
        // beard, over the jaw and round the mouth
        const jaw = smoothstep(1.592, 1.572, fy.sub(smoothstep(0.03, 0.066, fx).mul(0.030))).mul(smoothstep(-0.030, -0.006, q.z)).mul(smoothstep(1.500, 1.518, fy)), upper = smoothstep(1.5745, 1.571, fy), lips = max(fx.sub(0.0245), abs(fy.sub(1.5555)).sub(0.0085));
        const chin = jaw.mul(max(upper, smoothstep(0.026, 0.036, fx))).mul(smoothstep(-0.001, 0.002, lips));
        const grain = near ? texture(noiseTexture(), vec2(uv.x.mul(60), fy.mul(24))).b.mul(0.7).add(0.55).clamp(0, 1) : float(0.8);
        c.assign(mix(c, mix(skin.mul(vec3(0.62, 0.60, 0.62)), hair, lG.x.sub(1).clamp(0, 1)), chin.mul(select(lG.x.greaterThan(1.5), grain.mul(0.95), select(lG.x.greaterThan(0.5), float(0.55), oneMinus(lG.w).mul(0.10))))));
        // hair cut to the scalp, and the roots of longer hair
        const root = near ? texture(noiseTexture(), vec2(uv.x.mul(26).add(q.z.mul(26)), fy.mul(9))).b.sub(0.5).mul(0.012) : float(0);
        c.assign(mix(c, hair, smoothstep(-0.005, 0.007, vU.z.add(root)).mul(lH.z)));

        // brows
        const bx = fx.sub(0.030), by = fy.sub(1.6535).sub(cos(bx.mul(62)).mul(0.0042).sub(0.0022)).add(bx.mul(0.05)), thick = mix(float(0.0036), float(0.0022), smoothstep(0.0, 0.017, bx)).mul(mix(float(1.1), float(0.72), lG.w));
        const strands = near ? texture(noiseTexture(), vec2(fx.mul(75).add(fy.mul(40)), fy.mul(30))).b.mul(1.1).add(0.35).clamp(0, 1) : float(1);
        const brow = smoothstep(thick.add(0.0012), thick.sub(0.0010), abs(by)).mul(smoothstep(0.0205, 0.0155, abs(bx))).mul(ahead);
        c.assign(mix(c, hair.mul(0.8), brow.mul(strands).mul(mix(float(0.85), float(0.55), step(0.5, lG.z)))));

        // eyes, under a lid that comes a little way over the iris, and closes now and then
        const blink = smoothstep(0.985, 0.992, fract(T.clock.mul(0.21).add(seed.mul(0.37)))).mul(smoothstep(1.0, 0.994, fract(T.clock.mul(0.21).add(seed.mul(0.37)))));
        const ex = fx.sub(0.0317), ey = fy.sub(1.6322).sub(ex.mul(0.075)), r = ex.div(0.0148), bow = oneMinus(r.mul(r)).max(0), up = bow.pow(0.8).mul(0.0052).mul(oneMinus(blink.mul(1.5))), low = bow.mul(-0.0040);
        const we = max(w, 0.0004), open = smoothstep(we.negate(), we.mul(0.5), up.sub(ey)).mul(smoothstep(we.negate(), we.mul(0.5), ey.sub(low))).mul(step(0.02, bow)).mul(ahead).toVar();
        const gaze = side.mul(2).sub(1).mul(0.0008), iris = length(vec2(ex.add(gaze), ey.sub(0.0004)));
        const white = vec3(0.48, 0.43, 0.40).mul(mix(float(0.42), float(1), smoothstep(0.0, 0.0042, up.sub(ey)))).mul(mix(float(0.75), float(1), smoothstep(1.0, 0.5, abs(r))));
        const irisCol = select(lH.w.greaterThan(0.5).or(fract(seed.mul(7.3)).lessThan(0.55)), vec3(0.055, 0.026, 0.012), mix(vec3(0.09, 0.13, 0.16), vec3(0.10, 0.11, 0.05), fract(seed.mul(3.1))));
        const eye = mix(white, irisCol.mul(smoothstep(0.0062, 0.002, iris).mul(0.8).add(0.35)), smoothstep(we.add(0.0056), float(0.0056).sub(we), iris)).toVar();
        eye.assign(mix(eye, vec3(0.006), smoothstep(we.add(0.0023), float(0.0023).sub(we.mul(0.5)), iris)));
        // lids: lashes above, a wet pink edge below, and the crease over them
        const lash = smoothstep(we.mul(1.3).add(0.0011), 0.0002, abs(ey.sub(up).sub(0.0004))).mul(smoothstep(0.0, 0.10, bow)).mul(ahead), crease = smoothstep(we.add(0.0011), 0.0, abs(ey.sub(bow.pow(0.6).mul(0.0086)).add(0.0006))).mul(smoothstep(1.15, 0.8, abs(r))).mul(ahead);
        c.mulAssign(oneMinus(crease.mul(0.30)));
        c.mulAssign(mix(vec3(1), vec3(0.88, 0.78, 0.76), smoothstep(0.019, 0.010, length(vec2(ex, ey.add(0.004).mul(1.5)))).mul(ahead).mul(0.6)));
        c.assign(mix(c, eye, open));
        rough.assign(mix(rough, float(0.12), open));
        c.assign(mix(c, vec3(0.012, 0.009, 0.008), lash.mul(mix(float(0.62), float(0.92), lG.w))));
        c.mulAssign(oneMinus(smoothstep(we.add(0.0008), 0.0, abs(ey.sub(low))).mul(smoothstep(0.0, 0.2, bow)).mul(ahead).mul(0.28)));

        // mouth
        const mw = float(0.0250), mx = fx.div(mw), taper = oneMinus(mx.mul(mx)).max(0), my = fy.sub(1.5560).add(mx.mul(mx).mul(0.0010)), upL = taper.pow(0.75).mul(0.0068).sub(smoothstep(0.0045, 0.0, fx).mul(0.0012)), loL = taper.pow(0.6).mul(-0.0088);
        const mouth = smoothstep(we.negate().sub(0.0007), 0.0006, upL.sub(my)).mul(smoothstep(we.negate().sub(0.0010), 0.0008, my.sub(loL))).mul(step(0.01, taper)).mul(ahead);
        const lipCol = c.mul(mix(vec3(0.84, 0.70, 0.70), vec3(0.80, 0.56, 0.58), lG.w));
        c.assign(mix(c, lipCol, mouth.mul(0.85)));
        c.mulAssign(oneMinus(smoothstep(we.add(0.0009), 0.0, abs(my)).mul(smoothstep(0.0, 0.12, taper)).mul(ahead).mul(0.62)));
        rough.assign(mix(rough, float(0.38), mouth));
        // nostrils
        c.mulAssign(oneMinus(smoothstep(0.0036, 0.0014, length(vec2(fx.sub(0.0075).mul(0.75), fy.sub(1.5790).mul(1.5)))).mul(ahead).mul(0.62)));
        // years
        if (near) c.mulAssign(oneMinus(smoothstep(0.0011, 0.0, abs(fract(fy.mul(120).add(sin(fx.mul(90)).mul(0.12))).sub(0.5).div(120))).mul(smoothstep(1.668, 1.674, fy)).mul(smoothstep(1.70, 1.69, fy)).mul(smoothstep(0.045, 0.02, fx)).mul(lG.z).mul(0.16)));

        // glasses: a frame and arms; dark lenses for the sun
        If(lG.y.greaterThan(0.5), () => {
          const gx = fx.sub(0.0325), gy = fy.sub(1.6315), box = length(max(vec2(abs(gx).sub(0.0165), abs(gy).sub(0.0115)), 0)).sub(0.006).add(min(max(abs(gx).sub(0.0165), abs(gy).sub(0.0115)), 0));
          const frame = smoothstep(we.add(0.0011), 0.0004, abs(box)).mul(ahead), arm = smoothstep(we.add(0.0014), 0.0006, abs(fy.sub(1.636))).mul(smoothstep(0.052, 0.058, fx)).mul(smoothstep(-0.022, -0.012, q.z)), bridge = smoothstep(we.add(0.0011), 0.0004, abs(fy.sub(1.6365))).mul(smoothstep(0.011, 0.009, fx)).mul(ahead);
          const lens = smoothstep(we, 0, box).mul(ahead);
          c.assign(mix(c, select(lG.y.greaterThan(1.5), vec3(0.012), c.mul(0.93).add(0.012)), lens));
          rough.assign(mix(rough, float(0.10), lens.mul(lG.y.greaterThan(1.5).select(1, 0.35))));
          c.assign(mix(c, vec3(0.025, 0.02, 0.018), max(frame, max(arm, bridge))));
        });
      });
    }).ElseIf(is(Part.HAIR), () => {
      c.assign(unpack(lC.y));
      rough.assign(0.72);
      if (near) {
        const s = texture(noiseTexture(), vec2(uv.x.mul(13), uv.y.mul(0.9).add(seed))).b, t = texture(noiseTexture(), vec2(uv.x.mul(4.1), uv.y.mul(1.7).add(seed))).r;
        c.mulAssign(s.mul(1.3).add(0.30).mul(t.mul(0.6).add(0.70)));
        slope.assign(vec2(s.sub(0.5).mul(1.7), t.sub(0.5).mul(0.5)));
        If(l(8).y.greaterThan(0.5), () => {
          // curls: laid from above on top of the head and round it below, so that they are the same size everywhere
          const over = smoothstep(1.70, 1.765, q.y), curl = (d: number) => mix(texture(noiseTexture(), vec2(uv.x.mul(9), q.y.mul(9)).add(seed).add(d)), texture(noiseTexture(), q.xz.mul(9).add(seed).add(d)), over), k = curl(0).toVar();
          c.assign(unpack(lC.y).mul(k.g.mul(1.7).add(0.15)));
          slope.assign(curl(0.004).rg.sub(k.rg).mul(9).add(k.bg.sub(0.5).mul(1.2)));
        });
      }
    }).ElseIf(is(Part.HAT).or(is(Part.VEIL)), () => { paintHat(K); })
      .ElseIf(is(Part.SHOE), () => { paintShoe(K); })
      .ElseIf(is(Part.DRAPE), () => { paintDrape(K); })
      .ElseIf(is(Part.PHONE), () => { c.assign(vec3(0.012)); rough.assign(0.18); })
      .Else(() => { paintBag(K); });

    // cloth creases: finer than the mesh, and the light and dark they make
    const cloth_ = part.lessThan(Part.LEG - 0.5).or(is(Part.HAT)).or(is(Part.BAG)).or(part.greaterThan(Part.STRAP + 0.5)).select(1, 0).mul(select(is(Part.PANTS).and(lF.y.equal(Low.TIGHT)), float(0.35), float(1))).mul(oneMinus(bared)).toVar();
    if (near) {
      const amt = vU.z.mul(cloth_), a = texture(clothTexture(), uv.mul(1.9).add(vec2(seed.mul(0.37), seed.mul(0.61)))), b = texture(clothTexture(), vec2(uv.x.mul(4.75), uv.y.mul(4.1)).add(seed.mul(0.23)));
      slope.addAssign(a.rg.sub(0.502).mul(1.5).add(b.rg.sub(0.502).mul(0.55)).mul(amt));
      // what hangs far falls in long folds: the same creases stood on end and drawn out
      const lay = l(14).w, hang = is(Part.TOP).select(smoothstep(0.72, 0.42, lH.x).mul(smoothstep(1.22, 0.75, y)), is(Part.SKIRT).select(smoothstep(0.98, 0.70, y).mul(0.8), is(Part.DRAPE).and(lay.greaterThan(0.2)).and(lay.lessThan(0.5)).select(smoothstep(1.46, 1.15, y), 0))).mul(cloth_).toVar();
      If(hang.greaterThan(0.01), () => {
        const f = texture(clothTexture(), vec2(y.mul(0.42).add(seed.mul(0.31)), uv.x.mul(1.9))), g = texture(clothTexture(), vec2(y.mul(0.55).add(seed.mul(0.47)), uv.x.mul(4.75)));
        slope.addAssign(vec2(f.g.sub(0.502).mul(3.2).add(g.g.sub(0.502).mul(1.2)), f.r.sub(0.502).mul(0.5)).mul(hang));
        c.mulAssign(mix(float(1), f.b.mul(1.5).add(0.06).clamp(0.55, 1.10), hang.mul(0.8)));
      });
      slope.addAssign(vec2(fuzz.sub(0.5), 0).mul(cloth_).mul(0.10));
      c.mulAssign(mix(float(1), a.b.mul(1.1).add(0.31).min(1.12), amt.min(1).mul(0.75)));
      // wool and cotton are never one flat colour
      c.mulAssign(mix(float(1), fuzz.mul(0.5).add(0.75), cloth_.mul(select(lF.y.equal(Low.JEANS).and(is(Part.PANTS)), float(0.8), float(0.24)))));
    }
    const grazing = oneMinus(facing);
    c.mulAssign(grazing.pow(3).mul(0.30).mul(cloth_).add(1));
    worn.assign(c.mul(ao.mul(0.45).add(0.55)));
    return worn;
  })();
  mat.normalNode = Fn(() => {
    const n = normalize(vN).toVar();
    if (near) {
      const t = normalize(cross(vA, n).add(vec3(1e-5, 0, 0))), b = cross(n, t);
      n.assign(normalize(n.sub(t.mul(slope.x)).sub(b.mul(slope.y))));
    }
    return transformNormalToView(n);
  })();
  // under an open jacket there is a shirt as far as the belt, and nothing behind the gap of a waistcoat; hair ends in strands, not in an edge
  mat.maskNode = Fn(() => {
    const gone = vU.x.greaterThan(0.9).and(part.equal(Part.DRAPE).or(part.equal(Part.VEIL)).or(part.equal(Part.TOP).and(vU.x.lessThan(19.4)).and(q.y.lessThan(0.945).or(vU.x.greaterThan(10.6))))).toVar();
    const kind = l(7).y, slit = part.equal(Part.TOP).and(kind.greaterThan(3.5)).and(abs(q.x).greaterThan(0.08)).and(abs(q.z.add(0.004)).lessThan(select(kind.greaterThan(4.5), smoothstep(1.03, 0.25, q.y).mul(0.055), smoothstep(0.80, 0.50, q.y).mul(0.022))));
    gone.assign(gone.or(slit));
    return near ? gone.not().and(part.notEqual(Part.HAIR).or(texture(noiseTexture(), vec2(vU.x.mul(27), vU.y.mul(1.6))).b.mul(1.5).sub(0.25).greaterThan(vU.z.mul(1.1).sub(0.25)))) : gone.not();
  })();
  mat.roughnessNode = rough;
  mat.aoNode = ao;
  mat.emissiveNode = worn.mul(lampLight(positionWorld, q.y)).mul(ao);
  return mat;
}

/** The soft dark under each shoe: where the feet are comes from the same pose the body stands in. */
export function contactMaterial(T: Tables): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const vG = varyingProperty('vec2', 'cG') as N, vL = varyingProperty('vec4', 'cL') as N, vR = varyingProperty('vec4', 'cR') as N;
  m.positionNode = Fn(() => {
    const A = pa(), B = pb().toVar(), C = pc().toVar(), g = attribute('position', 'vec3').xz.mul(0.95), cs = cos(A.w), sn = sin(A.w);
    vG.assign(g);
    for (const [v, bone, x] of [[vL, 9, 0.09], [vR, 13, -0.09]] as [N, number, number][]) {
      const f = boneAt(T, int(bone), B, C), heel = qrot(f.q, vec3(x, 0, -0.06)).add(f.t), toe = qrot(f.q, vec3(x, 0, 0.11)).add(f.t);
      v.assign(vec4(heel.x.add(toe.x).mul(0.5), heel.z.add(toe.z).mul(0.5), heel.y.max(0), toe.y.max(0)));
    }
    const p = vec3(g.x.mul(cs).add(g.y.mul(sn)), 0.012, g.y.mul(cs).sub(g.x.mul(sn))).mul(B.w).add(A.xyz);
    return p;
  })();
  m.colorNode = Fn(() => {
    const one = (v: N) => {
      const d = vG.sub(v.xy), lift = mix(v.z, v.w, smoothstep(-0.1, 0.1, d.y));
      return smoothstep(1.0, 0.0, length(d.div(vec2(lift.mul(0.6).add(0.085), lift.mul(0.6).add(0.185))))).mul(oneMinus(smoothstep(0.0, 0.16, lift)));
    };
    const whole = smoothstep(1, 0, length(vG.div(vec2(0.36, 0.42)))).mul(0.22);
    return vec4(vec3(0), max(one(vL), one(vR)).mul(0.62).max(whole).mul(0.9));
  })();
  m.polygonOffset = true;
  m.polygonOffsetFactor = -2;
  m.polygonOffsetUnits = -2;
  return m;
}
