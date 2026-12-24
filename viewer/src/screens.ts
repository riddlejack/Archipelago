// The lit boards of the world's bright squares: where photocopy/screens.py hung them, showing what screens-art.ts paints. One
// mesh of boxes and one shader. A screen goes from picture to picture and gives its own light, by day too; a printed sheet stays
// as it is and has lamps on it after dark. Close by a screen comes apart into its rows of diodes, as they do.
import * as THREE from 'three/webgpu';
import { Fn, attribute, clamp, float, floor, fract, fwidth, int, length, max, min, mix, mod, normalize, oneMinus, positionGeometry, positionViewDirection, pow, renderGroup, select, sin, smoothstep, step, texture, transformNormalToView, uniform, varying, vec2, vec3, vec4 } from './nodes';
import { adds, solid } from './casters';
import { Source, type ViewDoc, type WorldDoc } from './load';
import { ROWS, SIDE, album, faces, paint, portraits, type Album } from './screens-art';
import { BRIGHT, TELLS } from './spill';
import type { Sky } from './sky';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** x, y, z of its middle, where its right hand points (x, z), width, height, shape, lit 0 or printed 1, seed; and if it is half of one that runs round a
 *  corner, from where to where in the picture it goes: the right half comes straight after the left one */
export type Board = [number, number, number, number, number, number, number, number, number, number, number?, number?];
/** Is it the right half of the one before? */
const goesOn = (b: Board): boolean => (b[10] ?? 0) > 0;
const BLADE = 4, TICKER = 5, FACES = 6, TURN = 9, STAY = 90;

function layers(data: Uint8Array, side: number, n: number): THREE.DataArrayTexture {
  const map = new THREE.DataArrayTexture(data, side, side, n);
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = true;
  map.minFilter = THREE.LinearMipmapLinearFilter; map.magFilter = THREE.LinearFilter;
  map.anisotropy = 8;
  map.flipY = false;
  map.needsUpdate = true;
  return map;
}

