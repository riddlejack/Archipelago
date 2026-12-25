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
    const app = window.photocopy, show = app.show, [W, H] = s.size, subs = s.subs ?? 3, fps = s.fps ?? 60, shutter = s.shutter ?? 0.6, ratio = s.ratio ?? 1;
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
    if (s.photo) { await app.lay(app.doc.photos[0]); app.photo.fade.value = 0; }
    const go = s.keys ? path(app, s) : null, T0 = real() / 1000, C0 = s.clock ?? 40;
    let was = 0;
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
      held = (T0 + 100 + t) * 1000;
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
    be(-lead);
    await settle();
    await app.whole();
    app.sky.street?.again?.();
    for (let i = 0; i < 6; i++) { await breath(); app.draw(); await app.meter(); }
    app.eye = app.wide; app.besideNow = app.beside;
    const cv = document.createElement('canvas'), g = cv.getContext('2d', { alpha: false });
    cv.width = W; cv.height = H;
    g.imageSmoothingQuality = 'high';
    const view = app.renderer.domElement, n = Math.round(s.seconds * fps), only = s.only ? new Set(s.only.map((t) => Math.round(t * fps))) : null;
    const [a, b] = [s.first ?? 0, s.last ?? n], began = real(), tick = shutter / subs / fps;
    /** what runs up to frame `a`: a ride has to be ridden there, and what moves has to be moving */
    for (let t = -lead; t < a / fps - 1e-6; t += 1 / 60) { be(Math.min(t, a / fps)); if (s.ride && Math.round(t * 60) % 30 === 0) await breath(); }
    if (a || s.ride) await settle();
    for (let i = 0; i < 10; i++) { be(a / fps - (10 - i) / 240); await breath(); app.draw(); }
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
})();
