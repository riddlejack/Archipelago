// Tests for the journey numbers (T11): src/journey/numbers/{numbers.ts,JourneyNumbers.astro}
// and content.json's `journey`, written by pipeline/journey.py. Run from site/ with
// `npm test` or `node --test scripts/journey-numbers.test.mjs` (Node 22.18+ strips types).
//
// The real-data tests read the committed content set. No travel leg is cleared for the
// repo, so the real journey has night numbers only. The leg tests are planted: they add
// constructed legs (real trip ids and dates, made-up distances) either through the real
// pipeline CLI (python -m pipeline.journey --legs <temp file>) or by changing an
// in-memory copy of the real journey, and they say so in their names. None of them is
// evidence about any real flight. The render tests compile the real .astro file through
// Astro's own Vite pipeline and container renderer, as the ledger and room tests do.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { JourneyDataError, SPECS, photosInScope, readJourney, shownNumbers } from '../src/journey/numbers/numbers.ts';
import { content, displayable, isDisplayable } from '../src/lib/content.ts';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const repoRoot = resolve(siteRoot, '..');
const clone = (x) => JSON.parse(JSON.stringify(x));
const REAL = content.journey;
const PYTHON = join(repoRoot, 'pipeline/.venv/bin/python');
const HAVE_PYTHON = existsSync(PYTHON);

/** A constructed flight leg on a real trip's dates; the distance is made up. */
const plantedLeg = (over = {}) => ({
  id: 'brussels-20250123-1',
  trip: 'brussels',
  from: 'Vienna',
  to: 'Brussels',
  mode: 'flight',
  date: '2025-01-23',
  status: 'flown',
  distance_km: 915,
  distance_source: 'estimated',
  ...over,
});

/** The real journey plus one constructed leg and the flight numbers the pipeline would compute for it. */
function withPlantedLeg(legOver = {}, numberOver = {}) {
  const j = clone(REAL);
  const leg = plantedLeg(legOver);
  j.legs = [leg];
  const est = leg.status === 'estimated' || leg.distance_source === 'estimated';
  j.numbers.push(
    { id: 'flights-taken', value: 1, unit: 'flights', op: 'count', inputs: { kind: 'legs', ids: [leg.id] }, source: 'legs',
      estimated: leg.status === 'estimated', status: leg.status === 'estimated' ? 'estimated' : 'supported' },
    { id: 'flight-km', value: leg.distance_km, unit: 'km', op: 'sum', field: 'distance_km', inputs: { kind: 'legs', ids: [leg.id] },
      source: 'legs', basis: { distance_source: { [leg.distance_source]: 1 } }, estimated: est, status: est ? 'estimated' : 'supported',
      ...numberOver },
  );
  j.withheld = j.withheld.filter((w) => !['flights-taken', 'flight-km'].includes(w.id));
  return j;
}

