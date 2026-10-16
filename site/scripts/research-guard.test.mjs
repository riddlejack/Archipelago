// node --test scripts/: G2, nothing from the archive's research/ folder reaches a
// page, the build gate or dist/ (GATE-A finding 3).
//
// The planted record is a copy of a real photo under a new id whose `file` points
// into research/. It exists only in memory and in temp copies of the content set;
// no file in any research/ folder is read. Planted people values say nothing
// about who is in any photograph.
//
// - withheldReasons() in src/lib/content.ts withholds it, so displayable() and
//   publishable() (what every page renders) leave it out.
// - scripts/validate-content.mjs, the first step of `npm run build`, fails on it
//   in a local build and in a publish build (PUBLISH=1), whatever its marks. It
//   runs as a byte-identical copy in a temp mirror of the repo layout whose
//   public/ holds a generated stand-in at every rendition URL (see
//   validatorMirror), so no test reads site/public/photos, which a fresh clone
//   does not have.
// - The rendition copy (scripts/stage-renditions.mjs) leaves its folder out of a
//   temp dist/, in both modes.
// Each negative has a control: the same record with a file outside research/.
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as policy from '../src/lib/content.ts';
import { stageRenditions } from './stage-renditions.mjs';

const { content, displayable, isDisplayable, isPublishable, publishable, blockingPublish, withheldReasons } = policy;
const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const repoRoot = resolve(siteRoot, '..');
const sitePackage = join(siteRoot, 'package.json');
const real = JSON.parse(readFileSync(join(repoRoot, 'content/photography/content.json'), 'utf8'));

const PLANTED_ID = 'planted-research-001';
const RESEARCH_FILE = 'research/planted-by-g2-test.jpg';
const CONTROL_FILE = 'By Location/2025 Abroad/Austria - Hallstatt - February/2025-02-24/planted-by-g2-test.jpg';
const FILE_REASONS = new Set(['research-folder', 'file-unknown']);
const fileReasons = (p) => withheldReasons(p).filter((r) => FILE_REASONS.has(r));

/** photos[0] under the planted id, pointing at `file`; `ownFolder` moves its rendition URLs under its own id. */
function plantedPhoto(file, marks = {}, { ownFolder = false } = {}) {
  const p = structuredClone(real.photos[0]);
  const old = p.id;
  p.id = PLANTED_ID;
  p.file = file;
  if (ownFolder) {
    for (const s of p.renditions.sizes) for (const f of ['avif', 'webp']) s[f] = s[f].replace(`/${old}/`, `/${PLANTED_ID}/`);
  }
  return { ...p, ...marks };
}

function docWith(photo, { peopleOnAll = false } = {}) {
  const doc = structuredClone(real);
  doc.photos.push(photo);
  if (peopleOnAll) for (const p of doc.photos) p.people = 'none';
  return doc;
}

// ---- the policy --------------------------------------------------------------

test('control: no photo in the real content set has a file reason, and a record without file has none', () => {
  for (const p of content.photos) assert.deepEqual(fileReasons(p), [], p.id);
  assert.deepEqual(withheldReasons({ curation: 'keep', people: 'none' }), []);
  assert.deepEqual(withheldReasons(plantedPhoto(CONTROL_FILE, { people: 'none' })), []);
  for (const file of ['By Location/Research notes/x.jpg', 'researcher/x.jpg', 'Trip/research-2025/x.jpg', 'research.jpg']) {
    assert.deepEqual(fileReasons(plantedPhoto(file)), [], file);
  }
});

test('a record whose file is under research/ is withheld, whatever its marks', () => {
  for (const marks of [{}, { curation: 'flagship', people: 'none', final_confirmed: true }, { curation: 'keep', people: 'strangers' }]) {
    const p = plantedPhoto(RESEARCH_FILE, marks);
    assert.deepEqual(withheldReasons(p), ['research-folder'], JSON.stringify(marks));
    assert.equal(isDisplayable(p), false);
    assert.equal(isPublishable(p), false);
  }
  const both = plantedPhoto(RESEARCH_FILE, { curation: 'reject' });
  assert.deepEqual(withheldReasons(both), ['reject', 'research-folder']);
});

test('other spellings of a research folder are withheld too, and a file that is not a path is withheld', () => {
  for (const file of ['Research/x.jpg', 'RESEARCH/x.jpg', 'By Location/Trip/research/x.jpg', 'research\\x.jpg', './research/x.jpg',
    '/Users/someone/archive/research/x.jpg', 'reſearch/x.jpg']) {
    assert.deepEqual(fileReasons(plantedPhoto(file)), ['research-folder'], file);
  }
  for (const file of [null, 42, ['research', 'x.jpg'], undefined]) {
    assert.deepEqual(fileReasons(plantedPhoto(file)), ['file-unknown'], String(file));
  }
});

