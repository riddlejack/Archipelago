// The arranging page's crop tool, full screen, after Lightroom's. The photograph moves and turns under a level frame:
//   frame (cx, cy): the frame's middle, shares of the photograph; w: its width, a share of the photograph's; ar: its shape
//   turn: the photograph mirrored (flip), then turned t quarter turns and a degrees clockwise about that middle
// (arrange.ts Crop). The frame never leaves the photograph.
//   Crop.css(c, W, H) -> { frame's img style }      Crop.open({ ... }) -> a crop, null (the whole photograph) or undefined
(() => {
  const RAD = Math.PI / 180, clamp = (v, a, b) => Math.min(b, Math.max(a, v)), r5 = (v) => Math.round(v * 1e5) / 1e5;
  const el = (tag, cls, props = {}) => Object.assign(document.createElement(tag), { className: cls ?? '', ...props });
  /** the photograph's place in a frame of shape c.ar, in shares of the frame (a style for its <img>) */
  const css = (c, W, H) => {
    const tall = ((H / W) * c.ar) / c.w;
    return `position:absolute;max-width:none;object-fit:fill;width:${100 / c.w}%;height:${100 * tall}%;left:${50 - (100 * c.cx) / c.w}%;top:${50 - 100 * c.cy * tall}%;transform-origin:${100 * c.cx}% ${100 * c.cy}%;transform:rotate(${(c.t ?? 0) * 90 + (c.a ?? 0)}deg)${c.flip ? ' scaleX(-1)' : ''}`;
  };
  const SHAPES = [['Original', 'orig'], ['Free', 'free'], ['1 × 1', 1], ['4 × 5', 5 / 4], ['5 × 7', 7 / 5], ['2 × 3', 3 / 2], ['3 × 4', 4 / 3], ['16 × 10', 1.6], ['16 × 9', 16 / 9], ['2.35 × 1', 2.35], ['3 × 1', 3], ['Custom', 'custom']];
  const GRIDS = ['Thirds', 'Golden', 'Diagonal', 'Grid', 'None'];
  let grid = 'Thirds';

  const open = ({ src, W, H, crop, title, note }) => new Promise((answer) => {
    const whole = { cx: 0.5, cy: 0.5, w: 1, ar: W / H, a: 0, t: 0, flip: false };
    let c = { ...whole, ...(crop ?? {}) };
    let lock = true, shape = 'orig', ruler = false, rulerLine = null, sizing = null, grab = null, base = null, want = c.w; // want: the width he set, which a turn may narrow and turning back gives again
    const undo = [], keep = () => { undo.push(JSON.stringify({ c, lock, shape, want })); if (undo.length > 100) undo.shift(); };
    const back = () => { const u = undo.pop(); if (!u) return; ({ c, lock, shape, want } = JSON.parse(u)); view = { cx: c.cx, cy: c.cy }; settle(); };
    const turned = () => ((c.t % 2 ? H / W : W / H));
    const nameShape = () => { for (const [, k] of SHAPES) { const v = k === 'orig' ? turned() : k; if (typeof v === 'number' && (Math.abs(c.ar / v - 1) < 0.004 || (k !== 'orig' && Math.abs(c.ar * v - 1) < 0.004))) return k; } return 'free'; };
    if (crop) { shape = nameShape(); lock = shape !== 'free'; }

    // --- geometry: the frame in the photograph's pixels -------------------------------------------------------------
    const th = () => (c.t * 90 + c.a) * RAD;
    /** half the frame's reach along the photograph's own axes */
    const reach = (ow, oh, q = th()) => { const s = Math.abs(Math.sin(q)), k = Math.abs(Math.cos(q)); return [(k * ow + s * oh) / 2, (s * ow + k * oh) / 2]; };
    /** a step across the screen (in photograph pixels) as a step across the photograph */
    const toPhoto = (x, y) => { const q = th(), f = c.flip ? -1 : 1; return [f * (Math.cos(q) * x + Math.sin(q) * y), -Math.sin(q) * x + Math.cos(q) * y]; };
    const toScreen = (x, y) => { const q = th(), u = c.flip ? -x : x; return [Math.cos(q) * u - Math.sin(q) * y, Math.sin(q) * u + Math.cos(q) * y]; };
    const size = () => [c.w * W, (c.w * W) / c.ar];
    const inside = () => { const [ex, ey] = reach(...size()); c.cx = clamp(c.cx, ex / W, 1 - ex / W); c.cy = clamp(c.cy, ey / H, 1 - ey / H); };
    /** as large as it was asked to be, or as large as the photograph lets it, then moved inside */
    const fit = () => { const [ex, ey] = reach(...size()); c.w *= Math.min(1, W / 2 / ex, H / 2 / ey); inside(); };
    /** as large as it can be without moving (what turning does) */
    const shrink = () => { const [ex, ey] = reach(...size()); c.w *= Math.min(1, Math.min(c.cx, 1 - c.cx) * W / ex, Math.min(c.cy, 1 - c.cy) * H / ey); };
    const turnTo = (a) => { a = clamp(Math.round(a * 100) / 100, -45, 45); Object.assign(c, base ?? {}, { a }); c.w = Math.max(c.w, want); shrink(); };

    // --- the page ----------------------------------------------------------------------------------------------------
    const root = el('div', 'crop'), stage = el('div', 'crop__stage'), side = el('aside', 'crop__side');
    const img = el('img', 'crop__img', { src, alt: '', draggable: false }), frame = el('div', 'crop__frame'), lines = el('div', 'crop__lines');
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); svg.setAttribute('class', 'crop__ruler');
    frame.append(lines); for (const h of ['nw', 'n', 'ne', 'e', 'se', 's', 'sw', 'w']) { const d = el('i', `crop__h crop__h--${h}`); d.dataset.h = h; frame.append(d); }
    stage.append(img, frame, svg); root.append(stage, side); document.body.append(root);
    let view = { cx: c.cx, cy: c.cy }, zoom = 1, finish;

    const button = (text, fn, cls = '', tip = '') => el('button', cls, { type: 'button', textContent: text, onclick: fn, title: tip });
    const group = (name, ...kids) => { const g = el('section', 'crop__group'); g.append(el('h3', '', { textContent: name }), ...kids); return g; };
    const shapes = el('div', 'crop__shapes'); for (const [text, k] of SHAPES) { const b = button(text, () => pick(k)); b.dataset.shape = k; shapes.append(b); }
    const custom = el('div', 'crop__custom'), cw = el('input', '', { type: 'number', min: '0.1', step: 'any', value: '5' }), ch = el('input', '', { type: 'number', min: '0.1', step: 'any', value: '4' });
    cw.setAttribute('aria-label', 'Custom width'); ch.setAttribute('aria-label', 'Custom height'); custom.append(cw, el('span', '', { textContent: '×' }), ch); custom.hidden = true;
    for (const i of [cw, ch]) i.oninput = () => { const v = +cw.value / +ch.value; if (v > 0.05 && v < 20) { keep(); toShape(v); settle(); } };
    const lockB = button('', () => { lock = !lock; if (!lock) shape = 'free'; else shape = nameShape(); paint(); }, '', 'Lock the shape (A)'), swapB = button('Swap sides', () => swap(), '', 'Portrait or landscape (X)');
    const pair = el('div', 'crop__two'); pair.append(lockB, swapB);
    const slide = el('input', 'crop__slide', { type: 'range', min: '-45', max: '45', step: '0.05' }), num = el('input', 'crop__num', { type: 'number', min: '-45', max: '45', step: '0.1' });
    slide.setAttribute('aria-label', 'Angle'); num.setAttribute('aria-label', 'Angle in degrees');
    const angle = el('div', 'crop__angle'); angle.append(slide, num);
    slide.onpointerdown = () => { keep(); base = { ...c }; }; slide.oninput = () => { base ??= { ...c }; turnTo(+slide.value); root.dataset.turning = ''; paint(); }; slide.onchange = () => { base = null; delete root.dataset.turning; settle(); };
    slide.ondblclick = () => { keep(); base = null; turnTo(0); settle(); };
    num.onchange = () => { keep(); base = null; turnTo(+num.value || 0); settle(); };
    const rulerB = button('Straighten', () => { ruler = !ruler; paint(); }, '', 'Draw a line along the horizon, or up an edge that should stand straight');
    const turns = el('div', 'crop__three'); turns.append(button('⟲ 90°', () => quarter(-1), '', 'Turn left'), button('⟳ 90°', () => quarter(1), '', 'Turn right'), button('Flip', () => { keep(); c.flip = !c.flip; c.a = -c.a; settle(); }, '', 'Mirror it'));
    const gridB = button('', () => { grid = GRIDS[(GRIDS.indexOf(grid) + 1) % GRIDS.length]; paint(); }, '', 'The lines over the frame (O)');
    const info = el('p', 'crop__info');
    const foot = el('div', 'crop__foot'); foot.append(button('Reset', () => { keep(); c = { ...whole }; want = 1; shape = 'orig'; lock = true; settle(); }), button('Cancel', () => finish(undefined), '', 'Esc'), button('Done', () => finish(result()), 'go', 'Enter'));
    side.append(el('h2', '', { textContent: title }), el('p', 'crop__note', { textContent: note ?? '' }), group('Shape', shapes, custom, pair), group('Angle', angle, rulerB, turns), group('Guides', gridB), el('p', 'crop__keys', { textContent: 'Drag inside the frame to move the photograph, outside it to turn it, an edge or corner to crop. Alt keeps the middle. X swaps, A locks, S straightens, O changes the lines, ⌘Z undoes.' }), info, foot);

    const pick = (k) => {
      keep(); custom.hidden = k !== 'custom';
      if (k === 'free') { lock = false; shape = 'free'; return paint(); }
      shape = k; lock = true;
      toShape(k === 'orig' ? turned() : k === 'custom' ? +cw.value / +ch.value : k);
      settle();
    };
    /** the frame in another shape, as it stands (a portrait frame takes a portrait shape), about as large as it was */
    const toShape = (v) => {
      const [ow, oh] = size();
      if (shape !== 'orig' && shape !== 'custom' && ow / oh < 0.995) v = 1 / v;
      c.ar = v; c.w = Math.max(ow, oh * v) / W; fit(); want = c.w;
    };
    const swap = () => { keep(); const [, oh] = size(); c.ar = 1 / c.ar; c.w = oh / W; if (shape === 'orig') shape = 'free'; lock = true; fit(); want = c.w; settle(); };
    const quarter = (d) => { keep(); const [, oh] = size(); c.t = (c.t + d + 4) % 4; c.ar = 1 / c.ar; c.w = oh / W; fit(); want = c.w; settle(); };
    const result = () => {
      const out = { cx: r5(c.cx), cy: r5(c.cy), w: r5(c.w), ar: r5(c.ar), ...(c.a ? { a: r5(c.a) } : {}), ...(c.t ? { t: c.t } : {}), ...(c.flip ? { flip: true } : {}) };
      return !c.a && !c.t && !c.flip && c.w > 0.9995 && Math.abs(c.ar / whole.ar - 1) < 0.0005 ? null : out;
    };

    // --- drawing ------------------------------------------------------------------------------------------------------
    const scaleFor = () => {
      const b = stage.getBoundingClientRect(), pad = 56, [ow, oh] = size(), [ex, ey] = reach(W, H, -th());
      return Math.min((b.width - 2 * pad) / ow, (b.height - 2 * pad) / oh, Math.min((b.width - 2 * pad) / (2 * ex), (b.height - 2 * pad) / (2 * ey)) * 1.7);
    };
    const paint = () => {
      const b = stage.getBoundingClientRect(), [ow, oh] = size();
      const [dx, dy] = toScreen((c.cx - view.cx) * W, (c.cy - view.cy) * H);
      Object.assign(img.style, { width: `${W * zoom}px`, height: `${H * zoom}px`, left: `${b.width / 2 - view.cx * W * zoom}px`, top: `${b.height / 2 - view.cy * H * zoom}px`, transformOrigin: `${100 * view.cx}% ${100 * view.cy}%`, transform: `rotate(${c.t * 90 + c.a}deg)${c.flip ? ' scaleX(-1)' : ''}` });
      Object.assign(frame.style, { width: `${ow * zoom}px`, height: `${oh * zoom}px`, left: `${b.width / 2 + (dx - ow / 2) * zoom}px`, top: `${b.height / 2 + (dy - oh / 2) * zoom}px` });
      const g = root.dataset.turning !== undefined ? 'Grid' : grid, at = (v) => `${v * 100}%`, rows = g === 'Thirds' ? [1 / 3, 2 / 3] : g === 'Golden' ? [0.382, 0.618] : g === 'Grid' ? Array.from({ length: 11 }, (_, i) => (i + 1) / 12) : [];
      lines.replaceChildren(...rows.flatMap((v) => { const h = el('i'), u = el('i'); h.style.cssText = `left:0;right:0;top:${at(v)};height:1px`; u.style.cssText = `top:0;bottom:0;left:${at(v)};width:1px`; return [h, u]; }));
      lines.dataset.grid = g;
      if (g === 'Diagonal') lines.innerHTML = '<svg viewBox="0 0 100 100" preserveAspectRatio="none"><path d="M0 0L100 100M100 0L0 100" vector-effect="non-scaling-stroke"/></svg>';
      for (const x of shapes.children) x.setAttribute('aria-pressed', String(String(shape) === x.dataset.shape));
      lockB.textContent = lock ? 'Shape locked' : 'Shape free'; lockB.setAttribute('aria-pressed', String(lock));
      rulerB.setAttribute('aria-pressed', String(ruler)); stage.dataset.ruler = ruler ? '' : 'off'; gridB.textContent = `Lines: ${grid.toLowerCase()}`;
      slide.value = String(c.a); if (document.activeElement !== num) num.value = c.a.toFixed(1);
      info.textContent = `${Math.round(ow)} × ${Math.round(oh)} of ${W} × ${H} pixels`;
      svg.innerHTML = rulerLine ? `<line x1="${rulerLine[0]}" y1="${rulerLine[1]}" x2="${rulerLine[2]}" y2="${rulerLine[3]}"/>` : '';
    };
    /** after a change: the frame in the middle again, at a size that fills the stage */
    const settle = () => { c.w = Math.min(c.w, 2); fit(); view = { cx: c.cx, cy: c.cy }; zoom = scaleFor(); root.classList.add('crop--ease'); paint(); setTimeout(() => root.classList.remove('crop--ease'), 220); };

    // --- the hand -----------------------------------------------------------------------------------------------------
    const point = (e) => { const b = stage.getBoundingClientRect(); return [e.clientX - b.left - b.width / 2, e.clientY - b.top - b.height / 2]; };
    let last = 0;
    stage.onpointerdown = (e) => {
      if (e.button !== 0) return; e.preventDefault(); document.activeElement?.blur?.(); stage.setPointerCapture(e.pointerId);
      const [x, y] = point(e), h = e.target.dataset?.h, b = stage.getBoundingClientRect();
      if (ruler) { rulerLine = [x + b.width / 2, y + b.height / 2, x + b.width / 2, y + b.height / 2]; return; }
      if (h) { keep(); const [ow, oh] = size(); sizing = { h, x, y, c: { ...c }, box: [-ow / 2, -oh / 2, ow / 2, oh / 2] }; return; }
      const f = frame.getBoundingClientRect();
      if (e.clientX > f.left && e.clientX < f.right && e.clientY > f.top && e.clientY < f.bottom) {
        if (performance.now() - last < 350) return finish(result()); last = performance.now();
        grab = { x, y, c: { ...c } }; stage.dataset.grab = ''; return;
      }
      keep(); base = { ...c }; grab = { spin: Math.atan2(y, x), a: c.a }; root.dataset.turning = '';
    };
    stage.onpointermove = (e) => {
      const [x, y] = point(e), b = stage.getBoundingClientRect();
      if (rulerLine) { rulerLine[2] = x + b.width / 2; rulerLine[3] = y + b.height / 2; return paint(); }
      if (sizing) return resize((x - sizing.x) / zoom, (y - sizing.y) / zoom, e.altKey, e.shiftKey);
      if (!grab) { const f = frame.getBoundingClientRect(), out = e.clientX < f.left || e.clientX > f.right || e.clientY < f.top || e.clientY > f.bottom; stage.dataset.over = out ? 'out' : 'in'; return; }
      if (grab.spin !== undefined) { let d = (Math.atan2(y, x) - grab.spin) / RAD; d = ((d + 540) % 360) - 180; turnTo(grab.a + d); return paint(); }
      const [px, py] = toPhoto((x - grab.x) / zoom, (y - grab.y) / zoom);
      if (!grab.kept && Math.hypot(x - grab.x, y - grab.y) > 2) { grab.kept = true; keep(); }
      c.cx = grab.c.cx - px / W; c.cy = grab.c.cy - py / H; inside(); view = { cx: c.cx, cy: c.cy }; paint();
    };
    stage.onpointerup = () => {
      if (rulerLine) {
        const [x1, y1, x2, y2] = rulerLine; rulerLine = null;
        if (Math.hypot(x2 - x1, y2 - y1) > 12) { let d = Math.atan2(y2 - y1, x2 - x1) / RAD; d = ((d + 45) % 90 + 90) % 90 - 45; keep(); base = null; turnTo(c.a - d); ruler = false; }
        return settle();
      }
      const was = sizing || grab; sizing = null; grab = null; base = null; delete stage.dataset.grab; delete root.dataset.turning;
      if (was) settle();
    };
    /** the frame's edges under the hand, the opposite ones where they were, inside the photograph */
    const resize = (dx, dy, middle, oneShape) => {
      const { h, box, c: c0 } = sizing, E = h.includes('e'), Wst = h.includes('w'), N = h.includes('n'), So = h.includes('s'), min = Math.max(40, W * 0.03);
      const held = lock || oneShape, ar = c0.ar, [l, t, r, b] = box, k = middle ? 2 : 1;
      let nw = r - l + (E ? dx : Wst ? -dx : 0) * k, nh = b - t + (So ? dy : N ? -dy : 0) * k;
      if (held) { if ((E || Wst) && (N || So)) nw = (nw + nh * ar) / 2; else if (N || So) nw = nh * ar; nw = Math.max(nw, min, min * ar); nh = nw / ar; } else { nw = Math.max(nw, min); nh = Math.max(nh, min); }
      const boxOf = (w, hh) => { const x0 = middle || !(E || Wst) ? -w / 2 : E ? l : r - w, y0 = middle || !(N || So) ? -hh / 2 : So ? t : b - hh; return [x0, y0, x0 + w, y0 + hh]; };
      const ok = (w, hh) => { const q = boxOf(w, hh), [px, py] = toPhoto((q[0] + q[2]) / 2, (q[1] + q[3]) / 2), x = c0.cx * W + px, y = c0.cy * H + py, [ex, ey] = reach(w, hh); return x - ex >= -0.01 && x + ex <= W + 0.01 && y - ey >= -0.01 && y + ey <= H + 0.01; };
      const far = (w0, h0, w1, h1) => { if (ok(w1, h1)) return [w1, h1]; let a = 0, z = 1; for (let i = 0; i < 22; i++) { const m = (a + z) / 2; if (ok(w0 + (w1 - w0) * m, h0 + (h1 - h0) * m)) a = m; else z = m; } return [w0 + (w1 - w0) * a, h0 + (h1 - h0) * a]; };
      let w = r - l, hh = b - t;
      if (held) [w, hh] = far(w, hh, nw, nh); else { [w, hh] = far(w, hh, nw, hh); [w, hh] = far(w, hh, w, nh); }
      const q = boxOf(w, hh), [px, py] = toPhoto((q[0] + q[2]) / 2, (q[1] + q[3]) / 2);
      Object.assign(c, { cx: c0.cx + px / W, cy: c0.cy + py / H, w: w / W, ar: w / hh }); want = c.w;
      if (!held) shape = 'free'; paint();
    };

    const keys = (e) => {
      e.stopPropagation();
      if (e.key === 'Escape') { e.preventDefault(); return ruler ? ((ruler = false), paint()) : finish(undefined); }
      if (e.key === 'Enter') { e.preventDefault(); e.target.matches?.('input') && e.target.blur(); return finish(result()); }
      if (e.target.matches?.('input[type=number]')) return;
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return back(); }
      if ((e.metaKey || e.ctrlKey) && (e.key === '[' || e.key === ']')) { e.preventDefault(); return quarter(e.key === '[' ? -1 : 1); }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      const k = e.key.toLowerCase(), step = e.shiftKey ? 10 : 1;
      if (k === 'x') swap(); else if (k === 'a') lockB.click(); else if (k === 'o') gridB.click(); else if (k === 's') rulerB.click();
      else if (k.startsWith('arrow') && !e.target.matches?.('input')) { e.preventDefault(); keep(); const [px, py] = toPhoto(k === 'arrowleft' ? step : k === 'arrowright' ? -step : 0, k === 'arrowup' ? step : k === 'arrowdown' ? -step : 0); c.cx -= px / (W * zoom); c.cy -= py / (H * zoom); inside(); view = { cx: c.cx, cy: c.cy }; paint(); }
    };
    const onresize = () => settle();
    addEventListener('keydown', keys, true); addEventListener('resize', onresize);
    finish = (v) => { removeEventListener('keydown', keys, true); removeEventListener('resize', onresize); root.remove(); Crop.now = null; answer(v); };
    Crop.now = { get c() { return c; }, result, finish };
    settle(); root.classList.remove('crop--ease');
  });
  const Crop = (window.Crop = { css, open, now: null });
})();
