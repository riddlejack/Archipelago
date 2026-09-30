// node --test scripts/: the rendition copy (stage-renditions.mjs) on a copy of
// the real renditions in public/photos, laid out the way `astro build` leaves
// dist/. Marks and people values are planted in temp copies of the real
// content set only; they say nothing about who is in any photograph.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as policy from '../src/lib/content.ts';
import { distProblem, stageRenditions } from './stage-renditions.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'stage-renditions.mjs');
const publicPhotos = resolve(here, '../public/photos');
const real = JSON.parse(readFileSync(resolve(here, '../../content/photography/content.json'), 'utf8'));
const largest = (p) => [...p.renditions.sizes].sort((a, b) => b.w - a.w)[0];

/** A temp dist/ as astro build leaves it: one page, and public/photos copied whole. */
function builtDist(pageFor = []) {
  const root = mkdtempSync(join(tmpdir(), 'stage-renditions-'));
  const dist = join(root, 'dist');
  mkdirSync(dist);
  cpSync(publicPhotos, join(dist, 'photos'), { recursive: true });
  const imgs = pageFor.map((p) => `<img src="${largest(p).webp}" data-photo-id="${p.id}">`).join('\n');
  writeFileSync(join(dist, 'index.html'), `<!doctype html><html><body>${imgs}</body></html>`);
  return { root, dist, done: () => rmSync(root, { recursive: true, force: true }) };
}

/** Real content with the planted negative: [0] rejected, [1] uncleared friends (rejected, as policy requires), [2] wrong version. */
function plantedDoc({ peopleOnRest = false } = {}) {
  const doc = structuredClone(real);
  for (const p of doc.photos) {
    delete p.people;
    delete p.wrong_version;
    if (p.curation === 'reject') p.curation = 'candidate';
  }
  doc.photos[0].curation = 'reject';
  doc.photos[1].people = 'friends-uncleared';
  doc.photos[1].curation = 'reject';
  doc.photos[2].wrong_version = true;
  if (peopleOnRest) for (const p of doc.photos.slice(3)) p.people = 'none';
  return doc;
}
const withheldIds = (doc) => doc.photos.slice(0, 3).map((p) => p.id);
const restIds = (doc) => doc.photos.slice(3).map((p) => p.id);

test('before staging, the copy Astro makes holds a folder for every photo, withheld or not', () => {
  const b = builtDist();
  try {
    const folders = new Set(readdirSync(join(b.dist, 'photos')));
    for (const p of real.photos) assert.ok(folders.has(p.id), `${p.id} (run pipeline/run.sh)`);
  } finally {
    b.done();
  }
});

test('local build: rejected, uncleared-friend and wrong-version folders are left out; the rest stay with every file', () => {
  const doc = plantedDoc();
  const b = builtDist(doc.photos.slice(3, 5));
  try {
    const r = stageRenditions({ dist: b.dist, photos: doc.photos, mode: 'local', policy });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(readdirSync(join(b.dist, 'photos')).sort(), restIds(doc).sort());
    for (const id of withheldIds(doc)) assert.equal(existsSync(join(b.dist, 'photos', id)), false, id);
    assert.deepEqual(
      Object.fromEntries(r.removed.map((x) => [x.name, x.why])),
      { [doc.photos[0].id]: 'reject', [doc.photos[1].id]: 'reject, friends-uncleared', [doc.photos[2].id]: 'wrong-version' },
    );
    for (const p of doc.photos.slice(3)) {
      for (const s of p.renditions.sizes) {
        for (const url of [s.avif, s.webp]) {
          assert.deepEqual(readFileSync(join(b.dist, url)), readFileSync(join(publicPhotos, '..', url)), url);
        }
      }
    }
  } finally {
    b.done();
  }
});

test('publish build: only publishable folders stay, and a displayed photo without people fails the step and is left out too', () => {
  const doc = plantedDoc({ peopleOnRest: true });
  delete doc.photos[3].people;
  const b = builtDist(doc.photos.slice(4, 6));
  try {
    const r = stageRenditions({ dist: b.dist, photos: doc.photos, mode: 'publish', policy });
    assert.deepEqual(r.errors.filter((e) => /people is not set/.test(e)).length, 1);
    assert.match(r.errors[0], new RegExp(`publish: ${doc.photos[3].id}: people is not set`));
    assert.deepEqual(readdirSync(join(b.dist, 'photos')).sort(), doc.photos.slice(4).map((p) => p.id).sort());
    assert.equal(r.removed.find((x) => x.name === doc.photos[3].id).why, 'people not set');
  } finally {
    b.done();
  }
});

test('publish build with people set on every displayed photo: no errors, withheld folders absent', () => {
  const doc = plantedDoc({ peopleOnRest: true });
  const b = builtDist(doc.photos.slice(3));
  try {
    const r = stageRenditions({ dist: b.dist, photos: doc.photos, mode: 'publish', policy });
    assert.deepEqual(r.errors, []);
    assert.deepEqual(readdirSync(join(b.dist, 'photos')).sort(), restIds(doc).sort());
  } finally {
    b.done();
  }
});

