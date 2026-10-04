// The cover stage's client code (_Stage.astro, _Viewer.astro; the data is the page's payload, written by
// _stage-covers.ts). Without it the first screen is complete: the first cover, and every name a plain link.
//
// - The stage plays itself: the first cover holds `holdFirst`, the others `hold`, in order, round again. A change is
//   a crossfade of whole scenes (ground, photograph, caption) begun only once the incoming photograph has decoded.
//   The clock is the thin line under the name in the rail: it fills as the cover's time runs, and stops with it.
// - Resting the pointer on a name (or focusing it with the keyboard, or tapping it) puts that cover on stage and
//   stops the clock; it runs again `resume` after the pointer has left the list and the photograph. On the
//   photograph it is the pointer's movement that holds the clock (someone is about to click what they see): a
//   pointer that merely lies there, as it may when the page opens, lets the stage play. The clock also stops while
//   the page is hidden or the stage is off screen, under reduced motion, and on a phone (under 960 px), where the
//   covers are stacked and the ground follows the one in view.
// - A door's photograph and name are links to its room. A photograph in place opens in the viewer.
// - Every change of cover is announced on `document` as `home:cover`, detail { id, place }, when it begins, the first
//   one included; the cover on stage is also readable at any time as data-cover and data-place on [data-home-stage].
// - The globe in the rail (_Globe.astro, _globe.ts) is the stage's to mount: its script is a chunk of its own, asked
//   for only once the first cover has painted, on a wide window. It is mounted on the place of the cover then on
//   stage (data-place) and turns on every `home:cover`; its accent is the stage's --accent, which it reads itself.
//   Until then, and with scripts off, its box stands empty at its full size with its line under it.
// - Debug: ?cover=<stage id> pins a cover with the clock stopped; ?play=0 stops the clock.
import type { Globe } from './_globe';
import type { ClientCover, StagePayload } from './_stage-covers';

const DESKTOP = '(min-width: 960px)';
const REDUCE = '(prefers-reduced-motion: reduce)';
/** A pointer crossing a name on its way elsewhere stages nothing: it has to rest this long, ms. */
const DWELL_MS = 90;
/** How long a row's mark takes to fade (the stylesheet's), after which the line it carried is emptied: ms. */
const MARK_MS = 450;
/** A pointer on the photograph counts as moving until it has been still this long: ms. */
const STILL_MS = 250;
/** The stage counts as on screen while at least this share of it is. */
const ON_SCREEN = 0.2;

type By = 'clock' | 'pointer' | 'viewer' | 'pin';
type HoldKey = 'list' | 'photo' | 'focus' | 'viewer';
/** What opened the viewer: a name in the rail, or a photograph. */
type Opener = 'row' | 'photo';

