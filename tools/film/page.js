// Runs in the viewer's page (opened with ?hold&show) and films it frame by frame: the page's own clock stands still between two pictures, so a machine
// that takes a second to draw one makes the same film as one that takes a hundredth. film.mjs puts it there and takes the pictures.
(() => {
  const real = performance.now.bind(performance), D = Math.PI / 180;
  let held = null; // the page's clock, ms, while a film is taken
  performance.now = () => held ?? real();
  const breath = () => new Promise((r) => requestAnimationFrame(() => setTimeout(r, 0)));

  /** A smooth curve through keys [[t, v], ...]: a natural cubic spline, so neither the speed nor the push jumps. */
  function curve(ks) {
    const n = ks.length, t = ks.map((k) => k[0]), v = ks.map((k) => k[1]);
    if (n === 1) return () => v[0];
    const h = [], a = [], l = [1], u = [0], z = [0], c = Array(n).fill(0);
    for (let i = 0; i < n - 1; i++) h[i] = t[i + 1] - t[i];
    for (let i = 1; i < n - 1; i++) {
      a[i] = 3 * ((v[i + 1] - v[i]) / h[i] - (v[i] - v[i - 1]) / h[i - 1]);
      l[i] = 2 * (t[i + 1] - t[i - 1]) - h[i - 1] * u[i - 1]; u[i] = h[i] / l[i]; z[i] = (a[i] - h[i - 1] * z[i - 1]) / l[i];
    }
    for (let i = n - 2; i >= 0; i--) c[i] = (z[i] ?? 0) - (u[i] ?? 0) * c[i + 1];
    return (x) => {
      let i = 0;
      while (i < n - 2 && x > t[i + 1]) i++;
      const d = x - t[i], b = (v[i + 1] - v[i]) / h[i] - (h[i] * (c[i + 1] + 2 * c[i])) / 3;
      return v[i] + b * d + c[i] * d * d + ((c[i + 1] - c[i]) / (3 * h[i])) * d ** 3;
    };
  }

  /** Keys {t, at: [x, y, z], to: [x, y, z] | yaw, pitch, fov, roll}; `foot`: heights are metres over the ground one stands on. */
  function path(app, s) {
    const of = (k, or) => curve(s.keys.filter((q) => q[k] !== undefined).map((q) => [q.t, q[k]]).concat(s.keys.some((q) => q[k] !== undefined) ? [] : [[0, or]]));
    const xyz = (k) => [0, 1, 2].map((i) => curve(s.keys.filter((q) => q[k]).map((q) => [q.t, q[k][i]])));
    const at = xyz('at'), to = s.keys[0].to ? xyz('to') : null, yaw = of('yaw', 0), pitch = of('pitch', 0), fov = of('fov', 48), roll = of('roll', 0);
    return (t) => {
      const p = at.map((f) => f(t));
      if (s.foot) p[1] += app.street.footing(p[0], p[2], app.terrain.height(p[0], p[2]));
      let y = yaw(t), q = pitch(t);
      if (to) { const d = to.map((f, i) => f(t) - p[i]); y = Math.atan2(d[0], -d[2]) / D; q = Math.atan2(d[1], Math.hypot(d[0], d[2])) / D; }
      return { position: p, yaw: y, pitch: q, roll: roll(t), vfov: fov(t) };
    };
  }

  window.film = async (s) => {
    const open = real(), app = window.photocopy, show = app.show, [W, H] = s.size, subs = s.subs ?? 3, fps = s.fps ?? 60, shutter = s.shutter ?? 0.6, ratio = s.ratio ?? 1;
    document.body.setAttribute('data-ui', '');
    const size = () => { app.renderer.setPixelRatio(ratio); app.world.setResolutionScale(1); app.renderer.setSize(W, H, false); app.camera.aspect = W / H; app.camera.updateProjectionMatrix(); };
    app.resize = size;
    size();
    app.bridges.shine?.stale();
    app.trees.patience = 4;
    app.plants.patience = 2.5;
    app.plants.high = H * ratio;
    if (s.date) await show.date(s.date);
    if (s.hour !== undefined) show.hour(s.hour);
    if (s.rain) app.pour(s.rain, true);
    if (s.photo) { // from the very spot of the world's photo, in the place's own colors: a key with `photo` stands there
      const d = app.doc.photos[0], p = d.pose, one = { at: p.position, yaw: p.yaw, pitch: p.pitch, roll: p.roll, fov: p.vfov };
      if (Math.hypot(...(p.shift ?? [0, 0])) > 1e-3) throw new Error('its lens was shifted: not made for that yet');
      await app.stand(d);
      await app.grade();
      app.photo.match.value = 0.7; app.photo.fade.value = 0; app.photo.truth.value = 1;
      show.stick = false;
      s.keys = s.keys.map((k) => (k.photo ? { ...k, ...one } : k.by ? { ...k, at: p.position.map((v, i) => v + k.by[i]) } : k));
    }
    const go = s.keys ? path(app, s) : null, C0 = s.clock ?? 40;
    let was = 0, T0 = null; // (until all is there the page goes by the real clock, for some of its waits count on it)
    const settle = async () => {
      app.trees.update(app.camera, true);
      await app.plants.arrive(app.camera.position);
      app.plants.update(app.camera, true);
      app.rocks.update(app.camera, true);
      await app.cliffs.ready(app.camera.position);
    };
    /** Everything as it is `t` seconds in, with nothing drawn yet. */
    const be = (t) => {
      const dt = t - was;
      was = t;
      if (T0 !== null) held = (T0 + t) * 1000;
      app.clock = C0 + t;
      if (dt > 0) show.update(dt);
      if (go) { const p = go(t); if (s.via === 'rig') show.rig.set(p, 'air'); else app.pose(p); }
      else if (s.still) app.pose(s.still);
    };
    const lead = s.lead ?? 1; // seconds that pass before the first picture, so that all is on its way
    if (s.ride) {
      be(-lead - 4);
      show.rig.set({ ...s.ride.from, roll: 0, vfov: s.ride.from.vfov ?? 60 }, 'walk');
      show.chosen = true;
      let up = false;
      void show.mountUp(s.ride.led ?? true).then(() => { up = true; });
      for (let t = -lead - 4, i = 0; !up && i < 900; i++, t += 1 / 60) { be(Math.min(t, -lead)); if (i % 20 === 0) await breath(); else await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); }
      if (s.ride.behind) show.ride.own = false;
      show.ui.tip(null);
    }
    const say = (w) => console.info(`${((real() - open) / 1000).toFixed(1)} s ${w}`);
    be(-lead);
    say('there');
    await settle();
    say('settled');
    await app.whole();
    say('whole');
    app.sky.street?.again?.();
    for (let i = 0; i < 6; i++) { await breath(); app.draw(); await app.meter(); }
    app.eye = app.wide; app.besideNow = app.beside;
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { alpha: false });
    cv.width = W; cv.height = H;
    g.imageSmoothingQuality = 'high';
    const view = app.renderer.domElement, n = Math.round(s.seconds * fps), only = s.only ? new Set(s.only.map((t) => Math.round(t * fps))) : null;
    const [a, b] = [s.first ?? 0, s.last ?? n], began = real(), tick = shutter / subs / fps;
    T0 = real() / 1000 + lead + 0.1;
    /** what runs up to frame `a`: a ride has to be ridden there, and what moves has to be moving */
    for (let t = -lead; t < a / fps - 1e-6; t += 1 / 60) { be(Math.min(t, a / fps)); if (s.ride && Math.round(t * 60) % 30 === 0) await breath(); }
    if (a || s.ride) await settle();
    for (let i = 0; i < 10; i++) { be(a / fps - (10 - i) / 240); await breath(); app.draw(); }
    say('rolling');
    for (let i = a; i < b; i++) {
      if (only && !only.has(i)) { if (s.ride) be(i / fps); continue; }
      if (only && !s.ride) { be(i / fps); await settle(); for (let k = 0; k < (s.warm ?? 8); k++) { be(i / fps + k * 1e-4); await breath(); app.draw(); if (k === 2) { await app.meter(); app.eye = app.wide; app.besideNow = app.beside; } } }
      if (!only && i % 10 === 0) { await app.plants.arrive(app.camera.position); await app.cliffs.ready(app.camera.position); }
      if (!only && i % 12 === 0) await app.meter();
      for (let k = 0; k < subs; k++) {
        be(i / fps + (only ? k * 1e-4 : k * tick));
        await breath();
        app.draw();
        g.globalAlpha = 1 / (k + 1);
        g.drawImage(view, 0, 0, W, H);
      }
      const jpg = await new Promise((r) => cv.toBlob(r, 'image/jpeg', 0.96));
      const p = app.camera.position;
      if (only) console.info(`t ${(i / fps).toFixed(2)}: at ${p.toArray().map((v) => v.toFixed(1))}, ground ${app.terrain.height(p.x, p.z).toFixed(1)}`);
      await fetch(`/film/${s.name}/${i}`, { method: 'POST', body: jpg });
    }
    held = null;
    return { frames: only ? only.size : b - a, seconds: (real() - began) / 1000 };
  };

  /** What is heard along the same way, worked out by the viewer's own sound (sound.ts), with nothing drawn: a WAV, begun `pre` seconds early so that it is on its way. */
  window.hear = async (s) => {
    const app = window.photocopy, show = app.show, pre = s.pre ?? 3, long = pre + s.seconds + 1, rate = 48000, ctx = new OfflineAudioContext(2, Math.ceil(long * rate), rate), step = 1 / 32; // (a stop falls on a block of 128)
    const heard = new show.sound.constructor(app, ctx), go = path(app, { ...s, keys: (s.keys ?? [{ t: 0, at: s.still.position, yaw: s.still.yaw, pitch: s.still.pitch }]).map((k) => (k.at ? k : { ...k, at: app.doc.photos[0].pose.position.map((v, i) => v + (k.by?.[i] ?? 0)), yaw: k.yaw ?? app.doc.photos[0].pose.yaw, pitch: k.pitch ?? 0 })) });
    if (s.date) await show.date(s.date);
    const T0 = real() / 1000;
    const be = (t) => {
      held = (T0 + t) * 1000;
      app.clock = (s.clock ?? 40) + t - pre;
      app.pose(go(Math.max(0, t - pre)));
      app.camera.updateMatrixWorld();
      app.street.update(app.camera, app.clock);
      app.life.held = app.clock;
      app.life.update(app.camera);
      app.water.update(app.camera);
      if (s.bicycle) heard.ride = { v: s.bicycle, pedalling: 0.6, kind: 'bicycle', brake: 0, surface: s.surface ?? 'asphalt' };
      heard.update(step);
    };
    be(0);
    await heard.start();
    for (let t = step; t < long - 0.05; t += step) void ctx.suspend(t).then(() => { be(t); void ctx.resume(); });
    const b = await ctx.startRendering(), n = b.length, L = b.getChannelData(0), R = b.getChannelData(1), v = new DataView(new ArrayBuffer(44 + n * 8));
    held = null;
    const w = (o, q) => [...q].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 8, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 3, true); v.setUint16(22, 2, true); v.setUint32(24, rate, true); v.setUint32(28, rate * 8, true); v.setUint16(32, 8, true); v.setUint16(34, 32, true); w(36, 'data'); v.setUint32(40, n * 8, true);
    let most = 0;
    for (let i = 0; i < n; i++) { v.setFloat32(44 + i * 8, L[i], true); v.setFloat32(48 + i * 8, R[i], true); most = Math.max(most, Math.abs(L[i]), Math.abs(R[i])); }
    await fetch(`/film/${s.name}/sound`, { method: 'POST', body: new Blob([v]) });
    return { heard: n / rate, most };
  };
})();
