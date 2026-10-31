// Tests for the analytics (T16): src/analytics/{analytics.ts,*.astro} and content.json's
// `analytics`, written by pipeline/stats.py. Run from site/ with `npm test` or
// `node --test scripts/analytics.test.mjs` (Node 22.18+ strips types).
//
// The real-data tests read the committed content set and derive what they expect from
// the photos themselves (displayable(), each photo's clock and EXIF fields), so they
// hold as the set grows. Some photos there have a corrected clock (`manual` or
// `gps-exif`) and the rest have correction_source `none`, so the real clock places the
// first and names the rest as left off; many exports carry no EXIF, so most numbers
// stand on some of the frames and name the rest. The planted tests change an in-memory
// copy of the real photos (a `none` clock relabelled `manual`, which is the camera's own
// reading and not a real correction; a forged clock entry; a planted camera name; an
// EXIF field dropped, including GATE-A's string f-number run through the real
// build.exposure_for) and say so in their names; each first checks that the photo it
// plants on is in the state the plant changes. The differential tests run the real
// Python CLI (python -m pipeline.stats) on a planted copy and require the TypeScript
// recomputation to agree with it; they skip when pipeline/.venv is absent. The render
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
  CORRECTED_SOURCES,
  coverageProblems,
  dialPoint,
  formatSeconds,
  GROUP_LABEL,
  lensName,
  percent,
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
const SHOWN = displayable();
const CAMERAS = [...new Set(content.photos.map((p) => p.exposure?.camera).filter((c) => typeof c === 'string' && c.trim()))];
const LENSES = [...new Set(content.photos.map((p) => p.exposure?.lens).filter((l) => typeof l === 'string'))];
/** Camera bodies that no lens string spells out: these must never reach the page. */
const BODIES_NOT_IN_LENSES = CAMERAS.filter((c) => !LENSES.some((l) => l.includes(c)));
const BODY_IN_LENS =
  "product bug: Apple's lens EXIF names the body ('iPhone 16 Pro Max back triple camera 6.765mm f/1.78'), and the lens " +
  'histogram shows lens strings as recorded, so camera bodies reach the analytics and the page while the camera split is withheld';

/** The real set's photos by id. */
const PHOTOS = new Map(content.photos.map((p) => [p.id, p]));
/** A photo by id (the real one, or the one in `photos`); a test naming a photo the set no longer has fails here, plainly. */
function byId(id, photos) {
  const p = photos ? photos.find((q) => q.id === id) : PHOTOS.get(id);
  assert.ok(p, `${id} is not in the photos`);
  return p;
}
/** A photo's display name as the components give it (analytics.ts nameOf): its title, or its place. */
const nameOfId = (id, photos) => byId(id, photos).title ?? byId(id, photos).place;
/** "Title (id)", as every figure and gap names a photograph. */
const titled = (id, photos) => `${nameOfId(id, photos)} (${id})`;
/** The corrected local time a photo's record carries, HH:MM:SS. */
const hhmmss = (id) => byId(id).time.corrected_local.slice(11, 19);
/** Minutes after midnight of that time, to four places, as the clock places a tick. */
function minuteOf(id) {
  const [h, m, s] = hhmmss(id).split(':').map(Number);
  return Math.round((h * 60 + m + s / 60) * 1e4) / 1e4;
}
/** Every photo the real clock places. */
const PLACED = new Set(REAL.exposure_clock.included.flatMap((e) => e.photos));

// Frames: crops of one exposure (basis.same_frame) are one frame, named by its first photo by id.
const GROUP_OF = new Map(REAL.basis.same_frame.map((g) => [g[0], g]));
const IN_GROUP = new Set(REAL.basis.same_frame.flatMap((g) => g.slice(1)));
const FRAMES = REAL.basis.photos.filter((id) => !IN_GROUP.has(id));
const photosOf = (frame) => GROUP_OF.get(frame) ?? [frame];
const hasValue = (v, isText = false) => (isText ? typeof v === 'string' && v.trim() !== '' : typeof v === 'number' && Number.isFinite(v));
/** The frames none of whose photos carries a value for the exposure field, by id. */
const framesLacking = (field, photos) =>
  FRAMES.filter((f) => !photosOf(f).some((id) => hasValue(byId(id, photos).exposure?.[field], field === 'lens'))).sort();
/** A coverage over the real frames that lacks exactly `missing`. */
const frameCoverage = (missing) => ({ counted: FRAMES.length - missing.length, of: FRAMES.length, missing: [...missing].sort() });
/** A coverage with its missing ids in id order, for comparing sets. */
const sortedCoverage = (c) => ({ counted: c.counted, of: c.of, missing: [...c.missing].sort() });
/** An exposure with several crops, none of them placed: the crop tests plant on it. */
const CROPS = REAL.basis.same_frame.find((g) => g.every((id) => byId(id).time.correction_source === 'none'));
const LEDGER = (a, id) => [...a.exposure_ledger.entries, ...a.exposure_ledger.withheld].find((x) => x.id === id);
const re = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Each id is shown, its clock is `none` and the real clock does not place it: a manual plant on it changes something. */
function assertNone(...ids) {
  for (const id of ids) {
    assert.ok(SHOWN.some((p) => p.id === id), `${id} is shown`);
    assert.equal(byId(id).time.correction_source, 'none', `${id} has an uncorrected clock`);
    assert.ok(!PLACED.has(id), `${id} is not placed`);
  }
}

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
  p.exposure = runPython(['-c', 'import json,sys\nfrom pipeline.build import exposure_for\nprint(json.dumps(exposure_for(json.load(open(sys.argv[1])))))'], e);
  assert.ok(!('iso' in p.exposure) && !('focal_35mm' in p.exposure) && 'shutter_s' in p.exposure);
  return photos;
}

