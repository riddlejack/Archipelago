// The index's client code (_Index.astro). Without it the index is complete: every photograph is a link, to its room
// or to its full-size file.
//
// - A photograph in place opens the page's viewer on that photograph. There is one viewer (_Viewer.astro), and the
//   cover stage owns it (_stage.ts): the index asks the stage to open it, by its own photograph of the same cover.
//   The stage hands focus back to its own photograph on closing, at the top of the page; the index puts the page
//   back where it was, before the next frame is painted, and takes focus on the photograph the viewer ended on.
// - Debug: ?ground=own | one shows the other ground.

export function mountIndex(): void {
  const foot = document.querySelector<HTMLElement>('[data-home-foot]');
  const root = foot?.querySelector<HTMLElement>('[data-home-index]');
  if (!foot || !root) return;

  const ground = new URLSearchParams(window.location.search).get('ground');
  if (ground === 'own' || ground === 'one') foot.dataset.ground = ground;

  const dlg = document.querySelector<HTMLDialogElement>('[data-home-viewer]');
  if (!dlg) return;
  /** the viewer was opened from the index */
  let mine = false;
  let at = 0;

  root.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-open]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const opener = document.querySelector<HTMLElement>(`[data-home-stage] [data-scene="${a.dataset.open}"] a[data-open]`);
    // no stage to ask: the link opens the file
    if (!opener) return;
    e.preventDefault();
    opener.click();
    mine = dlg.open;
  });

  // Where the page is as the viewer closes, read before the stage moves focus (and the page with it).
  document.addEventListener(
    'close',
    (e) => {
      if (e.target === dlg && mine) at = window.scrollY;
    },
    true,
  );
  dlg.addEventListener('close', () => {
    if (!mine) return;
    mine = false;
    const y = at;
    const back = root.querySelector<HTMLElement>(`[data-index="${dlg.dataset.cover}"] .idx__open`);
    requestAnimationFrame(() => {
      window.scrollTo({ top: y, behavior: 'instant' });
      back?.focus({ preventScroll: true });
    });
  });
}
