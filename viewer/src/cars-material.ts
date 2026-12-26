// The one shader every vehicle and wheel wears, and the glass over it. A point knows what it is made of; what that looks like is
// a row of a table here. Paint is a coloured coat, some of it with metal flake, under clear lacquer, and what the lacquer
// mirrors is the street (vehicle-street.ts).
import * as THREE from 'three/webgpu';
import {
  Fn, If, abs, atan, attribute, cameraPosition, cameraProjectionMatrix, clamp, cos, dot, float, floor, fract, fwidth, int, length, max, min, mix, normalize, oneMinus, positionWorld, property, reflect, renderGroup, screenSize, select, sin, smoothstep, step,
  texture, transformNormalToView, uniform, uniformArray, varying, vec2, vec3, vec4,
} from './nodes';
import { solid } from './casters';
import { beat, packed, stepped } from './motion';
import { MAT } from './vehicle-kit';
import { BOARDS, NAMES, lettered, sheets } from './vehicle-names';
import { SHEET, plateSheet, type PlateStyle } from './vehicle-plates';
import { drop, heaven, street, streetLight, type Setting } from './vehicle-street';
import { noiseTexture } from './noise';
import { lampLight, thrownLight } from './lamplight';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** What the materials of one Cars share. `unit` is the light that comes out as white on screen. */
export interface Shared { sky: Sky; unit: N; sheet: THREE.DataTexture; dirt: N; tar: N; rows: N; /** how many of the names on the sheet are firms', and how many each of the country's own boards has */ firms: N; each: N }

/** By material: colour, how rough; how far a metal, how much lacquer, how much dirt it takes. The paints' colours come with each car. */
const LOOKS: Record<string, [r: number, g: number, b: number, rough: number, metal: number, coat: number, dirt?: number]> = {
  paint: [1, 1, 1, 0.42, 0, 1, 1], paint2: [1, 1, 1, 0.42, 0, 1, 1], white: [0.66, 0.66, 0.64, 0.38, 0, 0.6, 1], box: [0.62, 0.62, 0.60, 0.5, 0, 0.25, 1],
  gloss: [0.006, 0.006, 0.007, 0.16, 0, 0.8, 0.6], plastic: [0.020, 0.020, 0.021, 0.58, 0, 0, 1], rubber: [0.0135, 0.0133, 0.013, 0.88, 0, 0, 0.16], chrome: [0.66, 0.67, 0.69, 0.09, 1, 0, 0.5],
  alloy: [0.47, 0.48, 0.49, 0.36, 0.55, 0.3, 0.55], steel: [0.10, 0.10, 0.105, 0.45, 0.4, 0, 1], disc: [0.20, 0.185, 0.17, 0.38, 0.9, 0], gap: [0.006, 0.006, 0.006, 0.9, 0, 0], seam: [1, 1, 1, 0.7, 0, 0],
  trim: [0.036, 0.035, 0.034, 0.8, 0, 0], liner: [0.26, 0.25, 0.235, 0.95, 0, 0], seat: [0.040, 0.040, 0.042, 0.85, 0, 0], dash: [0.017, 0.017, 0.018, 0.72, 0, 0], screen: [0.012, 0.012, 0.013, 0.12, 0, 0],
  glass: [0.010, 0.012, 0.012, 0.05, 0, 1, 0.3], tinted: [0.006, 0.006, 0.006, 0.05, 0, 1, 0.3], lens: [0.30, 0.31, 0.32, 0.08, 0.3, 1, 0.4], reflector: [0.60, 0.61, 0.62, 0.2, 0.9, 0.3], beam: [0.62, 0.65, 0.68, 0.1, 0.3, 0.5], drl: [0.42, 0.44, 0.46, 0.30, 0, 0.3],
  tail: [0.125, 0.004, 0.005, 0.16, 0, 1, 0.5], tail_lit: [0.36, 0.010, 0.012, 0.24, 0, 0.6, 0.5], amber: [0.27, 0.075, 0.008, 0.24, 0, 0.6, 0.5], reverse: [0.50, 0.50, 0.50, 0.24, 0, 0.6, 0.5],
  under: [0.008, 0.008, 0.008, 0.95, 0, 0], skin: [0.40, 0.25, 0.18, 0.6, 0, 0], cloth: [0.05, 0.055, 0.08, 0.9, 0, 0], cloth2: [0.46, 0.45, 0.42, 0.9, 0, 0], cloth3: [0.32, 0.07, 0.06, 0.9, 0, 0], canvas: [1, 1, 1, 0.78, 0, 0, 1], hair: [0.02, 0.014, 0.01, 0.8, 0, 0],
  sign: [0.7, 0.6, 0.4, 0.4, 0, 0.3], mirror: [0.72, 0.74, 0.76, 0.03, 1, 0], plate_f: [1, 1, 1, 0.42, 0, 0, 0.7], plate_r: [1, 1, 1, 0.42, 0, 0, 0.7],
};