/** Which picture each board begins with, so that it meets its own likeness least on the boards one sees with it, now and in the turns to come. The great ones choose first; then each may think again. */
function deal(boards: Board[], album: Album, first?: ViewDoc): number[] {
  const n = boards.length, starts = new Array<number>(n).fill(-1), WHEN = [0, 0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875, 1, 1.25, 1.5, 1.75, 2, 2.25, 2.5, 2.75], TIMES = WHEN.length, big = boards.map((b) => Math.min(1, 0.1 + (b[5] * b[6]) / 45)), order = boards.map((_, i) => i).sort((i, j) => boards[j][5] * boards[j][6] - boards[i][5] * boards[i][6] || i - j);
  // how far each has come in its round at some moments, close together at first: they do not all turn over at once
  const gone = boards.map((b) => WHEN.map((t) => (b[8] || b[7] === BLADE ? 0 : Math.floor(t + b[9] / 10000))));
  // those that whoever arrives sees all at once must differ before anything else
  const a = ((first?.yaw ?? 0) * Math.PI) / 180, at = boards.map(([x, , z, rx, rz, w, h]) => { // how large it stands there
    if (!first) return 0;
    const dx = x - first.x, dz = z - first.z, d = Math.hypot(dx, dz);
    return d < 350 && dx * Math.sin(a) - dz * Math.cos(a) > 0.68 * d && dx * rz - dz * rx > 0 ? Math.min(1, (Math.sqrt(w * h) / d) * 14) : 0;
  });
  const way = boards.map(([x, y, z]) => { const dx = x - (first?.x ?? 0), dz = z - (first?.z ?? 0); return [Math.atan2(dx, -dz), Math.atan2(y - (first?.y ?? 0), Math.hypot(dx, dz))]; });
  const seen = boards.map((b, i) => boards.flatMap((o, j): [number, number][] => {
    const far = i === j ? Infinity : Math.hypot(o[0] - b[0], o[1] - b[1], o[2] - b[2]) - (o[5] + b[5]) / 2;
    // (back to back, no one ever sees the two together)
    if ((goesOn(b) && j === i - 1) || (goesOn(o) && i === j - 1)) return [];
    const dx = o[0] - b[0], dz = o[2] - b[2], back = dz * b[3] - dx * b[4] < -1 && dx * o[4] - dz * o[3] < -1;
    if (at[i] > 0.3 && at[j] > 0.3 && i !== j) { // and least of all side by side there
      const turn = Math.abs(way[i][0] - way[j][0]), apart = Math.hypot(Math.min(turn, 2 * Math.PI - turn), way[i][1] - way[j][1]);
      return [[j, (4 * at[i] * at[j]) / (0.04 + apart * apart)]];
    }
    return back ? [] : far < 12 ? [[j, 2.5]] : far < 260 && b[7] !== BLADE ? [[j, (1 - far / 280) * big[j]]] : [];
  }));
  // what each shows at each moment, kept as it is dealt; and whom each is seen with, in rows of numbers
  const shows = new Int16Array(n * TIMES), who = seen.map((q) => Int32Array.from(q, ([j]) => j)), much = seen.map((q) => Float64Array.from(q, ([, w]) => w));
  const give = (i: number, start: number): void => {
    const s = boards[i][7];
    starts[i] = start;
    for (let t = 0; t < TIMES; t++) shows[i * TIMES + t] = album.first[s] + ((start + gone[i][t]) % album.many[s]);
  };
  const same = new Float64Array(album.count), kin = new Float64Array(128);
  for (let sweep = 0; sweep < 4; sweep++) for (const i of order) {
    if (goesOn(boards[i])) continue;
    const shape = boards[i][7], many = album.many[shape], first = album.first[shape], met = new Float64Array(many), by = who[i], w = much[i];
    for (let t = 0; t < TIMES; t++) {
      same.fill(0); kin.fill(0);
      for (let q = 0; q < by.length; q++) if (starts[by[q]] >= 0) {
        const l = shows[by[q] * TIMES + t];
        same[l] += w[q]; kin[album.of[l]] += w[q];
      }
      for (let c = 0; c < many; c++) { const l = first + ((c + gone[i][t]) % many); met[c] += (same[l] * 0.35 + kin[album.of[l]] * 0.65) * (t < 8 ? 1.5 : 1); } // (one picture cut wide and cut tall is as much a twin)
    }
    let mine = 0;
    for (let k = 0; k < many; k++) { const c = (k + i * 3) % many; if (k === 0 || met[c] < met[mine] - 1e-9) mine = c; }
    give(i, mine);
    if (boards[i + 1] && goesOn(boards[i + 1])) give(i + 1, mine);
  }
  return starts;
}

export class Screens {
  readonly group = new THREE.Group();
  private readonly time = uniform(0).setGroup(renderGroup) as N;
  private readonly screen = uniform(1).setGroup(renderGroup) as N;
  /** where whoever comes here first looks from */
  private first: ViewDoc | undefined;
  /** settled once their pictures are up; until then they are dark */
  here: Promise<void> = Promise.resolve();

  /** What the boards say of the hour and the warmth, on another day than the one the world was made for. */
  tell: (h: number, m: number, degrees?: number | null) => void = () => undefined;

  constructor(doc: WorldDoc, private readonly sky: Sky) {
    const boards = doc.screens;
    if (!boards?.length) return;
    this.first = doc.views?.[0];
    const there = new Date(Date.parse(doc.time.utc) + doc.time.offset_h * 3.6e6), cc = (doc.place?.cc ?? '').toUpperCase(), t = (doc.weather as Record<string, number> | null | undefined)?.temperature_2m, here = doc.place ?? {}, name = here.microhood ?? here.neighborhood ?? here.macrohood ?? here.locality ?? Object.values(here)[0] ?? '';
    const ads = boards.filter((b) => b[7] !== FACES), walls = boards.filter((b) => b[7] === FACES);
    if (ads.length) {
      const show = this.hang(ads, album, boards);
      let shows = '';
      this.tell = (h, m, t) => {
        const warm = t == null ? '' : cc === 'US' ? `${Math.round(t * 1.8 + 32)}°F` : `${Math.round(t)}°C`, says = `${h}${warm}`;
        if (shows === says) return;
        shows = says;
        this.here = paint(cc, { h, m, place: name.toUpperCase(), warm }, new Source('')).then((data) => { if (shows === says) show(data); });
      };
      this.tell(there.getUTCHours(), there.getUTCMinutes(), t);
    }
    if (walls.length) {
      const lit = faces(new Source('')).then(this.hang(walls, portraits, boards));
      this.here = Promise.all([this.here, lit]).then(() => undefined);
    }
  }

