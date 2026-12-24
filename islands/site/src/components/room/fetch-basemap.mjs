#!/usr/bin/env node
// Writes a room's basemap: the outline of one OpenStreetMap water body plus named
// places, simplified for a small locator map. Run by hand when a room needs a map;
// the output is committed next to the room's page with its provenance inside.
//
//   node src/components/room/fetch-basemap.mjs --relation 21485 \
//     --place Hallstatt --bbox 47.50,13.58,47.66,13.74 \
//     --out src/pages/photography/hallstatt/_basemap.json
//
// Data: OpenStreetMap contributors, ODbL 1.0, through the public Overpass API.
// The output records the query, the OSM snapshot time and the simplification
// tolerance, so the file can be regenerated and checked. Nothing is invented:
// if the relation has no closed outer ring, or a place is not found, it exits 1.
import { writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const OVERPASS = 'https://overpass-api.de/api/interpreter';
const UA = 'jackriddle-photography-site-build/0.1 (local build script)';

function args(argv) {
  const out = { place: [], simplify: 8 };
  for (let i = 2; i < argv.length; i++) {
    const k = argv[i];
    const v = argv[i + 1];
    if (k === '--relation') out.relation = Number(v);
    else if (k === '--place') out.place.push(v);
    else if (k === '--bbox') out.bbox = v.split(',').map(Number);
    else if (k === '--out') out.out = v;
    else if (k === '--simplify') out.simplify = Number(v);
    else throw new Error(`unknown argument ${k}`);
    i++;
  }
  if (!Number.isInteger(out.relation)) throw new Error('--relation <OSM relation id> is required');
  if (!out.out) throw new Error('--out <file> is required');
  if (out.place.length && !(out.bbox?.length === 4 && out.bbox.every(Number.isFinite))) {
    throw new Error('--place needs --bbox south,west,north,east');
  }
  return out;
}

/** Metres per degree at latitude `lat` (local equirectangular). */
function metres(lat) {
  return { x: 111320 * Math.cos((lat * Math.PI) / 180), y: 110574 };
}

/** Douglas-Peucker on [lon, lat] points, tolerance in metres. Keeps both ends. */
export function simplify(points, tolM, lat0) {
  if (points.length <= 3) return points;
  const k = metres(lat0);
  const xy = points.map(([lon, lat]) => [lon * k.x, lat * k.y]);
  const keep = new Uint8Array(points.length);
  keep[0] = keep[points.length - 1] = 1;
  const stack = [[0, points.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    const [ax, ay] = xy[a];
    const [bx, by] = xy[b];
    const dx = bx - ax;
    const dy = by - ay;
    const len = Math.hypot(dx, dy);
    let best = -1;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const [px, py] = xy[i];
      const d = len === 0 ? Math.hypot(px - ax, py - ay) : Math.abs(dy * px - dx * py + bx * ay - by * ax) / len;
      if (d > best) {
        best = d;
        at = i;
      }
    }
    if (best > tolM) {
      keep[at] = 1;
      stack.push([a, at], [at, b]);
    }
  }
  return points.filter((_, i) => keep[i]);
}

/** Join member ways into closed rings by shared end nodes. */
export function rings(ways) {
  const pending = ways.map((w) => [...w]);
  const done = [];
  while (pending.length) {
    let ring = pending.shift();
    let grown = true;
    while (ring[0] !== ring[ring.length - 1] && grown) {
      grown = false;
      for (let i = 0; i < pending.length; i++) {
        const w = pending[i];
        const end = ring[ring.length - 1];
        if (w[0] === end) ring = ring.concat(w.slice(1));
        else if (w[w.length - 1] === end) ring = ring.concat([...w].reverse().slice(1));
        else continue;
        pending.splice(i, 1);
        grown = true;
        break;
      }
    }
    if (ring[0] !== ring[ring.length - 1]) throw new Error('a ring does not close; refusing to draw an open shoreline');
    done.push(ring);
  }
  return done;
}

async function overpass(query) {
  // The public server answers 429/504 under load; three tries, then give up loudly.
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(OVERPASS, {
      method: 'POST',
      headers: { 'User-Agent': UA, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ data: query }),
    });
    if (res.ok) return res.json();
    if (attempt >= 3 || ![429, 502, 503, 504].includes(res.status)) throw new Error(`Overpass HTTP ${res.status}`);
    console.error(`fetch-basemap: Overpass HTTP ${res.status}, retrying in ${attempt * 10} s`);
    await new Promise((r) => setTimeout(r, attempt * 10000));
  }
}

