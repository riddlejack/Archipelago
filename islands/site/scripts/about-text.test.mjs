// Tests for the islands' About panels: src/islands/page/about-text.ts (the words, credits and pictures) and the
// pictures with their SOURCES.md under public/about/<id>-island/. Run from site/ with `npm test` or
// `node --test scripts/about-text.test.mjs` (Node 22.18+ strips types).
//
// They read the committed file as it is. What they hold the panels to: one per island; the shape's parts; about 200
// words of prose each (at most 230, counted over the stood text, the hard part and the notice); every figure a visitor
// reads named in a `// receipt:` comment inside its own panel, left of that receipt's "="; none of the build's process
// words; pictures that exist, match their recorded size, stay within 1600 px and 300 KB, and are listed in the
// SOURCES.md beside them. The test prints each panel's counts and every figure with its receipt.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ABOUT } from '../src/islands/page/about-text.ts';
import { ORDER } from '../src/islands/page/words.ts';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const SOURCE = readFileSync(join(siteRoot, 'src/islands/page/about-text.ts'), 'utf8');
const PUBLIC = join(siteRoot, 'public');
// each picture folder's sources note, kept out of the build since October 21, 2026 (837f7c26b)
const SOURCES = join(siteRoot, '..', 'docs', 'photography-run', 'about-sources');
const MAX_PROSE = 230;

const words = (s) => (s ?? '').split(/\s+/).filter((w) => /[\p{L}\p{N}]/u.test(w)).length;
const sentences = (s) => (s.match(/[.!?](?=\s|$)/g) ?? []).length;
const figures = (s) => (s ?? '').match(/\d(?:[\d,.:]*\d)?/g) ?? [];

/** Each panel's block of source text, keyed by its id. */
function blocks() {
  const out = new Map();
  const parts = SOURCE.split(/^const \w+: AboutPanel = \{/m).slice(1);
  for (const part of parts) {
    const body = part.split(/^\};/m)[0];
    const id = body.match(/^\s*id: '([^']+)'/m)?.[1];
    if (id) out.set(id, body);
  }
  return out;
}

/** The receipts in a block: each `// receipt:` line, and the figures it names (left of each "=" in its ";" parts). */
function receipts(block) {
  let at = 0;
  return block
    .split('\n')
    .map((l) => {
      const start = at;
      at += l.length + 1;
      return { l, start };
    })
    .filter(({ l }) => /\/\/ receipt:/.test(l))
    .map(({ l, start }) => {
      const text = l.replace(/^.*\/\/ receipt:\s*/, '');
      const named = text
        .split(';')
        .filter((seg) => seg.includes('='))
        .flatMap((seg) => figures(seg.slice(0, seg.indexOf('='))));
      return { text, start, named: new Set(named) };
    });
}

/** Every string in a panel that a visitor reads, with where it sits. Credits' `from` and `licence` are the colophon's
 *  names (checked there), so their figures are not counted here. */
function shown(p) {
  const out = [
    ['stood.text', p.stood.text],
    ['stood.number', p.stood.number],
    ['stood.picture.alt', p.stood.picture.alt],
    ['stood.picture.caption', p.stood.picture.caption],
    ['hard.before', p.hard.before],
    ['hard.after', p.hard.after],
    ['notice', p.notice],
  ];
  p.made.forEach((c, i) => out.push([`made[${i}].what`, c.what]));
  (p.hard.pictures ?? []).forEach((pic, i) => {
    out.push([`hard.pictures[${i}].alt`, pic.alt], [`hard.pictures[${i}].caption`, pic.caption]);
  });
  return out.filter(([, s]) => typeof s === 'string' && s.length);
}

