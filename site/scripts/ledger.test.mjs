// Tests for the What-It-Took ledger and the Hallstatt night story (T6):
// src/components/ledger/{ledger.ts,stories.ts,Ledger.astro,StoryVideo.astro,Story.astro},
// the story in content/photography/stories/ and the preview harness. Run from site/
// with `npm test` or `node --test scripts/ledger.test.mjs` (Node 22.18+ strips types).
//
// Everything runs on the real files: the real story, T8's generated relief data, the
// real data files beside the stories, the real content set and Jack's verbatim records.
// Where a test needs a state the real data does not have (an unsourced entry, an
// uncorrected capture time, draft text, a withheld photo, a present video), it changes
// one field of an in-memory copy of the real record and says so in its name; none of
// those is evidence about the real story. The render tests compile the real .astro
// files through Astro's own Vite pipeline and container renderer, as the room, relief
// and stack tests do.
//
// Jack's verbatim records live under docs/, which the public repo does not carry, and
// the story's media files are not in it either. The checks against his records skip
// with a reason when the record is absent; the media checks follow what is on disk.
// LEDGER_TEST_RECORDS_ROOT points the record reads elsewhere (a missing folder shows
// the public-repo path).
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { mkdtempSync } from 'node:fs';
import Ajv2020 from 'ajv/dist/2020.js';
import addFormats from 'ajv-formats';

import {
  KNOWN_SOURCES,
  StoryDataError,
  formatValue,
  hasSource,
  localClock,
  renderable,
  resolveStory,
  schemaStory,
  storyText,
  validateStoryFile,
  videoFor,
} from '../src/components/ledger/ledger.ts';
import { content, displayable, isDisplayable } from '../src/lib/content.ts';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const repoRoot = resolve(siteRoot, '..');
const storiesDir = join(repoRoot, 'content/photography/stories');
const read = (p) => JSON.parse(readFileSync(p, 'utf8'));
const clone = (x) => JSON.parse(JSON.stringify(x));

const STORY = read(join(storiesDir, 'hallstatt-night.json'));
const GLOW = read(join(storiesDir, 'data/hallstatt-night.sky-glow.json'));
const RELIEF = read(join(siteRoot, 'src/atmosphere/relief/generated/hallstatt.json'));
const SCHEMA = read(join(repoRoot, 'content/photography/photo-schema.json'));
const NIGHT = 'hallstatt-apr-20250427-001';

// Jack's verbatim records (docs/, not in the public repo): the record the story's text names, and the
// message the climb-time quote was taken from (the story's text_source.file when T6 wrote it, 794f1e61).
const RECORDS_ROOT = process.env.LEDGER_TEST_RECORDS_ROOT ? resolve(process.env.LEDGER_TEST_RECORDS_ROOT) : repoRoot;
const record = (rel) => {
  const p = join(RECORDS_ROOT, rel);
  return existsSync(p) ? { text: readFileSync(p, 'utf8'), skip: false } : { text: null, skip: `Jack's record ${rel} is absent (docs/ is not in the public repo)` };
};
const JACK = record(STORY.text_source.file);
const QUOTE_RECORD = record('docs/ideation/2026-09-29-jack-photography-vision.verbatim.md');

/** Media actually present under content/photography/stories/media/, as the site's glob (stories.ts) would see it. */
function mediaOnDisk() {
  const dir = join(storiesDir, 'media');
  if (!existsSync(dir)) return {};
  const out = {};
  const walk = (d, rel) => {
    for (const f of readdirSync(d, { withFileTypes: true })) {
      if (f.isDirectory()) walk(join(d, f.name), `${rel}${f.name}/`);
      else if (/\.(mp4|webm|m4v|jpg)$/i.test(f.name)) out[`media/${rel}${f.name}`] = `/constructed-url/${rel}${f.name}`;
    }
  };
  walk(dir, '');
  return out;
}

