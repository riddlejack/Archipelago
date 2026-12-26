import './hypot';
import { App } from './app';
import { Atlas, type AtlasDoc } from './atlas';
import { Show } from './show';
import { Stage } from './stage';
import { stills } from './still';
import { Taker } from './take';
import { lighten, PHONE, weak } from './less';
import { hand, packed, type WorldDoc } from './load';

const q = new URLSearchParams(location.search);
const cover = document.getElementById('cover')!, bar = cover.querySelector<HTMLElement>('.bar i')!, status = document.getElementById('status')!;

/** One world, from the photo on the glass to the place behind it. */
async function world(path: string, back: string | null): Promise<void> {
  let rest: Promise<WorldDoc> | undefined, begun: App | null = null;
  if (q.has('early')) { // opened while its draft is still being made (stage.ts)
    const stage = Stage.of(q)!;
    // (whoever awaits it below hears of it)
    App.begin(q).then((r) => (r.backend as unknown as { device?: { lost?: Promise<unknown> } }).device?.lost?.then(() => stage.stale(window))).catch(() => undefined);
    void stage.coming().then((c) => { App.ahead(c); if (c.eve) (begun = new App('./')).dawn(c.eve, c); }); // (a finished place has no kit)
    const told = await Promise.race([stage.told(), ...(q.get('lies') === 'off' ? [] : [stage.lying()])]);
    if (typeof told === 'string') path = told; else hand(told);
    // (perhaps no more than its ground and its sky: its trees, its houses and its first views come one after another in the next seconds)
    if (typeof told !== 'string') {
      rest = stage.told().then((all) => { hand(all as Record<string, string>); return app.src.json<WorldDoc>('world.json'); });
      rest.catch(() => undefined);
    }
  }
  // (in a frame the page around it has seen to that, a picture to keep is to be the same from any card, and `?less=off` is for who would rather have it all)
  if (!q.has('joined') && !q.has('still') && !q.has('hold') && !q.has('less') && !PHONE && (await weak())) lighten();
  const app: App = begun ?? new App(path.endsWith('/') ? path : `${path}/`);
  app.src.rest = rest;
  if (rest) Stage.of(q)!.fit((files, doc) => app.src.given(files, doc));
  (window as unknown as { photocopy: App }).photocopy = app;
  if (!q.has('hold') && !q.has('still')) app.onLost = (why) => {
    if (q.has('joined')) return Stage.of(q)?.failed(`the graphics card was lost: ${why}`);
    if (app.show) history.replaceState(null, '', `#${app.show.view}`); // opened again, it is the same view
    // (the first time by itself, with less on the card, also where a slow one had less from the start; there is no second time, so nobody sits before a page
    // that opens over and over)
    if (app.show && !q.has('less') && !q.has('ride')) {
      const u = new URL(location.href);
      u.searchParams.set('less', '');
      status.textContent = 'The graphics card gave up on this place. Opening it again, with less to draw';
      return void setTimeout(() => location.replace(u), 1500); // (the browser needs a moment to find the card again)
    }
    status.replaceChildren('The graphics card stopped drawing this place. Closing other tabs often helps. ', Object.assign(document.createElement('button'), { textContent: 'Open it again', onclick: () => location.reload() }));
  };
  app.src.onProgress = (f) => { bar.style.width = `${Math.round(f * 100)}%`; };
  const pick = (d: WorldDoc) => d.photos.find((p) => p.id === q.get('photo')) ?? d.photos[0];
  // the photo shows while the place is still coming
  const early = app.src.json<WorldDoc>('world.json').then((d) => {
    const p = pick(d);
    if (!p || location.hash.includes('v=')) return;
    const im = new Image();
    im.alt = p.title ?? '';
    im.src = app.src.url(p.thumb ?? p.file);
    cover.prepend(im);
    if (p.thumb) { const big = new Image(); big.onload = () => { im.src = big.src; }; big.src = app.src.url(p.file); }
  });
  await Promise.all([early, app.start()]);
  addEventListener('resize', () => app.resize());
  await app.entire; // (on a quick computer the houses stood before the last of the papers were here, and the panel looked for sources that nobody had told yet)
  if (q.has('still')) { cover.remove(); return stills(app, q); }
  if (q.has('joined')) { // the next place, opened out of sight by the one before (stage.ts)
    app.show = new Show(app, null);
    cover.remove();
    return Stage.of(q)?.arrived(app);
  }
  if (q.has('hold')) { // a script is driving: nothing moves unless it says so
    cover.remove();
    if (q.has('take')) return new Taker(app).all().then((s) => console.log(s)).catch(async (e) => { await fetch('take/trouble', { method: 'POST', body: `${e instanceof Error ? e.stack : e}` }); });
    if (q.has('show')) app.show = new Show(app, back);
    return;
  }
  app.show = new Show(app, back);
  app.run();
  await app.show.intro(() => { cover.dataset.gone = ''; setTimeout(() => cover.remove(), 700); }, q.has('when') ? null : pick(app.doc) ?? null);
  if (q.has('ride')) await app.show.mountUp(q.get('ride') === 'led'); // `&ride` in the saddle at once, `&ride=led` taken along
}

/** The globe. */
function atlas(doc: AtlasDoc): void {
  document.title = `${doc.title ?? 'Everywhere so far'} · Photocopy`;
  document.getElementById('view')!.remove();
  cover.remove();
  (window as unknown as { atlas: Atlas }).atlas = new Atlas(doc, (w, p) => {
    const u = new URL(location.href);
    u.hash = '';
    u.searchParams.set('world', w.path);
    if (p) u.searchParams.set('photo', p.id);
    location.assign(u);
  });
}

async function open(): Promise<void> {
  const named = q.get('world') ?? document.querySelector<HTMLMetaElement>('meta[name="photocopy-world"]')?.content;
  if (named) {
    const u = new URL(location.href);
    u.search = u.hash = '';
    return world(named, /^worlds\//.test(named) ? u.href : null);
  }
  if (packed['world.json']) return world('./', null);
  const r = await fetch(q.get('atlas') ?? './atlas.json').catch(() => null);
  if (r?.ok && r.headers.get('content-type')?.includes('json')) return atlas(await r.json());
  return world('world/', null);
}

if (q.has('still')) { // a sign of life for whoever waits for the pictures, from a thread of its own, since drawing one holds up the page for minutes
  const beat = new Worker(URL.createObjectURL(new Blob(['onmessage = (e) => { const say = () => fetch(e.data, { method: "POST" }).catch(() => 0); say(); setInterval(say, 5000); };'], { type: 'text/javascript' })));
  beat.postMessage(new URL('still/alive', location.href).href);
}

open().catch((e) => {
  console.error(e);
  const why = `This world could not be opened. ${e instanceof Error ? e.message : e}`;
  if (q.has('joined')) Stage.of(q)?.failed(e instanceof Error ? e.message : String(e));
  status.textContent = why;
  // whoever waits for pictures of it is told so, and not left waiting
  if (q.has('more')) void fetch('./still/broken', { method: 'POST', body: why });
  if (q.has('still')) q.getAll('view').forEach((_, i) => { void fetch(`./still/${i}`, { method: 'POST', body: why }); });
});
