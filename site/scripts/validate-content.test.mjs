// node --test scripts/: the build-time validator accepts the real content set
// and rejects copies of it broken in specific ways.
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
const real = JSON.parse(readFileSync(contentPath, 'utf8'));

function run(doc) {
  const dir = mkdtempSync(join(tmpdir(), 'validate-content-'));
  const file = join(dir, 'content.json');
  writeFileSync(file, JSON.stringify(doc));
  const r = spawnSync(process.execPath, [validator, file], { encoding: 'utf8' });
  rmSync(dir, { recursive: true, force: true });
  return r;
}

function broken(mutate) {
  const doc = structuredClone(real);
  mutate(doc);
  return run(doc);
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