/** Every generated data file beside the stories, by name, as the site's glob (stories.ts) reads them. */
function dataFiles() {
  const dir = join(storiesDir, 'data');
  return Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith('.json')).map((f) => [f.slice(0, -'.json'.length), read(join(dir, f))]));
}

/** The resolver's inputs, from the real files (the site reads the same files through Vite). */
function realDeps(over = {}) {
  return {
    photos: content.photos,
    isDisplayable,
    relief: (r) => {
      if (r !== 'hallstatt') throw new Error(`no relief ${r}`);
      return RELIEF;
    },
    reliefRegions: ['hallstatt'],
    data: dataFiles(),
    media: mediaOnDisk(),
    ...over,
  };
}

/** The story's declared videos whose files are on disk (none in the public repo). */
const presentVideos = () => STORY.media.filter((m) => m.kind === 'climb-video' && existsSync(join(storiesDir, m.file)));

const entry = (s, id) => s.ledger.find((e) => e.id === id);

function schemaValidator(def) {
  const ajv = new Ajv2020({ allErrors: true, strict: false });
  addFormats(ajv);
  ajv.addSchema(SCHEMA);
  return ajv.compile({ $ref: `${SCHEMA.$id}#/$defs/${def}` });
}

// --- the real story --------------------------------------------------------------------

describe('the Hallstatt night story, resolved from the real files', () => {
  const s = resolveStory(STORY, realDeps());

  test('the story file is valid and names the April night frame first', () => {
    assert.deepEqual(validateStoryFile(STORY), []);
    assert.equal(s.id, 'hallstatt-night');
    assert.equal(s.photos[0], NIGHT);
    for (const pid of s.photos) assert.ok(content.photos.some((p) => p.id === pid && isDisplayable(p)), pid);
    assert.equal(s.visible, true);
    assert.equal(s.text_status, 'approved');
  });

  test('every declared entry is shown, in order, each with a known source; nothing is withheld', () => {
    assert.deepEqual(s.shown.map((e) => e.id), STORY.ledger.map((e) => e.id));
    assert.deepEqual(s.withheld, []);
    for (const e of s.shown) {
      assert.ok(hasSource(e), e.id);
      assert.ok(KNOWN_SOURCES.includes(e.source), e.id);
      assert.ok(e.source_label && e.source_label.length > 3, e.id);
    }
  });

  test("climb metres come from T8's relief ledger, source dem, with the Copernicus notice", () => {
    const m = s.shown.find((e) => e.id === 'climb-metres');
    const t8 = RELIEF.ledger.find((e) => e.id === 'climb-metres');
    assert.equal(t8.source, 'dem');
    assert.equal(m.source, 'dem');
    assert.equal(m.value, t8.value);
    assert.equal(m.unit, t8.unit);
    assert.equal(formatValue(m), `${t8.value} m`);
    assert.match(m.notice, /^Relief and elevations produced using Copernicus WorldDEM-30 © DLR e\.V\./);
    assert.equal(m.source_url, RELIEF.sources.find((x) => /copernicus/i.test(x.name)).licence_url);
  });

  test("local time: Jack corrected the clock (correction_source manual), so the corrected wall time is shown", () => {
    const p = content.photos.find((x) => x.id === NIGHT);
    assert.equal(p.time.correction_source, 'manual');
    assert.equal(p.time.manual_confirmed_by, 'Jack');
    const clock = localClock(p.time.corrected_local);
    const t = s.shown.find((e) => e.id === 'local-time');
    assert.equal(t.source, 'exif');
    assert.equal(t.value, clock.hhmm);
    assert.equal(t.unit, 'CEST');
    assert.equal(t.estimated, false);
    assert.equal(t.detail, `${clock.date}; ${entry(STORY, 'local-time').detail}`);
    assert.equal(t.source_label, 'Camera clock, corrected by Jack');
    assert.ok(STORY.text.includes(`at ${t.value},`), 'the text names the same minute');
    assert.equal(s.withheld.find((w) => w.id === 'local-time'), undefined);
  });

  test('sky glow: the atlas cell value in µcd/m², its ratio to the natural sky, dataset and licence named', () => {
    const g = s.shown.find((e) => e.id === 'sky-glow');
    const src = GLOW.ledger[0];
    assert.equal(g.source, 'light-pollution-atlas');
    assert.equal(g.value, Math.round(src.exact_mcd_m2 * 1000));
    assert.equal(g.unit, 'µcd/m²');
    assert.equal(src.percent_above_natural, Math.round((src.exact_mcd_m2 / GLOW.natural_mcd_m2) * 100));
    assert.equal(g.detail, `about ${src.percent_above_natural}% brighter than a natural night sky, straight overhead (modeled from ${src.data_year} satellite data)`);
    assert.equal(g.licence, 'CC BY-NC 4.0');
    assert.equal(g.licence_url, 'https://creativecommons.org/licenses/by-nc/4.0/');
    assert.equal(g.source_url, 'https://doi.org/10.5880/GFZ.1.4.2016.001');
    assert.deepEqual(g.links, [{ label: 'paper', url: 'https://doi.org/10.1126/sciadv.1600377' }]);
  });

  test("Jack's hour is his own words: source jack, the value inside his quote", () => {
    const decl = entry(STORY, 'climb-time');
    assert.equal(decl.source, 'jack');
    assert.ok(decl.quote.includes(decl.value));
    assert.equal(s.shown.find((e) => e.id === 'climb-time').value, 'at least an hour');
  });

  test("Jack's hour: the quote is verbatim in his message", { skip: QUOTE_RECORD.skip }, () => {
    assert.ok(QUOTE_RECORD.text.includes(entry(STORY, 'climb-time').quote), 'quote is verbatim in the message');
  });

  test('video slots: a declared clip plays only when its file is on disk; an absent one leaves no slot', () => {
    const present = presentVideos();
    for (const m of s.media) {
      assert.equal(m.url !== null, existsSync(join(storiesDir, m.file)), m.file);
    }
    const first = videoFor(s);
    if (present.length === 0) assert.equal(first, null);
    else assert.equal(first.file, present[0].file);
  });

  test('the resolved story, and the atlas entry, validate against the content schema', () => {
    const v = schemaValidator('story');
    assert.ok(v(schemaStory(s)), JSON.stringify(v.errors));
    const le = schemaValidator('ledger_entry');
    assert.ok(le(GLOW.ledger[0]), JSON.stringify(le.errors));
  });
});

