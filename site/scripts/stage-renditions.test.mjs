// node --test scripts/: the rendition copy (stage-renditions.mjs).
//
// The tests stage a temp dist/ laid out the way `astro build` leaves it: one
// page, and a photos/ folder with a file at every URL the real content.json
// lists (rendition sizes, and the stack intermediates and sequence of a photo
// that declares a stack). Those files are written here (each holds its own URL, so
// the tests can tell them apart); the step moves folders and never reads image
// bytes, and the tests never read the live site/public/photos, so pipeline
// output on this machine cannot change their result. The live proof is
// `npm run build`, which runs this step on the real site/dist.
//
// The step stages only <site root>/dist. The function tests give it a temp site
// root; the CLI tests run a byte-identical copy of the scripts inside a temp
// mirror of the repo layout, so its own site/dist is a temp folder, and run the
// real CLI only on paths it must refuse before touching anything.
//
// Marks and people values are planted in temp copies of the real content set
// only; they say nothing about who is in any photograph.
//
// The last test runs the relief step of `npm run build` exactly as scripts.build
// spells it, on temp copies of the committed relief outputs (F2 attempt 2).
//
// G3: inside a kept folder only the files content.json lists stay. The planted
// unlisted files (a stale 3000.avif, an intermediate from an earlier stack) and
// the stack records the tests set on photos[4] are test inputs in temp copies,
// labelled as plants. The real content set declares one stack of its own (the
// Hallstatt lake stack, hallstatt-apr-20250428-001), whose listed files the
// temp dist holds like any other photo's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as policy from '../src/lib/content.ts';
import { stageWiringProblem } from './policy-runtime.mjs';
import { allowedDists, distProblem, SITE_ROOT, stageRenditions } from './stage-renditions.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, 'stage-renditions.mjs');
const repoRoot = resolve(here, '../..');
const real = JSON.parse(readFileSync(resolve(repoRoot, 'content/photography/content.json'), 'utf8'));
const largest = (p) => [...p.renditions.sizes].sort((a, b) => b.w - a.w)[0];
const urlsOf = (p) => p.renditions.sizes.flatMap((s) => [s.avif, s.webp]);
const fileBody = (url) => `test rendition file for ${url}\n`;

/**
 * Every file URL the acceptance names for p: its rendition sizes and, when a stack is declared, each intermediate's
 * file and sizes and the stack's sequence video and poster. Written out here, independently of the step's own list.
 */
function listedOf(p) {
  const urls = urlsOf(p);
  for (const it of p.stack?.intermediates ?? []) urls.push(it.file, ...(it.sizes ?? []).flatMap((s) => [s.avif, s.webp]));
  if (p.stack?.sequence) urls.push(p.stack.sequence.file, p.stack.sequence.poster);
  return [...new Set(urls)].sort();
}

/** Every file content.json lists, written under `dir` at its URL path. */
function writeRenditions(dir, photos = real.photos) {
  for (const p of photos) {
    for (const url of listedOf(p)) {
      const f = join(dir, url);
      mkdirSync(dirname(f), { recursive: true });
      writeFileSync(f, fileBody(url));
    }
  }
}

/** A temp site root whose dist/ is as astro build leaves it: one page, and a folder for every photo. */
function builtDist(pageFor = []) {
  const root = mkdtempSync(join(tmpdir(), 'stage-renditions-'));
  const site = join(root, 'site');
  const dist = join(site, 'dist');
  mkdirSync(dist, { recursive: true });
  mkdirSync(join(site, 'public'));
  writeRenditions(dist);
  const imgs = pageFor.map((p) => `<img src="${largest(p).webp}" data-photo-id="${p.id}">`).join('\n');
  writeFileSync(join(dist, 'index.html'), `<!doctype html><html><body>${imgs}</body></html>`);
  return { root, site, dist, done: () => rmSync(root, { recursive: true, force: true }) };
}

const stage = (b, doc, mode) => stageRenditions({ dist: b.dist, photos: doc.photos, mode, policy, siteRoot: b.site });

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

test('the temp dist holds, before staging, a folder for every photo and a file for every listed URL', () => {
  const b = builtDist();
  try {
    const folders = new Set(readdirSync(join(b.dist, 'photos')));
    for (const p of real.photos) {
      assert.ok(folders.has(p.id), p.id);
      for (const url of listedOf(p)) assert.ok(existsSync(join(b.dist, url)), url);
    }
  } finally {
    b.done();
  }
});

