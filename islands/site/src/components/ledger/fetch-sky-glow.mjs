#!/usr/bin/env node
// Writes a story's light-pollution line: the artificial night sky brightness of the
// atlas cell that holds the climb's two ends, read from the World Atlas of
// Artificial Night Sky Brightness (Falchi et al. 2016, 2015 data release). Run by
// hand from site/; the output is committed next to the story with its provenance.
//
//   node src/components/ledger/fetch-sky-glow.mjs            # write, or report "unchanged"
//   node src/components/ledger/fetch-sky-glow.mjs --check    # re-read and compare, write nothing
//
// Options: --region <relief region> (default hallstatt; the two points are that
// region's funicular stations from src/atmosphere/relief/generated/<region>.json),
// --story <story id> (default hallstatt-night), --out <file>.
//
// Data: GFZ Data Services, doi:10.5880/GFZ.1.4.2016.001, licence CC BY-NC 4.0.
// The atlas is one 3 GB GeoTIFF inside a 684 MB zip. Nothing is downloaded to
// disk: GDAL reads the zip over HTTP (/vsizip//vsicurl/), and the script reads the
// zip's central directory with one range request to record the member's CRC-32,
// which fingerprints the exact 3 GB file the value came from. Needs GDAL
// (gdalinfo, gdallocationinfo) on PATH. Exits 1 on any missing or no-data value;
// it never writes a guessed number.
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { inflateRawSync } from 'node:zlib';

const here = dirname(fileURLToPath(import.meta.url));
const siteRoot = resolve(here, '../../..');
const repoRoot = resolve(siteRoot, '..');

export const ATLAS = {
  name: 'New World Atlas of Artificial Night Sky Brightness',
  release: '2015 data (VIIRS Day/Night Band, six months of 2014), dataset version 1.1',
  // Falchi et al. 2016, "Satellite data": May, June and September to December 2014.
  data_year: 2014,
  doi: '10.5880/GFZ.1.4.2016.001',
  doi_url: 'https://doi.org/10.5880/GFZ.1.4.2016.001',
  paper_doi: '10.1126/sciadv.1600377',
  paper_url: 'https://doi.org/10.1126/sciadv.1600377',
  url: 'https://datapub.gfz.de/download/10.5880.GFZ.1.4.2016.001/World_Atlas_2015.zip',
  member: 'World_Atlas_2015.tif',
  licence: 'Creative Commons Attribution-NonCommercial 4.0 International (CC BY-NC 4.0)',
  licence_short: 'CC BY-NC 4.0',
  licence_url: 'https://creativecommons.org/licenses/by-nc/4.0/',
  citations: [
    'Falchi, Fabio; Cinzano, Pierantonio; Duriscoe, Dan; Kyba, Christopher C. M.; Elvidge, Christopher D.; Baugh, Kimberly; Portnov, Boris; Rybnikova, Nataliya A.; Furgoni, Riccardo (2016): Supplement to: The New World Atlas of Artificial Night Sky Brightness. GFZ Data Services. https://doi.org/10.5880/GFZ.1.4.2016.001',
    'Falchi F, Cinzano P, Duriscoe D, Kyba CC, Elvidge CD, Baugh K, Portnov BA, Rybnikova NA, Furgoni R. The new world atlas of artificial night sky brightness. Science Advances. 2016;2(6):e1600377. https://doi.org/10.1126/sciadv.1600377',
  ],
  units: 'mcd/m2, artificial zenith sky brightness only (natural sky brightness not included)',
};

// Falchi et al. 2016, "Results": 22.0 mag/arcsec2 in V, taken as 174 µcd/m2, is the
// natural background the atlas's levels are ratios of (Table 1).
export const NATURAL_MCD_M2 = 0.174;

// Table 1 of the paper: twofold levels of the ratio artificial / natural.
export const LEVELS = [0.01, 0.02, 0.04, 0.08, 0.16, 0.32, 0.64, 1.28, 2.56, 5.12, 10.24, 20.48, 40.96];