const round = (x) => Math.round(x * 1e5) / 1e5;

async function main() {
  const a = args(process.argv);
  const query = `[out:json][timeout:60];relation(${a.relation});out body;>;out skel qt;`;
  const d = await overpass(query);
  const rel = d.elements.find((e) => e.type === 'relation' && e.id === a.relation);
  if (!rel) throw new Error(`relation ${a.relation} not returned`);
  const nodes = new Map(d.elements.filter((e) => e.type === 'node').map((n) => [n.id, [n.lon, n.lat]]));
  const ways = new Map(d.elements.filter((e) => e.type === 'way').map((w) => [w.id, w.nodes]));
  const byRole = { outer: [], inner: [] };
  for (const m of rel.members) {
    if (m.type !== 'way') continue;
    const role = m.role === 'inner' ? 'inner' : 'outer';
    const w = ways.get(m.ref);
    if (!w) throw new Error(`way ${m.ref} missing from the response`);
    byRole[role].push(w);
  }
  if (!byRole.outer.length) throw new Error('no outer ring');
  const lats = [...nodes.values()].map((p) => p[1]);
  const lat0 = (Math.min(...lats) + Math.max(...lats)) / 2;
  const toCoords = (ring) =>
    simplify(
      ring.map((id) => {
        const p = nodes.get(id);
        if (!p) throw new Error(`node ${id} missing`);
        return p;
      }),
      a.simplify,
      lat0,
    ).map(([lon, lat]) => [round(lon), round(lat)]);
  const outer = rings(byRole.outer).map(toCoords);
  const inner = byRole.inner.length ? rings(byRole.inner).map(toCoords) : [];

  const places = [];
  let placeQuery = null;
  if (a.place.length) {
    const [s, w, n, e] = a.bbox;
    const names = a.place.map((p) => `node["place"]["name"="${p.replace(/"/g, '')}"](${s},${w},${n},${e});`).join('');
    placeQuery = `[out:json][timeout:60];(${names});out body;`;
    const pd = await overpass(placeQuery);
    for (const name of a.place) {
      const hit = pd.elements.find((el) => el.type === 'node' && el.tags?.name === name);
      if (!hit) throw new Error(`place ${name} not found in the bbox`);
      places.push({ name, kind: hit.tags.place, lon: round(hit.lon), lat: round(hit.lat), osm: `node/${hit.id}` });
    }
  }

  const doc = {
    source: {
      provider: 'OpenStreetMap',
      attribution: '© OpenStreetMap contributors',
      licence: 'ODbL 1.0',
      licence_url: 'https://www.openstreetmap.org/copyright',
      via: OVERPASS,
      osm_base: d.osm3s?.timestamp_osm_base ?? null,
      queries: placeQuery ? [query, placeQuery] : [query],
      simplify_m: a.simplify,
      generated_by: 'site/src/components/room/fetch-basemap.mjs',
    },
    water: [{ name: rel.tags?.name ?? null, osm: `relation/${rel.id}`, outer, inner }],
    places,
  };
  // One [lon, lat] pair per line keeps the file diffable.
  const text = JSON.stringify(doc, null, 1).replace(/\[\s+(-?[\d.]+),\s+(-?[\d.]+)\s+\]/g, '[$1, $2]');
  writeFileSync(a.out, text + '\n');
  const pts = outer.concat(inner).reduce((n, r) => n + r.length, 0);
  console.log(`basemap: ${doc.water[0].name} ${outer.length} outer, ${inner.length} inner ring(s), ${pts} points; places: ${places.map((p) => p.name).join(', ') || 'none'}; osm_base ${doc.source.osm_base}`);
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((e) => {
    console.error(`fetch-basemap: ${e.message}`);
    process.exit(1);
  });
}
