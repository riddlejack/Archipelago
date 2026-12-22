import { App } from './app';
import { Show } from './show';
import type { WorldDoc } from './load';

const q = new URLSearchParams(location.search);
const named = q.get('world') ?? document.querySelector<HTMLMetaElement>('meta[name="photocopy-world"]')?.content ?? 'world/';
const app = new App(named.endsWith('/') ? named : `${named}/`);
(window as unknown as { photocopy: App }).photocopy = app;

const cover = document.getElementById('cover')!, bar = cover.querySelector<HTMLElement>('.bar i')!, status = document.getElementById('status')!;
app.src.onProgress = (f) => { bar.style.width = `${Math.round(f * 100)}%`; };

async function open(): Promise<void> {
  // the photo is on the glass while the place is still coming
  const early = app.src.json<WorldDoc>('world.json').then((d) => {
    const p = d.photos[0];
    if (!p || location.hash.includes('v=')) return;
    const im = new Image();
    im.alt = p.title ?? '';
    im.src = app.src.url(p.thumb ?? p.file);
    cover.prepend(im);
    if (p.thumb) { const big = new Image(); big.onload = () => { im.src = big.src; }; big.src = app.src.url(p.file); }
  });
  await Promise.all([early, app.start()]);
  addEventListener('resize', () => app.resize());
  if (q.has('hold')) { // a script is driving: nothing moves unless it says so
    cover.remove();
    if (q.has('show')) app.show = new Show(app);
    return;
  }
  app.show = new Show(app);
  app.run();
  await app.show.intro(() => { cover.dataset.gone = ''; setTimeout(() => cover.remove(), 700); });
}

open().catch((e) => {
  console.error(e);
  status.textContent = `This world could not be opened. ${e instanceof Error ? e.message : e}`;
});
