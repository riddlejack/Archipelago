// node --test scripts/: the build-time validator accepts the real content set
// and rejects copies of it broken in specific ways. The publish-gate tests at
// the end plant people values in temp copies only; those values say nothing
// about who is in any photograph.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const validator = join(here, 'validate-content.mjs');
const contentPath = resolve(here, '../../content/photography/content.json');
const sitePackage = resolve(here, '../package.json');
const real = JSON.parse(readFileSync(contentPath, 'utf8'));

// Local-build runs clear PUBLISH so an outer `PUBLISH=1 npm test` cannot change them.
function run(doc, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'validate-content-'));
  const file = join(dir, 'content.json');
  writeFileSync(file, JSON.stringify(doc));
  const r = spawnSync(process.execPath, [validator, file], {
    encoding: 'utf8',
    env: { ...process.env, PUBLISH: '', npm_package_json: sitePackage, ...env },
  });
  rmSync(dir, { recursive: true, force: true });
  return r;
}

function broken(mutate, env) {
  const doc = structuredClone(real);
  mutate(doc);
  return run(doc, env);
}

test('the real content set passes', () => {
  const r = run(real);
  assert.equal(r.status, 0, r.stderr);
});

test('a non date-time corrected_utc fails', () => {
  const r = broken((d) => { d.photos[0].time.corrected_utc = 'yesterday'; });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /corrected_utc: must match format "date-time"/);
});

test('a missing required field fails', () => {
  const r = broken((d) => { delete d.photos[0].renditions; });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /must have required property 'renditions'/);
});

test('a rendition that is not on disk fails', () => {
  const r = broken((d) => { d.photos[0].renditions.sizes[0].avif = '/photos/not-produced/480.avif'; });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /rendition missing/);
});

test('an uncleared friend photo that is not rejected fails', () => {
  const r = broken((d) => { d.photos[0].people = 'friends-uncleared'; });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /friends-uncleared/);
});

// ---- F1: wrong_version, and the publish gate (PUBLISH=1) ----------------------

const shownBySpec = (p) => p.curation !== 'reject' && p.people !== 'friends-uncleared' && p.wrong_version !== true;
const peopleUnsetLines = (stderr) => stderr.split('\n').filter((l) => /^publish: .+: people is not set/.test(l));
const listedIds = (stderr) => peopleUnsetLines(stderr).map((l) => l.match(/^publish: (\S+): /)[1]);

function packageJson(build) {
  const dir = mkdtempSync(join(tmpdir(), 'site-package-'));
  const file = join(dir, 'package.json');
  writeFileSync(file, JSON.stringify({ scripts: { build } }));
  return { file, done: () => rmSync(dir, { recursive: true, force: true }) };
}
const T0_BUILD = 'npm run validate && npm run check && ASTRO_TELEMETRY_DISABLED=1 astro build';

test('a wrong_version that is not a boolean fails', () => {
  const r = broken((d) => { d.photos[0].wrong_version = 'true'; });
  assert.equal(r.status, 1);
  assert.match(r.stderr, /wrong_version must be true or false/);
});

test('local build: people unset does not fail, and the would-be publish refusals are counted', () => {
  const r = run(real);
  assert.equal(r.status, 0, r.stderr);
  const blocked = real.photos.filter((p) => shownBySpec(p) && p.people === undefined).length;
  assert.match(r.stdout, new RegExp(`local build; ${real.photos.filter(shownBySpec).length} displayable`));
  if (blocked) assert.match(r.stdout, new RegExp(`a PUBLISH=1 build would refuse ${blocked} with people not set`));
});

test('PUBLISH=1 on the real content set lists exactly the displayed photos whose people is unset', () => {
  const expected = real.photos.filter((p) => shownBySpec(p) && p.people === undefined).map((p) => p.id);
  const r = run(real, { PUBLISH: '1' });
  assert.deepEqual(listedIds(r.stderr), expected);
  if (expected.length) {
    assert.equal(r.status, 1);
    assert.match(r.stderr, /PUBLISH=1, publish build/);
    assert.match(r.stderr, new RegExp(`${expected.length} photo\\(s\\) a page would display have no people value`));
  }
});

test('PUBLISH=1: withheld photos are not listed; every other unset photo is', () => {
  const doc = structuredClone(real);
  for (const p of doc.photos) delete p.people;
  doc.photos[0].curation = 'reject';
  doc.photos[1].people = 'friends-uncleared';
  doc.photos[1].curation = 'reject';
  doc.photos[2].wrong_version = true;
  const r = run(doc, { PUBLISH: '1' });
  assert.equal(r.status, 1);
  assert.deepEqual(listedIds(r.stderr), doc.photos.slice(3).map((p) => p.id));
  for (const p of doc.photos.slice(0, 3)) assert.doesNotMatch(r.stderr, new RegExp(`publish: ${p.id}:`));
});

test('PUBLISH=1 passes when every displayed photo has people set and the build runs the rendition copy', () => {
  const pkg = packageJson(`${T0_BUILD} && node scripts/stage-renditions.mjs`);
  try {
    const r = broken((d) => {
      for (const p of d.photos) p.people = 'none';
      d.photos[0].curation = 'reject';
      d.photos[1].people = 'friends-uncleared';
      d.photos[1].curation = 'reject';
      d.photos[2].wrong_version = true;
      delete d.photos[2].people;
    }, { PUBLISH: '1', npm_package_json: pkg.file });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`PUBLISH=1, publish build; ${real.photos.length - 3} displayable, ${real.photos.length - 3} publishable`));
  } finally {
    pkg.done();
  }
});

test('PUBLISH=1 fails while the build script does not run the rendition copy, even with people set', () => {
  const pkg = packageJson(T0_BUILD);
  try {
    const r = broken((d) => { for (const p of d.photos) p.people = 'none'; }, { PUBLISH: '1', npm_package_json: pkg.file });
    assert.equal(r.status, 1);
    assert.deepEqual(peopleUnsetLines(r.stderr), []);
    assert.match(r.stderr, /does not run "node scripts\/stage-renditions\.mjs" after "astro build"/);
    assert.match(r.stderr, /1 error\(s\)/);
  } finally {
    pkg.done();
  }
});

test('PUBLISH set to anything but 1 or 0 fails instead of building unchecked', () => {
  for (const v of ['true', 'yes', '2']) {
    const r = run(real, { PUBLISH: v });
    assert.equal(r.status, 1, v);
    assert.match(r.stderr, /PUBLISH must be 1/, v);
  }
  assert.equal(run(real, { PUBLISH: '0' }).status, 0);
});
