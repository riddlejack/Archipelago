// Tests for the room component (T4): src/components/room/room.ts, Room.astro and the
// Hallstatt page. Run from site/ with `npm test` or `node --test scripts/room.test.mjs`
// (Node 22.18+ strips the types).
//
// The pure-function tests run on the real content set and the real OpenStreetMap
// basemap. Where a test needs a state the content set does not have yet (a verified
// capture time, a withheld photo), it copies a real record in memory and changes one
// field; each such test says so, and none of them is evidence about a real photo.
// The render tests compile the real .astro files through Astro's own Vite pipeline
// and its container renderer, as T5's stack-scrubber tests do. The page they render is
// the Hallstatt page: left out of the upload since High places replaced it (tools/ship/
// cut.mjs), but still built from its own fifteen photographs (b6dcd4fa), and the plainest
// page on the shared Room component. The browser behaviour (arrival, ambient
// transitions, viewer keys, LCP, 375 px) is in room-browser.test.mjs.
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
const CAMERA_CLOCK = 'camera clock, unconfirmed';
/** "February 24, 2025" from the YYYY-MM-DD (or YYYY:MM:DD) at the start of a time string. */
const longDate = (s) => {
  const [y, m, d] = s.slice(0, 10).split(/[-:]/).map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });
};
/** The capture time the record says may be shown as corrected (a correction source, and not the trip's start). */
const corrected = (t) => t.correction_source !== 'none' && t.basis !== 'trip-start';
/** The camera wrote its own usable clock (the case the room shows marked as the camera's). */
const cameraWrote = (t) => t.camera_clock === 'ok' && t.basis !== 'trip-start' && t.basis !== 'stated-date' && /^\d{4}:\d{2}:\d{2} \d{2}:\d{2}/.test(t.camera_local ?? '');

// --- sets, pairs, dates -------------------------------------------------------------------

test('the Hallstatt room has both visits, in config order, from the real content set', () => {
  const sets = roomSets(HALLSTATT, displayable(content.photos), content.trips);
  assert.deepEqual(sets.map((s) => s.trip.id), ['hallstatt-feb', 'hallstatt-apr']);
  assert.deepEqual(sets.map((s) => s.label), ['February 24–25, 2025', 'April 27–28, 2025']);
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
  assert.equal(visitDates({ start: '2025-02-24', end: '2025-02-25' }), 'February 24–25, 2025');
  assert.equal(visitDates({ start: '2025-03-30', end: '2025-04-02' }), 'March 30 – April 2, 2025');
  assert.equal(visitDates({ start: '2024-12-30', end: '2025-01-02' }), 'December 30, 2024 – January 2, 2025');
  assert.equal(visitDates({ start: '2025-04-05', end: '2025-04-05' }), 'April 5, 2025');
});

// --- signature and exposure ----------------------------------------------------------------

// A clock time is shown only when corrected, or as the camera's own clock marked "camera clock, unconfirmed"
// (1f2406a7; April corrected by Jack's manual offset, 0f19eb31); a frame with no usable clock shows the visit's dates.
test('signature on the real photos: coordinates at their precision; a clock time only when corrected or marked as the camera\'s', () => {
  const cases = new Set();
  for (const p of hallstatt()) {
    const t = p.time;
    const s = signature(p, trip(p.trip));
    const text = signatureText(s);
    assert.equal(s.place, p.place);
    assert.equal(s.coords, formatCoords(p.location));
    assert.equal(s.note, locationNote(p.location));
    if (corrected(t)) {
      cases.add('corrected');
      assert.equal(s.date, longDate(t.corrected_local), p.id);
      assert.equal(s.time, `${t.correction_source === 'iphone-anchor' ? '≈ ' : ''}${t.corrected_local.slice(11, 16)}`, p.id);
      assert.equal(s.clock, null, p.id);
      assert.ok(!text.includes(CAMERA_CLOCK), text);
    } else if (cameraWrote(t)) {
      cases.add('camera clock');
      assert.equal(s.date, longDate(t.camera_local), p.id);
      assert.equal(s.time, t.camera_local.slice(11, 16), p.id);
      assert.ok(text.endsWith(`${s.time} (${CAMERA_CLOCK})`), text);
    } else {
      cases.add('no clock');
      assert.equal(s.date, visitDates(trip(p.trip)), p.id);
      assert.equal(s.time, null, p.id);
      assert.doesNotMatch(text, HHMM);
    }
  }
  assert.deepEqual([...cases].sort(), ['camera clock', 'corrected', 'no clock'], 'the real Hallstatt set has all three, so no branch is vacuous');
  const sig = (id) => signatureText(signature(photo(id), trip(photo(id).trip)));
  assert.equal(sig('hallstatt-feb-20250224-001'), 'Hallstatt · 47.56° N, 13.64° E (area only) · February 24, 2025 · 17:16 (camera clock, unconfirmed)');
  assert.equal(sig('hallstatt-apr-20250427-001'), 'Hallstatt · 47.5603° N, 13.6430° E · April 28, 2025 · 00:42');
  assert.equal(sig('hallstatt-apr-20250427-002'), 'Hallstatt · 47.5559° N, 13.6456° E · April 27–28, 2025');
});

