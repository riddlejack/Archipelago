// The one shader every car wears: it reads the painted sheet from the side, the ends and above, and traces what can be
// seen through the glass.
//
// The traced cabin (seats, wheel, driver) is adapted from js/cars.js of slop-newyork
// (https://github.com/mrdoob/slop-newyork), MIT License, Copyright (c) 2026 Mr.doob.
import * as THREE from 'three/webgpu';
import {
  positionWorld,
  Fn, If, abs, attribute, cameraPosition, clamp, cos, dot, float, floor, fract, length, max, min, mix, normalize, oneMinus, property, reflect, select, sin, smoothstep, sqrt, step,
  texture, transformNormalToView, uniform, varying, vec2, vec3, vec4, renderGroup,
} from './nodes';
import { solid } from './casters';
import { PART, type Level, type Shape } from './cars-body';
import { SHEET, TRIM_SHEET, wheelsFor, type PlateStyle, type Region } from './cars-paint';
import type { Sheet } from './cars-sheet';
import { noiseTexture } from './noise';
import type { Sky } from './sky';
import { lampLight } from './lamplight';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What the materials of one Cars share. `unit` is the light that comes out as white on screen. */
export interface Shared { sky: Sky; unit: N; trim: THREE.DataTexture; plate: PlateStyle; rhd: boolean }
export const shared = (sky: Sky, trim: THREE.DataTexture, plate: PlateStyle, rhd: boolean): Shared => ({ sky, unit: uniform(4).setGroup(renderGroup), trim, plate, rhd });

/** Turns a vector of the car's own frame into the world's: nose up by `pitch`, then round to `yaw`. */
export function toWorld(v: N, yaw: N, pitch: N): N {
  const cp = cos(pitch), sp = sin(pitch), cy = cos(yaw), sy = sin(yaw), y = v.y.mul(cp).add(v.z.mul(sp)), z = v.z.mul(cp).sub(v.y.mul(sp));
  return vec3(v.x.mul(cy).add(z.mul(sy)), y, z.mul(cy).sub(v.x.mul(sy)));
}
export function toCar(v: N, yaw: N, pitch: N): N {
  const cp = cos(pitch), sp = sin(pitch), cy = cos(yaw), sy = sin(yaw), x = v.x.mul(cy).sub(v.z.mul(sy)), z = v.x.mul(sy).add(v.z.mul(cy));
  return vec3(x, v.y.mul(cp).sub(z.mul(sp)), v.y.mul(sp).add(z.mul(cp)));
}

const u1 = (v: number): N => uniform(v);
const u4 = (a: number, b: number, c: number, d: number): N => uniform(new THREE.Vector4(a, b, c, d));

/** Where a point of a region falls on the sheet, kept half a texel inside it. */
function placed(r: Region): (a: N, b: N) => N {
  const sx = r.w / (r.a1 - r.a0) / SHEET.w, sy = -r.h / (r.b1 - r.b0) / SHEET.h;
  const k = u4(sx, sy, r.x / SHEET.w - r.a0 * sx, r.y / SHEET.h - r.b1 * sy), lim = u4((r.x + 2) / SHEET.w, (r.y + 2) / SHEET.h, (r.x + r.w - 2) / SHEET.w, (r.y + r.h - 2) / SHEET.h);
  return (a, b) => clamp(vec2(a, b).mul(k.xy).add(k.zw), lim.xy, lim.zw);
}

const pick = (list: number[], t: N): N => {
  const c = (h: number) => { const q = new THREE.Color(h); return vec3(q.r, q.g, q.b); };
  let v = c(list[0]);
  for (let i = 1; i < list.length; i++) v = mix(v, c(list[i]), step(i, t.mul(list.length)));
  return v;
};
const TRIMS = [0x19191b, 0x2c2c2e, 0x7c6f5c, 0x38383a], SKINS = [0xb98a70, 0x80584a, 0xcfa890, 0x553a30, 0x9c705a], CLOTHES = [0x1a1c22, 0x4a5060, 0x2a3a5a, 0x8a8478, 0x5a2a2a];

