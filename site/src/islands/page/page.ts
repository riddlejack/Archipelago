// The islands page's one script (site/src/pages/lab/islands.astro): one island alive in the void, and the switch.
//
// The words are all in the page's HTML before this runs; this only chooses which room's words show. An island's
// code is asked for when it is chosen (load.ts), mounted on the page's one host with the engine's mountIsland, and
// disposed before the next is mounted: one renderer for the page's life (the manual, types.ts, MOUNTING).
//
// THE SWITCH. A choice (an arrow, a name, the left and right keys, a swipe on the words on a phone) marks the name
// and sets the address at once. Then, in order: the picture and the room's words go down to the void (FADE_MS; the
// host's opacity, over a page whose ground is the void's own gradient, so nothing flashes), the island is disposed,
// the next room's words come up, the next island is loaded and mounted unseen, and the picture comes up (FADE_MS).
// Only one island is ever mounted. A choice made during any of this is kept: the loop always ends on the last one
// chosen, and while the picture is down the words follow each choice at once. Reduced motion: no fade, a cut.
// An island that fails to load or mount leaves the void, one quiet line, and a switch that still works.
//
// THE DOOR. The "Enter <room>" control and the Enter key play the island's descent when the engine's handle has
// one (handle.descend, awaited, offered the room's cover for a cut: the manual, DESCENT, THE CUT) and then go to
// the room; without one they go straight there. What the window shows at the end (handle.arrival: his photograph
// on a cut, else the cover's colour) goes to the room in the arrival note, and the room opens on exactly that
// (Room.astro's arrival). Before it navigates, the door waits until the frame that shows that picture has been
// presented (presentMark), so the cut happens on this page and the navigation holds his photograph; navigating at
// once left the island's last 3D frame on screen and the cut fell on the room's first paint (the "pop" after Enter,
// tools/page-checks/enter.mjs). A click on the slab is the island's toy. `?door=click` makes a click on the slab the door
// instead, for comparison.
//
// THE FRAME. The words stand in the void and the island must never pass under them: frame.ts, after each mount.
// Then the page tells the engine where its words' band ends (ctx.frame.top) and, on an island with a sky dome,
// chooses the words' inks from the sky behind them (`?text=ink`, the default: dark ink on a light sky) or asks the
// engine to darken the sky toward the top edge under light words (`?text=veil`); frame.ts, inkTheWords.
//
// THE FALLBACK. Where the live island cannot be drawn (a phone, a browser with no WebGL2, a failed load or mount), its
// still or a short film of it stands in its place, and ?fallback=still|film forces it; a computer, however slow, keeps
// its live island. Enter on a picture plays a recording of the island's own descent where it has one; the door then
// goes as after a live descent. ?poster=1 shows the still while the island loads. All of it is fallback.ts, called at
// the lines marked with it.
//
// THE START VIEW. Each island opens where Jack put it (starts.ts: his copied lines, October 12), unless ?eye= or
// ?start=def says otherwise.
//
// THE INTRO FLIGHT (flight28; `?intro=0` without it): an island with a recorded intro opens on it instead of its poster, the
// island mounted unseen at the film's last pose, and is handed over to at the film's last frame (intro.ts).
//
// Hidden rooms (site/src/lib/live.ts) are left out of the switch unless the address names one.
// Address: ?island=<name> (abisko, australia, sand-to-sea, high-places, holy-cities, wyoming), ?door=click, ?text=veil,
// ?chrome=halo|shade|bar (the words' treatment and the keys on screen: chrome.ts), ?frame=off (each island as its thread framed it, words or no words), ?start=def (the island's own opening, not
// his start view), ?fail=<name> (that island's load fails: for the check), and the engine's and the islands' own
// switches.
// Checks: window.__islandsPage { state(), idle(), go(name) }; the engine's window.__island is the mounted island's.
import type { ArrivalShown, IslandHandle } from '../types';
import { clearTheWords, inkTheWords, wordsBand, type TextChoice } from './frame';
import { LOAD } from './load';
import { HIDDEN_ROOMS } from '../../lib/live';
import { COPIED, ORDER, PLACE, type IslandId } from './words';
import { engine, makeFallback } from './fallback';
import { withStart } from './starts';
import { chromeOf, wireKeys } from './chrome';
import { warmOpener, warmRoomFilm } from './warm-opener';
import { wireAbout } from './about';
import { makeIntro } from './intro';
import { startLabelInk } from './label-ink';

