// The photography homepage's page-level client code: the one viewer (_Viewer.astro), which the cover stage, the atlas
// and the index all open through openPhoto(); and what the page itself does once its parts are joined (mountPage).
//
// - openPhoto(id) opens the viewer on a photograph by its id: any of the seven covers or any photograph the map shows
//   (the payload is written by _stage-covers.ts viewerPayload). The photograph is shown whole and never larger than
//   its largest file allows on this screen. The arrows step through the run that opened it: the covers (from the
//   stage or the index), or the map's places in date order (from the atlas).
// - Closing puts focus back where it came from and the page where it was: the opener says where focus goes (`back`),
//   else it is whatever had focus when the viewer opened.
// - The viewer says what it is doing on `document` as `home:viewer`, detail { state: 'open' | 'show' | 'close',
//   photo, set }: the stage holds its clock while it is open and follows it through the covers.
// - releaseMap: the page holds the atlas unrendered until the first cover has painted (index.astro); the stage calls
//   this once it has.
// - mountPage: a photograph in place clicked on the atlas (its `home:open-photo`, detail { photo, place }) opens here;
//   and what shows past the page's ends when it is pulled (the root's colour) is the cover's at the top and the
//   foot's own once the foot is in view.

export type ViewerSet = 'covers' | 'map';

export interface ViewerPhoto {
  /** the photograph's id in the content set */
  id: string;
  title: string;
  /** "Brussels, Belgium · 24–26 January 2025" */
  line: string;
  alt: string;
  width: number;
  height: number;
  avif: string;
  webp: string;
  src: string;
  /** the width of its largest file, px: it is never shown larger */
  maxW: number;
  /** the viewer's ground and accent while it shows */
  ground: string;
  accent: string;
  /** a door: its room's address and "Enter <room>" */
  enter: { href: string; text: string } | null;
}

export interface ViewerPayload {
  photos: ViewerPhoto[];
  /** the runs the arrows step through, as photo ids in order */
  sets: Record<ViewerSet, string[]>;
}

export interface OpenOptions {
  /** the run the arrows step through; default: the first that holds the photograph */
  set?: ViewerSet;
  /** where focus goes on closing, given the photograph the viewer ended on; default: what had focus on opening */
  back?: (photo: string) => HTMLElement | null;
}

export interface ViewerEvent {
  state: 'open' | 'show' | 'close';
  photo: string;
  set: ViewerSet;
}

interface Viewer {
  open(id: string, opts: OpenOptions): boolean;
}

let viewer: Viewer | null | undefined;

/**
 * Open the page's viewer on a photograph. False when there is no viewer or it does not know the photograph: the
 * caller then lets its link do what a link does (open the file).
 */
export function openPhoto(id: string, opts: OpenOptions = {}): boolean {
  if (viewer === undefined) viewer = makeViewer();
  return viewer ? viewer.open(id, opts) : false;
}

type Focusable = HTMLElement | SVGElement;
const shown = (el: Focusable | null | undefined): el is Focusable => Boolean(el?.isConnected && el.getClientRects().length && getComputedStyle(el).visibility !== 'hidden');