/** What a ray that enters the glass at o along d meets: rgb, and how much of it is the far side's daylight. */
function cabin(sh: Shape, sheet: Sheet, side: (a: N, b: N) => N, o: N, d: N, hash: N, driver: N, rhd: boolean): N {
  const s = sh.spec, c = s.cabin, bus = s.bus;
  const beltF = c ? sh.belt(c.cowl) : { x: 1.22, y: bus!.glass[0] }, beltR = c ? sh.belt(s.cargo ? c.cowl : c.deck) : beltF, mid = c ? sh.cabin((c.roofFront + c.roofRear) / 2) : null;
  const belt = u1((beltF.y + beltR.y) / 2), xi = u1(Math.min(beltF.x, beltR.x) - 0.07), floorY = u1(bus ? 0.36 : sh.body(0, false).sill + 0.12), roofY = u1(mid ? mid.railY + mid.h - 0.07 : 2.7);
  const zFront = u1(c ? c.cowl : s.zFront - 0.4), zBack = u1(s.bulkhead ?? (c ? c.deck : s.zRear + 0.4)), deckY = u1(s.bulkhead !== undefined ? 9 : beltR.y + 0.02);
  const dashTop = belt.add(0.05), dashRear = u1(bus ? s.zFront - 0.9 : s.seats[0] + 0.8), hand = rhd ? -1 : 1;
  const far = float(1e4), sgn = step(0, d).mul(2).sub(1), inv = vec3(1).div(d.add(sgn.mul(1e-5)));
  const ahead = (t: N) => select(t.greaterThan(0), t, far);
  return Fn(() => {
    // the box: far side, floor or ceiling, front or back
    const tSide = ahead(sgn.x.mul(xi).sub(o.x).mul(inv.x)).toVar(), tUp = ahead(select(d.y.greaterThan(0), roofY, floorY).sub(o.y).mul(inv.y)).toVar(), tEnd = ahead(select(d.z.greaterThan(0), zFront, zBack).sub(o.z).mul(inv.z)).toVar();
    const best = min(tSide, min(tUp, tEnd)).toVar(), h = o.add(d.mul(best)).toVar();
    const isSide = step(tSide, min(tUp, tEnd)), isUp = step(tUp, min(tSide, tEnd)).mul(oneMinus(isSide));
    // the far windows are the near ones: ask the sheet
    const pane = texture(sheet.texture, side(h.z, h.y)).level(1);
    const open = mix(mix(select(d.z.greaterThan(0), step(dashTop, h.y), step(deckY, h.y)), float(0), isUp), smoothstep(0.3, 0.6, pane.b.sub(max(pane.r, pane.g))), isSide).toVar();
    const outside = mix(vec3(0.10, 0.10, 0.095), vec3(0.34, 0.37, 0.41), smoothstep(-0.05, 0.22, d.y));
    const trim = pick(TRIMS, hash).toVar(), pale = step(0.5, hash).mul(step(hash, 0.75)).mul(0.5).add(0.5);
    const shell = mix(mix(trim.mul(0.5).add(0.012), vec3(0.28, 0.27, 0.25).mul(pale), step(0, d.y).mul(isUp)), vec3(0.015), step(d.y, 0).mul(isUp));
    const col = mix(shell.mul(0.42), outside, open).toVar();
    const hit = (t: N, v: N) => {
      const near = step(t, best);
      best.assign(mix(best, t, near));
      col.assign(mix(col, v.mul(0.42), near));
      open.assign(open.mul(oneMinus(near)));
    };
    const tTop = ahead(dashTop.sub(o.y).mul(inv.y));
    hit(select(o.z.add(d.z.mul(tTop)).greaterThan(dashRear).and(d.y.lessThan(0)), tTop, far), vec3(0.018));
    const seatX = xi.mul(0.5);
    for (let row = 0; row < 3; row++) {
      const zs = u1(s.seats[row] ?? -99), t = ahead(zs.sub(o.z).mul(inv.z)), q = o.add(d.mul(t)), ax = abs(q.x), rise = row ? 0.08 : 0.12;
      const back = step(ax, xi.sub(0.03)).mul(step(row && !bus ? -1 : bus ? 0.35 : 0.1, ax)).mul(step(floorY.add(0.12), q.y)).mul(step(q.y, belt.add(rise)));
      const rest = step(abs(ax.sub(row ? xi.mul(0.58) : seatX)), row ? 0.1 : 0.115).mul(step(belt.add(rise + 0.04), q.y)).mul(step(q.y, belt.add(rise + 0.2)));
      hit(select(max(back, rest).greaterThan(0.5), t, far), trim.mul(mix(float(1), float(0.8), rest)));
    }
    const z0 = u1(s.seats[0]);
    {
      const at = vec3(seatX.mul(hand), belt, z0.add(0.62)), nW = vec3(0, 0.45, -0.893), den = dot(d, nW), t = ahead(dot(at.sub(o), nW).div(select(abs(den).greaterThan(1e-4), den, float(1e-4)))).toVar();
      const q = o.add(d.mul(t)).sub(at), r = length(q), on = step(abs(r.sub(0.17)), 0.016).add(step(r, 0.055)).add(step(abs(q.y), 0.014).mul(step(r, 0.17)));
      hit(select(on.greaterThan(0.5), t, far), vec3(0.012));
    }
    const ball = (at: N, r: N) => {
      const oc = o.sub(at).div(r), dd = d.div(r), a = dot(dd, dd), b = dot(oc, dd), q = b.mul(b).sub(a.mul(dot(oc, oc).sub(1)));
      return select(q.greaterThan(0), ahead(b.negate().sub(sqrt(max(q, 0))).div(a)), far);
    };
    // someone at the wheel, and now and then somebody beside them, when the car is running
    for (const [i, x] of [hand, -hand].entries()) If(driver.mul(i ? step(0.62, fract(hash.mul(7.31))) : 1).greaterThan(0.5), () => {
      const who = fract(hash.mul(11.7 + i * 5.3)), head = vec3(seatX.mul(x), belt.add(0.27), z0.add(0.18)), tH = ball(head, vec3(0.078, 0.115, 0.095));
      const hair = max(step(head.y.add(0.045), o.y.add(d.y.mul(tH))), step(o.z.add(d.z.mul(tH)), head.z.sub(0.03)));
      // eyes, brows and a mouth, no more than one makes out through the glass; the roof keeps the light off the brow
      const f = o.add(d.mul(tH)).sub(head).div(vec3(0.078, 0.115, 0.095)).toVar(), fx = abs(f.x);
      const eyes = step(abs(fx.sub(0.40)), 0.17).mul(step(abs(f.y.sub(0.10)), 0.065)), brow = step(abs(fx.sub(0.42)), 0.24).mul(step(abs(f.y.sub(0.27)), 0.045)), mouth = step(fx, 0.27).mul(step(abs(f.y.add(0.47)), 0.035));
      const features = max(eyes, max(brow, mouth.mul(0.5))).mul(step(0.2, f.z)).mul(0.75), form = f.y.mul(-0.12).add(0.72).sub(smoothstep(0.55, 1, fx).mul(0.22));
      hit(tH, mix(pick(SKINS, who).mul(form).mul(oneMinus(features)), vec3(0.015), hair));
      hit(ball(vec3(seatX.mul(x), belt.sub(0.1), z0.add(0.08)), vec3(0.21, 0.3, 0.13)), pick(CLOTHES, fract(who.mul(3.7))));
    });
    return vec4(col, open);
  })();
}

