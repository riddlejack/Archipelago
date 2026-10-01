// Tests for the room component (T4): src/components/room/room.ts, Room.astro and the
// Hallstatt page. Run from site/ with `npm test` or `node --test scripts/room.test.mjs`
// (Node 22.18+ strips the types).
//
// The pure-function tests run on the real content set and the real OpenStreetMap
// basemap. Where a test needs a state the content set does not have yet (a verified
// capture time, a withheld photo), it copies a real record in memory and changes one
// field; each such test says so, and none of them is evidence about a real photo.
// The render tests compile the real .astro files through Astro's own Vite pipeline
// and its container renderer, as T5's stack-scrubber tests do. The browser behaviour
// (arrival, ambient transitions, viewer keys, LCP, 375 px) is in room-browser.test.mjs.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  ARRIVAL_MAX_MS,
  INK,
  INK_MUTED,
  MAP_SIZE,
  RoomConfigError,
  arrivalDelay,
  contrast,
  exposureParts,
  formatCoords,
  formatShutter,
  haloRadius,
  initialAmbient,
  locationNote,
  mapView,
  project,
  resolvePair,
  roomSets,
  scaleBar,
  signature,
  signatureText,
  timeLabel,
  visibleArea,
  visitDates,
  waterLabelPoint,
} from '../src/components/room/room.ts';
import { AMBIENT_MAX_C, AMBIENT_MAX_L, AMBIENT_NEUTRAL, ambient, oklchToHex } from '../src/lib/ambient.ts';
import { displayable } from '../src/lib/content.ts';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const content = JSON.parse(readFileSync(resolve(siteRoot, '../content/photography/content.json'), 'utf8'));
const basemap = JSON.parse(readFileSync(resolve(siteRoot, 'src/pages/photography/hallstatt/_basemap.json'), 'utf8'));

const HALLSTATT = { id: 'hallstatt', title: 'Hallstatt', trips: ['hallstatt-feb', 'hallstatt-apr'], ambient: 'palette-live' };
const trip = (id) => content.trips.find((t) => t.id === id);
const photo = (id) => content.photos.find((p) => p.id === id);
const hallstatt = () => displayable(content.photos).filter((p) => HALLSTATT.trips.includes(p.trip));
const clone = (x) => JSON.parse(JSON.stringify(x));
const HHMM = /\b\d{2}:\d{2}\b/;

// --- sets, pairs, dates -------------------------------------------------------------------

test('the Hallstatt room has both visits, in config order, from the real content set', () => {
  const sets = roomSets(HALLSTATT, displayable(content.photos), content.trips);
  assert.deepEqual(sets.map((s) => s.trip.id), ['hallstatt-feb', 'hallstatt-apr']);
  assert.deepEqual(sets.map((s) => s.label), ['24–25 February 2025', '27–28 April 2025']);
  assert.deepEqual(sets.map((s) => s.short), ['February 2025', 'April 2025']);
  for (const s of sets) {
    assert.ok(s.photos.length >= 1);
    assert.ok(s.photos.every((p) => p.trip === s.trip.id));
  }
  // Every displayable Hallstatt photo appears exactly once.
  assert.deepEqual(sets.flatMap((s) => s.photos.map((p) => p.id)).sort(), hallstatt().map((p) => p.id).sort());
});

test('a trip missing from the content set is a config error, never an empty room', () => {
  assert.throws(() => roomSets({ ...HALLSTATT, trips: ['hallstatt-feb', 'nowhere'] }, content.photos, content.trips), RoomConfigError);
  assert.throws(() => roomSets({ ...HALLSTATT, trips: [] }, content.photos, content.trips), RoomConfigError);
});

