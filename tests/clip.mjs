// A clip keeps one size however the page's canvas changes (viewer/src/clip.ts):  node --experimental-strip-types tests/clip.mjs
import assert from 'node:assert/strict';
import { Clip, clipSize, filling } from '../viewer/src/clip.ts';

// the window's own pixels where they are few, 2560 at most, always even
assert.deepEqual(clipSize(1280, 720, 1), [1280, 720]);
assert.deepEqual(clipSize(1720, 937, 2), [2560, 1394]);
assert.deepEqual(clipSize(393, 851, 2), [786, 1702]);
for (let w = 301; w < 3000; w += 97) for (const r of [1, 1.25, 1.5, 2]) { const [a, b] = clipSize(w, 777, r); assert(a % 2 === 0 && b % 2 === 0 && Math.max(a, b) <= 2560); }

// the same shape is taken whole, at whatever size; another loses its margins, evenly, and nothing is drawn out
assert.deepEqual(filling(3096, 1686, 3096, 1686), [0, 0, 3096, 1686]);
assert.deepEqual(filling(1000, 500, 2000, 1000), [0, 0, 1000, 500]);
assert.deepEqual(filling(1000, 1000, 2000, 1000), [0, 250, 1000, 500]);
assert.deepEqual(filling(3000, 1000, 1000, 1000), [1000, 0, 1000, 1000]);

// what goes to the encoder stays as large as it was, though the page's canvas is made smaller, larger and of another shape
const laid = [], canvas = { width: 0, height: 0, captureStream: () => ({ addTrack() {} }), getContext: () => ({ canvas, drawImage: (_, ...a) => laid.push(a) }) };
Object.assign(globalThis, { innerWidth: 1720, innerHeight: 937, devicePixelRatio: 2, document: { createElement: () => canvas } });
globalThis.MediaRecorder = class { state = 'inactive'; start() { this.state = 'recording'; } stop() { this.state = 'inactive'; this.ondataavailable({ data: new Blob(['x']) }); this.onstop(); } };
const page = { width: 3440, height: 1874 }, clip = new Clip(page, 'video/mp4;codecs=avc1.640033', null);
clip.start();
for (const [w, h] of [[3440, 1874], [3096, 1686], [3440, 1874], [1200, 1200], [0, 0]]) { Object.assign(page, { width: w, height: h }); clip.frame(); assert.deepEqual([canvas.width, canvas.height], [2560, 1394]); }
assert.equal(laid.length, 4); // (nothing of a canvas without a size)
for (const [, , , , ...to] of laid) assert.deepEqual(to, [0, 0, 2560, 1394]);
const file = await clip.stop();
assert.equal(file.type, 'video/mp4;codecs=avc1.640033');
assert.equal(clip.ending, 'mp4');
console.log('clip: one size from the first frame to the last');