/** Instance attributes: carA = x y z yaw; carB = pitch, turn of the wheels, lamps + 2 * brake, seed; carC = paint, speed. */
export function carMaterial(sh: Shape, sheet: Sheet, k: Shared, level: Level): THREE.MeshStandardNodeMaterial {
  const s = sh.spec, m = solid(level ? new THREE.MeshPhysicalNodeMaterial() : new THREE.MeshStandardNodeMaterial());
  const A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), C = attribute('carC', 'vec4'), P = attribute('position', 'vec3'), kind = attribute('part', 'vec2');
  const axF = u1(sh.axles[0]), axR = u1(sh.axles[1]), wr = u1(s.wheelRadius), seed = B.w;
  const isWheel = step(abs(kind.x.sub((PART.TYRE + PART.WHEEL) / 2)), 0.6);
  // no two cars of a kind are quite the same length or height
  const vary = s.bus ? 0 : 1, stretch = vec3(1, fract(seed.mul(71.3)).sub(0.5).mul(0.045 * vary).add(1), fract(seed.mul(37.7)).sub(0.5).mul(0.07 * vary).add(1));
  const spun = (v: N) => vec3(v.x, v.y.mul(cos(B.y)).sub(v.z.mul(sin(B.y))), v.y.mul(sin(B.y)).add(v.z.mul(cos(B.y))));
  m.positionNode = Fn(() => {
    const hub = vec3(0, wr, select(P.z.greaterThan(axF.add(axR).mul(0.5)), axF, axR));
    const q = (level ? mix(P, spun(P.sub(hub)).add(hub), isWheel) : P).toVar();
    return toWorld(q.mul(stretch), A.w, B.x).add(A.xyz);
  })();
  const nCar = attribute('normal', 'vec3'), nSpun = level ? mix(nCar, spun(nCar), isWheel) : nCar;
  m.normalNode = transformNormalToView(normalize(varying(toWorld(nSpun, A.w, B.x))));

  const p = varying(P) as N, n0 = varying(nCar) as N, id = varying(kind) as N, eye = varying(toCar(cameraPosition.sub(A.xyz), A.w, B.x)) as N, inst = varying(vec4(B.z, seed, C.w, 0)) as N, paint = varying(C.xyz) as N;
  const side = placed(sheet.side), front = placed(sheet.front), rear = placed(sheet.rear), top = placed(sheet.top);
  const zf = u1(s.zFront), zr = u1(s.zRear), zone = u1(s.bus ? 0.42 : 0.6), sill = u1(sh.body(0, false).sill);
  const plateY = u4(s.plates[0], s.plates[1], k.plate.w / 2, k.plate.h / 2), wheelOf = wheelsFor(s), wheels = u4(wheelOf[0], wheelOf[1], 0, 0);
  const T = { w: TRIM_SHEET.w, h: TRIM_SHEET.h };

  // everything is worked out once, in the colour, and left for the rest to pick up
  const pR = property('float', 'carRough'), pM = property('float', 'carMetal'), pE = property('vec3', 'carGlow'), pO = property('float', 'carShade'), pK = property('float', 'carCoat');
  m.colorNode = Fn(() => {
    const n = normalize(n0).toVar(), hash = inst.y, ax = abs(p.x), lamps = fract(inst.x.mul(0.5)).mul(2).toVar(), brake = floor(inst.x.mul(0.5).add(0.01)).toVar();
    const ahead = step(0, p.z), is = (q: number) => step(abs(id.x.sub(q)), 0.25);
    const isBody = is(PART.BODY), isGlass = is(PART.GLASS), shell = isBody.add(isGlass);
    // the sheet, three ways; all are read everywhere so that their mip levels hold
    const S = texture(sheet.texture, side(p.z, p.y)).toVar(), u = ax.add(id.y);
    const E = mix(texture(sheet.texture, rear(u, p.y)), texture(sheet.texture, front(u, p.y)), ahead).toVar();
    const U = texture(sheet.texture, top(p.z, p.x)).toVar();
    const inEnd = smoothstep(zone.negate(), zone.negate().add(0.05), max(p.z.sub(zf), zr.sub(p.z)));
    const up = smoothstep(0.58, 0.8, n.y);
    const ofBody = mix(mix(S, E, inEnd), s.bus ? vec4(0.8, 0.8, 0.8, 1) : U, up);
    const ofGlass = mix(mix(E, U, smoothstep(0.15, 0.3, n.y)), S, smoothstep(0.45, 0.62, abs(n.x)));
    const t = mix(ofBody, ofGlass, isGlass).toVar();
    const glass = clamp(t.b.sub(max(t.r, t.g)).sub(0.04).mul(1.1), 0, 1).mul(oneMinus(t.a)).mul(shell).toVar();
    // the key colour must not show where glass blends into its black edge
    t.b.assign(mix(t.b.sub(glass), min(t.b.sub(glass), max(t.r, t.g).mul(1.4)), shell));
    const bare = oneMinus(t.a).mul(shell).mul(oneMinus(glass)).toVar();
    const lampW = smoothstep(0.72, 0.95, min(t.r, min(t.g, t.b))).mul(bare).mul(inEnd).mul(ahead), lampR = max(t.r.sub(t.g.mul(3.2)), 0).mul(bare).mul(oneMinus(ahead));
    const bright = max(t.r, max(t.g, t.b));

    // paint: some solid, some with metal flake in it
    const flake = step(0.45, fract(hash.mul(53.7))).mul(smoothstep(0.004, 0.02, dot(paint, vec3(0.33)))).toVar();
    // an edge between paint and trim holds some of each: white is taken for paint first
    const sprayed = min(t.rgb, vec3(t.a)).toVar(), col = sprayed.mul(paint.mul(1.18)).add(t.rgb.sub(sprayed)).toVar();
    const rough = mix(mix(float(0.75), float(0.16), smoothstep(0.10, 0.4, bright)), mix(float(0.5), float(0.36), flake), t.a).toVar();
    const metal = mix(smoothstep(0.35, 0.6, min(t.r, min(t.g, t.b))).mul(0.75), flake.mul(0.5), t.a).toVar();
    const coat = max(max(t.a, isGlass), smoothstep(0.08, 0.3, bright)).toVar();
    // black round the windows is printed on the back of the glass
    rough.assign(mix(rough, float(0.12), isGlass.mul(oneMinus(t.a))));
    // an unlit lamp is a dark thing with a bright rim
    col.mulAssign(oneMinus(lampW.mul(0.35).add(clamp(lampR.mul(3), 0, 1).mul(0.45))));

    // plates
    const pl = vec2(mix(p.x.negate(), p.x, ahead), p.y.sub(mix(plateY.y, plateY.x, ahead))), q = abs(pl).sub(plateY.zw);
    const onEnd = smoothstep(0.45, 0.6, abs(n.z)).mul(isBody.add(s.cargo ? isGlass : 0)), pair = floor(fract(hash.mul(91.7)).mul(TRIM_SHEET.pairs)).mul(2).add(oneMinus(ahead));
    const cell = vec2(pair.mod(4), floor(pair.div(4))), in01 = clamp(vec2(pl.x, pl.y.negate()).div(plateY.zw).mul(0.5).add(0.5), 0.004, 0.996);
    const plate = texture(k.trim, cell.add(in01).mul(vec2(256, 128)).add(vec2(0, TRIM_SHEET.wheels + TRIM_SHEET.smears)).div(vec2(T.w, T.h)));
    const edge = max(q.x, q.y), onPlate = smoothstep(0.003, -0.003, edge).mul(onEnd), frame = smoothstep(0.014, 0.008, edge).mul(onEnd);
    col.assign(mix(mix(col, vec3(0.012), frame), plate.rgb, onPlate));
    rough.assign(mix(rough, float(0.45), frame));
    metal.mulAssign(oneMinus(frame));
    coat.mulAssign(oneMinus(frame));

    const route = vec3(0).toVar();
    if (s.bus) {
      const at = clamp(vec2(p.x.div(1.2).add(0.5), float(2.82).sub(p.y).div(0.3)), 0.01, 0.99), on = smoothstep(0.6, 0.58, abs(p.x)).mul(smoothstep(0.15, 0.14, abs(p.y.sub(2.67)))).mul(inEnd).mul(ahead).mul(oneMinus(up));
      route.assign(texture(k.trim, vec2(at.x.mul(0.25).add(0.25), at.y.mul(64).add(960).div(1024))).rgb.mul(on));
    }

    // wheels: the hub's own frame turns with the wheel, so the picture does too
    const hub = select(p.z.greaterThan(axF.add(axR).mul(0.5)), axF, axR), wv = vec2(p.z.sub(hub), p.y.sub(wr)).div(wr).toVar(), rad = min(length(wv), 0.995);
    const which = wheels.x.add(floor(fract(hash.mul(17.9)).mul(wheels.y).mul(0.999))), blur = smoothstep(3, 9, inst.z);
    const sharp = texture(k.trim, vec2(which.mod(4), floor(which.div(4))).mul(256).add(clamp(wv.mul(vec2(1, -1)), -0.99, 0.99).mul(128).add(128)).div(vec2(T.w, T.h))).rgb;
    const smear = texture(k.trim, vec2(rad, which.mul(8).add(TRIM_SHEET.wheels + 4).div(T.h))).level(0).rgb, wheel = mix(sharp, smear, blur);
    const isTyre = is(PART.TYRE), isRim = is(PART.WHEEL), isTrim = is(PART.TRIM), isMirror = is(PART.MIRROR), isSign = is(PART.SIGN);
    const lit = smoothstep(0.12, 0.35, wheel.g).mul(isRim);
    const back = smoothstep(0.5, 0.65, n.z.negate()).mul(isMirror).mul(s.bus ? 0 : 1);
    const other = wheel.mul(isRim).add(vec3(0.011).mul(isTyre)).add(vec3(0.013).mul(isTrim)).add(mix(paint, vec3(0.35, 0.38, 0.40), back).mul(isMirror));
    const sign = texture(k.trim, vec2(clamp(p.x.mul(n.z.sign()).div(0.52).add(0.5), 0.01, 0.99).mul(0.25), clamp(oneMinus(p.y.sub(u1(s.sign ? 1.448 : 0)).div(0.14)), 0.02, 0.98).mul(64).add(960).div(1024))).rgb;
    const face = mix(vec3(0.8, 0.72, 0.5), sign, smoothstep(0.5, 0.8, abs(n.z))).mul(isSign);
    col.assign(mix(other.add(face), col, shell));
    rough.assign(mix(mix(float(0.75), float(0.3), max(lit, max(isMirror, isSign))), rough, shell));
    metal.assign(mix(max(lit.mul(0.8), back.mul(0.9)), metal, shell));
    coat.assign(mix(isMirror, coat, shell));

    // road dirt: low down, behind the wheels and up the tail, more on some cars than others
    const dusty = fract(hash.mul(29.3)), much = dusty.mul(dusty).mul(0.75).add(0.10);
    const grit = texture(noiseTexture(), vec2(p.z.add(p.x.mul(0.7)).mul(0.45).add(hash.mul(9)), p.y.mul(0.22))).b.mul(0.7).add(texture(noiseTexture(), vec2(p.z.mul(0.9), p.y.sub(p.x)).mul(0.13).add(hash)).g.mul(0.6)).sub(0.15);
    const low = smoothstep(sill.add(0.5), sill.sub(0.03), p.y), tail = smoothstep(zr.add(0.25), zr.add(0.02), p.z).mul(smoothstep(1.15, 0.4, p.y)).mul(0.7);
    const dirt = clamp(max(low, tail).mul(grit).mul(1.2), 0, 1).mul(much).mul(oneMinus(glass)).mul(oneMinus(isSign)).mul(mix(float(0.35), float(1), shell)).add(isTyre.add(isRim).mul(much).mul(0.14)).toVar();
    col.assign(mix(col, vec3(0.135, 0.118, 0.094), dirt));
    rough.assign(mix(rough, float(0.85), dirt));
    coat.mulAssign(oneMinus(dirt));
    metal.mulAssign(oneMinus(dirt));

    // glass, and what is behind it
    const seen = vec4(0.02, 0.022, 0.022, 0).toVar(), dir = normalize(p.sub(eye)).toVar();
    if (level === 2) If(glass.greaterThan(0.01), () => { seen.assign(cabin(sh, sheet, side, p, dir, hash, lamps, k.rhd)); });
    const tint = s.tinted ? mix(vec3(0.72, 0.78, 0.76), vec3(0.16, 0.17, 0.17), step(p.z, s.cabin!.pillars[0])) : vec3(0.72, 0.78, 0.76);
    col.assign(mix(col, seen.rgb.mul(tint), glass));
    rough.assign(mix(rough, float(0.04), glass));
    coat.assign(mix(coat, float(1), glass));
    metal.mulAssign(oneMinus(glass));

    // the underside, and less sky the lower down
    const under = smoothstep(-0.25, -0.6, n.y).mul(shell);
    col.assign(mix(col, vec3(0.008), under));
    pO.assign(mix(smoothstep(-0.1, 1.15, p.y).mul(0.72).add(0.28), float(1), smoothstep(0.2, 0.8, n.y)).mul(oneMinus(under.mul(0.8))));

    // what a flank mirrors is the street, not the open sky the reflections are taken from
    coat.mulAssign(mix(float(0.3), float(1), smoothstep(0.02, 0.5, reflect(dir, n).y)));

    const dark = k.sky.darkness, on = lamps.mul(dark);
    pE.assign(vec3(1, 0.93, 0.82).mul(lampW).mul(on.mul(9).add(lamps.mul(1.2)))
      .add(vec3(1, 0.035, 0.03).mul(lampR).mul(on.mul(2.2).add(brake.mul(5))))
      .add(sign.mul(isSign).mul(lamps).mul(dark.mul(0.9).add(0.1)))
      .add(s.bus ? seen.rgb.mul(vec3(1, 0.94, 0.82)).mul(glass).mul(on).mul(5) : vec3(0))
      .add(route.mul(lamps).mul(dark.mul(1.2).add(1.2)))
      .mul(k.unit).add(col.mul(oneMinus(metal.mul(0.5))).mul(oneMinus(glass)).mul(lampLight(positionWorld, p.y)).mul(n.y.mul(0.35).add(0.65))));
    pR.assign(rough);
    pM.assign(metal);
    pK.assign(coat);
    return vec4(col, 1);
  })();
  m.roughnessNode = pR;
  m.metalnessNode = pM;
  m.emissiveNode = pE;
  m.aoNode = pO;
  if (m instanceof THREE.MeshPhysicalNodeMaterial) {
    m.clearcoatNode = pK;
    m.clearcoatNormalNode = m.normalNode;
    m.clearcoatRoughnessNode = float(0.03);
    // the lacquer does the shining; what lies under it, and bare plastic, hardly do
    m.specularIntensityNode = mix(float(0.12), float(0.35), pK);
  }
  return m;
}