export function shared(sky: Sky, plate: PlateStyle, dirt: number, tar: [number, number, number], cc = '', tags = 0): Shared {
  const n = Object.keys(MAT).length, boards = Object.values(BOARDS), a = Array.from({ length: n * 2 + boards.length }, () => new THREE.Vector4());
  if (lettered(cc)) boards.forEach((b, i) => a[n * 2 + i].set(...b));
  const [firms, each] = sheets(cc);
  for (const [k, i] of Object.entries(MAT)) { const [r, g, b, rough, metal, coat, d] = LOOKS[k]; a[i * 2].set(r, g, b, rough); a[i * 2 + 1].set(metal, coat, d ?? 0, 0); }
  return { sky, unit: uniform(4).setGroup(renderGroup), sheet: plateSheet(plate, cc, tags), dirt: uniform(dirt), tar: uniform(new THREE.Vector3(...tar)), rows: uniformArray(a, 'vec4'), firms: uniform(firms), each: uniform(each) };
}

/** Turns a vector of the car's own frame into the world's: leaned by `roll`, nose up by `pitch`, then round to `yaw`. */
export function toWorld(v: N, yaw: N, pitch: N, roll: N = float(0)): N {
  const cr = cos(roll), sr = sin(roll), x0 = v.x.mul(cr).sub(v.y.mul(sr)), y0 = v.x.mul(sr).add(v.y.mul(cr));
  const cp = cos(pitch), sp = sin(pitch), cy = cos(yaw), sy = sin(yaw), y = y0.mul(cp).add(v.z.mul(sp)), z = v.z.mul(cp).sub(y0.mul(sp));
  return vec3(x0.mul(cy).add(z.mul(sy)), y, z.mul(cy).sub(x0.mul(sy)));
}
export function toCar(v: N, yaw: N, pitch: N): N {
  const cp = cos(pitch), sp = sin(pitch), cy = cos(yaw), sy = sin(yaw), x = v.x.mul(cy).sub(v.z.mul(sy)), z = v.x.mul(sy).add(v.z.mul(cy));
  return vec3(x, v.y.mul(cp).sub(z.mul(sp)), v.y.mul(sp).add(z.mul(cp)));
}

const hash1 = (v: N): N => fract(sin(v.mul(91.7)).mul(43758.5));
/** A colour kept in one number, as it is written. */
const unpacked = (v: N): N => { const c = vec3(floor(v.div(65536)), floor(v.div(256)).mod(256), v.mod(256)).div(255); return c.mul(c).mul(c.mul(0.305306011).add(0.682171111)).add(c.mul(0.012522878)); };
/** Metres to a wall and its height, in one number. */
export const wall = (far: number, high: number): number => Math.round(Math.min(99, high)) * 100 + Math.min(99, far);

/**
 * Instance attributes of a body: carA = x y z yaw; carB = pitch, roll, lamps + 2 * brake, seed; carC = paint, speed;
 * carD = second colour, wall to the left, wall to the right, somebody at the wheel. Of a wheel: carA and carB as the car's, with its speed for the lamps;
 * carC = x of its outer face (below zero on the right), its height, z, scale; carD = turn, steer, width's scale, second.
 */
