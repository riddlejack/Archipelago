// Tests for the basin relief (T8): src/atmosphere/relief/relief.ts and Relief.astro.
// Run from site/ with `npm test` or `node --test scripts/relief.test.mjs`.
//
// The data is the real output of pipeline/terrain.py in
// src/atmosphere/relief/generated/ (Copernicus GLO-30 hillshade, the Salzbergbahn
// line from OpenStreetMap, its profile). The negative tests use damaged copies of
// that data in memory, and a region that has no generated data at all. The render
// tests compile the real .astro file through Astro's own Vite pipeline and its
// container renderer, as the stack scrubber's tests do.
import { after, before, describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { ReliefDataError, TOLERANCE_M, checkRelief, linePath, profileView } from '../src/atmosphere/relief/relief.ts';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '..');
const genDir = resolve(siteRoot, 'src/atmosphere/relief/generated');
const real = JSON.parse(readFileSync(resolve(genDir, 'hallstatt.json'), 'utf8'));
const files = new Set(readdirSync(genDir));
const copy = () => structuredClone(real);

describe('generated Hallstatt data', () => {
  test('passes the site gate and says what it is', () => {
    const d = checkRelief('hallstatt', real, files);
    assert.equal(d.line.name, 'Salzbergbahn');
    assert.equal(d.line.osm_way, 3012119);
    assert.match(d.line.claim, /not a GPS track/);
    assert.deepEqual(d.hillshade.images.map((i) => i.width), [1600, 800]);
    assert.ok(d.dem.max_m - d.dem.min_m > 1000, 'a basin, not a plain');
    const [valley, top] = d.line.stations;
    const pts = d.profile.points;
    assert.ok(Math.abs(pts[0][1] - valley.ele_dem_m) <= TOLERANCE_M);
    assert.ok(Math.abs(pts[pts.length - 1][1] - top.ele_dem_m) <= TOLERANCE_M);
    for (const c of [...d.checks.endpoints, ...d.checks.reference]) assert.ok(c.pass && Math.abs(c.diff_m) <= 20, c.role);
    const climb = d.ledger.find((e) => e.id === 'climb-metres');
    assert.equal(climb.source, 'dem');
    assert.equal(climb.unit, 'm');
    assert.equal(climb.value, 5 * Math.round((top.ele_dem_m - valley.ele_dem_m) / 5));
    assert.ok(d.attribution.some((a) => a.includes('produced using Copernicus WorldDEM-30')));
    assert.ok(d.attribution.some((a) => a.includes('OpenStreetMap contributors')));
  });

  test('profile view is at true scale', () => {
    const v = profileView(real.profile, 12);
    const zs = real.profile.points.map((p) => p[1]);
    assert.equal(v.width, real.profile.horizontal_m);
    assert.ok(Math.abs(v.height - (Math.max(...zs) - Math.min(...zs) + 24)) < 1e-9);
    assert.equal(v.viewBox, `0 0 ${v.width.toFixed(1)} ${v.height.toFixed(1)}`);
    assert.equal(v.line.split(' L').length, real.profile.points.length);
    assert.match(v.line, /^M0\.0 /);
    assert.ok(v.area.endsWith('Z'));
  });

  test('line path visits every point', () => {
    const d = linePath(real.line.xy);
    assert.equal(d.split(' L').length, real.line.xy.length);
    assert.ok(d.startsWith(`M${real.line.xy[0][0].toFixed(1)} ${real.line.xy[0][1].toFixed(1)}`));
  });
});

describe('planted negatives: no stand-in relief', () => {
  const refuses = (region, data, re, fileSet = files) =>
    assert.throws(() => checkRelief(region, data, fileSet), (e) => e instanceof ReliefDataError && re.test(e.message));

  test('a region with no generated data fails', () => refuses('tetons', undefined, /no generated data/));
  test('a flat DEM fails', () => {
    const d = copy();
    d.dem.max_m = d.dem.min_m;
    refuses('hallstatt', d, /flat/);
  });
  test('a missing hillshade file fails', () => {
    const fewer = new Set([...files].filter((f) => !f.endsWith('-800.webp')));
    refuses('hallstatt', real, /hillshade-800\.webp is missing/, fewer);
  });
  test('a failed elevation check fails', () => {
    const d = copy();
    d.checks.reference[1].pass = false;
    d.checks.reference[1].diff_m = 31;
    refuses('hallstatt', d, /check for top did not pass/);
  });
  test('a line without its checks fails', () => {
    const d = copy();
    d.checks = {};
    refuses('hallstatt', d, /without its endpoint and reference checks/);
  });
  test('a profile endpoint far from its station fails', () => {
    const d = copy();
    d.profile.points[d.profile.points.length - 1][1] += 25;
    refuses('hallstatt', d, /profile endpoints disagree/);
  });
  test('a line point off the image fails', () => {
    const d = copy();
    d.line.xy[0] = [-5, 10];
    refuses('hallstatt', d, /off the image/);
  });
  test('a ledger entry without a source fails', () => {
    const d = copy();
    d.ledger[0].source = '';
    refuses('hallstatt', d, /has no source/);
  });
});