test('local build: rejected, uncleared-friend and wrong-version folders are left out; the rest stay with every file', () => {
  const doc = plantedDoc();
  const b = builtDist(doc.photos.slice(3, 5));
  try {
    const r = stage(b, doc, 'local');
    assert.deepEqual(r.errors, []);
    assert.deepEqual(readdirSync(join(b.dist, 'photos')).sort(), restIds(doc).sort());
    for (const id of withheldIds(doc)) assert.equal(existsSync(join(b.dist, 'photos', id)), false, id);
    assert.deepEqual(
      Object.fromEntries(r.removed.map((x) => [x.name, x.why])),
      { [doc.photos[0].id]: 'reject', [doc.photos[1].id]: 'reject, friends-uncleared', [doc.photos[2].id]: 'wrong-version' },
    );
    for (const p of doc.photos.slice(3)) {
      for (const url of urlsOf(p)) assert.equal(readFileSync(join(b.dist, url), 'utf8'), fileBody(url), url);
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
    const r = stage(b, doc, 'publish');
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
    const r = stage(b, doc, 'publish');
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
    const r = stage(b, doc, 'local');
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
    const r = stage(b, doc, 'local');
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
    const r = stage(b, doc, 'local');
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
    rmSync(join(site, 'dist'), { recursive: true });
    assert.match(distProblem(join(site, 'dist'), site), /not a directory/);
    mkdirSync(join(site, 'dist'));
    writeFileSync(join(site, 'dist', 'index.html'), '<!doctype html>');
    assert.equal(distProblem(join(site, 'dist'), site), null);
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
});

test('distProblem allows <site>/dist only: any other built folder, and a site/dist symlink, are refused', () => {
  const site = mkdtempSync(join(tmpdir(), 'stage-site-'));
  try {
    mkdirSync(join(site, 'public', 'photos'), { recursive: true });
    for (const d of ['dist', 'elsewhere', join('dist', 'nested')]) {
      mkdirSync(join(site, d), { recursive: true });
      writeFileSync(join(site, d, 'index.html'), '<!doctype html>');
    }
    assert.deepEqual(allowedDists(site), [join(site, 'dist')]);
    assert.equal(distProblem(join(site, 'dist'), site), null);
    assert.equal(distProblem(join(site, 'elsewhere', '..', 'dist'), site), null, 'another spelling of site/dist');
    assert.equal(distProblem(join(site, 'dist'), realpathSync(site)), null, 'site/dist through a symlinked ancestor');
    for (const other of [join(site, 'elsewhere'), join(site, 'dist', 'nested'), join(site, '..', 'dist')]) {
      assert.match(distProblem(other, site), /only .* may be staged \(the folder astro build writes\)/, other);
    }
    rmSync(join(site, 'dist'), { recursive: true });
    symlinkSync(join(site, 'elsewhere'), join(site, 'dist'));
    assert.match(distProblem(join(site, 'dist'), site), /is a symlink/);
  } finally {
    rmSync(site, { recursive: true, force: true });
  }
});

test('stageRenditions itself refuses a dist that is not <site>/dist, before touching it', () => {
  const doc = plantedDoc();
  const b = builtDist();
  try {
    const other = join(b.root, 'other-built-site');
    cpSync(b.dist, other, { recursive: true });
    assert.throws(
      () => stageRenditions({ dist: other, photos: doc.photos, mode: 'local', policy, siteRoot: b.site }),
      /only .* may be staged/,
    );
    assert.deepEqual(readdirSync(join(other, 'photos')).sort(), real.photos.map((p) => p.id).sort());
    assert.throws(() => stageRenditions({ dist: b.dist, photos: doc.photos, mode: 'local', policy }), /only .* may be staged/,
      'with the default site root, a temp dist is not site/dist');
  } finally {
    b.done();
  }
});

// --- G3: only listed files inside kept folders ------------------------------------------

/** Every entry under `dir` as a /photos/... URL: files as they are, folders with a trailing slash. */
function entriesUnder(dist, dir) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const f = join(dir, name);
    const url = '/' + f.slice(dist.length + 1).split(/[\\/]/).join('/');
    if (lstatSync(f).isDirectory()) out.push(`${url}/`, ...entriesUnder(dist, f));
    else out.push(url);
  }
  return out.sort();
}

