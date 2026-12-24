// Tests for the computed sky (T7): src/atmosphere/sky/sky.ts, data.ts and Sky.astro.
// Run from site/ with `npm test` or `node --test scripts/sky.test.mjs`.
//
// The data is the real output of pipeline/sky.py in src/atmosphere/sky/generated/
// (HYG stars, the Gaia Milky Way grid, and the astrometry.net plate solve of the
// Hallstatt night frame) and the real content.json. Independent references:
// Meeus, Astronomical Algorithms, examples 12.a, 12.b, 13.b and 21.b; and
// astrometry.net's own wcs-rd2xy on the same solve.
//
// The real Hallstatt night frame carries Jack's confirmed clock (correction_source
// "manual", pipeline/config/clock-offsets.json), so it gets a sky; the gate's
// refusal of an uncorrected clock is tested on a copy PLANTED with "none". Tests of
// the renderer's geometry use a copy with a PLANTED corrected time; they test the
// renderer, never the clock.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  apply,
  checkSolve,
  decideSky,
  decodeStars,
  drawnOrientation,
  driftMatrix,
  frameCamera,
  gmstDeg,
  horizonMatrix,
  julianDate,
  precessionMatrix,
  projectDome,
  projectFrame,
  radecToVec,
  sampleGrid,
  transpose,
  unprojectFrame,
  vecToRadec,
  altAz,
} from '../src/atmosphere/sky/sky.ts';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const gen = resolve(siteRoot, 'src/atmosphere/sky/generated');
const PHOTO = 'hallstatt-apr-20250427-001';
const content = JSON.parse(readFileSync(resolve(siteRoot, '../content/photography/content.json'), 'utf8'));
const realPhoto = content.photos.find((p) => p.id === PHOTO);
const solve = JSON.parse(readFileSync(resolve(gen, `solves/${PHOTO}.json`), 'utf8'));
const starsFile = JSON.parse(readFileSync(resolve(gen, 'stars.json'), 'utf8'));
const sources = JSON.parse(readFileSync(resolve(gen, 'sources.json'), 'utf8'));

// PLANTED: the same record with a corrected clock. The instant is the camera's own
// reading; any instant would do, because the in-frame drawing does not depend on it.
const planted = (utc = realPhoto.time.corrected_utc, extra = {}) =>
  structuredClone({ ...realPhoto, time: { ...realPhoto.time, corrected_utc: utc, correction_source: 'manual' }, ...extra });
// PLANTED: the same record with its clock marked uncorrected.
const uncorrected = () => structuredClone({ ...realPhoto, time: { ...realPhoto.time, correction_source: 'none' } });

const hms = (h, m, s) => 15 * (h + m / 60 + s / 3600);
const dms = (d, m, s, sign = 1) => sign * (d + m / 60 + s / 3600);
const sep = (a, b) => (Math.acos(Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])) * 180) / Math.PI;

/** Least-squares similarity (rotation, scale, shift) from a to b; rotation in degrees. */
function similarity(a, b) {
  const n = a.length;
  const ma = a.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
  const mb = b.reduce((s, p) => [s[0] + p[0] / n, s[1] + p[1] / n], [0, 0]);
  let sxx = 0;
  let sxy = 0;
  for (let i = 0; i < n; i++) {
    const [ax, ay] = [a[i][0] - ma[0], a[i][1] - ma[1]];
    const [bx, by] = [b[i][0] - mb[0], b[i][1] - mb[1]];
    sxx += ax * bx + ay * by;
    sxy += ax * by - ay * bx;
  }
  return (Math.atan2(sxy, sxx) * 180) / Math.PI;
}

