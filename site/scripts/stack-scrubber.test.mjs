// Tests for the stack scrubber (T5): src/components/stack/scrubber.ts and
// StackScrubber.astro. Run from site/ with `npm test` or
// `node --test scripts/stack-scrubber.test.mjs` (Node 22.18+ strips the types).
//
// These tests attach stack records to a copy of a real photo record in memory (the
// one real stack in content/photography/content.json, the Hallstatt lake's, is shown
// by StackSequence.astro, not by this scrubber). They read no frame or rendition, only
// content.json and the component's source. They check the component's contract: which
// mode a record produces, what the DOM contains, and that records which would
// present unbacked intermediates as a real stack are refused. They say nothing
// about any real stack. The render tests compile the real .astro file through
// Astro's own Vite pipeline and its container renderer.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  LADDER,
  StackRecordError,
  crossfade,
  nearestStop,
  planScrubber,
  planStops,
  revealClipPath,
  stepStop,
} from '../src/components/stack/scrubber.ts';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const content = JSON.parse(readFileSync(resolve(siteRoot, '../content/photography/content.json'), 'utf8'));

function intermediates(counts, id = 'stacktest') {
  return counts.map((n) => ({
    frames: n,
    file: `/photos/${id}/stack/${n}/960.webp`,
    width: 960,
    height: 640,
    sizes: [480, 960].map((w) => ({ w, avif: `/photos/${id}/stack/${n}/${w}.avif`, webp: `/photos/${id}/stack/${n}/${w}.webp` })),
  }));
}

const FULL = [1, 2, 4, 8, 16, 32, 64, 128, 204];
const realFrames = () => ({
  frames: 204, method: 'mean', frames_source: 'frames-on-disk', frames_available: true, reconstructed: false,
  intermediates: intermediates(FULL),
});
const framesMissing = () => ({ frames: 204, method: 'mean', frames_source: 'jack', frames_available: false, reconstructed: true });

// --- ladder and modes ---------------------------------------------------------------

test('the ladder is 1, 2, 4 ... 128, then all', () => {
  assert.deepEqual([...LADDER], [1, 2, 4, 8, 16, 32, 64, 128]);
  assert.deepEqual(planStops(204), FULL);
  assert.deepEqual(planStops(354), [1, 2, 4, 8, 16, 32, 64, 128, 354]);
  assert.deepEqual(planStops(128), [1, 2, 4, 8, 16, 32, 64, 128]);
  assert.deepEqual(planStops(2), [1, 2]);
  assert.deepEqual(planStops(68), [1, 2, 4, 8, 16, 32, 68]);
  for (const bad of [1, 0, 2.5, NaN, undefined, '12']) assert.throws(() => planStops(bad), StackRecordError);
});

test('frames on file: the full ladder, no notice', () => {
  const plan = planScrubber(realFrames());
  assert.equal(plan.mode, 'frames');
  assert.equal(plan.reconstructed, false);
  assert.equal(plan.notice, null);
  assert.deepEqual(plan.stops.map((s) => s.frames), FULL);
  assert.deepEqual(plan.stops.map((s) => s.tick), ['1', '2', '4', '8', '16', '32', '64', '128', 'all']);
  assert.equal(plan.stops[0].label, '1 frame');
  assert.equal(plan.stops[4].label, '16 frames');
  assert.equal(plan.stops[8].label, 'all 204 frames');
});

test('planted negative: frames missing gives the labelled reveal and no intermediate', () => {
  for (const rec of [framesMissing(), { frames: 204, method: 'mean', frames_available: false }, { frames: 204, method: 'mean' }]) {
    const plan = planScrubber(rec);
    assert.equal(plan.mode, 'reconstructed-reveal');
    assert.equal(plan.reconstructed, true);
    assert.deepEqual(plan.stops, []);
    assert.match(plan.notice, /^Reconstruction\. The 204 frames stacked for this photograph are not available/);
    assert.match(plan.notice, /only an illustration\. It uncovers the finished image instead of showing the frames accumulate\./);
  }
  assert.match(planScrubber(framesMissing()).notice, /frame count comes from the photographer, not from the files\.$/);
});

test('planted negative: intermediates without frames are refused unless marked reconstructed', () => {
  const unbacked = { frames: 204, method: 'mean', frames_available: false, intermediates: intermediates(FULL) };
  assert.throws(() => planScrubber(unbacked), /refusing to present them as the real stack/);
  assert.throws(() => planScrubber({ ...unbacked, reconstructed: false }), /refusing/);
  delete unbacked.frames_available;
  assert.throws(() => planScrubber(unbacked), /refusing/);
  const simulated = planScrubber({ ...unbacked, reconstructed: true });
  assert.equal(simulated.mode, 'reconstructed-frames');
  assert.match(simulated.notice, /^Reconstruction\. These steps are simulated; the 204 real frames are not available\.$/);
});