test('displayable() and publishable(), which every page renders from, leave the planted record out', () => {
  const doc = docWith(plantedPhoto(RESEARCH_FILE, { curation: 'flagship' }), { peopleOnAll: true });
  const shown = displayable(doc.photos).map((p) => p.id);
  const cleared = publishable(doc.photos).map((p) => p.id);
  assert.equal(shown.includes(PLANTED_ID), false);
  assert.equal(cleared.includes(PLANTED_ID), false);
  assert.equal(blockingPublish(doc.photos).some((p) => p.id === PLANTED_ID), false);
  // Control: the same record outside research/ is shown and published.
  const ctl = docWith(plantedPhoto(CONTROL_FILE, { curation: 'flagship' }), { peopleOnAll: true });
  assert.equal(displayable(ctl.photos).some((p) => p.id === PLANTED_ID), true);
  assert.equal(publishable(ctl.photos).some((p) => p.id === PLANTED_ID), true);
});

// ---- the build gate (validate-content.mjs) -------------------------------------

const MIRRORED = ['scripts/validate-content.mjs', 'scripts/policy-runtime.mjs', 'src/lib/content.ts', 'package.json'];

/**
 * A temp repo layout for the validator, which checks renditions under its own site/public: byte-identical copies of
 * the scripts and content.ts, the real content.json and schema, node_modules linked, and at every rendition URL the
 * real content set lists a generated stand-in holding its own URL (no image bytes). `digest` maps each URL to its
 * stand-in's sha256.
 */
function validatorMirror() {
  const root = mkdtempSync(join(tmpdir(), 'research-guard-validator-'));
  const site = join(root, 'site');
  for (const rel of MIRRORED) {
    mkdirSync(dirname(join(site, rel)), { recursive: true });
    cpSync(join(siteRoot, rel), join(site, rel));
    assert.deepEqual(readFileSync(join(site, rel)), readFileSync(join(siteRoot, rel)), rel);
  }
  symlinkSync(join(siteRoot, 'node_modules'), join(site, 'node_modules'), 'dir');
  mkdirSync(join(root, 'content/photography'), { recursive: true });
  for (const f of ['content.json', 'photo-schema.json']) cpSync(join(repoRoot, 'content/photography', f), join(root, 'content/photography', f));
  const digest = new Map();
  for (const p of real.photos) {
    for (const url of p.renditions.sizes.flatMap((s) => [s.avif, s.webp])) {
      const body = `stand-in rendition for ${url}\n`;
      mkdirSync(dirname(join(site, 'public', url)), { recursive: true });
      writeFileSync(join(site, 'public', url), body);
      digest.set(url, createHash('sha256').update(body).digest('hex'));
    }
  }
  return { validator: join(site, 'scripts/validate-content.mjs'), digest, done: () => rmSync(root, { recursive: true, force: true }) };
}

let mirror;
before(() => {
  mirror = validatorMirror();
});
after(() => mirror?.done());

/** `doc` as the pipeline would record it for the stand-ins: each recorded rendition sha256 is its stand-in's. */
function boundToStandIns(doc) {
  const out = structuredClone(doc);
  for (const p of out.photos ?? []) {
    const recorded = p?.renditions?.sha256;
    if (!recorded || typeof recorded !== 'object') continue;
    for (const url of Object.keys(recorded)) if (mirror.digest.has(url)) recorded[url] = mirror.digest.get(url);
  }
  return out;
}

// The planted record keeps photos[0]'s rendition URLs here, which have stand-ins in the mirror's public/,
// so the path rule is the only thing that can fail it.
function validate(doc, env = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'research-guard-'));
  const file = join(dir, 'content.json');
  writeFileSync(file, JSON.stringify(boundToStandIns(doc)));
  const r = spawnSync(process.execPath, [mirror.validator, file], {
    encoding: 'utf8',
    env: { ...process.env, PUBLISH: '', npm_package_json: sitePackage, ...env },
  });
  rmSync(dir, { recursive: true, force: true });
  return r;
}
const RESEARCH_LINE = `policy: ${PLANTED_ID}: file "${RESEARCH_FILE}" is in a research/ folder; nothing from the archive's research/ folder may be in the content set`;
const errorLines = (stderr) => stderr.split('\n').filter((l) => /^(policy|schema|publish): /.test(l));

