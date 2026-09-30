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

/** The Python stage's display policy (pipeline.stats.withheld_reasons) for each record, via the real module. */
function pythonWithheld(records) {
  const r = spawnSync(
    PYTHON,
    ['-c', 'import json,sys\nfrom pipeline.stats import withheld_reasons\nprint(json.dumps([withheld_reasons(p) for p in json.load(sys.stdin)]))'],
    { cwd: repoRoot, encoding: 'utf8', input: JSON.stringify(records), env: { ...process.env, PYTHONPATH: repoRoot }, maxBuffer: 64 << 20 },
  );
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
}

/** The first few records on which the two policies disagree, with both answers. */
function policyMismatches(records, js, py) {
  assert.equal(py.length, records.length);
  return records
    .map((p, i) => ({ p, js: js[i], py: py[i] }))
    .filter((x) => JSON.stringify(x.js) !== JSON.stringify(x.py))
    .slice(0, 10);
}

/**
 * `file` values for the policy comparison (undefined: no `file` key). G2's rule withholds a
 * path with any component that is `research` after NFKC and case-folding, and a `file` that is
 * present but not a string.
 */
const POLICY_FILES = [
  undefined,
  '',
  'By Location/2025 Abroad/Austria - Hallstatt - February/2025-02-24/DSC_8712.jpg',
  'research/x.jpg',
  'Research/x.jpg',
  'research',
  'By Location/Trip/research/x.jpg',
  'By Location\\Trip\\RESEARCH\\x.jpg',
  'a//research//x.jpg',
  './research/x.jpg',
  '/research/x.jpg',
  'reſearch/x.jpg', // long s: NFKC gives s
  'ｒｅｓｅａｒｃｈ/x.jpg', // fullwidth
  'ReSeArCh/x.jpg',
  'researcher/x.jpg',
  'Research notes/x.jpg',
  'research-2025/x.jpg',
  ' research/x.jpg',
  'research /x.jpg',
  'Trip/research.jpg',
  'rеsearch/x.jpg', // Cyrillic e: another letter, not research
  null,
  42,
  true,
  ['research', 'x.jpg'],
  { path: 'research/x.jpg' },
];

let spellingsMemo;
/**
 * Every folder name made from `research` by replacing one letter with a code point that NFKC
 * and case mapping could turn into a letter of it (and each such code point alone), found by
 * sweeping all of Unicode in both runtimes. A code point that one runtime's Unicode data
 * assigns and the other's does not (a newer Unicode version in Node's ICU than in Python's
 * unicodedata) is left out and reported: the two runtimes read it differently by definition.
 */