function frame(k: Shared, wheel: boolean) {
  const A = attribute('carA', 'vec4'), B = attribute('carB', 'vec4'), C = attribute('carC', 'vec4'), D = attribute('carD', 'vec4'), P = attribute('position', 'vec3'), nor = attribute('nor', 'vec4'), part = attribute('part', 'vec4');
  const id = int(part.x.mul(255).add(0.5)), one = k.rows.element(id.mul(2)), two = k.rows.element(id.mul(2).add(1)), is = (n: string): N => step(abs(part.x.mul(255).sub(MAT[n])), 0.25);
  const turned = (v: N, point = false): N => {
    if (!wheel) return v;
    // spun about its axle, set round to the other side of the car, and steered
    const s = sin(D.x), c = cos(D.x), a = vec3(v.x, v.y.mul(c).sub(v.z.mul(s)), v.y.mul(s).add(v.z.mul(c))), e = C.x.sign(), b = vec3(a.x.mul(e), a.y, a.z.mul(e)), q = sin(D.y), r = cos(D.y);
    // about the middle of its tread, not its outer face
    const mid = e.mul(D.z).mul(point ? 0.1075 : 0), x = b.x.add(mid);
    return vec3(x.mul(r).add(b.z.mul(q)).sub(mid), b.y, b.z.mul(r).sub(x.mul(q)));
  };
  const body = wheel ? turned(P.mul(vec3(D.z, C.w, C.w)), true).add(C.xyz) : P;
  // nobody at the wheel: they are folded away into a point
  const crew = wheel ? float(0) : min(['skin', 'hair', 'cloth', 'cloth2', 'cloth3'].reduce((a: N, m) => a.add(is(m)), float(0)), 1).mul(oneMinus(D.w));
  const placed = select(crew.greaterThan(0.5), vec3(0, 0.5, 0), body);
  const position = toWorld(placed, A.w, B.x, B.y).add(A.xyz), normal = toWorld(turned(nor.xyz), A.w, B.x, B.y);
  return { A, B, C, D, P, nor, part, one, two, is, position, normal, placed,
    // how far it came since the last frame (motion.ts). A wheel goes along with its car: what turns in it goes by too fast to be followed, and its rim stays where it is
    step: stepped(position, toWorld(vec3(0, 0, (wheel ? B.z : C.w).mul(beat.since)), A.w, B.x, B.y)) };
}

function setting(k: Shared, f: ReturnType<typeof frame>, wheel: boolean): Setting {
  const w = wheel ? varying(vec4(9, 8, 9, 8)) : varying(vec4(f.D.y.mod(100), floor(f.D.y.div(100)), f.D.z.mod(100), floor(f.D.z.div(100))));
  const turn = varying(vec2(cos(f.A.w), sin(f.A.w))) as N;
  // the point in the car's own frame, and how wide the car is
  const at = varying(vec4(f.placed, 0.92)) as N;
  return { left: vec3(turn.x, 0, turn.y.negate()), ahead: vec3(turn.y, 0, turn.x), walls: w, at, tar: k.tar };
}