test('a built page that still points at a withheld photo fails the step', () => {
  const doc = plantedDoc();
  const b = builtDist([doc.photos[0], doc.photos[5]]);
  try {
    const r = stageRenditions({ dist: b.dist, photos: doc.photos, mode: 'local', policy });
    assert.equal(r.errors.length, 1);
    assert.match(r.errors[0], new RegExp(`index\\.html points at /photos/${doc.photos[0].id}/, a photo this build may not show \\(reject\\)`));
    assert.equal(existsSync(join(b.dist, 'photos', doc.photos[0].id)), false);
  } finally {
    b.done();
  }
});

test('a folder for no photo in content.json is left out; a missing rendition of an allowed photo fails', () => {
  const doc = plantedDoc();
  const b = builtDist();
  try {
    cpSync(join(b.dist, 'photos', doc.photos[4].id), join(b.dist, 'photos', 'stale-folder'), { recursive: true });
    const gone = largest(doc.photos[5]).avif;
    rmSync(join(b.dist, gone));
    const r = stageRenditions({ dist: b.dist, photos: doc.photos, mode: 'local', policy });
    assert.equal(existsSync(join(b.dist, 'photos', 'stale-folder')), false);
    assert.equal(r.removed.find((x) => x.name === 'stale-folder').why, 'not a photo in content.json');
    assert.deepEqual(r.errors, [`${doc.photos[5].id}: rendition missing from ${b.dist}: ${gone}`]);
  } finally {
    b.done();
  }
});

test('a rendition URL outside its own photo folder fails, because staging by folder could not cover it', () => {
  const doc = plantedDoc();
  doc.photos[4].renditions.sizes[0].webp = `/photos/${doc.photos[5].id}/480.webp`;
  const b = builtDist();
  try {
    const r = stageRenditions({ dist: b.dist, photos: doc.photos, mode: 'local', policy });
    assert.deepEqual(r.errors, [
      `${doc.photos[4].id}: rendition /photos/${doc.photos[5].id}/480.webp is not under /photos/${doc.photos[4].id}/, so it cannot be staged with its photo`,
    ]);
  } finally {
    b.done();
  }
});

test('distProblem refuses public/, any folder containing it, and a folder with no built page', () => {
  const site = mkdtempSync(join(tmpdir(), 'stage-site-'));
  try {
    mkdirSync(join(site, 'public', 'photos'), { recursive: true });
    mkdirSync(join(site, 'dist'));
    assert.match(distProblem(join(site, 'public'), site), /it is or contains/);
    assert.match(distProblem(join(site, 'public', 'photos'), site), /it is or contains/);
    assert.match(distProblem(site, site), /it is or contains/);
    assert.match(distProblem(dirname(site), site), /it is or contains/);
    assert.match(distProblem(join(site, 'dist'), site), /no built page/);
    assert.match(distProblem(join(site, 'nope'), site), /not a directory/);
    writeFileSync(join(site, 'dist', 'index.html'), '<!doctype html>');
    assert.equal(distProblem(join(site, 'dist'), site), null);
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
});

function cli(args, env = {}) {
  return spawnSync(process.execPath, [script, ...args], { encoding: 'utf8', env: { ...process.env, PUBLISH: '', ...env } });
}

test('CLI, PUBLISH=1: with people unset on displayed photos it exits 1 naming each, and leaves no withheld folder behind', () => {
  const doc = plantedDoc();
  const b = builtDist(doc.photos.slice(3, 4));
  const content = join(b.root, 'content.json');
  writeFileSync(content, JSON.stringify(doc));
  try {
    const r = cli(['--dist', b.dist, '--content', content], { PUBLISH: '1' });
    assert.equal(r.status, 1, r.stdout);
    for (const id of restIds(doc)) assert.match(r.stderr, new RegExp(`publish: ${id}: people is not set`));
    for (const id of withheldIds(doc)) assert.doesNotMatch(r.stderr, new RegExp(`publish: ${id}:`));
    assert.deepEqual(readdirSync(join(b.dist, 'photos')), []);
  } finally {
    b.done();
  }
});

test('CLI, PUBLISH=1 with people set: exit 0 and dist/photos holds exactly the publishable photos', () => {
  const doc = plantedDoc({ peopleOnRest: true });
  const b = builtDist(doc.photos.slice(3, 4));
  const content = join(b.root, 'content.json');
  writeFileSync(content, JSON.stringify(doc));
  try {
    const r = cli(['--dist', b.dist, '--content', content], { PUBLISH: '1' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`holds ${restIds(doc).length} photo folder\\(s\\), 3 left out \\(PUBLISH=1, publish build\\)`));
    assert.deepEqual(readdirSync(join(b.dist, 'photos')).sort(), restIds(doc).sort());
  } finally {
    b.done();
  }
});

// The content path given here does not exist, so even if the guard were broken
// the CLI would stop at "not found" before touching anything in the real public/.
test('CLI refuses public/ before it reads anything, and changes nothing there', () => {
  const before = readdirSync(publicPhotos).sort();
  const missing = join(tmpdir(), 'stage-renditions-no-such-content.json');
  for (const target of [resolve(publicPhotos, '..'), publicPhotos, resolve(here, '..')]) {
    const r = cli(['--dist', target, '--content', missing]);
    assert.equal(r.status, 1, target);
    assert.match(r.stderr, /refusing to stage .* it is or contains/, target);
  }
  assert.deepEqual(readdirSync(publicPhotos).sort(), before);
});