test('the two-visits pair takes one photo per visit and refuses a pair with a missing side', () => {
  const sets = roomSets(HALLSTATT, displayable(content.photos), content.trips);
  const pair = resolvePair({ kind: 'two-visits', trips: ['hallstatt-feb', 'hallstatt-apr'] }, sets);
  assert.ok(pair);
  assert.equal(pair[0].trip, 'hallstatt-feb');
  assert.equal(pair[1].trip, 'hallstatt-apr');
  assert.equal(resolvePair({ kind: 'two-visits', trips: ['hallstatt-feb', 'abisko'] }, sets), null);
  assert.equal(resolvePair({ kind: 'two-visits', trips: ['hallstatt-feb', 'hallstatt-apr'], photos: ['nope', pair[1].id] }, sets), null);
});

test('visit dates come from the trip table', () => {
  assert.equal(visitDates({ start: '2025-02-24', end: '2025-02-25' }), '24–25 February 2025');
  assert.equal(visitDates({ start: '2025-03-30', end: '2025-04-02' }), '30 March – 2 April 2025');
  assert.equal(visitDates({ start: '2024-12-30', end: '2025-01-02' }), '30 December 2024 – 2 January 2025');
  assert.equal(visitDates({ start: '2025-04-05', end: '2025-04-05' }), '5 April 2025');
});

// --- signature and exposure ----------------------------------------------------------------

test('signature on the real photos: area-only coordinates, visit dates, no clock time', () => {
  for (const p of hallstatt()) {
    assert.equal(p.time.correction_source, 'none', 'T1 is blocked, so every Hallstatt time is uncorrected');
    const s = signature(p, trip(p.trip));
    assert.equal(s.place, p.place);
    assert.equal(s.note, 'area only');
    assert.match(s.coords, /^\d+\.\d{2}° N, \d+\.\d{2}° E$/);
    assert.equal(s.date, visitDates(trip(p.trip)));
    assert.equal(s.time, null);
    assert.doesNotMatch(signatureText(s), HHMM);
  }
  const feb = signature(photo('hallstatt-feb-20250224-001'), trip('hallstatt-feb'));
  assert.equal(signatureText(feb), 'Hallstatt · 47.56° N, 13.64° E (area only) · 24–25 February 2025');
});

test('a clock time appears only with a correction source (constructed copies of a real record)', () => {
  const base = clone(photo('hallstatt-feb-20250224-001'));
  const t = trip('hallstatt-feb');
  const gps = clone(base);
  gps.time.correction_source = 'gps-exif';
  assert.equal(signature(gps, t).time, '17:16');
  assert.equal(signature(gps, t).date, '24 February 2025');
  const anchored = clone(base);
  anchored.time.correction_source = 'iphone-anchor';
  assert.equal(timeLabel(anchored.time), '≈ 17:16');
  const tripStart = clone(gps);
  tripStart.time.basis = 'trip-start';
  assert.equal(timeLabel(tripStart.time), null);
  assert.equal(signature(tripStart, t).date, '24–25 February 2025');
});

test('exposure: shutter, aperture, ISO, focal length, then time or "time unverified"', () => {
  assert.deepEqual(exposureParts(photo('hallstatt-feb-20250224-001')), ['1/125 s', 'f/7.1', 'ISO 5600', '32 mm', 'time unverified']);
  assert.deepEqual(exposureParts(photo('hallstatt-apr-20250427-001')), ['30 s', 'f/1.4', 'ISO 4000', '30 mm', 'time unverified']);
});

test('the exposure line never carries the camera body or the lens, for every photo in the content set', () => {
  for (const p of content.photos) {
    const line = exposureParts(p).join(' · ');
    assert.ok(p.exposure.camera, `${p.id} has a camera in EXIF, so this check is not vacuous`);
    assert.ok(!line.includes(String(p.exposure.camera)), `${p.id}: ${line}`);
    assert.doesNotMatch(line, /nikon|d7500|d7100|iphone/i);
    if (p.exposure.lens) assert.ok(!line.includes(String(p.exposure.lens)));
  }
});