describe('astronomy against published examples', () => {
  test('sidereal time, Meeus 12.a and 12.b', () => {
    assert.ok(Math.abs(gmstDeg(julianDate(Date.UTC(1987, 3, 10))) - hms(13, 10, 46.3668)) < 2e-6);
    assert.ok(Math.abs(gmstDeg(julianDate(Date.UTC(1987, 3, 10, 19, 21, 0))) - hms(8, 34, 57.0896)) < 2e-6);
  });

  test('rigorous precession, Meeus 21.b (theta Persei)', () => {
    const jd = 2462088.69;
    const years = (jd - 2451545.0) / 365.25;
    const ra0 = hms(2, 44, 11.986) + (0.03425 * years * 15) / 3600;
    const dec0 = dms(49, 13, 42.48) - (0.0895 * years) / 3600;
    const [ra, dec] = vecToRadec(apply(precessionMatrix(jd), radecToVec(ra0, dec0)));
    assert.ok(Math.abs(ra - hms(2, 46, 11.331)) < 2e-5, String(ra));
    assert.ok(Math.abs(dec - dms(49, 20, 54.54)) < 2e-5, String(dec));
  });

  test('altitude and azimuth, Meeus 13.b (Venus from Washington)', () => {
    // horizonMatrix takes J2000 and precesses; give it the example's of-date position carried back.
    const jd = julianDate(Date.UTC(1987, 3, 10, 19, 21, 0));
    const ofDate = radecToVec(hms(23, 9, 16.641), dms(6, 43, 11.61, -1));
    const j2000 = apply(transpose(precessionMatrix(jd)), ofDate);
    const [alt, az] = altAz(apply(horizonMatrix(jd, dms(38, 55, 17), -dms(77, 3, 56)), j2000));
    // Meeus uses apparent sidereal time (nutation, -0.2366 s = -0.001 deg); this code uses mean.
    assert.ok(Math.abs(alt - 15.1249) < 0.003, String(alt));
    assert.ok(Math.abs(az - (68.0337 + 180)) < 0.003, String(az));
  });
});

describe('the gate: no corrected clock, no sky', () => {
  test("the real Hallstatt night frame carries Jack's corrected clock and gets the solved frame sky", () => {
    assert.equal(realPhoto.time.correction_source, 'manual');
    assert.equal(realPhoto.time.manual_confirmed_by, 'Jack');
    const d = decideSky(realPhoto, solve);
    assert.equal(d.render, true);
    assert.equal(d.plan.mode, 'frame');
    assert.equal(d.plan.utc, realPhoto.time.corrected_utc);
    assert.deepEqual(d.plan.wcs, solve.wcs);
  });

  test('planted negative: the same frame with correction_source none gets no sky', () => {
    const d = decideSky(uncorrected(), solve);
    assert.equal(d.render, false);
    assert.match(d.reason, /correction_source none/);
    assert.equal(decideSky(uncorrected(), solve, 'dome').render, false, 'not even the whole-sky dome');
    assert.equal(decideSky(uncorrected(), undefined, 'dome').render, false);
  });

  test('every photo in content.json is gated the same way today', () => {
    for (const p of content.photos) {
      const d = decideSky(p, p.id === PHOTO ? solve : undefined, 'dome');
      assert.equal(d.render, p.time.correction_source !== 'none', p.id);
    }
  });

  test('planted corrected clock: frame mode with the solve', () => {
    const d = decideSky(planted(), solve);
    assert.equal(d.render, true);
    assert.equal(d.plan.mode, 'frame');
    assert.equal(d.plan.utc, realPhoto.time.corrected_utc);
    assert.equal(d.plan.lat, realPhoto.location.lat);
    assert.deepEqual(d.plan.wcs, solve.wcs);
  });

  test('planted negatives: other file, other size, no solve, bad clock, no place', () => {
    assert.match(decideSky(planted(undefined, { sha256: 'f'.repeat(64) }), solve).reason, /different file/);
    assert.match(decideSky(planted(undefined, { width: 5000 }), solve).reason, /pixel size/);
    assert.match(decideSky(planted(), undefined).reason, /no plate solve/);
    assert.equal(decideSky(planted(), undefined, 'dome').plan.mode, 'dome');
    assert.match(decideSky(planted(), { ...solve, solved: false }).reason, /failed/);
    assert.match(decideSky(planted('2025-04-27T22:42:33'), solve).reason, /not an instant/);
    assert.match(decideSky(planted('yesterday'), solve).reason, /not an instant/);
    const noPlace = planted();
    noPlace.location = { ...noPlace.location, confidence: 'unknown' };
    assert.match(decideSky(noPlace, solve).reason, /location/);
    const missing = planted();
    delete missing.time.correction_source;
    assert.match(decideSky(missing, solve).reason, /correction_source missing/);
  });

  test('a malformed solve file fails loudly', () => {
    assert.throws(() => checkSolve(PHOTO, undefined), /no generated data/);
    assert.throws(() => checkSolve('someone-else', solve), /file is for/);
    assert.throws(() => checkSolve(PHOTO, { ...solve, claim: 'proves everything' }), /no-claim/);
    const flat = structuredClone(solve);
    flat.wcs.cd = [[0, 0], [0, 0]];
    assert.throws(() => checkSolve(PHOTO, flat), /singular/);
    assert.equal(checkSolve(PHOTO, solve), solve);
  });
});