  /** Put these up, dark; what it gives back lights them with their pictures. */
  private hang(boards: Board[], album: Album, all: Board[]): (data: Uint8Array) => void {
    const pic = texture(layers(new Uint8Array([9, 10, 13, 255]), 1, 1)) as N, wall = album === portraits, names = boards.map((b) => all.indexOf(b)); // their numbers in the world's own list

    const g = new THREE.InstancedBufferGeometry(), box = new THREE.BoxGeometry(1, 1, 1), n = boards.length, at = new Float32Array(n * 4), size = new Float32Array(n * 4), show = new Float32Array(n * 4), part = new Float32Array(n * 2);
    const starts = deal(boards, album, this.first);
    boards.forEach((b, i) => {
      at.set([b[0], b[1], b[2], Math.atan2(b[4], b[3])], i * 4);
      size.set([b[5], b[6], wall ? 0.04 : b[7] === BLADE ? 0.22 : b[8] ? 0.16 : 0.45, b[7]], i * 4);
      show.set([album.first[b[7]] + starts[i] / 64, album.many[b[7]], b[8], b[9] / 10000], i * 4);
      part.set([b[10] ?? 0, b[11] ?? 1], i * 2);
    });
    g.setAttribute('position', box.attributes.position); g.setAttribute('normal', box.attributes.normal); g.setIndex(box.index);
    g.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('size', new THREE.InstancedBufferAttribute(size, 4)); g.setAttribute('show', new THREE.InstancedBufferAttribute(show, 4)); g.setAttribute('part', new THREE.InstancedBufferAttribute(part, 2));
    g.instanceCount = n;
    const mesh = new THREE.Mesh(g, this.dress(pic, wall));
    mesh.name = 'screens';
    mesh.frustumCulled = false;
    mesh.castShadow = mesh.receiveShadow = true;
    this.group.add(mesh);
    if (!wall) {
      const veil = new THREE.InstancedBufferGeometry(), sheet = new THREE.PlaneGeometry(1, 1);
      veil.setAttribute('position', sheet.attributes.position); veil.setIndex(sheet.index);
      for (const k of ['at', 'size', 'show', 'part']) veil.setAttribute(k, g.getAttribute(k));
      veil.instanceCount = n;
      const air = new THREE.Mesh(veil, this.air(pic));
      air.name = 'screens-air';
      air.frustumCulled = false;
      air.renderOrder = 5;
      this.group.add(air);
    }
    return (data) => {
      const was = pic.value as THREE.Texture;
      pic.value = layers(data, SIDE, album.count);
      was.dispose();
      const mean = Array.from({ length: album.count }, (_, l) => {
        const c = [0, 0, 0], all = SIDE * SIDE, from = l * all;
        let n = 0;
        for (let k = 0; k < all; k += 397, n++) for (let j = 0; j < 3; j++) c[j] += (data[(from + k) * 4 + j] / 255) ** 2.5;
        return c.map((v) => v / n);
      });
      const tell = (time: number): void => boards.forEach((b, i) => {
        const still = b[8] || b[7] === BLADE, go = still ? 0 : time / (wall ? STAY : TURN) + b[9] / 10000, k = Math.floor(go), f = THREE.MathUtils.smoothstep(go - k, wall ? 0.985 : 0.94, 1), many = album.many[b[7]], first = album.first[b[7]];
        const one = mean[first + ((starts[i] + k) % many)], two = mean[first + ((starts[i] + k + 1) % many)], c = (TELLS[names[i]] ??= [0, 0, 0]), much = (b[8] ? 1 : BRIGHT) * 3;
        for (let j = 0; j < 3; j++) c[j] = much * (one[j] * (1 - f) + two[j] * f);
        // the walls and the air round it send it back paler than it came
        const gray = c[0] * 0.25 + c[1] * 0.6 + c[2] * 0.15;
        for (let j = 0; j < 3; j++) c[j] += (gray - c[j]) * 0.6;
      });
      tell(this.time.value as number);
      this.tells.push(tell);
    };
  }