test('shutter speeds read like a camera', () => {
  const cases = [[0.008, '1/125 s'], [0.25, '1/4 s'], [1 / 3, '1/3 s'], [30, '30 s'], [2.5, '2.5 s'], [0.6, '0.6 s'], [1, '1 s']];
  for (const [s, want] of cases) assert.equal(formatShutter(s), want, String(s));
  for (const bad of [0, -1, NaN, Infinity]) assert.equal(formatShutter(bad), null);
});

test('coordinates are printed at the precision their confidence supports', () => {
  const at = (confidence) => ({ lat: 47.562171, lon: 13.648671, confidence, source: 'exif' });
  assert.equal(formatCoords(at('verified')), '47.5622° N, 13.6487° E');
  assert.equal(formatCoords(at('derived')), '47.562° N, 13.649° E');
  assert.equal(formatCoords(at('area')), '47.56° N, 13.65° E');
  assert.equal(formatCoords(at('unknown')), null);
  assert.equal(formatCoords({ lat: -33.86, lon: -151.2, confidence: 'area', source: 'trip-centroid' }), '33.86° S, 151.20° W');
  assert.deepEqual(['verified', 'derived', 'area', 'unknown'].map((c) => locationNote(at(c))), [null, 'approximate', 'area only', 'location unknown']);
});

// --- map ----------------------------------------------------------------------------------------

test('map: the two visits project to their own points; the halo is the printed precision', () => {
  const [feb, apr] = [photo('hallstatt-feb-20250224-001'), photo('hallstatt-apr-20250427-001')];
  const v = mapView([feb.location, apr.location], { radiusKm: 3 });
  const a = project(v, feb.location.lon, feb.location.lat);
  const b = project(v, apr.location.lon, apr.location.lat);
  // 0.01 degree of longitude at 47.56 N is about 0.75 km; the view is 6 km across 1000 units.
  assert.ok(Math.abs(b[0] - a[0] - (0.7514 * 1000) / 6) < 1.5, `${b[0] - a[0]}`);
  assert.equal(a[1], b[1]);
  assert.ok(Math.abs((a[0] + b[0]) / 2 - MAP_SIZE / 2) < 1e-9);
  // Area to 0.01 degree: half a unit in the last place on both axes, about 0.67 km.
  const km = (haloRadius(v, feb.location) * 6) / 1000;
  assert.ok(km > 0.6 && km < 0.75, `${km}`);
  assert.equal(haloRadius(v, { ...feb.location, confidence: 'verified' }), 0);
  assert.ok(haloRadius(v, { ...feb.location, confidence: 'derived' }) < haloRadius(v, feb.location) / 5);
  // Imperial on screen (Jack, October 1, 2026): half a mile is the round length nearest a fifth of 6 km.
  const bar = scaleBar(v);
  assert.equal(bar.label, '½ mi');
  assert.ok(Math.abs(bar.km - 0.804672) < 1e-9 && Math.abs(bar.units - (0.804672 * 1000) / 6) < 1e-6, JSON.stringify(bar));
});

test('map: the default view holds every photo point and the whole shoreline', () => {
  const pts = hallstatt().map((p) => p.location);
  const water = basemap.water[0];
  const v = mapView(pts, { include: water.outer.flat() });
  const all = [...pts.map((p) => [p.lon, p.lat]), ...water.outer.flat()].map(([lon, lat]) => project(v, lon, lat));
  for (const [x, y] of all) assert.ok(x >= 0 && x <= MAP_SIZE && y >= 0 && y <= MAP_SIZE, `${x}, ${y}`);
  // Padded, not loose: the tighter axis still spans most of the view.
  const ys = all.map((q) => q[1]);
  assert.ok(Math.max(...ys) - Math.min(...ys) > MAP_SIZE * 0.8);
  assert.throws(() => mapView([], {}), RoomConfigError);
  assert.throws(() => mapView(pts, { radiusKm: 0 }), RoomConfigError);
});

