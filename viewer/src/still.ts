// Pictures to keep, for `photocopy still`: the page is told where to stand, draws each view many times over (App.still) and
// hands it back to the little server that opened it. A view is a line of words: where to start from, then how far aside.
//   photo | photo=ID        where a photo was taken
//   view=2                  one of the good spots the world found for itself, counted from 1
//   at=x,y,z,yaw,pitch,vfov as in a link to a view
//   beside=red_fox         a few steps from an animal that is there, by its name; back= says how many metres, round= from which side in degrees (face= the same counted from where it looks: 0 before it, 180 behind), over= how high the eye is above the ground
//   up= right= back=        metres, as seen from there;  over= metres above what one stands on there, a bridge too, instead of up
//   turn= down= vfov=       degrees;  hour= the clock there
//   later=                  seconds on, for whatever moves: people, cars, the train that is due in half a minute
//   life=off                without animals
//   lay=1                   with the photo laid on the place;  colours=photo  the photo as it was edited, not as the place is

import type { App } from './app';
import type { Pose } from './load';
import { upright } from './upright';

const RAD = Math.PI / 180;

/** The page's clock as the pictures began, so that `later` counts from the same moment in each. */
let began: number | undefined;

async function take(app: App, line: string, aspect: number): Promise<void> {
  const w = new Map(line.trim().split(/\s+/).map((s) => { const i = s.indexOf('='); return i < 0 ? [s, ''] as const : [s.slice(0, i), s.slice(i + 1)] as const; }));
  const n = (k: string, or = 0) => (w.has(k) ? Number(w.get(k)) : or), { doc, photo } = app;
  if (w.has('later')) app.clock = (began ??= app.clock) + n('later'); else if (began !== undefined) app.clock = began;
  const d = doc.photos.find((p) => p.id === w.get('photo')) ?? doc.photos[0];
  let p: Pose;
  photo.fade.value = photo.match.value = 0;
  if (d) {
    if (d !== photo.current) await app.stand(d);
    await app.grade();
    photo.match.value = n('match', 0.7);
    photo.fade.value = n('lay');
    photo.truth.value = w.get('colours') === 'photo' || n('lay') ? 0 : 1;
  }
  if (w.has('photo') && !d) throw new Error('this world has no photo to stand at');
  if (w.has('photo')) {
    await app.stand(d);
    if (![...w.keys()].some((k) => /^(up|over|right|back|turn|down|vfov)$/.test(k))) return void (w.has('hour') && hour(app, n('hour')));
    p = { ...d.pose, shift: undefined, slide: undefined, clear: undefined };
    if (d.width / d.height > aspect) p.vfov = 2 * Math.atan((Math.tan((p.vfov * RAD) / 2) * d.width) / d.height / aspect) / RAD; // all of its width
  } else if (w.has('at')) {
    const v = w.get('at')!.split(',').map(Number);
    if (v.length < 5 || !v.every(Number.isFinite)) throw new Error(`not a place to stand: ${w.get('at')}`);
    p = { position: [v[0], v[1], v[2]], yaw: v[3], pitch: v[4], roll: 0, vfov: v[5] || 48 };
  } else if (w.has('beside')) {
    const name = w.get('beside')!.replaceAll('_', ' '), a = app.life.visit(name, app.clock);
    if (!a) throw new Error(`no ${name} here; there are: ${[...new Set(app.life.roll.map((q) => q.name))].join(', ') || 'no animals'}`);
    // from the side its photographer stands on, looking down on it a little, over the grass
    const from = d?.pose.position ?? app.camera.position.toArray(), away = Math.hypot(from[0] - a.at[0], from[2] - a.at[2]) || 1, far = n('back', 1.5 + a.size * 5), own = w.has('face') && a.heading !== undefined, u0 = own ? Math.cos(a.heading!) : (from[0] - a.at[0]) / away, u1 = own ? Math.sin(a.heading!) : (from[2] - a.at[2]) / away, q = n(own ? 'face' : 'round') * RAD, ux = u0 * Math.cos(q) - u1 * Math.sin(q), uz = u0 * Math.sin(q) + u1 * Math.cos(q);
    const flies = /^(soar|loop|dart|line)$/.test(a.how); // and up at it, if it is on the wing
    const x = a.at[0] + ux * far, z = a.at[2] + uz * far, y = w.has('over') ? app.terrain.height(x, z) + n('over') : flies ? Math.max(app.terrain.height(x, z) + 1.6, a.at[1] - far * 0.55) : Math.max(app.terrain.height(x, z) + 0.3, a.at[1]) + a.size * 0.5 + far * 0.22;
    if (flies || a.how === 'swimming') app.clock = app.life.held ?? app.clock;
    return void app.pose({ position: [x, y, z], yaw: Math.atan2(-ux, uz) / RAD, pitch: Math.atan2(a.at[1] + (flies ? 0 : a.size * 0.5) - y, far) / RAD, roll: 0, vfov: n('vfov', 32) });
  } else {
    const v = doc.views?.[n('view', 1) - 1];
    if (!v) throw new Error(`this world has ${doc.views?.length ?? 0} views of its own`);
    p = upright({ position: [v.x, Math.max(v.y, app.terrain.height(v.x, v.z) + 1.6), v.z], yaw: v.yaw, pitch: v.pitch, roll: 0, vfov: v.lens ?? 48 });
  }
  const [c, s] = [Math.cos(p.yaw * RAD), Math.sin(p.yaw * RAD)], [r, b] = [n('right'), n('back')], x = p.position[0] + c * r - s * b, z = p.position[2] + s * r + c * b;
  const y = w.has('over') ? app.street.upper(x, z) + n('over') : p.position[1] + n('up'); // (on the bridge, and not under it)
  app.pose({ ...p, position: [x, y, z], yaw: p.yaw + n('turn'), pitch: p.pitch - n('down'), vfov: n('vfov', p.vfov) });
  if (w.has('hour')) hour(app, n('hour'));
}