export function carMaterial(k: Shared, wheel = false, far = false): THREE.MeshPhysicalNodeMaterial {
  const m = solid(new THREE.MeshPhysicalNodeMaterial()), f = frame(k, wheel), { B, C, D, P, part, one, two, is } = f, s = setting(k, f, wheel), sky = k.sky;
  m.positionNode = f.position;
  m.userData.step = varying(f.step);
  // what throws the shadow is the middle level, whose skin lies now over and now under the near one's: let in a little, it cannot mottle it
  m.castShadowPositionNode = f.position.sub(f.normal.mul(wheel ? 0.004 : 0.03));
  const nW = varying(f.normal) as N;
  // three's own step off the surface goes by an attribute that is not here
  m.receivedShadowPositionNode = positionWorld.add(normalize(nW).mul(0.05)).add(vec3(sky.sunDir).mul(0.03));
  m.normalNode = transformNormalToView(normalize(nW));
  const plain = one, painted = is('paint'), second = min(is('paint2').add(is('canvas')), 1);
  // some paint is plain, some has metal flake in it; black and white mostly plain
  const seed = wheel ? B.w : fract(B.w.mul(53.7)), bright = wheel ? float(0) : dot(C.xyz, vec3(0.33)), flaked = wheel ? float(0) : painted.mul(step(0.30, seed)).mul(drop(0.62, 0.55, bright)).mul(smoothstep(0.004, 0.02, bright));
  const base = varying(vec4(wheel ? plain.rgb : mix(mix(mix(plain.rgb, C.xyz, painted), C.xyz.mul(f.nor.w.mul(0.32).add(0.10)).add(0.003), is('seam')), select(D.x.lessThan(0), C.xyz, unpacked(D.x)), second), plain.a)) as N;
  const more = varying(vec4(mix(two.x, float(0.62), flaked), two.y, two.z, f.nor.w)) as N;
  const lamps = wheel ? float(0) : fract(B.z.mul(0.5)).mul(2), brake = wheel ? float(0) : floor(B.z.mul(0.5).add(0.01));
  const dark = sky.darkness, on = lamps.mul(dark);
  // lamps, in shares of what comes out white
  // (sixteen things at most may go from a corner to its pixels, and a card draws nothing of what asks for more: so they go in fours)
  const shone = varying(vec4(wheel ? vec3(0) : vec3(1, 0.93, 0.82).mul(is('beam').mul(on.mul(8).add(lamps.mul(0.4))).add(is('drl').mul(lamps.mul(1.3).add(on.mul(1.2)))))
    .add(vec3(1, 0.03, 0.025).mul(is('tail_lit').mul(on.mul(1.5).add(brake.mul(3.2))).add(is('tail').mul(on.mul(0.10).add(brake.mul(0.25))))))
    .add(far ? vec3(1, 0.93, 0.82).mul(is('reflector')).mul(on.mul(3).add(lamps.mul(0.4))).add(vec3(1, 0.03, 0.025).mul(is('tail')).mul(on.mul(0.6).add(brake.mul(1.6)))) : vec3(0))
    .add(vec3(1, 0.82, 0.5).mul(is('sign')).mul(lamps).mul(dark.mul(0.9).add(0.15))), wheel ? float(0) : floor(fract(B.w.mul(311.7)).mul(NAMES.n)))) as N, glow = shone.xyz, whose = shone.w;
  // of a wheel, where on it a point lies: it wears no plates
  const kind = varying(wheel ? vec4(0, P.y, P.z, P.x) : vec4(is('plate_f').add(is('plate_r').mul(2)).add(is('sign').mul(part.w.add(3))), part.y, part.z, fract(sin(B.w.mul(127.1)).mul(43758.5)))) as N;
  // the side of a van or a lorry's box, if it is light, and of most of them: where a firm's name stands on it, and whose
  const board = wheel ? null : varying((() => {
    const i = int(part.w.mul(255).add(0.5)), side = max(painted, max(is('box'), is('white'))).mul(step(0.5, part.w.mul(255))).mul(max(step(0.6, abs(f.nor.x)), step(0.6, f.nor.z))).mul(max(step(0.30, bright), max(is('box'), is('white')))).mul(max(step(fract(B.w.mul(83.1)), 0.72), is('white')));
    return k.rows.element(int(Object.keys(MAT).length * 2 - 1).add(max(i, int(1)))).mul(side);
  })()) as N;
  const dusty = varying(vec4(fract(B.w.mul(29.3)), B.w, flaked, wheel ? is('rubber') : is('tail').add(is('tail_lit')).add(is('amber')).add(is('reverse')).add(is('reflector').mul(2)).sub(is('seam')))) as N, flake = dusty.z, ribbed = dusty.w;

  const pR = property('float', 'carRough'), pM = property('float', 'carMetal'), pE = property('vec3', 'carGlow'), pK = property('float', 'carCoat');
  m.colorNode = Fn(() => {
    const col = base.rgb.toVar(), rough = base.a.toVar(), metal = more.x.toVar(), coat = more.y.toVar(), glowing = glow.toVar(), L = length(positionWorld.sub(cameraPosition)).toVar(), p = s.at;
    if (!wheel) {
      // the picture on a plate
      If(kind.x.greaterThan(0.5), () => {
        const cab = k.sheet.userData.cabs ? floor(kind.w.mul(k.sheet.userData.cabs - 0.001)).add(2) : float(0); // which of the numbers a cab has
        const sign = step(2.5, kind.x), n = kind.w.mul(SHEET.pairs), which = select(kind.y.lessThan(mix(float(k.sheet.userData.cut[0]), float(k.sheet.userData.cut[1]), step(1.5, kind.x))), floor(n), floor(n).lessThan(k.sheet.userData.split).select(floor(fract(n).mul(k.sheet.userData.split)), float(k.sheet.userData.split).add(floor(fract(n).mul(SHEET.pairs - k.sheet.userData.split))))), pair = which.mul(2).add(step(1.5, kind.x)), cell = vec2(pair.mod(4), floor(pair.div(4))).mul(vec2(256, 128)), in01 = vec2(kind.y, oneMinus(kind.z));
        const at = mix(cell.add(in01.mul(vec2(252, 124)).add(2)), in01.mul(vec2(252, 60)).add(vec2(select(kind.x.greaterThan(3.5), float(1), cab.mod(4)).mul(256).add(2), select(kind.x.greaterThan(3.5), float(0), floor(cab.div(4))).mul(64).add(SHEET.foot + 2))), sign).div(vec2(SHEET.w, SHEET.h));
        const px = texture(k.sheet, at).level(clamp(L.mul(0.62).log2(), 0, 6)).rgb;
        col.assign(px);
        glowing.mulAssign(mix(vec3(1), px, sign));
        // a small lamp over the hind one
        glowing.addAssign(px.mul(step(1.5, kind.x)).mul(oneMinus(sign)).mul(varying(on)).mul(0.16));
      });
    }
    if (board) If(abs(board.z).greaterThan(0.01), () => {
      const on_ = vec2(select(board.z.lessThan(0), p.x.sub(board.x), board.x.sub(p.z).mul(p.x.sign())).div(abs(board.z)), board.y.sub(p.y).div(board.w.mod(2))).toVar();
      If(max(abs(on_.x), abs(on_.y)).lessThan(0.985), () => {
        const own = floor(board.w.div(2)), w = floor(whose.add(0.5)), n = select(own.lessThan(0.5), w.mod(k.firms), k.firms.add(own.sub(1).mul(k.each)).add(w.mod(k.each))), cell = vec2(n.mod(2), floor(n.div(2))), at = cell.add(on_.mul(0.5).add(0.5)).mul(vec2(NAMES.w, NAMES.h)).add(vec2(0, SHEET.names)).div(vec2(SHEET.w, SHEET.h));
        col.mulAssign(texture(k.sheet, at).level(clamp(L.mul(0.19).div(abs(board.z)).log2(), 0, 5)).rgb);
      });
    });
    if (!far) {
      // a shut line narrower than two pixels is hit by some of them and missed by others, and was a row of dots: it is as much fainter instead
      if (!wheel) If(ribbed.lessThan(-0.5), () => {
        const seen = smoothstep(0.35, 2, select(L.lessThan(11), float(0.0052), float(0.010)) /* (the middle shape's are broader) */.div(L.mul(2).div(cameraProjectionMatrix.element(int(1)).element(int(1)).mul(screenSize.y)).max(1e-5)));
        col.assign(mix(col.sub(0.003).max(0).div(more.w.mul(0.32).add(0.10)), col, seen));
        coat.assign(mix(float(1), coat, seen));
        rough.assign(mix(float(0.4), rough, seen));
      });
      // flakes: each its own small mirror, seen only from close by
      If(flake.mul(drop(float(2.6), float(1.2), L)).greaterThan(0.01), () => {
        const g = texture(noiseTexture(), vec2(p.x.add(p.z), p.y.add(p.z.mul(0.7))).mul(31)).r.sub(0.5).mul(drop(float(2.6), float(0.9), L));
        rough.addAssign(g.mul(0.12));
        col.mulAssign(g.mul(0.30).add(1));
      });
      // a tyre: blocks along the edge of its tread, and rings and raised words on its side
      if (wheel) If(ribbed.greaterThan(0.5), () => {
        const r = length(kind.yz).div(0.33), turn = atan(kind.z, kind.y).div(Math.PI * 2), px = max(fwidth(r), 1e-4), at = (v: number, w: number): N => drop(px.add(w), float(w).mul(0.5), abs(r.sub(v)));
        const crisp = drop(0.022, 0.008, px), side = step(-0.012, kind.w), sipe = abs(fract(turn.mul(66).add(kind.w.mul(5))).sub(0.5)).mul(2);
        const block = mix(float(1), smoothstep(0.10, 0.26, sipe).mul(0.72).add(0.28), smoothstep(0.925, 0.945, r).mul(crisp));
        const words = step(0.45, hash1(floor(turn.mul(150)))).mul(step(fract(turn.mul(2.5)), 0.42)).mul(smoothstep(0.835, 0.845, r)).mul(drop(0.885, 0.875, r)).mul(crisp).mul(side);
        col.mulAssign(block.mul(oneMinus(at(0.80, 0.006).add(at(0.905, 0.008)).mul(side).mul(0.45))).add(words.mul(0.9)));
      });
      // a lamp's glass is ribbed inside
      if (!wheel) If(ribbed.greaterThan(0.5), () => {
        const c = abs(fract(vec2(p.x.add(p.z), p.y).mul(150)).sub(0.5));
        // and a headlamp's in upright flutes, each a small lens: a bright line of sky beside a dark one of street
        const flute = abs(fract(p.x.mul(85)).sub(0.5)).mul(2), deep = flute.mul(flute).mul(0.95).add(0.18), old = step(1.5, ribbed);
        col.mulAssign(mix(mix(float(1), float(0.6), old), mix(max(c.x, c.y).mul(0.9).add(0.67), deep, old), mix(drop(float(3.5), float(1.5), L), drop(float(16), float(7), L), old)));
      });
      // road dirt: low down, behind the wheels and up the tail, more on some cars than others
      const take = more.z.mul(k.dirt).mul(dusty.x.pow(3).mul(1.6).add(0.15)), y = wheel ? p.y.mul(0.6) : p.y, u = vec2(p.z.add(p.x.mul(0.6)), p.y.add(p.x.mul(0.35)));
      const grit = texture(noiseTexture(), u.mul(vec2(0.33, 0.24)).add(dusty.y.mul(9))).b.mul(0.6).add(texture(noiseTexture(), u.mul(1.7).add(dusty.y)).g.mul(0.4)).toVar();
      // a film over all of it, thickest on what faces up, and splashes along the foot
      const film = max(nW.y, 0).mul(0.10).add(0.05), splash = drop(float(0.58), float(0.14), y.add(grit.sub(0.5).mul(0.25))).mul(grit.mul(0.4).add(0.4)).mul(0.75);
      const dirt = clamp(film.mul(grit.add(0.5)).add(splash).mul(take).mul(0.95), 0, 0.7).toVar();
      col.assign(mix(col, wheel ? mix(vec3(0.16, 0.143, 0.118), vec3(0.07, 0.064, 0.056), ribbed) : vec3(0.16, 0.143, 0.118), dirt));
      rough.assign(mix(rough, float(0.9), dirt));
      coat.mulAssign(oneMinus(dirt.mul(1.1)).max(0));
      metal.mulAssign(oneMinus(dirt));
    }
    // lamps stand overhead
    const pools = max(nW.y.mul(0.58).add(0.40), 0.06);
    pE.assign(glowing.mul(k.unit).add(col.mul(oneMinus(metal.mul(0.5))).mul(lampLight(positionWorld, p.y).mul(pools).mul(more.w).add(thrownLight(positionWorld, nW, p.y)))));
    pR.assign(clamp(rough, 0.03, 1));
    pM.assign(metal);
    pK.assign(coat);
    return vec4(col, 1);
  })();
  m.roughnessNode = pR;
  m.metalnessNode = pM;
  m.emissiveNode = pE;
  m.aoNode = more.w;
  m.clearcoatNode = pK;
  m.clearcoatNormalNode = m.normalNode;
  m.clearcoatRoughnessNode = float(0.03);
  // the lacquer does the shining; what lies under it, and bare plastic, hardly do
  m.specularIntensityNode = wheel ? mix(float(0.45), float(0.12), ribbed) : mix(float(0.45), float(0.35), pK);
  (m as N).envNode = streetLight(sky, () => s);
  return m;
}

