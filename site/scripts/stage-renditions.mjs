// The rendition copy for the built site. Astro copies public/ into dist/ whole,
// so straight after `astro build` dist/photos holds a folder for every photo the
// pipeline rendered, withheld ones included. This step leaves in dist/photos
// only the folders of the photos this build may show: displayable() for a local
// build, publishable() for PUBLISH=1 (both from src/lib/content.ts).
//
// Inside each folder it keeps, it keeps only the files content.json lists for
// that photo (G3): the rendition sizes and, when a stack is declared, each
// intermediate's file and sizes (/photos/<id>/stack/<n>/...); and those of its
// crop, where src/arrangements/crops.json has one. Every other entry
// (a stale width, an intermediate from an earlier stack, a stray file, a
// symlink, a folder left empty) is removed and reported with the reason, in
// local and publish builds alike. Which files ship is checked, not their bytes.
//
// It then fails the build if a listed file of an allowed photo is missing, if a
// listed URL is not a plain file path under its own photo's folder, if any built
// file still points at a withheld photo's /photos/<id>/ path or at a file
// content.json does not list for an allowed photo, or, for PUBLISH=1, if any
// displayable photo has no people value.
//
// Only build output is touched. The one folder it will stage is site/dist, the
// folder astro build writes (an allow-list of one: --dist may name it, and any
// other folder is refused, however it is spelled or linked). It also refuses
// public/ or any folder that contains it, a site/dist that is a symlink, and a
// folder with no built page. Every removal is of an entry inside site/dist/photos
// and never follows a symlink: a link is removed as a link, and a dist/photos
// that is itself a link is removed as one and fails the build. `npm run build`
// runs it after astro build.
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

/**
 * Room material under /photos that is not a photograph of the content set: cut or rendered from his photographs by a
 * room's own script and kept beside the renditions so that it never enters git. Each folder is named with what it is
 * and who uses it, and, where only part of it ships, the subfolders that do (the rest is removed). Neither shows a
 * person. Any other folder that is not an allowed photo is left out as before. (islands-ship-r6, October 10, 2026:
 * without this a staged build removed the Wyoming room's sage and the Sand to sea room's dune ground.)
 */
export const DERIVED = new Map([
  // DSC_5107, the dune passage's ground in the Sand to sea room (pages/photography/sand-to-sea/_dunes-rendition.py)
  ['sand-to-sea', null],
  // wyoming/: the Wyoming room's sage atlas, brush, earth and flat, cut from his photographs (wyoming/_world.ts,
  // _sage.ts, _brush.ts); its other folders are lab pages' and do not ship
  ['_lab', ['wyoming']],
]);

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

/** Every file URL content.json lists for photo p, with what it is: its rendition sizes, then its stack intermediates. */
export function listedUrls(p) {
  const out = [];
  for (const s of p.renditions?.sizes ?? []) out.push({ url: s?.avif, what: 'rendition' }, { url: s?.webp, what: 'rendition' });
  const inter = p.stack?.intermediates;
  for (const it of Array.isArray(inter) ? inter : []) {
    out.push({ url: it?.file, what: 'stack intermediate' });
    for (const s of it?.sizes ?? []) out.push({ url: s?.avif, what: 'stack intermediate' }, { url: s?.webp, what: 'stack intermediate' });
  }
  const seq = p.stack?.sequence;
  if (seq) out.push({ url: seq.file, what: 'stack sequence' }, { url: seq.poster, what: 'stack sequence' });
  return out;
}

/** The files of a photo's crop (src/components/room/arrange.ts; cut by tools/arrange/crops.py), as its own crop.json in
 *  `dist` lists them; [] for a photo without one. */
export function cropUrls(p, crops, dist) {
  const c = crops[p.id];
  if (!c) return [];
  const at = `/${PHOTOS}/${p.id}/crop-${c.key}`;
  let widths = null;
  try {
    widths = JSON.parse(readFileSync(join(dist, at, 'crop.json'), 'utf8')).widths;
  } catch {
    /* not cut: its first file is then reported missing */
  }
  return (widths ?? [0]).flatMap((w) => ['avif', 'webp'].map((x) => ({ url: `${at}/${w}.${x}`, what: 'crop' })));
}