// --- the text is Jack's words ------------------------------------------------------------

describe("story text is Jack's verbatim words", () => {
  const sentences = (t) => t.split(/\n\s*\n/).flatMap((p) => p.match(/[^.?!]+[.?!]+/g).map((x) => x.trim()));
  const flat = JACK.text?.replace(/\s+/g, ' ');
  // The one sanctioned difference: the climb in feet, after Jack asked for imperial units site-wide (October 1,
  // 2026); the story file's text_source records it, pending his confirmation of the sentence.
  const UNIT_SWAP = ['1,080 feet', '330 metres'];

  test('every sentence appears verbatim in the message, in the original order', { skip: JACK.skip }, () => {
    let at = 0;
    for (const sentence of sentences(STORY.text.replace(...UNIT_SWAP))) {
      const i = flat.indexOf(sentence, at);
      assert.ok(i >= 0, `not verbatim or out of order: ${sentence}`);
      at = i + sentence.length;
    }
  });

  test('the text rebuilds exactly from those sentences (nothing added between them)', () => {
    const paras = STORY.text.split(/\n\s*\n/);
    assert.deepEqual(paras.map((p) => sentences(p).join(' ')), paras);
  });

  test('the control room, the office, the building and the alarm line are left out', () => {
    for (const w of ['control room', 'office', 'building', 'alarm', 'unlocked', 'semi-risky']) {
      assert.ok(!STORY.text.toLowerCase().includes(w), w);
    }
  });
});

