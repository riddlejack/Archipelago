// ?diag=1 on the islands page: a few lines of small text in the window's top right that a screenshot can read, for
// a stranger's machine (a phone, a work laptop) where there are no DevTools:
//   the system and browser, and whether WebGPU could run here (webgpu yes, no adapter, or no api), whatever the island took
//   the backend in use (webgpu or webgl2) and the adapter's description where the browser gives it
//   the device pixel ratio, the window in CSS px and the canvas's drawing buffer
//   the governor's tier (governor.ts), the antialias in force and the rate lock (stride 2: every second frame)
//   the time to the island being up: from the page's start for the first, from the choice for a switch
//   the animation frames' interval, median and worst of the last 2 s (the main thread's frames, not the GPU's)
//   the last error: an uncaught error, an unhandled rejection or a console.error (a failed mount is logged there)
//   the governor's report (governor.ts THE REPORT, islands-engine-r7's lines): the start tier and why, from the
//   adapter, pixels, cores and memory; the tier now and the floor's sheds; the last three tiers held with their frames'
//   median/p95 ms (and the GPU's, timed under ?diag); the last change
// A "Copy readings" button under the lines copies all of it as one line of JSON, for a visitor to paste back to us
// (a static host keeps no log).
// ?stats=1 (November 5) shows the same and the intro film's lines (filmLines): what Jack's other laptop plays and drops.
// ?diag=post shows the same and also sends it as JSON every 2 s to /__diag?<json> on the page's own server, where a
// static server's log keeps the request line: how a check reads a phone simulator that has no DevTools.
// Loaded only when asked (page.ts imports it on ?diag), so the page without it fetches and runs none of this.
import type { IslandHandle, IslandInfo } from '../types';

interface Win {
  __intro?: { state(): FilmState | null };
  __island?: { handle: IslandHandle | null; info(): IslandInfo | null; n?: number };
  __islandsPage?: { state(): { wanted: string; awake: string | null; mounted: boolean; up: boolean; failed?: unknown } };
}

/** The intro film's state (intro.ts state()): the lines ?stats=1 adds. */
interface FilmState {
  id: string;
  phase: string;
  film: { file: string; w: number; h: number; fps: number; bytes: number } | null;
  codec: string | null;
  rung: number;
  steps: number;
  paced: number;
  ladder: string[];
  caps: ({ smooth: boolean; powerEfficient: boolean } | null)[];
  quality: { totalVideoFrames: number; droppedVideoFrames: number } | null;
  failed: boolean;
  slow: boolean;
  skipped: boolean;
  playedMs: number | null;
  handedMs: number | null;
}

/** ?stats=1 (November 5, speed): the intro film's lines. The film taken (its codec, size, rate and bytes), its rung on
 *  the ladder (0: the film for this window; intro-pace.ts), what the browser says of decoding it (mediaCapabilities:
 *  "hw" a hardware decoder, "smooth" Chrome's record of this size playing without drops here), its frames shown and
 *  dropped so far, any steps down, and what became of it. */
function filmLines(f: FilmState | null): string[] {
  if (!f) return ['film: none on this island (or ?intro=0, reduced motion, a phone)'];
  if (!f.film) return [`film: none fits this window${f.failed ? ' (failed)' : ''}`];
  const k = f.caps[f.rung];
  const q = f.quality;
  const name = f.film.file.replace(/^intro-|\.mp4$/g, '');
  return [
    `film ${name} · ${f.codec ?? '?'} ${f.film.w}x${f.film.h}@${f.film.fps} · ${(f.film.bytes / 1e6).toFixed(1)} MB · rung ${f.rung}/${Math.max(0, f.ladder.length - 1)}`,
    `decode ${k ? `${k.powerEfficient ? 'hw' : 'NOT hw'} · ${k.smooth ? 'smooth' : 'NOT smooth'}` : 'unknown'} · dropped ${q ? `${q.droppedVideoFrames}/${q.totalVideoFrames}` : '-'}${f.steps ? ` · stepped down ${f.steps}` : ''}${f.paced ? ` · lighter for the link ${f.paced}` : ''}`,
    `film ${f.phase}${f.slow ? ' · given up (slow link)' : f.failed ? ' · not played' : ''}${f.skipped ? ' · skipped' : ''}${f.playedMs !== null ? ` · played at ${(f.playedMs / 1000).toFixed(1)} s` : ''}${f.handedMs !== null ? ` · live at ${(f.handedMs / 1000).toFixed(1)} s` : ''}`,
  ];
}