/**
 * Runs the pipeline's Python from the repo root and parses its JSON output. `input`, if given, is
 * handed over as a JSON file whose path is the last argument, never on stdin: on a loaded Mac,
 * spawnSync was seen to leave a child's stdin open for good (Node waiting in kevent with the write
 * end held, Python waiting for EOF), which hung the whole file. The timeout turns any other stall
 * into a failure that says so.
 */
function runPython(args, input) {
  const dir = mkdtempSync(join(tmpdir(), 't16-py-'));
  try {
    const extra = [];
    if (input !== undefined) {
      const file = join(dir, 'input.json');
      writeFileSync(file, JSON.stringify(input));
      extra.push(file);
    }
    const r = spawnSync(PYTHON, [...args, ...extra], {
      cwd: repoRoot,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'pipe'],
      env: { ...process.env, PYTHONPATH: repoRoot },
      maxBuffer: 64 << 20,
      timeout: 120_000,
    });
    assert.equal(r.status, 0, r.error ? `python: ${r.error.message}` : r.stderr);
    return JSON.parse(r.stdout);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The Python pipeline's analytics for a photo list, via the real CLI. */
function pythonAnalytics(photos) {
  const dir = mkdtempSync(join(tmpdir(), 't16-stats-'));
  try {
    const file = join(dir, 'planted-content.json');
    writeFileSync(file, JSON.stringify({ ...content, photos }));
    return runPython(['-m', 'pipeline.stats', '--content', file]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/** The Python stage's display policy (pipeline.stats.withheld_reasons) for each record, via the real module. */
function pythonWithheld(records) {
  return runPython(['-c', 'import json,sys\nfrom pipeline.stats import withheld_reasons\nprint(json.dumps([withheld_reasons(p) for p in json.load(open(sys.argv[1]))]))'], records);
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
  const { unidata, union, unassigned } = runPython(
    [
      '-c',
      [
        'import json, sys, unicodedata',
        'js = json.load(open(sys.argv[1]))',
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
    jsCandidates,
  );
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
    assert.deepEqual(REAL.basis.photos, SHOWN.map((p) => p.id));
    assert.ok(SHOWN.length > 0);
    assert.equal(REAL.basis.left_out, content.photos.length - SHOWN.length);
    assert.equal(REAL.basis.frames, REAL.basis.photos.length - IN_GROUP.size);
  });

  test('the clock places exactly the photos with a corrected clock, each at its own time, and counts the rest as left off', () => {
    const clk = REAL.exposure_clock;
    const corrected = SHOWN.filter((p) => CORRECTED_SOURCES.includes(p.time.correction_source)).map((p) => p.id).sort();
    const none = SHOWN.filter((p) => p.time.correction_source === 'none').map((p) => p.id).sort();
    assert.ok(corrected.length > 0 && none.length > 0, 'the real set has photos on both sides of the rule');
    assert.equal(corrected.length + none.length, SHOWN.length, 'every shown photo has a corrected clock or `none`');
    assert.deepEqual([...PLACED].sort(), corrected);
    for (const e of clk.included) {
      for (const id of e.photos) assert.equal(e.local, hhmmss(id), id);
      assert.ok(Math.abs(e.minute - minuteOf(e.id)) < 1e-6, e.id);
      assert.deepEqual(e.correction_sources, [...new Set(e.photos.map((id) => byId(id).time.correction_source))].sort(), e.id);
    }
    assert.deepEqual(clk.excluded.flatMap((e) => e.photos).sort(), none);
    assert.deepEqual(clk.excluded_by_reason, { 'correction_source none': none.length });
    assert.deepEqual(sortedCoverage(clk.coverage), { counted: corrected.length, of: SHOWN.length, missing: none });
    const hours = new Array(24).fill(0);
    for (const e of clk.included) hours[Number(hhmmss(e.id).slice(0, 2))] += 1;
    assert.deepEqual(REAL.histograms.hour_of_day, { counts: hours, exposures: clk.included.length, photos_left_off: none.length });
  });

  test('every number states its coverage, and each gap names exactly the frames without the field', () => {
    assert.deepEqual(coverageProblems(REAL), []);
    assert.deepEqual(LEDGER(REAL, 'frames').coverage, frameCoverage([]));
    assert.deepEqual(sortedCoverage(LEDGER(REAL, 'longest-exposure').coverage), frameCoverage(framesLacking('shutter_s')));
    assert.deepEqual(sortedCoverage(LEDGER(REAL, 'highest-iso').coverage), frameCoverage(framesLacking('iso')));
    assert.deepEqual(sortedCoverage(REAL.histograms.focal_35mm.coverage), frameCoverage(framesLacking('focal_35mm')));
    assert.deepEqual(sortedCoverage(REAL.histograms.lens.coverage), frameCoverage(framesLacking('lens')));
    // The shutter-open total: a declared stack's total stands in for its frame's shutter time.
    const stacked = (f) => photosOf(f).some((id) => hasValue(byId(id).stack?.total_exposure_s));
    assert.deepEqual(sortedCoverage(LEDGER(REAL, 'shutter-open').coverage), frameCoverage(framesLacking('shutter_s').filter((f) => !stacked(f))));
    // The latest local time stands on the frames the clock places.
    const unplaced = FRAMES.filter((f) => !photosOf(f).some((id) => PLACED.has(id)));
    assert.deepEqual(sortedCoverage(LEDGER(REAL, 'latest-local-time').coverage), frameCoverage(unplaced));
  });

  test('the camera field is never read: a body name planted on every photo changes nothing, and no body the lenses do not spell is in the analytics', () => {
    const photos = clone(content.photos);
    for (const p of photos) p.exposure = { ...p.exposure, camera: 'PLANTED-BODY-7Q' };
    assert.deepEqual(computeAnalytics(photos), computeAnalytics(content.photos));
    assert.ok(BODIES_NOT_IN_LENSES.includes('NIKON D7500'));
    const text = JSON.stringify(REAL);
    for (const c of [...BODIES_NOT_IN_LENSES, 'D7500', 'NIKON', 'Nikon']) assert.ok(!text.includes(c), c);
  });

  test('the camera body is not in the analytics', { todo: BODY_IN_LENS }, () => {
    assert.ok(CAMERAS.length > 0);
    const text = JSON.stringify(REAL);
    for (const c of CAMERAS) assert.ok(!text.includes(c), c);
    assert.ok(!text.includes('D7500'));
  });
});

describe('planted', () => {
  test('planted manual clocks: TypeScript places exactly those photos besides the ones already placed, and the stale content.json analytics are refused', () => {
    const planted = ['hallstatt-feb-20250224-001', 'mallorca-20250406-001'];
    assertNone(...planted);
    const photos = plantedManual(planted);
    const a = computeAnalytics(photos);
    const pairs = (entries) => entries.map((e) => [e.id, e.local]);
    assert.deepEqual(
      pairs(a.exposure_clock.included.filter((e) => !PLACED.has(e.id))),
      [
        ['hallstatt-feb-20250224-001', '17:16:41'],
        ['mallorca-20250406-001', '20:52:11'],
      ],
    );
    assert.deepEqual(pairs(a.exposure_clock.included.filter((e) => PLACED.has(e.id))), pairs(REAL.exposure_clock.included));
    assert.equal(a.exposure_clock.excluded.reduce((n, e) => n + e.photos.length, 0), REAL.exposure_clock.coverage.missing.length - 2);
    assert.throws(() => readAnalytics(REAL, photos), (e) => {
      assert.ok(e instanceof AnalyticsDataError);
      assert.match(e.message, /exposure_clock\.included/);
      return true;
    });
  });

  test('planted negative: a clock entry for a photo whose clock is not corrected is refused', () => {
    const id = 'mallorca-20250406-001';
    assertNone(id);
    const forged = clone(REAL);
    forged.exposure_clock.included.push({
      id,
      frame: id,
      photos: [id],
      local: '20:52:11',
      minute: 1252.1833,
      correction_sources: ['none'],
      shutter_s: 15,
    });
    forged.exposure_clock.excluded = forged.exposure_clock.excluded.filter((e) => e.id !== id);
    assert.throws(() => readAnalytics(forged, content.photos), (e) => {
      assert.ok(e instanceof AnalyticsDataError);
      assert.match(e.message, /exposure_clock\.included/);
      return true;
    });
  });

  test('planted negative: a left-off count changed by hand is refused', () => {
    // The forged field is one the analytics really carry, so the refusal is about the count,
    // not about an unknown key (the test forged the old name `excluded` until G5).
    const left = REAL.exposure_clock.coverage.missing.length;
    assert.ok(left > 0);
    assert.equal(REAL.histograms.hour_of_day.photos_left_off, left);
    const forged = clone(REAL);
    forged.histograms.hour_of_day.photos_left_off = 0;
    assert.deepEqual(Object.keys(forged.histograms.hour_of_day), Object.keys(REAL.histograms.hour_of_day));
    assert.throws(() => readAnalytics(forged, content.photos), (e) => {
      assert.ok(e instanceof AnalyticsDataError);
      assert.match(e.message, new RegExp(`analytics\\.histograms\\.hour_of_day\\.photos_left_off: content\\.json has 0, the photos give ${left}\\b`));
      assert.doesNotMatch(e.message, /not computable|missing from content\.json/);
      return true;
    });
  });

  test('planted: a stale content.json that does not record a dropped ISO is refused', () => {
    // The ISO is dropped from the frame that holds the highest ISO, so both the figure and its coverage move.
    const k = REAL.exposure_ledger.entries.findIndex((e) => e.id === 'highest-iso');
    const iso0 = REAL.exposure_ledger.entries[k];
    assert.equal(iso0.inputs.length, 1, 'one frame holds the highest ISO');
    const [top] = iso0.inputs;
    const photos = clone(content.photos);
    for (const id of photosOf(top)) delete byId(id, photos).exposure.iso;
    const next = Math.max(...FRAMES.filter((f) => f !== top).flatMap((f) => photosOf(f).map((id) => byId(id).exposure?.iso)).filter((v) => hasValue(v)));
    assert.ok(next < iso0.value);
    assert.throws(() => readAnalytics(REAL, photos), (e) => {
      assert.ok(e instanceof AnalyticsDataError);
      const at = `exposure_ledger\\.entries\\[${k}\\]`;
      assert.match(e.message, new RegExp(`${at}\\.coverage\\.counted: content\\.json has ${iso0.coverage.counted}, the photos give ${iso0.coverage.counted - 1}\\b`));
      assert.match(e.message, new RegExp(`${at}\\.value: content\\.json has ${iso0.value}, the photos give ${next}\\b`));
      return true;
    });
    const a = computeAnalytics(photos);
    const iso = LEDGER(a, 'highest-iso');
    assert.equal(iso.value, next);
    assert.deepEqual(sortedCoverage(iso.coverage), sortedCoverage({ counted: iso0.coverage.counted - 1, of: iso0.coverage.of, missing: [...iso0.coverage.missing, top] }));
  });

  test('planted: coverage stripped from an entry, or naming a photo outside the set, is refused', () => {
    const noCov = clone(REAL);
    const k = noCov.exposure_ledger.entries.findIndex((e) => e.id === 'longest-exposure');
    delete noCov.exposure_ledger.entries[k].coverage;
    assert.throws(() => readAnalytics(noCov, content.photos), new RegExp(`longest-exposure|entries\\[${k}\\]\\.coverage`));
    const a = computeAnalytics(content.photos);
    a.histograms.lens.coverage = { counted: REAL.basis.frames - 1, of: REAL.basis.frames, missing: ['not-a-photo'] };
    assert.match(coverageProblems(a).join('; '), /histograms\.lens: coverage names not-a-photo/);
  });

  test('planted: each crop is placed by its own clock, whichever comes first by id', () => {
    assert.ok(CROPS && CROPS.length >= 2, 'the real set has an exposure with several crops, none placed');
    const [frame] = CROPS;
    for (const placed of CROPS) {
      const a = computeAnalytics(plantedManual([placed]));
      assert.deepEqual(a.exposure_clock.included.filter((e) => e.frame === frame).map((e) => [e.id, e.frame, e.photos]), [[placed, frame, [placed]]]);
      for (const left of CROPS.filter((id) => id !== placed))
        assert.ok(a.exposure_clock.excluded.some((e) => e.photos.includes(left) && e.reason === 'correction_source none'), left);
      assert.equal(a.exposure_clock.coverage.counted, REAL.exposure_clock.coverage.counted + 1);
    }
  });

  test('planted: crops of one exposure that disagree on an EXIF field stop the analytics', () => {
    const photos = clone(content.photos);
    photos.find((p) => p.id === 'wyoming-20250809-002').exposure.iso = 800;
    assert.throws(() => computeAnalytics(photos), /disagree on exposure\.iso/);
  });

  test('planted reject leaves the analysed set, the clock and the composition', () => {
    const id = 'hallstatt-apr-20250427-001';
    assert.ok(PLACED.has(id) && REAL.composition.photos_segmented.includes(id), `${id} is placed and segmented in the real set`);
    const photos = clone(content.photos);
    byId(id, photos).curation = 'reject';
    const a = computeAnalytics(photos);
    assert.ok(!a.basis.photos.includes(id));
    assert.deepEqual(a.exposure_clock.included.map((e) => e.id), REAL.exposure_clock.included.map((e) => e.id).filter((x) => x !== id));
    assert.ok(!a.composition.photos_segmented.includes(id));
    assert.equal(a.basis.left_out, REAL.basis.left_out + 1);
  });
});

describe('the Python stage and the site agree', { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, () => {
  test('on a planted copy with four manual clocks (two crops of one frame among them)', () => {
    const planted = ['abisko-20250322-002', 'mallorca-20250406-001', CROPS[0], CROPS[1]];
    assertNone(...planted);
    const photos = plantedManual(planted);
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    const added = py.exposure_clock.included.filter((e) => !PLACED.has(e.id));
    assert.deepEqual(added.map((e) => e.photos).sort(), [['abisko-20250322-002'], ['mallorca-20250406-001'], [CROPS[0], CROPS[1]]].sort());
    assert.deepEqual(py.exposure_clock.included.filter((e) => PLACED.has(e.id)).map((e) => e.photos), REAL.exposure_clock.included.map((e) => e.photos));
  });

  test("on GATE-A's string f-number through build.exposure_for: both name the frame without ISO or focal length", () => {
    const id = 'hallstatt-feb-20250224-001';
    const iso0 = LEDGER(REAL, 'highest-iso').coverage;
    const focal0 = REAL.histograms.focal_35mm.coverage;
    assert.ok(!iso0.missing.includes(id) && !focal0.missing.includes(id), `${id} has an ISO and a focal length in the real set`);
    const photos = plantedStringFnumber();
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    const iso = LEDGER(py, 'highest-iso');
    assert.deepEqual(sortedCoverage(iso.coverage), sortedCoverage({ counted: iso0.counted - 1, of: iso0.of, missing: [...iso0.missing, id] }));
    assert.deepEqual([...py.histograms.focal_35mm.coverage.missing].sort(), [...focal0.missing, id].sort());
  });

  test('on planted gaps: a frame without a shutter time, a crop placed alone, a missing correction_source', () => {
    const [frame, alone] = CROPS;
    assertNone(alone, 'mallorca-20250406-001', 'morocco-20250403-001');
    const shutter0 = LEDGER(REAL, 'shutter-open').coverage;
    assert.ok(hasValue(byId('abisko-20250322-002').exposure.shutter_s) && !shutter0.missing.includes('abisko-20250322-002'));
    const photos = plantedManual([alone, 'mallorca-20250406-001']);
    delete byId('abisko-20250322-002', photos).exposure.shutter_s;
    delete byId('morocco-20250403-001', photos).time.correction_source;
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    assert.deepEqual([...LEDGER(py, 'shutter-open').coverage.missing].sort(), [...shutter0.missing, 'abisko-20250322-002'].sort());
    assert.deepEqual(py.exposure_clock.included.filter((e) => e.frame === frame).map((e) => e.photos), [[alone]]);
    const none = REAL.exposure_clock.excluded_by_reason['correction_source none'];
    assert.deepEqual(py.exposure_clock.excluded_by_reason, { 'correction_source missing': 1, 'correction_source none': none - 3 });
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
    // Any shown photo that is a frame of its own serves as the template for the planted one.
    const template = SHOWN.find((p) => !p.same_frame_as?.length);
    photos.push({ ...clone(template), id: 'planted-skew-001', file: diverging });
    assert.throws(() => readAnalytics(pythonAnalytics(photos), photos), AnalyticsDataError);
  });

  test('on a planted research/ photo: both policies withhold it, and the Python analytics are accepted', () => {
    // G5 planted negative. Before G5 the Python stage counted this photo and the site refused
    // the render (basis.frames: content.json has 13, the photos give 12). The copy is of a
    // photo whose clock is corrected, so it would be placed if it were counted.
    const id = 'hallstatt-apr-20250427-001';
    assert.ok(PLACED.has(id), `${id} is placed in the real set`);
    const photos = clone(content.photos);
    const planted = { ...clone(byId(id)), id: 'planted-research-001', file: 'research/planted-by-g5-test.jpg' };
    photos.push(planted);
    assert.deepEqual(withheldReasons(planted), ['research-folder']);
    assert.deepEqual(pythonWithheld([planted]), [['research-folder']]);
    const py = pythonAnalytics(photos);
    assert.doesNotThrow(() => readAnalytics(py, photos));
    assert.ok(!JSON.stringify(py).includes('planted-research-001'));
    assert.equal(py.basis.left_out, REAL.basis.left_out + 1);
    assert.deepEqual(py.basis.photos, displayable(photos).map((p) => p.id));
    assert.deepEqual(py.exposure_clock.included.map((e) => e.id), REAL.exposure_clock.included.map((e) => e.id));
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
  // Astro escapes text (a title's apostrophe renders as &#39;); the checks read it as a reader would.
  const ENTITY = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
  const decode = (s) =>
    s.replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (_, e) =>
      e[0] !== '#' ? ENTITY[e.toLowerCase()] : String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))),
    );
  const text = (html) => decode(html.replace(/<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim());
  const ticksOf = (html) => [...html.matchAll(/class="xc__tick" data-photo="([^"]+)" data-minute="([^"]+)"/g)].map((m) => [m[1], Number(m[2])]);

  test('the real clock: one tick per placed exposure, "N of M", and every photo left off named with its reason', async () => {
    const clk = REAL.exposure_clock;
    const { counted: placed, of, missing } = clk.coverage;
    const html = await render('ExposureClock');
    assert.match(html, new RegExp(`data-placed="${placed}"`));
    assert.match(html, new RegExp(`data-left-off="${missing.length}"`));
    assert.deepEqual(ticksOf(html), clk.included.map((e) => [e.id, e.minute]));
    assert.equal((html.match(/class="xc__bar"/g) ?? []).length, REAL.histograms.hour_of_day.counts.filter((n) => n > 0).length);
    const t = text(html);
    assert.match(t, new RegExp(`\\b${placed} of ${of}\\b`));
    assert.deepEqual(Object.keys(clk.excluded_by_reason), ['correction_source none']);
    assert.match(t, new RegExp(`Left off: ${missing.length} of ${of} photographs: ${re(titled(missing[0]))}, `));
    assert.match(t, /\. Their times come from a camera clock not yet checked against a phone, so they could be off\./);
    for (const id of missing) assert.ok(t.includes(`(${id})`), id);
  });

  test('planted clock gaps: every photo left off is named, and a missing correction_source never prints as None', async () => {
    const [frame, alone] = CROPS;
    const noSource = 'morocco-20250403-001';
    assertNone(alone, noSource);
    const photos = plantedManual([alone]);
    delete byId(noSource, photos).time.correction_source;
    const html = await render('ExposureClock', { analytics: computeAnalytics(photos), photos });
    const t = text(html);
    const of = REAL.exposure_clock.coverage.of;
    const left = REAL.exposure_clock.coverage.missing.length - 1;
    assert.doesNotMatch(t, /None/);
    assert.match(t, new RegExp(`Left off: ${left} of ${of} photographs\\. 1 photograph, ${re(titled(noSource))}: it has no record of whether its clock was checked\\.`));
    assert.match(t, new RegExp(`${left - 1} photographs, .*${re(titled(frame))}.*: their times come from a camera clock not yet checked`));
    const leftIds = html.match(/data-missing="([^"]*)"/)[1].split(' ');
    assert.equal(leftIds.length, left);
    for (const id of leftIds) assert.ok(t.includes(`(${id})`), id);
    // The planted crop is placed alone, at its own time; its unplaced partners are not listed with it.
    const li = html.match(new RegExp(`<li data-photo="${alone}"[^>]*>([\\s\\S]*?)</li>`));
    assert.ok(li, `${alone} is listed on the clock`);
    assert.equal(text(li[1]), `${hhmmss(alone).slice(0, 5)} ${nameOfId(alone)}`);
    for (const partner of CROPS.filter((id) => id !== alone)) assert.ok(!html.includes(`<li data-photo="${partner}"`), partner);
  });

  test('planted clock through the Python CLI: one tick per placed exposure, at its minute, and the rest counted', { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, async () => {
    const planted = [CROPS[0], CROPS[1], 'abisko-20250322-002', 'mallorca-20250406-001'];
    assertNone(...planted);
    const photos = plantedManual(planted);
    const analytics = pythonAnalytics(photos);
    const html = await render('ExposureClock', { analytics, photos });
    const ticks = ticksOf(html);
    // Two crops of one exposure are one tick, named by the first; each tick sits at its photo's corrected minute.
    const expected = [CROPS[0], 'abisko-20250322-002', 'mallorca-20250406-001'].map((id) => [id, minuteOf(id)]).sort((a, b) => a[1] - b[1]);
    assert.deepEqual(ticks.filter(([id]) => !PLACED.has(id)), expected);
    assert.deepEqual(ticks.filter(([id]) => PLACED.has(id)), REAL.exposure_clock.included.map((e) => [e.id, e.minute]));
    const { counted, of, missing } = REAL.exposure_clock.coverage;
    assert.match(html, new RegExp(`data-placed="${counted + 4}"`));
    assert.match(html, new RegExp(`data-left-off="${missing.length - 4}"`));
    const first = analytics.exposure_clock.coverage.missing[0];
    assert.match(text(html), new RegExp(`Left off: ${missing.length - 4} of ${of} photographs: ${re(titled(first))}, `));
    assert.match(text(html), new RegExp(`${hhmmss('abisko-20250322-002').slice(0, 5)} ${re(nameOfId('abisko-20250322-002'))}`));
  });

  /** The ledger's rows and withheld items as rendered: every one must match the data it was given. */
  function ledgerParts(html) {
    const rowHtml = Object.fromEntries([...html.matchAll(/data-entry="([^"]+)"[\s\S]*?<\/div>/g)].map((m) => [m[1], m[0]]));
    const dd = (cls) => Object.fromEntries(Object.entries(rowHtml).map(([id, h]) => [id, h.match(new RegExp(`class="${cls}"[^>]*>([^<]*)<`))?.[1] ?? null]).map(([id, v]) => [id, v === null ? null : decode(v)]));
    return {
      // An empty data-missing renders as a bare attribute.
      rows: [...html.matchAll(/data-entry="([^"]+)" data-counted="(\d+)" data-of="(\d+)" data-missing(?:="([^"]*)")?/g)].map((m) => ({
        id: m[1], counted: Number(m[2]), of: Number(m[3]), missing: m[4] ? m[4].split(' ') : [],
      })),
      withheld: [...html.matchAll(/data-withheld-id="([^"]+)"/g)].map((m) => m[1]),
      // Each row's source line (the photographs a figure came from) and its coverage line, by entry id.
      details: dd('xl__detail'),
      coverage: dd('xl__coverage'),
      // Each withheld number's sentence, by id.
      withheldText: Object.fromEntries([...html.matchAll(/<li data-withheld-id="([^"]+)"[^>]*>([\s\S]*?)<\/li>/g)].map((m) => [m[1], text(m[2])])),
    };
  }
  /** "Title (id)" for each source photo of a figure, joined as the ledger joins them. */
  const sourcesText = (ids, photos) => ids.map((id) => titled(id, photos)).join(' · ');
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
  /** A label scoped to its coverage when the figure does not stand on every exposure. */
  const scoped = (label, c) => (c.counted === c.of ? label : `${label} among ${c.counted} of ${c.of} exposures`);
  /** How a coverage line opens: "From all N exposures." or the gap, which then names each exposure it lacks. */
  const coverageOpening = (what, c) => (c.missing.length ? `No ${what} for ${c.missing.length} of ${c.of} exposures: ` : `From all ${c.of} exposures.`);

  test('the real exposure ledger: each figure sourced and scoped to its coverage, and every withheld number named', async () => {
    const html = await render('ExposureLedger');
    assertLedgerNamesEverything(html, REAL);
    const t = text(html);
    const { coverage, withheldText } = ledgerParts(html);
    const crops = REAL.basis.same_frame;
    const cropNote = crops.length > 1 ? ` ${crops.flat().length} are crops of ${crops.length} exposures\\.` : crops.length === 1 ? ' \\w+ are crops of the same exposure\\.' : '';
    assert.match(t, new RegExp(`exposures ${REAL.basis.frames} Behind all ${REAL.basis.photos.length} photographs shown\\.${cropNote}`));
    const stacks = (e) => e.stacks_counted?.length;
    const ROW = {
      'longest-exposure': (e) => [scoped('longest single exposure', e.coverage), formatSeconds(e.value), sourcesText(e.inputs), 'shutter time on record'],
      'highest-iso': (e) => [scoped('highest ISO', e.coverage), String(e.value), sourcesText(e.inputs), 'ISO on record'],
      'latest-local-time': (e) => [scoped('latest local time', e.coverage), e.value.slice(0, 5), sourcesText(e.inputs), 'checked camera clock'],
      'shutter-open': (e) => [
        'with the shutter open',
        formatSeconds(e.value),
        stacks(e) ? `Every frame of ${stacks(e)} stack${stacks(e) === 1 ? '' : 's'} included.` : "One exposure per photograph. No stack's frames are on record yet, so none are counted.",
        'exposure time on record',
      ],
    };
    for (const e of REAL.exposure_ledger.entries.filter((x) => x.id !== 'frames')) {
      const [label, figure, detail, what] = ROW[e.id](e);
      assert.ok(t.includes(`${label} ${figure} ${detail} ${coverageOpening(what, e.coverage)}`), e.id);
      assert.ok(coverage[e.id].startsWith(coverageOpening(what, e.coverage)), e.id);
    }
    const WITHHELD = {
      'shutter-open': (c) => `The total time with the shutter open. ${coverageOpening('exposure time on record', c)}`,
      'longest-exposure': (c) => `The longest single exposure. ${coverageOpening('shutter time on record', c)}`,
      'highest-iso': (c) => `The highest ISO. ${coverageOpening('ISO on record', c)}`,
      'latest-local-time': (c) => `The latest local time. ${coverageOpening('checked camera clock', c)}`,
      'coldest-shoot': () => 'The coldest shoot, which needs the weather at capture.',
      'highest-shoot': () => 'The highest shoot, which needs a verified position.',
    };
    assert.ok(t.includes('Not shown yet: '));
    for (const w of REAL.exposure_ledger.withheld) assert.ok(withheldText[w.id].startsWith(WITHHELD[w.id](w.coverage).trim()), w.id);
    for (const w of REAL.exposure_ledger.withheld) {
      const shown = { 'shutter-open': /with the shutter open \d/, 'latest-local-time': /latest local time( among \d+ of \d+ exposures)? \d/ }[w.id];
      if (shown) assert.doesNotMatch(t, shown, w.id);
    }
  });

  test("planted negative, GATE-A's string f-number: the page names the frame without ISO and claims no highest ISO over all frames", { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, async () => {
    const id = 'hallstatt-feb-20250224-001';
    const iso0 = LEDGER(REAL, 'highest-iso').coverage;
    const focal0 = REAL.histograms.focal_35mm.coverage;
    assert.ok(!iso0.missing.includes(id) && !focal0.missing.includes(id), `${id} has an ISO and a focal length in the real set`);
    const photos = plantedStringFnumber();
    const analytics = pythonAnalytics(photos);
    const html = await render('ExposureLedger', { analytics, photos });
    assertLedgerNamesEverything(html, analytics, photos);
    const t = text(html);
    const iso = LEDGER(analytics, 'highest-iso');
    assert.ok(t.includes(`highest ISO among ${iso0.counted - 1} of ${iso0.of} exposures ${iso.value} ${sourcesText(iso.inputs, photos)} No ISO on record for ${iso0.missing.length + 1} of ${iso0.of} exposures: `));
    assert.ok(ledgerParts(html).coverage['highest-iso'].includes(titled(id, photos)));
    assert.doesNotMatch(t, /highest ISO \d/);
    const hist = text(await render('Histograms', { analytics, photos }));
    const f = analytics.histograms.focal_35mm;
    const top = f.values.reduce((b, v) => (v.frames > b.frames ? v : b));
    assert.match(hist, new RegExp(`one dot per exposure\\. No focal length on record for ${focal0.missing.length + 1} of ${focal0.of} exposures: .*${re(titled(id, photos))}.*\\. ${top.frames} of the ${f.coverage.counted} at ${top.mm} mm\\.`));
  });

  test('planted: a frame without a shutter time is named where the total would be, and under the longest exposure', async () => {
    const id = 'abisko-20250322-002';
    const longest0 = LEDGER(REAL, 'longest-exposure');
    const shutter0 = LEDGER(REAL, 'shutter-open').coverage;
    assert.ok(longest0.inputs.includes(id) && longest0.inputs.length > 1, `${id} is one of the longest exposures, not the only one`);
    const photos = clone(content.photos);
    delete byId(id, photos).exposure.shutter_s;
    const analytics = computeAnalytics(photos);
    const html = await render('ExposureLedger', { analytics, photos });
    assertLedgerNamesEverything(html, analytics, photos);
    const t = text(html);
    const n = REAL.basis.frames;
    const { details, coverage, withheldText } = ledgerParts(html);
    assert.doesNotMatch(t, /with the shutter open \d/);
    assert.ok(withheldText['shutter-open'].startsWith(`The total time with the shutter open. No exposure time on record for ${shutter0.missing.length + 1} of ${n} exposures: `));
    assert.ok(withheldText['shutter-open'].includes(titled(id)));
    assert.ok(t.includes(`longest single exposure among ${longest0.coverage.counted - 1} of ${n} exposures ${formatSeconds(longest0.value)} `));
    assert.equal(details['longest-exposure'], sourcesText(longest0.inputs.filter((x) => x !== id)));
    assert.ok(coverage['longest-exposure'].startsWith(`No shutter time on record for ${longest0.coverage.missing.length + 1} of ${n} exposures: `));
    assert.ok(coverage['longest-exposure'].includes(titled(id)));
  });

  test('planted: figures whose sources share a title name each photograph by its id', async () => {
    // Planted exposure values: the first Abisko aurora frame at the longest real shutter time, beside
    // the second, and both Morocco dunes frames at twice the highest real ISO. (The latest-local-time
    // figure is shown on the real set, and assertLedgerNamesEverything checks it is named by title and id.)
    const longest0 = LEDGER(REAL, 'longest-exposure');
    const iso0 = LEDGER(REAL, 'highest-iso');
    assert.ok(longest0.inputs.includes('abisko-20250322-002') && !longest0.inputs.includes('abisko-20250322-001'));
    const photos = clone(content.photos);
    byId('abisko-20250322-001', photos).exposure.shutter_s = longest0.value;
    const iso = iso0.value * 2;
    for (const id of ['morocco-20250403-002', 'morocco-20250403-003']) byId(id, photos).exposure.iso = iso;
    assert.equal(nameOfId('abisko-20250322-001'), nameOfId('abisko-20250322-002'));
    assert.equal(nameOfId('morocco-20250403-002'), nameOfId('morocco-20250403-003'));
    const analytics = computeAnalytics(photos);
    const html = await render('ExposureLedger', { analytics, photos });
    assertLedgerNamesEverything(html, analytics, photos);
    const { details } = ledgerParts(html);
    assert.equal(details['longest-exposure'], sourcesText([...longest0.inputs, 'abisko-20250322-001'].sort(), photos));
    assert.ok(details['longest-exposure'].startsWith('Abisko aurora (abisko-20250322-001) · Abisko aurora (abisko-20250322-002)'));
    assert.equal(details['highest-iso'], 'Morocco dunes (morocco-20250403-002) · Morocco dunes (morocco-20250403-003)');
    assert.ok(text(html).includes(`${scoped('highest ISO', iso0.coverage)} ${iso} Morocco dunes (morocco-20250403-002) · Morocco dunes (morocco-20250403-003) ${coverageOpening('ISO on record', iso0.coverage)}`));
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
    const comp = REAL.composition;
    const [lead, share] = Object.entries(comp.groups).filter(([g]) => g !== 'other').sort((a, b) => b[1] - a[1])[0];
    assert.match(t, new RegExp(`${percent(share)}% of the pixels read as ${GROUP_LABEL[lead].toLowerCase()}\\. People: ${percent(comp.groups.person)}%\\.`));
    assert.match(html, /href="https:\/\/huggingface\.co\/microsoft\/beit-large-finetuned-ade-640-640"/);
    assert.match(t, /The labels describe pixels\. They say nothing about what a photograph is about or why it was taken\./);
    assert.match(t, /The model has no snow class/);
    const c = comp.coverage;
    assert.match(t, new RegExp(`averaged over ${c.counted === c.of ? `all ${c.of}` : `${c.counted} of the ${c.of}`} photographs shown, each counted once`));
    for (const id of comp.photos_not_segmented) assert.ok(t.includes(`(${id})`), `not segmented, not named: ${id}`);
    const chk = comp.check;
    const n = comp.photos_segmented.length;
    const verdicts = [[chk.by_verdict.right, 'read right'], [chk.by_verdict['partly-wrong'], 'partly misread'], [chk.by_verdict.wrong, 'misread']]
      .filter(([k]) => k > 0)
      .map(([k, w]) => `${k} ${w}`)
      .join(', ');
    const over = chk.checked.length === n ? `all ${n}` : `${chk.checked.length} of ${n}`;
    assert.match(t, new RegExp(`Checked visually against ${over} photographs by Claude Opus 5\\.5, the AI model that built this section, not by Jack: ${verdicts}\\.`));
    // Read right after the re-check (verifier-T16), so not in the misread list.
    assert.ok(!chk.misread.some((m) => m.id === 'hallstatt-feb-20250224-001'));
    assert.ok(!html.includes('<li data-photo="hallstatt-feb-20250224-001"'));
    assert.deepEqual(
      [...html.matchAll(/<li data-photo="([^"]+)" data-verdict="([^"]+)"/g)].map((m) => [m[1], m[2]]),
      chk.misread.map((m) => [m.id, m.verdict]),
    );
    const bands = [...html.matchAll(/class="cp__band" data-group="([^"]+)"/g)].map((m) => m[1]);
    assert.deepEqual(new Set(bands), new Set(Object.entries(comp.groups).filter(([, v]) => v > 0).map(([g]) => g)));
  });

  test('histograms: one dot per exposure and one row per lens string, each naming what it lacks, and the camera split named as withheld', async () => {
    const html = await render('Histograms');
    const { focal_35mm: f, lens: l } = REAL.histograms;
    const dots = f.values.reduce((n, v) => n + v.frames, 0);
    assert.equal(dots, f.coverage.counted);
    assert.equal((html.match(/class="hg__dot"/g) ?? []).length, dots);
    assert.deepEqual([...html.matchAll(/data-lens="([^"]+)"/g)].map((m) => decode(m[1])), l.values.map((v) => v.lens));
    const t = text(html);
    assert.ok(t.includes(l.values.map((v) => `${lensName(v.lens)} ${v.frames}`).join(' ')));
    const top = f.values.reduce((b, v) => (v.frames > b.frames ? v : b));
    const focalLead = f.coverage.missing.length
      ? `one dot per exposure. No focal length on record for ${f.coverage.missing.length} of ${f.coverage.of} exposures: `
      : `for all ${f.coverage.of} exposures, one dot each. `;
    assert.match(t, new RegExp(`Focal length in mm, 35 mm equivalent, ${re(focalLead)}.*${top.frames} of the ${f.coverage.counted} at ${top.mm} mm\\.`));
    const lensLead = l.coverage.missing.length ? `No lens on record for ${l.coverage.missing.length} of ${l.coverage.of} exposures: ` : `Lens recorded for all ${l.coverage.of} exposures.`;
    assert.ok(t.includes(lensLead));
    for (const id of new Set([...f.coverage.missing, ...l.coverage.missing])) assert.ok(t.includes(`(${id})`), id);
    assert.match(t, /Not shown: a split by camera body, until the bodies are confirmed\./);
  });

  test('histograms: one row per lens, however the EXIF spells it', {
    todo: "product bug: one lens is two rows when its EXIF is written two ways ('30.0 mm f/1.4' and '30mm f/1.4'; '18.0-300.0 mm f/3.5-5.6' and '18-300mm f/3.5-5.6'); lens strings are bucketed as recorded",
  }, async () => {
    const html = await render('Histograms');
    const names = [...html.matchAll(/class="hg__lens-name"[^>]*>([^<]*)</g)].map((m) => decode(m[1]));
    assert.ok(names.length > 0);
    const key = (s) => s.replace(/\s+/g, '');
    assert.equal(new Set(names.map(key)).size, names.length, names.join(' | '));
  });

  test('planted: a photo without a composition is named and left out of the shares', async () => {
    const chk = REAL.composition.check;
    const id = chk.checked[0];
    assert.ok(REAL.composition.photos_segmented.includes(id), `${id} is segmented and checked in the real set`);
    const photos = clone(content.photos);
    delete byId(id, photos).composition;
    const analytics = computeAnalytics(photos);
    const t = text(await render('Composition', { analytics, photos }));
    const c = REAL.composition.coverage;
    assert.match(t, new RegExp(`averaged over ${c.counted - 1} of the ${c.of} photographs shown, each counted once`));
    assert.match(t, new RegExp(`Not segmented yet, so left out of these shares: .*${re(titled(id))}`));
    const n = REAL.composition.photos_segmented.length - 1;
    const checked = chk.checked.length - 1;
    assert.match(t, new RegExp(`Checked visually against ${checked === n ? `all ${n}` : `${checked} of ${n}`} photographs`));
  });

  test('planted camera name: no component renders the camera field, real or planted', async () => {
    const photos = clone(content.photos);
    for (const p of photos) p.exposure = { ...p.exposure, camera: 'PLANTED-BODY-7Q' };
    const analytics = computeAnalytics(photos);
    for (const props of [{}, { analytics, photos }]) {
      const html = await render('Analytics', props);
      for (const c of [...BODIES_NOT_IN_LENSES, 'PLANTED-BODY-7Q', 'D7500', 'NIKON', 'Nikon']) assert.ok(!html.includes(c), c);
    }
  });

  test('no camera body named in the photos reaches the rendered analytics', { todo: BODY_IN_LENS }, async () => {
    const html = await render('Analytics');
    for (const c of CAMERAS) assert.ok(!html.includes(c), c);
  });

  test('planted stale analytics fail the render rather than drawing wrong numbers', async () => {
    const photos = plantedManual(['mallorca-20250406-001']);
    await assert.rejects(render('ExposureClock', { analytics: REAL, photos }), /analytics: .*exposure_clock\.included/);
  });
});