function makeViewer(): Viewer | null {
  const dlg = document.querySelector<HTMLDialogElement>('[data-home-viewer]');
  const raw = dlg?.querySelector('[data-viewer-payload]')?.textContent;
  if (!dlg || !raw || typeof dlg.showModal !== 'function') return null;
  const data = JSON.parse(raw) as ViewerPayload;
  const byId = new Map(data.photos.map((p) => [p.id, p]));
  const q = <T extends Element>(sel: string): T | null => dlg.querySelector<T>(sel);
  const img = q<HTMLImageElement>('[data-viewer-img]');
  const avif = q<HTMLSourceElement>('[data-viewer-avif]');
  const webp = q<HTMLSourceElement>('[data-viewer-webp]');
  const title = q<HTMLElement>('[data-viewer-title]');
  const sig = q<HTMLElement>('[data-viewer-sig]');
  const count = q<HTMLElement>('[data-viewer-count]');
  const enter = q<HTMLAnchorElement>('[data-viewer-enter]');
  const prev = q<HTMLButtonElement>('[data-viewer-prev]');
  const next = q<HTMLButtonElement>('[data-viewer-next]');
  if (!img) return null;

  let run: string[] = [];
  let set: ViewerSet = 'covers';
  let index = 0;
  let opener: Focusable | null = null;
  let back: OpenOptions['back'];
  let at = { x: 0, y: 0 };
  const say = (state: ViewerEvent['state']): void => {
    document.dispatchEvent(new CustomEvent<ViewerEvent>('home:viewer', { detail: { state, photo: run[index], set } }));
  };

  const show = (i: number): void => {
    const n = run.length;
    index = ((i % n) + n) % n;
    const p = byId.get(run[index])!;
    // Whole, and never upscaled: at most its largest file's own pixels on this screen.
    const most = p.maxW / (window.devicePixelRatio || 1);
    img.style.maxWidth = `${most.toFixed(1)}px`;
    img.style.maxHeight = `${((most * p.height) / p.width).toFixed(1)}px`;
    if (avif) avif.srcset = p.avif;
    if (webp) webp.srcset = p.webp;
    img.src = p.src;
    img.width = p.width;
    img.height = p.height;
    img.alt = p.alt;
    if (title) title.textContent = p.title;
    if (sig) sig.textContent = p.line;
    if (count) count.textContent = `${index + 1} / ${n}`;
    for (const el of [prev, next, count]) if (el) el.hidden = n < 2;
    if (enter) {
      enter.hidden = !p.enter;
      if (p.enter) {
        enter.href = p.enter.href;
        enter.textContent = p.enter.text;
      }
    }
    dlg.style.setProperty('--ambient', p.ground);
    dlg.style.setProperty('--accent', p.accent);
    dlg.dataset.photo = p.id;
    dlg.dataset.set = set;
    say('show');
  };

  prev?.addEventListener('click', () => show(index - 1));
  next?.addEventListener('click', () => show(index + 1));
  q<HTMLButtonElement>('[data-viewer-close]')?.addEventListener('click', () => dlg.close());
  dlg.addEventListener('keydown', (e) => {
    const step: Record<string, () => number> = {
      ArrowRight: () => index + 1,
      ArrowLeft: () => index - 1,
      Home: () => 0,
      End: () => run.length - 1,
    };
    const to = step[e.key];
    if (!to || run.length < 2) return;
    e.preventDefault();
    show(to());
  });
  dlg.addEventListener('close', () => {
    say('close');
    // The page is where it was when the viewer opened (a wheel over the viewer scrolls the page behind it), and
    // focus is back where it came from, without the page moving to show it.
    if (window.scrollX !== at.x || window.scrollY !== at.y) window.scrollTo({ left: at.x, top: at.y, behavior: 'instant' });
    const to = back?.(run[index]) ?? null;
    const target = shown(to) ? to : shown(opener) ? opener : null;
    target?.focus({ preventScroll: true });
    if (window.scrollX !== at.x || window.scrollY !== at.y) window.scrollTo({ left: at.x, top: at.y, behavior: 'instant' });
    opener = null;
    back = undefined;
  });

  return {
    open(id, opts) {
      if (!byId.has(id) || dlg.open) return false;
      const wanted = opts.set ?? (Object.keys(data.sets) as ViewerSet[]).find((k) => data.sets[k].includes(id));
      const ids = wanted ? data.sets[wanted] : [];
      // a photograph in neither run is shown alone
      run = ids.includes(id) ? ids : [id];
      set = wanted ?? 'covers';
      const active = document.activeElement;
      opener = (active instanceof HTMLElement && active !== document.body) || active instanceof SVGElement ? active : null;
      back = opts.back;
      at = { x: window.scrollX, y: window.scrollY };
      index = run.indexOf(id);
      say('open');
      show(index);
      dlg.showModal();
      q<HTMLButtonElement>('[data-viewer-close]')?.focus({ preventScroll: true });
      return true;
    },
  };
}

/** The first cover has painted: the map below the fold may render, and ask for its relief and its photographs. */
export function releaseMap(): void {
  document.documentElement.removeAttribute('data-map-held');
}

/** What the page does once its parts are joined. */
export function mountPage(): void {
  // The atlas: a photograph in place, clicked on the map, on its card or in its list.
  document.addEventListener('home:open-photo', (e) => {
    const d = (e as CustomEvent<{ photo?: string; place?: string }>).detail;
    if (d?.photo) openPhoto(d.photo, { set: 'map' });
  });

  // Past the page's ends (a pull at the top, the bounce after a fling to the bottom) the root's colour shows: the
  // cover's at the top (the stage sets --page-top), the foot's own once the foot is in view.
  const foot = document.querySelector<HTMLElement>('[data-home-foot]');
  if (foot && 'IntersectionObserver' in window) {
    const flat = getComputedStyle(foot).getPropertyValue('--flat').trim();
    if (flat) document.documentElement.style.setProperty('--page-foot', flat);
    // (the window less a pixel top and bottom: a foot that only touches the window's edge is not in view)
    new IntersectionObserver(
      (entries) => {
        document.documentElement.toggleAttribute('data-at-foot', entries[entries.length - 1].isIntersecting);
      },
      { rootMargin: '-1px 0px' },
    ).observe(foot);
  }
}