/** Each way, ms. The stylesheet's transitions read the same number (--fade). */
const FADE_MS = 400;

/** The descent is the engine's (types.ts, DESCENT): an island with `def.descent` has `handle.descend`. */
type Handle = IslandHandle;
/** What the room reads to open under the island's cover (Room.astro reads the same key). */
const ARRIVAL_KEY = 'island-arrival';
/** The longest the door waits for the descent's last picture to be on screen before it navigates, ms. */
const PRESENT_MS = 1000;
/** Where the browser has no Element Timing: animation frames, and ms, the door waits at the least (onScreen). */
const FALLBACK_FRAMES = 3;
const FALLBACK_MS = 100;
/** A 1x1 transparent GIF: the marker whose first paint Element Timing reports (onScreen). */
const MARK_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

// A tab left open across a deploy (or a rebuild of the review build) asks for code files the server no longer has:
// their names are hashed per build, so the island's code answers 404 and the page's own HTML is what is stale. The
// one cure is the page again: once per address in this tab, so a real outage never loops (r8-firstmove, October 13:
// Jack could not move at first until he reloaded the page).
const STALE_CODE = /dynamically imported module|Importing a module script failed|error loading dynamically imported module/i;
const RELOADED = 'islands-reloaded';
const staleCode = (e: unknown): boolean => e instanceof Error && STALE_CODE.test(e.message);
const reloadOnce = (): boolean => {
  try {
    if (sessionStorage.getItem(RELOADED) === location.href) return false;
    sessionStorage.setItem(RELOADED, location.href);
  } catch {
    return false;
  }
  location.reload();
  return true;
};
const frame = (): Promise<void> => new Promise((r) => requestAnimationFrame(() => r()));

/**
 * A marker for "this frame is on screen": a 1x1 transparent image, loaded now and kept out of the layout; `show()`,
 * called in the task that changes what the window shows, puts it in the layout, and resolves with the performance
 * time of the frame that first painted it once that frame has been presented (Element Timing reports an image's
 * first paint after the frame is on screen), so with the change made in the same task. Counting animation frames
 * is not enough: on a busy GPU the frame a change is made in reaches the screen 30 to 150 ms (three to six frames)
 * later (measured in headless Chrome, October 10). Where Element Timing is missing (Safari, Firefox):
 * FALLBACK_FRAMES animation frames and at least FALLBACK_MS. At most PRESENT_MS in any case (a hidden tab runs no
 * frames); null then.
 */
function presentMark(): { show: () => Promise<number | null>; drop: () => void } {
  const timed = typeof PerformanceObserver !== 'undefined' && (PerformanceObserver.supportedEntryTypes ?? []).includes('element');
  const mark = new Image(1, 1);
  mark.alt = '';
  mark.setAttribute('aria-hidden', 'true');
  mark.setAttribute('elementtiming', 'island-door');
  mark.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;pointer-events:none;display:none';
  mark.src = MARK_SRC;
  document.body.appendChild(mark);
  const show = async (): Promise<number | null> => {
    let observer: PerformanceObserver | null = null;
    const seen = timed
      ? new Promise<number>((done) => {
          observer = new PerformanceObserver((list) => {
            for (const e of list.getEntries() as (PerformanceEntry & { element?: Element | null; renderTime?: number; loadTime?: number })[]) {
              if (e.element === mark) done(e.renderTime || e.loadTime || performance.now());
            }
          });
          observer.observe({ type: 'element', buffered: true });
        })
      : Promise.all([(async () => { for (let i = 0; i < FALLBACK_FRAMES; i++) await frame(); })(), sleep(FALLBACK_MS)]).then(() => performance.now());
    mark.style.display = 'block';
    const at = await Promise.race([seen, sleep(PRESENT_MS).then(() => null)]);
    (observer as PerformanceObserver | null)?.disconnect();
    mark.remove();
    return at;
  };
  return { show, drop: () => mark.remove() };
}

