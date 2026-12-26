// Nobody's arm comes apart: in every pose, and halfway between any two that people go over from one to the other, a forearm begins at its elbow and a hand at its wrist.
//   node tests/arms.mjs        (after npm ci in viewer/)
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const viewer = fileURLToPath(new URL('../viewer/', import.meta.url)), { build } = createRequire(`${viewer}package.json`)('esbuild');
const { outputFiles } = await build({ stdin: { contents: "export * from './src/person-gait'; export { Vector3, Quaternion } from './src/three-math';", resolveDir: viewer, loader: 'ts' }, bundle: true, write: false, format: 'esm' });
const { bakePoses, layPoses, bindJoints, between, BONE, HALTED, ARMS, IDLES, FRAMES, Vector3, Quaternion } = await import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`);
const D = bakePoses(), P = layPoses(), q = new Quaternion(), J = [false, true].map(bindJoints);
const PAIRS = [[BONE.UPPER_L, BONE.FORE_L], [BONE.UPPER_R, BONE.FORE_R], [BONE.FORE_L, BONE.HAND_L], [BONE.FORE_R, BONE.HAND_R]], ROOTS = [BONE.UPPER_L, BONE.UPPER_R];
let worst = 0, off = 0, moved = 0, what = '', n = 0;
const at = (rows, b, j, f) => between(D, rows, b, f, new Vector3().copy(J[+f][j]), q);
const look = (rows, f, name) => {
  n++;
  for (const [a, b] of PAIRS) { const d = at(rows, a, b, f).distanceTo(at(rows, b, b, f)); if (!(d <= worst)) { worst = d; what = `${name}, ${f ? 'a woman' : 'a man'}, bone ${b}`; } }
  // a pose that is not mixed is as it was made, hands and all
  if (rows[2] === 0 && rows[4] === 0) for (const b of [...PAIRS.flat(), ...ROOTS]) { const r = rows[0] * 17 * 8 + b * 8, raw = new Vector3().copy(J[+f][b]).applyQuaternion(q.set(D[r], D[r + 1], D[r + 2], D[r + 3])).add(new Vector3(D[r + 4], D[r + 5], D[r + 6])); moved = Math.max(moved, raw.distanceTo(at(rows, b, b, f))); }
  // and the shoulder stays at the chest: a reaching arm brings it forward by 2.4 cm at most
  if (rows[4] === 0) for (const u of ROOTS) off = Math.max(off, at(rows, BONE.CHEST, u, f).distanceTo(at(rows, u, u, f)));
};
const all = Object.entries(P.loops);
for (const f of [false, true]) {
  for (const [name, l] of all) for (let i = 0; i < l.frames; i++) for (const u of [0, 0.5]) look([l.row[+f] + i, l.row[+f] + ((i + 1) % l.frames), u, 0, 0], f, name);
  for (const arm of ARMS) for (let i = 0; i < FRAMES; i++) look([P.walkRow(f, HALTED, arm) + i, P.walkRow(f, HALTED, arm) + ((i + 1) % FRAMES), 0.5, 0, 0], f, `halted, ${arm}`);
  // over from one to another
  for (const [a, l] of all) for (const [b, m] of all) for (const w of [0.03, 0.5, 0.9]) look([l.row[+f], l.row[+f] + 1, 0.3, m.row[+f] + (m.frames >> 1), w], f, `${a} to ${b}, ${w}`);
  for (const arm of ARMS) for (let w = 0; w < 4; w++) for (const b of IDLES) for (let i = 0; i < FRAMES; i += 5) look([P.walkRow(f, w, arm) + i, P.walkRow(f, w, arm) + ((i + 1) % FRAMES), 0.3, P.idleRow(f, b) + 3, 0.48], f, `walking, ${arm}, to ${b}`);
}
console.log(JSON.stringify({ poses: n, worst, what, off, moved }));
process.exit(worst < 0.005 && off < 0.03 && moved < 0.005 ? 0 : 1);