const UA = 'photography-site-build/0.1 (story ledger; build-time read of open data)';

function args(argv) {
  const out = { region: 'hallstatt', story: 'hallstatt-night', check: false };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    if (k === '--check') { out.check = true; continue; }
    const v = argv[++i];
    if (v === undefined) throw new Error(`${k} needs a value`);
    if (k === '--region') out.region = v;
    else if (k === '--story') out.story = v;
    else if (k === '--out') out.out = resolve(v);
    else throw new Error(`unknown argument ${k}`);
  }
  out.out ??= resolve(repoRoot, `content/photography/stories/data/${out.story}.sky-glow.json`);
  return out;
}

async function head(url) {
  const r = await fetch(url, { method: 'HEAD', headers: { 'User-Agent': UA } });
  if (!r.ok) throw new Error(`HEAD ${url}: HTTP ${r.status}`);
  return {
    bytes: Number(r.headers.get('content-length')),
    etag: r.headers.get('etag'),
    last_modified: r.headers.get('last-modified'),
  };
}

/** The zip member's entry from the central directory, read with one range request. */
async function zipMember(url, size, name) {
  const tail = 65557 + 1024;
  const start = Math.max(0, size - tail);
  const r = await fetch(url, { headers: { 'User-Agent': UA, Range: `bytes=${start}-${size - 1}` } });
  if (r.status !== 206) throw new Error(`range request on ${url}: HTTP ${r.status}`);
  const b = Buffer.from(await r.arrayBuffer());
  const eocd = b.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
  if (eocd < 0) throw new Error('zip end-of-central-directory record not found');
  const entries = b.readUInt16LE(eocd + 10);
  const cdOffset = b.readUInt32LE(eocd + 16);
  let p = cdOffset - start;
  if (p < 0) throw new Error('central directory is outside the fetched tail');
  const found = [];
  for (let i = 0; i < entries; i++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error('bad central directory entry');
    const method = b.readUInt16LE(p + 10);
    const crc = b.readUInt32LE(p + 16);
    const csize = b.readUInt32LE(p + 20);
    const usize = b.readUInt32LE(p + 24);
    const nlen = b.readUInt16LE(p + 28);
    const elen = b.readUInt16LE(p + 30);
    const clen = b.readUInt16LE(p + 32);
    const lho = b.readUInt32LE(p + 42);
    const fname = b.subarray(p + 46, p + 46 + nlen).toString('utf8');
    found.push({ name: fname, method, crc32: crc.toString(16).padStart(8, '0'), compressed_bytes: csize, bytes: usize, local_header_offset: lho });
    p += 46 + nlen + elen + clen;
  }
  const m = found.find((e) => e.name === name);
  if (!m) throw new Error(`zip has no member ${name} (has ${found.map((e) => e.name).join(', ')})`);
  return { member: m, members: found };
}

/** The README inside the zip (small, deflated), for the record of its terms. */
async function zipReadme(url, members) {
  const e = members.find((x) => x.name === 'README.txt');
  if (!e) return null;
  const r = await fetch(url, { headers: { 'User-Agent': UA, Range: `bytes=${e.local_header_offset}-${e.local_header_offset + 30 + 1024 + e.compressed_bytes}` } });
  const b = Buffer.from(await r.arrayBuffer());
  const n = b.readUInt16LE(26);
  const x = b.readUInt16LE(28);
  const data = b.subarray(30 + n + x, 30 + n + x + e.compressed_bytes);
  return e.method === 8 ? inflateRawSync(data).toString('latin1') : data.toString('latin1');
}

function gdal(cmd, argv, input) {
  // stderr is inherited, never silenced.
  return execFileSync(cmd, argv, {
    input,
    encoding: 'utf8',
    stdio: ['pipe', 'pipe', 'inherit'],
    env: { ...process.env, GDAL_HTTP_USERAGENT: UA, CPL_VSIL_CURL_CHUNK_SIZE: '4194304' },
    maxBuffer: 64 * 1024 * 1024,
  });
}