  /** What each board throws on the street: the mean colour of its picture, and of the next as that comes on. */
  private readonly tells: ((time: number) => void)[] = [];

  /** `eased`: how much wider than the sky asks the eye is open. In a shaded street by day it opens far, and a board's colours would all run to white, as they don't for a camera set between the two. */
  update(time: number, eased = 1): void {
    this.time.value = time;
    for (const f of this.tells) f(time);
    const dark = this.sky.darkness.value as number;
    this.share = dark + (1 - dark) / Math.max(1, eased) ** 0.7;
    this.screen.value = this.share / this.sky.exposure;
  }

  /** While the street is drawn for its mirrors: a screen seen by day looks as bright as paper in the sun, but gives an eighth of its light, and no pane may glow with it.
   *  `eased`: how much wider than the sky asks the eye is open. */
  mirrored(yes: boolean, eased = 1): void {
    const dark = this.sky.darkness.value as number;
    this.screen.value = (yes ? dark + ((1 - dark) * 0.12) / eased : this.share) / this.sky.exposure;
  }
  private share = 1;

  /** The light of a great board in the haze and in the eye's own glass: a breath of its colours round its edge, gone a tenth of its height out. */
  private air(map: N): THREE.Material {
    const m = adds(new THREE.MeshBasicNodeMaterial({ transparent: true, depthWrite: false, fog: false }));
    m.userData.snow = false;
    const at = attribute('at', 'vec4') as N, size0 = attribute('size', 'vec4') as N, show0 = attribute('show', 'vec4') as N, size = varying(size0) as N, show = varying(show0) as N, p0 = positionGeometry as N, part = varying(attribute('part', 'vec2')) as N;
    const out0 = clamp(min(size0.x, size0.y).mul(0.22), 0.3, 2.2), lit0 = oneMinus(show0.z).mul(step(size0.w, BLADE - 0.5)), local = vec2(p0.x.mul(size0.x.add(out0.mul(2))), p0.y.mul(size0.y.add(out0.mul(2)))), q = varying(local) as N, out = varying(out0) as N;
    const X = vec3(at.w.cos(), 0, at.w.sin()), Z = vec3(at.w.sin().negate(), 0, at.w.cos());
    m.positionNode = X.mul(local.x).add(vec3(0, 1, 0).mul(local.y)).add(Z.mul(size0.z.mul(0.5).add(0.06))).mul(lit0).add(at.xyz);
    m.colorNode = Fn(() => {
      const past = q.abs().sub(size.xy.mul(0.5)).max(0).toVar(), d = length(past).div(out).toVar(), fall = oneMinus(d).clamp(0, 1).toVar(), uv = vec2(mix(part.x, part.y, q.x.div(size.x).add(0.5)), float(0.5).sub(q.y.div(size.y))).clamp(0.06, 0.94);
      // (nothing past the corner that it runs round)
      fall.mulAssign(oneMinus(step(size.x.mul(0.5), q.x).mul(step(part.y, 0.999)))).mulAssign(oneMinus(step(q.x, size.x.mul(-0.5)).mul(step(0.001, part.x))));
      const first = floor(show.x.add(0.001)).toVar(), mine = floor(fract(show.x.add(0.001)).mul(64).add(0.01)), many = floor(show.y.add(0.5)), go = this.time.div(TURN).add(show.w).toVar(), k = floor(go).toVar(), turn = smoothstep(0.94, 1, fract(go));
      const a = (texture(map, uv) as N).depth(int(first.add(mod(mine.add(k), many)))).level(6).rgb, b = (texture(map, uv) as N).depth(int(first.add(mod(mine.add(k).add(1), many)))).level(6).rgb;
      return vec4(mix(a, b, turn).mul(fall.mul(fall).mul(fall)).mul(0.13).mul(this.sky.darkness as N).mul(this.screen), 1);
    })();
    return m;
  }