/** The files each kept photo folder must hold after staging: exactly the listed files and the folders that lead to them. */
function expectedEntries(p) {
  const out = new Set();
  for (const url of listedOf(p)) {
    out.add(url);
    const parts = url.split('/');
    for (let i = 4; i < parts.length; i++) out.add(parts.slice(0, i).join('/') + '/');
  }
  return [...out].sort();
}

const plant = (dist, url, body = `planted unlisted file ${url}\n`) => {
  mkdirSync(dirname(join(dist, url)), { recursive: true });
  writeFileSync(join(dist, url), body);
};

/** The bytes of every listed file of `photos`, read from `dist`. */
const listedBytes = (dist, photos) => new Map(photos.flatMap((p) => listedOf(p).map((u) => [u, readFileSync(join(dist, u))])));

for (const mode of ['local', 'publish']) {
  test(`${mode} build, planted negative: an unlisted stack/8/960.avif and 3000.avif in an allowed folder are removed and reported; listed files stay byte-identical`, () => {
    const doc = plantedDoc({ peopleOnRest: true });
    const b = builtDist(doc.photos.slice(3, 5));
    try {
      const p = doc.photos[3];
      const extra = [`/photos/${p.id}/stack/8/960.avif`, `/photos/${p.id}/3000.avif`];
      for (const url of extra) plant(b.dist, url);
      const kept = doc.photos.slice(3);
      const before = listedBytes(b.dist, kept);

      const r = stage(b, doc, mode);
      assert.deepEqual(r.errors, []);
      for (const url of extra) assert.equal(existsSync(join(b.dist, url)), false, url);
      assert.deepEqual(r.unlisted, [
        { path: `/photos/${p.id}/3000.avif`, why: 'not a rendition content.json lists for this photo' },
        { path: `/photos/${p.id}/stack/8/960.avif`, why: 'no stack is declared for this photo in content.json' },
        { path: `/photos/${p.id}/stack/8/`, why: 'an empty folder' },
        { path: `/photos/${p.id}/stack/`, why: 'an empty folder' },
      ]);
      assert.deepEqual(r.kept, kept.map((x) => x.id).sort());
      for (const x of kept) assert.deepEqual(entriesUnder(b.dist, join(b.dist, 'photos', x.id)), expectedEntries(x), x.id);
      assert.equal(r.listedCount, kept.reduce((n, x) => n + listedOf(x).length, 0));
      for (const [url, bytes] of before) assert.deepEqual(readFileSync(join(b.dist, url)), bytes, url);
    } finally {
      b.done();
    }
  });
}

test('a declared stack keeps exactly its listed intermediates; stale or unlisted stack files go; a missing listed one fails', () => {
  const doc = plantedDoc();
  const p = doc.photos[4];
  // A plant: a 5-frame stack with the intermediates the pipeline writes for 5 frames (1, 2, 4, 5), two widths each.
  const at = (n, w, ext) => `/photos/${p.id}/stack/${n}/${w}.${ext}`;
  p.stack = {
    frames: 5,
    method: 'mean',
    frames_available: true,
    reconstructed: false,
    intermediates: [1, 2, 4, 5].map((n) => ({
      frames: n,
      file: at(n, 960, 'webp'),
      sizes: [480, 960].map((w) => ({ w, avif: at(n, w, 'avif'), webp: at(n, w, 'webp') })),
    })),
  };
  const b = builtDist();
  try {
    writeRenditions(b.dist, [{ renditions: { sizes: p.stack.intermediates.flatMap((it) => it.sizes) } }]);
    const stale = [at(8, 960, 'avif'), at(2, 3000, 'avif'), at(3, 480, 'webp')];
    for (const url of stale) plant(b.dist, url);
    const before = listedBytes(b.dist, [p]);
    assert.equal(before.size, urlsOf(p).length + 16, 'the renditions plus 4 intermediates x 2 widths x 2 formats');

    const r = stage(b, doc, 'local');
    assert.deepEqual(r.errors, []);
    const why = 'not one of the stack intermediates content.json lists for this photo';
    assert.deepEqual(r.unlisted, [
      { path: at(2, 3000, 'avif'), why },
      { path: at(3, 480, 'webp'), why },
      { path: `/photos/${p.id}/stack/3/`, why: 'an empty folder' },
      { path: at(8, 960, 'avif'), why },
      { path: `/photos/${p.id}/stack/8/`, why: 'an empty folder' },
    ]);
    assert.deepEqual(entriesUnder(b.dist, join(b.dist, 'photos', p.id)), expectedEntries(p));
    for (const [url, bytes] of before) assert.deepEqual(readFileSync(join(b.dist, url)), bytes, url);

    rmSync(join(b.dist, at(4, 480, 'avif')));
    const again = stage(b, doc, 'local');
    assert.deepEqual(again.errors, [`${p.id}: stack intermediate missing from ${b.dist}: ${at(4, 480, 'avif')}`]);
    assert.deepEqual(again.unlisted, []);
  } finally {
    b.done();
  }
});