test('inconsistent records are refused', () => {
  const r = realFrames();
  assert.throws(() => planScrubber({ ...r, reconstructed: true }), /cannot both be true/);
  assert.throws(() => planScrubber({ ...r, intermediates: intermediates([1, 2, 4, 8, 16, 32, 64, 204]) }), /expected \[1,2,4,8,16,32,64,128,204\]/);
  assert.throws(() => planScrubber({ ...r, intermediates: [] }), /expected/);
  assert.throws(() => planScrubber({ ...r, intermediates: intermediates([2, 1]) }), /increasing/);
  assert.throws(() => planScrubber({ ...r, intermediates: intermediates([1, 205]) }), /outside 1\.\.204/);
  assert.throws(() => planScrubber({ ...r, frames: 1 }), /at least 2/);
  assert.throws(() => planScrubber(undefined), /no stack record/);
  const noFile = realFrames();
  noFile.intermediates[3].file = '';
  assert.throws(() => planScrubber(noFile), /no file/);
});

// --- crossfade, stepping, reveal geometry ------------------------------------------

test('crossfade: one opaque layer at a stop, two blending between stops', () => {
  assert.deepEqual(crossfade(0, 9), [1, 0, 0, 0, 0, 0, 0, 0, 0]);
  assert.deepEqual(crossfade(8, 9), [0, 0, 0, 0, 0, 0, 0, 0, 1]);
  const mid = crossfade(3.25, 9);
  assert.equal(mid[3], 1);
  assert.ok(Math.abs(mid[4] - 0.25) < 1e-12);
  assert.equal(mid.filter((o) => o > 0).length, 2);
  for (let k = 0; k <= 160; k++) {
    const p = k / 20;
    const o = crossfade(p, 9);
    const i = Math.floor(p);
    // Layer i is opaque, layer i + 1 (drawn above it) carries the fraction, nothing else shows.
    assert.equal(o[i], 1, `p=${p}`);
    if (i < 8) assert.ok(Math.abs(o[i + 1] - (p - i)) < 1e-12, `p=${p}`);
    assert.equal(o.filter((x, j) => j !== i && j !== i + 1 && x !== 0).length, 0, `p=${p}`);
  }
  assert.deepEqual(crossfade(-4, 3), [1, 0, 0]);
  assert.deepEqual(crossfade(99, 3), [0, 0, 1]);
  assert.deepEqual(crossfade(NaN, 3), [1, 0, 0]);
  assert.deepEqual(crossfade(0, 0), []);
});

test('stops: release settles on the nearest, keys step one stop', () => {
  assert.equal(nearestStop(3.49, 9), 3);
  assert.equal(nearestStop(3.5, 9), 4);
  assert.equal(nearestStop(-1, 9), 0);
  assert.equal(nearestStop(12, 9), 8);
  assert.equal(stepStop(2, 1, 9), 3);
  assert.equal(stepStop(2.3, 1, 9), 3);
  assert.equal(stepStop(2.3, -1, 9), 2);
  assert.equal(stepStop(2, -1, 9), 1);
  assert.equal(stepStop(8, 1, 9), 8);
  assert.equal(stepStop(0, -1, 9), 0);
});

