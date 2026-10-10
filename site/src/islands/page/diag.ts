// ?diag=1 on the islands page: a few lines of small text in the window's top right that a screenshot can read, for
// a stranger's machine (a phone, a work laptop) where there are no DevTools:
//   the system and browser, and whether the browser offers WebGPU at all (gpu api yes/no)
//   the backend in use (webgpu or webgl2) and the adapter's description where the browser gives it
//   the device pixel ratio, the window in CSS px and the canvas's drawing buffer
//   the governor's tier (governor.ts), the antialias in force and the rate lock (stride 2: every second frame)
//   the time to the island being up: from the page's start for the first, from the choice for a switch
//   the animation frames' interval, median and worst of the last 2 s (the main thread's frames, not the GPU's)
//   the last error: an uncaught error, an unhandled rejection or a console.error (a failed mount is logged there)
// ?diag=post shows the same and also sends it as JSON every 2 s to /__diag?<json> on the page's own server, where a
// static server's log keeps the request line: how a check reads a phone simulator that has no DevTools.
// Loaded only when asked (page.ts imports it on ?diag), so the page without it fetches and runs none of this.
import type { IslandHandle, IslandInfo } from '../types';

interface Win {
  __island?: { handle: IslandHandle | null; info(): IslandInfo | null };
  __islandsPage?: { state(): { wanted: string; awake: string | null; mounted: boolean; up: boolean; failed?: unknown } };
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

/** The adapter's description: WebGPU's adapter info, or WebGL's (unmasked where the browser allows) renderer string. */
async function adapterOf(h: IslandHandle): Promise<string> {
  try {
    // three's backends hold the device (WebGPU) or the context (WebGL2); neither is in three's types
    const be = (h.ctx.renderer as unknown as { backend?: { device?: { adapterInfo?: AdapterInfo }; gl?: WebGL2RenderingContext } }).backend;
    const gl = be?.gl;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      return String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
    }
    const i = be?.device?.adapterInfo ?? (await (navigator as unknown as { gpu?: { requestAdapter(): Promise<{ info?: AdapterInfo } | null> } }).gpu?.requestAdapter())?.info;
    if (!i) return '';
    return [i.vendor, i.architecture, i.device, i.description].filter(Boolean).join(' ');
  } catch (e) {
    return `(${String(e).slice(0, 40)})`;
  }
}

export function startDiag(): void {
  const w = window as unknown as Win;
  const post = new URLSearchParams(location.search).get('diag') === 'post';
  const el = document.createElement('pre');
  el.setAttribute('aria-hidden', 'true');
  el.style.cssText =
    'position:fixed;top:0;right:0;z-index:2147483647;margin:0;padding:4px 6px;max-width:62vw;white-space:pre-wrap;' +
    'word-break:break-all;font:10px/1.3 ui-monospace,Menlo,monospace;color:#fff;background:rgba(0,0,0,0.72);pointer-events:none';
  document.body.appendChild(el);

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
  let adapter = '';
  let adapterFor: IslandHandle | null = null;
  /** when the island now chosen was chosen (ms on the page's clock), and when it came up (null until then) */
  let chosenAt = 0;
  let chosen = '';
  let upAt: number | null = null;
  const ticks: number[] = [];

  const read = () => {
    const s = w.__islandsPage?.state();
    const h = w.__island?.handle ?? null;
    const i = h ? (w.__island?.info() ?? null) : null;
    const now = ticks.length ? ticks[ticks.length - 1] : performance.now();
    const iv: number[] = [];
    for (let k = 1; k < ticks.length; k++) if (ticks[k] >= now - 2000) iv.push(ticks[k] - ticks[k - 1]);
    iv.sort((a, b) => a - b);
    return {
      sys,
      gpuApi,
      backend: i?.backend ?? null,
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
    el.textContent = [
      `${d.sys} · gpu api ${d.gpuApi ? 'yes' : 'no'}`,
      `${d.backend ?? 'no island'}${d.adapter ? ` · ${d.adapter}` : ''}`,
      `dpr ${r1(d.dpr)} · css ${d.css.join('x')} · buf ${d.buffer ? d.buffer.join('x') : '-'}`,
      `tier ${d.tier ?? '-'} · ${d.aa ?? '-'} · ${d.lock ?? '-'}`,
      `${d.island ?? '-'} ${d.failed ? 'FAILED' : d.upS === null ? 'not up' : `up ${d.upS} s`} · t ${d.t} s`,
      `raf ${d.rafMed ?? '-'} med · ${d.rafWorst ?? '-'} worst ms (2 s)`,
      ...(d.err ? [d.err] : []),
    ].join('\n');
    if (post && shown++ % 4 === 0) void fetch(`/__diag?${encodeURIComponent(JSON.stringify(d))}`, { cache: 'no-store' }).catch(() => undefined);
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
    const h = w.__island?.handle ?? null;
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