test("a stack with no intermediates on file keeps no stack/ files, and says so", () => {
  const doc = plantedDoc();
  const p = doc.photos[4];
  p.stack = { frames: 5, method: 'mean', frames_available: false, reconstructed: true };
  const b = builtDist();
  try {
    plant(b.dist, `/photos/${p.id}/stack/2/960.webp`);
    const r = stage(b, doc, 'local');
    assert.deepEqual(r.errors, []);
    assert.deepEqual(r.unlisted[0], { path: `/photos/${p.id}/stack/2/960.webp`, why: "this photo's stack lists no intermediates in content.json" });
    assert.equal(existsSync(join(b.dist, 'photos', p.id, 'stack')), false);
  } finally {
    b.done();
  }
});

test('symlinks inside a kept folder are removed as links, never followed: their targets, public/ included, are untouched', () => {
  const doc = plantedDoc();
  const b = builtDist();
  try {
    const p = doc.photos[3];
    const q = doc.photos[4];
    // Stand-ins outside dist: public/photos/<id>/ (as the pipeline would hold it) and a folder elsewhere.
    writeRenditions(join(b.site, 'public'), [p, q]);
    const outside = join(b.root, 'outside');
    mkdirSync(join(outside, 'deep'), { recursive: true });
    writeFileSync(join(outside, 'a.avif'), 'outside file\n');
    writeFileSync(join(outside, 'deep', 'x.avif'), 'outside deep file\n');
    const listedUrl = largest(p).avif;
    const folder = join(b.dist, 'photos', p.id);
    symlinkSync(join(outside, 'a.avif'), join(folder, 'link.avif'));
    symlinkSync(join(outside, 'deep'), join(folder, 'stack'));
    rmSync(join(b.dist, listedUrl));
    symlinkSync(join(b.site, 'public', listedUrl), join(b.dist, listedUrl));
    // A kept photo's whole folder as a link into public/photos.
    rmSync(join(b.dist, 'photos', q.id), { recursive: true });
    symlinkSync(join(b.site, 'public', 'photos', q.id), join(b.dist, 'photos', q.id));
    const publicBefore = entriesUnder(join(b.site, 'public'), join(b.site, 'public', 'photos'));

    const r = stage(b, doc, 'local');
    const LINK = 'a symlink; only regular files are staged, and a link is removed, never followed';
    assert.deepEqual(
      r.unlisted.filter((u) => u.path.startsWith(`/photos/${p.id}/`)),
      [
        { path: listedUrl, why: LINK },
        { path: `/photos/${p.id}/link.avif`, why: LINK },
        { path: `/photos/${p.id}/stack`, why: LINK },
      ].sort((x, y) => (x.path < y.path ? -1 : 1)),
    );
    assert.equal(r.removed.find((x) => x.name === q.id).why, 'a symlink, not a folder; removed as a link, never followed');
    for (const f of [join(folder, 'link.avif'), join(folder, 'stack'), join(b.dist, listedUrl), join(b.dist, 'photos', q.id)]) {
      assert.throws(() => lstatSync(f), /ENOENT/, f);
    }
    assert.equal(readFileSync(join(outside, 'a.avif'), 'utf8'), 'outside file\n');
    assert.equal(readFileSync(join(outside, 'deep', 'x.avif'), 'utf8'), 'outside deep file\n');
    assert.deepEqual(entriesUnder(join(b.site, 'public'), join(b.site, 'public', 'photos')), publicBefore);
    for (const u of [...urlsOf(p), ...urlsOf(q)]) assert.equal(readFileSync(join(b.site, 'public', u), 'utf8'), fileBody(u), u);
    assert.ok(r.errors.includes(`${p.id}: rendition missing from ${b.dist}: ${listedUrl}`), r.errors.join('\n'));
    for (const u of urlsOf(q)) assert.ok(r.errors.includes(`${q.id}: rendition missing from ${b.dist}: ${u}`), u);
  } finally {
    b.done();
  }
});

