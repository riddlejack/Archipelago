// node --test scripts/: G1, the publish gate refuses a photo whose rendition files are not the ones
// content.json records (Codex GATE-A finding 2).
//
// The pipeline writes renditions.sha256 (every listed rendition file's sha256, keyed by URL) in the same
// content.json as the photo's own sha256. A run that fails after rendering leaves newer files in
// public/photos under the older record. Here that is planted in a temp mirror of the repo layout: the
// scripts and content.ts are byte-identical copies, public/photos holds copies of the real renditions, and
// one photo's file is overwritten with another real photo's rendition. The people values set on every photo
// in the temp content.json are plants so that the publish gate has no other reason to fail; they say nothing
// about who is in any photograph.
//
// The renditions are pipeline output (site/public/photos is gitignored), so a checkout without them, a fresh
// clone of the public repo among them, skips every test that copies them; only the content.json check runs.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { constants, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const repoRoot = resolve(siteRoot, '..');
const real = JSON.parse(readFileSync(join(repoRoot, 'content/photography/content.json'), 'utf8'));
const COPIES = ['scripts/validate-content.mjs', 'scripts/policy-runtime.mjs', 'src/lib/content.ts', 'package.json'];
const RENDITIONS = join(siteRoot, 'public/photos');
const needsRenditions = {
  skip: existsSync(RENDITIONS) ? false : 'renditions absent (site/public/photos is pipeline output): run pipeline/run.sh first',
};

/** A temp repo layout: byte-identical script copies, `doc` as content.json, and copies of the real renditions. */
function mirror(doc) {
  const root = mkdtempSync(join(tmpdir(), 'g1-rendition-binding-'));
  const site = join(root, 'site');
  for (const rel of COPIES) {
    mkdirSync(dirname(join(site, rel)), { recursive: true });
    cpSync(join(siteRoot, rel), join(site, rel));
    assert.deepEqual(readFileSync(join(site, rel)), readFileSync(join(siteRoot, rel)), rel);
  }
  symlinkSync(join(siteRoot, 'node_modules'), join(site, 'node_modules'), 'dir');
  mkdirSync(join(root, 'content/photography'), { recursive: true });
  cpSync(join(repoRoot, 'content/photography/photo-schema.json'), join(root, 'content/photography/photo-schema.json'));
  writeFileSync(join(root, 'content/photography/content.json'), JSON.stringify(doc));
  cpSync(RENDITIONS, join(site, 'public/photos'), { recursive: true, mode: constants.COPYFILE_FICLONE });
  return {
    root,
    file: (url) => join(site, 'public', url),
    run: (env = {}) => spawnSync(process.execPath, [join(site, 'scripts/validate-content.mjs')], {
      encoding: 'utf8',
      env: { ...process.env, PUBLISH: '', npm_package_json: join(site, 'package.json'), ...env },
    }),
    done: () => rmSync(root, { recursive: true, force: true }),
  };
}

/** The real content set with people set on every photo (a plant; see the header). */
function cleared() {
  const doc = structuredClone(real);
  for (const p of doc.photos) p.people = 'none';
  return doc;
}

const urlsOf = (p) => p.renditions.sizes.flatMap((s) => [s.avif, s.webp]);
const refusals = (stderr) => stderr.split('\n').filter((l) => /^publish: \S+: its renditions|^publish: \S+: content\.json records no sha256/.test(l));
const refusedIds = (stderr) => refusals(stderr).map((l) => l.match(/^publish: (\S+):/)[1]);

test('content.json records a sha256 for exactly the listed renditions of every photo, in order', () => {
  for (const p of real.photos) {
    assert.deepEqual(Object.keys(p.renditions.sha256), urlsOf(p), p.id);
  }
});

test('control: every listed rendition in public/photos hashes to what content.json records', needsRenditions, () => {
  const m = mirror(cleared());
  try {
    const r = m.run({ PUBLISH: '1' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`PUBLISH=1, publish build; ${real.photos.length} displayable, ${real.photos.length} publishable`));
    assert.deepEqual(refusals(r.stderr), []);
  } finally {
    m.done();
  }
});