// --- planted negative: an entry without a source ----------------------------------------

describe('planted negative: an entry without a source fails validation and is not rendered', () => {
  test('source removed from the metres entry (constructed copy): validation names it, resolve throws', () => {
    const bad = clone(STORY);
    delete entry(bad, 'climb-metres').source;
    assert.ok(validateStoryFile(bad).includes('ledger entry climb-metres has no source'));
    assert.throws(() => resolveStory(bad, realDeps()), (e) => e instanceof StoryDataError && /ledger entry climb-metres has no source/.test(e.message));
  });

  test('empty, blank and unknown sources fail the same way (constructed copies)', () => {
    for (const src of ['', '   ', 'wikipedia', 42, null]) {
      const bad = clone(STORY);
      entry(bad, 'climb-time').source = src;
      assert.ok(validateStoryFile(bad).length > 0, String(src));
      assert.throws(() => resolveStory(bad, realDeps()), StoryDataError, String(src));
    }
  });

  test('the schema itself refuses a ledger entry without a source (constructed copy)', () => {
    const s = schemaStory(resolveStory(STORY, realDeps()));
    delete s.ledger[0].source;
    assert.equal(schemaValidator('story')(s), false);
  });

  test('renderable() drops an unsourced entry and keeps the rest (constructed copy)', () => {
    const shown = resolveStory(STORY, realDeps()).shown;
    const mixed = clone(shown);
    delete mixed[0].source;
    mixed[1].source = '';
    assert.ok(shown.length > 2);
    assert.deepEqual(renderable(mixed).map((e) => e.id), shown.slice(2).map((e) => e.id));
    assert.deepEqual(renderable([{ label: 'x', value: 1, unit: 'm', source: 'dem' }, { label: 'y', unit: 'm', source: 'dem' }]).length, 1);
  });

  test('a reference that disagrees with its declared source fails (constructed copy)', () => {
    const bad = clone(STORY);
    entry(bad, 'climb-metres').source = 'light-pollution-atlas';
    assert.throws(() => resolveStory(bad, realDeps()), /declared source "light-pollution-atlas" but relief entry "climb-metres" has source "dem"/);
  });
});

// --- other refusals: no number enters by hand -----------------------------------------------

describe('no number enters by hand', () => {
  test('a typed value with any source but jack is refused (constructed copy)', () => {
    const bad = clone(STORY);
    const e = entry(bad, 'climb-metres');
    delete e.from;
    e.value = 330;
    e.unit = 'm';
    assert.ok(validateStoryFile(bad).some((m) => /only source "jack" may give a value directly/.test(m)));
  });

  test("text without a record of Jack's words is refused (constructed copy)", () => {
    const bad = clone(STORY);
    delete bad.text_source;
    assert.ok(validateStoryFile(bad).some((m) => /text needs text_source\.file/.test(m)));
  });

  test('a digit in a typed label or detail is refused (constructed copy)', () => {
    const bad = clone(STORY);
    entry(bad, 'climb-metres').detail = 'about 330 m of stairs';
    assert.ok(validateStoryFile(bad).some((m) => /detail contains a digit/.test(m)));
  });

  test("Jack's value must be inside his quote, and his words are text, not a number (constructed copies)", () => {
    const a = clone(STORY);
    entry(a, 'climb-time').value = 'two hours';
    assert.ok(validateStoryFile(a).some((m) => /value is not in the quote/.test(m)));
    const b = clone(STORY);
    entry(b, 'climb-time').value = 1;
    assert.ok(validateStoryFile(b).some((m) => /text, not a typed number/.test(m)));
  });

  test('a reference to data that is not there fails the build, never a blank line (constructed copies)', () => {
    const a = clone(STORY);
    entry(a, 'sky-glow').from.data = 'missing-file';
    assert.throws(() => resolveStory(a, realDeps()), /no data file "missing-file"/);
    const b = clone(STORY);
    entry(b, 'climb-metres').from.relief = 'tetons';
    assert.throws(() => resolveStory(b, realDeps()), /no relief data for region "tetons"/);
    const c = clone(STORY);
    c.photos = ['nowhere-20250101-001'];
    assert.throws(() => resolveStory(c, realDeps()), /photo nowhere-20250101-001 is not in the content set/);
  });
});

