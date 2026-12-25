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
let now = 0; // milliseconds, as events and frames tell them
const send = (k, e) => heard[k].forEach((f) => f({ pointerId: 1, button: 0, target: {}, timeStamp: now, deltaX: 0, deltaY: 0, deltaMode: 0, preventDefault() {}, ...e }));
const run = (s, fps = 60) => { for (let i = 0; i < s * fps; i++) { now += 1000 / fps; rig.update(1 / fps); } };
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
feet(); wheel(4, -120);
assert.ok(rig.mode === 'walk' && rig.pos.z < -4 && rig.pos.z > -12 && Math.abs(rig.pos.y - 2.65) < 0.05, `the wheel walks one on: ${rig.pos.toArray()}`);
feet(); wheel(6, 120);
assert.ok(rig.mode === 'walk' && rig.pos.z > 5 && rig.pos.z < 20, `and back, on one's feet: ${rig.mode} ${rig.pos.toArray()}`);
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

// ---- a trackpad, and nothing but a trackpad: two fingers push one on and turn, a hand pinches
const slide = (dx, dy, n = 20) => { for (let i = 0; i < n; i++) { const k = Math.sin(((i + 0.5) / n) * Math.PI) * 1.57; send('wheel', { deltaX: (dx / n) * k, deltaY: (dy / n) * k, wheelDelta: -3 * (dy / n) * k }); run(1 / 60); } run(1); };
const pinch = (d, n = 20) => { for (let i = 0; i < n; i++) { send('wheel', { deltaY: d / n, ctrlKey: true, clientX: 640, clientY: 400 }); run(1 / 60); } run(1.5); };
for (const mode of ['walk', 'air']) {
  const from = () => { feet(); if (mode === 'air') { rig.takeOff(); run(8); rig.pitch = 0; } return rig.pos.clone(); };
  let at = from(), yaw = rig.yaw;
  slide(0, 400);
  const far = at.z - rig.pos.z;
  assert.ok(rig.mode === mode && far > 4 && far < (mode === 'air' ? 80 : 9) && Math.abs(rig.yaw - yaw) < 0.01, `fingers that push away take one on (${mode}): ${rig.mode} ${far}`);
  slide(0, -400);
  assert.ok(rig.mode === mode && Math.abs(at.z - rig.pos.z) < far * 0.2, `and pulled in, back again: ${at.z - rig.pos.z}`);
  for (const dx of [300, -300]) {
    at = from(); yaw = rig.yaw; slide(dx, dx * 0.2);
    assert.ok(rig.pos.distanceTo(at) < 0.01 && rig.mode === mode && Math.sign(rig.yaw - yaw) === Math.sign(dx), `aside they turn and move nobody (${mode}): ${rig.pos.distanceTo(at)} ${rig.yaw - yaw}`);
  }
}
feet(); rig.takeOff(); run(8); rig.pitch = -30; for (let i = 0; i < 8; i++) slide(0, 400);
assert.ok(rig.mode === 'walk' && Math.abs(rig.pos.y - 2.65) < 0.05, `down where one looks, until one stands: ${rig.mode} ${rig.pos.y}`);
feet(); rig.takeOff(); run(8); rig.pitch = 30; const low = rig.pos.y; slide(0, 400);
assert.ok(rig.pos.y > low + 8, `and up where one looks: ${rig.pos.y - low}`);
feet(); pinch(-120); assert.ok(rig.mode === 'walk' && rig.pos.z < -3 && rig.pos.z > -12, `fingers spread: some steps forward: ${rig.pos.toArray()}`);
feet(); pinch(18, 4); assert.ok(rig.mode === 'walk' && rig.pos.z > 0.3, `a small pinch: a step back, on one's feet: ${rig.mode} ${rig.pos.z}`);
feet(); pinch(200); assert.ok(rig.mode === 'air' && rig.pos.y > 10 && rig.pos.z > 5, `a whole one: up and back: ${rig.mode} ${rig.pos.toArray()}`);
// a hedge across the way, 0.6 m thick and 12 m wide: round it, and not along a house that is as wide
for (const hedge of [true, false]) {
  rig.low = () => hedge;
  rig.room = (x, z) => !(z < -5 && z > -5.6 && x > 24 && x < 36);
  feet(); press('KeyW', 9);
  assert.ok(hedge ? rig.pos.z < -9 : rig.pos.z > -5.1, `${hedge ? 'one finds the way round a hedge' : 'before a house one stops'}: ${rig.pos.toArray()}`);
}
rig.room = () => true; rig.low = () => false;
// the finished part is a square: one comes down in it, and flies no farther than one still sees it
rig.yard = { cx: 0, cz: 0, half: 512 };
rig.set({ position: [30, 300, -400], yaw: 0, pitch: -10, roll: 0, vfov: 50 }, 'air'); press('KeyW', 120);
assert.ok(rig.pos.z < -1500 && rig.pos.z > -3000, `out there one gets slower and stops: ${rig.pos.z}`);
rig.comeDown(); run(12);
assert.ok(rig.mode === 'walk' && rig.pos.z >= -512, `and lands where it is finished: ${rig.pos.toArray()}`);
// in the middle of a harbor: to its shore if that is within reach, else one stays in the air
rig.yard = null;
for (const [wide, mode] of [[700, 'walk'], [1e6, 'air']]) {
  rig.floor = (x) => (x < wide ? -13 : 1); rig.depth = (x, _z, y) => (x < wide ? 0 - y : 0);
  rig.set({ position: [0, 60, 0], yaw: 0, pitch: -20, roll: 0, vfov: 50 }, 'air'); rig.comeDown(new Vector3(0, -13, -50)); run(12);
  assert.ok(rig.mode === mode && rig.pos.y > 2, `nobody comes down on the bed of the sea: ${rig.mode} ${rig.pos.toArray()}`);
}
rig.floor = flat; rig.depth = calm;
// a cliff 200 m high at z = -100: whoever pinches at it stays in the air before it, and does not come out on top
const plain = land.height, wall = (x, z) => (z < -100 ? 200 : ground(x));
land.height = wall; rig.floor = wall;
land.hit = (o, d, far) => { const p = new Vector3(); for (let t = 0.2; t < far; t += 0.4) if (p.copy(o).addScaledVector(d, t).y < wall(p.x, p.z)) return p; return null; };
rig.set({ position: [30, 20, 0], yaw: 0, pitch: 0, roll: 0, vfov: 50 }, 'air'); for (let i = 0; i < 8; i++) pinch(-150);
assert.ok(rig.mode === 'air' && rig.pos.z > -99 && rig.pos.z < -70 && rig.pos.y < 40, `before a cliff one stops: ${rig.mode} ${rig.pos.toArray()}`);
rig.comeDown(); run(8);
assert.ok(rig.mode === 'walk' && rig.pos.y < 5 && rig.pos.z > -100, `and comes down at its foot: ${rig.pos.toArray()}`);
land.height = plain; land.hit = () => null; rig.floor = flat;
// one click asks, two go there; however slow the pictures come
for (const fps of [60, 10, 2]) {
  const told = []; rig.onTap = (x, y, ask) => told.push(ask);
  const click = () => { send('pointerdown', { clientX: 500, clientY: 500 }); now += 80; send('pointerup', { clientX: 500, clientY: 500 }); };
  feet(); click(); run(1, fps); click(); now += 150; click(); run(1, fps);
  assert.deepEqual(told, [true, true, false], `one click asks, two go (${fps} pictures a second)`);
  // a key that went down and up between two pictures counts, and in a second one gets as far as on a fast machine
  feet(); send('keydown', { code: 'KeyW' }); now += 90; send('keyup', { code: 'KeyW' }); run(1, fps);
  assert.ok(rig.pos.z < -0.05 && rig.pos.z > -1.2, `a short press is a short step (${fps}): ${rig.pos.z}`);
  feet(); send('keydown', { code: 'KeyW' }); run(3, fps); send('keyup', { code: 'KeyW' }); run(1, fps);
  assert.ok(-rig.pos.z > 11 && -rig.pos.z < 14.5, `three seconds are three seconds (${fps}): ${rig.pos.z}`);
  feet(); send('keydown', { code: 'Space' }); now += 90; send('keyup', { code: 'Space' }); run(5, fps);
  assert.ok(rig.mode === 'air' && rig.pos.y > 10 && rig.pos.y < 14, `Space, however short, is flying (${fps}): ${rig.mode} ${rig.pos.y}`);
  // whoever wants to go on by hand need not sit through a flight
  rig.set({ position: [300, 400, 900], yaw: 0, pitch: -20, roll: 0, vfov: 45 }, 'stand');
  void rig.fly({ position: [30, 2.65, 0], yaw: 0, pitch: 4, roll: 0, vfov: 50 }, 'walk', 6.5); run(1, fps); send('keydown', { code: 'KeyW' }); run(2.5, fps); send('keyup', { code: 'KeyW' });
  assert.ok(!rig.flying && rig.mode === 'walk' && rig.pos.z < -2, `a key cuts the opening flight short (${fps}): ${rig.flying} ${rig.pos.toArray()}`);
}
console.log('a trackpad, and slow machines: all right');
