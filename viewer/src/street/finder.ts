// The worker that finds a photo's street (index.ts asks it). It keeps its two networks until it is let go.
import * as ort from 'onnxruntime-web';
import { sightOf, type Known as KnownSights, type RawCamera } from '../sight/find';
import { agree, alike, facing, pointsOf, same, spotsOf, tilesIn, type Find, type Known, type Place, type Points } from './sums';

export interface Look { data: Float32Array; w: number; h: number }
export interface Ask { print: Look; points: Look; places: Place[]; /** the folder of the index, whole address */ from: string; machine: string; /** the folder of the sights: asks for the photo's very camera, anywhere on Earth */ sights?: string; /** the photo's true width and height, the longer 640: `points` is stretched a little to sides that 32 divides */ size: [number, number] }
export interface Credit { page: string; author: string; license: string }
export interface Raw { lat: number; lon: number; spread: number; weight: number; points: number; bearing?: number; credit: Credit[] }
export type Word = { spots: Raw[]; took: Record<string, number>; bytes: number } | { camera: RawCamera | null; /** the site has no sights, or not the two networks that look for them: nothing was looked for */ lacks?: true; took: Record<string, number>; bytes: number } | { error: string };

type Row = [page: string, author: string, license: string, bearing?: number, focal?: number, wide?: number];
/** Finds whose points are compared: more find no more. */
const LOOK = 12;
let bytes = 0;
class Absent extends Error {}
// (some hosts answer with their front page where a file is missing)
const got = async (at: string): Promise<Response> => { const r = await fetch(at); if (r.status === 404 || r.headers.get('content-type')?.startsWith('text/html')) throw new Absent(`${at}: 404`); if (!r.ok) throw new Error(`${at}: ${r.status}`); return r; };
const file = async (at: string): Promise<ArrayBuffer> => { const b = await (await got(at)).arrayBuffer(); bytes += b.byteLength; return b; };
const nets = new Map<string, Promise<ort.InferenceSession>>();
const net = (at: string): Promise<ort.InferenceSession> => {
  const had = nets.get(at) ?? file(at).then((b) => ort.InferenceSession.create(new Uint8Array(b), { executionProviders: ['wasm'] }));
  nets.set(at, had); had.catch(() => nets.delete(at));
  return had;
};
const run = async (s: ort.InferenceSession, l: Look): Promise<Float32Array[]> => {
  const input = new ort.Tensor('float32', l.data, [1, 3, l.h, l.w]), out = await s.run({ photo: input });
  return s.outputNames.map((n) => Float32Array.from(out[n].data as Float32Array));
};

const machinery = (machine: string): void => { ort.env.wasm.wasmPaths = { wasm: machine }; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error'; }; // (more threads would start this very file again, and wait for ever)
const kept = new Map<string, Promise<ArrayBuffer>>();
const once = (at: string): Promise<ArrayBuffer> => { const had = kept.get(at) ?? file(at); kept.set(at, had); had.catch(() => kept.delete(at)); return had; };
async function camera({ print, points, from, machine, sights, size: [w, h] }: Ask): Promise<Word> {
  const t0 = performance.now(), took: Record<string, number> = {}, since = (what: string): void => { took[what] = Math.round(performance.now() - t0); };
  bytes = 0; machinery(machine);
  const known = once(`${sights}sight.json`);
  await known; // (where there are none, nothing else is asked for)
  const prints = once(`${sights}prints.bin`), eye = net(`${from}print.onnx`), hand = net(`${from}points.onnx`);
  for (const p of [prints, eye, hand]) p.catch(() => undefined);
  const [one] = await run(await eye, print);
  since('print');
  const c = await sightOf(JSON.parse(new TextDecoder().decode(await known)) as KnownSights, await prints, one, async () => {
    const [xy, score, looks] = await run(await hand, points);
    since('points');
    return { points: { n: score.reduce((s, v) => s + (v > 0.01 ? 1 : 0), 0), xy: xy.map((v, i) => (v * (i & 1 ? h : w)) / (i & 1 ? points.h : points.w)), looks }, w, h };
  }, (name) => file(sights + name));
  since('done');
  return { camera: c, took, bytes };
}

async function find({ print, points, places, from, machine }: Ask): Promise<Word> {
  const t0 = performance.now(), took: Record<string, number> = {}, since = (what: string): void => { took[what] = Math.round(performance.now() - t0); };
  bytes = 0;
  const known = (await (await got(`${from}street.json`)).json()) as Known, tiles = tilesIn(known, places);
  since('known');
  if (!tiles.length) return { spots: [], took, bytes };
  machinery(machine);
  const files = Promise.all(tiles.map((t) => file(`${from}t/${t}.bin`))), eye = net(`${from}print.onnx`), hand = net(`${from}points.onnx`);
  hand.catch(() => undefined); files.catch(() => undefined);
  const [one] = await run(await eye, print);
  since('print');
  const all = (await files).flatMap((f, i) => alike(known, tiles[i], f, one, places)).sort((a, b) => b.alike - a.alike).slice(0, LOOK);
  if (!all.length) return { spots: [], took, bytes };
  const names = all.map((f) => `${f.tile}-${Math.floor(f.row / known.together)}`), theirs = new Map([...new Set(names)].map((n) => [n, file(`${from}p/${n}.bin`)]));
  for (const f of theirs.values()) f.catch(() => undefined);
  const [xy, score, looks] = await run(await hand, points), n = score.reduce((s, v) => s + (v > 0.01 ? 1 : 0), 0), mine: Points = { n, xy, looks, wide: points.w };
  since('points');
  const agreed: number[] = [], shared: { b: Points; pairs: Uint16Array }[] = [];
  for (const [i, f] of all.entries()) { const b = pointsOf(known, await theirs.get(names[i])!, f.row); const pairs = agree(mine, b, same(mine, b, known.looks)); agreed.push(pairs.length / 2); shared.push({ b, pairs }); }
  since('compared');
  const best = spotsOf(all, agreed).slice(0, 3), whose = new Map(await Promise.all([...new Set(best.flatMap((s) => s.members.slice(0, 3).map((i) => all[i].tile)))].map(async (t) => [t, JSON.parse(new TextDecoder().decode(await file(`${from}t/${t}.json`))) as Row[]] as const)));
  since('done');
  const credit = (f: Find): Credit => { const [page, author, license] = whose.get(f.tile)![f.row]; return { page, author, license }; };
  // the photo of the spot that shares most with this one and whose own direction is known
  const bearing = (s: { members: number[] }): { bearing?: number } => {
    for (const i of s.members.slice(0, 3)) {
      const [, , , theirs, focal, wide] = whose.get(all[i].tile)![all[i].row];
      if (theirs === undefined || agreed[i] < 16) continue;
      const f = facing(mine, { ...shared[i].b, wide }, shared[i].pairs, theirs, focal!);
      if (f.loose < 4) return { bearing: f.bearing };
    }
    return {};
  };
  return { spots: best.map((s) => ({ ...bearing(s), lat: s.lat, lon: s.lon, spread: s.spread, weight: s.weight, points: agreed[s.members[0]], credit: s.members.slice(0, 3).map((i) => credit(all[i])) })), took, bytes };
}
self.onmessage = ({ data }: MessageEvent<Ask>) => { void (data.sights ? camera(data).catch((e): Word => { if (e instanceof Absent) return { camera: null, lacks: true, took: {}, bytes }; throw e; }) : find(data)).catch((e) => ({ error: String(e) })).then((w) => (self as unknown as Worker).postMessage(w satisfies Word)); };