test('a dist/photos that is a symlink into public/photos is removed as a link and fails; public/photos keeps every file', () => {
  const doc = plantedDoc();
  const b = builtDist();
  try {
    writeRenditions(join(b.site, 'public'));
    rmSync(join(b.dist, 'photos'), { recursive: true });
    symlinkSync(join(b.site, 'public', 'photos'), join(b.dist, 'photos'));
    plant(join(b.site, 'public'), `/photos/${doc.photos[3].id}/3000.avif`, 'a file in public/ that staging must never touch\n');
    const publicBefore = entriesUnder(join(b.site, 'public'), join(b.site, 'public', 'photos'));

    const r = stage(b, doc, 'local');
    assert.match(r.errors[0], /photos is a symlink \(to .*public[/\\]photos\); removed it without following it, so no rendition is staged$/);
    assert.throws(() => lstatSync(join(b.dist, 'photos')), /ENOENT/);
    assert.deepEqual(r.removed, []);
    assert.deepEqual(r.unlisted, []);
    assert.deepEqual(entriesUnder(join(b.site, 'public'), join(b.site, 'public', 'photos')), publicBefore);
    for (const id of withheldIds(doc)) assert.ok(existsSync(join(b.site, 'public', 'photos', id)), id);
  } finally {
    b.done();
  }
});

test('a listed URL that climbs out of its folder with .. is refused, not followed into another photo', () => {
  const doc = plantedDoc();
  const [w, p] = [doc.photos[0], doc.photos[4]];
  const climbing = `/photos/${p.id}/../${w.id}/${largest(w).webp.split('/').pop()}`;
  const own = largest(p).webp;
  largest(p).webp = climbing;
  const b = builtDist();
  try {
    const r = stage(b, doc, 'local');
    assert.deepEqual(r.errors, [`${p.id}: rendition ${climbing} is not a plain file path under /photos/${p.id}/, so it cannot be staged with its photo`]);
    assert.deepEqual(r.unlisted, [{ path: own, why: 'not a rendition content.json lists for this photo' }]);
    assert.equal(existsSync(join(b.dist, 'photos', w.id)), false, 'the withheld folder is still left out');
  } finally {
    b.done();
  }
});

test('a built page that points at a file content.json does not list for an allowed photo fails the step', () => {
  const doc = plantedDoc();
  const p = doc.photos[3];
  const b = builtDist([p]);
  try {
    const stray = `/photos/${p.id}/3000.avif`;
    plant(b.dist, stray);
    writeFileSync(join(b.dist, 'extra.html'), `<!doctype html><img srcset="${stray} 3000w, ${largest(p).avif} ${largest(p).w}w"><a href="/photos/${p.id}/">folder</a>`);
    const r = stage(b, doc, 'local');
    assert.deepEqual(r.errors, [`extra.html points at ${stray}, which content.json does not list for ${p.id}, so this build does not ship it`]);
    assert.equal(existsSync(join(b.dist, stray)), false);
  } finally {
    b.done();
  }
});

// --- CLI -------------------------------------------------------------------------------

/** A temp mirror of the repo layout holding byte-identical copies of the scripts, so the CLI's own site/dist is temp. */
function mirror(doc, pageFor = []) {
  const b = builtDist(pageFor);
  const copies = ['scripts/stage-renditions.mjs', 'scripts/policy-runtime.mjs', 'src/lib/content.ts', 'package.json'];
  for (const rel of copies) {
    mkdirSync(dirname(join(b.site, rel)), { recursive: true });
    cpSync(join(SITE_ROOT, rel), join(b.site, rel));
    assert.deepEqual(readFileSync(join(b.site, rel)), readFileSync(join(SITE_ROOT, rel)), rel);
  }
  const content = join(b.root, 'content', 'photography', 'content.json');
  mkdirSync(dirname(content), { recursive: true });
  writeFileSync(content, JSON.stringify(doc));
  return { ...b, content, script: join(b.site, 'scripts', 'stage-renditions.mjs') };
}

