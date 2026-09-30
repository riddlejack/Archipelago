// The rendition copy for the built site. Astro copies public/ into dist/ whole,
// so straight after `astro build` dist/photos holds a folder for every photo the
// pipeline rendered, withheld ones included. This step leaves in dist/photos
// only the folders of the photos this build may show: displayable() for a local
// build, publishable() for PUBLISH=1 (both from src/lib/content.ts). A stack's
// intermediates live under its photo's folder (/photos/<id>/stack/...), so they
// follow the same rule.
//
// It then fails the build if an allowed photo is missing a rendition file that
// content.json lists, if a rendition URL is not under its own photo's folder,
// if any built file still points at a withheld photo's /photos/<id>/ path, or,
// for PUBLISH=1, if any displayable photo has no people value.
//
// Only build output is touched. The one folder it will stage is site/dist, the
// folder astro build writes (an allow-list of one: --dist may name it, and any
// other folder is refused, however it is spelled or linked). It also refuses
// public/ or any folder that contains it, a site/dist that is a symlink, and a
// folder with no built page. `npm run build` runs it after astro build.
//
// Run after astro build: node scripts/stage-renditions.mjs [--dist site/dist] [--content FILE]
import { existsSync, lstatSync, readdirSync, readFileSync, realpathSync, rmSync, statSync } from 'node:fs';
import { basename, dirname, extname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadPolicy, publishBlockers, publishBlockersHint } from './policy-runtime.mjs';

const here = dirname(fileURLToPath(import.meta.url));
export const SITE_ROOT = resolve(here, '..');
const REPO_ROOT = resolve(SITE_ROOT, '..');
const PHOTOS = 'photos';
const TEXT_EXT = new Set(['.html', '.htm', '.js', '.mjs', '.css', '.json', '.xml', '.txt', '.svg', '.webmanifest', '.map']);

/** The folders this step may stage: only `<siteRoot>/dist`, where astro build writes. */
export function allowedDists(siteRoot = SITE_ROOT) {
  return [resolve(siteRoot, 'dist')];
}

const within = (inner, outer) => inner === outer || inner.startsWith(outer.endsWith(sep) ? outer : outer + sep);
/** The real path of p, with symlinks resolved; for a path that does not exist yet, of its nearest existing ancestor. */
const real = (p) => {
  const abs = resolve(p);
  try {
    return realpathSync(abs);
  } catch {
    const parent = dirname(abs);
    return parent === abs ? abs : join(real(parent), basename(abs));
  }
};

/** Why `dist` must not be staged, or null. Nothing is changed when this returns a reason. */
export function distProblem(dist, siteRoot = SITE_ROOT) {
  const d = resolve(dist);
  const pub = resolve(siteRoot, 'public');
  if (within(d, pub) || within(pub, d) || within(real(d), real(pub)) || within(real(pub), real(d))) {
    return `refusing to stage ${d}: it is or contains ${pub}, the pipeline's rendition source, not build output`;
  }
  // The same folder may be spelled through a symlinked ancestor (/var and /private/var on macOS),
  // so membership is decided on real paths; a symlink as the folder itself is refused below.
  const allowed = allowedDists(siteRoot);
  if (!allowed.includes(d) && !allowed.map(real).includes(real(d))) {
    return `refusing to stage ${d}: only ${allowed.join(', ')} may be staged (the folder astro build writes)`;
  }
  if (existsSync(d) && lstatSync(d).isSymbolicLink()) {
    return `refusing to stage ${d}: it is a symlink (to ${real(d)}), not the folder astro build writes`;
  }
  if (!existsSync(d) || !statSync(d).isDirectory()) return `${d} is not a directory; run astro build first`;
  if (!readdirSync(d).some((f) => /\.html?$/i.test(f))) {
    return `refusing to stage ${d}: no built page (.html) at its top level; run astro build first`;
  }
  return null;
}

function* textFiles(dir, skip) {
  for (const name of readdirSync(dir)) {
    const f = join(dir, name);
    if (f === skip) continue;
    const st = lstatSync(f);
    if (st.isDirectory()) yield* textFiles(f, skip);
    else if (st.isFile() && TEXT_EXT.has(extname(name).toLowerCase())) yield f;
  }
}

function renditionUrls(p) {
  const out = [];
  for (const s of p.renditions?.sizes ?? []) out.push(s.avif, s.webp);
  return out;
}

/**
 * Stage dist/photos for `mode` ('local' or 'publish'). Returns what was kept,
 * what was left out and why, and every error found; the caller exits non-zero
 * when errors is not empty. Withheld folders are left out even when there are
 * errors, so a failed build never holds more than the policy allows.
 * `dist` must pass distProblem() for `siteRoot` (so it must be <siteRoot>/dist);
 * otherwise this throws before touching anything.
 */
