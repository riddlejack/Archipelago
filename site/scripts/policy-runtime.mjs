// Shared by the build scripts (validate-content.mjs, stage-renditions.mjs):
// the Node version they need, loading the display and publish policy from
// src/lib/content.ts, and the publish-build checks both of them apply.
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const SITE_ROOT = resolve(here, '..');

/**
 * The scripts import src/lib/content.ts directly, which needs Node to strip
 * TypeScript types without a flag: Node 22.18 or later on the 22 line, 23.6 or
 * later on the 23 line, and every release from 24 on.
 */
export function supportsTypeStripping(version = process.versions.node) {
  const [major, minor] = String(version).replace(/^v/, '').split('.').map(Number);
  if (!Number.isInteger(major) || !Number.isInteger(minor)) return false;
  if (major === 22) return minor >= 18;
  if (major === 23) return minor >= 6;
  return major >= 24;
}

export function requireNode(version = process.versions.node) {
  if (!supportsTypeStripping(version)) {
    throw new Error(
      `Node ${version} cannot run the site scripts: they import src/lib/content.ts and need ` +
        'type stripping without a flag (Node 22.18+ on 22.x, 23.6+ on 23.x, or 24+).',
    );
  }
}

/** The policy module, src/lib/content.ts, loaded after the version check. */
export async function loadPolicy() {
  requireNode();
  return import('../src/lib/content.ts');
}

/** One line per displayable photo whose people is not set; a publish build lists them all. */
export function publishBlockers(policy, photos) {
  return policy.blockingPublish(photos).map((p) => {
    const what = [p.place, p.title ? `"${p.title}"` : null, `curation ${p.curation}`].filter(Boolean).join(', ');
    return `publish: ${p.id}: people is not set (${what})`;
  });
}

/** What to do about publishBlockers(), printed once after the list. */
export function publishBlockersHint(count) {
  return (
    `${count} photo(s) a page would display have no people value, and a publish build needs Jack's value on each. ` +
    'He marks who is in each frame on the curation page (tools/curation/curate.sh); pipeline/run.sh then applies it.'
  );
}

export const STAGE_STEP = 'node scripts/stage-renditions.mjs';

/**
 * Astro copies public/ into dist/ whole, so a build whose `build` script does
 * not run the rendition copy after `astro build` ships every rendition,
 * withheld photos included. Returns the problem, or null when the step is wired.
 * The package.json read is the one npm names in npm_package_json, else site/.
 */
export function stageWiringProblem(packageJsonPath = process.env.npm_package_json || resolve(SITE_ROOT, 'package.json')) {
  let pkg;
  try {
    pkg = JSON.parse(readFileSync(packageJsonPath, 'utf8'));
  } catch (e) {
    return `publish: cannot read ${packageJsonPath} to check the build script: ${e.message}`;
  }
  const build = pkg?.scripts?.build;
  const at = typeof build === 'string' ? build.search(/\bastro build\b/) : -1;
  const wired = at >= 0 && new RegExp(`&&\\s*${STAGE_STEP.replace(/\./g, '\\.')}(\\s|$)`).test(build.slice(at));
  if (wired) return null;
  return (
    `publish: the build script in ${packageJsonPath} does not run "${STAGE_STEP}" after "astro build", ` +
    'so dist/photos would hold every rendition in public/photos, withheld photos included. ' +
    `Append " && ${STAGE_STEP}" to scripts.build.`
  );
}