// --- local time when T1's data lands ------------------------------------------------------

describe('local time appears only with a correction source (constructed copies of the real photo)', () => {
  const withSource = (cs) => {
    const photos = clone(content.photos);
    photos.find((p) => p.id === NIGHT).time.correction_source = cs;
    return resolveStory(STORY, realDeps({ photos }));
  };

  test('gps-exif and manual: exact clock time and date from corrected_local', () => {
    const corrected = content.photos.find((p) => p.id === NIGHT).time.corrected_local;
    const clock = localClock(corrected);
    for (const cs of ['gps-exif', 'manual']) {
      const t = withSource(cs).shown.find((e) => e.id === 'local-time');
      assert.equal(t.value, clock.hhmm, cs);
      assert.equal(t.detail, `${clock.date}; ${entry(STORY, 'local-time').detail}`, cs);
      assert.equal(t.estimated, false, cs);
      assert.equal(t.source, 'exif');
    }
  });

  test('iphone-anchor: shown, marked estimated', () => {
    const t = withSource('iphone-anchor').shown.find((e) => e.id === 'local-time');
    assert.equal(t.estimated, true);
    assert.match(t.source_label, /iPhone/);
  });

  test('none and missing values stay withheld', () => {
    for (const cs of ['none', undefined, 'guess']) {
      const s = withSource(cs);
      assert.equal(s.shown.find((e) => e.id === 'local-time'), undefined, String(cs));
      assert.deepEqual(s.withheld.map((w) => [w.id, w.reason]), [['local-time', 'time-uncorrected']], String(cs));
      assert.match(s.withheld[0].message, new RegExp(`correction_source "${cs ?? 'missing'}"`));
    }
  });

  test('localClock reads the local wall time as written', () => {
    assert.deepEqual(localClock('2025-04-28T00:42:33+02:00'), { hhmm: '00:42', date: 'April 28, 2025' });
    assert.equal(localClock('not a time'), null);
  });
});

// --- text in local and publish builds -------------------------------------------------------

describe('draft text: badge in a local build, absent from a publish build', () => {
  test('storyText: the real approved text in both builds; a draft copy only locally (constructed copy)', () => {
    const paragraphs = STORY.text.split(/\n\s*\n/).map((x) => x.trim());
    assert.equal(STORY.text_status, 'approved');
    assert.deepEqual(storyText(STORY, 'publish'), { paragraphs, draft: false });
    assert.deepEqual(storyText(STORY, 'local'), { paragraphs, draft: false });
    const draft = { ...STORY, text_status: 'draft' };
    assert.deepEqual(storyText(draft, 'local'), { paragraphs, draft: true });
    assert.equal(storyText(draft, 'publish'), null);
    assert.equal(storyText({ text: null, text_status: 'draft' }, 'local'), null);
  });
});

// --- the atlas extract ---------------------------------------------------------------------