export function startPage(): void {
  if (/[?&](diag|stats)(=|&|$)/.test(location.search)) void import('./diag').then((m) => m.startDiag()); // diag.ts: ?diag or ?diag=1, and ?stats=1 (the film's lines too)
  const host = document.getElementById('island');
  const words = document.querySelector<HTMLElement>('[data-words]');
  if (!host || !words) return;
  const root = document.documentElement;
  const baseTitle = document.title;
  const fault = document.querySelector<HTMLElement>('[data-fault]');
  const blocks = [...document.querySelectorAll<HTMLElement>('[data-room-words]')];
  /** what only some rooms have, in the void's foot: an island's own credit and its toy's prompt (words.ts) */
  const bits = [...document.querySelectorAll<HTMLElement>('[data-for-room]')];
  /** the islands whose prompt has been answered by a click on the slab in this visit to the page */
  const answered = new Set<string>();
  const links = [...document.querySelectorAll<HTMLAnchorElement>('[data-room-link]')];
  const q = new URLSearchParams(location.search);
  const doorClick = q.get('door') === 'click';
  // the words' treatment and the keys on screen (chrome.ts; ?chrome=halo|shade|bar): the page's light inks always
  const chrome = chromeOf(q);
  if (chrome !== 'ink') wireKeys(root);
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
  const fadeMs = (): number => (reduced.matches ? 0 : FADE_MS);
  root.style.setProperty('--fade', `${FADE_MS}ms`);

  // ?eye=<a copied view> (camera.ts) opens its island when the address names none
  const eyeIsland = /^\s*([a-z][a-z-]*)[\s_]/i.exec(q.get('eye') ?? '')?.[1]?.toLowerCase() ?? '';
  const asked = q.get('island') ?? eyeIsland;
  // the islands the switch goes through: all but the hidden (lib/live.ts), and a hidden one the address names
  const NAV: IslandId[] = ORDER.filter((id) => !HIDDEN_ROOMS.includes(id) || id === asked);
  const n = NAV.length;
  const at = (i: number): number => ((i % n) + n) % n;
  const first = NAV.indexOf(asked as IslandId);

  /** the last room chosen */
  let wanted = first < 0 ? 0 : first;
  /** the room whose island is mounted, or whose mount failed; null in between */
  let awake: number | null = null;
  let handle: Handle | null = null;
  /** the picture is up (the host is opaque, or on its way there) */
  let up = false;
  let running = false;
  /** "See it live" pressed while a run was going: the shown room mounted again when it ends */
  let againAsked = false;
  let entering = false;
  let failed = false;
  /** how far back the page moved the island's orbit to clear the words (frame.ts): 1 is not at all */
  let moved = 1;
  /** the words' inks (or veil) chosen for the island's sky (frame.ts) */
  let text: TextChoice | null = null;
  /** the mounted island's start view as a line (starts.ts, or ?eye=), for R: back to it */
  let startLine: string | null = null;
  /** the room whose words are up (the page's HTML shows the first before this runs); null while they are down */
  let said: number | null = wanted;
  let waiters: (() => void)[] = [];
  // fallback.ts: the island's still or film in its place where the live island cannot run well (and ?poster=1)
  const fb = makeFallback(host, q, {
    again: () => {
      if (entering) return;
      // (November 5) asked while a room loads (the switch's next picture): answered once that run ends, not lost
      if (running) { againAsked = true; return; }
      awake = null;
      up = false; // the picture stays up while the island loads behind it
      void run();
    },
  });
  // intro.ts: the intro flight over the island while it loads (not under ?intro=0)
  const intro = makeIntro(host, q);
  (window as unknown as { __intro?: unknown }).__intro = { state: () => intro.state() };
  // about.ts: the room's "How this was made" panel over the island, and its match
  const about = wireAbout({
    current: () => (awake !== null && awake === wanted && up && !running && !entering ? NAV[awake] : null),
    handle: () => handle,
    take: () => intro.giveWay(),
  });

  // ---- what shows
  const mark = (i: number): void => {
    for (const a of links) {
      if (a.dataset.roomLink === NAV[i]) a.setAttribute('aria-current', 'true');
      else a.removeAttribute('aria-current');
    }
    root.dataset.island = NAV[i];
    // the tab says where the visitor is before the page's own title: the island's place, as the strip names it
    // (Model 1, words.ts PLACE), or with ?isl=r10 the room's name as before
    const name = root.dataset.isl === 'r10' ? links.find((a) => a.dataset.roomLink === NAV[i])?.textContent?.trim() : PLACE[NAV[i]];
    if (name) document.title = `${name} · ${baseTitle}`;
    const u = new URL(location.href);
    if (u.searchParams.get('island') !== NAV[i]) {
      u.searchParams.set('island', NAV[i]);
      history.replaceState(history.state, '', u);
    }
  };
  /** The room's own bits in the foot, for room i: its credit; its prompt's place always (so the island is cleared
   *  of it, frame.ts), the prompt itself only while its island is up and the slab has not been clicked. */
  const showBits = (i: number | null): void => {
    for (const b of bits) {
      b.hidden = i === null || b.dataset.forRoom !== NAV[i];
      if (b.dataset.prompt === undefined) continue;
      const on = !b.hidden && up && awake === i && !answered.has(NAV[i!]);
      b.toggleAttribute('data-off', !on);
    }
  };
  /** The room's words (and its bits), coming up out of the void, or going down into it. */
  const fade = (on: boolean): void => {
    for (const el of [words, ...bits]) {
      if (on) {
        el.style.transition = 'none';
        el.style.opacity = '0';
        void el.offsetWidth;
        el.style.transition = '';
      }
      el.style.opacity = on ? '1' : '0';
    }
  };
  const say = (i: number): void => {
    if (said === i) return;
    said = i;
    for (const b of blocks) b.hidden = b.dataset.roomWords !== NAV[i];
    showBits(i);
    fade(true);
  };
  const setFault = (on: boolean): void => {
    failed = on;
    if (fault) fault.hidden = !on;
    root.toggleAttribute('data-fault', on); // the loading line goes (islands.astro)
  };
  const hrefOf = (i: number): string =>
    blocks.find((b) => b.dataset.roomWords === NAV[i])?.querySelector<HTMLAnchorElement>('[data-enter]')?.href ?? `/photography/${NAV[i]}/`;

  // ---- the switch
  const sleepIsland = async (): Promise<void> => {
    about.dismiss();
    intro.cancel();
    const h = handle;
    handle = null;
    awake = null;
    // the page's own inks again, until the next island's sky says otherwise
    root.style.removeProperty('--ink');
    root.style.removeProperty('--ink-muted');
    text = null;
    if (h) {
      try {
        await h.dispose();
      } catch (e) {
        console.error(e);
      }
    }
  };

  /** islands whose mount has failed once in this visit (and been tried again) */
  const retried = new Set<number>();
  async function run(): Promise<void> {
    if (running) return;
    running = true;
    try {
      while (awake !== wanted) {
        if (up) {
          host!.style.opacity = '0';
          fade(false);
          said = null;
          up = false;
          delete root.dataset.live;
          await sleep(fadeMs());
        }
        await sleepIsland();
        const target = wanted;
        say(target);
        setFault(false);
        if (fb.wants(NAV[target])) {
          const shown = await fb.show(NAV[target]); // fallback.ts: its picture, in place of the island
          if (wanted !== target) continue;
          awake = target;
          if (!shown) setFault(true);
          else {
            await frame();
            host!.style.opacity = '1';
            up = true;
            window.dispatchEvent(new Event('islands:up'));
            await sleep(fadeMs());
          }
          continue;
        }
        // intro.ts: the intro's first frame in place of the poster, its film asked for
        const introOn = intro.has(NAV[target]);
        let introHeld = false;
        fb.beforeMount(NAV[target], introOn ? { poster: false } : undefined);
        if (introOn) intro.begin(NAV[target]);
        try {
          if (q.get('fail') === NAV[target]) throw new Error(`islands page: ${NAV[target]} was asked to fail (?fail)`);
          const woken = await LOAD[NAV[target]](q);
          withStart(NAV[target], woken.def, q); // his start view (starts.ts)
          // under its intro the island opens where the film ends (intro.ts)
          if (introOn) woken.def.camera = { ...woken.def.camera, start: intro.endLine(NAV[target]) ?? undefined, driftPeriod: 0 };
          startLine = woken.def.camera?.start ?? null;
          if (wanted !== target) continue; // chosen again while its code came: nothing was mounted
          // the def's own words, where its variant differs from words.ts (types.ts, IslandDef.words); a prompt of
          // null counts as answered, so it never shows
          const own = woken.def.words;
          if (own) {
            const id = NAV[target];
            const glance = blocks.find((b) => b.dataset.roomWords === id)?.querySelector('.room__glance');
            if (glance && own.glance !== undefined) glance.textContent = own.glance;
            for (const b of bits) {
              if (b.dataset.forRoom !== id || b.dataset.prompt === undefined) continue;
              if (own.prompt === null) answered.add(id);
              else if (own.prompt !== undefined) b.textContent = own.prompt;
            }
          }
          // a phone gone live mounts at the governor's floor (FLOOR_TIER, governor.ts) and climbs if it holds
          const h: Handle = await (await engine()).mountIsland(host!, woken.def, fb.liveOnPhone() ? { startTier: 'floor' } : undefined);
          handle = h;
          awake = target;
          // the arrows are this page's switch (left and right; up and down do nothing here): W A S D travel
          h.ctx.rig.arrows = false;
          // the engine fades its canvas in by itself; here the host carries the fade, so the canvas is simply there
          const canvas = host!.querySelector('canvas');
          // intro.ts: the canvas drawn unseen under the film until its last frame, then the keys come up
          introHeld = introOn && intro.reveal(NAV[target], h, () => {
            if (handle !== h) return;
            root.dataset.live = '';
            // the arrows' next posters once the film has handed over, not under it (November 5, speed)
            fb.warmPosters([NAV[(target + 1) % NAV.length], NAV[(target + NAV.length - 1) % NAV.length]]);
          });
          if (canvas && (introHeld || !fb.reveal(canvas))) {
            canvas.style.transition = 'none';
            canvas.style.opacity = '1';
          }
          // the island out from under the words through its whole turn (frame.ts)
          moved = q.get('frame') === 'off' ? 1 : clearTheWords(h);
          // the words' band for the engine, and the words' inks on a coloured sky (frame.ts; ?text=ink|veil)
          h.ctx.frame.top = wordsBand();
          if (chrome === 'ink') {
            text = inkTheWords(h, q.get('text') === 'veil' ? 'veil' : 'ink');
            if (text.mode !== 'none') h.ctx.requestFrame();
          }
          if (doorClick) {
            h.onPick((e) => {
              if (e.type === 'up' && e.point) void enter();
            });
          } else woken.wire?.(h);
          // the toy's prompt goes at the first click on the slab, for the rest of this visit to the page
          const id = NAV[target];
          h.onPick((e) => {
            if (e.type !== 'up' || !(e.point || e.water) || answered.has(id)) return;
            answered.add(id);
            if (awake !== null && NAV[awake] === id) showBits(awake);
          });
        } catch (e) {
          console.error(e);
          if (staleCode(e) && reloadOnce()) return;
          await sleepIsland();
          host!.replaceChildren(); // a canvas a failed mount may have left
          // any other failure: once more before the picture stands in (a refresh cured his, October 13)
          if (wanted === target && !retried.has(target)) {
            retried.add(target);
            continue;
          }
          if (wanted === target && !fb.failed(NAV[target])) {
            awake = target; // nothing more to try for this room (and no picture of it): the void, and one line
            setFault(true);
          }
          continue;
        }
        if (wanted !== target) continue; // chosen again while it was mounting: it never shows
        try {
          sessionStorage.removeItem(RELOADED);
        } catch {
          /* no storage */
        }
        await frame();
        host!.style.opacity = '1';
        up = true;
        if (!introHeld) root.dataset.live = ''; // the island answers the hand now: the key caps come up (islands.astro)
        window.dispatchEvent(new Event('islands:up')); // the strip's loops may load now (components/island-strip.ts)
        if (!introHeld) fb.warmPosters([NAV[(target + 1) % NAV.length], NAV[(target + NAV.length - 1) % NAV.length]]); // the arrows' next (under an intro: at its hand-over)
        showBits(target);
        await sleep(fadeMs());
      }
    } finally {
      running = false;
      const w = waiters;
      waiters = [];
      for (const fn of w) fn();
      if (againAsked && !entering && fb.state().reason) { againAsked = false; awake = null; up = false; }
      againAsked = false;
      if (awake !== wanted) void run();
    }
  }

  const choose = (i: number): void => {
    if (entering) return;
    const next = at(i);
    if (next === wanted && failed && !running) awake = null; // the same room again after a failure: once more
    else if (next === wanted) return;
    wanted = next;
    mark(wanted);
    // the picture is down: the words follow the choice at once (an arrow pressed while an island loads answers)
    if (!up) {
      say(wanted);
      setFault(false);
    }
    void run();
  };

  // ---- the door
  async function enter(): Promise<void> {
    if (entering || about.open) return;
    entering = true;
    root.dataset.entering = '';
    const href = hrefOf(wanted);
    // (p-next) a descent onto a colour: the room's opener asked for and decoded on the way down (warm-opener.ts)
    const words = blocks.find((b) => b.dataset.roomWords === NAV[wanted]);
    warmOpener({ srcset: words?.dataset.openerSrcset, sizes: words?.dataset.openerSizes });
    warmRoomFilm(href); // (wyfilm2) the Wyoming room's first-scroll film
    let colour: string | undefined;
    let shown: ArrivalShown | null = null;
    /** when the window first showed the arrival (Date time), when known */
    let presentedAt: number | null = null;
    let mark: ReturnType<typeof presentMark> | null = null;
    try {
      // R's dip to the start view, still under way: the door waits for it, so the descent starts from the start view
      // with the picture up. November 3: the dip left the host at 0 when the door was pressed during it, and the whole
      // descent ran unseen (STATE-AUDIT-2026-11-03.md, 10).
      if (homing) await homing;
      if (handle?.descend && awake === wanted && up) {
        // the intro flight, if it still holds the island, gives way now (intro.ts, giveWay): the descent is seen, and
        // the film's hand-over no longer writes the eye or the lock under it
        intro.giveWay();
        // the words go down into the void as the island's cover closes (the last third of the descent)
        const ms = reduced.matches ? 400 : (handle.ctx.def.descent?.seconds ?? 3.5) * 1000;
        const voidWords = document.querySelector<HTMLElement>('[data-void]');
        if (voidWords) {
          voidWords.style.transition = reduced.matches ? `opacity ${ms}ms ease` : `opacity ${Math.round(ms * 0.3)}ms ease ${Math.round(ms * 0.6)}ms`;
          voidWords.style.opacity = '0';
        }
        // the room's cover, for a cut whose descent names no photograph of its own (islands.astro, data-cover)
        const [id, w, h] = (blocks.find((b) => b.dataset.roomWords === NAV[wanted])?.dataset.cover ?? '').split(' ');
        mark = presentMark();
        await handle.descend(id ? { id, size: [Number(w), Number(h)] } : undefined);
        shown = handle.arrival?.() ?? null;
        colour = handle.ctx.def.descent?.colour;
        // The engine lays his photograph (or the colour) over the window in the frame its descent lands, and the
        // descent resolves in that same task. Navigating there and then, that frame never reaches the screen: the
        // browser holds the island's last 3D frame through the navigation and the cut lands on the room's first
        // paint instead, a jump at the moment the page changes (tools/page-checks/enter.mjs, "pop"). So the door
        // waits until the frame with the cut has been presented (presentMark): the cut happens here, on the
        // island's page, and the navigation holds his photograph. The room's hold counts from that frame.
        const at = await mark.show();
        if (at !== null) presentedAt = Date.now() - (performance.now() - at);
      } else if (!handle && awake === wanted && up) {
        // fallback.ts: on its picture, its recorded descent (or his photograph's fade); then, as above, the door
        // waits for the frame with his photograph to be presented (fb.door lays it in the task it resolves in)
        mark = presentMark();
        shown = await fb.door(NAV[wanted]);
        const at = shown ? await mark.show() : (mark.drop(), null);
        if (at !== null) presentedAt = Date.now() - (performance.now() - at);
      }
    } catch (e) {
      mark?.drop();
      console.error(e);
    }
    // The room opens on what the window shows (Room.astro, the arrival): which room, his photograph (its id, the
    // source drawn, its crop and its mean tone) or the cover's colour, and when.
    try {
      const path = new URL(href, location.href).pathname;
      const t = Math.min(Date.now(), presentedAt ?? Date.now());
      if (shown?.photo) sessionStorage.setItem(ARRIVAL_KEY, JSON.stringify({ path, photo: shown.photo, src: shown.src, position: shown.position, tone: shown.tone, t }));
      else if (shown?.colour ?? colour) sessionStorage.setItem(ARRIVAL_KEY, JSON.stringify({ path, colour: shown?.colour ?? colour, t }));
    } catch {
      /* no storage: the room opens as it always does */
    }
    location.assign(href);
  }
  /** The eye back at the island's start view: the picture dips to the void and comes up there (a cut under reduced
   *  motion). The engine's setPose ends any movement the hand had started. The dip runs to its end even when the door
   *  is pressed during it: the door waits for it (enter), so nothing here is written under a descent. */
  let homing: Promise<void> | null = null;
  function home(): void {
    const h = handle;
    const line = startLine;
    if (homing || !h || !line) return;
    homing = (async () => {
      try {
        const dip = reduced.matches ? 0 : 180;
        host!.style.transition = `opacity ${dip}ms ease-in-out`;
        host!.style.opacity = '0';
        await sleep(dip);
        if (handle === h) h.setPose(line);
        await frame();
        if (handle === h) host!.style.opacity = '1';
        await sleep(dip + 40);
        host!.style.transition = '';
      } finally {
        homing = null;
      }
    })();
  }

  // back from the room by the browser's own Back, the page as it was left: the door opens again
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    entering = false;
    delete root.dataset.entering;
    const voidWords = document.querySelector<HTMLElement>('[data-void]');
    if (voidWords) voidWords.style.transition = voidWords.style.opacity = '';
    void handle?.ascend?.();
    fb.back();
  });

  // ---- hands
  const plain = (e: MouseEvent): boolean => e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
  for (const a of links) {
    a.addEventListener('click', (e) => {
      if (!plain(e)) return;
      e.preventDefault();
      const i = NAV.indexOf(a.dataset.roomLink as IslandId);
      if (i >= 0) choose(i);
    });
  }
  // the islands strip and ring (components/IslandStrip.astro, IslandRing.astro): a pointer resting on an island asks
  // for its poster, so a click on it shows the poster at once while its island loads
  for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-isle][data-room-link]')) {
    a.addEventListener('pointerenter', () => {
      const id = a.dataset.isle as IslandId;
      if (NAV.includes(id) && id !== NAV[wanted]) fb.warmPosters([id]);
    });
  }
  document.querySelector('[data-prev]')?.addEventListener('click', () => choose(wanted - 1));
  document.querySelector('[data-next]')?.addEventListener('click', () => choose(wanted + 1));
  for (const a of document.querySelectorAll<HTMLAnchorElement>('[data-enter]')) {
    a.addEventListener('click', (e) => {
      if (!plain(e)) return;
      e.preventDefault();
      void enter();
    });
  }
  window.addEventListener('keydown', (e) => {
    // while the About panel is open its keys are its own (about.ts): no switch, no door, no R
    if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || about.open) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      choose(wanted - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      choose(wanted + 1);
    } else if (e.code === 'KeyR' && !e.repeat && !e.shiftKey) {
      // R: back to the start view, through a short dip to the void (a visitor who has flown off and lost the island)
      if (!handle || !startLine || entering || running) return;
      e.preventDefault();
      home();
    } else if (e.key === 'Enter') {
      // on a link or a button the key is that control's own
      if ((e.target as Element | null)?.closest?.('a, button')) return;
      e.preventDefault();
      void enter();
    }
  });

  // A phone: a swipe left or right on the words under the island switches (the strip takes touches only at phone
  // width, islands.astro); a drag on the island itself still orbits, as everywhere.
  const strip = document.querySelector<HTMLElement>('[data-strip]');
  if (strip) {
    let from: { id: number; x: number; y: number } | null = null;
    let swiped = false;
    strip.addEventListener('pointerdown', (e) => {
      from = { id: e.pointerId, x: e.clientX, y: e.clientY };
      swiped = false;
    });
    strip.addEventListener('pointerup', (e) => {
      if (!from || from.id !== e.pointerId) return;
      const dx = e.clientX - from.x;
      const dy = e.clientY - from.y;
      from = null;
      if (Math.abs(dx) < 40 || Math.abs(dx) < 1.5 * Math.abs(dy)) return;
      swiped = true;
      choose(wanted + (dx < 0 ? 1 : -1));
    });
    strip.addEventListener('pointercancel', () => (from = null));
    // the click that ends a swipe is not a press on the control it ended over
    strip.addEventListener(
      'click',
      (e) => {
        if (!swiped) return;
        swiped = false;
        e.preventDefault();
        e.stopPropagation();
      },
      true,
    );
  }

  // ---- the copy-view key (C, camera.ts): "View copied" for about a second and a half, under the foot's last line,
  // in its own type (the engine's own line is not shown when the page takes the event)
  const foot = document.querySelector<HTMLElement>('.foot');
  let copiedNote: HTMLParagraphElement | null = null;
  let copiedTimer: ReturnType<typeof setTimeout> | null = null;
  window.addEventListener('island:view-copied', (e) => {
    if (!foot) return;
    e.preventDefault();
    if (!copiedNote) {
      copiedNote = document.createElement('p');
      copiedNote.setAttribute('role', 'status');
      copiedNote.textContent = COPIED;
      // under the foot, out of its flow: the words above it never move
      copiedNote.style.cssText = 'position:absolute;right:0;top:100%;margin-top:6px;white-space:nowrap;color:var(--ink);opacity:0;transition:opacity 0.2s ease';
      foot.appendChild(copiedNote);
    }
    copiedNote.style.opacity = '1';
    if (copiedTimer !== null) clearTimeout(copiedTimer);
    copiedTimer = setTimeout(() => {
      if (copiedNote) copiedNote.style.opacity = '0';
    }, 1500);
  });

  // ---- the explainer's cards (explainer.ts): the island holds still under them while they are open, so the card's own
  // island or film has the GPU to itself; it takes up where it was when they close. The event's detail is answered with
  // the island's tier (null with none mounted): the card's live island goes only where this one holds a high tier.
  let held: Handle | null = null;
  window.addEventListener('islands:hold', (e) => {
    const d = (e as CustomEvent<{ on: boolean; tier?: number | null }>).detail;
    const on = d?.on === true;
    if (on) d.tier = handle ? handle.governor.settled().tier : null;
    if (on && !held && handle) {
      held = handle;
      held.pause();
    } else if (!on && held) {
      held.resume();
      held = null;
    }
  });

  // ---- the label's ink read from the island behind it, where a label's treatment is auto (St Peter's; ?labelink=auto
  // for all): label-ink.ts
  if (root.dataset.labelink === 'auto' || (!root.dataset.labelink && document.querySelector('.room__label[data-treat="auto"]'))) startLabelInk(() => handle);

  // ---- checks
  (window as unknown as { __islandsPage?: unknown }).__islandsPage = {
    state: () => ({ wanted: NAV[wanted], awake: awake === null ? null : NAV[awake], mounted: !!handle, up, running, entering, failed, moved, descent: !!handle?.descend, text, band: handle?.ctx.frame.top ?? 0 }),
    idle: (): Promise<void> => (running ? new Promise<void>((r) => waiters.push(r)) : Promise.resolve()),
    go: (name: IslandId) => {
      const i = NAV.indexOf(name);
      if (i >= 0) choose(i);
    },
  };

  // ---- the first island wakes by itself
  mark(wanted);
  for (const b of blocks) b.hidden = b.dataset.roomWords !== NAV[wanted];
  showBits(wanted);
  void run();
}