test('PUBLISH=1 refuses, by name, a photo whose file was replaced after content.json was written', needsRenditions, () => {
  const doc = cleared();
  const [a, b] = doc.photos;
  const m = mirror(doc);
  try {
    const url = b.renditions.sizes[0].webp;
    writeFileSync(m.file(url), readFileSync(m.file(a.renditions.sizes[0].webp))); // real bytes, wrong photo
    const r = m.run({ PUBLISH: '1' });
    assert.equal(r.status, 1, r.stdout);
    assert.deepEqual(refusedIds(r.stderr), [b.id]);
    assert.match(r.stderr, new RegExp(`^publish: ${b.id}: its renditions were not made from content.json's file \\(sha256 ${b.sha256.slice(0, 12)}…\\): ${url} hashes to [0-9a-f]{12}…, content.json records ${b.renditions.sha256[url].slice(0, 12)}…; run pipeline/run.sh`, 'm'));
    assert.match(r.stderr, /validate-content: 1 error\(s\) .*\(PUBLISH=1, publish build\)/);

    // A local build still builds, and names the photo a publish build would refuse.
    const local = m.run();
    assert.equal(local.status, 0, local.stderr);
    assert.match(local.stdout, new RegExp(`note \\(a PUBLISH=1 build refuses this\\): publish: ${b.id}: its renditions were not made`));
    assert.match(local.stdout, /; 1 whose renditions are not the files content.json records \(listed above\)/);
  } finally {
    m.done();
  }
});

test('every differing file is counted, and a withheld photo with a replaced file is not named (it never ships)', needsRenditions, () => {
  const doc = cleared();
  const [a, b, c] = doc.photos;
  c.curation = 'reject';
  const m = mirror(doc);
  try {
    for (const url of urlsOf(b).slice(0, 3)) writeFileSync(m.file(url), readFileSync(m.file(urlsOf(a)[0])));
    writeFileSync(m.file(urlsOf(c)[0]), readFileSync(m.file(urlsOf(a)[0])));
    const r = m.run({ PUBLISH: '1' });
    assert.equal(r.status, 1);
    assert.deepEqual(refusedIds(r.stderr), [b.id]);
    assert.match(r.stderr, new RegExp(`^publish: ${b.id}: .* \\(and 2 more\\); run`, 'm'));
  } finally {
    m.done();
  }
});

test('PUBLISH=1 refuses a photo whose content.json records no, partial or extra rendition sha256s', needsRenditions, () => {
  const doc = cleared();
  const [a, b, c] = doc.photos;
  delete a.renditions.sha256;
  delete b.renditions.sha256[urlsOf(b)[1]];
  c.renditions.sha256[`/photos/${c.id}/9999.avif`] = c.renditions.sha256[urlsOf(c)[0]];
  const m = mirror(doc);
  try {
    const r = m.run({ PUBLISH: '1' });
    assert.equal(r.status, 1);
    assert.deepEqual(refusedIds(r.stderr), [a.id, b.id, c.id]);
    assert.match(r.stderr, new RegExp(`^publish: ${a.id}: content.json records no sha256 for its renditions \\(renditions.sha256\\)`, 'm'));
    assert.match(r.stderr, new RegExp(`^publish: ${b.id}: .*: ${urlsOf(b)[1]} has no recorded sha256`, 'm'));
    assert.match(r.stderr, new RegExp(`^publish: ${c.id}: .*: a sha256 is recorded for /photos/${c.id}/9999.avif, which is not a listed rendition`, 'm'));
  } finally {
    m.done();
  }
});

test('a recorded sha256 that is not a sha256 fails the schema in every mode', needsRenditions, () => {
  const doc = structuredClone(real);
  const p = doc.photos[0];
  p.renditions.sha256[urlsOf(p)[0]] = 'not-a-digest';
  const m = mirror(doc);
  try {
    const r = m.run();
    assert.equal(r.status, 1);
    assert.match(r.stderr, /schema: \/photos\/0\/renditions\/sha256\/.*must match pattern/);
  } finally {
    m.done();
  }
});