describe('the light-pollution extract', () => {
  test('both funicular stations are the ones T8 drew, and both sit in the recorded atlas cell', () => {
    const [x0, y0] = [GLOW.dataset.grid.origin_lon, GLOW.dataset.grid.origin_lat];
    const [dx, dy] = GLOW.dataset.grid.pixel_deg;
    for (const st of RELIEF.line.stations) {
      const p = GLOW.points.find((q) => q.osm_node === st.osm_node);
      assert.ok(p, `station ${st.osm_node}`);
      assert.equal(p.lon, st.lon);
      assert.equal(p.lat, st.lat);
      assert.equal(Math.floor((st.lon - x0) / dx), GLOW.cell.col);
      assert.equal(Math.floor((st.lat - y0) / dy), GLOW.cell.row);
      assert.equal(p.value_mcd_m2, GLOW.ledger[0].exact_mcd_m2);
      assert.equal(p.neighbourhood_mcd_m2[1][1], p.value_mcd_m2);
    }
  });

  test('provenance and licence are recorded', () => {
    const d = GLOW.dataset;
    assert.equal(d.doi, '10.5880/GFZ.1.4.2016.001');
    assert.equal(d.licence_short, 'CC BY-NC 4.0');
    assert.match(d.member_crc32, /^[0-9a-f]{8}$/);
    assert.ok(d.member_bytes > 3e9);
    assert.equal(d.citations.length, 2);
    assert.match(d.zip_readme, /cite BOTH/);
    assert.ok(GLOW.caveats.some((c) => /not screening by mountains/.test(c)));
    assert.ok(GLOW.caveats.some((c) => /cannot tell the lakeshore from the top station/.test(c)));
  });
});

// --- render tests ----------------------------------------------------------------------------