describe('Relief.astro render', () => {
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
    Component = (await server.ssrLoadModule('/src/atmosphere/relief/Relief.astro')).default;
    container = await experimental_AstroContainer.create();
  });

  after(async () => {
    await server?.close();
  });

  const render = (props) => container.renderToString(Component, { props });

  test('hallstatt: hillshade, the OSM line drawn uphill, true-scale profile, sources', async () => {
    const html = await render({ region: 'hallstatt' });
    assert.match(html, /<figure class="relief[^"]*" data-relief="hallstatt" data-rise="330\.4"/);
    const img = /<img class="relief__shade[^"]*"[^>]*>/.exec(html)[0];
    assert.match(img, /srcset="[^"]*hallstatt\.hillshade-800[^"]* 800w, [^"]*hallstatt\.hillshade-1600[^"]* 1600w"/);
    assert.match(img, /width="1600" height="1055"/);
    assert.match(img, /alt="Shaded relief of the Hallstatt basin, with the Salzbergbahn funicular line"/);
    const line = /<path class="relief__line[^"]*" data-draw d="([^"]+)" pathLength="1"/.exec(html);
    assert.ok(line, 'the funicular line is in the markup, drawn by default');
    assert.equal(line[1], linePath(real.line.xy));
    assert.match(html, /<svg class="relief__overlay[^"]*" viewBox="0 0 1600 1055"/);
    const prof = profileView(real.profile);
    assert.ok(html.includes(`viewBox="${prof.viewBox}"`), 'profile viewBox in metres');
    assert.ok(html.includes(`d="${prof.line}"`), 'profile line');
    assert.match(html, /aria-label="Elevation profile of the Salzbergbahn funicular: 513 m at the valley station to 843 m at the top station over 466 m horizontally, drawn at true scale\."/);
    for (const [dt, dd] of [['Valley station', '513 m'], ['Top station', '843 m'], ['Horizontal', '466 m'], ['Rise', '330 m']]) {
      assert.match(html, new RegExp(`<dt[^>]*>${dt}</dt><dd[^>]*>${dd}</dd>`), dt);
    }
    assert.match(html, /track as mapped in OpenStreetMap, not a GPS track/);
    assert.match(html, /Relief and elevations produced using Copernicus WorldDEM-30 © DLR e\.V\. 2010-2014/);
    assert.match(html, /Salzbergbahn line <a href="https:\/\/www\.openstreetmap\.org\/copyright"[^>]*>© OpenStreetMap contributors<\/a>, Open Database License 1\.0 \(ODbL\)/);
    const credit = /<small class="relief__credit[^"]*" data-relief-attribution[^>]*>([\s\S]*?)<\/small>/.exec(html)[1];
    assert.equal(credit.match(/<a /g).length, 1, 'one link, on the OSM notice');
    assert.equal(credit.replace(/<[^>]+>/g, ''), `${real.attribution.join('. ')}.`, 'the credit text is unchanged');
  });

  test('profile can be left out', async () => {
    const html = await render({ region: 'hallstatt', profile: false });
    assert.doesNotMatch(html, /relief__profile/);
    assert.match(html, /relief__line/);
  });

  test('planted negative: a region without real data fails the render, and so the build', async () => {
    await assert.rejects(render({ region: 'tetons' }), (e) => /relief "tetons": no generated data/.test(String(e?.message)));
  });
});

describe('motion', () => {
  const src = readFileSync(resolve(siteRoot, 'src/atmosphere/relief/Relief.astro'), 'utf8');
  const css = /<style>([\s\S]*?)<\/style>/.exec(src)[1].replace(/\s+/g, ' ');
  const script = /<script>([\s\S]*?)<\/script>/.exec(src)[1];

  test('drawn is the default state; only an armed figure hides the line', () => {
    assert.match(css, /\.relief \[data-draw\] \{ stroke-dasharray: 1 1; stroke-dashoffset: 0; \}/);
    assert.match(css, /\.relief\[data-armed\] \[data-draw\] \{ stroke-dashoffset: 1; \}/);
  });
  test('reduced motion: end state, no transition, and the script never arms', () => {
    assert.match(
      css,
      /@media \(prefers-reduced-motion: reduce\) \{ \.relief \[data-draw\], \.relief\[data-armed\] \[data-draw\] \{ stroke-dashoffset: 0; transition: none; \} \}/,
    );
    assert.match(script, /matchMedia\('\(prefers-reduced-motion: reduce\)'\)/);
    assert.match(script, /if \(!reduce\.matches && 'IntersectionObserver' in window\)/);
  });
});
