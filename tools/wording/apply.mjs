// Writes Jack's rulings from the wording page into the site. Run only after he has ruled, and only on his word.
//
//   node tools/wording/apply.mjs                  a dry run: says what it would change and writes nothing
//   node tools/wording/apply.mjs --write          writes the changes (his word first)
//     --root <dir>        a checkout to write into instead of this repo (a scratch copy, for a test)
//     --rulings <file>    the rulings to apply (default tools/wording/rulings.json)
//
// For each ruled line of tools/wording/lines.json:
//   edit     its source (the exact text the sweep recorded, found once in its file) is replaced by his words, written
//            the way that kind of source needs them (a quoted TS string, Astro text, a JSON string, a CSV cell); a
//            line built round figures the page computes keeps those figures as code wherever his words still hold
//            them, and is left for a builder where they do not
//   remove   the line's `remove` block is deleted (or its string emptied where the line says so); a line with no
//            safe removal is left for a builder
//   approve  nothing in the words changes
// and then, for approve and edit alike, the line's approval switch: its marker comment rewritten, its JSON status set,
// or its group's flag flipped once every line of the group is ruled (a removed line counts as ruled).
// Anything it cannot do by itself (a draft shown only in local builds that has no published form yet, a computed
// figure his edit changed, a source edited since the sweep) is listed at the end under "Left for a builder", with the
// ruling, and changes nothing.
// A ruling is refused when the line's words in lines.json are no longer the words he ruled on ("was").
// Every write is checked: each changed JSON file still parses and holds his words; each source holds the new text once.
import { existsSync, readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const REPO = join(HERE, '..', '..');
const argv = process.argv.slice(2);
const opt = (name, dflt) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : dflt; };
const WRITE = argv.includes('--write');
const ROOT = opt('--root', REPO);
const RULINGS = opt('--rulings', join(HERE, 'rulings.json'));
const TODAY = new Date().toISOString().slice(0, 10);

const { lines, groups = {} } = JSON.parse(readFileSync(join(HERE, 'lines.json'), 'utf8'));
const byId = Object.fromEntries(lines.map((l) => [l.id, l]));
if (!existsSync(RULINGS)) { console.log(`No rulings yet (${relative(process.cwd(), RULINGS)}): nothing to apply.`); process.exit(0); }
const rulings = JSON.parse(readFileSync(RULINGS, 'utf8')).rulings ?? {};

// ---------------------------------------------------------------- the files, read once and changed in memory
const files = new Map(); // repo-relative path -> { text, orig }
const fileOf = (rel) => {
  if (!files.has(rel)) {
    const p = join(ROOT, rel);
    if (!existsSync(p)) throw new Error(`no such file under ${ROOT}: ${rel}`);
    const text = readFileSync(p, 'utf8');
    files.set(rel, { text, orig: text });
  }
  return files.get(rel);
};
const count = (hay, needle) => { let n = 0, i = -1; while ((i = hay.indexOf(needle, i + 1)) >= 0) n++; return n; };
/** Replace the one occurrence of `from` in the file by `to`; throws when it is not there exactly once. */
function replaceOnce(rel, from, to, what) {
  const f = fileOf(rel);
  const n = count(f.text, from);
  // a second run: the file already holds the new text where the old stood
  if (n === 0 && to && count(f.text, to) === 1) return;
  if (n !== 1) throw new Skip(`${what}: its source is in ${rel} ${n} times, not once (the file was edited since the sweep?)`);
  f.text = f.text.replace(from, () => to);
}
/** Replace the first occurrence of `from` after the one place `after` stands (an anchor in code, not in words). */
function replaceAfter(rel, after, from, to, what) {
  const f = fileOf(rel);
  if (count(f.text, after) !== 1) throw new Skip(`${what}: its anchor is not in ${rel} once`);
  const i = f.text.indexOf(from, f.text.indexOf(after));
  if (i < 0 && to && f.text.indexOf(to, f.text.indexOf(after)) >= 0) return;
  if (i < 0) throw new Skip(`${what}: ${rel} no longer holds what it flips`);
  f.text = f.text.slice(0, i) + to + f.text.slice(i + from.length);
}
/** One switch flipped: `find` becomes `replace` (once in the file, or the first after `after`). A shared change
 *  (`once`: a component's approved form, used by several lines) is made the first time and passed over after. */
