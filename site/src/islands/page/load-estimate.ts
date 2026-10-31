// How long an island still has to load, as an estimate (flight28, October 28, 2026). Jack's rule for the intro flight
// (docs/ideation/2026-10-28-photography-rulings-and-devices.verbatim.md): start it only when, by the flight's end, the visitor can move freely and nothing is still loading.
// The page (intro.ts) starts the flight once remaining() is no more than the flight's length; the measuring tool
// (tools/page-checks/intro-load.mjs) replays recorded loads through the same function to see how often the flight
// would still end before the island is ready. Pure: no DOM, so Node runs it too.
//
// THE MODEL. An island is ready when its bytes have come and its build after the last of them has run. Its profile
// (measured: intro-load.mjs, cold loads at his window) gives the bytes it fetches from the arrival to its first frame
// (its own data, the shared textures, its code) and the build: ms from the last of those bytes to the island being up,
// cold (no GPU program cache) and warm (the same island again in this browser). At time t:
//   done      the bytes of the island's files finished by t (from the network or from the cache)
//   rate      bytes a second over the network so far (the island's files and the film, finished ones, over the time
//             since the arrival), or before any has finished the browser's own guess (navigator.connection.downlink)
//             or SLOW_GUESS
//   remaining (bytes - done + film still to come) / rate, plus the build if bytes are still coming, else what is left
//             of the build since the last byte; the warm build when most of what has come came from the cache; and
//             never less than what is left of the island's floor (its up time on an open link, cold or warm), since an
//             island's own work after its early files can outlast its last byte (the first model, bytes then build,
//             let the flight end before the island in 13 of 96 measured loads, all Australia's and Wyoming's).
// Coarse by design: a file counts only when it has finished (Resource Timing), so a large one lands at once.

export interface LoadProfile {
  /** bytes of the island's files from its arrival to its first frame, cold */
  bytes: number;
  /** ms from the last of them to the island up, cold and warm */
  build: number;
  buildWarm: number;
  /** ms from the arrival to the island up on an open link, cold and warm: the floor its own work sets, however fast
   *  its bytes come (Australia's 4.7 s, its cliff built in the browser; most of a warm load) */
  floor?: number;
  floorWarm?: number;
}

/** A finished resource, as Resource Timing gives it (ms since the page's time origin). */
export interface Fetched {
  name: string;
  startTime: number;
  responseEnd: number;
  /** body bytes, compressed as sent */
  encodedBodySize: number;
  /** bytes over the wire; 0 from the cache */
  transferSize: number;
}

/** Before any file has finished: a link this many bytes a second (20 Mbit/s), unless the browser says. */
const SLOW_GUESS = 2.5e6;

/** Whether a file is one of the island's (its data, the shared textures and sky, the page's code chunks). */
export function islandFile(name: string, id: string): boolean {
  return (name.includes(`/_islands/${id}/`) && !name.includes('/intro/') && !name.includes('/fallback/')) || name.includes('/_islands/_') || name.includes('/_astro/');
}

/**
 * The estimate at `now` (ms, the page's clock) for an arrival at `since`: `files` every resource finished so far,
 * `film` the intro film's bytes still to come (0 when it is all here), `downlink` the browser's guess in Mbit/s, if
 * any. Returns ms still to wait and how it was reached.
 */
export function remainingMs(p: LoadProfile, id: string, since: number, now: number, files: readonly Fetched[], film = 0, downlink?: number | null): { ms: number; done: number; rate: number; warm: boolean; lastByte: number | null } {
  let done = 0, net = 0, cached = 0, lastByte: number | null = null, lastNet = since;
  for (const f of files) {
    if (f.responseEnd < since || f.responseEnd > now) continue;
    const mine = islandFile(f.name, id);
    const bytes = f.encodedBodySize || f.transferSize;
    // (from the cache: nothing over the wire, or only a revalidation's headers)
    const fromCache = f.transferSize < bytes * 0.5;
    if (!fromCache) {
      net += f.transferSize;
      lastNet = Math.max(lastNet, f.responseEnd);
    }
    if (!mine) continue;
    done += bytes;
    if (fromCache) cached += bytes;
    lastByte = Math.max(lastByte ?? 0, f.responseEnd);
  }
  const span = (lastNet - since) / 1000;
  const rate = net > 0 && span > 0.05 ? net / span : downlink ? (downlink * 1e6) / 8 : SLOW_GUESS;
  const warm = done > 0 && cached > done * 0.5;
  const build = warm ? p.buildWarm : p.build;
  const left = Math.max(0, p.bytes - done);
  // the bytes still to come share the link with the film's
  const coming = left > p.bytes * 0.02 ? ((left + film) / rate) * 1000 : 0;
  const byBytes = coming > 0 ? coming + build : Math.max(0, build - (lastByte === null ? 0 : now - lastByte));
  const floor = (warm ? p.floorWarm : p.floor) ?? 0;
  const ms = Math.max(byBytes, floor - (now - since));
  return { ms, done, rate, warm, lastByte };
}
