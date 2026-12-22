// Jack's review switchboard (November 7, 2026, bead site-7mu0; his words: docs/ideation/2026-11-06-night-handoff.verbatim.md,
// "a dev menu for me and just for me ... a little switchboard ... toggle it with me staying in the same exact position").
// Dev only: components/ReviewBoard.astro loads this chunk where lib/devtools.ts REVIEW_BOARD is on, never in a PUBLISH=1
// build. A corner button (and the ` key) opens a panel with two tabs:
//   Changes  every page of the site (registry.ts PAGES); a green dot where a change waits that he hasn't ticked as
//            seen; a click goes there, flying to the change's view on an island (its `eye`) or scrolling to its anchor.
//   Toggle   this page's switches from the registry (registry/*.json, one file per lane): a click on a choice applies
//            it live where the page's code can (live.ts onReviewSwitch), else reloads into the same view: the eye kept
//            on an island (`eye=`, which also skips the intro film), the scroll kept on a page, the panel left open.
// Hidden under automation (navigator.webdriver: the checks' and recorders' headless Chrome) unless ?board=1, so no
// capture or film shows it (once asked, for the rest of the tab's visit); ?board=0 hides it for a load.
import { ENTRIES, PAGES, entriesFor, isIslandId, isNew, isWide, onPage, pageKey, pagesOf, scopeOf, type Entry, type SitePage } from './registry';
import { reviewHooks } from './live';

const SEEN_KEY = 'jr-review-seen';
const OPEN_KEY = 'jr-board-open';
const TAB_KEY = 'jr-board-tab';
const FOLD_KEY = 'jr-board-older';
/** a page with more new entries than this lists them as one line each, opened one at a time */
const SHORT = 4;
const RESTORE_KEY = 'jr-board-restore';
const GREEN = '#3f9a5c';

type Tab = 'changes' | 'toggle';
interface Restore {
  path: string;
  y?: number;
  entry?: string;
  go?: boolean;
  t: number;
}
interface Pose {
  eye: [number, number, number];
  heading: number;
  pitch: number;
  fov: number;
}
interface Handle {
  ctx?: { def?: { id?: string } };
  pose?: () => Pose;
  setPose?: (p: string | Partial<Pose>) => boolean;
}

const store = {
  get(s: Storage, k: string): string | null {
    try {
      return s.getItem(k);
    } catch {
      return null;
    }
  },
  set(s: Storage, k: string, v: string | null): void {
    try {
      if (v === null) s.removeItem(k);
      else s.setItem(k, v);
    } catch {
      /* private window: the panel forgets */
    }
  },
};

const seenSet = (): Set<string> => {
  try {
    return new Set(JSON.parse(store.get(localStorage, SEEN_KEY) ?? '[]') as string[]);
  } catch {
    return new Set();
  }
};
const seenId = (e: Entry): string => `${e.id}@${e.added}`;
/** a change he hasn't looked at yet: new (registry.ts isNew) and not ticked as seen */
const waiting = (e: Entry, seen: Set<string>): boolean => isNew(e) && !seen.has(seenId(e));

const handle = (): Handle | null => (window as unknown as { __island?: { handle?: Handle | null } }).__island?.handle ?? null;

/** The island on this page: the mounted one, else the one the address names. */
function islandHere(): string | null {
  const id = handle()?.ctx?.def?.id ?? null;
  if (isIslandId(id)) return id;
  const q = new URLSearchParams(location.search);
  const asked = q.get('island') ?? /^\s*([a-z][a-z-]*)[\s_]/i.exec(q.get('eye') ?? '')?.[1]?.toLowerCase() ?? null;
  if (isIslandId(asked)) return asked;
  const lab = /^\/lab\/island-([a-z-]+)\//.exec(location.pathname)?.[1] ?? null;
  return isIslandId(lab) ? lab : null;
}
const onIslandsPage = (): boolean => /^\/(photography|lab\/islands)\/?$/.test(location.pathname.replace(/index\.html$/, '')) || /^\/lab\/island-/.test(location.pathname);

