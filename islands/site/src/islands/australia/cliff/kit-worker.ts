// The kit's worker (round seven, r7-kit-walls): lays the scanned rock off the main thread (cliff/kit-lay.ts) and builds
// its chunks' geometry at any level on request (cliff/kit.ts is the manual). Messages:
//   in  { type: 'init', base, meta, buf, params, cam, far }   the face's file as measured (unsunk), the laying's switches,
//        the camera's position and the far level's distance: lays every run, builds the far level of every chunk and the
//        coarse level of those within `far` of the camera, and answers { type: 'laid', ... }
//   in  { type: 'level', id, level }                          one chunk at one level: answers { type: 'level', ... }
// Every array goes back transferred. (r7 download) The library comes from ../kit-lib.ts: the coarse level before the
// laying, the fine level fetched once the laying is sent (`fineNow`, the lab's `?kitdl=0`: before it, as round six);
// a fine level asked for before it is in waits for it here, and the messages are answered in the order they came.
import { loadKitLib } from '../kit-lib';
import { lay, type ChunkArrays, type FaceMetaLite, type FarMeta, type KitMeta, type Laid, type LayParams } from './kit-lay';

let laid: Laid | null = null;
let fine: (() => Promise<void>) | null = null;

const gunzip = async (r: Response): Promise<Uint8Array> => new Uint8Array(await new Response(r.body!.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer());
const transfers = (a: ChunkArrays | null): ArrayBuffer[] => (a ? [a.pos.buffer, a.nor.buffer, a.uv.buffer, a.at.buffer, a.index.buffer] as ArrayBuffer[] : []);
const dist = (b: number[], c: number[]): number => Math.hypot(Math.max(b[0] - c[0], 0, c[0] - b[3]), Math.max(b[1] - c[1], 0, c[1] - b[4]), Math.max(b[2] - c[2], 0, c[2] - b[5]));

let queue: Promise<void> = Promise.resolve();
self.onmessage = (e: MessageEvent): void => {
  queue = queue.then(() => handle(e));
};

const handle = async (e: MessageEvent): Promise<void> => {
  const m = e.data;
  try {
    if (m.type === 'init') {
      const t0 = performance.now();
      const base: string = m.base;
      const [lib, far, farBytes] = await Promise.all([
        loadKitLib<KitMeta>(base, m.fineNow === true),
        m.params.mode === 'stretch' ? null : fetch(`${base}/far.json`).then((r) => r.json() as Promise<FarMeta>),
        m.params.mode === 'stretch' ? null : fetch(`${base}/far.bin`).then(gunzip),
      ]);
      const t1 = performance.now();
      const { kit, bytes } = lib;
      fine = lib.fine;
      laid = lay(m.meta as FaceMetaLite, m.buf as ArrayBuffer, kit, bytes, far, farBytes, m.params as LayParams);
      const t2 = performance.now();
      // the far level everywhere (the stretch: the coarse level, as round six), then the coarse level near the camera
      const top = m.params.mode === 'stretch' ? 1 : 2;
      const out: { id: number; run: number; s0: number; levels: (ChunkArrays | null)[] }[] = [];
      const xfer: ArrayBuffer[] = [];
      for (const c of laid.chunks) {
        const a = laid.build(c.pieces, top);
        const levels: (ChunkArrays | null)[] = [null, null, null];
        levels[top] = a;
        xfer.push(...transfers(a));
        out.push({ id: c.id, run: c.run, s0: c.s0, levels });
      }
      const t3 = performance.now();
      if (top === 2) {
        for (const c of out) {
          const a = c.levels[2];
          if (!a || dist(a.box, m.cam) > m.far) continue;
          c.levels[1] = laid.build(laid.chunks[c.id].pieces, 1);
          xfer.push(...transfers(c.levels[1]));
        }
      }
      const t4 = performance.now();
      (self as unknown as Worker).postMessage({ type: 'laid', chunks: out, pieces: laid.pieces.length, runs: laid.runs, handed: laid.handed, ms: { fetch: t1 - t0, decode: lib.ms.decode, lay: t2 - t1, far: t3 - t2, coarse: t4 - t3 } }, xfer);
      // the fine level's file, now that what the reveal waits for is sent
      void fine().catch((err) => (self as unknown as Worker).postMessage({ type: 'error', message: String((err as Error)?.stack ?? err) }));
    } else if (m.type === 'level') {
      if (m.level === 0 && fine) await fine();
      const t0 = performance.now();
      const a = laid ? laid.build(laid.chunks[m.id].pieces, m.level) : null;
      (self as unknown as Worker).postMessage({ type: 'level', id: m.id, level: m.level, arrays: a, ms: performance.now() - t0 }, transfers(a));
    }
  } catch (err) {
    (self as unknown as Worker).postMessage({ type: 'error', message: String((err as Error)?.stack ?? err) });
  }
};