test('a clock time appears only with a correction source (constructed copies of a real record)', () => {
  const base = clone(photo('hallstatt-feb-20250224-001'));
  const t = trip('hallstatt-feb');
  const gps = clone(base);
  gps.time.correction_source = 'gps-exif';
  assert.equal(signature(gps, t).time, '17:16');
  assert.equal(signature(gps, t).date, 'February 24, 2025');
  const anchored = clone(base);
  anchored.time.correction_source = 'iphone-anchor';
  assert.equal(timeLabel(anchored.time), '≈ 17:16');
  const tripStart = clone(gps);
  tripStart.time.basis = 'trip-start';
  assert.equal(timeLabel(tripStart.time), null);
  assert.equal(signature(tripStart, t).date, 'February 24–25, 2025');
});

// The camera's own clock, marked (1f2406a7); April corrected (0f19eb31); "time unverified" only with no usable clock.
test('exposure: shutter, aperture, ISO, focal length, then the time, the camera clock marked, or "time unverified"', () => {
  assert.deepEqual(exposureParts(photo('hallstatt-feb-20250224-001')), ['1/125 s', 'f/7.1', 'ISO 5600', '32 mm', '17:16 camera clock']);
  assert.deepEqual(exposureParts(photo('hallstatt-apr-20250427-001')), ['30 s', 'f/1.4', 'ISO 4000', '30 mm', '00:42']);
  // the route screenshot: no EXIF exposure and no clock (basis trip-start)
  assert.deepEqual(exposureParts(photo('hallstatt-apr-20250427-002')), ['time unverified']);
});

