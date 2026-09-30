// Tests for the analytics (T16): src/analytics/{analytics.ts,*.astro} and content.json's
// `analytics`, written by pipeline/stats.py. Run from site/ with `npm test` or
// `node --test scripts/analytics.test.mjs` (Node 22.18+ strips types).
//
// The real-data tests read the committed content set. Every photo there has
// time.correction_source `none`, so the real clock places nothing and says how many
// photographs it left off. The planted tests change an in-memory copy of the real
// photos (a clock relabelled `manual`, which is the camera's own reading and not a
// real correction; a forged clock entry; a planted camera name; an EXIF field dropped,
// including GATE-A's string f-number run through the real build.exposure_for) and say
// so in their names. The differential tests run the real Python CLI (python -m pipeline.stats) on
// a planted copy and require the TypeScript recomputation to agree with it. The render
// tests compile the real .astro files through Astro's own Vite pipeline and container
// renderer, as the journey-numbers tests do.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  AnalyticsDataError,
  computeAnalytics,
  contentAnalytics,
  coverageProblems,
  dialPoint,
  formatSeconds,
  lensName,
  readAnalytics,
} from '../src/analytics/analytics.ts';
import { content, displayable, withheldReasons } from '../src/lib/content.ts';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const repoRoot = resolve(siteRoot, '..');
const clone = (x) => JSON.parse(JSON.stringify(x));
const REAL = content.analytics;
const PYTHON = join(repoRoot, 'pipeline/.venv/bin/python');
const HAVE_PYTHON = existsSync(PYTHON);
const CAMERAS = [...new Set(content.photos.map((p) => p.exposure.camera))];

/** The real photos with the given ids relabelled `manual` (planted). */
function plantedManual(ids) {
  const photos = clone(content.photos);
  for (const p of photos) if (ids.includes(p.id)) p.time.correction_source = 'manual';
  return photos;
}

/** The real photos with hallstatt-feb's exposure run through the real build.exposure_for with a string f-number (GATE-A, build.py:167). */
function plantedStringFnumber() {
  const photos = clone(content.photos);
  const p = photos.find((q) => q.id === 'hallstatt-feb-20250224-001');
  const x = p.exposure;
  const e = { exposure_time: x.shutter_s, fnumber: 'f/7.1', iso: x.iso, focal: x.focal_mm, focal35: x.focal_35mm, model: x.camera, lens: x.lens };
  const r = spawnSync(PYTHON, ['-c', 'import json,sys\nfrom pipeline.build import exposure_for\nprint(json.dumps(exposure_for(json.load(sys.stdin))))'], {
    cwd: repoRoot,
    encoding: 'utf8',
    input: JSON.stringify(e),
    env: { ...process.env, PYTHONPATH: repoRoot },
  });
  assert.equal(r.status, 0, r.stderr);
  p.exposure = JSON.parse(r.stdout);
  assert.ok(!('iso' in p.exposure) && !('focal_35mm' in p.exposure) && 'shutter_s' in p.exposure);
  return photos;
}