/** A view as the line camera.ts formatEye writes, with underscores for an address. */
function eyeLine(id: string, p: Pose): string {
  const n = (v: number, d: number): string => (Math.abs(v) < 0.5 * 10 ** -d ? 0 : v).toFixed(d);
  return `${id}_${n(p.eye[0], 2)},${n(p.eye[1], 2)},${n(p.eye[2], 2)}_h${n(p.heading, 1)}_p${n(p.pitch, 1)}_f${Number(p.fov.toFixed(1))}`;
}
function parseLine(s: string): Pose | null {
  const t = s.replace(/[`'"]/g, ' ').replace(/_/g, ' ').trim().replace(/\s*,\s*/g, ',').replace(/\s+/g, ' ');
  const num = '(-?\\d*\\.?\\d+)';
  const m = new RegExp(`^(?:[a-z][a-z0-9-]* )?${num},${num},${num} h${num} p${num}(?: f${num})?$`, 'i').exec(t);
  if (!m) return null;
  const v = m.slice(1).map((x) => (x === undefined ? NaN : Number(x)));
  return { eye: [v[0], v[1], v[2]], heading: v[3], pitch: v[4], fov: Number.isFinite(v[5]) ? v[5] : NaN };
}
const eyeIsland = (s: string | null | undefined): string | null => /^\s*([a-z][a-z-]*)[\s_]/i.exec(s ?? '')?.[1]?.toLowerCase() ?? null;

/** Fly the island's eye to a view over about a second and a half, lifted in an arc so it clears the ground between. */
function flyTo(line: string): boolean {
  const h = handle();
  const to = parseLine(line);
  if (!h?.pose || !h.setPose || !to) return false;
  const from = h.pose();
  const d = Math.hypot(to.eye[0] - from.eye[0], to.eye[1] - from.eye[1], to.eye[2] - from.eye[2]);
  if (d < 0.01) return h.setPose(line);
  const secs = Math.min(2.6, 1.0 + Math.log10(1 + d) * 0.5);
  const lift = Math.min(400, d * 0.3);
  const dh = (((to.heading - from.heading) % 360) + 540) % 360 - 180;
  const fov1 = Number.isFinite(to.fov) ? to.fov : from.fov;
  const t0 = performance.now();
  const ease = (x: number): number => (x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2);
  const step = (now: number): void => {
    const k = Math.min(1, (now - t0) / 1000 / secs);
    const s = ease(k);
    const up = Math.sin(Math.PI * s) * lift;
    h.setPose!({
      eye: [from.eye[0] + (to.eye[0] - from.eye[0]) * s, from.eye[1] + (to.eye[1] - from.eye[1]) * s + up, from.eye[2] + (to.eye[2] - from.eye[2]) * s],
      heading: from.heading + dh * s,
      pitch: from.pitch + (to.pitch - from.pitch) * s,
      fov: from.fov + (fov1 - from.fov) * s,
    });
    if (k < 1) requestAnimationFrame(step);
    else {
      h.setPose!(line);
      // the address names the view he is at now, so a copied link opens it
      const u = new URL(location.href);
      u.searchParams.set('eye', line.replace(/\s+/g, '_'));
      u.searchParams.delete('start');
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    }
  };
  requestAnimationFrame(step);
  return true;
}

function scrollToAnchor(anchor: string, smooth: boolean): boolean {
  let el: Element | null = null;
  try {
    el = anchor.startsWith('#') ? document.getElementById(decodeURIComponent(anchor.slice(1))) : document.querySelector(anchor);
  } catch {
    el = null;
  }
  if (!el) return false;
  el.scrollIntoView({ behavior: smooth ? 'smooth' : 'instant', block: 'center' } as ScrollIntoViewOptions);
  return true;
}

/** Scroll back to y once the page is tall enough, and again whenever the page's own start moves it away (a room that
 *  holds its opening at the top, or grows as its films load), until it has stayed there a moment or ten seconds have
 *  gone; stops the moment he scrolls himself. */
function restoreScroll(y: number): void {
  let mine = true;
  const stop = (): void => {
    mine = false;
  };
  for (const ev of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) addEventListener(ev, stop, { once: true, passive: true, capture: true });
  const t0 = performance.now();
  let heldSince = -1;
  const tick = (): void => {
    if (!mine) return;
    const now = performance.now();
    const el = document.scrollingElement ?? document.documentElement;
    const reach = el.scrollHeight - innerHeight;
    if (Math.abs(scrollY - y) <= 2) {
      if (heldSince < 0) heldSince = now;
      if (now - heldSince > 1200) return;
    } else {
      heldSince = -1;
      if (reach >= y - 2 || now - t0 > 6000) scrollTo({ top: y, behavior: 'instant' as ScrollBehavior });
    }
    if (now - t0 < 10_000) requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

const CSS = `
:host { all: initial; }
* { box-sizing: border-box; }
.wrap { position: fixed; left: 16px; bottom: 16px; z-index: 2147483000; font: 400 13px/20px var(--font-text, ui-sans-serif, system-ui, -apple-system, 'Helvetica Neue', sans-serif);
  color: var(--g12, #1e1c1a); -webkit-font-smoothing: antialiased; }
button { font: inherit; color: inherit; background: none; border: 0; padding: 0; margin: 0; cursor: pointer; text-align: left; }
button:focus-visible { outline: 2px solid var(--accent, #a36200); outline-offset: 2px; }
.knob { position: relative; width: 32px; height: 32px; border-radius: 999px; background: var(--g1, #fdfcfa); border: 1px solid var(--g7, #dfdad6);
  display: grid; place-items: center; color: var(--g11, #6b6560); opacity: .82; transition: opacity 150ms, background-color 150ms; }
.knob:hover { opacity: 1; }
.knob svg { width: 16px; height: 16px; }
.knob .dot { position: absolute; top: -2px; right: -2px; width: 9px; height: 9px; border-radius: 999px; background: ${GREEN}; border: 1.5px solid var(--g1, #fdfcfa); }
.panel { position: absolute; left: 0; bottom: 44px; width: 384px; max-width: calc(100vw - 32px); max-height: min(72vh, 680px); display: flex; flex-direction: column;
  background: var(--g1, #fdfcfa); border: 1px solid var(--g7, #dfdad6); border-radius: 8px; overflow: hidden; }
.panel[hidden] { display: none; }
.head { display: flex; align-items: baseline; gap: 20px; padding: 10px 14px 0; border-bottom: 1px solid var(--g6, #e5e1dd); }
.tab { padding: 4px 0 9px; color: var(--g10, #7d7772); border-bottom: 1px solid transparent; margin-bottom: -1px; }
.tab[aria-selected="true"] { color: var(--g12, #1e1c1a); border-bottom-color: var(--accent, #a36200); }
.tab .n { font: 400 12px/16px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g10, #7d7772); margin-left: 4px; }
.close { margin-left: auto; color: var(--g10, #7d7772); padding: 2px 4px; font-size: 16px; line-height: 16px; }
.body { overflow: auto; padding: 6px 0 10px; overscroll-behavior: contain; }
.group { padding: 10px 14px 2px; font: 400 12px/16px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g9, #86807b); letter-spacing: .04em; text-transform: uppercase; }
.row { display: flex; align-items: center; gap: 8px; width: 100%; padding: 5px 14px; border-left: 2px solid transparent; }
.row:hover { background: var(--g3, #f5f3f0); }
.row.here { border-left-color: var(--accent, #a36200); }
.row .name { flex: 1; }
.row .count { font: 400 12px/16px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g10, #7d7772); }
.row .g { width: 7px; height: 7px; border-radius: 999px; background: ${GREEN}; flex: none; }
.row .g.off { background: transparent; }
.more { color: var(--g10, #7d7772); padding: 2px 8px; margin: -2px -8px -2px 0; font-size: 14px; }
.more:hover { color: var(--g12, #1e1c1a); }
.sub { display: block; width: 100%; padding: 3px 14px 3px 31px; color: var(--g11, #6b6560); font-size: 12px; line-height: 17px; }
.sub:hover { background: var(--g3, #f5f3f0); color: var(--g12, #1e1c1a); }
.page { padding: 10px 14px 4px; display: flex; align-items: baseline; gap: 8px; }
.page .t { font: 400 15px/22px var(--font-display, Georgia, serif); }
.page .m { font: 400 12px/16px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g10, #7d7772); }
.entry { padding: 10px 14px 12px; border-top: 1px solid var(--g5, #ebe7e4); }
.entry.hi { background: var(--g2, #faf8f6); }
.entry .title { display: flex; align-items: baseline; gap: 8px; }
.entry .title b { font-weight: 400; flex: 1; }
.new { width: 7px; height: 7px; border-radius: 999px; background: ${GREEN}; flex: none; transform: translateY(-1px); }
.look { color: var(--g11, #6b6560); font-size: 13px; line-height: 18px; margin: 3px 0 8px; }
.choices { display: grid; gap: 2px; }
.choice { display: flex; gap: 8px; align-items: flex-start; width: 100%; padding: 5px 8px; border-radius: 4px; border: 1px solid var(--g6, #e5e1dd); line-height: 18px; }
.choice:hover { background: var(--g3, #f5f3f0); }
.choice .r { flex: none; width: 12px; height: 12px; margin-top: 3px; border-radius: 999px; border: 1px solid var(--g9, #86807b); }
.choice[aria-pressed="true"] { background: var(--g3, #f5f3f0); border-color: var(--g8, #ccc6c1); }
.choice[aria-pressed="true"] .r { border: 4px solid var(--accent, #a36200); }
.choice .v { font: 400 12px/18px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g10, #7d7772); margin-left: auto; padding-left: 8px; white-space: nowrap; }
.noswitch { color: var(--g10, #7d7772); font-size: 12px; line-height: 17px; }
.meta { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 8px; font: 400 12px/16px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g10, #7d7772); }
.meta button { color: var(--accent, #a36200); }
.meta button:hover { text-decoration: underline; text-underline-offset: .22em; }
.meta label { display: inline-flex; gap: 4px; align-items: center; cursor: pointer; margin-left: auto; }
.meta input { margin: 0; accent-color: ${GREEN}; }
.ruling { color: var(--g10, #7d7772); font-size: 12px; line-height: 17px; margin-top: 6px; }
.fault { color: #b3261e; font-size: 12px; line-height: 17px; margin-top: 4px; }
.fold { display: flex; width: 100%; gap: 6px; padding: 10px 14px 8px; color: var(--g10, #7d7772); font-size: 12px; border-top: 1px solid var(--g5, #ebe7e4); }
.fold:hover { color: var(--g12, #1e1c1a); }
.tag { font: 400 12px/16px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g9, #86807b); }
.entry.old .title b { color: var(--g11, #6b6560); }
.erow { display: flex; align-items: baseline; gap: 8px; width: 100%; padding: 7px 14px; border-top: 1px solid var(--g5, #ebe7e4); }
.erow:hover { background: var(--g3, #f5f3f0); }
.erow b { font-weight: 400; flex: 1; min-width: 0; }
.erow.old b { color: var(--g11, #6b6560); }
.erow .now { font: 400 12px/16px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g10, #7d7772); white-space: nowrap; max-width: 40%; overflow: hidden; text-overflow: ellipsis; }
.entry .shut { color: var(--g9, #86807b); padding: 0 2px; }
.lead { padding: 2px 14px 6px; color: var(--g10, #7d7772); font-size: 12px; line-height: 17px; }
.row .name.quiet { color: var(--g10, #7d7772); }
.empty { padding: 14px; color: var(--g10, #7d7772); }
.status { padding: 8px 14px; border-top: 1px solid var(--g6, #e5e1dd); font: 400 12px/16px var(--font-mono, ui-monospace, 'SF Mono', Menlo, monospace); color: var(--g10, #7d7772); }
.status:empty { display: none; }
@media (max-width: 480px) { .wrap { left: 12px; bottom: 12px; } }
@media (prefers-reduced-motion: reduce) { .knob { transition: none; } }
`;

const ICON = `<svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true"><rect x="1.5" y="3" width="13" height="4" rx="2"/><circle cx="10.5" cy="5" r=".9" fill="currentColor"/><rect x="1.5" y="9" width="13" height="4" rx="2"/><circle cx="5.5" cy="11" r=".9" fill="currentColor"/></svg>`;

const esc = (s: string): string => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);

export function start(): void {
  const q0 = new URLSearchParams(location.search);
  if (q0.get('board') === '0') return;
  // under automation only when asked, and then for the rest of the tab's visit (a click to another page keeps it)
  if (q0.get('board') === '1') store.set(sessionStorage, 'jr-board-show', '1');
  if (navigator.webdriver && store.get(sessionStorage, 'jr-board-show') !== '1') return;
  if (document.getElementById('jr-review-board')) return;

  const host = document.createElement('div');
  host.id = 'jr-review-board';
  host.setAttribute('data-review-board', '');
  const root = host.attachShadow({ mode: 'open' });
  root.innerHTML = `<style>${CSS}</style><div class="wrap"><div class="panel" role="dialog" aria-label="Review switchboard" hidden></div><button class="knob" type="button" aria-label="Review switchboard (\`)" aria-expanded="false">${ICON}<span class="dot" hidden></span></button></div>`;
  const panel = root.querySelector<HTMLElement>('.panel')!;
  const knob = root.querySelector<HTMLButtonElement>('.knob')!;
  const dot = root.querySelector<HTMLElement>('.dot')!;
  // his clicks, wheel and keys in the panel are the panel's: none reaches the island's camera or the page's scroll toys
  for (const ev of ['pointerdown', 'pointerup', 'click', 'wheel', 'keydown', 'keyup', 'touchstart', 'touchmove', 'dblclick', 'contextmenu'] as const) {
    host.addEventListener(ev, (e) => e.stopPropagation(), { passive: ev === 'wheel' || ev.startsWith('touch') });
  }

  // the nav's face (lib/switches.ts, sticky): data-nav on <html> and the browser's pick, in place
  reviewHooks().live.nav ??= (v) => {
    const h = document.documentElement;
    if (v === null || v === '1') h.removeAttribute('data-nav');
    else h.setAttribute('data-nav', v);
    store.set(localStorage, 'jr-nav', v === null || v === '1' ? null : v);
  };

  let open = store.get(sessionStorage, OPEN_KEY) === '1';
  let tab: Tab = store.get(sessionStorage, TAB_KEY) === 'changes' ? 'changes' : 'toggle';
  const expanded = new Set<string>();
  let older = store.get(sessionStorage, FOLD_KEY) === '1';
  /** the entry opened in a long list (more than SHORT new on the page): one at a time */
  let opened: string | null = null;
  let highlight: string | null = null;
  let status = '';
  let lastKey: string | null = null;

  // after a reload the panel made, or a "go there" from another page
  let restore: Restore | null = null;
  try {
    restore = JSON.parse(store.get(sessionStorage, RESTORE_KEY) ?? 'null') as Restore | null;
  } catch {
    restore = null;
  }
  store.set(sessionStorage, RESTORE_KEY, null);
  if (restore && (restore.path !== location.pathname || Date.now() - restore.t > 60_000)) restore = null;

  const key = (): string | null => pageKey(location.pathname, onIslandsPage() ? islandHere() : null);
  const pageOf = (k: string | null): SitePage | undefined => PAGES.find((p) => p.key === k);
  /** where an entry is seen: this page when it is one of its pages, else its first */
  const homeOf = (e: Entry): SitePage | undefined => (onPage(e, key()) ? pageOf(key()) : pagesOf(e)[0]);

  const save = (): void => {
    store.set(sessionStorage, OPEN_KEY, open ? '1' : null);
    store.set(sessionStorage, TAB_KEY, tab);
  };

  const setOpen = (v: boolean): void => {
    open = v;
    panel.hidden = !open;
    knob.setAttribute('aria-expanded', String(open));
    save();
    if (open) render();
  };

  /** The address of a page with a change's own parameters and place. */
  function hrefFor(page: SitePage, e?: Entry): string {
    const u = new URL(page.href, location.origin);
    if (e?.with) for (const [k, v] of Object.entries(e.with)) u.searchParams.set(k, v);
    if (e?.eye && page.group === 'Islands') u.searchParams.set('eye', e.eye.replace(/\s+/g, '_'));
    // an island the panel takes him to opens on its start view, not the intro film (intro.ts: ?start=def)
    else if (page.group === 'Islands') u.searchParams.set('start', 'def');
    if (e?.anchor?.startsWith('#')) u.hash = e.anchor;
    return u.pathname + u.search + u.hash;
  }

  function go(page: SitePage, e?: Entry): void {
    const here = key();
    if (e && page.key === here) {
      highlight = e.id;
      tab = 'toggle';
      save();
      if (e.with && Object.entries(e.with).some(([k, v]) => new URLSearchParams(location.search).get(k) !== v)) {
        apply(e, currentValue(e), true);
        return;
      }
      if (e.eye) flyTo(e.eye);
      else if (e.anchor) scrollToAnchor(e.anchor, true);
      render();
      return;
    }
    store.set(sessionStorage, RESTORE_KEY, JSON.stringify({ path: new URL(page.href, location.origin).pathname, entry: e?.id, go: true, t: Date.now() } satisfies Restore));
    tab = e || entriesFor(page.key).length ? 'toggle' : tab;
    open = true;
    save();
    location.href = hrefFor(page, e);
  }

  /** The choice in force: the address's, else a sticky switch's on <html> (lib/switches.ts), else the default (the first). */
  const currentValue = (e: Entry): string | null => {
    if (!e.switch) return null;
    // a sticky switch the page applies in place (the nav) also shows on <html>; others' names can collide with the
    // page's own attributes (the islands page's data-landing), so only the address counts for them
    const v = new URLSearchParams(location.search).get(e.switch) ?? (e.apply === 'live' ? document.documentElement.getAttribute(`data-${e.switch}`) : null);
    return v ?? e.values?.[0]?.value ?? null;
  };

  /** Apply a choice: live where the page can, else a reload into the same view. */
  function apply(e: Entry, value: string | null, force = false): void {
    if (!e.switch) return;
    const u = new URL(location.href);
    if (value === null) u.searchParams.delete(e.switch);
    else u.searchParams.set(e.switch, value);
    if (e.with) for (const [k, v] of Object.entries(e.with)) u.searchParams.set(k, v);
    const hooks = reviewHooks();
    const live = hooks.live[e.switch.toLowerCase()];
    if (!force && live && e.apply === 'live') {
      history.replaceState(history.state, '', u.pathname + u.search + u.hash);
      let ok: boolean | void = false;
      try {
        ok = live(value);
      } catch {
        ok = false;
      }
      if (ok !== false) {
        status = `${e.switch}: ${value ?? 'default'}, applied in place`;
        render();
        return;
      }
    }
    // reload into the same view
    const h = handle();
    // the islands pages keep the eye; a page that scrolls (the Wyoming room has an island camera too) keeps its scroll
    const id = onIslandsPage() ? (h?.ctx?.def?.id ?? null) : null;
    if (h?.pose && id) {
      u.searchParams.set('eye', eyeLine(id, h.pose()));
      for (const fn of hooks.carry) {
        try {
          for (const [k, v] of Object.entries(fn())) u.searchParams.set(k, v);
        } catch {
          /* a carry that fails keeps nothing */
        }
      }
    }
    store.set(sessionStorage, RESTORE_KEY, JSON.stringify({ path: u.pathname, y: id ? undefined : scrollY, entry: e.id, t: Date.now() } satisfies Restore));
    open = true;
    tab = 'toggle';
    save();
    status = 'Reloading into this view…';
    render();
    history.replaceState(history.state, '', u.pathname + u.search + u.hash);
    location.reload();
  }

  function markSeen(e: Entry, v: boolean): void {
    const s = seenSet();
    if (v) s.add(seenId(e));
    else s.delete(seenId(e));
    store.set(localStorage, SEEN_KEY, JSON.stringify([...s]));
    render();
  }

  function renderChanges(seen: Set<string>): string {
    const here = key();
    const all = ENTRIES.filter((e) => waiting(e, seen));
    let html = `<div class="lead">${all.length ? `${all.length} change${all.length === 1 ? '' : 's'} you haven’t seen. A green dot marks a page with one: ▸ lists them, a click takes you there.` : 'Nothing new: every change is seen or ruled on.'}</div>`;
    let group = '';
    for (const p of PAGES) {
      if (p.group !== group) {
        group = p.group;
        html += `<div class="group">${group}</div>`;
      }
      // the page's own changes, then those on several pages it is one of (as its Toggle tab counts them)
      const wait = [...all.filter((e) => !isWide(e) && onPage(e, p.key)), ...all.filter((e) => isWide(e) && onPage(e, p.key))];
      html += `<div><div class="row${p.key === here ? ' here' : ''}"><span class="g${wait.length ? '' : ' off'}"></span><button class="name${wait.length ? '' : ' quiet'}" data-go="${esc(p.key)}">${esc(p.name)}</button><span class="count">${wait.length ? `${wait.length} new` : ''}</span>${wait.length ? `<button class="more" data-more="${esc(p.key)}" aria-label="List ${esc(p.name)}'s changes" aria-expanded="${expanded.has(p.key)}">${expanded.has(p.key) ? '▾' : '▸'}</button>` : ''}</div>`;
      if (expanded.has(p.key)) for (const e of wait) html += `<button class="sub" data-go="${esc(p.key)}" data-entry="${esc(e.id)}">${esc(e.title)}${isWide(e) ? ` <span class="tag">${esc(scopeOf(e))}</span>` : ''}</button>`;
      html += `</div>`;
    }
    const wide = all.filter((e) => isWide(e));
    if (wide.length) html += `<div class="group">On several pages</div>` + wide.map((e) => `<button class="sub" data-there="${esc(e.id)}">${esc(e.title)} <span class="tag">${esc(scopeOf(e))}</span></button>`).join('');
    return html;
  }

  /** An entry as one line (its title and the choice in force); a click opens it. */
  function renderRow(e: Entry, seen: Set<string>): string {
    const cur = currentValue(e);
    // the choice in force, shown only when it isn't the default (a call with no switch says so)
    const now = !e.switch ? 'no switch' : cur === (e.values?.[0]?.value ?? null) ? '' : `${e.switch}=${cur}`;
    return `<button class="erow${isNew(e) ? '' : ' old'}" data-open="${esc(e.id)}" aria-expanded="false">${waiting(e, seen) ? '<span class="new" title="Not seen yet"></span>' : ''}<b>${esc(e.title)}</b><span class="now">${esc(now)}</span></button>`;
  }

  function renderEntry(e: Entry, seen: Set<string>, long = false): string {
    if (long && e.id !== opened && e.id !== highlight) return renderRow(e, seen);
    const cur = currentValue(e);
    const known = e.values?.some((c) => c.value === cur);
    let control = '';
    if (e.switch && e.values?.length) {
      control = `<div class="choices">${e.values
        .map(
          (c, i) =>
            `<button class="choice" data-entry="${esc(e.id)}" data-i="${i}" aria-pressed="${c.value === cur}"><span class="r"></span><span>${esc(c.label)}</span><span class="v">${c.value === null ? 'default' : `${esc(e.switch!)}=${esc(c.value)}`}</span></button>`,
        )
        .join('')}${known ? '' : `<div class="noswitch">In the address now: ${esc(e.switch)}=${esc(cur ?? '')}</div>`}</div>`;
    } else control = `<div class="noswitch">No switch: ${esc(e.noswitch ?? 'none built')}</div>`;
    const where = e.eye || e.anchor ? `<button data-there="${esc(e.id)}">${e.eye ? 'Fly there' : 'Scroll there'}</button>` : '';
    const live = e.apply === 'live' && e.switch && reviewHooks().live[e.switch.toLowerCase()] ? '<span>live</span>' : '';
    const tag = e.replacedBy ? `replaced by “${e.replacedBy}”` : e.knob ? 'takes a part away' : e.reviewed ? (e.ruling ? 'ruled' : 'seen before') : '';
    return `<div class="entry${highlight === e.id ? ' hi' : ''}${isNew(e) ? '' : ' old'}" data-id="${esc(e.id)}"><div class="title">${waiting(e, seen) ? '<span class="new" title="Not seen yet"></span>' : ''}<b>${esc(e.title)}</b>${tag ? `<span class="tag">${esc(tag)}</span>` : ''}${long ? `<button class="shut" data-open="${esc(e.id)}" aria-expanded="true" aria-label="Close">▴</button>` : ''}</div><div class="look">${esc(e.look)}</div>${control}${e.ruling ? `<div class="ruling">Ruled: ${esc(e.ruling)}</div>` : ''}${e.fault ? `<div class="fault">Registry: ${esc(e.fault)}</div>` : ''}<div class="meta">${where}${live}${e.branch ? `<span>on ${esc(e.branch)}, not on main yet</span>` : ''}${e.bead ? `<span>${esc(e.bead)}</span>` : ''}<span>${esc(e.lane)} · ${esc(e.added.replace('T', ' '))}</span>${isNew(e) ? `<label><input type="checkbox" data-seen="${esc(e.id)}"${!waiting(e, seen) ? ' checked' : ''}/>Seen</label>` : ''}</div></div>`;
  }

  function renderToggle(seen: Set<string>): string {
    const k = key();
    const page = pageOf(k);
    if (!page) return `<div class="empty">This page isn't one of the site's pages in the list (registry.ts PAGES).</div>`;
    const list = entriesFor(k);
    const fresh = list.filter(isNew);
    const rest = list.filter((e) => !isNew(e));
    const wait = fresh.filter((e) => waiting(e, seen)).length;
    let html = `<div class="page"><span class="t">${esc(page.name)}</span><span class="m">${page.group === 'Islands' ? 'island · ' : page.group === 'Rooms' ? 'room · ' : ''}${fresh.length ? `${fresh.length} change${fresh.length === 1 ? '' : 's'}${wait ? `, ${wait} not seen` : ''}` : 'nothing new'}</span></div>`;
    const long = fresh.length > SHORT;
    const toggles = fresh.filter((e) => e.switch);
    const asks = fresh.filter((e) => !e.switch);
    html += toggles.map((e) => renderEntry(e, seen, long)).join('');
    if (asks.length) html += `<div class="group">Questions for you: nothing to switch</div>` + asks.map((e) => renderEntry(e, seen, long)).join('');
    if (!fresh.length) html += `<div class="empty">Nothing new on this page.${rest.length ? ' Its older switches are below.' : ''}</div>`;
    if (rest.length) {
      html += `<button class="fold" data-fold aria-expanded="${older}">${older ? '▾' : '▸'} Older switches, ruled and knobs (${rest.length})</button>`;
      if (older) html += rest.map((e) => renderEntry(e, seen, true)).join('');
    }
    return html;
  }

  function render(): void {
    const seen = seenSet();
    const k = key();
    lastKey = k;
    const hereWaiting = entriesFor(k).filter((e) => waiting(e, seen)).length;
    const allWaiting = ENTRIES.filter((e) => waiting(e, seen)).length;
    dot.hidden = hereWaiting === 0;
    knob.title = `Review switchboard (\`): ${hereWaiting} new here, ${allWaiting} across the site`;
    if (!open) return;
    const scrollKeep = panel.querySelector('.body')?.scrollTop ?? 0;
    panel.innerHTML = `<div class="head" role="tablist"><button class="tab" role="tab" data-tab="changes" aria-selected="${tab === 'changes'}">Changes<span class="n">${allWaiting}</span></button><button class="tab" role="tab" data-tab="toggle" aria-selected="${tab === 'toggle'}">Toggle<span class="n">${hereWaiting}</span></button><button class="close" aria-label="Close">×</button></div><div class="body">${tab === 'changes' ? renderChanges(seen) : renderToggle(seen)}</div><div class="status">${esc(status)}</div>`;
    const body = panel.querySelector<HTMLElement>('.body')!;
    body.scrollTop = scrollKeep;
    if (highlight && tab === 'toggle') {
      const el = body.querySelector<HTMLElement>(`[data-id="${CSS_escape(highlight)}"]`);
      if (el && scrollKeep === 0) el.scrollIntoView({ block: 'nearest' });
    }
  }

  const CSS_escape = (s: string): string => (window.CSS?.escape ? window.CSS.escape(s) : s.replace(/"/g, '\\"'));

  panel.addEventListener('click', (ev) => {
    const t = (ev.target as HTMLElement).closest<HTMLElement>('button, input');
    if (!t) return;
    if (t.classList.contains('close')) return setOpen(false);
    if (t.dataset.tab) {
      tab = t.dataset.tab as Tab;
      save();
      return render();
    }
    if (t.dataset.open) {
      const id = t.dataset.open;
      const was = opened === id || highlight === id;
      opened = was ? null : id;
      if (was && highlight === id) highlight = null;
      render();
      if (!was) panel.querySelector<HTMLElement>(`[data-id="${CSS_escape(id)}"]`)?.scrollIntoView({ block: 'nearest' });
      return;
    }
    if (t.dataset.fold !== undefined) {
      older = !older;
      store.set(sessionStorage, FOLD_KEY, older ? '1' : null);
      return render();
    }
    if (t.dataset.more) {
      const k = t.dataset.more;
      if (expanded.has(k)) expanded.delete(k);
      else expanded.add(k);
      return render();
    }
    if (t.dataset.go) {
      const page = pageOf(t.dataset.go);
      if (!page) return;
      const seen = seenSet();
      const list = ENTRIES.filter((e) => onPage(e, page.key) && waiting(e, seen));
      const e = t.dataset.entry ? ENTRIES.find((x) => x.id === t.dataset.entry) : list.length === 1 ? list[0] : undefined;
      return go(page, e);
    }
    if (t.dataset.there) {
      const e = ENTRIES.find((x) => x.id === t.dataset.there);
      const page = e ? homeOf(e) : undefined;
      if (e && page) go(page, e);
      return;
    }
    if (t.dataset.seen && t instanceof HTMLInputElement) {
      const e = ENTRIES.find((x) => x.id === t.dataset.seen);
      if (e) markSeen(e, t.checked);
      return;
    }
    if (t.classList.contains('choice')) {
      const e = ENTRIES.find((x) => x.id === t.dataset.entry);
      const c = e?.values?.[Number(t.dataset.i)];
      if (e && c && c.value !== currentValue(e)) apply(e, c.value);
    }
  });

  knob.addEventListener('click', () => setOpen(!open));
  addEventListener(
    'keydown',
    (ev) => {
      if (ev.key !== '`' && !(ev.key === 'Escape' && open)) return;
      const t = ev.target as HTMLElement | null;
      if (t && (t.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName)) && ev.key === '`') return;
      if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
      ev.preventDefault();
      ev.stopPropagation();
      setOpen(ev.key === 'Escape' ? false : !open);
    },
    { capture: true },
  );

  (document.body ?? document.documentElement).appendChild(host);
  panel.hidden = !open;
  knob.setAttribute('aria-expanded', String(open));

  if (restore) {
    highlight = restore.entry ?? null;
    if (restore.y !== undefined) restoreScroll(restore.y);
    if (restore.go && restore.entry) {
      const e = ENTRIES.find((x) => x.id === restore!.entry);
      if (e?.anchor) {
        // found once the page has it, and put again a moment later in case the page's own start moved it (a room's
        // films and sticky scenes grow the page as they load); never after he scrolls
        let mine = true;
        addEventListener('wheel', () => (mine = false), { once: true, passive: true });
        addEventListener('touchstart', () => (mine = false), { once: true, passive: true });
        const t0 = performance.now();
        const find = (): void => {
          if (!mine) return;
          if (!scrollToAnchor(e.anchor!, false) && performance.now() - t0 < 6000) setTimeout(find, 200);
        };
        setTimeout(find, 300);
        setTimeout(find, 1800);
      }
    }
  }
  render();
  // the islands page switches islands in place (its arrows and keys): the panel follows the island in view
  setInterval(() => {
    if (key() !== lastKey) {
      highlight = null;
      status = '';
      render();
    }
  }, 1000);
  // for the checks (tools/review/board-check.mjs): choose(id, i, reload) applies an entry's i-th choice as a click does,
  // or, with reload, by the reload into the same view even where it could apply live (a fair before and after)
  const choose = (id: string, i: number, reload = false): boolean => {
    const e = ENTRIES.find((x) => x.id === id);
    const c = e?.values?.[i];
    if (!e || !c) return false;
    apply(e, c.value, reload);
    return true;
  };
  (window as unknown as { __reviewBoard?: unknown }).__reviewBoard = { open: () => setOpen(true), close: () => setOpen(false), key, entries: ENTRIES, render, choose };
}