export function mountStage(): void {
  const root = document.querySelector<HTMLElement>('[data-home-stage]');
  const raw = root?.querySelector('[data-stage-payload]')?.textContent;
  if (!root || !raw) return;
  const data = JSON.parse(raw) as StagePayload;
  const covers = data.covers;
  const n = covers.length;
  const scenes = covers.map((c) => root.querySelector<HTMLElement>(`[data-scene="${c.id}"]`));
  const rows = covers.map((c) => root.querySelector<HTMLElement>(`[data-row="${c.id}"]`));
  const list = root.querySelector<HTMLElement>('[data-stage-list]');
  const stageEl = root.querySelector<HTMLElement>('[data-stage]');
  if (!n || !list || !stageEl || scenes.some((s) => !s) || rows.some((r) => !r)) return;
  const scene = (i: number) => scenes[i]!;
  const imgs = scenes.map((s) => s!.querySelector<HTMLImageElement>('img')!);
  const fills = rows.map((r) => r!.querySelector<HTMLElement>('[data-fill]')!);
  const links = rows.map((r) => r!.querySelector<HTMLAnchorElement>('a')!);

  const desktop = window.matchMedia(DESKTOP);
  const reduce = window.matchMedia(REDUCE);
  const params = new URLSearchParams(window.location.search);
  const pinIndex = covers.findIndex((c) => c.id === params.get('cover'));
  const pinned = pinIndex >= 0 || params.get('play') === '0';

  let current = 0;
  let token = 0;

  // --- photographs: nothing but the first loads until it is asked for --------------------------------------------
  function load(i: number): Promise<void> {
    const img = imgs[i];
    if (scene(i).dataset.state === 'idle') scene(i).dataset.state = 'hid';
    if (img.loading !== 'eager') img.loading = 'eager';
    if (img.complete) return Promise.resolve();
    return new Promise((res) => {
      const done = (): void => {
        img.removeEventListener('load', done);
        img.removeEventListener('error', done);
        res();
      };
      img.addEventListener('load', done);
      img.addEventListener('error', done);
    });
  }
  /** Loaded and decoded: it can be shown without a frame of bare ground or a half-drawn picture. */
  async function ready(i: number): Promise<void> {
    await load(i);
    try {
      await imgs[i].decode();
    } catch {
      // a photograph that cannot be decoded is shown as far as it goes, on its own colour
    }
  }

  // --- scenes: a stack, bottom to top; the bottom one is whole, each above it is arriving or leaving -------------
  let stack: number[] = [0];
  const fades = new Map<number, Animation>();
  const arriving = new Map<number, number>();
  const noFade = (): boolean => reduce.matches || !desktop.matches;
  const restack = (): void => stack.forEach((i, k) => (scene(i).style.zIndex = String(k + 1)));
  function hide(i: number): void {
    const a = fades.get(i);
    fades.delete(i);
    delete scene(i).dataset.arriving;
    scene(i).dataset.state = 'hid';
    scene(i).style.zIndex = '';
    // hidden first, then the fade let go: a fade held at its end must not outlive the scene's turn
    a?.cancel();
  }
  function fadeTo(i: number, to: 0 | 1, instant: boolean): void {
    const el = scene(i);
    const from = el.dataset.state === 'on' ? Number(getComputedStyle(el).opacity) : 0;
    fades.get(i)?.cancel();
    fades.delete(i);
    el.dataset.state = 'on';
    const done = (): void => {
      if (to === 1) {
        fades.get(i)?.cancel();
        fades.delete(i);
        // a scene that has fully arrived covers everything under it
        const k = stack.indexOf(i);
        if (k > 0) {
          stack.slice(0, k).forEach(hide);
          stack = stack.slice(k);
          restack();
        }
      } else {
        hide(i);
        stack = stack.filter((x) => x !== i);
      }
    };
    window.clearTimeout(arriving.get(i));
    delete el.dataset.arriving;
    if (instant || from === to) return done();
    const a = el.animate([{ opacity: from }, { opacity: to }], { duration: data.fade * Math.abs(to - from), easing: 'ease-in-out', fill: 'forwards' });
    fades.set(i, a);
    // For the first half of its arrival a click still belongs to the photograph under it, the one mostly seen.
    if (to === 1 && from < 0.5) {
      el.dataset.arriving = '';
      arriving.set(i, window.setTimeout(() => delete el.dataset.arriving, (data.fade * Math.abs(to - from)) / 2));
    }
    a.finished.then(
      () => {
        if (fades.get(i) === a) done();
      },
      () => {},
    );
  }
  function show(i: number, instant: boolean): void {
    const k = stack.indexOf(i);
    if (k >= 0) stack.slice(k + 1).forEach((j) => fadeTo(j, 0, instant));
    else {
      stack.push(i);
      restack();
    }
    fadeTo(i, 1, instant);
  }
  /** Every fade ended where it was going: the cover on stage whole, nothing else shown. */
  function settle(): void {
    for (const a of fades.values()) a.cancel();
    fades.clear();
    scenes.forEach((s, i) => {
      delete s!.dataset.arriving;
      if (i === current) s!.dataset.state = 'on';
      else if (s!.dataset.state !== 'idle') s!.dataset.state = 'hid';
      s!.style.zIndex = '';
    });
    stack = [current];
    restack();
  }

  // --- the rail's mark, the grounds, the announcement -------------------------------------------------------------
  function mark(i: number): void {
    rows.forEach((r, k) => {
      r!.toggleAttribute('data-active', k === i);
      if (k === i) links[k].setAttribute('aria-current', 'true');
      else links[k].removeAttribute('aria-current');
    });
    const c = covers[i];
    root!.style.setProperty('--accent', c.accent);
    root!.style.setProperty('--ambient', c.ground);
    root!.dataset.cover = c.id;
    root!.dataset.place = c.place;
    // what shows above the page when it is pulled down: the top of the cover's ground (on a phone, the flat ground)
    const top = desktop.matches ? c.topHex : c.groundHex;
    document.documentElement.style.backgroundColor = top;
    document.querySelector<HTMLMetaElement>('meta[name="theme-color"]')?.setAttribute('content', top);
  }
  const announce = (i: number): void => {
    document.dispatchEvent(new CustomEvent('home:cover', { detail: { id: covers[i].id, place: covers[i].place } }));
  };

  // --- the globe: asked for after the first paint, mounted where the stage is, turned by every change -------------
  const globeHost = root.querySelector<HTMLElement>('[data-globe]');
  let globe: Globe | null = null;
  let globeAsked = false;
  async function askGlobe(): Promise<void> {
    if (globeAsked || !globeHost || !desktop.matches) return;
    globeAsked = true;
    try {
      const m = await import('./_globe');
      // (the cover may have changed while the script was on its way)
      globe = m.mountGlobe(globeHost, { ...m.globeOptions(globeHost), place: root!.dataset.place });
    } catch {
      // the first screen is whole without it; a later change of mode asks again
      globeAsked = false;
    }
  }
  document.addEventListener('home:cover', (e) => globe?.setPlace((e as CustomEvent<{ place: string }>).detail.place));

  // --- the clock: the line under the name on stage ------------------------------------------------------------------
  const clocks: (Animation | null)[] = covers.map(() => null);
  const hold: Record<HoldKey, boolean> = { list: false, photo: false, focus: false, viewer: false };
  let held = false;
  let resumeTimer = 0;
  let hidden = document.hidden;
  let onScreen = true;
  const mayPlay = (): boolean => data.autoplay && !pinned && desktop.matches && !reduce.matches;
  const running = (): boolean => mayPlay() && !held && !hidden && onScreen;

  function setClock(i: number): void {
    clocks.forEach((a, k) => {
      if (!a || k === i) return;
      // the row that was on stage keeps its line while its mark fades, then it is emptied
      if (a.playState === 'running') a.pause();
      window.setTimeout(() => {
        if (clocks[k] !== a) return;
        a.cancel();
        clocks[k] = null;
      }, MARK_MS);
    });
    clocks[i]?.cancel();
    clocks[i] = null;
    if (!mayPlay()) return;
    const a = fills[i].animate([{ transform: 'scaleX(0)' }, { transform: 'scaleX(1)' }], { duration: i === 0 ? data.holdFirst : data.hold, easing: 'linear', fill: 'forwards' });
    a.pause();
    a.onfinish = () => {
      if (clocks[i] === a) advance();
    };
    clocks[i] = a;
    sync();
  }
  function advance(): void {
    if (running()) void goTo((current + 1) % n, 'clock');
  }
  function sync(): void {
    const a = clocks[current];
    if (!a) return;
    if (!running()) {
      if (a.playState === 'running') a.pause();
    } else if (a.playState === 'finished') advance();
    else a.play();
  }
  function setHold(k: HoldKey, v: boolean): void {
    if (hold[k] === v) return;
    hold[k] = v;
    window.clearTimeout(resumeTimer);
    if (hold.list || hold.photo || hold.focus || hold.viewer) {
      held = true;
      sync();
    } else if (held) {
      resumeTimer = window.setTimeout(() => {
        held = false;
        sync();
      }, data.resume);
    }
  }

  // --- a change of cover ------------------------------------------------------------------------------------------
  async function goTo(i: number, by: By, instant = false): Promise<void> {
    const my = ++token;
    if (i === current) return;
    await ready(i);
    if (my !== token) return;
    // a change the clock asked for waits if the pointer took over meanwhile; sync() asks again
    if (by === 'clock' && !running()) return;
    current = i;
    mark(i);
    show(i, instant || noFade());
    announce(i);
    setClock(i);
    if (desktop.matches) void load((i + 1) % n);
  }

  // --- the pointer, the keyboard, a tap ---------------------------------------------------------------------------
  list.addEventListener('pointerenter', () => setHold('list', true));
  list.addEventListener('pointerleave', () => setHold('list', false));
  list.addEventListener('focusin', (e) => {
    if ((e.target as Element).matches(':focus-visible')) setHold('focus', true);
  });
  list.addEventListener('focusout', (e) => {
    if (!list.contains(e.relatedTarget as Node | null)) setHold('focus', false);
  });
  // The photograph: movement on it holds the clock; leaving it, or lying still on it, lets go.
  let stillTimer = 0;
  let last = { x: NaN, y: NaN };
  const offPhoto = (): void => {
    window.clearTimeout(stillTimer);
    setHold('photo', false);
  };
  stageEl.addEventListener('pointermove', (e) => {
    if (e.clientX === last.x && e.clientY === last.y) return;
    last = { x: e.clientX, y: e.clientY };
    if (!(e.target as Element).closest('.photo__open')) return offPhoto();
    window.clearTimeout(stillTimer);
    setHold('photo', true);
    stillTimer = window.setTimeout(offPhoto, STILL_MS);
  });
  stageEl.addEventListener('pointerleave', offPhoto);

  rows.forEach((row, i) => {
    let dwell = 0;
    // a first tap on a touch screen puts the cover on stage; the second follows the link
    let firstTap = false;
    row!.addEventListener('pointerenter', (e) => {
      window.clearTimeout(dwell);
      if (e.pointerType === 'mouse') dwell = window.setTimeout(() => void goTo(i, 'pointer'), DWELL_MS);
      else void goTo(i, 'pointer');
    });
    row!.addEventListener('pointerleave', () => window.clearTimeout(dwell));
    row!.addEventListener('pointerdown', (e) => (firstTap = e.pointerType !== 'mouse' && current !== i), { passive: true });
    links[i].addEventListener('focus', () => {
      if (links[i].matches(':focus-visible')) void goTo(i, 'pointer');
    });
    links[i].addEventListener('click', (e) => {
      if (firstTap) {
        firstTap = false;
        e.preventDefault();
        return;
      }
      if (covers[i].kind === 'photo') openViewer(e, i, 'row');
    });
  });
  scenes.forEach((s, i) => {
    const a = s!.querySelector<HTMLAnchorElement>('a[data-open]');
    a?.addEventListener('click', (e) => openViewer(e, i, 'photo'));
  });

  // --- the viewer ---------------------------------------------------------------------------------------------------
  const dlg = document.querySelector<HTMLDialogElement>('[data-home-viewer]');
  const viewer = dlg
    ? makeViewer(dlg, covers, {
        // the stage behind the viewer follows it, so closing lands on the photograph that was open
        show: (i) => void goTo(i, 'viewer', true),
        open: () => setHold('viewer', true),
        close: () => setHold('viewer', false),
        // focus goes back where it came from, on the cover the viewer ended on: its name in the rail, or its photograph
        back: (from) => (from === 'row' && desktop.matches ? links[current] : scene(current).querySelector<HTMLElement>('.photo__open')),
      })
    : null;
  function openViewer(e: MouseEvent, i: number, from: Opener): void {
    if (!viewer || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    viewer.open(i, from);
  }

  // --- when the stage may play --------------------------------------------------------------------------------------
  document.addEventListener('visibilitychange', () => {
    hidden = document.hidden;
    sync();
  });
  if ('IntersectionObserver' in window) {
    new IntersectionObserver(
      (entries) => {
        const e = entries[entries.length - 1];
        onScreen = e.isIntersecting && e.intersectionRatio >= ON_SCREEN;
        sync();
      },
      { threshold: [0, ON_SCREEN] },
    ).observe(stageEl);
    // On a phone the covers are stacked: the ground and the announcement follow the one crossing the middle of the screen.
    const middle = new IntersectionObserver(
      (entries) => {
        if (desktop.matches) return;
        for (const e of entries) {
          const i = scenes.indexOf(e.target as HTMLElement);
          if (!e.isIntersecting || i < 0 || i === current) continue;
          ++token;
          current = i;
          mark(i);
          announce(i);
        }
      },
      { rootMargin: '-50% 0px -50% 0px' },
    );
    scenes.forEach((s) => middle.observe(s!));
  }
  // A change of mode (the window crossing 960 px, reduced motion switched): the cover on stage whole, its time from the start.
  const remode = (): void => {
    ++token;
    settle();
    mark(current);
    setClock(current);
    void askGlobe();
  };
  desktop.addEventListener('change', remode);
  reduce.addEventListener('change', remode);
  // Back from a room through the back-forward cache: no fade half done, no pointer remembered, the cover's time from the start.
  window.addEventListener('pageshow', (e) => {
    if (!e.persisted) return;
    ++token;
    window.clearTimeout(resumeTimer);
    window.clearTimeout(stillTimer);
    hold.list = hold.photo = hold.focus = false;
    hold.viewer = !!dlg?.open;
    held = hold.viewer;
    hidden = document.hidden;
    settle();
    setClock(current);
  });

  // --- start --------------------------------------------------------------------------------------------------------
  const frame = (): Promise<void> => new Promise((res) => requestAnimationFrame(() => res()));
  void (async () => {
    if (pinIndex > 0) await goTo(pinIndex, 'pin', true);
    else {
      // the first cover's time runs from the moment it is on screen, not from the moment the page was asked for
      await ready(0);
      announce(0);
      setClock(0);
    }
    if (!desktop.matches) return;
    // Once the first cover has painted: the globe's script, then the other covers, the next one first, one at a time.
    await frame();
    await frame();
    void askGlobe();
    for (let k = 1; k < n; k++) await load((current + k) % n);
  })();
}

interface ViewerHooks {
  show(i: number): void;
  open(): void;
  close(): void;
  /** where focus goes on closing */
  back(from: Opener): HTMLElement | null;
}

/** The room's viewer (room-client.ts makeViewer), over the stage's photographs: the photograph's own title, its place-and-date line, arrows, Close. */
function makeViewer(dlg: HTMLDialogElement, covers: ClientCover[], hooks: ViewerHooks) {
  const q = <T extends Element>(sel: string): T | null => dlg.querySelector<T>(sel);
  const img = q<HTMLImageElement>('[data-viewer-img]');
  const avif = q<HTMLSourceElement>('[data-viewer-avif]');
  const webp = q<HTMLSourceElement>('[data-viewer-webp]');
  const title = q<HTMLElement>('[data-viewer-title]');
  const sig = q<HTMLElement>('[data-viewer-sig]');
  const count = q<HTMLElement>('[data-viewer-count]');
  const enter = q<HTMLAnchorElement>('[data-viewer-enter]');
  const n = covers.length;
  let index = 0;
  let opener: Opener = 'photo';

  const show = (i: number): void => {
    index = ((i % n) + n) % n;
    const c = covers[index];
    if (!img) return;
    if (avif) avif.srcset = c.avif;
    if (webp) webp.srcset = c.webp;
    img.src = c.src;
    img.width = c.width;
    img.height = c.height;
    img.alt = c.alt;
    if (title) title.textContent = c.photoTitle;
    if (sig) sig.textContent = c.line;
    if (count) count.textContent = `${index + 1} / ${n}`;
    if (enter) {
      enter.hidden = !(c.kind === 'door' && c.href);
      if (c.kind === 'door' && c.href) {
        enter.href = c.href;
        enter.textContent = `Enter ${c.title}`;
      }
    }
    dlg.style.setProperty('--ambient', c.ground);
    dlg.style.setProperty('--accent', c.accent);
    dlg.dataset.cover = c.id;
    hooks.show(index);
  };

  q<HTMLButtonElement>('[data-viewer-prev]')?.addEventListener('click', () => show(index - 1));
  q<HTMLButtonElement>('[data-viewer-next]')?.addEventListener('click', () => show(index + 1));
  q<HTMLButtonElement>('[data-viewer-close]')?.addEventListener('click', () => dlg.close());
  dlg.addEventListener('keydown', (e) => {
    const step: Record<string, () => number> = {
      ArrowRight: () => index + 1,
      ArrowLeft: () => index - 1,
      Home: () => 0,
      End: () => n - 1,
    };
    const to = step[e.key];
    if (!to) return;
    e.preventDefault();
    show(to());
  });
  dlg.addEventListener('close', () => {
    hooks.close();
    hooks.back(opener)?.focus();
  });

  return {
    open(i: number, from: Opener): void {
      opener = from;
      hooks.open();
      show(i);
      dlg.showModal();
      q<HTMLButtonElement>('[data-viewer-close]')?.focus();
    },
  };
}