  private dress(map: N, wall: boolean): THREE.Material {
    const m = solid(new THREE.MeshStandardNodeMaterial());
    m.userData.snow = false;
    const at = attribute('at', 'vec4') as N, size0 = attribute('size', 'vec4') as N, size = varying(size0) as N, show = varying(attribute('show', 'vec4')) as N, part = varying(attribute('part', 'vec2')) as N, p0 = positionGeometry as N, q = varying(p0) as N, n0 = attribute('normal', 'vec3') as N, nl = varying(n0) as N;
    const X = vec3(at.w.cos(), 0, at.w.sin()), Z = vec3(at.w.sin().negate(), 0, at.w.cos()), turn = (v: N): N => X.mul(v.x).add(vec3(0, 1, 0).mul(v.y)).add(Z.mul(v.z));
    m.positionNode = turn(p0.mul(size0.xyz)).add(at.xyz);
    const ahead = transformNormalToView(normalize(varying(turn(n0)) as N)) as N;
    m.normalNode = ahead;
    // a picture's place on its board, from the left and from the top, whichever side it is read from
    const seen = (): { uv: N; face: N; edge: N; on: N; metres: N } => {
      const back = step(nl.z, -0.5), blade = step(BLADE - 0.5, size.w).mul(step(size.w, BLADE + 0.5)), face = step(0.5, nl.z).add(back.mul(blade)).toVar();
      const uv = vec2(mix(q.x, q.x.negate(), back).add(0.5), float(0.5).sub(q.y)).toVar(), metres = uv.mul(size.xy).toVar(), rim = wall ? float(0.03) : mix(float(0.10), float(0.05), blade);
      const more = vec2(step(0.001, part.x), step(part.y, 0.999)), edge = min(min(metres.x.add(more.x.mul(9)), size.x.sub(metres.x).add(more.y.mul(9))), min(metres.y, size.y.sub(metres.y))).toVar(), on = clamp(edge.sub(rim).div(max(fwidth(edge), 1e-4)).add(0.5), 0, 1).mul(face).toVar();
      const own = uv.mul(size.xy).sub(vec2(rim.mul(oneMinus(more.x)), rim)).div(size.xy.sub(vec2(rim.mul(float(2).sub(more.x).sub(more.y)), rim.mul(2)))).clamp(0, 1);
      return { uv: vec2(mix(part.x, part.y, own.x), own.y).toVar(), face, edge, on, metres };
    };
    const picture = (s: { uv: N; metres: N }): N => {
      const printed = show.z, first = floor(show.x.add(0.001)).toVar(), mine = floor(fract(show.x.add(0.001)).mul(64).add(0.01)), many = floor(show.y.add(0.5)), blade = step(BLADE - 0.5, size.w).mul(step(size.w, BLADE + 0.5)), still = max(printed, blade).toVar();
      const go = this.time.div(wall ? STAY : TURN).add(show.w).toVar(), k = mix(floor(go), float(0), still).toVar(), f = mix(fract(go), float(0), still).toVar(), start = mine;
      const one = first.add(mod(start.add(k), many)).toVar(), two = first.add(mod(start.add(k).add(1), many)).toVar();
      // it comes slowly nearer while it is up, and gives way to the next from one side or by fading
      const near = f.mul(wall ? 0 : 0.07).oneMinus(), uv1 = s.uv.sub(0.5).mul(near).add(0.5).toVar(), over = smoothstep(wall ? 0.985 : 0.94, 1, f), wipe = step(s.uv.x, over.mul(1.001)), way = (wall ? over : mix(over, wipe, step(0.5, fract(show.w.mul(31))))).toVar();
      const dx = s.uv.dFdx(), dy = s.uv.dFdy();
      const a = (texture(map, uv1) as N).depth(int(one)).grad(dx, dy).rgb, b = (texture(map, s.uv) as N).depth(int(two)).grad(dx, dy).rgb;
      const board = mix(a, b, way.mul(oneMinus(still))).toVar();
      if (wall) return board;
      // the words that run: a row holds ROWS times its height of them, and they go by at a walk
      const along = s.metres.x.div(size.y).add(this.time.mul(1.15)).add(show.w.mul(50)).div(ROWS).toVar(), row = mod(floor(along), ROWS), at = vec2(fract(along), row.add(s.uv.y).div(ROWS)), run = size.y.mul(ROWS);
      const words = (texture(map, at) as N).depth(int(first.add(mine))).grad(vec2(s.metres.x.dFdx().div(run), s.metres.y.dFdx().div(run)), vec2(s.metres.x.dFdy().div(run), s.metres.y.dFdy().div(run))).rgb;
      return mix(board, words, step(TICKER - 0.5, size.w));
    };
    m.colorNode = Fn(() => {
      const s = seen(), paper = show.z.mul(s.on);
      return mix(mix(vec3(0.05, 0.052, 0.056), vec3(0.006), max(s.on, s.face)), picture(s).mul(0.82), paper);
    })();
    m.emissiveNode = Fn(() => {
      const s = seen(), c = pow(picture(s), vec3(1.15)).toVar(), lit = oneMinus(show.z), blade = step(BLADE - 0.5, size.w).mul(step(size.w, BLADE + 0.5)), dark = this.sky.darkness as N;
      // rows of diodes, 16 mm from one to the next, for whoever is near enough to tell them apart
      const pitch = float(0.016), w = max(fwidth(s.metres.x), fwidth(s.metres.y)).div(pitch), cell = fract(s.metres.div(pitch)).sub(0.5), dot1 = smoothstep(0.46, 0.22, length(cell)).mul(2.6), dots = mix(dot1, float(1), smoothstep(0.18, 0.5, w));
      // photographs have lights in them that are brighter than paper: what is nearly white goes beyond it, after dark till it burns out as it does in
      // any photo of such a square, the middle stays (and what is dark is a
      // little darker, as on any wall of diodes)
      const top = max(c.r, max(c.g, c.b)), pale = min(c.r, min(c.g, c.b)).toVar(), full = c.mul(top.mul(top).mul(top).mul(0.9).add(pale.mul(pale).mul(pale).mul(dark).mul(4)).mul(oneMinus(blade)).add(1));
      // a diode looks straight ahead, and is dimmer from the side
      const square = clamp((positionViewDirection as N).dot(ahead), 0, 1), side = mix(float(0.6), float(1), smoothstep(0.05, 0.62, square)), dim = mix(float(1), side, lit.mul(oneMinus(blade)));
      // panels as big as a door never match to a hair, and between two there is a gap as fine as one
      const tile = floor(s.metres.div(0.96)), off = fract(sin(tile.x.mul(12.99).add(tile.y.mul(78.2)).add(show.w.mul(40))).mul(43758.5)).sub(0.5).mul(0.03).add(1);
      const near = float(0.5).sub(fract(s.metres.div(0.96)).sub(0.5).abs()).mul(0.96), seam = mix(float(1), smoothstep(0.0005, 0.004, min(near.x, near.y)), smoothstep(0.02, 0.003, max(fwidth(s.metres.x), fwidth(s.metres.y))).mul(0.5).mul(oneMinus(blade)));
      if (wall) { // the diodes stand behind blocks of glass, 254 by 127 mm in a frame of steel, no two of them quite as clear
        const block = s.metres.div(vec2(0.254, 0.127)), one = floor(block), clear = fract(sin(one.x.mul(12.99).add(one.y.mul(78.2))).mul(43758.5)).sub(0.5).mul(0.08).add(1);
        const from = float(0.5).sub(fract(block).sub(0.5).abs()).mul(vec2(0.254, 0.127)), wide = max(fwidth(s.metres.x), fwidth(s.metres.y)), joint = smoothstep(0.0025, wide.add(0.004), min(from.x, from.y)).toVar();
        return c.mul(mix(float(0.9), clear.mul(mix(float(0.42), float(1), joint)), smoothstep(0.06, 0.02, wide))).mul(dim).mul(mix(float(0.95), float(1.25), dark)).mul(s.on).mul(this.screen);
      }
      const strong = mix(mix(float(0.92), float(1.25), dark), mix(float(0.22), float(1.15), dark), blade);
      const lamps = mix(float(1.15), float(0.5), s.uv.y).mul(dark).mul(0.55); // lamps on arms over a printed one
      return full.mul(mix(dots, float(1), blade)).mul(mix(off, float(1), blade)).mul(seam).mul(dim).mul(select(lit.greaterThan(0.5), strong, lamps)).mul(s.on).mul(this.screen);
    })();
    m.roughnessNode = mix(float(0.5), float(0.75), show.z);
    m.metalnessNode = float(0);
    return m;
  }
}