function researchSpellings() {
  if (spellingsMemo) return spellingsMemo;
  const letters = new Set('research');
  const fold = (s) => [s.toLowerCase(), s.toUpperCase().toLowerCase()];
  const jsCandidates = [];
  for (let cp = 0; cp <= 0x10ffff; cp++) {
    if (cp >= 0xd800 && cp <= 0xdfff) continue;
    const n = String.fromCodePoint(cp).normalize('NFKC');
    if (fold(n).some((f) => [...f].length >= 1 && [...f].length <= 2 && [...f].every((c) => letters.has(c)))) jsCandidates.push(cp);
  }
  const py = spawnSync(
    PYTHON,
    [
      '-c',
      [
        'import json, sys, unicodedata',
        'js = json.load(sys.stdin)',
        'L = set("research")',
        'mine = []',
        'for cp in range(0x110000):',
        '    if 0xD800 <= cp <= 0xDFFF: continue',
        '    n = unicodedata.normalize("NFKC", chr(cp))',
        '    if any(1 <= len(f) <= 2 and set(f) <= L for f in (n.casefold(), n.lower(), n.upper().lower())): mine.append(cp)',
        'union = sorted(set(mine) | set(js))',
        'print(json.dumps({"unidata": unicodedata.unidata_version, "union": union,',
        '                  "unassigned": [cp for cp in union if unicodedata.category(chr(cp)) == "Cn"]}))',
      ].join('\n'),
    ],
    { cwd: repoRoot, encoding: 'utf8', input: JSON.stringify(jsCandidates) },
  );
  assert.equal(py.status, 0, py.stderr);
  const { unidata, union, unassigned } = JSON.parse(py.stdout);
  const pyUnassigned = new Set(unassigned);
  const skew = union.filter((cp) => pyUnassigned.has(cp) !== /\p{Cn}/u.test(String.fromCodePoint(cp)));
  const cases = [];
  for (const cp of union) {
    if (skew.includes(cp)) continue;
    const ch = String.fromCodePoint(cp);
    for (let i = 0; i < 8; i++) cases.push({ curation: 'keep', file: `By Location/Trip/${'research'.slice(0, i)}${ch}${'research'.slice(i + 1)}/x.jpg` });
    cases.push({ curation: 'keep', file: `By Location/Trip/${ch}/x.jpg` });
  }
  spellingsMemo = { cases, skew, unidata };
  return spellingsMemo;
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
    // The forged field is one the analytics really carry, so the refusal is about the count,
    // not about an unknown key (the test forged the old name `excluded` until G5).
    assert.equal(REAL.histograms.hour_of_day.photos_left_off, 14);
    const forged = clone(REAL);
    forged.histograms.hour_of_day.photos_left_off = 0;
    assert.deepEqual(Object.keys(forged.histograms.hour_of_day), Object.keys(REAL.histograms.hour_of_day));
    assert.throws(() => readAnalytics(forged, content.photos), (e) => {
      assert.ok(e instanceof AnalyticsDataError);
      assert.match(e.message, /analytics\.histograms\.hour_of_day\.photos_left_off: content\.json has 0, the photos give 14/);
      assert.doesNotMatch(e.message, /not computable|missing from content\.json/);
      return true;
    });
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

  test('the Python mirror of the display policy matches withheldReasons() case by case, research paths included', () => {
    const cases = [];
    for (const curation of ['candidate', 'keep', 'flagship', 'reject', 'kep', null])
      for (const people of [undefined, 'none', 'strangers', 'friends-cleared', 'friends-uncleared'])
        for (const wrong_version of [undefined, false, true, 'yes'])
          for (const file of POLICY_FILES) {
            const p = { curation };
            if (people !== undefined) p.people = people;
            if (wrong_version !== undefined) p.wrong_version = wrong_version;
            if (file !== undefined) p.file = file;
            cases.push(p);
          }
    const js = cases.map((p) => withheldReasons(p));
    assert.deepEqual(policyMismatches(cases, js, pythonWithheld(cases)), []);
    // Not vacuous: the file rule is exercised in both directions.
    assert.ok(js.filter((r) => r.includes('research-folder')).length >= 120 * 8);
    assert.ok(js.filter((r) => r.includes('file-unknown')).length >= 120 * 4);
    assert.deepEqual(withheldReasons({ curation: 'keep', file: 'research/x.jpg' }), ['research-folder']);
    assert.deepEqual(withheldReasons({ curation: 'keep', file: 'researcher/x.jpg' }), []);
  });

  test('the two policies agree on every one-letter Unicode respelling of research/ both runtimes define alike', (t) => {
    const { cases, skew, unidata } = researchSpellings();
    const js = cases.map((p) => withheldReasons(p));
    assert.deepEqual(policyMismatches(cases, js, pythonWithheld(cases)), []);
    assert.ok(js.filter((r) => r.includes('research-folder')).length >= 250, 'the sweep reaches spellings that are withheld');
    assert.ok(js.filter((r) => r.length === 0).length >= 1000, 'and spellings that are not');
    t.diagnostic(`${cases.length} spellings compared (Python Unicode ${unidata}, Node Unicode ${process.versions.unicode}); ` +
      `left out, as defined differently by the two runtimes: ${skew.map((cp) => `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`).join(', ') || 'none'}`);
  });

  test('a spelling the two runtimes define differently fails closed: the site refuses the Python analytics', (t) => {
    const { skew } = researchSpellings();
    const diverging = skew
      .map((cp) => `By Location/Trip/re${String.fromCodePoint(cp)}earch/planted.jpg`)
      .find((file) => JSON.stringify(withheldReasons({ curation: 'keep', file })) !== JSON.stringify(pythonWithheld([{ curation: 'keep', file }])[0]));
    if (!diverging) return t.skip('the Python and Node Unicode data agree on every candidate here');
    const photos = clone(content.photos);
    photos.push({ ...clone(photos.find((p) => p.id === 'abisko-20250323-001')), id: 'planted-skew-001', file: diverging });
    assert.throws(() => readAnalytics(pythonAnalytics(photos), photos), AnalyticsDataError);
  });

  test('on a planted research/ photo: both policies withhold it, and the Python analytics are accepted', () => {
    // G5 planted negative. Before G5 the Python stage counted this photo and the site refused
    // the render (basis.frames: content.json has 13, the photos give 12).
    const photos = plantedManual(['hallstatt-apr-20250427-001']);
    const planted = { ...clone(photos.find((p) => p.id === 'hallstatt-apr-20250427-001')), id: 'planted-research-001', file: 'research/planted-by-g5-test.jpg' };
    photos.push(planted);
    assert.deepEqual(withheldReasons(planted), ['research-folder']);
    assert.deepEqual(pythonWithheld([planted]), [['research-folder']]);
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    assert.ok(!JSON.stringify(py).includes('planted-research-001'));
    assert.equal(py.basis.left_out, 1);
    assert.deepEqual(py.basis.photos, displayable(photos).map((p) => p.id));
    assert.deepEqual(py.exposure_clock.included.map((e) => e.id), ['hallstatt-apr-20250427-001']);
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
      // Each row's source line (the photographs a figure came from), by entry id.
      details: Object.fromEntries(
        [...html.matchAll(/data-entry="([^"]+)"[\s\S]*?<\/div>/g)].map((m) => [m[1], m[0].match(/class="xl__detail"[^>]*>([^<]*)</)?.[1] ?? null]),
      ),
    };
  }
  /** "Title (id)" for each source photo of a figure, joined as the ledger joins them. */
  const sourcesText = (ids, photos) => ids.map((id) => `${photos.find((p) => p.id === id).title} (${id})`).join(' · ');
  function assertLedgerNamesEverything(html, a, photos = content.photos) {
    const { rows, withheld, details } = ledgerParts(html);
    // G5: every figure that names its source photographs names each by title and id, so two
    // photographs that share a title (Abisko aurora, Morocco dunes) cannot be confused.
    for (const e of a.exposure_ledger.entries)
      if (['longest-exposure', 'highest-iso', 'latest-local-time'].includes(e.id)) assert.equal(details[e.id], sourcesText(e.inputs, photos), e.id);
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
    assert.match(t, /longest single exposure 30 s Abisko aurora \(abisko-20250322-002\) · Hallstatt night sky \(hallstatt-apr-20250427-001\) From all 13 exposures\. Camera EXIF/);
    assert.match(t, /highest ISO 5600 Hallstatt lakefront \(hallstatt-feb-20250224-001\) From all 13 exposures\./);
    assert.match(t, /Not shown yet: The latest local time\. No checked camera clock for any of the 13 exposures\. The coldest shoot, which needs the weather at capture\. The highest shoot, which needs a verified position\./);
    assert.doesNotMatch(t, /latest local time \d/);
  });

  test("planted negative, GATE-A's string f-number: the page names the frame without ISO and claims no highest ISO over all frames", { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, async () => {
    const photos = plantedStringFnumber();
    const analytics = pythonAnalytics(photos);
    const html = await render('ExposureLedger', { analytics, photos });
    assertLedgerNamesEverything(html, analytics);
    const t = text(html);
    assert.match(t, /highest ISO among 12 of 13 exposures 4000 Hallstatt night sky \(hallstatt-apr-20250427-001\) No ISO on record for 1 of 13 exposures: Hallstatt lakefront \(hallstatt-feb-20250224-001\)\./);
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
    assert.match(t, /longest single exposure among 12 of 13 exposures 30 s Hallstatt night sky \(hallstatt-apr-20250427-001\) No shutter time on record for 1 of 13 exposures: Abisko aurora \(abisko-20250322-002\)\./);
  });

  test('planted: figures whose sources share a title name each photograph by its id', async () => {
    // Planted exposure values: both Abisko aurora frames at 30 s, both Morocco dunes frames at ISO 6400,
    // and both Abisko aurora clocks relabelled `manual` so the latest-local-time figure is shown too.
    const photos = plantedManual(['abisko-20250322-001', 'abisko-20250322-002']);
    const byId = (id) => photos.find((p) => p.id === id);
    byId('abisko-20250322-001').exposure.shutter_s = 30;
    for (const id of ['morocco-20250403-002', 'morocco-20250403-003']) byId(id).exposure.iso = 6400;
    assert.equal(byId('abisko-20250322-001').title, byId('abisko-20250322-002').title);
    assert.equal(byId('morocco-20250403-002').title, byId('morocco-20250403-003').title);
    const analytics = computeAnalytics(photos);
    const html = await render('ExposureLedger', { analytics, photos });
    assertLedgerNamesEverything(html, analytics, photos);
    const { details } = ledgerParts(html);
    assert.equal(details['longest-exposure'], 'Abisko aurora (abisko-20250322-001) · Abisko aurora (abisko-20250322-002) · Hallstatt night sky (hallstatt-apr-20250427-001)');
    assert.equal(details['highest-iso'], 'Morocco dunes (morocco-20250403-002) · Morocco dunes (morocco-20250403-003)');
    assert.equal(details['latest-local-time'], 'Abisko aurora (abisko-20250322-002)');
    assert.match(text(html), /highest ISO 6400 Morocco dunes \(morocco-20250403-002\) · Morocco dunes \(morocco-20250403-003\) From all 13 exposures\./);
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
