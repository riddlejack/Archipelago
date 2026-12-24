// The rooms' About words (src/components/room/about-text.ts): every panel within about 230 words (prose and credits;
// captions apart), every visible field that carries a figure has a `// receipt:` comment above it in the source, and
// every picture exists under public/ at its declared size, at most 1600 px on the long side and under 300 KB.
// It prints each panel's word counts and every figure with its receipt, so the words can be checked against the
// dossier by eye. Runs on Node's own type stripping: the file's imports are type-only.
// A room's panel may have no "hard part" (RoomAboutPanel, islands/page/about-types.ts).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync, existsSync } from 'node:fs';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, join } from 'node:path';

const here = dirname(fileURLToPath(import.meta.url));
const file = join(here, '..', 'src', 'components', 'room', 'about-text.ts');
const pub = join(here, '..', 'public');
const { ABOUT } = await import(pathToFileURL(file).href);

/** The receipt comments above each field, by panel. */
function receipts() {
  const out = {};
  let panel = null;
  let block = [];
  for (const line of readFileSync(file, 'utf8').split('\n')) {
    const p = line.match(/^  '?([\w-]+)'?: \{\s*$/);
    if (p) { panel = p[1]; out[panel] ??= {}; block = []; continue; }
    const c = line.match(/^\s*\/\/ ?(.*)$/);
    if (c) { if (/^receipt:/.test(c[1]) || (block.length && /^\s{2}/.test(c[1]))) block.push(c[1].trim()); else block = []; continue; }
    const f = line.match(/^\s*(text|number|before|after|notice):/);
    if (f && panel && block.length) out[panel][f[1]] = block.join(' ');
    if (!/^\s*$/.test(line)) block = [];
  }
  return out;
}

/** A JPEG's or PNG's pixel size, read from its header. */
function size(path) {
  const b = readFileSync(path);
  if (b[0] === 0x89) return [b.readUInt32BE(16), b.readUInt32BE(20)];
  let i = 2;
  while (i < b.length) {
    const m = b[i + 1];
    const len = b.readUInt16BE(i + 2);
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
    i += 2 + len;
  }
  return [0, 0];
}

const words = (s) => (s ? s.trim().split(/\s+/).filter(Boolean).length : 0);
const R = receipts();

for (const [id, a] of Object.entries(ABOUT)) {
  test(`About words, ${id}`, () => {
    const prose = words(a.stood.text) + words(a.stood.number) + words(a.hard?.before) + words(a.hard?.after) + words(a.notice);
    const credits = a.made.reduce((n, c) => n + words(c.what) + words(c.from) + words(c.licence), 0);
    const pics = [a.stood.picture, ...(a.hard?.pictures ?? [])];
    const captions = pics.reduce((n, p) => n + words(p.caption), 0);
    console.log(`\n${id}: ${prose + credits} words (prose ${prose}, credits ${credits}; captions ${captions} more)`);
    assert.equal(a.id, id);
    assert.ok(prose + credits <= 230, `${id}: ${prose + credits} words`);
    const fields = { text: a.stood.text, number: a.stood.number, before: a.hard?.before, after: a.hard?.after, notice: a.notice };
    for (const [k, v] of Object.entries(fields)) {
      if (!v || !/\d/.test(v)) continue;
      console.log(`  ${k}: ${(v.match(/[−-]?\d[\d,.:]*/g) ?? []).join(' | ')}\n    ${R[id]?.[k] ?? 'NO RECEIPT'}`);
      assert.ok(R[id]?.[k], `${id}.${k} has figures and no receipt`);
    }
    for (const p of pics) {
      const path = join(pub, p.src);
      assert.ok(existsSync(path), `${p.src} missing`);
      const [w, h] = size(path);
      assert.deepEqual([w, h], [p.width, p.height], `${p.src} is ${w}x${h}`);
      assert.ok(Math.max(w, h) <= 1600, `${p.src} over 1600 px`);
      assert.ok(statSync(path).size < 300 * 1024, `${p.src} over 300 KB`);
      assert.ok(p.alt && p.alt.length > 10, `${p.src} has no alt`);
    }
  });
}