function cli(scriptPath, args, env = {}) {
  return spawnSync(process.execPath, [scriptPath, ...args], { encoding: 'utf8', env: { ...process.env, PUBLISH: '', ...env } });
}

test('CLI, PUBLISH=1: with people unset on displayed photos it exits 1 naming each, and leaves no withheld folder behind', () => {
  const doc = plantedDoc();
  const m = mirror(doc, doc.photos.slice(3, 4));
  try {
    const r = cli(m.script, ['--content', m.content], { PUBLISH: '1' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    for (const id of restIds(doc)) assert.match(r.stderr, new RegExp(`publish: ${id}: people is not set`));
    for (const id of withheldIds(doc)) assert.doesNotMatch(r.stderr, new RegExp(`publish: ${id}:`));
    assert.deepEqual(readdirSync(join(m.dist, 'photos')), []);
  } finally {
    m.done();
  }
});

test('CLI, PUBLISH=1 with people set: exit 0 and dist/photos holds exactly the publishable photos', () => {
  const doc = plantedDoc({ peopleOnRest: true });
  const m = mirror(doc, doc.photos.slice(3, 4));
  try {
    const r = cli(m.script, ['--dist', m.dist, '--content', m.content], { PUBLISH: '1' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, new RegExp(`holds ${restIds(doc).length} photo folder\\(s\\), 3 left out \\(PUBLISH=1, publish build\\)`));
    assert.deepEqual(readdirSync(join(m.dist, 'photos')).sort(), restIds(doc).sort());
  } finally {
    m.done();
  }
});

test('CLI refuses --dist anywhere but its own site/dist, and deletes nothing there', () => {
  const doc = plantedDoc();
  const m = mirror(doc);
  try {
    // The F1 verifier's case: a built folder with a stray photos/ child elsewhere was pruned by a hand-run --dist.
    const other = join(m.root, 'other-dist');
    mkdirSync(join(other, 'photos', 'some-folder'), { recursive: true });
    writeFileSync(join(other, 'index.html'), '<!doctype html>');
    const r = cli(m.script, ['--dist', other, '--content', m.content]);
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, /refusing to stage .*other-dist: only .*site[/\\]dist may be staged/);
    assert.ok(existsSync(join(other, 'photos', 'some-folder')));
    const ok = cli(m.script, ['--content', m.content]);
    assert.equal(ok.status, 0, ok.stderr);
    assert.match(ok.stdout, new RegExp(`holds ${restIds(doc).length} photo folder\\(s\\), 3 left out \\(local build\\)`));
    assert.deepEqual(readdirSync(join(m.dist, 'photos')).sort(), restIds(doc).sort());
  } finally {
    m.done();
  }
});

for (const [label, env] of [['local build', {}], ['PUBLISH=1, publish build', { PUBLISH: '1' }]]) {
  test(`CLI, ${label}: unlisted files in a kept folder are removed and each is printed with its reason`, () => {
    const doc = plantedDoc({ peopleOnRest: true });
    const m = mirror(doc, doc.photos.slice(3, 4));
    try {
      const id = doc.photos[3].id;
      plant(m.dist, `/photos/${id}/stack/8/960.avif`);
      plant(m.dist, `/photos/${id}/3000.avif`);
      const kept = doc.photos.slice(3);
      const before = listedBytes(m.dist, kept);
      const r = cli(m.script, ['--content', m.content], env);
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.equal(r.stderr, '');
      const lines = r.stdout.split('\n').filter((l) => l.startsWith('stage-renditions: removed '));
      assert.deepEqual(lines, [
        `stage-renditions: removed /photos/${id}/3000.avif (not a rendition content.json lists for this photo)`,
        `stage-renditions: removed /photos/${id}/stack/8/960.avif (no stack is declared for this photo in content.json)`,
        `stage-renditions: removed /photos/${id}/stack/8/ (an empty folder)`,
        `stage-renditions: removed /photos/${id}/stack/ (an empty folder)`,
      ]);
      const n = kept.reduce((k, p) => k + listedOf(p).length, 0);
      assert.match(r.stdout, new RegExp(`holds ${kept.length} photo folder\\(s\\), 3 left out \\(${label}\\)`));
      assert.match(r.stdout, new RegExp(`each kept folder holds exactly the ${n} file\\(s\\) content.json lists; 2 other file\\(s\\) and 2 empty folder\\(s\\) removed`));
      for (const p of kept) assert.deepEqual(entriesUnder(m.dist, join(m.dist, 'photos', p.id)), expectedEntries(p), p.id);
      for (const [url, bytes] of before) assert.deepEqual(readFileSync(join(m.dist, url)), bytes, url);
    } finally {
      m.done();
    }
  });
}

test('CLI, PUBLISH=1 failing on people: unlisted files in kept folders are still removed, so a failed build holds no more than it may', () => {
  const doc = plantedDoc({ peopleOnRest: true });
  delete doc.photos[5].people;
  const m = mirror(doc, doc.photos.slice(3, 4));
  try {
    const id = doc.photos[3].id;
    plant(m.dist, `/photos/${id}/3000.avif`);
    const r = cli(m.script, ['--content', m.content], { PUBLISH: '1' });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, new RegExp(`publish: ${doc.photos[5].id}: people is not set`));
    assert.match(r.stdout, new RegExp(`removed /photos/${id}/3000\\.avif \\(not a rendition content\\.json lists for this photo\\)`));
    assert.equal(existsSync(join(m.dist, 'photos', id, '3000.avif')), false);
    assert.ok(existsSync(join(m.dist, largest(doc.photos[3]).avif)), 'the kept folder keeps its listed files');
  } finally {
    m.done();
  }
});

test('the CLI runs when started through a symlinked path (it used to exit 0 without doing anything)', () => {
  const dir = mkdtempSync(join(tmpdir(), 'stage-link-'));
  try {
    const link = join(dir, 'stage-renditions.mjs');
    symlinkSync(script, link);
    const r = cli(link, ['--help']);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^usage: node scripts\/stage-renditions\.mjs/);
    const bad = cli(link, ['--no-such-flag']);
    assert.equal(bad.status, 2, 'an unknown argument fails when started through the link too');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// The real script at its real location, on paths it must refuse. The content path does not
// exist, so even if a guard were broken the CLI would stop at "not found" before touching
// anything; nothing under the real site/ or repo is read or listed by this test.
test('the real CLI refuses public/, the site root, the repo root and the old root dist/', () => {
  const missing = join(tmpdir(), 'stage-renditions-no-such-content.json');
  const cases = [
    [resolve(SITE_ROOT, 'public'), /it is or contains/],
    [resolve(SITE_ROOT, 'public', 'photos'), /it is or contains/],
    [SITE_ROOT, /it is or contains/],
    [repoRoot, /it is or contains/],
    [resolve(repoRoot, 'dist'), /only .* may be staged/],
    [resolve(repoRoot, 'prototypes'), /only .* may be staged/],
  ];
  for (const [target, why] of cases) {
    const r = cli(script, ['--dist', target, '--content', missing]);
    assert.equal(r.status, 1, target);
    assert.match(r.stderr, /refusing to stage /, target);
    assert.match(r.stderr, why, target);
  }
});

const RELIEF_STEP = 'PIPELINE_MODULE=pipeline.terrain ../pipeline/run.sh verify --out src/atmosphere/relief/generated';

test('npm run build verifies the relief outputs before astro build, runs the rendition copy after it, and engines agree', () => {
  const pkgPath = resolve(SITE_ROOT, 'package.json');
  assert.equal(stageWiringProblem(pkgPath), null);
  const pkg = JSON.parse(readFileSync(pkgPath, 'utf8'));
  assert.equal(
    pkg.scripts.build,
    `npm run validate && ${RELIEF_STEP} && npm run check && ASTRO_TELEMETRY_DISABLED=1 astro build && node scripts/stage-renditions.mjs`,
  );
  const lock = JSON.parse(readFileSync(resolve(SITE_ROOT, 'package-lock.json'), 'utf8'));
  assert.equal(pkg.engines.node, '>=22.18');
  assert.deepEqual(lock.packages[''].engines, pkg.engines);
});

const venvPython = resolve(repoRoot, 'pipeline/.venv/bin/python');
test(
  "npm run build's relief step passes on the committed outputs and fails on a hand-edited one, writing nothing",
  { skip: existsSync(venvPython) ? false : 'pipeline/.venv is not set up here: run pipeline/run.sh once' },
  () => {
    const pkg = JSON.parse(readFileSync(resolve(SITE_ROOT, 'package.json'), 'utf8'));
    const step = pkg.scripts.build.split(' && ').find((s) => s.includes('pipeline.terrain'));
    assert.equal(step, RELIEF_STEP);
    // A temp mirror of the layout the step expects: <tmp>/pipeline is the real pipeline/ (a symlink), and
    // <tmp>/site/src/atmosphere/relief/generated holds byte copies of the committed outputs.
    const tmp = realpathSync(mkdtempSync(join(tmpdir(), 'f2b-relief-step-')));
    try {
      symlinkSync(resolve(repoRoot, 'pipeline'), join(tmp, 'pipeline'));
      const committed = resolve(SITE_ROOT, 'src/atmosphere/relief/generated');
      const gen = join(tmp, 'site/src/atmosphere/relief/generated');
      mkdirSync(gen, { recursive: true });
      for (const f of readdirSync(committed)) cpSync(join(committed, f), join(gen, f));
      const run = () => spawnSync('sh', ['-c', step], { cwd: join(tmp, 'site'), encoding: 'utf8' });

      // One line per region, each naming as many files as the committed outputs hold for it (<region>.json and its
      // <region>.<what> images): Hallstatt's four since 0129aaa9 added its detail line, Abisko's three since 66ffe825.
      const regions = readdirSync(committed).filter((f) => f.endsWith('.json')).map((f) => f.slice(0, -'.json'.length));
      assert.ok(regions.includes('hallstatt'), 'the hand-edit below is made to hallstatt.json');
      const filesOf = (id) => readdirSync(committed).filter((f) => f.startsWith(`${id}.`)).length;
      const verified = (stdout) => stdout.split('\n').filter(Boolean).map((l) => l.replace(/\(inputs [0-9a-f]{12}, /, '(inputs KEY, ')).sort();

      let r = run();
      assert.equal(r.status, 0, r.stdout + r.stderr);
      assert.deepEqual(
        verified(r.stdout),
        regions.map((id) => `terrain: ${id}: outputs verified (inputs KEY, ${filesOf(id)} files); nothing written`).sort(),
      );

      const json = join(gen, 'hallstatt.json');
      const clean = readFileSync(json, 'utf8');
      assert.equal(clean.split('"value": 330,').length, 2, 'the ledger value appears once');
      const edited = clean.replace('"value": 330,', '"value": 400,');
      writeFileSync(json, edited);
      r = run();
      assert.equal(r.status, 1, r.stdout + r.stderr);
      assert.match(r.stderr, /hallstatt\.json \(\$\.ledger\[0\]\.value: 400 here, generator makes 330\)/);
      assert.match(r.stderr, /never hand-edited/);
      assert.equal(readFileSync(json, 'utf8'), edited, 'the step neither trusts nor overwrites the edit');
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  },
);

test('a photo’s crop keeps exactly the files its crop.json lists; another crop of it goes; one not cut fails', () => {
  const doc = plantedDoc();
  const [p, q] = [doc.photos[4], doc.photos[5]];
  const b = builtDist();
  try {
    const site = b.site;
    mkdirSync(join(site, 'src/arrangements'), { recursive: true });
    const crops = { [p.id]: { cx: 0.5, cy: 0.5, w: 0.5, ar: 1, key: 'aa' } };
    writeFileSync(join(site, 'src/arrangements/crops.json'), JSON.stringify(crops));
    const at = (key, f) => `/photos/${p.id}/crop-${key}/${f}`;
    for (const f of ['480.avif', '480.webp']) for (const key of ['aa', 'old']) plant(b.dist, at(key, f));
    for (const key of ['aa', 'old']) writeFileSync(join(b.dist, at(key, 'crop.json')), JSON.stringify({ widths: [480] }));
    const r = stage(b, doc, 'local');
    assert.deepEqual(r.errors, []);
    assert.deepEqual([at('aa', '480.avif'), at('aa', '480.webp'), at('aa', 'crop.json'), at('old', '480.avif')].map((f) => existsSync(join(b.dist, f))), [true, true, false, false]);
    writeFileSync(join(site, 'src/arrangements/crops.json'), JSON.stringify({ ...crops, [q.id]: { ...crops[p.id], key: 'bb' } }));
    assert.match(stage(b, doc, 'local').errors.join('\n'), new RegExp(`${q.id}.*crop-bb`));
  } finally {
    b.done();
  }
});
