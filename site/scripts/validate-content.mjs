// Fails the site build when content/photography/content.json does not match
// content/photography/photo-schema.json (formats asserted), or breaks a
// publishing rule the schema cannot express, or points at a rendition file
// that is not in public/. Run: node scripts/validate-content.mjs [content.json]
//
// PUBLISH=1 makes it the publish gate: it also fails, listing every one, while
// any photo a page would display has no `people` value from Jack, and while the
// build script does not run the rendition copy (scripts/stage-renditions.mjs).
// The display and publish rules come from src/lib/content.ts.
//
// In both modes it fails on a photo whose `file` is in a research/ folder (or
// is not a path at all), whatever its curation: nothing from the archive's
// research/ folder may be in the content set. The path rule is the policy's
// (withheldReasons in src/lib/content.ts), so the gate and the pages agree.
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';
import { loadPolicy, publishBlockers, publishBlockersHint, stageWiringProblem } from './policy-runtime.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const repoRoot = resolve(siteRoot, '..');
const schemaPath = join(repoRoot, 'content/photography/photo-schema.json');
const contentPath = resolve(process.argv[2] ?? join(repoRoot, 'content/photography/content.json'));
const publicDir = join(siteRoot, 'public');

if (!existsSync(contentPath)) {
  console.error(`validate-content: ${contentPath} not found. Run pipeline/run.sh first.`);
  process.exit(1);
}

let policy;
let mode;
try {
  policy = await loadPolicy();
  mode = policy.buildMode(process.env.PUBLISH);
} catch (e) {
  console.error(`validate-content: ${e.message}`);
  process.exit(1);
}

const schema = JSON.parse(readFileSync(schemaPath, 'utf8'));
const doc = JSON.parse(readFileSync(contentPath, 'utf8'));

const ajv = new Ajv2020({ allErrors: true, strict: false });
addFormats(ajv);
const validateSchema = ajv.compile(schema);

const errors = [];
if (!validateSchema(doc)) {
  for (const e of validateSchema.errors ?? []) {
    errors.push(`schema: ${e.instancePath || '(root)'}: ${e.message}`);
  }
}

const tripIds = new Set((doc.trips ?? []).map((t) => t.id));
const seen = new Set();
for (const p of doc.photos ?? []) {
  const id = p.id ?? '?';
  if (seen.has(id)) errors.push(`policy: duplicate photo id ${id}`);
  seen.add(id);
  if (!tripIds.has(p.trip)) errors.push(`policy: ${id}: trip ${p.trip} is not in trips`);
  const fileReasons = policy.withheldReasons(p);
  if (fileReasons.includes('research-folder')) {
    errors.push(`policy: ${id}: file ${JSON.stringify(p.file)} is in a research/ folder; nothing from the archive's research/ folder may be in the content set`);
  }
  if (fileReasons.includes('file-unknown')) {
    errors.push(`policy: ${id}: file ${JSON.stringify(p.file)} is not a path, so it cannot be shown to lie outside research/`);
  }
  if (p.people === 'friends-uncleared' && p.curation !== 'reject') {
    errors.push(`policy: ${id}: people is friends-uncleared but curation is ${p.curation}, not reject`);
  }
  if ('wrong_version' in p && typeof p.wrong_version !== 'boolean') {
    errors.push(`policy: ${id}: wrong_version must be true or false, got ${JSON.stringify(p.wrong_version)}`);
  }
  for (const s of p.renditions?.sizes ?? []) {
    for (const url of [s.avif, s.webp]) {
      if (typeof url !== 'string' || !url.startsWith('/')) {
        errors.push(`policy: ${id}: rendition url ${url} is not site-absolute`);
        continue;
      }
      const file = join(publicDir, url);
      if (!existsSync(file)) errors.push(`policy: ${id}: rendition missing: ${file} (run pipeline/run.sh)`);
    }
  }
}

const photos = Array.isArray(doc.photos) ? doc.photos : [];
const blockers = publishBlockers(policy, photos);
if (mode === 'publish') {
  errors.push(...blockers);
  const wiring = stageWiringProblem();
  if (wiring) errors.push(wiring);
}

const modeNote = mode === 'publish' ? 'PUBLISH=1, publish build' : 'local build';
if (errors.length) {
  for (const e of errors) console.error(e);
  console.error(`validate-content: ${errors.length} error(s) in ${contentPath} (${modeNote})`);
  if (mode === 'publish' && blockers.length) console.error(`validate-content: ${publishBlockersHint(blockers.length)}`);
  process.exit(1);
}
const shown = policy.displayable(photos).length;
const cleared = policy.publishable(photos).length;
console.log(`validate-content: ${doc.photos.length} photos, ${doc.trips.length} trips valid against ${schemaPath}`);
console.log(
  `validate-content: ${modeNote}; ${shown} displayable, ${cleared} publishable` +
    (mode === 'local' && blockers.length ? `; a PUBLISH=1 build would refuse ${blockers.length} with people not set` : ''),
);