describe('frame mode: the drawn field against the solve (planted clock)', () => {
  const plan = decideSky(planted(), solve).plan;
  const cam = frameCamera(plan.wcs);
  const rows = solve.matched_stars.rows;

  test('the WCS agrees with astrometry.net wcs-rd2xy inside the frame', () => {
    for (const [ra, dec, x, y] of [
      [310.357979, 45.280339, 2395.7963610525, 990.1229402045],
      [305.557091, 40.256679, 3178.1845041647, 1072.3671056649],
      [292.680351, 27.959681, 5315.9768157218, 882.6445828029],
      [340.0, 44.0, 315.1363027007, 2782.8096091289],
      [330.0, 55.0, 324.3596947639, 1091.0888128374],
    ]) {
      const [px, py] = projectFrame(cam, radecToVec(ra, dec));
      assert.ok(Math.hypot(px - x, py - y) < 1e-3, `${ra},${dec}: ${px},${py}`);
    }
  });

  test('at the capture instant the drawn stars sit on the photographed ones, rotation within 2 degrees', () => {
    const R = driftMatrix(plan, plan.jd0);
    const drawn = rows.map(([, , ra, dec]) => projectFrame(cam, apply(R, radecToVec(ra, dec))));
    const measured = rows.map(([x, y]) => [x, y]);
    const offs = drawn.map((p, i) => Math.hypot(p[0] - measured[i][0], p[1] - measured[i][1])).sort((a, b) => a - b);
    assert.ok(offs[offs.length >> 1] < 2, `median ${offs[offs.length >> 1]} px`);
    assert.ok(offs[offs.length - 1] < 4, `max ${offs[offs.length - 1]} px`);
    const rot = similarity(measured, drawn);
    assert.ok(Math.abs(rot) < 2, `rotation ${rot} deg`);
    assert.ok(Math.abs(rot) < 0.1, `rotation ${rot} deg (actual agreement)`);
    const orient = drawnOrientation(plan, plan.jd0);
    assert.ok(Math.abs(orient - solve.summary.orientation_deg) < 2, `drawn ${orient} vs solve ${solve.summary.orientation_deg}`);
  });

  test('planted negative: a field turned by 3 degrees is caught', () => {
    const t = (3 * Math.PI) / 180;
    const [[a, b], [c, d]] = plan.wcs.cd;
    const turned = { ...plan.wcs, cd: [[Math.cos(t) * a - Math.sin(t) * c, Math.cos(t) * b - Math.sin(t) * d], [Math.sin(t) * a + Math.cos(t) * c, Math.sin(t) * b + Math.cos(t) * d]] };
    const cam2 = frameCamera(turned);
    const drawn = rows.map(([, , ra, dec]) => projectFrame(cam2, radecToVec(ra, dec)));
    const rot = similarity(rows.map(([x, y]) => [x, y]), drawn);
    assert.ok(Math.abs(Math.abs(rot) - 3) < 0.3, `recovered ${rot}`);
    const orient = drawnOrientation({ ...plan, wcs: turned }, plan.jd0);
    assert.ok(Math.abs(orient - solve.summary.orientation_deg) > 2, 'the orientation check fails for it');
  });

  test('the in-frame drawing does not depend on which instant is planted', () => {
    for (const utc of ['2025-04-27T21:00:00Z', '2025-04-28T01:30:00Z', '2025-01-01T12:00:00Z']) {
      const p2 = decideSky(planted(utc), solve).plan;
      const R = driftMatrix(p2, p2.jd0);
      const [x, y] = projectFrame(cam, apply(R, radecToVec(rows[0][2], rows[0][3])));
      assert.ok(Math.hypot(x - rows[0][0], y - rows[0][1]) < 2, utc);
    }
  });

  test('drift: the sky turns about the pole of date at the sidereal rate', () => {
    const jd = plan.jd0 + 30 / 1440;
    const R = driftMatrix(plan, jd);
    const pole = apply(transpose(precessionMatrix(plan.jd0)), [0, 0, 1]);
    for (const [, , ra, dec] of rows.slice(0, 8)) {
      const s = radecToVec(ra, dec);
      const d0 = apply(driftMatrix(plan, plan.jd0), s);
      const d1 = apply(R, s);
      assert.ok(Math.abs(sep(d0, pole) - sep(d1, pole)) < 1e-6, 'distance to the pole kept');
      // angle turned about the pole: 30 minutes of sidereal rotation
      const perp = (v) => {
        const k = v[0] * pole[0] + v[1] * pole[1] + v[2] * pole[2];
        return [v[0] - k * pole[0], v[1] - k * pole[1], v[2] - k * pole[2]];
      };
      const [p0, p1] = [perp(d0), perp(d1)];
      const cos = (p0[0] * p1[0] + p0[1] * p1[1] + p0[2] * p1[2]) / (Math.hypot(...p0) * Math.hypot(...p1));
      const turned = (Math.acos(Math.min(1, cos)) * 180) / Math.PI;
      assert.ok(Math.abs(turned - 0.5 * 15 * 1.00273790935) < 0.01, `${turned} deg`);
    }
    const drawn = rows.map(([, , ra, dec]) => projectFrame(cam, apply(R, radecToVec(ra, dec))));
    const moved = drawn.map((p, i) => Math.hypot(p[0] - rows[i][0], p[1] - rows[i][1]));
    assert.ok(Math.min(...moved) > 100, 'half an hour later every star has moved in the frame');
  });

  test('pixels and directions round-trip, inside and beyond the frame', () => {
    // The solve's own forward (A, B) and inverse (AP, BP) SIP disagree by up to about 4 px in the
    // corners (astrometry.net fits the inverse separately); the round trip can be no better.
    const err = (x, y) => {
      const [px, py] = projectFrame(cam, unprojectFrame(cam, x, y));
      return Math.hypot(px - x, py - y);
    };
    assert.ok(err(2784.5, 1856.5) < 0.5);
    // In the frame the round trip is exactly astrometry.net's own (pipeline/sky.py Wcs, which
    // matches wcs-xy2rd and wcs-rd2xy): 2.523, 4.285, 1.433 and 1.070 px at the four corners.
    for (const [x, y, own] of [[1, 1, 2.523], [5568, 3712, 4.285], [1, 3712, 1.433], [5568, 1, 1.07]]) {
      assert.ok(Math.abs(err(x, y) - own) < 0.01, `${x},${y}: ${err(x, y)} px`);
    }
    // Beyond the photo the distortion is held at the edge, so directions still come back to within a few px.
    for (const [x, y] of [[-2000, 5000], [8000, -1500], [2784.5, -3000]]) {
      assert.ok(err(x, y) < 10, `${x},${y}: ${err(x, y)} px`);
    }
  });
});