// A listed file must be a plain path below its photo's folder: segments of letters, digits, '.', '_' and '-'
// that start with a letter or digit, so no '.', '..', hidden name, empty segment, query or escape can move it.
const PLAIN_REL = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

/** Why an unlisted regular file at `rel` (relative to photo p's folder) is not shipped. */
function unlistedWhy(p, rel) {
  if (rel.startsWith('stack/')) {
    if (!p.stack) return 'no stack is declared for this photo in content.json';
    if (!Array.isArray(p.stack.intermediates) || p.stack.intermediates.length === 0) {
      return "this photo's stack lists no intermediates in content.json";
    }
    return 'not one of the stack intermediates content.json lists for this photo';
  }
  return rel.includes('/') ? 'not a file content.json lists for this photo' : 'not a rendition content.json lists for this photo';
}

const LINK_WHY = 'a symlink; only regular files are staged, and a link is removed, never followed';

/**
 * Stage dist/photos for `mode` ('local' or 'publish'). Returns what was kept,
 * what was left out and why (whole photo folders in `removed`, entries inside
 * kept folders in `unlisted`), and every error found; the caller exits non-zero
 * when errors is not empty. Withheld folders and unlisted files are removed
 * even when there are errors, so a failed build never holds more than the
 * policy and content.json allow.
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

  // The files each allowed photo ships, relative to its folder, with what they are.
  const cropsFile = join(siteRoot, 'src/arrangements/crops.json');
  const crops = existsSync(cropsFile) ? JSON.parse(readFileSync(cropsFile, 'utf8')) : {};
  const listed = new Map();
  for (const p of allowed) {
    const files = new Map();
    const prefix = `/${PHOTOS}/${p.id}/`;
    for (const { url, what } of [...listedUrls(p), ...cropUrls(p, crops, dist)]) {
      if (typeof url !== 'string' || !url.startsWith(prefix)) {
        errors.push(`${p.id}: ${what} ${url} is not under ${prefix}, so it cannot be staged with its photo`);
      } else if (!PLAIN_REL.test(url.slice(prefix.length))) {
        errors.push(`${p.id}: ${what} ${url} is not a plain file path under ${prefix}, so it cannot be staged with its photo`);
      } else if (!files.has(url.slice(prefix.length))) {
        files.set(url.slice(prefix.length), what);
      }
    }
    listed.set(p.id, files);
  }

  const photosDir = join(dist, PHOTOS);
  const kept = [];
  const derived = [];
  const removed = [];
  const unlisted = [];
  let photosReal = null;
  if (existsSync(photosDir) || isLink(photosDir)) {
    const st = lstatSync(photosDir);
    if (st.isDirectory()) {
      photosReal = realpathSync(photosDir);
    } else {
      // Astro writes a real folder here. A link (say, to public/photos) is removed as a link, never followed.
      const what = st.isSymbolicLink() ? `a symlink (to ${real(photosDir)})` : 'not a folder';
      rmSync(photosDir, { force: true });
      errors.push(`${join(dist, PHOTOS)} is ${what}; removed it without following it, so no rendition is staged`);
    }
  }
  const remove = (f) => {
    // Every removal is of an entry whose parent folder is, on real paths, dist/photos or inside it.
    const parent = realpathSync(dirname(f));
    if (!within(parent, photosReal)) throw new Error(`refusing to remove ${f}: it is not inside ${photosReal}`);
    rmSync(f, { recursive: true, force: true });
  };

  if (photosReal) {
    for (const name of readdirSync(photosDir).sort()) {
      const f = join(photosDir, name);
      const st = lstatSync(f);
      if (allowedIds.has(name) && st.isDirectory()) {
        kept.push(name);
        continue;
      }
      if (DERIVED.has(name) && st.isDirectory()) {
        const only = DERIVED.get(name);
        for (const sub of only ? readdirSync(f).sort() : []) {
          if (only.includes(sub) && lstatSync(join(f, sub)).isDirectory()) continue;
          remove(join(f, sub));
          unlisted.push({ path: `/${PHOTOS}/${name}/${sub}`, why: 'room material that does not ship' });
        }
        derived.push(name);
        continue;
      }
      remove(f);
      let reason = why(name);
      if (allowedIds.has(name)) reason = st.isSymbolicLink() ? 'a symlink, not a folder; removed as a link, never followed' : 'not a folder';
      removed.push({ name, why: reason });
    }

    // Inside each kept folder, only the listed files stay (G3).
    const prune = (p, dir, relDir) => {
      let keptHere = 0;
      for (const name of readdirSync(dir).sort()) {
        const f = join(dir, name);
        const rel = relDir ? `${relDir}/${name}` : name;
        const url = `/${PHOTOS}/${p.id}/${rel}`;
        const st = lstatSync(f);
        if (st.isDirectory()) {
          const n = prune(p, f, rel);
          if (n === 0) {
            remove(f);
            unlisted.push({ path: `${url}/`, why: 'an empty folder' });
          }
          keptHere += n;
        } else if (st.isFile() && listed.get(p.id).has(rel)) {
          keptHere += 1;
        } else {
          remove(f);
          unlisted.push({ path: url, why: st.isSymbolicLink() ? LINK_WHY : st.isFile() ? unlistedWhy(p, rel) : 'not a regular file' });
        }
      }
      return keptHere;
    };
    for (const id of kept) prune(byId.get(id), join(photosDir, id), '');
  }

  for (const p of allowed) {
    for (const [rel, what] of listed.get(p.id)) {
      const f = join(photosDir, p.id, ...rel.split('/'));
      if (!(photosReal && existsSync(f) && lstatSync(f).isFile())) {
        errors.push(`${p.id}: ${what} missing from ${dist}: /${PHOTOS}/${p.id}/${rel}`);
      }
    }
  }

  // Built pages: nothing may point at a withheld photo's folder, or at a file content.json does not list.
  // (An allowed photo whose folder was not a real folder is not withheld; its listed files are reported missing above.)
  const withheld = new Set([...removed.map((r) => r.name), ...photos.map((p) => p.id)].filter((id) => !allowedIds.has(id)));
  const ref = new RegExp(`/${PHOTOS}/([a-z0-9-]+)/([A-Za-z0-9._/-]+)`, 'g');
  for (const file of textFiles(dist, photosDir)) {
    const text = readFileSync(file, 'utf8');
    for (const name of withheld) {
      if (text.includes(`/${PHOTOS}/${name}/`)) {
        errors.push(`${relative(dist, file)} points at /${PHOTOS}/${name}/, a photo this build may not show (${why(name)})`);
      }
    }
    const seen = new Set();
    for (const [whole, id, rel] of text.matchAll(ref)) {
      // A trailing slash names a folder, not a file; a withheld photo's folder is checked above.
      if (!listed.has(id) || rel.endsWith('/') || listed.get(id).has(rel) || seen.has(whole)) continue;
      seen.add(whole);
      errors.push(`${relative(dist, file)} points at ${whole}, which content.json does not list for ${id}, so this build does not ship it`);
    }
  }

  const listedCount = kept.reduce((n, id) => n + listed.get(id).size, 0);
  return { allowed: [...allowedIds], kept, derived, removed, unlisted, listedCount, errors };
}

function isLink(p) {
  try {
    return lstatSync(p).isSymbolicLink();
  } catch {
    return false;
  }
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
  for (const name of r.derived) console.log(`stage-renditions: kept /${PHOTOS}/${name}/ (room material, DERIVED)`);
  for (const { path, why } of r.unlisted) console.log(`stage-renditions: removed ${path} (${why})`);
  const label = mode === 'publish' ? 'PUBLISH=1, publish build' : 'local build';
  if (r.errors.length) {
    for (const e of r.errors) console.error(`stage-renditions: ${e}`);
    console.error(`stage-renditions: ${r.errors.length} error(s) (${label})`);
    const blocked = mode === 'publish' ? policy.blockingPublish(photos).length : 0;
    if (blocked) console.error(`stage-renditions: ${publishBlockersHint(blocked)}`);
    return 1;
  }
  console.log(`stage-renditions: ${join(dist, PHOTOS)} holds ${r.kept.length} photo folder(s), ${r.removed.length} left out (${label})`);
  const files = r.unlisted.filter((u) => !u.path.endsWith('/')).length;
  console.log(
    `stage-renditions: each kept folder holds exactly the ${r.listedCount} file(s) content.json lists; ` +
      `${files} other file(s) and ${r.unlisted.length - files} empty folder(s) removed (${label})`,
  );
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