/** WebGPU's adapter info (the DOM types here have no WebGPU). */
type AdapterInfo = { vendor?: string; architecture?: string; device?: string; description?: string };

const r1 = (x: number): number => Math.round(x * 10) / 10;

/** The system and browser in a few words, from the user agent (for reading a screenshot, not for any decision). */
function system(): string {
  const ua = navigator.userAgent;
  const os = [/iPhone OS [\d_]+/, /CPU OS [\d_]+/, /Android [\d.]+/, /Mac OS X [\d_]+/, /Windows NT [\d.]+/, /CrOS/, /Linux/].map((re) => re.exec(ua)?.[0]).find(Boolean) ?? '?';
  const br = /(EdgA?|CriOS|FxiOS|Firefox|SamsungBrowser|Chrome)\/(\d+)/.exec(ua) ?? /Version\/([\d.]+).*Safari/.exec(ua);
  const name = br ? (br.length > 2 ? `${br[1]} ${br[2]}` : `Safari ${br[1]}`) : '?';
  return `${os.replace(/_/g, '.')} · ${name}${/Mobile/.test(ua) ? ' mobile' : ''}`;
}

/** The adapter's description: WebGL's renderer string (unmasked where the browser allows), or WebGPU's adapter info. */
async function adapterOf(h: IslandHandle): Promise<string> {
  try {
    // a canvas with a WebGL2 context returns that same context; a WebGPU canvas returns null
    const gl = h.ctx.renderer.domElement.getContext('webgl2');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    }
    // three's WebGPU backend holds the device (not in three's types)
    const dev = (h.ctx.renderer as unknown as { backend?: { device?: { adapterInfo?: AdapterInfo } } }).backend?.device;
    const i = dev?.adapterInfo ?? (await gpuAdapter())?.info;
    return i ? [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ') : '';
  } catch (e) {
    return `(${String(e).slice(0, 40)})`;
  }
}

/** A WebGPU adapter of the browser's own, or null: whether WebGPU could run here, whichever backend the island took. */
async function gpuAdapter(): Promise<{ info?: AdapterInfo } | null> {
  const gpu = (navigator as unknown as { gpu?: { requestAdapter(o?: object): Promise<{ info?: AdapterInfo } | null> } }).gpu;
  return gpu ? gpu.requestAdapter({ powerPreference: 'high-performance' }) : null;
}

