// The sums that give a photo its very camera (viewer/src/sight): three rays, the guess among wrong pairs, settling, looking again, the files.
//   node --experimental-strip-types --no-warnings tests/sight.mjs
import { cameraOf, quartic, three } from '../viewer/src/sight/sums.ts';
import { open, sightsLike } from '../viewer/src/sight/find.ts';

let bad = 0, seed = 5;
const check = (ok, what) => { console.log(ok ? 'good ' : 'WRONG', what); if (!ok) bad++; };
const some = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296, about = () => some() + some() + some() - 1.5;

const r = quartic([2, -20, 70, -100, 48]).sort((a, b) => a - b); // 2 (x-1)(x-2)(x-3)(x-4)
check(r.length === 4 && r.every((v, i) => Math.abs(v - i - 1) < 1e-6), 'four roots');
check(quartic([1, 0, 5, 0, 4]).length === 0, 'no roots where there are none');

// a camera 40 m south of a building, looking north and a little up
const b = 0.2, p = 0.1, turn = [Math.cos(b), -Math.sin(b), 0, Math.sin(b) * Math.sin(p), Math.cos(b) * Math.sin(p), -Math.cos(p), Math.sin(b) * Math.cos(p), Math.cos(b) * Math.cos(p), Math.sin(p)], at = [3, -40, 1.6], focal = 700, W = 640, H = 480;
const seen = (w, c = { turn, at, focal }) => { const d = w.map((v, i) => v - c.at[i]), q = [0, 1, 2].map((k) => c.turn[3 * k] * d[0] + c.turn[3 * k + 1] * d[1] + c.turn[3 * k + 2] * d[2]); return [(q[0] / q[2]) * c.focal, (q[1] / q[2]) * c.focal]; };
const points = Array.from({ length: 200 }, () => [some() * 24 + 2, some() * 8 - 4, some() * 16]), M = 64, looks = (n) => { const l = new Float32Array(n * M); for (let i = 0; i < n; i++) { const v = Array.from({ length: M }, about), s = Math.hypot(...v); l.set(v.map((x) => x / s), i * M); } return l; };
{
  const w = Float64Array.from([points[0], points[1], points[2]].flat()), rays = Float64Array.from([0, 1, 2].flatMap((i) => { const [x, y] = seen(points[i]), l = Math.hypot(x, y, focal); return [x / l, y / l, focal / l]; }));
  check(three(rays, w).some((c) => Math.hypot(...c.at.map((v, i) => v - at[i])) < 1e-3), 'the spot from three rays');
}
const kin = looks(200), told = [0, 1, 2].map((k) => { // three photos of it, each with half of its points, a third of those told wrong
  const own = points.map((_, i) => i).filter((i) => (i + k) % 2 === 0), n = own.length, l = new Float32Array(n * M), world = new Float64Array(3 * n);
  own.forEach((i, j) => { l.set(kin.subarray(i * M, (i + 1) * M), j * M); world.set(j % 3 ? points[i] : points[(i * 7 + 3) % 200], 3 * j); });
  return { n, xy: new Float32Array(2 * n), looks: l, world };
});
const mine = { n: 200, xy: Float32Array.from(points.flatMap((q) => { const [x, y] = seen(q); return [x + W / 2 + about() * 0.4, y + H / 2 + about() * 0.4]; })), looks: kin };
const c = cameraOf(mine, W, H, told, M);
check(c && Math.hypot(...c.at.map((v, i) => v - at[i])) < 0.4, `the camera, ${c && Math.hypot(...c.at.map((v, i) => v - at[i])).toFixed(2)} m off, though a third of the points are told wrong`);
check(c && Math.abs(c.focal / focal - 1) < 0.02 && c.loose < 0.5, `its lens, ${c?.focal.toFixed(0)} for 700, and that it is sure of itself (${c?.loose.toFixed(2)} m)`);
check(!cameraOf({ ...mine, looks: looks(200) }, W, H, told, M), 'nothing for a photo of something else');
check(c && c.rival < 0.3, 'that no other camera would do');
{ // the same front on the far side of the building
  const back = told.map((t) => ({ ...t, world: t.world.map((v, i) => [28 - v, 20 - v, v][i % 3]) })), d = cameraOf(mine, W, H, [...told, ...back], M);
  check(d && d.rival > 0.8, `that a building with two like sides leaves two cameras (${d?.rival.toFixed(2)})`);
}

{ // the files
  const known = { print: 4, points: 2, looks: 4, reach: 2.5, photos: 3, sights: [[5, 1, 2, 1], [9, 3, 4, 2]] }, prints = Int8Array.of(127, 0, 0, 0, 0, 127, 0, 0, 0, 90, 90, 0).buffer;
  check(sightsLike(known, prints, Float32Array.of(0, 1, 0, 0))[0]?.id === 9, 'the sight whose photos are most alike');
  let text = JSON.stringify({ name: 'x', org: [0, 0], loose: 1, photos: [['', '', '', 10, 20, 1, 0]] }); text += ' '.repeat(3 - ((text.length + 3) % 4));
  const file = new ArrayBuffer(4 + text.length + 2 * (4 + 2 + 8)), v = new DataView(file); v.setUint32(0, text.length, true); new Uint8Array(file, 4).set(new TextEncoder().encode(text));
  const o = 4 + text.length; v.setUint16(o, 640, true); v.setUint16(o + 2, 1280, true); v.setUint8(o + 8, 0x97); // looks: 7, then -7
  v.setUint16(o + 12, 65534, true); v.setUint16(o + 14, 32767, true); v.setUint16(o + 16, 32767, true); v.setUint16(o + 18, Math.round((Math.log(5 / 0.05) / Math.log(4e5)) * 65535), true);
  const t = open(known, file).told(0);
  check(t.n === 1 && t.xy[1] === 20 && Math.abs(t.looks[0] - 0.4) < 1e-6 && Math.abs(t.looks[1] + 0.4) < 1e-6 && Math.abs(t.world[0] - 15) < 0.01 && Math.abs(t.world[1] - 20) < 1e-3, 'a point five metres east of its camera');
}
process.exit(bad ? 1 : 0);