/** The Python pipeline's analytics for a photo list, via the real CLI. */
function pythonAnalytics(photos) {
  const dir = mkdtempSync(join(tmpdir(), 't16-stats-'));
  try {
    const file = join(dir, 'planted-content.json');
    writeFileSync(file, JSON.stringify({ ...content, photos }));
    const r = spawnSync(PYTHON, ['-m', 'pipeline.stats', '--content', file], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, PYTHONPATH: repoRoot },
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

describe('real content set', () => {
  test('content.json analytics agree with the photos, recomputed in TypeScript', () => {
    assert.doesNotThrow(() => contentAnalytics());
    assert.doesNotThrow(() => readAnalytics(REAL, content.photos));
  });

  test('the analysed set is exactly what the site displays', () => {
    assert.deepEqual(REAL.basis.photos, displayable().map((p) => p.id));
    assert.equal(REAL.basis.photos.length, 14);
  });

  test('no photo has a corrected clock, so none is placed and all 14 are counted as left off', () => {
    assert.ok(content.photos.every((p) => p.time.correction_source === 'none'));
    assert.deepEqual(REAL.exposure_clock.included, []);
    assert.equal(REAL.exposure_clock.excluded.reduce((n, e) => n + e.photos.length, 0), 14);
    assert.deepEqual(REAL.exposure_clock.excluded_by_reason, { 'correction_source none': 14 });
    assert.deepEqual(REAL.exposure_clock.coverage, { counted: 0, of: 14, missing: content.photos.map((p) => p.id) });
    assert.deepEqual(REAL.histograms.hour_of_day.counts, new Array(24).fill(0));
  });

  test('every number states its coverage, and on the real set every EXIF number covers all 13 exposures', () => {
    assert.deepEqual(coverageProblems(REAL), []);
    for (const e of REAL.exposure_ledger.entries) assert.deepEqual(e.coverage, { counted: 13, of: 13, missing: [] }, e.id);
    for (const h of [REAL.histograms.focal_35mm, REAL.histograms.lens]) assert.deepEqual(h.coverage, { counted: 13, of: 13, missing: [] });
  });

  test('the camera body is not in the analytics', () => {
    assert.deepEqual(CAMERAS, ['NIKON D7500']);
    const text = JSON.stringify(REAL);
    for (const c of CAMERAS) assert.ok(!text.includes(c));
    assert.ok(!text.includes('D7500'));
  });
});

describe('planted', () => {
  test('planted manual clocks: TypeScript places exactly those photos, and the stale content.json analytics are refused', () => {
    const photos = plantedManual(['hallstatt-apr-20250427-001', 'mallorca-20250406-001']);
    const a = computeAnalytics(photos);
    assert.deepEqual(
      a.exposure_clock.included.map((e) => [e.id, e.local]),
      [
        ['hallstatt-apr-20250427-001', '00:42:33'],
        ['mallorca-20250406-001', '20:52:11'],
      ],
    );
    assert.equal(a.exposure_clock.excluded.reduce((n, e) => n + e.photos.length, 0), 12);
    assert.throws(() => readAnalytics(REAL, photos), (e) => {
      assert.ok(e instanceof AnalyticsDataError);
      assert.match(e.message, /exposure_clock\.included/);
      return true;
    });
  });

  test('planted negative: a clock entry for a photo whose clock is not corrected is refused', () => {
    const forged = clone(REAL);
    forged.exposure_clock.included.push({
      id: 'hallstatt-apr-20250427-001',
      photos: ['hallstatt-apr-20250427-001'],
      local: '00:42:33',
      minute: 42.55,
      correction_source: 'none',
      shutter_s: 30,
    });
    forged.exposure_clock.excluded = forged.exposure_clock.excluded.filter((e) => e.id !== 'hallstatt-apr-20250427-001');
    assert.throws(() => readAnalytics(forged, content.photos), AnalyticsDataError);
  });

  test('planted negative: a left-off count changed by hand is refused', () => {
    const forged = clone(REAL);
    forged.histograms.hour_of_day.excluded = 0;
    assert.throws(() => readAnalytics(forged, content.photos), /hour_of_day\.excluded/);
  });

  test('planted: a stale content.json that does not record a dropped ISO is refused', () => {
    const photos = clone(content.photos);
    delete photos.find((p) => p.id === 'hallstatt-feb-20250224-001').exposure.iso;
    assert.throws(() => readAnalytics(REAL, photos), (e) => {
      assert.ok(e instanceof AnalyticsDataError);
      assert.match(e.message, /exposure_ledger\.entries\[3\]\.coverage\.counted: content\.json has 13, the photos give 12/);
      assert.match(e.message, /highest-iso|entries\[3\]\.value/);
      return true;
    });
    const a = computeAnalytics(photos);
    const iso = a.exposure_ledger.entries.find((x) => x.id === 'highest-iso');
    assert.deepEqual([iso.value, iso.coverage], [4000, { counted: 12, of: 13, missing: ['hallstatt-feb-20250224-001'] }]);
  });

  test('planted: coverage stripped from an entry, or naming a photo outside the set, is refused', () => {
    const noCov = clone(REAL);
    delete noCov.exposure_ledger.entries[2].coverage;
    assert.throws(() => readAnalytics(noCov, content.photos), /longest-exposure|entries\[2\]\.coverage/);
    const a = computeAnalytics(content.photos);
    a.histograms.lens.coverage = { counted: 12, of: 13, missing: ['not-a-photo'] };
    assert.match(coverageProblems(a).join('; '), /histograms\.lens: coverage names not-a-photo/);
  });

  test('planted: each crop is placed by its own clock, whichever comes first by id', () => {
    for (const [placed, left] of [
      ['wyoming-20250809-001', 'wyoming-20250809-002'],
      ['wyoming-20250809-002', 'wyoming-20250809-001'],
    ]) {
      const a = computeAnalytics(plantedManual([placed]));
      assert.deepEqual(a.exposure_clock.included.map((e) => [e.id, e.frame, e.photos]), [[placed, 'wyoming-20250809-001', [placed]]]);
      assert.ok(a.exposure_clock.excluded.some((e) => e.photos.includes(left) && e.reason === 'correction_source none'));
      assert.equal(a.exposure_clock.coverage.counted, 1);
    }
  });

  test('planted: crops of one exposure that disagree on an EXIF field stop the analytics', () => {
    const photos = clone(content.photos);
    photos.find((p) => p.id === 'wyoming-20250809-002').exposure.iso = 800;
    assert.throws(() => computeAnalytics(photos), /disagree on exposure\.iso/);
  });

  test('planted reject leaves the analysed set, the clock and the composition', () => {
    const photos = plantedManual(['hallstatt-apr-20250427-001']);
    photos.find((p) => p.id === 'hallstatt-apr-20250427-001').curation = 'reject';
    const a = computeAnalytics(photos);
    assert.ok(!a.basis.photos.includes('hallstatt-apr-20250427-001'));
    assert.deepEqual(a.exposure_clock.included, []);
    assert.ok(!a.composition.photos_segmented.includes('hallstatt-apr-20250427-001'));
    assert.equal(a.basis.left_out, 1);
  });
});

describe('the Python stage and the site agree', { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, () => {
  test('on a planted copy with four manual clocks (two crops of one frame among them)', () => {
    const photos = plantedManual(['hallstatt-apr-20250427-001', 'abisko-20250322-002', 'wyoming-20250809-001', 'wyoming-20250809-002']);
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    assert.deepEqual(py.exposure_clock.included.map((e) => e.photos.length), [1, 2, 1]);
  });

  test("on GATE-A's string f-number through build.exposure_for: both name the frame without ISO or focal length", () => {
    const photos = plantedStringFnumber();
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    const iso = py.exposure_ledger.entries.find((e) => e.id === 'highest-iso');
    assert.deepEqual(iso.coverage, { counted: 12, of: 13, missing: ['hallstatt-feb-20250224-001'] });
    assert.deepEqual(py.histograms.focal_35mm.coverage.missing, ['hallstatt-feb-20250224-001']);
  });

  test('on planted gaps: a frame without a shutter time, a crop placed alone, a missing correction_source', () => {
    const photos = plantedManual(['wyoming-20250809-002', 'mallorca-20250406-001']);
    delete photos.find((p) => p.id === 'abisko-20250322-002').exposure.shutter_s;
    delete photos.find((p) => p.id === 'morocco-20250403-001').time.correction_source;
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    assert.deepEqual(py.exposure_ledger.withheld.find((w) => w.id === 'shutter-open').coverage.missing, ['abisko-20250322-002']);
    assert.deepEqual(py.exposure_clock.excluded_by_reason, { 'correction_source missing': 1, 'correction_source none': 11 });
  });

  test('on a planted copy with a reject, a wrong version and a curation typo', () => {
    const photos = clone(content.photos);
    photos[0].curation = 'reject';
    photos[1].wrong_version = true;
    photos[2].curation = 'kep';
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    assert.equal(py.basis.left_out, 3);
  });

  test('the Python mirror of the display policy matches withheldReasons() case by case', () => {
    const cases = [];
    for (const curation of ['candidate', 'keep', 'flagship', 'reject', 'kep', null])
      for (const people of [undefined, 'none', 'strangers', 'friends-cleared', 'friends-uncleared'])
        for (const wrong_version of [undefined, false, true, 'yes']) {
          const p = { curation };
          if (people !== undefined) p.people = people;
          if (wrong_version !== undefined) p.wrong_version = wrong_version;
          cases.push(p);
        }
    const r = spawnSync(
      PYTHON,
      ['-c', 'import json,sys\nfrom pipeline.stats import withheld_reasons\nprint(json.dumps([withheld_reasons(p) for p in json.load(sys.stdin)]))'],
      { cwd: repoRoot, encoding: 'utf8', input: JSON.stringify(cases), env: { ...process.env, PYTHONPATH: repoRoot } },
    );
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), cases.map((p) => withheldReasons(p)));
  });
});

describe('display helpers', () => {
  test('seconds, lens names and the dial', () => {
    assert.equal(formatSeconds(95.046825), '1 min 35 s');
    assert.equal(formatSeconds(30), '30 s');
    assert.equal(formatSeconds(0.008), '1/125 s');
    assert.equal(formatSeconds(9060), '2 h 31 min');
    assert.equal(lensName('18.0-300.0 mm f/3.5-5.6'), '18–300 mm f/3.5–5.6');
    assert.equal(lensName('30.0 mm f/1.4'), '30 mm f/1.4');
    assert.deepEqual(dialPoint(0, 10), [0, -10]);
    assert.deepEqual(dialPoint(360, 10), [10, 0]);
    assert.deepEqual(dialPoint(720, 10), [0, 10]);
  });
});

// --- render tests ----------------------------------------------------------------------------

describe('rendered components', () => {
  let server;
  let container;
  const C = {};

  before(async () => {
    process.env.ASTRO_TELEMETRY_DISABLED = '1';
    const { createServer } = await import('vite');
    const { getViteConfig } = await import('astro/config');
    const { experimental_AstroContainer } = await import('astro/container');
    const config = await getViteConfig({ root: siteRoot }, { root: siteRoot, logLevel: 'error' })({ mode: 'test', command: 'serve' });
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
    for (const name of ['ExposureClock', 'ExposureLedger', 'Composition', 'Histograms', 'Analytics'])
      C[name] = (await server.ssrLoadModule(`/src/analytics/${name}.astro`)).default;
    container = await experimental_AstroContainer.create();
  });

  after(async () => {
    await server?.close();
  });

  const render = (name, props = {}) => container.renderToString(C[name], { props });
  const text = (html) => html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

  test('the real clock: an empty dial, "0 of 14", and the left-off count with its reason', async () => {
    const html = await render('ExposureClock');
    assert.match(html, /data-placed="0"/);
    assert.match(html, /data-left-off="14"/);
    assert.equal((html.match(/class="xc__tick"/g) ?? []).length, 0);
    assert.equal((html.match(/class="xc__bar"/g) ?? []).length, 0);
    const t = text(html);
    assert.match(t, /\b0 of 14\b/);
    assert.match(t, /Left off: all 14 photographs\. Their times come from a camera clock not yet checked against a phone, so they could be off\./);
  });

  test('planted clock gaps: every photo left off is named, and a missing correction_source never prints as None', async () => {
    const photos = plantedManual(['hallstatt-apr-20250427-001', 'wyoming-20250809-002']);
    delete photos.find((p) => p.id === 'morocco-20250403-001').time.correction_source;
    const html = await render('ExposureClock', { analytics: computeAnalytics(photos), photos });
    const t = text(html);
    assert.doesNotMatch(t, /None/);
    assert.match(t, /Left off: 12 of 14 photographs\. 1 photograph, Morocco camel caravan \(morocco-20250403-001\): it has no record of whether its clock was checked\./);
    assert.match(t, /11 photographs, .*Moosehead-area flowers \(wyoming-20250809-001\): their times come from a camera clock not yet checked/);
    const left = html.match(/data-missing="([^"]*)"/)[1].split(' ');
    assert.equal(left.length, 12);
    for (const id of left) assert.ok(t.includes(`(${id})`), id);
    assert.match(t, /00:42 Hallstatt night sky/);
    assert.doesNotMatch(t, /\d\d:\d\d Moosehead-area flowers ·/); // the none crop is not placed with its partner
  });

  test('planted clock through the Python CLI: one tick per placed exposure, at its minute, and the rest counted', { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, async () => {
    const photos = plantedManual(['hallstatt-apr-20250427-001', 'abisko-20250322-002', 'wyoming-20250809-001', 'wyoming-20250809-002']);
    const analytics = pythonAnalytics(photos);
    const html = await render('ExposureClock', { analytics, photos });
    const ticks = [...html.matchAll(/class="xc__tick" data-photo="([^"]+)" data-minute="([^"]+)"/g)].map((m) => [m[1], Number(m[2])]);
    assert.deepEqual(ticks, [
      ['hallstatt-apr-20250427-001', 42.55],
      ['wyoming-20250809-001', 793.5667],
      ['abisko-20250322-002', 1438],
    ]);
    assert.match(html, /data-placed="4"/);
    assert.match(html, /data-left-off="10"/);
    assert.match(text(html), /Left off: 10 of 14 photographs: Hallstatt lakefront \(hallstatt-feb-20250224-001\), /);
    assert.match(text(html), /00:42 Hallstatt night sky/);
  });

  /** The ledger's rows and withheld items as rendered: every one must match the data it was given. */
  function ledgerParts(html) {
    return {
      // An empty data-missing renders as a bare attribute.
      rows: [...html.matchAll(/data-entry="([^"]+)" data-counted="(\d+)" data-of="(\d+)" data-missing(?:="([^"]*)")?/g)].map((m) => ({
        id: m[1], counted: Number(m[2]), of: Number(m[3]), missing: m[4] ? m[4].split(' ') : [],
      })),
      withheld: [...html.matchAll(/data-withheld-id="([^"]+)"/g)].map((m) => m[1]),
    };
  }
  function assertLedgerNamesEverything(html, a) {
    const { rows, withheld } = ledgerParts(html);
    assert.deepEqual(rows.map((r) => r.id), a.exposure_ledger.entries.map((e) => e.id));
    for (const [r, e] of rows.map((r, i) => [r, a.exposure_ledger.entries[i]])) assert.deepEqual({ counted: r.counted, of: r.of, missing: r.missing }, e.coverage, r.id);
    assert.deepEqual(withheld, a.exposure_ledger.withheld.map((w) => w.id));
    const t = text(html);
    for (const x of [...a.exposure_ledger.entries, ...a.exposure_ledger.withheld]) {
      const c = x.coverage;
      if (c && c.missing.length && c.missing.length < c.of) for (const id of c.missing) assert.ok(t.includes(`(${id})`), `${x.id} does not name ${id}`);
    }
  }

  test('the real exposure ledger: four figures, each sourced and covering all 13, and every withheld number named', async () => {
    const html = await render('ExposureLedger');
    assertLedgerNamesEverything(html, REAL);
    assert.deepEqual(ledgerParts(html).rows.map((r) => r.id), ['frames', 'shutter-open', 'longest-exposure', 'highest-iso']);
    const t = text(html);
    assert.match(t, /with the shutter open 1 min 35 s .* From all 13 exposures\. Camera EXIF/);
    assert.match(t, /longest single exposure 30 s Abisko aurora · Hallstatt night sky From all 13 exposures\. Camera EXIF/);
    assert.match(t, /highest ISO 5600 Hallstatt lakefront From all 13 exposures\./);
    assert.match(t, /Not shown yet: The latest local time\. No checked camera clock for any of the 13 exposures\. The coldest shoot, which needs the weather at capture\. The highest shoot, which needs a verified position\./);
    assert.doesNotMatch(t, /latest local time \d/);
  });

  test("planted negative, GATE-A's string f-number: the page names the frame without ISO and claims no highest ISO over all frames", { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, async () => {
    const photos = plantedStringFnumber();
    const analytics = pythonAnalytics(photos);
    const html = await render('ExposureLedger', { analytics, photos });
    assertLedgerNamesEverything(html, analytics);
    const t = text(html);
    assert.match(t, /highest ISO among 12 of 13 exposures 4000 Hallstatt night sky No ISO on record for 1 of 13 exposures: Hallstatt lakefront \(hallstatt-feb-20250224-001\)\./);
    assert.doesNotMatch(t, /highest ISO 4000/);
    const hist = text(await render('Histograms', { analytics, photos }));
    assert.match(hist, /one dot per exposure\. No focal length on record for 1 of 13 exposures: Hallstatt lakefront \(hallstatt-feb-20250224-001\)\. 8 of the 12 at 45 mm\./);
  });

  test('planted: a frame without a shutter time is named where the total would be, and under the longest exposure', async () => {
    const photos = clone(content.photos);
    delete photos.find((p) => p.id === 'abisko-20250322-002').exposure.shutter_s;
    const analytics = computeAnalytics(photos);
    const html = await render('ExposureLedger', { analytics, photos });
    assertLedgerNamesEverything(html, analytics);
    const t = text(html);
    assert.doesNotMatch(t, /with the shutter open \d/);
    assert.match(t, /Not shown yet: The total time with the shutter open\. No exposure time on record for 1 of 13 exposures: Abisko aurora \(abisko-20250322-002\)\./);
    assert.match(t, /longest single exposure among 12 of 13 exposures 30 s Hallstatt night sky No shutter time on record for 1 of 13 exposures: Abisko aurora \(abisko-20250322-002\)\./);
  });

  test('planted: a withheld number or entry the ledger has no words for stops the render', async () => {
    const photos = clone(content.photos);
    const analytics = computeAnalytics(photos);
    analytics.exposure_ledger.withheld.push({ id: 'planted-unknown', reason: 'planted' });
    // readAnalytics refuses it first; the component's own guard is the second line.
    await assert.rejects(render('ExposureLedger', { analytics, photos }), /planted-unknown/);
  });

  test('composition: the model named, the claim boundary, and the sample check with every misread photo', async () => {
    const html = await render('Composition');
    const t = text(html);
    assert.match(t, /32% of the pixels read as sky\. People: 1%\./);
    assert.match(html, /href="https:\/\/huggingface\.co\/microsoft\/beit-large-finetuned-ade-640-640"/);
    assert.match(t, /The labels describe pixels\. They say nothing about what a photograph is about or why it was taken\./);
    assert.match(t, /The model has no snow class/);
    assert.match(t, /averaged over all 14 photographs shown, each counted once/);
    assert.match(t, /Checked visually against all 14 photographs by Claude Opus 5\.5, the AI model that built this section, not by Jack: 10 read right, 3 partly misread, 1 misread\./);
    assert.doesNotMatch(t, /Hallstatt lakefront\./); // read right after the re-check (verifier-T16)
    assert.deepEqual(
      [...html.matchAll(/<li data-photo="([^"]+)" data-verdict="([^"]+)"/g)].map((m) => [m[1], m[2]]),
      REAL.composition.check.misread.map((m) => [m.id, m.verdict]),
    );
    const bands = [...html.matchAll(/class="cp__band" data-group="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(new Set(bands), new Set(Object.entries(REAL.composition.groups).filter(([, v]) => v > 0).map(([g]) => g)));
  });

  test('histograms: one dot per exposure and one row per lens, each saying it covers all 13, and the camera split named as withheld', async () => {
    const html = await render('Histograms');
    assert.equal((html.match(/class="hg__dot"/g) ?? []).length, 13);
    assert.deepEqual([...html.matchAll(/data-lens="([^"]+)"/g)].map((m) => m[1]), ['30.0 mm f/1.4', '18.0-300.0 mm f/3.5-5.6']);
    const t = text(html);
    assert.match(t, /30 mm f\/1\.4 8 18–300 mm f\/3\.5–5\.6 5/);
    assert.match(t, /Focal length in mm, 35 mm equivalent, for all 13 exposures, one dot each\. 8 of the 13 at 45 mm\./);
    assert.match(t, /Lens recorded for all 13 exposures\./);
    assert.match(t, /Not shown: a split by camera body, until the bodies are confirmed\./);
  });

  test('planted: a photo without a composition is named and left out of the shares', async () => {
    const photos = clone(content.photos);
    delete photos.find((p) => p.id === 'abisko-20250323-001').composition;
    const analytics = computeAnalytics(photos);
    const t = text(await render('Composition', { analytics, photos }));
    assert.match(t, /averaged over 13 of the 14 photographs shown, each counted once/);
    assert.match(t, /Not segmented yet, so left out of these shares: Torneträsk winter landscape \(abisko-20250323-001\)\./);
    assert.match(t, /Checked visually against all 13 photographs/);
  });

  test('planted camera name: no component renders the camera field, real or planted', async () => {
    const photos = plantedManual(['hallstatt-apr-20250427-001']);
    for (const p of photos) p.exposure.camera = 'PLANTED-BODY-7Q';
    const analytics = computeAnalytics(photos);
    for (const props of [{}, { analytics, photos }]) {
      const html = await render('Analytics', props);
      for (const c of [...CAMERAS, 'PLANTED-BODY-7Q', 'D7500', 'NIKON', 'Nikon']) assert.ok(!html.includes(c), c);
    }
  });

  test('planted stale analytics fail the render rather than drawing wrong numbers', async () => {
    const photos = plantedManual(['mallorca-20250406-001']);
    await assert.rejects(render('ExposureClock', { analytics: REAL, photos }), /analytics: .*exposure_clock\.included/);
  });
});