/** Ratio level from Table 1: [low, high) of artificial / natural. */
export function level(ratio) {
  let low = 0;
  for (const t of LEVELS) {
    if (ratio < t) return [low, t];
    low = t;
  }
  return [low, null];
}

async function main() {
  const o = args(process.argv);
  const reliefFile = resolve(siteRoot, `src/atmosphere/relief/generated/${o.region}.json`);
  if (!existsSync(reliefFile)) throw new Error(`no relief data for ${o.region} (${reliefFile}); T8's pipeline stage writes it`);
  const relief = JSON.parse(readFileSync(reliefFile, 'utf8'));
  const stations = relief.line?.stations ?? [];
  if (stations.length !== 2) throw new Error(`relief ${o.region} has no pair of stations`);

  const version = gdal('gdalinfo', ['--version']).trim();
  const h = await head(ATLAS.url);
  const { member, members } = await zipMember(ATLAS.url, h.bytes, ATLAS.member);
  const readme = await zipReadme(ATLAS.url, members);
  const path = `/vsizip//vsicurl/${ATLAS.url}/${ATLAS.member}`;
  const info = JSON.parse(gdal('gdalinfo', ['-json', '-nomd', path]));
  const [x0, dx, , y0, , dy] = info.geoTransform;
  const [W, H] = info.size;
  const nodata = info.bands?.[0]?.noDataValue;

  const cell = (lon, lat) => ({ col: Math.floor((lon - x0) / dx), row: Math.floor((lat - y0) / dy) });
  const points = stations.map((s) => ({
    role: s.role,
    name: s.name,
    osm_node: s.osm_node,
    lon: s.lon,
    lat: s.lat,
    ...cell(s.lon, s.lat),
  }));
  // Every pixel of the 3 x 3 neighbourhood of each point's cell, in one GDAL call.
  const pixels = [];
  for (const p of points) for (let r = -1; r <= 1; r++) for (let c = -1; c <= 1; c++) pixels.push([p.col + c, p.row + r]);
  for (const [c, r] of pixels) if (c < 0 || r < 0 || c >= W || r >= H) throw new Error(`pixel ${c},${r} is outside the atlas`);
  const out = gdal('gdallocationinfo', ['-valonly', path], pixels.map(([c, r]) => `${c} ${r}`).join('\n') + '\n')
    .trim()
    .split('\n')
    .map(Number);
  if (out.length !== pixels.length) throw new Error(`gdallocationinfo returned ${out.length} values for ${pixels.length} pixels`);
  const bad = out.findIndex((v) => !Number.isFinite(v) || v === nodata || v < 0);
  if (bad >= 0) throw new Error(`no data at pixel ${pixels[bad].join(',')} (${out[bad]}); refusing to write a guessed value`);
  const at = new Map(pixels.map((px, i) => [px.join(','), out[i]]));
  for (const p of points) {
    p.value_mcd_m2 = at.get(`${p.col},${p.row}`);
    const win = [];
    for (let r = -1; r <= 1; r++) win.push([-1, 0, 1].map((c) => at.get(`${p.col + c},${p.row + r}`)));
    p.neighbourhood_mcd_m2 = win;
  }
  const same = points.every((p) => p.col === points[0].col && p.row === points[0].row);
  if (!same) throw new Error('the two stations fall in different atlas cells; the story line assumes one cell and needs rewording');
  const value = points[0].value_mcd_m2;
  const ratio = value / NATURAL_MCD_M2;
  const [lvlLo, lvlHi] = level(ratio);
  const { col, row } = points[0];
  const bounds = {
    west: x0 + col * dx,
    east: x0 + (col + 1) * dx,
    north: y0 + row * dy,
    south: y0 + (row + 1) * dy,
  };

  const doc = {
    $comment: 'Written by site/src/components/ledger/fetch-sky-glow.mjs; do not edit by hand. Re-run with --check to compare against the atlas.',
    story: o.story,
    region: o.region,
    dataset: {
      ...ATLAS,
      zip_bytes: h.bytes,
      zip_etag: h.etag,
      zip_last_modified: h.last_modified,
      member_bytes: member.bytes,
      member_crc32: member.crc32,
      grid: { width: W, height: H, origin_lon: x0, origin_lat: y0, pixel_deg: [dx, dy], nodata },
      zip_readme: readme ? readme.replace(/\r\n/g, '\n').trim() : null,
      licence_note:
        'The landing page and DataCite record give CC BY-NC 4.0 (version history: licence changed to CC BY-NC 4.0 on 13 November 2019, after the embargo). The README inside the zip predates that change and says further distribution and commercial use are prohibited. The site shows one derived value with attribution, non-commercially, and does not redistribute the data.',
    },
    tool: `${version}; gdallocationinfo over /vsizip//vsicurl/ (nothing saved to disk)`,
    cell: { col, row, bounds, same_cell_for: points.map((p) => p.role) },
    points,
    natural_mcd_m2: NATURAL_MCD_M2,
    natural_basis: 'Falchi et al. 2016: 22.0 mag/arcsec2 (V band), taken as 174 µcd/m2, the natural background their levels are ratios of',
    caveats: [
      'Modelled, not measured: VIIRS radiance from 2014 propagated through a standard clear atmosphere; calibrated to about 1 a.m. local time.',
      'Zenith only; it says nothing of the glare of nearby street lamps, which is what the story describes.',
      'The model includes Earth curvature but not screening by mountains, which matters in a steep basin such as Hallstatt.',
      'One 30-arcsecond cell (about 0.9 by 0.6 km here) holds both ends of the funicular, so the atlas cannot tell the lakeshore from the top station.',
    ],
    ledger: [
      {
        id: 'sky-glow',
        label: 'Artificial sky glow',
        value: Math.round(value * 1000),
        unit: 'µcd/m²',
        source: 'light-pollution-atlas',
        estimated: false,
        exact_mcd_m2: value,
        ratio_to_natural: Math.round(ratio * 1000) / 1000,
        percent_above_natural: Math.round(ratio * 100),
        level: { ratio_from: lvlLo, ratio_to: lvlHi },
        data_year: ATLAS.data_year,
        basis: `artificial zenith sky brightness of the atlas cell holding both funicular stations, modelled from ${ATLAS.data_year} satellite data`,
      },
    ],
  };

  const prior = existsSync(o.out) ? JSON.parse(readFileSync(o.out, 'utf8')) : null;
  const strip = (d) => JSON.stringify({ ...d, fetched_at: undefined });
  if (o.check) {
    if (!prior) throw new Error(`--check: ${o.out} does not exist`);
    if (strip(prior) !== strip(doc)) {
      process.stderr.write(`--check: ${o.out} differs from the atlas as read now\n`);
      process.exitCode = 1;
      return;
    }
    console.log(`check: ${o.out} matches the atlas (cell ${col},${row}; ${value} mcd/m2; member CRC-32 ${member.crc32})`);
    return;
  }
  if (prior && strip(prior) === strip(doc)) {
    console.log(`unchanged: ${o.out} (cell ${col},${row}; ${value} mcd/m2)`);
    return;
  }
  doc.fetched_at = new Date().toISOString().replace(/\.\d+Z$/, 'Z');
  mkdirSync(dirname(o.out), { recursive: true });
  writeFileSync(o.out, JSON.stringify(doc, null, 2) + '\n');
  console.log(`wrote ${o.out}: cell ${col},${row}; ${value} mcd/m2 = ${Math.round(value * 1000)} µcd/m2, ${Math.round(ratio * 100)}% of the natural 174 µcd/m2`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  main().catch((e) => {
    process.stderr.write(`error: ${e.message}\n`);
    process.exit(1);
  });
}
