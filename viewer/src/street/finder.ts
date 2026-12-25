// The worker that finds a photo's street (index.ts asks it). It keeps its two networks until it is let go.
import * as ort from 'onnxruntime-web';
import { agree, alike, pointsOf, same, spotsOf, tilesIn, type Find, type Known, type Place, type Points } from './sums';

export interface Look { data: Float32Array; w: number; h: number }
export interface Ask { print: Look; points: Look; places: Place[]; /** the folder of the index, whole address */ from: string; machine: string }
export interface Credit { page: string; author: string; license: string }
export interface Raw { lat: number; lon: number; spread: number; weight: number; points: number; credit: Credit[] }
export type Word = { spots: Raw[]; took: Record<string, number>; bytes: number } | { error: string };

/** Finds whose points are compared: more find no more. */
const LOOK = 12;
let bytes = 0;
const got = async (at: string): Promise<Response> => { const r = await fetch(at); if (!r.ok) throw new Error(`${at}: ${r.status}`); return r; };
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

async function find({ print, points, places, from, machine }: Ask): Promise<Word> {
  const t0 = performance.now(), took: Record<string, number> = {}, since = (what: string): void => { took[what] = Math.round(performance.now() - t0); };
  bytes = 0;
  const known = (await (await got(`${from}street.json`)).json()) as Known, tiles = tilesIn(known, places);
  since('known');
  if (!tiles.length) return { spots: [], took, bytes };
  ort.env.wasm.wasmPaths = { wasm: machine }; ort.env.wasm.numThreads = 1; ort.env.logLevel = 'error'; // (more threads would start this very file again, and wait for ever)
  const files = Promise.all(tiles.map((t) => file(`${from}t/${t}.bin`))), eye = net(`${from}print.onnx`), hand = net(`${from}points.onnx`);
  hand.catch(() => undefined); files.catch(() => undefined);
  const [one] = await run(await eye, print);
  since('print');
  const all = (await files).flatMap((f, i) => alike(known, tiles[i], f, one, places)).sort((a, b) => b.alike - a.alike).slice(0, LOOK);
  if (!all.length) return { spots: [], took, bytes };
  const names = all.map((f) => `${f.tile}-${Math.floor(f.row / known.together)}`), theirs = new Map([...new Set(names)].map((n) => [n, file(`${from}p/${n}.bin`)]));
  for (const f of theirs.values()) f.catch(() => undefined);
  const [xy, score, looks] = await run(await hand, points), n = score.reduce((s, v) => s + (v > 0.01 ? 1 : 0), 0), mine: Points = { n, xy, looks };
  since('points');
  const agreed: number[] = [];
  for (const [i, f] of all.entries()) { const b = pointsOf(known, await theirs.get(names[i])!, f.row); agreed.push(agree(mine, b, same(mine, b, known.looks))); }
  since('compared');
  const best = spotsOf(all, agreed).slice(0, 3), whose = new Map(await Promise.all([...new Set(best.flatMap((s) => s.members.slice(0, 3).map((i) => all[i].tile)))].map(async (t) => [t, JSON.parse(new TextDecoder().decode(await file(`${from}t/${t}.json`))) as [string, string, string][]] as const)));
  since('done');
  const credit = (f: Find): Credit => { const [page, author, license] = whose.get(f.tile)![f.row]; return { page, author, license }; };
  return { spots: best.map((s) => ({ lat: s.lat, lon: s.lon, spread: s.spread, weight: s.weight, points: agreed[s.members[0]], credit: s.members.slice(0, 3).map((i) => credit(all[i])) })), took, bytes };
}
self.onmessage = ({ data }: MessageEvent<Ask>) => { void find(data).catch((e) => ({ error: String(e) })).then((w) => (self as unknown as Worker).postMessage(w satisfies Word)); };
