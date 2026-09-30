// Fails the site build when content/photography/content.json does not match
// content/photography/photo-schema.json (formats asserted), or breaks a
// publishing rule the schema cannot express, or points at a rendition file
// that is not in public/. Run: node scripts/validate-content.mjs [content.json]
import { existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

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
  if (p.people === 'friends-uncleared' && p.curation !== 'reject') {
    errors.push(`policy: ${id}: people is friends-uncleared but curation is ${p.curation}, not reject`);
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

if (errors.length) {
  for (const e of errors) console.error(e);
  console.error(`validate-content: ${errors.length} error(s) in ${contentPath}`);
  process.exit(1);
}
console.log(`validate-content: ${doc.photos.length} photos, ${doc.trips.length} trips valid against ${schemaPath}`);
