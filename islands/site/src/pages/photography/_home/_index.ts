// The index's client code (_Index.astro). Without it the index is complete: every photograph is a link, to its room
// or to its full-size file.
//
// - A photograph in place opens the page's one viewer on that photograph (_page.ts openPhoto), with the arrows
//   stepping through the covers. Closing leaves the page where it is and puts focus back on the photograph that
//   opened it.
// - Debug: ?ground=own | one shows the other ground.
import { openPhoto } from './_page';

export function mountIndex(): void {
  const foot = document.querySelector<HTMLElement>('[data-home-foot]');
  const root = foot?.querySelector<HTMLElement>('[data-home-index]');
  if (!foot || !root) return;

  const ground = new URLSearchParams(window.location.search).get('ground');
  if (ground === 'own' || ground === 'one') foot.dataset.ground = ground;

  root.addEventListener('click', (e) => {
    const a = (e.target as Element).closest<HTMLAnchorElement>('a[data-open]');
    if (!a || e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    // (no viewer, or a photograph it does not know: the link opens the file)
    if (openPhoto(a.dataset.open!, { set: 'covers' })) e.preventDefault();
  });
}