describe('dome mode and data', () => {
  test('zenith at the centre, north up, east left, nothing below the horizon', () => {
    assert.deepEqual(projectDome([0, 0, 1]).map((v) => Math.abs(v)), [0, 0]);
    const north = projectDome([0, 1, 0]);
    assert.ok(Math.abs(north[0]) < 1e-9 && Math.abs(north[1] + 1) < 1e-9);
    const east = projectDome([1, 0, 0]);
    assert.ok(Math.abs(east[0] + 1) < 1e-9 && Math.abs(east[1]) < 1e-9);
    assert.equal(projectDome([0, 0.9, -0.1]), null);
  });

  test('stars.json decodes to the HYG subset, brightest first', () => {
    const stars = decodeStars(starsFile);
    assert.equal(stars.length, starsFile.count);
    assert.ok(stars.length > 10000);
    for (let i = 1; i < stars.length; i++) assert.ok(stars[i].mag >= stars[i - 1].mag);
    const [ra, dec] = vecToRadec(stars[0].v);
    assert.ok(Math.abs(ra - 101.2872) < 1e-3 && Math.abs(dec + 16.7161) < 1e-3 && stars[0].mag === -1.44, 'Sirius first');
    assert.throws(() => decodeStars({ ...starsFile, count: starsFile.count + 1 }), /malformed/);
  });

  test('grid sampling wraps in RA and is bilinear', () => {
    const w = 4;
    const h = 2;
    const vals = [0, 10, 20, 30, 40, 50, 60, 70];
    assert.equal(sampleGrid(vals, w, h, 90, 45, 45), 0);
    assert.equal(sampleGrid(vals, w, h, 90, 90, 45), 5);
    assert.equal(sampleGrid(vals, w, h, 90, 360 + 45, 45), 0);
    assert.equal(sampleGrid(vals, w, h, 90, 0, 45), 15, 'RA 0 sits between the last and first columns');
  });

  test('sources carry the licences and notices', () => {
    assert.ok(sources.attribution.some((a) => /HYG database v4\.4.*CC BY-SA 4\.0/.test(a)));
    assert.ok(sources.attribution.some((a) => /ESA\/Gaia\/DPAC, CC BY-SA 3\.0 IGO/.test(a)));
    assert.match(sources.plate_solving.licence, /GPL-2\.0/);
    assert.match(solve.claim, /does not date the frame/);
  });
});