describe('rendered components', () => {
  let server;
  let container;
  let Ledger;
  let StoryVideo;
  let Story;

  before(async () => {
    process.env.ASTRO_TELEMETRY_DISABLED = '1';
    const { createServer } = await import('vite');
    const { getViteConfig } = await import('astro/config');
    const { experimental_AstroContainer } = await import('astro/container');
    const config = await getViteConfig({ root: siteRoot }, { root: siteRoot, logLevel: 'error' })({ mode: 'test', command: 'serve' });
    const plugins = (config.plugins ?? []).flat(Infinity).filter((p) => p && p.name !== 'astro:server');
    server = await createServer({
      ...config,
      plugins,
      root: siteRoot,
      configFile: false,
      logLevel: 'error',
      appType: 'custom',
      server: { ...(config.server ?? {}), middlewareMode: true, hmr: false, ws: false },
    });
    Ledger = (await server.ssrLoadModule('/src/components/ledger/Ledger.astro')).default;
    StoryVideo = (await server.ssrLoadModule('/src/components/ledger/StoryVideo.astro')).default;
    Story = (await server.ssrLoadModule('/src/components/ledger/Story.astro')).default;
    container = await experimental_AstroContainer.create();
  });

  after(async () => {
    await server?.close();
  });

  const render = (C, props) => container.renderToString(C, { props });
  const rows = (html) => [...html.matchAll(/<div class="ledger__row[^"]*" data-entry="([^"]+)" data-source="([^"]+)"/g)].map((m) => [m[1], m[2]]);

  test('Ledger: every real entry renders with value, label and source', async () => {
    const s = resolveStory(STORY, realDeps());
    const html = await render(Ledger, { entries: s.shown });
    assert.deepEqual(rows(html), s.shown.map((e) => [e.id, e.source]));
    assert.match(html, /<dd class="ledger__value"[^>]*>330 m/);
    assert.match(html, /<dd class="ledger__value"[^>]*>at least an hour/);
    assert.match(html, /<dd class="ledger__value"[^>]*>57 µcd\/m²/);
    assert.match(html, /New World Atlas of Artificial Night Sky Brightness \(Falchi et al\. 2016\)/);
    assert.match(html, /CC BY-NC 4\.0/);
    assert.match(html, /Relief and elevations produced using Copernicus WorldDEM-30/, 'notice printed when no relief is on the page');
    const t = s.shown.find((e) => e.id === 'local-time');
    assert.match(html, new RegExp(`<dt class="ledger__label"[^>]*>Local time</dt><dd class="ledger__value"[^>]*>${formatValue(t)}<`));
  });

  test('planted negative, rendered: an entry without a source is not in the HTML (constructed copy)', async () => {
    const s = resolveStory(STORY, realDeps());
    const mixed = clone(s.shown);
    delete mixed[0].source;
    const html = await render(Ledger, { entries: mixed });
    assert.deepEqual(rows(html).map((r) => r[0]), s.shown.slice(1).map((e) => e.id));
    assert.doesNotMatch(html, /Climbed/);
    assert.doesNotMatch(html, /330 m/);
    const none = await render(Ledger, { entries: mixed.map(({ source, ...rest }) => rest) });
    assert.equal(none.trim(), '', 'a ledger with no sourced entry renders nothing');
  });

  test('StoryVideo: nothing at all without a file; a muted, user-started video with one (constructed URL)', async () => {
    assert.equal((await render(StoryVideo, { media: null, label: 'Video of the climb' })).trim(), '');
    assert.equal((await render(StoryVideo, { media: { kind: 'climb-video', file: 'media/x.mp4', url: null }, label: 'v' })).trim(), '');
    const html = await render(StoryVideo, { media: { kind: 'climb-video', file: 'media/x.mp4', url: '/constructed.mp4' }, label: 'Video of the climb' });
    const video = /<video[^>]*>/.exec(html)[0];
    assert.match(video, /src="\/constructed\.mp4"/);
    assert.match(video, /\bcontrols\b/);
    assert.match(video, /\bmuted\b/);
    assert.doesNotMatch(video, /autoplay/);
  });

  const TEXT = STORY.text.split(/\n\s*\n/).map((x) => x.trim());
  const draftCopy = () => ({ ...resolveStory(STORY, realDeps()), text_status: 'draft' });

  test('Story (real files through the site glob), local build: approved text without a badge, every row, relief, videos as on disk', async () => {
    const html = await render(Story, { id: 'hallstatt-night', mode: 'local' });
    assert.match(html, /<article class="story[^"]*" data-story="hallstatt-night"/);
    assert.doesNotMatch(html, /data-draft-badge/);
    assert.match(html, /<div class="story-text"[^>]*data-text-status="approved"/);
    for (const p of TEXT) assert.ok(html.includes(p), p);
    assert.deepEqual(rows(html).map((r) => r[0]), STORY.ledger.map((e) => e.id));
    assert.equal((html.match(/<video/g) ?? []).length, presentVideos().length, 'one player per clip on disk, none for an absent one');
    assert.match(html, /<figure class="relief[^"]*" data-relief="hallstatt"/);
    const notices = html.match(/Relief and elevations produced using Copernicus WorldDEM-30/g) ?? [];
    assert.equal(notices.length, 1, "the Copernicus notice appears once, in the relief's caption");
  });

  test('Story, publish build: approved text stays; a draft copy loses its text and badge; the sourced ledger stays', async () => {
    const html = await render(Story, { id: 'hallstatt-night', mode: 'publish' });
    assert.doesNotMatch(html, /data-draft-badge/);
    for (const p of TEXT) assert.ok(html.includes(p), p);
    assert.deepEqual(rows(html).map((r) => r[0]), STORY.ledger.map((e) => e.id));
    const pub = await render(Story, { story: draftCopy(), mode: 'publish' });
    assert.doesNotMatch(pub, /data-draft-badge|class="story-text"/);
    for (const p of TEXT) assert.ok(!pub.includes(p), p);
    assert.deepEqual(rows(pub).map((r) => r[0]), STORY.ledger.map((e) => e.id));
    const local = await render(Story, { story: draftCopy(), mode: 'local' });
    assert.match(local, /data-draft-badge[^>]*>\s*Draft text, not yet approved by Jack/);
    assert.match(local, /data-text-status="draft"/);
  });

  test('Story: with no mode prop, the PUBLISH environment value decides (1 hides draft text; a typo fails) (constructed draft copy)', async () => {
    const saved = process.env.PUBLISH;
    const draft = draftCopy();
    try {
      process.env.PUBLISH = '1';
      assert.doesNotMatch(await render(Story, { story: draft }), /data-draft-badge|class="story-text"/);
      delete process.env.PUBLISH;
      assert.match(await render(Story, { story: draft }), /data-draft-badge/);
      process.env.PUBLISH = 'true';
      await assert.rejects(render(Story, { story: draft }), /PUBLISH must be 1/);
    } finally {
      if (saved === undefined) delete process.env.PUBLISH;
      else process.env.PUBLISH = saved;
    }
  });

  test('Story: a story whose photo may not be shown renders nothing (constructed deps)', async () => {
    const hidden = resolveStory(STORY, realDeps({ isDisplayable: () => false }));
    assert.equal(hidden.visible, false);
    assert.equal((await render(Story, { story: hidden, mode: 'local' })).trim(), '');
  });

  test('Story: an unknown story id fails the render, and so the build', async () => {
    await assert.rejects(render(Story, { id: 'no-such-story', mode: 'local' }), (e) => /no story file content\/photography\/stories\/no-such-story\.json/.test(String(e?.message)));
  });
});

// --- the preview harness ----------------------------------------------------------------------

describe('preview harness', () => {
  // A site build reads gitignored outputs for the share pictures (src/pages/share/[id].jpg.ts): the renditions
  // (site/public/photos/, pipeline/run.sh) and the islands' fallback still (tools/ship/fallback-capture.mjs).
  const missing = ['public/photos', 'public/_islands/abisko/fallback/poster-1200.jpg'].filter((p) => !existsSync(join(siteRoot, p)));
  const skip = missing.length > 0 && `the site build needs gitignored outputs that are absent (site/${missing.join(', site/')}): run the pipeline and tools/ship/fallback-capture.mjs first`;
  let out;
  after(() => {
    if (out) rmSync(out, { recursive: true, force: true });
  });

  test('builds the site plus /_preview/story/hallstatt-night/ with its harness panel (withheld entries, absent media)', { skip }, async () => {
    process.env.ASTRO_TELEMETRY_DISABLED = '1';
    const { buildPreview } = await import('../src/components/ledger/preview/preview.mjs');
    out = await buildPreview(mkdtempSync(join(tmpdir(), 'ledger-test-preview-')));
    const page = join(out, '_preview/story/hallstatt-night/index.html');
    assert.ok(existsSync(page));
    const html = readFileSync(page, 'utf8');
    assert.match(html, /data-story="hallstatt-night"/);
    // The harness shows one photograph: the first of the story's photos in the content set's order.
    const shownPhoto = displayable().find((p) => STORY.photos.includes(p.id));
    assert.ok(shownPhoto, 'one of the story photos is displayable');
    assert.equal((html.match(/<figure class="photo"/g) ?? []).length, 1);
    assert.match(html, new RegExp(`<img src="/photos/${shownPhoto.id}/`), "a real photograph of the story is shown above it");
    assert.deepEqual(rows(html).map((r) => r[0]), STORY.ledger.map((e) => e.id));
    assert.doesNotMatch(html, /data-harness-withheld=/, 'nothing withheld: the clock is corrected');
    const present = presentVideos();
    for (const m of STORY.media) {
      const absent = new RegExp(`data-harness-absent="${m.kind}"[^>]*>${m.kind}: content/photography/stories/${m.file.replaceAll('.', '\\.')}<`);
      if (present.includes(m)) assert.doesNotMatch(html, absent, m.file);
      else assert.match(html, absent, m.file);
    }
    assert.equal((html.match(/<video/g) ?? []).length, present.length);
    assert.ok(!existsSync(join(out, 'photography/hallstatt/_preview')));
  });

  function rows(html) {
    return [...html.matchAll(/<div class="ledger__row[^"]*" data-entry="([^"]+)" data-source="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  }
});