// Since a9823718 the content set holds export-stamped frames with no camera in EXIF, so non-vacuity is checked
// over the set: every camera and lens name any record carries is kept off every photo's line.
test('the exposure line never carries a camera body or a lens, for every photo in the content set', () => {
  const names = (k) => [...new Set(content.photos.map((p) => p.exposure[k]).filter(Boolean).map(String))];
  const [cameras, lenses] = [names('camera'), names('lens')];
  assert.ok(cameras.some((c) => /D7500/.test(c)) && cameras.some((c) => /iPhone/.test(c)) && lenses.length > 0, 'cameras and lenses are on record, so this check is not vacuous');
  for (const p of content.photos) {
    const line = exposureParts(p).join(' · ');
    for (const name of [...cameras, ...lenses]) assert.ok(!line.includes(name), `${p.id}: ${line} names ${name}`);
    assert.doesNotMatch(line, /nikon|d7500|d7100|iphone/i);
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

// The night frame is pinned at the Salzbergbahn top station, verified (1df4fb9a); the February frame is the
// trip's centroid, area only. The expected offsets come from the two records.
test('map: the two visits project to their own points, to scale; the halo is the printed precision', () => {
  const [feb, apr] = [photo('hallstatt-feb-20250224-001'), photo('hallstatt-apr-20250427-001')];
  assert.deepEqual([feb.location.confidence, apr.location.confidence], ['area', 'verified']);
  const v = mapView([feb.location, apr.location], { radiusKm: 3 });
  const a = project(v, feb.location.lon, feb.location.lat);
  const b = project(v, apr.location.lon, apr.location.lat);
  // The view is 6 km across 1000 units, north up: a degree of longitude is 111.32 cos(lat) km, of latitude 110.574 km.
  const midLat = ((feb.location.lat + apr.location.lat) / 2) * (Math.PI / 180);
  const east = (apr.location.lon - feb.location.lon) * 111.32 * Math.cos(midLat);
  const north = (apr.location.lat - feb.location.lat) * 110.574;
  assert.ok(Math.abs(east) > 0.1, 'the two points are apart, so the check is not vacuous');
  assert.ok(Math.abs(b[0] - a[0] - (east * 1000) / 6) < 0.5, `${b[0] - a[0]} vs ${(east * 1000) / 6}`);
  assert.ok(Math.abs(a[1] - b[1] - (north * 1000) / 6) < 0.5, `${a[1] - b[1]} vs ${(north * 1000) / 6}`);
  assert.ok(Math.abs((a[0] + b[0]) / 2 - MAP_SIZE / 2) < 1e-9 && Math.abs((a[1] + b[1]) / 2 - MAP_SIZE / 2) < 1e-9);
  // Area to 0.01 degree: half a unit in the last place on both axes, about 0.67 km.
  const km = (haloRadius(v, feb.location) * 6) / 1000;
  assert.ok(km > 0.6 && km < 0.75, `${km}`);
  assert.equal(haloRadius(v, apr.location), 0);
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
  /** The Hallstatt page's photographs in its layout's order, and all its own fifteen (its _room.ts, the page's own data). */
  let pageOrder;
  let pagePhotos;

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
    const { PHOTO, hallstattRoom } = await server.ssrLoadModule('/src/pages/photography/hallstatt/_room.ts');
    pagePhotos = Object.values(PHOTO);
    pageOrder = hallstattRoom().layout.flatMap((sec) =>
      sec.items.flatMap((it) => (it.kind === 'photo' ? [it.id] : it.kind === 'row' ? it.cells.filter((c) => 'id' in c).map((c) => c.id) : [])),
    );
  });

  after(async () => {
    await server?.close();
  });

  const payloadOf = (html) => {
    const m = /<script type="application\/json" data-room-payload>([\s\S]*?)<\/script>/.exec(html);
    assert.ok(m, 'payload script present');
    return JSON.parse(m[1]);
  };
  // A photograph's figure: class "photo" with its size modifier ("photo photo--thumb", since 1f2406a7).
  const FIGURE = /<figure class="photo(?: [^"]*)?"[^>]*data-photo="([^"]+)"[\s\S]*?<\/figure>/g;
  const figures = (html) => [...html.matchAll(FIGURE)].map((m) => ({ id: m[1], html: m[0], from: m.index, to: m.index + m[0].length }));
  const sigText = (f) => /<p class="sig"[^>]*data-signature[^>]*>([\s\S]*?)<\/p>/.exec(f.html)?.[1].replace(/<[^>]+>/g, '');

  // The page keeps to its own photographs (b6dcd4fa), each once: the two-visits pair left this page in 1f2406a7.
  test('the Hallstatt page: every photo has its signature and exposure, the first loads eagerly, nothing names the camera', async () => {
    const html = await container.renderToString(Page);
    const figs = figures(html);
    assert.ok(pageOrder.length >= 4);
    assert.deepEqual(figs.map((f) => f.id).sort(), [...pageOrder].sort());
    for (const f of figs) {
      const text = sigText(f);
      assert.ok(text, `${f.id} has a signature line`);
      const p = photo(f.id);
      assert.ok(text.includes(p.place) && text.includes(formatCoords(p.location)), text);
      // A clock time only for a corrected capture, or marked as the camera's own.
      if (HHMM.test(text)) assert.ok(corrected(p.time) || text.includes(`(${CAMERA_CLOCK})`), `${f.id}: ${text}`);
      const exposure = /data-exposure[^>]*>([^<]*)</.exec(f.html);
      assert.ok(exposure, `${f.id} has an exposure line`);
      assert.equal(exposure[1], exposureParts(p).join(' · '), f.id);
      assert.match(f.html, /<img [^>]*width="\d+" height="\d+"/, 'intrinsic size, so no layout shift');
    }
    assert.ok(figs.some((f) => sigText(f).includes(CAMERA_CLOCK)) && figs.some((f) => corrected(photo(f.id).time)), 'both kinds of time are on the page');
    for (const bad of ['NIKON', 'D7500', 'D7100', '18.0-300.0', '30.0 mm f/1.4']) assert.ok(!html.includes(bad), bad);
    const imgs = [...html.matchAll(/<img [^>]*>/g)].map((m) => m[0]).filter((t) => !t.includes('data-viewer-img'));
    assert.match(imgs[0], /loading="eager"/);
    assert.match(imgs[0], /fetchpriority="high"/);
    assert.ok(imgs.slice(1).every((t) => /loading="lazy"/.test(t) && !/fetchpriority/.test(t)));
    assert.ok(!/loader|spinner|loading…|loading\.\.\./i.test(html.replace(/loading="(eager|lazy)"/g, '')), 'no loader');
  });

  test('the Hallstatt page: viewer controls, map attribution and a payload with no camera', async () => {
    const html = await container.renderToString(Page);
    for (const hook of ['data-viewer-prev', 'data-viewer-next', 'data-viewer-close', 'data-viewer-img']) assert.ok(html.includes(hook), hook);
    // The relief map draws the OpenStreetMap lake outline, credited in the colophon (4732a7ba moved the credits there).
    assert.match(html, /class="rmap__water"/);
    assert.match(html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' '), /Lake outline © OpenStreetMap contributors ?, Open Database License/);
    const payload = payloadOf(html);
    assert.deepEqual(payload.order, pageOrder);
    assert.equal(payload.ambient, 'palette-live');
    assert.ok(!JSON.stringify(payload).includes('camera"') && !JSON.stringify(payload).includes('NIKON'));
    // the scroll's photographs and the one only Story A shows (the setup), b6dcd4fa
    assert.deepEqual(payload.photos.map((p) => p.id).sort(), [...pagePhotos].sort());
    assert.ok(pageOrder.every((id) => pagePhotos.includes(id)));
    for (const p of payload.photos) {
      const rec = photo(p.id);
      assert.equal(p.note, locationNote(rec.location), p.id);
      assert.equal(p.halo > 0, rec.location.confidence !== 'verified', p.id);
      assert.equal(p.signature, signatureText(signature(rec, trip(rec.trip))), p.id);
    }
  });

  // The pair toggle is still the Room's (a room with no layout and a two-visits pair); no page uses one since the
  // Hallstatt page moved to its layout (1f2406a7), so it is rendered here from a constructed config.
  test('a two-visits pair is a toggle: the first visit shown and pressed, the second hidden and inert (constructed config)', async () => {
    const room = { ...HALLSTATT, pairs: [{ kind: 'two-visits', trips: ['hallstatt-feb', 'hallstatt-apr'] }] };
    const html = await container.renderToString(Room, { props: { room, photos: [photo('hallstatt-feb-20250224-001'), photo('hallstatt-apr-20250427-001')] } });
    assert.match(html, /<button type="button" data-pair-pick="0" aria-pressed="true"[^>]*>\s*February 2025\s*<\/button>/);
    assert.match(html, /<button type="button" data-pair-pick="1" aria-pressed="false"[^>]*>\s*April 2025\s*<\/button>/);
    const side = (k) => /<figure\b[^>]*>/g[Symbol.matchAll](html).find((m) => m[0].includes(`data-pair-item="${k}"`))?.[0] ?? '';
    assert.match(side(0), /data-shown="true"/);
    assert.doesNotMatch(side(0), /aria-hidden|\sinert\b/);
    for (const want of [/data-shown="false"/, /aria-hidden="true"/, /\sinert\b/]) assert.match(side(1), want);
  });

  test('the Hallstatt page: each signature\'s text is the plain signature, and only photo figures carry data-photo', async () => {
    const html = await container.renderToString(Page);
    const figs = figures(html);
    assert.ok(figs.length >= 4);
    for (const f of figs) {
      const p = photo(f.id);
      // What textContent, copy and paste see: no "13.64° Earea only".
      assert.equal(sigText(f), signatureText(signature(p, trip(p.trip))), f.id);
    }
    // [data-photo] means a photograph the visitor can hover, focus and open; the maps' dots use data-map-photo.
    // The one other element carrying it is the night frame's computed sky (Sky.astro, 8df9305c; behind the photo
    // since 1f2406a7): decorative, hidden from assistive tech, inside that same photograph's figure.
    const carriers = [...html.matchAll(/<([a-z]+)\b([^>]*)\sdata-photo="([^"]+)"[^>]*>/g)];
    const isFigure = (m) => m[1] === 'figure' && /class="photo(?: [^"]*)?"/.test(m[2]);
    assert.deepEqual(carriers.filter(isFigure).map((m) => m[3]), figs.map((f) => f.id));
    for (const m of carriers.filter((x) => !isFigure(x))) {
      assert.match(m[0], /\sdata-sky\b/, m[0].slice(0, 120));
      assert.match(m[0], /aria-hidden="true"/, m[0].slice(0, 120));
      assert.doesNotMatch(m[0], /tabindex|href=/);
      assert.ok(figs.some((f) => f.id === m[3] && f.from < m.index && m.index < f.to), `${m[3]}'s sky sits inside its own figure`);
    }
    // The rail's relief map has the one dot: the viewer has a map only in a room on the OpenStreetMap basemap (1f2406a7).
    const dots = [...html.matchAll(/<[a-z]+\b[^>]*\sdata-map-dot\b[^>]*>/g)].map((m) => m[0]);
    assert.equal(dots.length, 1, 'the rail map');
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
    assert.match(sig, /February 24, 2025/);
    assert.doesNotMatch(sig, /area only/);
  });
});