export function startDiag(): void {
  const w = window as unknown as Win;
  const post = new URLSearchParams(location.search).get('diag') === 'post';
  const stats = new URLSearchParams(location.search).has('stats');
  // the film's last state, kept: intro.ts's state() is null once the page has moved on from it
  let film: FilmState | null = null;
  const el = document.createElement('pre');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText =
    'position:fixed;top:0;right:0;z-index:2147483647;margin:0;padding:4px 6px;max-width:62vw;white-space:pre-wrap;' +
    'word-break:break-all;font:10px/1.3 ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,0.72);pointer-events:none';
  document.body.appendChild(el);
  // one line of JSON with everything below, for "Copy readings"
  let readings = '';
  const copy = document.createElement('button');
  copy.type = 'button';
  copy.textContent = 'Copy readings';
  copy.style.cssText =
    'position:fixed;right:6px;z-index:2147483647;font:11px/1 ui-monospace,Menlo,monospace;color:#fff;' +
    'background:rgba(0,0,0,0.72);border:1px solid rgba(255,255,255,0.5);border-radius:3px;padding:5px 8px;cursor:pointer';
  document.body.appendChild(copy);
  copy.addEventListener('click', () => {
    const done = (ok: boolean): void => {
      copy.textContent = ok ? 'Copied' : 'Copy failed: select the lines';
      setTimeout(() => (copy.textContent = 'Copy readings'), 1500);
    };
    if (navigator.clipboard?.writeText) navigator.clipboard.writeText(readings).then(() => done(true), () => done(false));
    else {
      // no async clipboard (an http page that is not localhost): a selected textarea and the old copy command
      const ta = document.createElement('textarea');
      ta.value = readings;
      document.body.appendChild(ta);
      ta.select();
      let ok = false;
      try {
        ok = document.execCommand('copy');
      } catch {
        ok = false;
      }
      ta.remove();
      done(ok);
    }
  });

  let err = '';
  const note = (s: string): void => {
    err = s.replace(/\s+/g, ' ').slice(0, 160);
  };
  window.addEventListener('error', (e) => note(`error: ${e.message || String(e.error)}`));
  window.addEventListener('unhandledrejection', (e) => note(`rejection: ${String((e.reason as Error)?.message ?? e.reason)}`));
  const ce = console.error.bind(console);
  console.error = (...a: unknown[]): void => {
    note(`console: ${a.map((x) => (x instanceof Error ? x.message : String(x))).join(' ')}`);
    ce(...a);
  };

  const sys = system();
  const gpuApi = 'gpu' in navigator;
  /** 'yes' with an adapter, 'no adapter' when the API is there and gives none, or the error */
  let webgpu = gpuApi ? '?' : 'no api';
  if (gpuApi) gpuAdapter().then((a) => (webgpu = a ? 'yes' : 'no adapter'), (e: unknown) => (webgpu = `error ${String(e).slice(0, 30)}`));
  let adapter = '';
  let adapterFor: IslandHandle | null = null;
  /** when the island now chosen was chosen (ms on the page's clock), and when it came up (null until then) */
  let chosenAt = 0;
  let chosen = '';
  let upAt: number | null = null;
  const ticks: number[] = [];
  /** this page load's own mark (two tabs posting to one server tell apart), and the window.__island objects seen */
  const tab = Math.random().toString(36).slice(2, 7);
  const seenWins = new WeakSet<object>();
  let wins = 0;

  const read = () => {
    const s = w.__islandsPage?.state();
    // the last handle seen, if window.__island has since lost it (seen in Safari on the simulator: the island up and
    // drawn, __island.handle null; reported as handleLost)
    const live = w.__island?.handle ?? null;
    const h = live ?? (s?.mounted ? adapterFor : null);
    let i: IslandInfo | null = null;
    try {
      i = h ? h.info() : null;
    } catch (e) {
      note(`info(): ${String((e as Error)?.message ?? e)}`);
    }
    const now = ticks.length ? ticks[ticks.length - 1] : performance.now();
    const iv: number[] = [];
    for (let k = 1; k < ticks.length; k++) if (ticks[k] >= now - 2000) iv.push(ticks[k] - ticks[k - 1]);
    iv.sort((a, b) => a - b);
    return {
      sys,
      gpuApi,
      webgpu,
      backend: i?.backend ?? (h ? 'island, no info' : null),
      handleLost: !live && !!adapterFor && !!s?.mounted,
      tab,
      mounts: w.__island?.n ?? null,
      wins,
      vis: document.visibilityState,
      adapter,
      dpr: devicePixelRatio,
      css: [innerWidth, innerHeight],
      buffer: i?.canvas ?? null,
      tier: i?.tier ?? null,
      aa: i?.antialias ?? null,
      lock: i ? `${i.rateLock}${i.stride > 1 ? ` /${i.stride}` : ''} @${Math.round(i.displayHz)}Hz` : null,
      island: s?.awake ?? s?.wanted ?? null,
      failed: !!s?.failed,
      upS: upAt === null ? null : r1((upAt - chosenAt) / 1000),
      rafMed: iv.length ? r1(iv[iv.length >> 1]) : null,
      rafWorst: iv.length ? r1(iv[iv.length - 1]) : null,
      err,
      t: r1(performance.now() / 1000),
    };
  };

  let shown = 0;
  const show = (): void => {
    const d = read();
    // the governor's report (islands-engine-r7, out-floor.HANDOFF.md "Lines for page/diag.ts")
    const lines: string[] = [];
    let json = '';
    const h = w.__island?.handle ?? null;
    try {
      const rep = h?.governor.report?.();
      const st = rep?.start;
      if (rep && st) {
        lines.push(`start t${st.tier} ${st.class} (${st.by}) · ${st.inputs.adapter.slice(0, 44) || 'no adapter string'} · ${(st.inputs.pixels / 1e6).toFixed(1)} MP · ${st.inputs.cores ?? '?'} cores ${st.inputs.memory ?? '?'} GB`);
        lines.push(`now t${rep.now.tier}${rep.now.postAA ? ' post-aa' : ''}${rep.now.boost > 0 ? ` x${rep.now.scale}` : ''} stride ${rep.now.stride} @${rep.now.displayHz}Hz · ${rep.now.policy} · floor ${rep.floor.at ? rep.floor.shed.join('+') || 'reached' : 'no'}${rep.floor.miss ? ' (miss)' : ''}`);
        for (const x of rep.held.slice(-3)) lines.push(`${x.state} ${(x.ms / 1000).toFixed(0)} s: ${x.median}/${x.p95} ms${x.gpu ? ` gpu ${x.gpu.median}/${x.gpu.p95}` : ''}`);
        const c = rep.changes.at(-1);
        if (c) lines.push(`last ${(c.at / 1000).toFixed(1)} s -> t${c.tier}: ${c.why.slice(0, 56)}`);
        json = JSON.stringify({ s: [st.tier, st.class, st.inputs.adapter, st.inputs.pixels, st.inputs.cores, st.inputs.memory], n: [rep.now.tier, rep.now.postAA, rep.now.stride, rep.floor.shed, rep.now.scale, rep.now.policy, rep.now.displayHz], h: rep.held.map((x) => [x.state, x.ms, x.median, x.p95, x.gpu?.median ?? null]), c: rep.changes.slice(-6).map((c) => [c.at, c.tier, +c.postAA, +!!c.floorLock, +!!c.floor, c.stats?.med ?? null, c.stats?.p95 ?? null]) });
      }
    } catch (e) {
      note(`report(): ${String((e as Error)?.message ?? e)}`);
    }
    if (stats) {
      try {
        film = w.__intro?.state() ?? (film && film.id === d.island ? film : null);
      } catch (e) {
        note(`intro: ${String((e as Error)?.message ?? e)}`);
      }
    }
    readings = `{"page":${JSON.stringify(d)},"governor":${json || 'null'}${stats ? `,"film":${JSON.stringify(film)}` : ''}}`;
    el.textContent = [
      `${d.sys} · webgpu ${d.webgpu}`,
      `${d.backend ?? 'no island'}${d.handleLost ? ' (__island.handle lost)' : ''}${d.adapter ? ` · ${d.adapter}` : ''}`,
      `dpr ${r1(d.dpr)} · css ${d.css.join('x')} · buf ${d.buffer ? d.buffer.join('x') : '-'}`,
      `tier ${d.tier ?? '-'} · ${d.aa ?? '-'} · ${d.lock ?? '-'}`,
      `${d.island ?? '-'} ${d.failed ? 'FAILED' : d.upS === null ? 'not up' : `up ${d.upS} s`} · t ${d.t} s`,
      `raf ${d.rafMed ?? '-'} med · ${d.rafWorst ?? '-'} worst ms (2 s)`,
      ...lines,
      ...(stats ? filmLines(film) : []),
      ...(d.err ? [d.err] : []),
    ].join('\n');
    copy.style.top = `${el.offsetHeight + 4}px`;
    // (under ?stats the whole readings, the governor's and the film's too: tools/page-checks/serve-lan.py keeps them)
    if (post && shown++ % 4 === 0) void fetch(`/__diag?${encodeURIComponent(stats ? readings : JSON.stringify(d))}`, { cache: 'no-store' }).catch(() => undefined);
  };

  const loop = (t: number): void => {
    ticks.push(t);
    while (ticks.length > 2 && ticks[0] < t - 2100) ticks.shift();
    const s = w.__islandsPage?.state();
    if (s && s.wanted !== chosen) {
      // a switch: timed from the choice; the first island from the page's start
      chosenAt = chosen ? t : 0;
      chosen = s.wanted;
      upAt = null;
    }
    if (s && upAt === null && s.up && s.mounted && s.awake === s.wanted) {
      upAt = t;
    }
    const win = w.__island;
    if (win && !seenWins.has(win)) {
      seenWins.add(win);
      wins++;
    }
    const h = win?.handle ?? null;
    if (h && h !== adapterFor) {
      adapterFor = h;
      void adapterOf(h).then((a) => (adapter = a.slice(0, 60)));
    }
    requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  show();
  setInterval(show, 500);
}