const notes = [];
const swap = (rel, sw, what) => {
  const to = sw.replace.replace(/\{date\}/g, TODAY);
  if (sw.once && fileOf(rel).text.includes(to)) return;
  // a switch that deletes (a Draft tag) and is no longer there: gone already, by a run before this one or by hand
  if (to === '' && !fileOf(rel).text.includes(sw.find)) { notes.push(`${what}: already gone from ${rel}`); return; }
  return sw.after ? replaceAfter(rel, sw.after, sw.find, to, what) : replaceOnce(rel, sw.find, to, what);
};
class Skip extends Error {}

// ---------------------------------------------------------------- writing his words the way each kind of source needs
const jsString = (s, q) => {
  let out = s.replace(/\\/g, '\\\\').replace(/\r?\n/g, '\\n');
  if (q === '`') out = out.replace(/`/g, '\\`').replace(/\$\{/g, '\\${');
  else out = out.split(q).join('\\' + q);
  return q + out + q;
};
/** Whether `t` is exactly one string literal quoted with q (its first unescaped closing quote is its last character). */
const oneString = (t, q) => { for (let i = 1; i < t.length; i++) { if (t[i] === '\\') { i++; continue; } if (q === '`' && t[i] === '$' && t[i + 1] === '{') { let d = 0; for (; i < t.length; i++) { if (t[i] === '{') d++; else if (t[i] === '}' && --d === 0) break; } continue; } if (t[i] === q) return i === t.length - 1; } return false; };
/** Astro text: as is where it is plain, else one JS string expression (braces and angle brackets are Astro's). */
const astroText = (s) => (/[{}<>]/.test(s) ? `{${JSON.stringify(s)}}` : s);
const csvCell = (s) => (/[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
const norm = (s) => String(s ?? '').replace(/\s+/g, ' ').trim();

/** Split an Astro text run into literal text and the parts kept as code: {expressions} and inline elements. */
function tokens(src) {
  const out = [];
  let i = 0, lit = '';
  const push = (t) => { if (lit) out.push({ lit }); lit = ''; out.push(t); };
  while (i < src.length) {
    const c = src[i];
    if (c === '{') {
      let d = 0, j = i, q = null;
      for (; j < src.length; j++) {
        const ch = src[j];
        if (q) { if (ch === '\\') j++; else if (ch === q) q = null; continue; }
        if (ch === '"' || ch === "'" || ch === '`') q = ch;
        else if (ch === '{') d++;
        else if (ch === '}' && --d === 0) break;
      }
      push({ code: src.slice(i, j + 1) });
      i = j + 1;
    } else if (c === '<' && /[a-zA-Z]/.test(src[i + 1] ?? '')) {
      const name = src.slice(i + 1).match(/^[a-zA-Z][\w.-]*/)[0];
      // to the matching close (inline elements here do not nest themselves) or the end of a self-closing tag
      const openEnd = (() => { let q = null, d = 0; for (let j = i; j < src.length; j++) { const ch = src[j]; if (q) { if (ch === q) q = null; continue; } if (ch === '"' || ch === "'") q = ch; else if (ch === '{') d++; else if (ch === '}') d--; else if (ch === '>' && d === 0) return j; } return -1; })();
      if (openEnd < 0) throw new Skip('an element in the text does not close');
      if (src[openEnd - 1] === '/') { push({ code: src.slice(i, openEnd + 1), el: true }); i = openEnd + 1; continue; }
      const close = src.indexOf(`</${name}>`, openEnd);
      if (close < 0) throw new Skip(`<${name}> in the text does not close`);
      push({ code: src.slice(i, close + name.length + 3), el: true, inner: src.slice(openEnd + 1, close) });
      i = close + name.length + 3;
    } else { lit += c; i++; }
  }
  if (lit) out.push({ lit });
  return out;
}

/**
 * His words for a text run that holds code: each piece of code keeps its place wherever its rendered words are still in
 * his text, in order; the text between becomes the new literal text. `shown` is the run as the page renders it.
 */
function spliceTemplate(src, shown, words, toks = tokens(src), lit = astroText) {
  const ws = (t) => t.code !== undefined && /^\{\s*(['"`])\s*\1\s*\}$/.test(t.code); // {' '}: a space, carried by the text
  // the rendered value of each piece of code: walk the rendered run with the literal text as anchors; the words
  // between two anchors belong to the one piece of code between them (more than one there: not told apart)
  const s = norm(shown);
  const vals = new Array(toks.length);
  let at = 0, run = [];
  const settle = (between) => {
    const real = run.filter((k) => !ws(toks[k]));
    for (const k of run) if (ws(toks[k])) vals[k] = '';
    if (real.length === 1) vals[real[0]] = between;
    else if (!between) for (const k of real) vals[k] = '';
    run = [];
  };
  toks.forEach((t, k) => {
    if (t.code !== undefined) { run.push(k); return; }
    const lit = norm(t.lit);
    if (!lit) return;
    const i = s.indexOf(lit, at);
    if (i < 0) throw new Skip('the page\u2019s rendering of this line does not match its source');
    settle(s.slice(at, i).trim());
    at = i + lit.length;
  });
  settle(s.slice(at).trim());
  // his words with each piece of code back in place. A piece that renders nothing here (a badge only a local build
  // shows) keeps its place: after the code it followed, else at the end of the text it followed.
  const w = norm(words);
  let pos = 0, out = '', held = '', prev = null;
  toks.forEach((t, k) => {
    if (t.code === undefined) { if (norm(t.lit)) prev = 'text'; return; }
    if (ws(t)) return;
    const v = vals[k];
    if (v === undefined) throw new Skip('a piece of code in this line could not be matched to the page');
    if (!v) { if (prev === 'code') out += t.code; else held += t.code; return; }
    const i = w.indexOf(v, pos);
    if (i < 0) throw new Skip(`your words no longer hold \u201c${v}\u201d, which the page computes (a builder rewrites the code round it)`);
    out += lit(w.slice(pos, i)) + held + t.code;
    held = '';
    pos = i + v.length;
    prev = 'code';
  });
  return out + lit(w.slice(pos)) + held;
}

/** The parts of a JS template literal's body: its text, and each ${...} kept as code. */
function tsTokens(body) {
  const out = [];
  let i = 0, lit = '';
  while (i < body.length) {
    if (body[i] === '\\') { lit += body.slice(i, i + 2); i += 2; continue; }
    if (body[i] === '$' && body[i + 1] === '{') {
      let d = 0, j = i + 1, q = null;
      for (; j < body.length; j++) {
        const ch = body[j];
        if (q) { if (ch === '\\') j++; else if (ch === q) q = null; continue; }
        if (ch === '"' || ch === "'" || ch === '`') q = ch;
        else if (ch === '{') d++;
        else if (ch === '}' && --d === 0) break;
      }
      if (lit) out.push({ lit: lit.replace(/\\(.)/g, '$1') });
      lit = '';
      out.push({ code: body.slice(i, j + 1) });
      i = j + 1;
    } else lit += body[i++];
  }
  if (lit) out.push({ lit: lit.replace(/\\(.)/g, '$1') });
  return out;
}
const tplText = (s) => s.replace(/\\/g, '\\\\').replace(/`/g, '\\`').replace(/\$\{/g, '\\${');

/** The new source text of a line for his words. */
function encode(l, words) {
  const src = l.source;
  if (l.editable === false) throw new Skip(l.editWhy ?? 'its words are built by code: a builder writes them');
  switch (l.kind) {
    case 'json-kv':
      // a key and its string value in a JSON file ("title": "..."), found after an anchor
      return `"${l.key}": ${JSON.stringify(words)}`;
    case 'ts-string': {
      const q = src.trim()[0];
      if (!`'"\``.includes(q) || !oneString(src.trim(), q)) throw new Skip('its source is not one quoted string (a builder writes it)');
      if (q === '`' && src.includes('${')) {
        const t = src.trim(), lead = src.slice(0, src.indexOf('`')), tail = src.slice(src.lastIndexOf('`') + 1);
        if (t.lastIndexOf('`') !== t.length - 1) throw new Skip('its source is not one template string (a builder writes it)');
        return lead + '`' + spliceTemplate(null, l.shown ?? l.text, words, tsTokens(t.slice(1, -1)), tplText) + '`' + tail;
      }
      const lead = src.slice(0, src.indexOf(q)), tail = src.slice(src.lastIndexOf(q) + 1);
      return lead + jsString(words, q) + tail;
    }
    case 'astro-text': {
      const lead = src.match(/^\s*/)[0], tail = src.match(/\s*$/)[0];
      if (l.textSource) return src.replace(l.textSource, () => astroText(words));
      return lead + astroText(words) + tail;
    }
    case 'astro-template': {
      const lead = src.match(/^\s*/)[0], tail = src.match(/\s*$/)[0];
      return lead + spliceTemplate(src.trim(), l.shown ?? l.text, words) + tail;
    }
    case 'attr': {
      const m = src.match(/^([\w:-]+=)?(["'])([\s\S]*)\2$/) ?? src.match(/^([\w:-]+=)\{(["'`])([\s\S]*)\2\}$/);
      if (!m) throw new Skip('its attribute is not a plain quoted value');
      if (src.includes('={')) return `${m[1]}{${jsString(words, m[2])}}`;
      return `${m[1] ?? ''}${m[2]}${words.replace(/&/g, '&amp;').replace(new RegExp(m[2], 'g'), m[2] === '"' ? '&quot;' : '&#39;')}${m[2]}`;
    }
    case 'json-field': {
      if (!/^"([^"\\]|\\.)*"$/.test(src.trim())) throw new Skip('its source is not one JSON string');
      return JSON.stringify(words);
    }
    case 'csv-field': {
      const old = l.cell ?? l.text;
      const cell = src.endsWith(csvCell(old)) ? csvCell(old) : null;
      if (!cell) throw new Skip('its CSV cell is not at the end of its source');
      return src.slice(0, src.length - cell.length) + csvCell(words);
    }
    default:
      throw new Skip(`no writer for a ${l.kind} line`);
  }
}

// ---------------------------------------------------------------- the rulings
const done = [], left = [], refused = [], flips = [];
const ruled = (id) => ['approve', 'edit', 'remove'].includes(rulings[id]?.ruling);

for (const [id, r] of Object.entries(rulings)) {
  if (!r.ruling) continue;
  const l = byId[id];
  if (!l) { refused.push({ id, why: 'no such line in lines.json any more' }); continue; }
  if (l.status === 'approved') { refused.push({ id, why: 'his own words, not ruled here' }); continue; }
  if (r.was !== undefined && norm(r.was) !== norm(l.text)) { refused.push({ id, why: `the line changed since he ruled (he ruled on “${r.was}”)` }); continue; }
  try {
    if (r.ruling === 'edit') {
      if (typeof r.text !== 'string') throw new Skip('an edit with no words');
      if (norm(r.text) === norm(l.text)) { r.ruling = 'approve'; }
      else if (!r.text.trim()) throw new Skip('an edit to nothing: rule it Remove instead');
      else {
        replaceOnce(l.file, l.source, encode(l, r.text), id);
        for (const also of l.also ?? []) {
          // the same words kept in a second place (a compiled copy, an alt text): changed with them
          const a = { ...l, ...also };
          if (a.after) replaceAfter(a.file, a.after, a.source, encode(a, r.text), `${id} (${a.file})`);
          else replaceOnce(a.file, a.source, encode(a, r.text), `${id} (${a.file})`);
        }
      }
    }
    if (r.ruling === 'remove') {
      const rm = l.remove;
      if (!rm) throw new Skip('a builder takes it out, with whatever holds it, and looks at the page after');
      if (rm.builder) throw new Skip(rm.builder);
      if (rm.empty) replaceOnce(l.file, l.source, encode(l, ''), id);
      else replaceOnce(rm.file ?? l.file, rm.source, rm.with ?? '', id);
    }
    // the approval switch
    const g = l.gate ?? {};
    if (r.ruling !== 'remove' && g.builder) throw new Skip(g.builder);
    if (r.ruling !== 'remove') for (const sw of [...(g.marker ? [g.marker] : []), ...(g.swaps ?? [])]) swap(sw.file ?? g.file ?? l.file, sw, `${id}'s switch`);
    done.push({ id, ruling: r.ruling, file: l.file });
  } catch (e) {
    if (!(e instanceof Skip)) throw e;
    left.push({ id, ruling: r.ruling, words: r.ruling === 'edit' ? r.text : undefined, file: `${l.file}:${l.line}`, why: e.message });
  }
}

// groups: a flag, a JSON status or a shared marker that stands for several lines flips once all of them are ruled
for (const [gid, g] of Object.entries(groups)) {
  const members = lines.filter((l) => l.group === gid);
  if (!members.length) continue;
  const open = members.filter((l) => !ruled(l.id));
  const stuck = members.filter((l) => left.some((x) => x.id === l.id));
  if (!members.some((l) => ruled(l.id))) continue;
  if (open.length || stuck.length) {
    flips.push({ group: gid, done: false, why: open.length ? `${open.length} of its ${members.length} lines not ruled yet` : `${stuck.length} of its lines left for a builder` });
    continue;
  }
  if (members.every((l) => rulings[l.id].ruling === 'remove') && !g.allRemoved) { flips.push({ group: gid, done: false, why: 'every line removed: what is left of it is a builder’s call' }); continue; }
  try {
    if (g.builder) throw new Skip(g.builder);
    if (g.json) {
      const f = fileOf(g.file);
      const re = new RegExp(`("${g.json.key}"\\s*:\\s*)${JSON.stringify(g.json.from).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
      const already = new RegExp(`"${g.json.key}"\\s*:\\s*${JSON.stringify(g.json.to).replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`);
      if (!re.test(f.text) && already.test(f.text)) { flips.push({ group: gid, done: true, label: g.label }); continue; }
      if (!re.test(f.text)) throw new Skip(`${g.file} does not hold "${g.json.key}": ${JSON.stringify(g.json.from)}`);
      f.text = f.text.replace(re, `$1${JSON.stringify(g.json.to)}`);
    } else for (const sw of g.swaps ?? [g]) swap(sw.file ?? g.file, sw, `group ${gid}`);
    flips.push({ group: gid, done: true, label: g.label });
  } catch (e) {
    if (!(e instanceof Skip)) throw e;
    flips.push({ group: gid, done: false, why: e.message });
  }
}

// ---------------------------------------------------------------- checks, then the report and the writes
for (const [rel, f] of files) {
  if (f.text === f.orig) continue;
  if (rel.endsWith('.json')) {
    try { JSON.parse(f.text); } catch (e) { throw new Error(`${rel} would no longer parse: ${e.message}; nothing written`); }
  }
}
const changed = [...files].filter(([, f]) => f.text !== f.orig);
const say = (s = '') => console.log(s);
say(`${WRITE ? 'Applying' : 'Dry run (nothing written)'}: ${Object.values(rulings).filter((r) => r.ruling).length} rulings from ${relative(process.cwd(), RULINGS) || RULINGS}${ROOT !== REPO ? `, into ${ROOT}` : ''}`);
say();
for (const d of done) say(`  ${d.ruling.padEnd(8)} ${d.id}`);
for (const f of flips) say(`  ${f.done ? 'flipped ' : 'not yet '} ${f.group}${f.done ? (f.label ? `: ${f.label}` : '') : `: ${f.why}`}`);
if (notes.length) { say(); for (const n of notes) say(`  (${n})`); }
if (refused.length) { say(); say('Refused:'); for (const r of refused) say(`  ${r.id}: ${r.why}`); }
if (left.length) { say(); say('Left for a builder (nothing changed for these):'); for (const x of left) say(`  ${x.ruling.padEnd(8)} ${x.id} (${x.file}): ${x.why}${x.words !== undefined ? `\n           his words: “${x.words}”` : ''}`); }
say();
say(changed.length ? `Files ${WRITE ? 'changed' : 'that would change'}: ${changed.map(([rel]) => rel).join(', ')}` : 'No file changes.');
if (!WRITE) {
  // each file's changes as a unified diff (diff(1), on copies in a temporary folder)
  const tmp = mkdtempSync(join(tmpdir(), 'wording-'));
  try {
    for (const [rel, f] of changed) {
      const a = join(tmp, 'a'), b = join(tmp, 'b');
      writeFileSync(a, f.orig); writeFileSync(b, f.text);
      let out = '';
      try { execFileSync('diff', ['-u', '--label', `${rel} (now)`, '--label', `${rel} (ruled)`, a, b], { encoding: 'utf8' }); } catch (e) { out = e.stdout ?? ''; }
      say(); say(out.trimEnd());
    }
  } finally { rmSync(tmp, { recursive: true, force: true }); }
  process.exit(0);
}
for (const [rel, f] of changed) writeFileSync(join(ROOT, rel), f.text);
// the record beside the checkout it changed (this repo's tools/wording/applied/, or the scratch copy's)
const logDir = join(ROOT, 'tools', 'wording', 'applied');
mkdirSync(logDir, { recursive: true });
const log = join(logDir, `${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
writeFileSync(log, JSON.stringify({ root: ROOT, rulings: RULINGS, done, flips, refused, left, files: changed.map(([rel]) => rel) }, null, 2) + '\n');
say(`Written. Record: ${relative(process.cwd(), log)}. Build the site and look before anything ships.`);