test('local build: validate-content fails on the planted record, whatever its curation, and passes the control', () => {
  const ctl = validate(docWith(plantedPhoto(CONTROL_FILE)));
  assert.equal(ctl.status, 0, ctl.stderr);
  for (const marks of [{}, { curation: 'reject' }, { curation: 'flagship', people: 'none' }]) {
    const r = validate(docWith(plantedPhoto(RESEARCH_FILE, marks)));
    assert.equal(r.status, 1, JSON.stringify(marks));
    assert.deepEqual(errorLines(r.stderr), [RESEARCH_LINE], r.stderr);
    assert.match(r.stderr, /1 error\(s\) in .* \(local build\)/);
  }
});

test('publish build (PUBLISH=1): validate-content fails on the planted record and passes the control', () => {
  const ctl = validate(docWith(plantedPhoto(CONTROL_FILE), { peopleOnAll: true }), { PUBLISH: '1' });
  assert.equal(ctl.status, 0, ctl.stderr);
  const r = validate(docWith(plantedPhoto(RESEARCH_FILE), { peopleOnAll: true }), { PUBLISH: '1' });
  assert.equal(r.status, 1);
  assert.deepEqual(errorLines(r.stderr), [RESEARCH_LINE], r.stderr);
  assert.match(r.stderr, /PUBLISH=1, publish build/);
});

test('validate-content fails on a planted file that is not a path', () => {
  const r = validate(docWith(plantedPhoto(42)));
  assert.equal(r.status, 1);
  assert.ok(errorLines(r.stderr).includes(`policy: ${PLANTED_ID}: file 42 is not a path, so it cannot be shown to lie outside research/`), r.stderr);
});

// ---- dist/ (the rendition copy) --------------------------------------------------

/** Every file URL content.json lists for p: rendition sizes, and a declared stack's intermediates, sequence and poster. */
function listedOf(p) {
  const urls = p.renditions.sizes.flatMap((s) => [s.avif, s.webp]);
  for (const it of p.stack?.intermediates ?? []) urls.push(it.file, ...(it.sizes ?? []).flatMap((s) => [s.avif, s.webp]));
  if (p.stack?.sequence) urls.push(p.stack.sequence.file, p.stack.sequence.poster);
  return [...new Set(urls)];
}

/** A temp site root whose dist/ holds one page and a file at every URL content.json lists for `photos`. */
function builtDist(photos, pageFor = []) {
  const root = mkdtempSync(join(tmpdir(), 'research-guard-dist-'));
  const site = join(root, 'site');
  const dist = join(site, 'dist');
  mkdirSync(join(site, 'public'), { recursive: true });
  for (const p of photos) {
    for (const url of listedOf(p)) {
      mkdirSync(dirname(join(dist, url)), { recursive: true });
      writeFileSync(join(dist, url), `test rendition file for ${url}\n`);
    }
  }
  const imgs = pageFor.map((p) => `<img src="${p.renditions.sizes[0].webp}">`).join('\n');
  writeFileSync(join(dist, 'index.html'), `<!doctype html><html><body>${imgs}</body></html>`);
  return { site, dist, done: () => rmSync(root, { recursive: true, force: true }) };
}

for (const mode of ['local', 'publish']) {
  test(`${mode} build: the rendition copy leaves the planted record's folder out of dist/, and keeps the control's`, () => {
    for (const [file, kept] of [[RESEARCH_FILE, false], [CONTROL_FILE, true]]) {
      const doc = docWith(plantedPhoto(file, {}, { ownFolder: true }), { peopleOnAll: true });
      const b = builtDist(doc.photos);
      try {
        assert.equal(existsSync(join(b.dist, 'photos', PLANTED_ID)), true, 'planted before staging');
        const r = stageRenditions({ dist: b.dist, photos: doc.photos, mode, policy, siteRoot: b.site });
        assert.deepEqual(r.errors, [], file);
        assert.equal(existsSync(join(b.dist, 'photos', PLANTED_ID)), kept, file);
        assert.deepEqual(readdirSync(join(b.dist, 'photos')).sort(), doc.photos.map((p) => p.id).filter((id) => kept || id !== PLANTED_ID).sort());
        if (!kept) assert.deepEqual(r.removed, [{ name: PLANTED_ID, why: 'research-folder' }]);
      } finally {
        b.done();
      }
    }
  });
}

test('a built page that points at the planted record fails the rendition copy', () => {
  const planted = plantedPhoto(RESEARCH_FILE, {}, { ownFolder: true });
  const doc = docWith(planted);
  const b = builtDist(doc.photos, [planted]);
  try {
    const r = stageRenditions({ dist: b.dist, photos: doc.photos, mode: 'local', policy, siteRoot: b.site });
    assert.deepEqual(r.errors, [`index.html points at /photos/${PLANTED_ID}/, a photo this build may not show (research-folder)`]);
    assert.equal(existsSync(join(b.dist, 'photos', PLANTED_ID)), false);
  } finally {
    b.done();
  }
});