function hour(app: App, h: number): void {
  const t = Date.parse(app.doc.time.utc), now = (((t / 3.6e6 + app.doc.time.offset_h) % 24) + 24) % 24;
  app.time(t + (h - now) * 3.6e6);
}

/** Every view asked for, one after another. Each goes back as a picture, or as the words of what went wrong. With `more` in the address the page then stays
 *  and asks for others until its server is gone: most of the time the first picture takes is spent on opening the place. */
export async function stills(app: App, q: URLSearchParams): Promise<void> {
  const [w, h, samples] = q.get('still')!.split('x').map(Number);
  app.resize(w, h);
  if (!q.has('more')) return void (await each(app, q.getAll('view').map((line, i) => [i, line]), w, h, samples));
  for (;;) {
    const next = await fetch('./still/more').then((r) => r.json()) as { again?: boolean; views?: [number, string][] };
    if (next.again) return location.reload(); // another world lies there now
    await each(app, next.views ?? [], w, h, samples);
  }
}

async function each(app: App, views: [number, string][], w: number, h: number, samples: number): Promise<void> {
  for (const [i, line] of views) {
    let body: Blob | string;
    try {
      await take(app, line, w / h);
      app.life.group.visible = !/\blife=off\b/.test(line);
      const c = await app.still(w, h, samples || 24), { drawCalls, triangles } = app.renderer.info.render;
      const p = app.camera.position;
      console.info(`${line}: ${drawCalls} draws, ${triangles} triangles, from ${p.x.toFixed(1)}, ${p.y.toFixed(1)}, ${p.z.toFixed(1)}, ${app.clock.toFixed(1)} s on`);
      body = await new Promise<Blob>((ok, no) => c.toBlob((x) => (x ? ok(x) : no(new Error('no picture'))), 'image/jpeg', 0.94));
    } catch (e) {
      body = e instanceof Error ? e.message : String(e);
    }
    await fetch(`./still/${i}`, { method: 'POST', body });
  }
}