test('map: the lake label sits inside the real Hallstätter See outline, clear of the photo points', () => {
  const pts = hallstatt().map((p) => p.location);
  const water = basemap.water[0];
  const v = mapView(pts, { include: water.outer.flat() });
  const avoid = pts.map((p) => project(v, p.lon, p.lat));
  assert.equal(water.name, 'Hallstätter See');
  assert.equal(water.osm, 'relation/21485');
  assert.equal(basemap.source.licence, 'ODbL 1.0');
  const at = waterLabelPoint(v, water, avoid);
  assert.ok(at, 'a label point exists');
  // Independent even-odd test against the raw rings.
  const [lon, lat] = [v.lon0 + (at[0] - MAP_SIZE / 2) / v.ux, v.lat0 - (at[1] - MAP_SIZE / 2) / v.uy];
  let inside = false;
  for (const ring of [...water.outer, ...water.inner]) {
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const [xi, yi] = ring[i];
      const [xj, yj] = ring[j];
      if (yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
  }
  assert.ok(inside, `label at ${lat.toFixed(4)}, ${lon.toFixed(4)} is on the water`);
  for (const [x, y] of avoid) assert.ok(Math.hypot(at[0] - x, at[1] - y) >= 120);
});

// --- colour and motion helpers ---------------------------------------------------------------

test('room text colours keep 4.5:1 against the lightest ambient any photo set can produce', () => {
  let worst = Infinity;
  for (let h = 0; h < 360; h += 1) {
    for (const c of [0.02, 0.05, 0.3]) {
      const amb = ambient([{ palette: [{ oklch: [0.95, c, h], weight: 1 }], area: 1 }]);
      assert.ok(amb.l <= AMBIENT_MAX_L + 1e-12 && amb.c <= AMBIENT_MAX_C + 1e-12);
      const hex = oklchToHex(amb);
      worst = Math.min(worst, contrast(INK_MUTED, hex), contrast(INK, hex));
    }
  }
  worst = Math.min(worst, contrast(INK_MUTED, oklchToHex(AMBIENT_NEUTRAL)));
  assert.ok(worst >= 4.5, `worst contrast ${worst.toFixed(2)}`);
  assert.ok(contrast('#ffffff', '#000000') > 20.9 && contrast('#777777', '#777777') === 1);
});

test('initial ambient: first photo for palette-live, all photos for palette-fixed, neutral for neutral', () => {
  const ps = hallstatt();
  const live = initialAmbient({ ambient: 'palette-live' }, ps);
  assert.equal(live.hex, oklchToHex(ambient([{ palette: ps[0].palette, area: 1 }])));
  const fixed = initialAmbient({ ambient: 'palette-fixed' }, ps);
  assert.equal(fixed.hex, oklchToHex(ambient(ps.map((p) => ({ palette: p.palette, area: 1 })))));
  assert.equal(initialAmbient({ ambient: 'neutral' }, ps).hex, oklchToHex(AMBIENT_NEUTRAL));
  // The two visits really differ, so the room has something to shift between.
  const [feb, apr] = ['hallstatt-feb', 'hallstatt-apr'].map((t) => oklchToHex(ambient(ps.filter((p) => p.trip === t).map((p) => ({ palette: p.palette, area: 1 })))));
  assert.notEqual(feb, apr);
});

test('arrival delays step then cap; visible area clips to the viewport', () => {
  assert.deepEqual([0, 1, 2, 3, 4, 5, 9].map(arrivalDelay), [0, 110, 220, 330, 440, ARRIVAL_MAX_MS, ARRIVAL_MAX_MS]);
  assert.equal(visibleArea({ top: -100, bottom: 100, left: 0, right: 50 }, 1000, 800), 5000);
  assert.equal(visibleArea({ top: 900, bottom: 1200, left: 0, right: 50 }, 1000, 800), 0);
  assert.equal(visibleArea({ top: 700, bottom: 1200, left: -10, right: 1500 }, 1000, 800), 100 * 1000);
});

// --- rendering through Astro ---------------------------------------------------------------------

describe('rendered through Astro', () => {
  let server;
  let container;
  let Page;
  let Room;

  before(async () => {
    process.env.ASTRO_TELEMETRY_DISABLED = '1';
    const { createServer } = await import('vite');
    const { getViteConfig } = await import('astro/config');
    const { experimental_AstroContainer } = await import('astro/container');
    const config = await getViteConfig({ root: siteRoot }, { root: siteRoot, logLevel: 'error' })({ mode: 'test', command: 'serve' });
    // Compile only: leave out Astro's dev request handler, which would build a dev app this test never serves.
    const plugins = (config.plugins ?? []).flat(Infinity).filter((p) => p && p.name !== 'astro:server');
    server = await createServer({ ...config, plugins, root: siteRoot, configFile: false, logLevel: 'error', appType: 'custom', server: { middlewareMode: true, hmr: false, ws: false } });
    container = await experimental_AstroContainer.create();
    Page = (await server.ssrLoadModule('/src/pages/photography/hallstatt/index.astro')).default;
    Room = (await server.ssrLoadModule('/src/components/room/Room.astro')).default;
  });

  after(async () => {
    await server?.close();
  });

  const payloadOf = (html) => {
    const m = /<script type="application\/json" data-room-payload>([\s\S]*?)<\/script>/.exec(html);
    assert.ok(m, 'payload script present');
    return JSON.parse(m[1]);
  };
  const figures = (html) => [...html.matchAll(/<figure class="photo"[^>]*data-photo="([^"]+)"[\s\S]*?<\/figure>/g)].map((m) => ({ id: m[1], html: m[0] }));

  test('the Hallstatt page: every photo has its signature, the first loads eagerly, nothing names the camera', async () => {
    const html = await container.renderToString(Page);
    const ids = hallstatt().map((p) => p.id);
    const figs = figures(html);
    // Each photo once in the scroll and once in the two-visits pair.
    assert.deepEqual(figs.map((f) => f.id).sort(), [...ids, ...ids].sort());
    for (const f of figs) {
      const sig = /<p class="sig"[^>]*data-signature[^>]*>([\s\S]*?)<\/p>/.exec(f.html);
      assert.ok(sig, `${f.id} has a signature line`);
      const text = sig[1].replace(/<[^>]+>/g, '');
      const p = photo(f.id);
      assert.ok(text.includes(p.place) && text.includes('area only') && text.includes(visitDates(trip(p.trip))), text);
      assert.doesNotMatch(text, HHMM, 'no clock time for an uncorrected capture');
      assert.match(f.html, /data-exposure[^>]*>[^<]*time unverified</);
      assert.match(f.html, /<img [^>]*width="\d+" height="\d+"/, 'intrinsic size, so no layout shift');
    }
    for (const bad of ['NIKON', 'D7500', 'D7100', '18.0-300.0', '30.0 mm f/1.4']) assert.ok(!html.includes(bad), bad);
    const imgs = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]).filter((t) => !t.includes('data-viewer-img'));
    assert.match(imgs[0], /loading="eager"/);
    assert.match(imgs[0], /fetchpriority="high"/);
    assert.ok(imgs.slice(1).every((t) => /loading="lazy"/.test(t) && !/fetchpriority/.test(t)));
    assert.ok(!/loader|spinner|loading…|loading\.\.\./i.test(html.replace(/loading="(eager|lazy)"/g, '')), 'no loader');
  });

  test('the Hallstatt page: pair toggle, viewer controls, map attribution and a payload with no camera', async () => {
    const html = await container.renderToString(Page);
    assert.match(html, /<button type="button" data-pair-pick="0" aria-pressed="true"[^>]*>\s*February 2025\s*<\/button>/);
    assert.match(html, /<button type="button" data-pair-pick="1" aria-pressed="false"[^>]*>\s*April 2025\s*<\/button>/);
    assert.match(html, /data-pair-item="1" data-shown="false" aria-hidden="true" inert/);
    for (const hook of ['data-viewer-prev', 'data-viewer-next', 'data-viewer-close', 'data-viewer-img']) assert.ok(html.includes(hook), hook);
    assert.match(html, /Map data © OpenStreetMap contributors/);
    assert.match(html, /Hallstätter See/);
    const payload = payloadOf(html);
    assert.deepEqual(payload.order, hallstatt().map((p) => p.id));
    assert.equal(payload.ambient, 'palette-live');
    assert.ok(!JSON.stringify(payload).includes('camera') && !JSON.stringify(payload).includes('NIKON'));
    for (const p of payload.photos) {
      assert.equal(p.note, 'area only');
      assert.ok(p.halo > 0);
      assert.doesNotMatch(p.signature, HHMM);
    }
  });

  test('the Hallstatt page: each signature\'s text is the plain signature, and only photo figures carry data-photo', async () => {
    const html = await container.renderToString(Page);
    const figs = figures(html);
    assert.ok(figs.length >= 4);
    for (const f of figs) {
      const inner = /<p class="sig"[^>]*data-signature[^>]*>([\s\S]*?)<\/p>/.exec(f.html)[1];
      const p = photo(f.id);
      // What textContent, copy and paste see: no "13.64° Earea only".
      assert.equal(inner.replace(/<[^>]+>/g, ''), signatureText(signature(p, trip(p.trip))), f.id);
    }
    // [data-photo] means a photograph the visitor can hover, focus and open; the maps' dots use data-map-photo.
    const tags = [...html.matchAll(/<([a-z]+)\b([^>]*)\sdata-photo=/g)].map((m) => `${m[1]} ${/class="([^"]*)"/.exec(m[2])?.[1] ?? ''}`);
    assert.deepEqual(tags, figs.map(() => 'figure photo'));
    const dots = [...html.matchAll(/<g class="map__dot"[^>]*>/g)].map((m) => m[0]);
    assert.equal(dots.length, 2, 'the rail map and the viewer map');
    const first = payloadOf(html).order[0];
    for (const d of dots) {
      assert.ok(d.includes(`data-map-photo="${first}"`), d);
      assert.doesNotMatch(d, /tabindex|data-photo=/);
    }
  });

  test('withheld photos never render: reject, friends-uncleared, wrong-version (constructed copies)', async () => {
    const [feb, apr] = [clone(photo('hallstatt-feb-20250224-001')), clone(photo('hallstatt-apr-20250427-001'))];
    const room = { ...HALLSTATT, pairs: [{ kind: 'two-visits', trips: ['hallstatt-feb', 'hallstatt-apr'] }] };
    for (const [field, value] of [['curation', 'reject'], ['people', 'friends-uncleared'], ['wrong_version', true], ['curation', 'kept-typo']]) {
      const withheld = { ...clone(apr), [field]: value };
      const html = await container.renderToString(Room, { props: { room, photos: [feb, withheld] } });
      assert.ok(html.includes(feb.id));
      assert.ok(!html.includes(apr.id), `${field}=${value} must not render`);
      assert.ok(!html.includes('data-pair-stage'), 'a pair with a withheld side is not drawn');
    }
    await assert.rejects(
      container.renderToString(Room, { props: { room, photos: [{ ...feb, curation: 'reject' }, { ...apr, curation: 'reject' }] } }),
      /no photograph may be shown/,
    );
  });

  test('a verified capture time does reach the signature (constructed copy)', async () => {
    const feb = clone(photo('hallstatt-feb-20250224-001'));
    feb.time.correction_source = 'gps-exif';
    feb.location = { ...feb.location, confidence: 'verified', source: 'exif' };
    const html = await container.renderToString(Room, { props: { room: HALLSTATT, photos: [feb] } });
    const sig = /data-signature[^>]*>([\s\S]*?)<\/p>/.exec(html)[1].replace(/<[^>]+>/g, '');
    assert.match(sig, /17:16/);
    assert.match(sig, /24 February 2025/);
    assert.doesNotMatch(sig, /area only/);
  });
});