/** Glass one sees through: the darker and the more of a mirror, the more aslant one looks. */
export function glassMaterial(k: Shared): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.userData.under = true;
  const f = frame(k, false), s = setting(k, f, false), nW = varying(f.normal) as N, sky = k.sky;
  // glass, darkened glass, or the clear cover of a lamp
  const tint = varying(f.is('glass').mul(0.36).add(f.is('tinted').mul(0.86)).add(f.is('lens').mul(0.05))) as N, dusty = varying(vec3(fract(f.B.w.mul(29.3)), f.B.w, f.nor.w)) as N;
  m.positionNode = f.position;
  m.colorNode = Fn(() => {
    const V = normalize(positionWorld.sub(cameraPosition)).toVar(), n0 = normalize(nW).toVar(), n = n0.mul(select(dot(n0, V).greaterThan(0), float(-1), float(1))).toVar(), c = dot(n, V).negate().max(0.0).toVar();
    // a pane has two faces, and each gives back its share
    const F1 = oneMinus(c).pow(5).mul(0.96).add(0.043), F = F1.mul(2).div(F1.add(1)).toVar(), r = normalize(reflect(V, n)).toVar();
    const env = street(sky, s, r, float(0.06), heaven(r, float(0.06))).toVar();
    // the sun itself
    const glint = max(dot(r, sky.sunDir), 0).pow(1800).mul(90).add(max(dot(r, sky.sunDir), 0).pow(60).mul(0.08));
    // dust on it catches the light
    const film = k.dirt.mul(dusty.x.mul(0.9).add(0.1)).mul(texture(noiseTexture(), vec2(s.at.z.mul(0.6).add(dusty.y), s.at.y.mul(0.8))).b.mul(0.35).add(0.45)).mul(0.07);
    const haze = sky.around(n.y).add(sky.key.mul(max(dot(n, sky.sunDir), 0)).div(Math.PI).mul(0.5)).add(lampLight(positionWorld, s.at.y)).mul(vec3(0.30, 0.29, 0.27));
    const shut = clamp(tint.add(F).add(film), 0, 1);
    return vec4(env.mul(F).mul(dusty.z.mul(0.5).add(0.5)).add(sky.key.mul(glint).mul(F).mul(0.35)).add(haze.mul(film)), shut);
  })();
  return m;
}