export function stageRenditions({ dist, photos, mode, policy, siteRoot = SITE_ROOT }) {
  const problem = distProblem(dist, siteRoot);
  if (problem) throw new Error(problem);
  const errors = [];
  const allowed = mode === 'publish' ? policy.publishable(photos) : policy.displayable(photos);
  const allowedIds = new Set(allowed.map((p) => p.id));
  const byId = new Map(photos.map((p) => [p.id, p]));
  const why = (name) => {
    const p = byId.get(name);
    if (!p) return 'not a photo in content.json';
    const reasons = policy.withheldReasons(p);
    return reasons.length ? reasons.join(', ') : 'people not set';
  };

  if (mode === 'publish') errors.push(...publishBlockers(policy, photos));

  for (const p of allowed) {
    for (const url of renditionUrls(p)) {
      if (typeof url !== 'string' || !url.startsWith(`/${PHOTOS}/${p.id}/`)) {
        errors.push(`${p.id}: rendition ${url} is not under /${PHOTOS}/${p.id}/, so it cannot be staged with its photo`);
      }
    }
  }

  const photosDir = join(dist, PHOTOS);
  const kept = [];
  const removed = [];
  if (existsSync(photosDir)) {
    for (const name of readdirSync(photosDir).sort()) {
      const f = join(photosDir, name);
      if (allowedIds.has(name) && lstatSync(f).isDirectory()) {
        kept.push(name);
        continue;
      }
      rmSync(f, { recursive: true, force: true });
      removed.push({ name, why: why(name) });
    }
  }

  for (const p of allowed) {
    for (const url of renditionUrls(p)) {
      if (typeof url === 'string' && url.startsWith('/') && !existsSync(join(dist, url))) {
        errors.push(`${p.id}: rendition missing from ${dist}: ${url}`);
      }
    }
  }

  const withheld = new Set([...removed.map((r) => r.name), ...photos.map((p) => p.id).filter((id) => !allowedIds.has(id))]);
  if (withheld.size) {
    for (const file of textFiles(dist, photosDir)) {
      const text = readFileSync(file, 'utf8');
      for (const name of withheld) {
        if (text.includes(`/${PHOTOS}/${name}/`)) {
          errors.push(`${relative(dist, file)} points at /${PHOTOS}/${name}/, a photo this build may not show (${why(name)})`);
        }
      }
    }
  }

  return { allowed: [...allowedIds], kept, removed, errors };
}

function usage() {
  return [
    'usage: node scripts/stage-renditions.mjs [--dist DIR] [--content FILE]',
    '  --dist DIR      built site to stage; only site/dist is accepted (the default)',
    '  --content FILE  content set (default content/photography/content.json)',
    '  PUBLISH=1       publish build: keep publishable photos only and fail while any displayable photo has no people value',
  ].join('\n');
}

async function main(argv) {
  let dist = join(SITE_ROOT, 'dist');
  let contentPath = join(REPO_ROOT, 'content/photography/content.json');
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') {
      console.log(usage());
      return 0;
    } else if (a === '--dist' && argv[i + 1]) dist = resolve(argv[++i]);
    else if (a === '--content' && argv[i + 1]) contentPath = resolve(argv[++i]);
    else {
      console.error(`stage-renditions: unknown argument ${a}\n${usage()}`);
      return 2;
    }
  }

  let policy;
  let mode;
  try {
    policy = await loadPolicy();
    mode = policy.buildMode(process.env.PUBLISH);
  } catch (e) {
    console.error(`stage-renditions: ${e.message}`);
    return 1;
  }
  const problem = distProblem(dist);
  if (problem) {
    console.error(`stage-renditions: ${problem}`);
    return 1;
  }
  if (!existsSync(contentPath)) {
    console.error(`stage-renditions: ${contentPath} not found. Run pipeline/run.sh first.`);
    return 1;
  }
  const doc = JSON.parse(readFileSync(contentPath, 'utf8'));
  const photos = Array.isArray(doc.photos) ? doc.photos : [];

  const r = stageRenditions({ dist, photos, mode, policy });
  for (const { name, why } of r.removed) console.log(`stage-renditions: left out /${PHOTOS}/${name}/ (${why})`);
  const label = mode === 'publish' ? 'PUBLISH=1, publish build' : 'local build';
  if (r.errors.length) {
    for (const e of r.errors) console.error(`stage-renditions: ${e}`);
    console.error(`stage-renditions: ${r.errors.length} error(s) (${label})`);
    const blocked = mode === 'publish' ? policy.blockingPublish(photos).length : 0;
    if (blocked) console.error(`stage-renditions: ${publishBlockersHint(blocked)}`);
    return 1;
  }
  console.log(`stage-renditions: ${join(dist, PHOTOS)} holds ${r.kept.length} photo folder(s), ${r.removed.length} left out (${label})`);
  return 0;
}

/** True when node was started on this file, by any path (a symlinked path included). */
function invokedDirectly() {
  if (!process.argv[1]) return false;
  try {
    return realpathSync(resolve(process.argv[1])) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
  }
}

if (invokedDirectly()) {
  process.exitCode = await main(process.argv.slice(2));
}
