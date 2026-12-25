// Does looking about leave one where a view stands, and does setting off bring one to dry ground (viewer/src/controls.ts)?
// On a made-up shore: a river west of x = 0 with its bed 3 m down, a quay at 1 m, and a drop of 12 m east of x = 60.
//   node tests/rig.mjs          (after npm ci in viewer/)
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { writeFileSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { fileURLToPath, pathToFileURL } from 'node:url';

const viewer = fileURLToPath(new URL('../viewer/', import.meta.url));
const out = `${mkdtempSync(`${tmpdir()}/rig-`)}/rig.mjs`;
const { build } = createRequire(`${viewer}package.json`)('esbuild');
writeFileSync(out, (await build({
  stdin: { contents: "export { Rig } from './src/controls'; export { PerspectiveCamera, Vector3 } from 'three/webgpu';", resolveDir: viewer, loader: 'ts' },
  plugins: [{ name: 'no photo', setup: (b) => { b.onLoad({ filter: /src.photo\.ts$/ }, () => ({ contents: 'export const slide = () => {};' })); } }],
  bundle: true, write: false, format: 'esm', target: 'esnext', platform: 'node', banner: { js: 'globalThis.self ??= globalThis;' },
})).outputFiles[0].text);
const heard = {}, listen = (k, f) => { (heard[k] ??= []).push(f); };
globalThis.addEventListener = listen;
const el = { style: {}, clientHeight: 800, addEventListener: listen, setPointerCapture() {} };
const { Rig, PerspectiveCamera, Vector3 } = await import(pathToFileURL(out));

const ground = (x) => (x < 0 ? -3 : x > 60 ? -11 : 1); // and a stream 1.2 m deep from 100 to 130
const land = { height: ground, rings: [], hit: () => null };
const rig = new Rig(new PerspectiveCamera(50, 1.6, 0.1, 1000), el, land);
rig.depth = (x, _z, y) => (x < 0 ? 0 - y : x > 100 && x < 130 ? -9.8 - y : 0);
const send = (k, e) => heard[k].forEach((f) => f({ pointerId: 1, button: 0, target: {}, preventDefault() {}, ...e }));
const run = (s) => { for (let i = 0; i < s * 60; i++) rig.update(1 / 60); };
const stand = (x, y, over = {}) => rig.set({ position: [x, y, 0], yaw: 0, pitch: 4, roll: 0, vfov: 40, ...over }, 'stand');
const drag = () => { send('pointerdown', { clientX: 400, clientY: 300 }); for (let i = 1; i <= 20; i++) { send('pointermove', { clientX: 400 - i * 15, clientY: 300 }); run(0.02); } send('pointerup', { clientX: 100, clientY: 300 }); run(3); };
const press = (code, s) => { send('keydown', { code }); run(s); send('keyup', { code }); run(1); };

for (const [what, x, y] of [['over the river', -20, 4], ['under a high wall', 80, 6], ['from high up', 30, 70], ['on the quay', 30, 2.65], ['from a raised eye', 30, 5]]) {
  stand(x, y); drag();
  assert.deepEqual([rig.pos.x, rig.pos.y], [x, y], `${what}: looking about leaves the eye where it was`);
  assert.ok(rig.yaw > 5, `${what}: and the head turns (${rig.yaw})`);
  assert.ok(Math.abs(rig.fov - 40) < 0.01, `${what}: and the lens stays`);
}
// a risen lens (photo.ts, upright) stays until one sets off, and then comes down without the tower going out of sight
rig.set({ position: [30, 2.65, 0], yaw: 0, pitch: 9, roll: 0, vfov: 72, slide: [0, -0.2] }, 'walk'); run(2);
assert.equal(rig.off[1], -0.2, 'the lens stays risen while one stands and looks');
press('KeyW', 6);
assert.ok(Math.abs(rig.off[1]) < 0.01 && Math.abs(rig.pitch - (9 + (Math.atan(0.4 * Math.tan(Math.PI / 5)) * 180) / Math.PI)) < 0.5, `on the way it comes down, and one looks up instead: ${rig.pitch}`);
rig.set({ position: [30, 2.65, 0], yaw: 0, pitch: 4, roll: 0, vfov: 40 }, 'walk'); drag();
assert.ok(Math.abs(rig.fov - 40) < 0.01 && rig.pos.x === 30, `on one's feet the first look keeps the lens too: ${rig.fov}`);
press('KeyW', 3);
assert.ok(rig.fov > 59 && rig.pos.distanceTo(new Vector3(30, 2.65, 0)) > 5, `until one walks: ${rig.fov}`);
stand(-20, 4); drag(); press('KeyD', 4);
assert.ok(rig.pos.x > 0 && Math.abs(rig.pos.y - 2.65) < 0.1 && rig.mode === 'walk', `from over the river one sets off on the quay: ${rig.pos.toArray()}`);
rig.set({ position: [120, -8.15, 0], yaw: 0, pitch: 4, roll: 0, vfov: 40 }, 'walk'); press('KeyW', 5);
assert.ok(rig.pos.x > 130 || rig.pos.x < 100, `from a view in a stream one comes to its bank: ${rig.pos.toArray()}`);
stand(30, 5); drag(); press('KeyW', 3);
assert.ok(Math.abs(rig.pos.y - 2.65) < 0.1 && rig.mode === 'walk', `from a raised eye one sinks to the ground on setting off: ${rig.pos.y}`);
stand(30, 70); drag(); press('KeyW', 2);
assert.equal(rig.mode, 'air', 'from high up one flies on');
stand(3, 2.65, { yaw: -90 }); press('KeyW', 5);
assert.ok(rig.pos.x > -1 && rig.pos.y > 2, `nobody walks into the river: ${rig.pos.toArray()}`);
stand(20, 2.65); rig.walk(new Vector3(-30, -3, 0)); run(8);
assert.ok(rig.pos.x > 0 && rig.pos.y > 2, `and whoever points at it comes to its bank: ${rig.pos.toArray()}`);
stand(30, 2.65); rig.setMode('air'); rig.comeDown(new Vector3(-15, -3, 0)); run(8);
assert.ok(rig.pos.x > 0 && Math.abs(rig.pos.y - 2.65) < 0.1, `out of the air one lands on dry ground: ${rig.pos.toArray()}`);
// a shore in steps of a metre, as a map in squares has it: from no side does one slip in past a corner
const calm = rig.depth, flat = rig.floor;
rig.floor = (x, z) => (x < (Math.floor(z) % 3) - 1 ? -0.4 : 1);
rig.depth = (x, z, y) => (x < (Math.floor(z) % 3) - 1 ? 0.8 - y : 0);
for (let yaw = -170; yaw < 0; yaw += 7) {
  rig.set({ position: [4, 2.65, 9.3], yaw, pitch: 4, roll: 0, vfov: 40 }, 'walk');
  send('keydown', { code: 'KeyW' });
  for (let i = 0; i < 400; i++) { rig.update(1 / 60); const { x, y, z } = rig.pos; assert.ok(rig.depth(x, z, rig.floor(x, z, y)) <= 1, `heading ${yaw} one is in the river at ${x}, ${z}`); }
  send('keyup', { code: 'KeyW' });
}
// the wall of a quay, which a survey has as a slope of 2.4 m on 2: one stays on top; and down a gentle bank one goes to the water
for (const [wide, least] of [[2, 2.2], [12, -0.5]]) {
  rig.floor = (x) => 1 - 2.4 * Math.min(1, Math.max(0, -x / wide));
  rig.depth = (x, z, y) => (x < 0 ? Math.max(0, -0.9 - y) : 0);
  rig.set({ position: [4, 2.65, 0], yaw: -60, pitch: 4, roll: 0, vfov: 40 }, 'walk'); press('KeyW', 9);
  assert.ok(least > 0 ? rig.pos.y > least : rig.pos.y < 0.6, `a drop over ${wide} m by the water: the eye is at ${rig.pos.y}`);
}
rig.depth = calm; rig.floor = flat;
// a lamp in one's face is worth a few steps more
rig.tight = (x) => (x < 6 ? 8 : 0);
stand(-20, 4); drag(); press('KeyD', 0.1); run(4);
assert.ok(rig.pos.x >= 6, `one comes ashore clear of the lamp: ${rig.pos.x}`);
console.log('looking about and setting off: all right');

// ---- walking, flying and back, with the same hands
rig.tight = () => 0;
const wheel = (n, d) => { for (let i = 0; i < n; i++) { send('wheel', { deltaY: d, deltaMode: 0, clientX: 640, clientY: 400 }); run(0.1); } run(1.5); };
const feet = () => rig.set({ position: [30, 2.65, 0], yaw: 0, pitch: 4, roll: 0, vfov: 60 }, 'walk');
feet(); press('Space', 2);
assert.ok(rig.mode === 'air' && rig.pos.y > 8 && Math.hypot(rig.pos.x - 30, rig.pos.z) < 0.01, `the space bar takes one straight up: ${rig.mode} ${rig.pos.toArray()}`);
run(3); const up = rig.pos.y, at = rig.pos.clone(); drag();
assert.ok(rig.pos.distanceTo(at) < 0.01 && rig.yaw > 5, 'in the air too a drag only turns the head');
rig.yaw = 0; press('KeyW', 2);
assert.ok(rig.pos.z < -10 && Math.abs(rig.pos.y - up) < 0.5, `and one flies level where one looks: ${rig.pos.toArray()}`);
press('KeyQ', 12);
assert.ok(rig.mode === 'walk' && Math.abs(rig.pos.y - 2.65) < 0.05, `down on the ground one walks: ${rig.mode} ${rig.pos.y}`);
rig.set({ position: [-40, 20, 0], yaw: 0, pitch: 0, roll: 0, vfov: 50 }, 'air'); press('KeyQ', 12);
assert.ok(rig.mode === 'air' && rig.pos.y > 1.2 && rig.pos.y < 2, `but over the river one skims it: ${rig.mode} ${rig.pos.y}`);
feet(); wheel(6, 120);
assert.ok(rig.mode === 'air' && rig.pos.y > 12 && rig.pos.z > 5 && rig.pitch < -4, `the wheel pulls one up and back: ${rig.pos.toArray()} ${rig.pitch}`);
feet(); rig.takeOff(); run(5);
assert.ok(rig.mode === 'air' && rig.pos.y > 25 && rig.pos.z > 30 && rig.pitch < -15, `taking off one sees where one stood: ${rig.pos.toArray()} ${rig.pitch}`);
rig.comeDown(); run(6);
assert.ok(rig.mode === 'walk' && Math.abs(rig.pos.y - 2.65) < 0.05 && Math.abs(rig.pos.x - 30) < 0.5, `and comes down before it: ${rig.pos.toArray()}`);
feet(); rig.takeOff(); run(0.5); send('keydown', { code: 'KeyD' }); run(2); send('keyup', { code: 'KeyD' }); run(1);
assert.ok(rig.pos.x > 40, 'a hand takes over from the climb');
void rig.fly({ position: [30, 200, 0], yaw: 0, pitch: 0, roll: 0, vfov: 50 }, 'walk', 6); run(2); assert.equal(rig.heading, 'walk'); rig.halt();
assert.ok(rig.mode === 'air' && !rig.flying, 'a flight can be broken off');

// a house 20 m high from z = -10 to -30, all along x
const house = (z) => z < -10 && z > -30;
rig.room = (_x, z) => !house(z); rig.over = (_x, z) => (house(z) ? 21 : -Infinity);
feet(); press('KeyW', 5);
assert.ok(rig.mode === 'walk' && rig.pos.z > -10.1 && rig.pos.z < -8, `nobody walks through a wall: ${rig.pos.toArray()}`);
feet(); rig.yaw = 40; press('KeyW', 6);
assert.ok(rig.pos.z > -10.1 && rig.pos.x > 40, `but along it: ${rig.pos.toArray()}`);
feet(); rig.walk(new Vector3(30, 1, -50));
let most = 0; for (let i = 0; i < 900; i++) { rig.update(1 / 60); most = Math.max(most, rig.pos.y); assert.ok(!house(rig.pos.z) || rig.pos.y > 21, `through the house at ${rig.pos.toArray()}`); }
assert.ok(rig.mode === 'walk' && Math.abs(rig.pos.z + 50) < 1 && Math.abs(rig.pos.y - 2.65) < 0.05, `to what lies behind it one is taken over the roof (${most}): ${rig.pos.toArray()}`);
for (const fast of [false, true]) {
  rig.set({ position: [30, 6, 60], yaw: 0, pitch: 0, roll: 0, vfov: 50 }, 'air');
  if (fast) send('keydown', { code: 'ShiftLeft' });
  send('keydown', { code: 'KeyW' });
  for (let i = 0; i < 60 * 14 && rig.pos.z > -40; i++) { rig.update(1 / 60); assert.ok(!house(rig.pos.z) || rig.pos.y > 21, `into the house at ${rig.pos.toArray()}`); }
  send('keyup', { code: 'KeyW' }); send('keyup', { code: 'ShiftLeft' }); run(1);
  assert.ok(rig.pos.z < -30, `one flies over a house that stands in the way: ${rig.pos.toArray()}`);
}
rig.set({ position: [30, 40, -20], yaw: 0, pitch: 0, roll: 0, vfov: 50 }, 'air'); press('KeyQ', 8);
assert.ok(rig.mode === 'air' && rig.pos.y > 22, `on its roof one stays in the air: ${rig.pos.y}`);
rig.room = () => true; rig.over = () => -Infinity;
// a thumb on the glass
feet(); rig.thumb.y = 0.3; run(4); rig.thumb.y = 0; const slow = -rig.pos.z; run(1);
feet(); rig.thumb.y = 1; run(4); rig.thumb.y = 0; run(1);
assert.ok(slow > 2 && slow < 8 && -rig.pos.z > 12, `the farther it pushes the faster one goes: ${slow}, ${-rig.pos.z}`);
rig.thumb.up = 1; run(1); rig.thumb.up = 0;
assert.equal(rig.mode, 'air', 'and it takes one up as well');
console.log('walking, flying and back: all right');
