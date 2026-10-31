// Tests for src/lib/ambient.ts (T2). Run with `node --test scripts/ambient.test.mjs`
// from site/ (Node 22.18+ or 24 strips the TypeScript types on import); `npm test`
// picks this file up through its scripts/*.test.mjs glob.
//
// Inputs are the real palettes in content/photography/content.json, hand-built
// swatch sets for the named cases, and a seeded random generator for the
// any-input property. Gamut and contrast are checked with an OKLab -> linear sRGB
// conversion written here, independent of the module's own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

import {
  AMBIENT_MAX_C,
  AMBIENT_MAX_L,
  AMBIENT_NEUTRAL,
  LIGHTNESS_OFFSET,
  ambient,
  ambientCss,
  oklchToHex,
  oklchToSrgb,
} from '../src/lib/ambient.ts';

const contentPath = fileURLToPath(new URL('../../content/photography/content.json', import.meta.url));
const content = JSON.parse(readFileSync(contentPath, 'utf8'));

// --- independent oracle -------------------------------------------------------
function oklabToLinear(L, a, b) {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}
function linearOf({ l, c, h }) {
  const r = (h * Math.PI) / 180;
  return oklabToLinear(l, c * Math.cos(r), c * Math.sin(r));
}
function relLuminance(lin) {
  const [r, g, b] = lin.map((v) => Math.min(1, Math.max(0, v)));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrastWithWhite(o) {
  return 1.05 / (relLuminance(linearOf(o)) + 0.05);
}

function assertClamped(o, label) {
  for (const k of ['l', 'c', 'h']) assert.ok(Number.isFinite(o[k]), `${label}: ${k} not finite: ${o[k]}`);
  assert.ok(o.l >= 0 && o.l <= AMBIENT_MAX_L, `${label}: L ${o.l} outside [0, ${AMBIENT_MAX_L}]`);
  assert.ok(o.c >= 0 && o.c <= AMBIENT_MAX_C, `${label}: C ${o.c} outside [0, ${AMBIENT_MAX_C}]`);
  assert.ok(o.h >= 0 && o.h < 360, `${label}: h ${o.h} outside [0, 360)`);
  for (const v of linearOf(o)) assert.ok(v >= -1e-6 && v <= 1 + 1e-6, `${label}: outside sRGB (${linearOf(o)})`);
  assert.ok(contrastWithWhite(o) >= 4.5, `${label}: white text contrast ${contrastWithWhite(o)} < 4.5`);
}

const white = { hex: '#ffffff', oklch: [1, 0, 0], weight: 1 };
const black = { hex: '#000000', oklch: [0, 0, 0], weight: 1 };

// --- the gate numbers -----------------------------------------------------------
// Raised from the handoff's 0.14 / 0.05 after the Hallstatt review of September 30
// (the room has to visibly change colour; a141423c).
test('clamp constants are the Hallstatt review values', () => {
  assert.equal(AMBIENT_MAX_L, 0.28);
  assert.equal(AMBIENT_MAX_C, 0.08);
});

// --- planted negative -------------------------------------------------------------
test('an all-white image yields an ambient at the clamp, not white', () => {
  // The palette an all-white file has: one swatch, #ffffff, all the pixels.
  for (const [label, sw] of [
    ['oklch and hex', white],
    ['hex only', { hex: '#ffffff', weight: 1 }],
    ['short hex', { hex: '#fff', weight: 1 }],
  ]) {
    const o = ambient([{ palette: [sw], area: 1 }]);
    assert.equal(o.l, AMBIENT_MAX_L, `${label}: L should sit at the clamp`);
    assert.equal(o.c, 0, `${label}: white has no chroma`);
    assert.notEqual(oklchToHex(o), '#ffffff', label);
    assert.equal(oklchToHex(o), '#292929', label);
    assertClamped(o, label);
  }
  // Warm white keeps its hue but not its lightness.
  const warm = ambient([{ palette: [{ hex: '#fff4e0', weight: 1 }], area: 1 }]);
  assert.equal(warm.l, AMBIENT_MAX_L);
  assert.ok(warm.c > 0 && warm.h > 60 && warm.h < 90, `warm white hue ${warm.h}, c ${warm.c}`);
});

test('black passes through below the clamp (the function is not a constant)', () => {
  const o = ambient([{ palette: [black], area: 1 }]);
  assert.equal(o.l, 0);
  assert.equal(o.c, 0);
  const mid = ambient([{ palette: [white], area: 1 }, { palette: [black], area: 1 }]);
  assert.equal(mid.l, AMBIENT_MAX_L, 'mean L 0.5 is still above the ceiling');
  // #050505 is OKLab L 0.115, below the ceiling, so it comes through less only the
  // ground-tone offset.
  const dark = ambient([{ palette: [{ hex: '#050505', weight: 1 }], area: 1 }]);
  const want = 0.1149 - LIGHTNESS_OFFSET;
  assert.ok(Math.abs(dark.l - want) < 0.001, `#050505 should come through at L near ${want}, got ${dark.l}`);
});

// --- real palettes ------------------------------------------------------------------
test('every photo in content.json has 3 to 6 swatches with weights summing to 1', () => {
  assert.ok(content.photos.length > 0, 'content.json has photos');
  for (const p of content.photos) {
    assert.ok(p.palette.length >= 3 && p.palette.length <= 6, `${p.id}: ${p.palette.length} swatches`);
    const sum = p.palette.reduce((s, x) => s + x.weight, 0);
    assert.ok(Math.abs(sum - 1) <= 1e-6, `${p.id}: weights sum to ${sum}`);
    for (const s of p.palette) {
      assert.match(s.hex, /^#[0-9a-f]{6}$/);
      assert.equal(s.oklch.length, 3);
      assert.ok(s.weight > 0, `${p.id}: zero-weight swatch ${s.hex}`);
    }
  }
});

test('every real photo, every trip and the whole set stay inside the clamps', () => {
  const byTrip = new Map();
  for (const p of content.photos) {
    const o = ambient([{ palette: p.palette, area: 1 }]);
    assertClamped(o, p.id);
    if (!byTrip.has(p.trip)) byTrip.set(p.trip, []);
    byTrip.get(p.trip).push({ palette: p.palette, area: p.width * p.height });
  }
  for (const [trip, set] of byTrip) assertClamped(ambient(set), trip);
  assertClamped(ambient(content.photos.map((p) => ({ palette: p.palette, area: 1 }))), 'all photos');
});

// --- blend behaviour ------------------------------------------------------------------
test('mixed hues blend toward neutral; a coherent set keeps its hue', () => {
  const red = { oklch: [0.6, 0.2, 30], hex: '#e0503c', weight: 1 };
  const cyan = { oklch: [0.6, 0.2, 210], hex: '#00a3b4', weight: 1 };
  const mixed = ambient([{ palette: [red], area: 1 }, { palette: [cyan], area: 1 }]);
  assert.ok(mixed.c < 1e-6, `opposite hues should cancel, c = ${mixed.c}`);
  const greens = ambient([
    { palette: [{ oklch: [0.4, 0.08, 138], hex: '#345429', weight: 0.6 }, { oklch: [0.13, 0.005, 165], hex: '#060807', weight: 0.4 }], area: 2 },
    { palette: [{ oklch: [0.63, 0.16, 140], hex: '#4da037', weight: 1 }], area: 1 },
  ]);
  assert.ok(greens.h > 120 && greens.h < 160, `coherent green set hue ${greens.h}`);
  assert.ok(greens.c > 0.02, `coherent set keeps chroma, c = ${greens.c}`);
});

test('visible area weights the blend; zero area contributes nothing; units do not matter', () => {
  const red = { palette: [{ oklch: [0.6, 0.2, 30], weight: 1 }], area: 3 };
  const blue = { palette: [{ oklch: [0.6, 0.2, 260], weight: 1 }], area: 1 };
  const o = ambient([red, blue]);
  const dRed = Math.abs(((o.h - 30 + 540) % 360) - 180);
  const dBlue = Math.abs(((o.h - 260 + 540) % 360) - 180);
  assert.ok(dRed < dBlue, `3:1 red over blue should lean red, h = ${o.h}`);
  assert.deepEqual(ambient([red, { ...blue, area: 0 }]), ambient([red]));
  const scaled = ambient([{ ...red, area: 3e6 }, { ...blue, area: 1e6 }]);
  for (const k of ['l', 'c', 'h']) assert.ok(Math.abs(scaled[k] - o[k]) < 1e-9, k);
});

test('swatch weights are relative within a photo', () => {
  const a = ambient([{ palette: [{ oklch: [0.5, 0.1, 40], weight: 0.25 }, { oklch: [0.5, 0.1, 200], weight: 0.75 }], area: 1 }]);
  const b = ambient([{ palette: [{ oklch: [0.5, 0.1, 40], weight: 1 }, { oklch: [0.5, 0.1, 200], weight: 3 }], area: 1 }]);
  for (const k of ['l', 'c', 'h']) assert.ok(Math.abs(a[k] - b[k]) < 1e-12, k);
});

test('nothing usable in view returns the neutral ambient', () => {
  for (const input of [
    [],
    null,
    undefined,
    [{ palette: [], area: 1 }],
    [{ palette: [white], area: 0 }],
    [{ palette: [white], area: -5 }],
    [{ palette: [white], area: NaN }],
    [{ palette: [{ hex: 'not-a-colour', weight: 1 }], area: 1 }],
    [{ palette: [{ ...white, weight: 0 }], area: 1 }],
    [{ palette: [null], area: 1 }],
  ]) {
    assert.deepEqual(ambient(input), { ...AMBIENT_NEUTRAL }, JSON.stringify(input));
  }
});

// --- any input ------------------------------------------------------------------------
function mulberry32(seed) {
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test('any input: 20000 random sets, including garbage, stay finite and clamped', () => {
  const rnd = mulberry32(20250224);
  const pick = (xs) => xs[Math.floor(rnd() * xs.length)];
  const weird = [NaN, Infinity, -Infinity, -1, 0, 1e308, -1e308, 5e-324, 2, 1.5, 400, -720];
  const num = (lo, hi) => (rnd() < 0.08 ? pick(weird) : lo + rnd() * (hi - lo));
  const hex = () => '#' + Math.floor(rnd() * 0x1000000).toString(16).padStart(6, '0');
  function swatch() {
    const r = rnd();
    if (r < 0.03) return pick([null, undefined, {}, 'x', 7]);
    const s = {};
    if (rnd() < 0.9) s.hex = rnd() < 0.05 ? pick(['#12', 'zzzzzz', '', '#abc', '#ABCDEF', 42]) : hex();
    if (rnd() < 0.8) s.oklch = rnd() < 0.05 ? pick([[], [0.5], [0.5, 0.1], 'oklch', [NaN, 0, 0]]) : [num(0, 1), num(0, 0.4), num(0, 360)];
    if (rnd() < 0.97) s.weight = num(0, 1);
    return s;
  }
  let nonNeutral = 0;
  for (let i = 0; i < 20000; i++) {
    const n = Math.floor(rnd() * 6);
    const set = Array.from({ length: n }, () =>
      rnd() < 0.02 ? pick([null, {}, { palette: null, area: 1 }]) : {
        palette: Array.from({ length: Math.floor(rnd() * 7) }, swatch),
        area: num(0, 2e6),
      },
    );
    const o = ambient(set);
    assertClamped(o, `case ${i}: ${JSON.stringify(set).slice(0, 300)}`);
    if (o.l !== AMBIENT_NEUTRAL.l || o.c !== 0) nonNeutral++;
  }
  assert.ok(nonNeutral > 10000, `most random sets should produce a real blend, got ${nonNeutral}`);
});

test('the most saturated sRGB colours at full lightness are clamped and gamut-mapped', () => {
  for (const hx of ['#ff0000', '#00ff00', '#0000ff', '#ffff00', '#00ffff', '#ff00ff']) {
    const o = ambient([{ palette: [{ hex: hx, weight: 1 }], area: 1 }]);
    assertClamped(o, hx);
    assert.equal(o.l, AMBIENT_MAX_L, hx);
    assert.ok(o.c > 0, `${hx} keeps some chroma`);
  }
});

test('CSS and hex output', () => {
  const o = ambient([{ palette: content.photos[0].palette, area: 1 }]);
  assert.match(ambientCss(o), /^oklch\(0\.\d{4} 0\.\d{4} \d{1,3}\.\d{2}\)$/);
  assert.match(oklchToHex(o), /^#[0-9a-f]{6}$/);
  const [r, g, b] = oklchToSrgb(o);
  assert.ok(Math.max(r, g, b) < 0.2, 'ambient is dark');
});