test('radial reveal reaches the farthest corner exactly at the end', () => {
  assert.equal(revealClipPath(1, 1.5), 'none');
  assert.equal(revealClipPath(0, 1.5), 'circle(0.000% at 50.000% 50.000%)');
  // Centre: farthest corner at half the diagonal; circle() % is relative to diagonal / sqrt 2.
  const m = /circle\(([\d.]+)% at/.exec(revealClipPath(0.999999, 1.5));
  assert.ok(Math.abs(Number(m[1]) - 100 / Math.SQRT2) < 0.01, m[1]);
  // Off-centre: the radius grows to reach the far corner.
  const off = /circle\(([\d.]+)% at 20\.000% 30\.000%\)/.exec(revealClipPath(0.999999, 2, [0.2, 0.3]));
  const far = Math.hypot(0.8 * 2, 0.7);
  const ref = Math.hypot(2, 1) / Math.SQRT2;
  assert.ok(Math.abs(Number(off[1]) - (far / ref) * 100) < 0.01, off[1]);
  const half = /circle\(([\d.]+)%/.exec(revealClipPath(0.5, 1.5));
  assert.ok(Math.abs(Number(half[1]) - 50 / Math.SQRT2) < 0.01);
});

// --- the real .astro component, compiled and rendered ---------------------------------

describe('StackScrubber.astro render', () => {
  let server;
  let container;
  let Component;
  const photo = structuredClone(content.photos[0]);

  before(async () => {
    process.env.ASTRO_TELEMETRY_DISABLED = '1';
    const { createServer } = await import('vite');
    const { getViteConfig } = await import('astro/config');
    const { experimental_AstroContainer } = await import('astro/container');
    const config = await getViteConfig({ root: siteRoot }, { root: siteRoot, logLevel: 'error' })({ mode: 'test', command: 'serve' });
    // Compile only: leave out Astro's dev request handler ('astro:server'), which would start
    // building a dev app in the background that this test never serves.
    const plugins = (config.plugins ?? []).flat(Infinity).filter((p) => p && p.name !== 'astro:server');
    server = await createServer({
      ...config,
      plugins,
      root: siteRoot,
      configFile: false,
      logLevel: 'error',
      appType: 'custom',
      server: { ...(config.server ?? {}), middlewareMode: true, hmr: false, ws: false },
    });
    Component = (await server.ssrLoadModule('/src/components/stack/StackScrubber.astro')).default;
    container = await experimental_AstroContainer.create();
  });

  after(async () => {
    await server?.close();
  });

  // The dev renderer appends the component's own <script src=".../components/stack/...">; drop it
  // so assertions about image URLs see only the markup.
  const render = async (stack, extra = {}) =>
    (await container.renderToString(Component, { props: { photo: { ...photo, ...extra, stack } } }))
      .replace(/<script type="module" src="[^"]*StackScrubber\.astro\?astro&type=script[^"]*"><\/script>/g, '');

  test('frames on file: nine layers, first opaque, no reconstruction label', async () => {
    const html = await render(realFrames());
    assert.match(html, /data-mode="frames"/);
    assert.match(html, /data-reconstructed="false"/);
    const layers = [...html.matchAll(/<picture class="stack__layer[^"]*"[^>]*data-frames="(\d+)"[^>]*style="opacity:([\d.]+)"/g)];
    assert.deepEqual(layers.map((m) => Number(m[1])), FULL);
    assert.deepEqual(layers.map((m) => Number(m[2])), [1, 0, 0, 0, 0, 0, 0, 0, 0]);
    assert.doesNotMatch(html, /data-stack-notice/);
    assert.doesNotMatch(html, /Reconstruction/);
    assert.match(html, /srcset="\/photos\/stacktest\/stack\/16\/480\.avif 480w, \/photos\/stacktest\/stack\/16\/960\.avif 960w"/);
    assert.match(html, /aria-valuetext="1 frame"/);
    assert.match(html, /max="8"/);
    const ticks = [...html.matchAll(/<li[^>]*>([^<]+)<\/li>/g)].map((m) => m[1]);
    assert.deepEqual(ticks, ['1', '2', '4', '8', '16', '32', '64', '128', 'all']);
  });

  test('planted negative: frames missing renders the label in the DOM and no intermediate', async () => {
    const html = await render(framesMissing());
    assert.match(html, /data-mode="reconstructed-reveal"/);
    assert.match(html, /data-reconstructed="true"/);
    const notice = /<p class="stack__notice[^"]*"[^>]*data-stack-notice[^>]*>([\s\S]*?)<\/p>/.exec(html);
    assert.ok(notice, 'the reconstruction label is in the DOM');
    assert.match(notice[1], /Reconstruction\. The 204 frames stacked for this photograph are not available/);
    assert.doesNotMatch(notice[0], /hidden|display:\s*none|visibility|sr-only/);
    assert.doesNotMatch(html, /stack__layer/);
    assert.doesNotMatch(html, /\/photos\/[^"\s]*\/stack\//, 'no intermediate URL of any kind');
    // The one image is the photo's own final rendition, behind the radial clip.
    const reveal = /<picture class="stack__reveal[^"]*" style="clip-path:([^"]+)"/.exec(html);
    assert.ok(reveal, 'radial reveal present');
    assert.equal(reveal[1], 'none', 'starts fully revealed: the photograph shows at once');
    for (const s of photo.renditions.sizes) assert.ok(html.includes(`${s.avif} ${s.w}w`), s.avif);
    assert.match(html, /aria-valuetext="reveal 100 percent, illustration"/);
    // The slider, its readout and the picture's name claim no frame counts (the notice states the total).
    const controls = /<div class="stack__controls[\s\S]*<\/div>/.exec(html)[0];
    assert.doesNotMatch(controls, /frame/i, 'the reveal controls claim no frame counts');
    assert.doesNotMatch(controls, /stack__ticks/);
    assert.doesNotMatch(/aria-label="([^"]*)"/.exec(html)[1], /frame/i);
  });

  test('simulated intermediates are crossfaded and labelled', async () => {
    const html = await render({ frames: 354, method: 'startrail', frames_available: false, reconstructed: true, intermediates: intermediates([1, 2, 4]) });
    assert.match(html, /data-mode="reconstructed-frames"/);
    assert.match(html, /data-stack-notice[^>]*>\s*Reconstruction\. These steps are simulated; the 354 real frames are not available\./);
    assert.match(html, /stacked, reconstruction/);
  });

  test('an unbacked, unlabelled record fails the render (and so the build)', async () => {
    await assert.rejects(render({ frames: 204, method: 'mean', frames_available: false, intermediates: intermediates(FULL) }), /refusing to present them as the real stack/);
  });

  test('rejected and uncleared-friends photos render nothing', async () => {
    assert.equal((await render(framesMissing(), { curation: 'reject' })).trim(), '');
    assert.equal((await render(realFrames(), { people: 'friends-uncleared' })).trim(), '');
  });

  test('no camera body is rendered', async () => {
    for (const rec of [realFrames(), framesMissing()]) {
      const html = await render(rec);
      assert.doesNotMatch(html, /NIKON|D7500|D7100/i);
    }
  });
});