/** A JPEG's or WebP's pixel size, read from its header. */
function imageSize(file) {
  const b = readFileSync(file);
  if (b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i < b.length) {
      if (b[i] !== 0xff) { i++; continue; }
      const m = b[i + 1];
      const len = b.readUInt16BE(i + 2);
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { type: 'jpeg', height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
      }
      i += 2 + len;
    }
  }
  if (b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') {
    const kind = b.toString('ascii', 12, 16);
    if (kind === 'VP8X') return { type: 'webp', width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
    if (kind === 'VP8 ') return { type: 'webp', width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
    if (kind === 'VP8L') {
      const v = b.readUInt32LE(21);
      return { type: 'webp', width: 1 + (v & 0x3fff), height: 1 + ((v >> 14) & 0x3fff) };
    }
  }
  return { type: 'unknown', width: 0, height: 0 };
}

const BLOCKS = blocks();

describe('the islands’ About panels', () => {
  test('one panel for every island, under its own id', () => {
    assert.deepEqual(Object.keys(ABOUT).sort(), [...ORDER].sort());
    for (const id of ORDER) assert.equal(ABOUT[id].id, id, id);
    assert.deepEqual([...BLOCKS.keys()].sort(), [...ORDER].sort(), 'each panel is a `const x: AboutPanel` block');
  });

  test('each panel has its parts, and its number is in its words', () => {
    for (const id of ORDER) {
      const p = ABOUT[id];
      const n = sentences(p.stood.text);
      // (Rome's four sentences and its longer number: Jack's "Approve on your about page wording", November 30)
      const rome = id === 'holy-cities';
      assert.ok(n >= 2 && n <= (rome ? 4 : 3), `${id}: stood has ${n} sentences, not two or three`);
      for (const part of ['before', 'after']) {
        const k = sentences(p.hard[part]);
        assert.ok(k >= 1 && k <= 3, `${id}: hard.${part} has ${k} sentences`);
      }
      assert.ok(p.stood.number.length > 0 && p.stood.number.length <= (rome ? 50 : 40), `${id}: the number is one short line`);
      for (const f of figures(p.stood.number)) assert.ok(figures(p.stood.text).includes(f), `${id}: ${f} is not in the stood text`);
      assert.ok(p.made.length >= 3, `${id}: at least three credits`);
      for (const c of p.made) {
        assert.ok(c.what && c.from, `${id}: a credit without what or from`);
        assert.ok(c.licence, `${id}: ${c.what} has no licence`);
        if (c.href) assert.match(c.href, /^https:\/\//, `${id}: ${c.href}`);
      }
      if (p.hard.pictures) assert.equal(p.hard.pictures.length, 2, `${id}: the hard part's pictures are a pair`);
    }
  });

  test('about 200 words of prose each, none over 230', () => {
    const rows = [];
    for (const id of ORDER) {
      const p = ABOUT[id];
      const prose = words(p.stood.text) + words(p.hard.before) + words(p.hard.after) + words(p.notice);
      const captions = [p.stood.picture.caption, ...(p.hard.pictures ?? []).map((x) => x.caption)].reduce((a, s) => a + words(s), 0);
      const credits = p.made.reduce((a, c) => a + words(c.what) + words(c.from) + words(c.licence), 0);
      rows.push({ id, stood: words(p.stood.text), hard: words(p.hard.before) + words(p.hard.after), notice: words(p.notice), prose, captions, credits });
      assert.ok(prose <= MAX_PROSE, `${id}: ${prose} words of prose`);
    }
    console.log('\nwords per panel (prose = stood + hard + notice; captions and credits counted apart)');
    console.table(rows);
  });

  test('every figure a visitor reads has a receipt in its own panel', () => {
    const lines = [];
    for (const id of ORDER) {
      const rs = receipts(BLOCKS.get(id));
      assert.ok(rs.length > 0, `${id}: no receipts`);
      const block = BLOCKS.get(id);
      for (const [where, s] of shown(ABOUT[id])) {
        // the receipt nearest above the string in the source, else any in the panel
        const pos = block.indexOf(s.slice(0, 40));
        const above = rs.filter((x) => pos < 0 || x.start < pos).reverse();
        for (const f of figures(s)) {
          const r = above.find((x) => x.named.has(f)) ?? rs.find((x) => x.named.has(f));
          assert.ok(r, `${id} ${where}: ${f} has no receipt (in "${s}")`);
          lines.push(`${id.padEnd(12)} ${where.padEnd(24)} ${f.padEnd(9)} ${r.text}`);
        }
      }
    }
    console.log('\nfigures and their receipts\n' + [...new Set(lines)].join('\n'));
  });

  test('no process words, no em dashes, nothing that names the build', () => {
    const banned = [
      /\b(Claude|Codex|Opus|Sonnet|agents?|reviews?|session|builder|director|Jack)\b/,
      /\brounds?\s+(one|two|three|four|five|six|seven|eight|nine|\d)/i,
      /—/,
      /\bnot just\b/i,
      /\bvibe/i,
    ];
    for (const id of ORDER) {
      for (const [where, s] of shown(ABOUT[id])) {
        for (const re of banned) assert.doesNotMatch(s, re, `${id} ${where}: "${s}"`);
      }
    }
  });

  test('the pictures exist, match their size, and are listed beside them', () => {
    for (const id of ORDER) {
      const p = ABOUT[id];
      const pics = [p.stood.picture, ...(p.hard.pictures ?? [])];
      const folder = join(PUBLIC, 'about', `${id}-island`);
      const sources = join(SOURCES, `${id}-island.md`);
      assert.ok(existsSync(sources), `${id}: no sources note (docs/photography-run/about-sources/${id}-island.md)`);
      const listed = readFileSync(sources, 'utf8');
      for (const pic of pics) {
        assert.ok(pic.src.startsWith(`/about/${id}-island/`), `${id}: ${pic.src} is outside its folder`);
        const file = join(PUBLIC, pic.src);
        assert.ok(existsSync(file), `${id}: ${pic.src} is missing`);
        const size = imageSize(file);
        assert.ok(size.type === 'jpeg' || size.type === 'webp', `${id}: ${pic.src} is not a JPEG or WebP`);
        assert.equal(size.width, pic.width, `${id}: ${pic.src} width`);
        assert.equal(size.height, pic.height, `${id}: ${pic.src} height`);
        assert.ok(Math.max(size.width, size.height) <= 1600, `${id}: ${pic.src} is over 1600 px`);
        assert.ok(statSync(file).size < 300 * 1024, `${id}: ${pic.src} is over 300 KB`);
        assert.ok(pic.alt && pic.alt.length > 20, `${id}: ${pic.src} has no alt`);
        const name = pic.src.split('/').pop();
        assert.ok(listed.includes(`\`${name}\``), `${id}: ${name} is not in its sources note`);
      }
      const used = new Set(pics.map((x) => x.src.split('/').pop()));
      for (const f of readdirSync(folder).filter((f) => /\.(jpe?g|webp|png)$/i.test(f))) {
        assert.ok(used.has(f), `${id}: ${f} is in the folder but no panel uses it`);
      }
    }
  });
});