/** Runs the real pipeline CLI on a temporary legs file; returns its journey. */
function pipelineJourney(legs) {
  const root = mkdtempSync(join(tmpdir(), 't11-legs-'));
  try {
    writeFileSync(join(root, 'record.md'), 'Test clearance record for constructed legs. Not Jack\'s words.\n');
    mkdirSync(join(root, 'pipeline/config'), { recursive: true });
    const legsPath = join(root, 'pipeline/config/legs.json');
    writeFileSync(legsPath, JSON.stringify({ cleared: { by: 'test', record: 'record.md' }, legs }));
    const r = spawnSync(PYTHON, ['-m', 'pipeline.journey', '--repo-root', root, '--legs', legsPath], {
      cwd: repoRoot,
      encoding: 'utf8',
      env: { ...process.env, PYTHONPATH: repoRoot },
    });
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const rowOf = (rows, id) => rows.find((r) => r.id === id);
const problemsOf = (fn) => {
  try {
    fn();
  } catch (e) {
    if (e instanceof JourneyDataError) return e.problems.join('\n');
    throw e;
  }
  assert.fail('expected a JourneyDataError');
};

describe('the real journey in content.json', () => {
  test('is present, passes every recomputation, and has the night numbers', () => {
    assert.ok(REAL, 'content.json has no journey; run pipeline/run.sh');
    const j = readJourney(REAL);
    const v = Object.fromEntries(j.numbers.map((n) => [n.id, n.value]));
    assert.deepEqual(v, { 'semester-nights': 116, 'nights-away': 49, 'vienna-nights': 67, 'trips-away': 13 });
    assert.equal(j.scope.start, '2025-01-14');
    assert.equal(j.scope.end, '2025-05-10');
  });

  test('every number carries a status and a source; the leg numbers are withheld, not shown', () => {
    for (const n of REAL.numbers) {
      assert.ok(['supported', 'reported', 'derived', 'estimated'].includes(n.status), n.id);
      assert.ok(['timeline', 'legs'].includes(n.source), n.id);
    }
    assert.deepEqual(REAL.legs, []);
    assert.deepEqual(REAL.withheld.map((w) => [w.id, w.reason]).sort(), [
      ['flight-km', 'no-cleared-legs'],
      ['flight-time', 'no-cleared-legs'],
      ['flights-taken', 'no-cleared-legs'],
      ['ground-km', 'no-cleared-legs'],
    ]);
    const ids = shownNumbers(readJourney(REAL)).map((r) => r.id);
    assert.deepEqual(ids, ['semester-nights', 'nights-away', 'vienna-nights', 'trips-away', 'photos-shown']);
  });

  test('the photo count is the displayable photos from the journey\'s trips, and says it is not a lifetime total', () => {
    const scope = new Set([REAL.scope.base, ...REAL.segments.map((g) => g.id)]);
    const expected = content.photos.filter((p) => isDisplayable(p) && scope.has(p.trip)).length;
    assert.ok(expected > 0);
    assert.ok(content.photos.some((p) => !scope.has(p.trip)), 'the content set has photos outside the semester (Wyoming)');
    const row = rowOf(shownNumbers(readJourney(REAL)), 'photos-shown');
    assert.equal(row.figure, String(expected));
    assert.equal(row.status, 'counted');
    assert.match(row.detail, /Not a count of every photograph taken/);
    // A constructed copy with one in-scope photo rejected counts one fewer.
    const photos = clone(displayable());
    const victim = photos.find((p) => scope.has(p.trip));
    victim.curation = 'reject';
    assert.equal(photosInScope(readJourney(REAL), photos.filter(isDisplayable)).length, expected - 1);
  });

  test('no real number is estimated, so the word appears nowhere', () => {
    for (const r of shownNumbers(readJourney(REAL))) {
      assert.equal(r.estimated, false, r.id);
      assert.doesNotMatch(r.text, /estimated/);
    }
  });
});

describe('planted negative: an estimated leg distance', () => {
  test('constructed leg with distance_source estimated: the km row says estimated', () => {
    const rows = shownNumbers(readJourney(withPlantedLeg()));
    const km = rowOf(rows, 'flight-km');
    assert.equal(km.estimated, true);
    assert.equal(km.qualifier, 'estimated');
    assert.match(km.text, /^915 flight km estimated$/);
    assert.equal(km.provenance, 'Travel records, estimated');
    assert.equal(rowOf(rows, 'flights-taken').estimated, false, 'the count depends on the leg status alone');
  });

  test('constructed leg whose km number is marked not estimated: the build refuses it', () => {
    const j = withPlantedLeg({}, { estimated: false, status: 'supported' });
    assert.match(problemsOf(() => readJourney(j)), /flight-km: its records include an estimate but it is not marked estimated/);
  });

  test('constructed leg, number flag cleared, resolver skipped: the row still says estimated', () => {
    const j = withPlantedLeg({}, { estimated: false, status: 'supported' });
    const km = rowOf(shownNumbers(j), 'flight-km');
    assert.equal(km.estimated, true);
    assert.match(km.text, /\bestimated\b/);
  });

  test('constructed leg with status estimated and a great-circle distance: still estimated', () => {
    const rows = shownNumbers(readJourney(withPlantedLeg({ status: 'estimated', distance_source: 'great-circle' })));
    assert.match(rowOf(rows, 'flight-km').text, /estimated$/);
    assert.match(rowOf(rows, 'flights-taken').text, /estimated$/);
  });

  test('constructed great-circle leg: not estimated, and the detail names the basis', () => {
    const km = rowOf(shownNumbers(readJourney(withPlantedLeg({ distance_source: 'great-circle' }))), 'flight-km');
    assert.equal(km.estimated, false);
    assert.equal(km.detail, 'Great-circle distance from departure to arrival');
    assert.equal(km.label, 'flight km', 'a great-circle total is not called distance flown');
  });

  test('through the real pipeline CLI: an estimated leg comes out estimated and renders the word', { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, () => {
    const j = pipelineJourney([
      { trip: 'brussels', from: 'Vienna', to: 'Brussels', mode: 'flight', date: '2025-01-23', status: 'flown', distance_km: 915, distance_source: 'great-circle' },
      { trip: 'prague', from: 'Vienna', to: 'Prague', mode: 'flight', date: '2025-01-31', status: 'flown', distance_km: 250, distance_source: 'estimated' },
      { trip: 'paris', from: 'Vienna', to: 'Paris', mode: 'flight', date: '2025-03-01', status: 'booked-unused', distance_km: 1000, distance_source: 'great-circle' },
    ]);
    const rows = shownNumbers(readJourney(j));
    const km = rowOf(rows, 'flight-km');
    assert.equal(km.text, '1,165 flight km estimated');
    assert.equal(km.detail, 'Estimated for 1 flight, great-circle for 1 flight');
    assert.equal(rowOf(rows, 'flights-taken').figure, '2', 'the booked-unused flight is not a flight taken');
    assert.equal(rowOf(rows, 'flights-booked-unused').figure, '1');
  });
});

describe('the site recomputes every number (constructed copies of the real journey)', () => {
  test('a changed value is refused', () => {
    const j = clone(REAL);
    j.numbers.find((n) => n.id === 'nights-away').value = 50;
    assert.match(problemsOf(() => readJourney(j)), /nights-away: value 50 does not match its records \(49\)/);
  });

  test('a dropped input is refused even when the value is adjusted to match', () => {
    const j = clone(REAL);
    const n = j.numbers.find((x) => x.id === 'nights-away');
    const dropped = n.inputs.ids.pop();
    n.value -= REAL.segments.find((g) => g.id === dropped).nights;
    assert.match(problemsOf(() => readJourney(j)), /nights-away: its inputs are not every record of its kind/);
  });

  test('a strengthened status is refused', () => {
    const j = clone(REAL);
    j.numbers.find((n) => n.id === 'vienna-nights').status = 'supported';
    assert.match(problemsOf(() => readJourney(j)), /vienna-nights: status supported, but its records give derived/);
  });

  test('a number the site has no copy for is refused', () => {
    const j = clone(REAL);
    j.numbers.push({ id: 'countries', value: 13, unit: 'countries', op: 'count', inputs: { kind: 'segments', ids: ['paris'] }, status: 'derived', estimated: false, source: 'timeline' });
    assert.match(problemsOf(() => readJourney(j)), /countries: the site has no copy/);
  });

  test('a leg carrying a private key is refused', () => {
    const j = withPlantedLeg({ booking_ref: 'X' });
    assert.match(problemsOf(() => readJourney(j)), /keys not allowed: booking_ref/);
  });

  test('a missing journey is refused', () => {
    assert.match(problemsOf(() => readJourney(undefined)), /run pipeline\/run.sh/);
  });

  test('every number the site knows has a spec with a source', () => {
    for (const [id, s] of Object.entries(SPECS)) assert.ok(['timeline', 'legs'].includes(s.source), id);
  });
});

// --- render tests ----------------------------------------------------------------------------

describe('rendered component', () => {
  let server;
  let container;
  let JourneyNumbers;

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
    JourneyNumbers = (await server.ssrLoadModule('/src/journey/numbers/JourneyNumbers.astro')).default;
    container = await experimental_AstroContainer.create();
  });

  after(async () => {
    await server?.close();
  });

  const render = (props = {}) => container.renderToString(JourneyNumbers, { props });
  const items = (html) => [...html.matchAll(/<div class="jn__item[^"]*" data-number="([^"]+)" data-status="([^"]+)" data-estimated="([^"]+)"/g)].map((m) => [m[1], m[2], m[3]]);
  const item = (html, id) => {
    const at = html.indexOf(`data-number="${id}"`);
    assert.ok(at >= 0, `no row ${id}`);
    const start = html.lastIndexOf('<div', at);
    const end = html.indexOf('</div>', start);
    return html.slice(start, end).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  };

  test('the real content set: the night numbers and the photo count, each with its provenance', async () => {
    const html = await render();
    const photos = String(photosInScope(readJourney(REAL), displayable()).length);
    assert.deepEqual(items(html), [
      ['semester-nights', 'supported', 'false'],
      ['nights-away', 'supported', 'false'],
      ['vienna-nights', 'derived', 'false'],
      ['trips-away', 'derived', 'false'],
      ['photos-shown', 'counted', 'false'],
    ]);
    assert.equal(item(html, 'semester-nights'), 'nights abroad 116 Travel timeline, supported by records');
    assert.equal(item(html, 'vienna-nights'), 'nights in Vienna 67 Nights not spent on a trip Derived from the travel timeline');
    assert.equal(item(html, 'photos-shown'), `photographs from these months ${photos} Not a count of every photograph taken Counted from the photographs on this site`);
    assert.match(html, /Vienna, Austria/);
    assert.match(html, /January 14 to May 10, 2025/);
    assert.match(html, /These numbers count recorded travel only, so a trip missing from the record is not included\./);
    const visible = html.replace(/<[^>]+>/g, ' ');
    assert.doesNotMatch(visible, /estimated/, 'no real number is estimated');
    assert.doesNotMatch(visible, /flight/i, 'no flight number renders while no leg is cleared');
  });

  test('planted negative, rendered: a constructed estimated leg prints "estimated" in its row', async () => {
    const html = await render({ journey: withPlantedLeg() });
    assert.deepEqual(items(html).find(([id]) => id === 'flight-km'), ['flight-km', 'estimated', 'true']);
    assert.equal(item(html, 'flight-km'), 'flight km 915 estimated Estimated distances Travel records, estimated');
  });

  test('planted negative, rendered through the real pipeline CLI', { skip: !HAVE_PYTHON && 'pipeline/.venv absent' }, async () => {
    const j = pipelineJourney([
      { trip: 'brussels', from: 'Vienna', to: 'Brussels', mode: 'flight', date: '2025-01-23', status: 'flown', distance_km: 915, distance_source: 'estimated' },
    ]);
    const html = await render({ journey: j });
    assert.match(item(html, 'flight-km'), /^flight km 915 estimated /);
  });

  test('planted negative, rendered: the flag cleared on a constructed estimated leg fails the render', async () => {
    await assert.rejects(render({ journey: withPlantedLeg({}, { estimated: false, status: 'supported' }) }), (e) => {
      assert.match(String(e.message), /flight-km: its records include an estimate but it is not marked estimated/);
      return true;
    });
  });
});