describe('Sky.astro render', () => {
  let server;
  let container;
  let Component;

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
    Component = (await server.ssrLoadModule('/src/atmosphere/sky/Sky.astro')).default;
    container = await experimental_AstroContainer.create();
  });

  after(async () => {
    await server?.close();
  });

  const render = (props) => container.renderToString(Component, { props });

  test('planted negative: the frame with correction_source none renders nothing at all', async () => {
    const html = await render({ photo: uncorrected() });
    assert.doesNotMatch(html, /data-sky/);
    assert.doesNotMatch(html, /<canvas/);
    assert.doesNotMatch(await render({ photo: uncorrected(), mode: 'dome' }), /data-sky/);
  });

  test('the real photo (corrected clock) renders its frame sky', async () => {
    const root = /<div[^>]*data-sky[^>]*>/.exec(await render({ photo: realPhoto }))?.[0];
    assert.ok(root, 'rendered');
    assert.match(root, /data-mode="frame"/);
    assert.match(root, new RegExp(`data-photo="${PHOTO}"`));
  });

  test('planted corrected clock: a decorative canvas with the plan and the data URLs', async () => {
    const html = await render({ photo: planted(), extent: 1.5, drift: 20 });
    const root = /<div[^>]*data-sky[^>]*>/.exec(html)?.[0];
    assert.ok(root, 'rendered');
    assert.match(root, /aria-hidden="true"/);
    assert.match(root, /data-mode="frame"/);
    assert.match(root, /data-extent="1.5"/);
    assert.match(root, /data-drift="20"/);
    assert.match(root, /data-stars="[^"]*stars[^"]*\.json/);
    assert.match(root, /data-milkyway="[^"]*milkyway[^"]*\.png/);
    const plan = JSON.parse(/data-plan="([^"]*)"/.exec(root)[1].replaceAll('&quot;', '"'));
    assert.equal(plan.photo, PHOTO);
    assert.equal(plan.utc, realPhoto.time.corrected_utc);
    assert.deepEqual(plan.wcs.crval, solve.wcs.crval);
    assert.match(html, /<canvas class="sky__canvas/);
  });

  test('planted negative: a corrected photo whose file differs from the solve renders nothing', async () => {
    assert.doesNotMatch(await render({ photo: planted(undefined, { sha256: '0'.repeat(64) }) }), /data-sky/);
  });
});

describe('motion', () => {
  const client = readFileSync(resolve(siteRoot, 'src/atmosphere/sky/sky-client.ts'), 'utf8');
  test('reduced motion holds the capture instant', () => {
    assert.match(client, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
    assert.match(client, /reduce\.matches \? 0 :/);
  });
  test('a failed load leaves the canvas empty; no stand-in sky', () => {
    assert.match(client, /No stand-in sky/);
    assert.doesNotMatch(client, /Math\.random/);
  });
});