/**
 * The panes of a car that goes, once more, for nothing but how far they went and how far off they are. What one sees through them is the street, which stood
 * still for all that temporal.ts knew: in a picture shown a moment later (pieces.ts) the car had gone on and its windows had stayed behind, full of holes.
 * One that stands is folded away into a point, but not close by whoever rides past while the camera goes at its own pace (`panesNear`, metres): what one sees behind the
 * glass lies at every depth there, and shown from half a metre farther on it was in rags (Washington Street, 2026-12-25). The pane itself is one smooth sheet.
 */
export const panesNear = uniform(0);
export function paneMaterial(k: Shared): THREE.MeshBasicNodeMaterial {
  const m = new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: true, blending: THREE.CustomBlending, blendSrc: THREE.ZeroFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.ZeroFactor });
  const f = frame(k, false), s = varying(f.step);
  m.userData.tells = true;
  m.positionNode = select(abs(f.C.w).lessThan(0.05).and(length(f.A.xyz.sub(cameraPosition)).greaterThan(panesNear)), f.A.xyz, f.position);
  m.colorNode = vec4(0, 0, 0, 1);
  m.outputNode = Fn((builder: N) => (builder.context.pixelShare ? vec4(0, 0, 0, packed(s)) : vec4(0, 0, 0, 1)))();
  return m;
}
