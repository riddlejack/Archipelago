// Preflight: the rules Jack keeps repeating about the photography rooms, measured in a real browser before he is
// shown a page (docs/photography-run/rooms/PREFLIGHT.md, section 4, the [script] rules). Headless Chrome with the GPU
// on, at 2000x1200 CSS px and 2x (his window), 1440x900 and 1280x720, scrolled with real scroll gestures.
//
//   node tools/page-checks/preflight.mjs <url> [--out <dir>] [--only a,b] [--titles "<css selector>"] [--tier 0-4|auto]
//
// The rooms' governor is held at tier 0 by default (?tier=0): headless Chrome fools its refresh-rate estimate.
// Checks (in priority order): gallery, rail, caption, canvases, titles, fling, directions, seams.
// One line per check (PASS, WARN or FAIL, with the evidence under it); report.json and the contact sheets go to the
// out directory (default: $TMPDIR/preflight/<page>). Exits 1 on any FAIL. See README.md for what each check measures.
import { mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { launch, setViewport, gesture, sleep } from './cdp.mjs';

// --- arguments ----------------------------------------------------------------------------------------------------
const ALL = ['gallery', 'rail', 'caption', 'canvases', 'titles', 'fling', 'directions', 'seams'];
const argv = process.argv.slice(2);
let url = '';
let outDir = '';
let only = ALL;
let tier = '0';
const titleSels = [];
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--out') outDir = argv[++i];
  else if (a === '--only') only = argv[++i].split(',').map((s) => s.trim()).filter(Boolean);
  else if (a === '--titles') titleSels.push(argv[++i]);
  else if (a === '--tier') tier = argv[++i];
  else if (a.startsWith('--')) { console.error(`unknown option ${a}`); process.exit(2); }
  else url = a;
}
if (!url || only.some((c) => !ALL.includes(c)) || !/^([0-4]|auto)$/.test(tier)) {
  console.error('usage: node tools/page-checks/preflight.mjs <url> [--out <dir>] [--only ' + ALL.join(',') + '] [--titles "<css selector>"] [--tier 0-4|auto]');
  process.exit(2);
}
const want = (c) => only.includes(c);
const slug = (() => { try { const u = new URL(url); return (u.pathname.replace(/^\/|\/$/g, '').replace(/[^\w]+/g, '-') || 'home'); } catch { return 'page'; } })();
outDir = resolve(outDir || join(tmpdir(), 'preflight', slug));
// The rooms' quality governor (components/room/governor.ts) is held at a tier with its own ?tier= switch: in headless
// Chrome its estimate of the display's refresh rate is fooled (it takes 144 Hz for 60) and it steps down to the still
// frames within seconds, which Jack's window does not. --tier auto leaves it free; --tier 4 checks the lowest tier.
const pageUrl = (() => { if (tier === 'auto') return url; try { const u = new URL(url); if (!u.searchParams.has('tier')) u.searchParams.set('tier', tier); return u.href; } catch { return url; } })();
mkdirSync(outDir, { recursive: true });

const DPR = 2;
const PRIMARY = [2000, 1200];
const SECOND = [1440, 900];
const THIRD = [1280, 720];
const GUTTER_TOL = 1; // px, edges and gaps
const TITLE_MARK = 0.45; // screens of scroll
const FLING_MARK = 1.5; // seconds
const CANVAS_MP = 2.5;
const UPSCALE = 0.9; // natural px per device px
const CAPTION_MIN = 0.25; // share of the named photograph on screen

// --- the in-page measuring library (installed on every document) --------------------------------------------------
const LIB = String.raw`
window.__pf = (() => {
  const css = (e, p) => getComputedStyle(e, p);
  const alpha = (c) => {
    if (!c || c === 'transparent') return 0;
    let m = c.match(/\/\s*([\d.]+)(%?)\s*\)\s*$/);
    if (m) return m[2] ? parseFloat(m[1]) / 100 : parseFloat(m[1]);
    m = c.match(/^rgba\(([^)]*)\)$/);
    if (m) { const p = m[1].split(','); return p.length === 4 ? parseFloat(p[3]) : 1; }
    return 1;
  };
  const sel = (el) => {
    if (!el || el.nodeType !== 1) return '';
    const parts = [];
    for (let e = el; e && e.nodeType === 1 && e !== document.body && parts.length < 4; e = e.parentElement) {
      if (e.id) { parts.unshift('#' + e.id); break; }
      let s = e.tagName.toLowerCase();
      const cls = [...e.classList].filter((c) => !c.startsWith('astro-')).slice(0, 2);
      if (cls.length) s += '.' + cls.join('.');
      else {
        const a = [...e.attributes].find((x) => x.name.startsWith('data-') && !x.name.startsWith('data-astro'));
        if (a) s += '[' + a.name + (a.value && a.value.length < 24 ? '="' + a.value + '"' : '') + ']';
      }
      const p = e.parentElement;
      if (p) {
        const same = [...p.children].filter((c) => c.tagName === e.tagName && c.className === e.className);
        if (same.length > 1) s += ':nth-child(' + ([...p.children].indexOf(e) + 1) + ')';
      }
      parts.unshift(s);
    }
    return parts.join(' > ');
  };
  const effOp = (el, stop) => {
    let o = 1;
    for (let e = el; e && e.nodeType === 1 && e !== stop; e = e.parentElement) {
      const s = css(e);
      if (s.display === 'none') return 0;
      o *= parseFloat(s.opacity);
    }
    return o;
  };
  const ownText = (e) => { for (const n of e.childNodes) if (n.nodeType === 3 && n.textContent.trim()) return true; return false; };
  // rendered at all: not inside display: none, a closed <details>, or content-visibility: hidden
  const rendered = (e) => (e.checkVisibility ? e.checkVisibility({ contentVisibilityAuto: true }) : css(e).display !== 'none');
  const textParts = (root) => {
    const out = [];
    const walk = (e) => {
      if (css(e).display === 'none' || !rendered(e)) return;
      if (ownText(e) && e.getClientRects().length) out.push(e);
      for (const c of e.children) walk(c);
    };
    walk(root);
    return out;
  };
  const railBox = () => {
    const r = document.querySelector('.rail, [data-rail]');
    if (!r || css(r).display === 'none') return null;
    const b = r.getBoundingClientRect();
    return b.width > 1 && b.height > 1 ? b : null;
  };
  const heading = (el) => {
    let best = null, fs = 0;
    for (const p of textParts(el)) { const f = parseFloat(css(p).fontSize); if (f > fs + 0.5) { fs = f; best = p; } }
    return best || el;
  };
  const partOp = (p, base, el) => {
    let o = base;
    for (let e = p; e && e !== el; e = e.parentElement) o *= parseFloat(css(e).opacity);
    const s = css(p);
    if (s.visibility !== 'visible') return 0;
    return o * alpha(s.color);
  };
  // the first ancestor (below stop, if given) that cuts the rectangle off (overflow other than visible, or a
  // clip-path), if any
  const clipper = (r, el, stop) => {
    let fixed = css(el).position === 'fixed';
    for (let a = el.parentElement; a && a !== document.documentElement && a !== stop; a = a.parentElement) {
      const s = css(a);
      const contains = s.transform !== 'none' || s.filter !== 'none' || /paint|strict|content/.test(s.contain);
      if (!fixed || contains) {
        if (s.overflowX !== 'visible' || s.overflowY !== 'visible' || s.clipPath !== 'none') {
          const b = a.getBoundingClientRect();
          if (r.left < b.left - 1 || r.right > b.right + 1 || r.top < b.top - 1 || r.bottom > b.bottom + 1) return sel(a);
        }
        if (contains) fixed = false;
      }
      if (s.position === 'fixed') fixed = true;
    }
    return null;
  };
  const place = (r, el, vw, vh, rb) => {
    if (r.width < 2 || r.height < 2) return 'no box';
    if (r.left < -1 || r.top < -1 || r.right > vw + 1 || r.bottom > vh + 1) return 'not wholly in the window (top ' + Math.round(r.top) + ', bottom ' + Math.round(r.bottom) + ')';
    if (rb && r.left < rb.right - 1 && r.right > rb.left + 1 && r.top < rb.bottom && r.bottom > rb.top) return 'over the rail';
    const c = clipper(r, el);
    return c ? 'cut off by ' + c : '';
  };
  /** Is the title readable now? Its heading (largest text) wholly in the window, clear of the rail, not cut off,
   * at effective opacity (its own times its ancestors', and its colour's alpha) of 0.95 or more. "all" is the same
   * test over every line of text in the element. */
  const readable = (el) => {
    if (!el || !el.isConnected) return { ok: false, okAll: false, why: 'not in the page', op: 0 };
    const vw = innerWidth, vh = innerHeight, rb = railBox();
    const base = effOp(el);
    const h = heading(el);
    const hr = h.getBoundingClientRect();
    const hop = h === el ? (css(el).visibility === 'visible' ? base * alpha(css(el).color) : 0) : partOp(h, base, el);
    let opAll = hop, lim = h, U = { left: hr.left, top: hr.top, right: hr.right, bottom: hr.bottom };
    for (const p of textParts(el)) {
      const r = p.getBoundingClientRect();
      U = { left: Math.min(U.left, r.left), top: Math.min(U.top, r.top), right: Math.max(U.right, r.right), bottom: Math.max(U.bottom, r.bottom) };
      const o = partOp(p, base, el);
      if (o < opAll) { opAll = o; lim = p; }
    }
    U.width = U.right - U.left; U.height = U.bottom - U.top;
    const where = place(hr, h, vw, vh, rb);
    const whereAll = place(U, h, vw, vh, rb);
    const why = where || (hop < 0.95 ? 'opacity ' + hop.toFixed(2) : '');
    const whyAll = whereAll || (opAll < 0.95 ? 'opacity ' + opAll.toFixed(2) + ' (' + sel(lim) + ')' : '');
    const inView = Math.max(0, Math.min(hr.bottom, vh) - Math.max(hr.top, 0)) / Math.max(1, hr.height);
    return { ok: !why, okAll: !whyAll, why, whyAll, op: +hop.toFixed(3), opAll: +opAll.toFixed(3), top: Math.round(hr.top), bottom: Math.round(hr.bottom), left: Math.round(hr.left), right: Math.round(hr.right), inView: +inView.toFixed(2), head: sel(h) };
  };
  /** Anything painted behind the title: a background, a backdrop filter, a pseudo-element with a background or a
   * shadow, a box-shadow (on the title, a descendant, or an ancestor smaller than half the window that lies under
   * its heading), and any text-shadow blurred more than 3 px on its lines. */
  const backings = (el) => {
    const vw = innerWidth, vh = innerHeight, out = [];
    const h = heading(el);
    const hr = h.getBoundingClientRect();
    const hits = (r) => r.left < hr.right && r.right > hr.left && r.top < hr.bottom && r.bottom > hr.top;
    const cands = [el, ...el.querySelectorAll('*')];
    for (let a = el.parentElement; a && a !== document.body; a = a.parentElement) {
      const r = a.getBoundingClientRect();
      if (r.width * r.height > 0.5 * vw * vh) break;
      cands.push(a);
    }
    for (const e of cands) {
      const s = css(e);
      if (s.display === 'none' || s.visibility !== 'visible') continue;
      const o = effOp(e);
      if (o < 0.05) continue;
      const r = e.getBoundingClientRect();
      if (r.width >= 1 && r.height >= 1 && hits(r)) {
        if (alpha(s.backgroundColor) * o > 0.03) out.push(sel(e) + ' background ' + s.backgroundColor);
        if (s.backgroundImage !== 'none') out.push(sel(e) + ' background-image ' + s.backgroundImage.slice(0, 90));
        if (s.backdropFilter && s.backdropFilter !== 'none') out.push(sel(e) + ' backdrop-filter ' + s.backdropFilter);
        if (s.boxShadow !== 'none' && alpha(s.boxShadow.split(/\)\s/)[0] + ')') * o > 0.03) out.push(sel(e) + ' box-shadow ' + s.boxShadow.slice(0, 80));
        for (const pe of ['::before', '::after']) {
          const p = css(e, pe);
          if (p.content === 'none' || p.content === 'normal' || p.display === 'none') continue;
          const po = o * parseFloat(p.opacity);
          if (po < 0.05) continue;
          if (alpha(p.backgroundColor) > 0.03 || p.backgroundImage !== 'none' || (p.backdropFilter && p.backdropFilter !== 'none') || p.boxShadow !== 'none')
            out.push(sel(e) + pe + ' opacity ' + po.toFixed(2) + ' ' + (p.backgroundImage !== 'none' ? p.backgroundImage.slice(0, 90) : alpha(p.backgroundColor) > 0.03 ? 'background ' + p.backgroundColor : p.boxShadow !== 'none' ? 'box-shadow' : 'backdrop-filter'));
        }
      }
      if (s.textShadow !== 'none' && ownText(e) && (e === el || el.contains(e))) {
        for (const sh of s.textShadow.split(/,(?![^(]*\))/)) {
          const col = (sh.match(/(rgba?\([^)]*\)|oklch\([^)]*\)|color\([^)]*\)|#[0-9a-f]+)/i) || [''])[0];
          const lens = sh.replace(col, '').trim().split(/\s+/).map(parseFloat);
          const blur = lens[2] || 0;
          if (blur > 3 && alpha(col || 'rgb(0 0 0)') > 0.05) { out.push(sel(e) + ' text-shadow blur ' + blur + 'px ' + col); break; }
        }
      }
    }
    return [...new Set(out)];
  };
  let titles = [];
  const findTitles = (extra) => {
    const set = new Set(document.querySelectorAll('[data-announce]'));
    const missing = [];
    for (const s of extra) { let n = 0; try { for (const e of document.querySelectorAll(s)) { set.add(e); n++; } } catch (e) { missing.push(s + ' (bad selector)'); continue; } if (!n) missing.push(s); }
    titles = [...set].sort((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    return { missing, titles: titles.map((t, i) => {
      // the stretch of page it can be seen in: a sticky title moves inside its parent, so the outermost sticky
      // ancestor's parent bounds it
      let box = t;
      for (let a = t; a && a !== document.body; a = a.parentElement) if (css(a).position === 'sticky') box = a.parentElement;
      const r = box.getBoundingClientRect();
      return { i, sel: sel(t), text: heading(t).textContent.trim().replace(/\s+/g, ' ').slice(0, 50), from: Math.round(r.top + scrollY), to: Math.round(r.bottom + scrollY), box: sel(box) };
    }) };
  };
  const titleState = (i) => readable(titles[i]);
  // for the paint test: the heading's box, and the heading hidden or shown again
  const headRect = (i) => { const r = heading(titles[i]).getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, h: r.height }; };
  const saved = new Map();
  const hideHead = (i, on) => {
    const h = heading(titles[i]);
    if (on) { saved.set(h, [h.style.getPropertyValue('visibility'), h.style.getPropertyPriority('visibility')]); h.style.setProperty('visibility', 'hidden', 'important'); }
    else { const [v, p] = saved.get(h) || ['', '']; if (v) h.style.setProperty('visibility', v, p); else h.style.removeProperty('visibility'); saved.delete(h); }
    return true;
  };
  /** share of pixels that differ clearly (summed channels over 60) between two JPEG frames of one box */
  const paintDiff = async (a, b) => {
    const load = async (s) => createImageBitmap(await (await fetch('data:image/jpeg;base64,' + s)).blob());
    const A = await load(a), B = await load(b);
    const w = Math.min(A.width, B.width), h = Math.min(A.height, B.height);
    if (!w || !h) return 0;
    const c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(A, 0, 0); const da = x.getImageData(0, 0, w, h).data;
    x.clearRect(0, 0, w, h); x.drawImage(B, 0, 0); const db = x.getImageData(0, 0, w, h).data;
    let n = 0;
    for (let k = 0; k < da.length; k += 4) if (Math.abs(da[k] - db[k]) + Math.abs(da[k + 1] - db[k + 1]) + Math.abs(da[k + 2] - db[k + 2]) > 60) n++;
    return n / (w * h);
  };
  const titleBackings = (i) => backings(titles[i]);

  // --- a sampler that runs after each frame's own animation callbacks ---
  let samp = null;
  const startSampler = () => {
    samp = { t0: performance.now(), rows: [], on: true };
    const s = samp;
    const tick = () => requestAnimationFrame(() => setTimeout(() => {
      if (!s.on) return;
      s.rows.push([Math.round(performance.now() - s.t0), Math.round(scrollY), titles.map((t) => (readable(t).ok ? 1 : 0)).join('')]);
      tick();
    }, 0));
    tick();
    return true;
  };
  const stopSampler = () => { if (!samp) return null; samp.on = false; const r = samp.rows; samp = null; return r; };
  const frames = (n = 2) => new Promise((res) => { let k = 0; const f = () => (++k >= n ? setTimeout(res, 0) : requestAnimationFrame(f)); requestAnimationFrame(f); });

  // --- the rail's caption ---
  const visFrac = (r) => {
    const a = r.width * r.height;
    if (a < 1) return 0;
    const x = Math.max(0, Math.min(r.right, innerWidth) - Math.max(r.left, 0));
    const y = Math.max(0, Math.min(r.bottom, innerHeight) - Math.max(r.top, 0));
    return (x * y) / a;
  };
  const bigMedia = (e) => [...e.querySelectorAll('img, video, canvas')].filter((m) => { const r = m.getBoundingClientRect(); return r.width > 60 && r.height > 60 && css(m).visibility === 'visible' && css(m).display !== 'none'; });
  const captionState = () => {
    const now = document.querySelector('[data-room-now]');
    const room = document.querySelector('[data-room]');
    if (!now || !room) return null;
    const tEl = now.querySelector('[data-now-title]') || now;
    const text = (tEl.textContent || '').trim();
    const tr = tEl.getBoundingClientRect();
    const shown = !!text && effOp(tEl) > 0.05 && css(tEl).visibility === 'visible' && tr.height > 2 && tr.bottom > 0 && tr.top < innerHeight && clipper(tr, tEl) === null;
    const id = room.dataset.active || null;
    let frac = 0, standFrac = 0, photoSel = null, standSel = null;
    if (id) {
      const q = CSS.escape(id);
      for (const e of document.querySelectorAll('[data-photo="' + q + '"]')) {
        if (e.closest('dialog') || e.dataset.shown === 'false') continue;
        const m = e.querySelector('.photo__frame') || e.querySelector('img') || e;
        const f = visFrac(m.getBoundingClientRect());
        if (f > frac) { frac = f; photoSel = sel(e); }
      }
      for (const e of document.querySelectorAll('[data-room-photo="' + q + '"]')) {
        const media = bigMedia(e);
        if (media.length) { for (const m of media) { const f = visFrac(m.getBoundingClientRect()); if (f > frac) { frac = f; photoSel = sel(e); } } }
        else { const f = visFrac(e.getBoundingClientRect()); if (f > standFrac) { standFrac = f; standSel = sel(e); } }
      }
    }
    return { y: Math.round(scrollY), text: text.slice(0, 50), shown, id, frac: +frac.toFixed(3), photoSel, standFrac: +standFrac.toFixed(3), standSel };
  };

  // --- the rail ---
  const railState = () => {
    const r = document.querySelector('.rail, [data-rail]');
    if (!r || css(r).display === 'none') return null;
    const scrollers = [], overflowing = [];
    const inner = r.querySelector('.rail__inner') || r;
    let bottom = 0, bottomSel = '';
    for (const e of [r, ...r.querySelectorAll('*')]) {
      const s = css(e);
      if (s.display === 'none') continue;
      if (/auto|scroll/.test(s.overflowY + ' ' + s.overflowX)) {
        scrollers.push(sel(e));
        if (e.scrollHeight > e.clientHeight + 1 || e.scrollTop > 0) overflowing.push({ sel: sel(e), scrollHeight: e.scrollHeight, clientHeight: e.clientHeight, scrollTop: Math.round(e.scrollTop) });
      }
      // how far down the rail's content reaches (content cut off by the rail's own box counts; a collapsed panel
      // inside it does not)
      if ((ownText(e) || /^(IMG|SVG|CANVAS|svg)$/.test(e.tagName)) && s.visibility === 'visible' && effOp(e) > 0.05 && rendered(e)) {
        const b = e.getBoundingClientRect();
        if (b.height > 0 && b.bottom > bottom && clipper(b, e, inner) === null) { bottom = b.bottom; bottomSel = sel(e); }
      }
    }
    const sticky = css(inner).position === 'sticky' || css(r).position === 'sticky' || css(r).position === 'fixed';
    const details = [...r.querySelectorAll('details')].filter((d) => { const s = d.querySelector('summary'); if (!s) return false; const b = s.getBoundingClientRect(); return b.width > 0 && b.height > 0 && effOp(s) > 0.5 && css(s).visibility === 'visible' && b.top >= 0 && b.bottom <= innerHeight; }).map((d) => { const b = d.querySelector('summary').getBoundingClientRect(); return { sel: sel(d), open: d.open, x: Math.round(b.left + Math.min(b.width / 2, 30)), y: Math.round(b.top + b.height / 2) }; });
    return { scrollers, overflowing, sticky, bottom: Math.round(bottom), bottomSel, vh: innerHeight, details };
  };
  const detailsOpen = (s) => { const d = document.querySelector(s); return d ? d.open : null; };
  const summaryAt = (s) => { const d = document.querySelector(s); const m = d && d.querySelector('summary'); if (!m) return null; const b = m.getBoundingClientRect(); return { x: Math.round(b.left + Math.min(b.width / 2, 30)), y: Math.round(b.top + b.height / 2) }; };

  // --- canvases ---
  const canvases = () => [...document.querySelectorAll('canvas')].map((c) => {
    const r = c.getBoundingClientRect();
    let w = 0, h = 0;
    try { w = c.width; h = c.height; } catch {}
    const shown = css(c).display !== 'none' && r.width > 0 && rendered(c);
    const onScreen = shown && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
    const seen = onScreen && css(c).visibility === 'visible' && effOp(c) > 0.05;
    return { sel: sel(c), w, h, mp: +((w * h) / 1e6).toFixed(2), cssW: Math.round(r.width), cssH: Math.round(r.height), shown, onScreen, seen };
  });

  // --- the photo column ---
  // an image's own pixels: with a srcset in w descriptors, naturalWidth is the slot's width, not the file's
  const dims = new Map();
  const fileDims = async (src) => {
    if (!dims.has(src)) { const im = new Image(); im.src = src; try { await im.decode(); } catch {} dims.set(src, [im.naturalWidth, im.naturalHeight]); }
    return dims.get(src);
  };
  const gallery = async () => {
    const col = document.querySelector('.scroll') || document.querySelector('section[data-visit]')?.parentElement;
    if (!col) return null;
    const cr = col.getBoundingClientRect();
    const Y = scrollY, dpr = devicePixelRatio, vw = innerWidth;
    const visible = (e) => { const s = css(e); return s.display !== 'none' && s.visibility === 'visible' && effOp(e) > 0.05 && rendered(e); };
    const mediaOf = (b) => {
      const out = [];
      for (const m of b.querySelectorAll('img, video, canvas, svg')) {
        if (m.tagName.toLowerCase() === 'svg' && m.parentElement && m.parentElement.closest('svg')) continue;
        const r = m.getBoundingClientRect();
        if (r.width < 40 || r.height < 40 || !visible(m)) continue;
        // an image fills its frame (object-fit: cover clips it there)
        const f = m.closest('.photo__frame');
        out.push({ el: m, r: f ? f.getBoundingClientRect() : r, tag: m.tagName.toLowerCase() });
      }
      return out;
    };
    const union = (ms) => ms.reduce((u, m) => ({ l: Math.min(u.l, m.r.left), r: Math.max(u.r, m.r.right), t: Math.min(u.t, m.r.top + Y), b: Math.max(u.b, m.r.bottom + Y) }), { l: Infinity, r: -Infinity, t: Infinity, b: -Infinity });
    const blocks = [];
    const sections = [...col.querySelectorAll('section[data-visit]')];
    for (const sec of sections) {
      for (const b of sec.children) {
        const s = css(b);
        if (/^(SCRIPT|STYLE|TEMPLATE)$/.test(b.tagName) || s.display === 'none' || s.position === 'absolute' || s.position === 'fixed') continue;
        const br = b.getBoundingClientRect();
        if (br.height < 2) continue;
        const ms = mediaOf(b);
        let kind = ms.some((m) => m.tag === 'img') ? 'photo' : ms.some((m) => m.tag === 'video') ? 'clip' : ms.length ? 'drawn' : 'text';
        const u = union(ms);
        // a drawing with words set beside it (a figure and its sentence) is a composition, not a band of the gallery
        if (kind === 'drawn' && [...b.querySelectorAll('*')].some((t) => { if (!ownText(t) || !visible(t)) return false; const r = t.getBoundingClientRect(); return r.width > 40 && r.top + Y < u.b && r.bottom + Y > u.t && (r.left >= u.r - 1 || r.right <= u.l + 1); })) kind = 'figure+words';
        // cells of a row: its children that hold media, left to right
        const cells = [];
        if (ms.length && b.children.length > 1 && css(b).display === 'flex' && css(b).flexDirection.startsWith('row')) {
          for (const c of b.children) { const cm = mediaOf(c); if (cm.length) { const cu = union(cm); cells.push({ l: cu.l, r: cu.r, t: cu.t, b: cu.b, small: /small/.test(c.className) }); } }
        }
        // visible text under the block's media (a clip's caption hanging below it)
        let capBottom = null;
        if (ms.length) for (const t of b.querySelectorAll('figcaption, figcaption *')) { if (!ownText(t) || !visible(t)) continue; const r = t.getBoundingClientRect(); if (r.height > 2 && r.top + Y >= u.b - 1 && clipper(r, t) === null) capBottom = Math.max(capBottom ?? 0, r.bottom + Y); }
        const imgs = [];
        for (const m of ms) {
          if (m.tag !== 'img' && m.tag !== 'video') continue;
          const e = m.el, r = e.getBoundingClientRect();
          const src = m.tag === 'img' ? e.currentSrc || e.src : e.currentSrc || e.getAttribute('src') || '';
          const file = src.split('/').slice(-2).join('/');
          const [nw, nh] = m.tag === 'img' ? (e.complete && e.naturalWidth ? await fileDims(src) : [0, 0]) : [e.videoWidth, e.videoHeight];
          if (!nw || !nh) { imgs.push({ file, loaded: false }); continue; }
          const fit = css(e).objectFit;
          let sx = r.width / nw, sy = r.height / nh;
          if (fit === 'cover') sx = sy = Math.max(r.width / nw, r.height / nh);
          else if (fit === 'contain') sx = sy = Math.min(r.width / nw, r.height / nh);
          else if (fit === 'scale-down') sx = sy = Math.min(1, r.width / nw, r.height / nh);
          else if (fit === 'none') sx = sy = 1;
          const density = 1 / (Math.max(sx, sy) * dpr);
          imgs.push({ file, loaded: true, nw, nh, shownW: Math.round(nw * sx), density: +density.toFixed(3), y: Math.round(r.top + Y), tag: m.tag });
        }
        blocks.push({ sel: sel(b), section: sec.id, kind, top: Math.round(br.top + Y), bottom: Math.round(br.bottom + Y), l: +u.l.toFixed(1), r: +u.r.toFixed(1), t: +u.t.toFixed(1), b: +u.b.toFixed(1), cells, capBottom, imgs, transform: s.transform !== 'none' ? s.transform : null });
      }
    }
    const gaps = [...col.querySelectorAll('.row')].map((r) => parseFloat(css(r).columnGap)).filter((g) => g > 0);
    const gm = {}; for (const g of gaps) gm[g] = (gm[g] || 0) + 1;
    const gutter = gaps.length ? +Object.entries(gm).sort((a, b) => b[1] - a[1])[0][0] : 12;
    return { col: { l: cr.left, r: cr.right }, vw, dpr, gutter, blocks };
  };

  const seamMasks = () => {
    const out = [];
    const push = (r, m = 0) => { if (r.width > 1 && r.height > 1 && r.bottom + m > 0 && r.top - m < innerHeight) out.push([Math.round(r.left - m), Math.round(r.top - m), Math.round(r.right + m), Math.round(r.bottom + m)]); };
    // photographs and clips with 48 px round them (their drop shadows, captions and focus rings), drawings in svg
    for (const e of document.querySelectorAll('img, video, .photo__frame, [data-clip]')) { const r = e.getBoundingClientRect(); if (r.bottom < -48 || r.top > innerHeight + 48) continue; const s = css(e); if (s.display !== 'none' && s.visibility === 'visible' && rendered(e)) push(r, 48); }
    for (const e of document.querySelectorAll('svg')) { const r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight) continue; if (css(e).display !== 'none' && rendered(e)) push(r); }
    for (const e of document.querySelectorAll('body *')) { if (!ownText(e)) continue; const r = e.getBoundingClientRect(); if (r.bottom < 0 || r.top > innerHeight || r.width < 1) continue; const s = css(e); if (s.visibility !== 'visible' || effOp(e) < 0.05 || !rendered(e)) continue; for (const q of e.getClientRects()) push(q, 2); }
    return out;
  };
  const info = () => ({ h: document.documentElement.scrollHeight, vw: innerWidth, vh: innerHeight, dpr: devicePixelRatio, y: Math.round(scrollY), tier: window.__governor ? window.__governor.tier : null, tierChanges: window.__governor ? window.__governor.changes.slice() : [], ready: document.readyState });
  return { findTitles, titleState, titleBackings, headRect, hideHead, paintDiff, startSampler, stopSampler, frames, captionState, railState, detailsOpen, summaryAt, canvases, gallery, seamMasks, info, readable, sel };
})();
`;

// --- image work, done at the end in the same tab on about:blank -----------------------------------------------------
const ANA = String.raw`
window.__ana = (() => {
  const imgs = new Map();
  const load = async (key, b64, mime) => { const blob = await (await fetch('data:' + mime + ';base64,' + b64)).blob(); const bmp = await createImageBitmap(blob); imgs.set(key, bmp); return [bmp.width, bmp.height]; };
  const pixels = (bmp, w, h) => { const c = new OffscreenCanvas(w, h); const x = c.getContext('2d', { willReadFrequently: true }); x.drawImage(bmp, 0, 0, w, h); return x.getImageData(0, 0, w, h).data; };
  const lum = (d) => { const n = d.length / 4, L = new Float32Array(n); for (let i = 0; i < n; i++) L[i] = 0.2126 * d[4 * i] + 0.7152 * d[4 * i + 1] + 0.0722 * d[4 * i + 2]; return L; };
  /** mean absolute luminance difference (0-255) of two frames at 250 px wide, and the share of pixels off by more than 32 */
  /** and the same over the rail's strip alone (railFrac of the width from the left), where nothing runs on its own clock */
  const diff = (a, b, railFrac = 0) => {
    const A = imgs.get(a), B = imgs.get(b);
    const w = 250, h = Math.round((w * A.height) / A.width);
    const la = lum(pixels(A, w, h)), lb = lum(pixels(B, w, h));
    const rw = Math.floor(railFrac * w);
    let s = 0, big = 0, rs = 0;
    for (let i = 0; i < la.length; i++) { const d = Math.abs(la[i] - lb[i]); s += d; if (d > 32) big++; if (i % w < rw) rs += d; }
    return { mean: +(s / la.length).toFixed(2), big: +(big / la.length).toFixed(3), rail: rw ? +(rs / (rw * h)).toFixed(2) : 0 };
  };
  const toB64 = async (canvas, q = 0.82) => { const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: q }); const buf = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000)); return btoa(s); };
  /** tiles: [{ key, label }] in reading order */
  const sheet = async (tiles, cols, tileW, title) => {
    const first = imgs.get(tiles[0].key);
    const th = Math.round((tileW * first.height) / first.width), lab = 22, pad = 6, head = title ? 30 : 0;
    const rows = Math.ceil(tiles.length / cols);
    const c = new OffscreenCanvas(cols * (tileW + pad) + pad, head + rows * (th + lab + pad) + pad);
    const x = c.getContext('2d');
    x.fillStyle = '#202020'; x.fillRect(0, 0, c.width, c.height);
    x.font = '14px -apple-system, sans-serif'; x.textBaseline = 'middle';
    if (title) { x.fillStyle = '#fff'; x.fillText(title, pad, 16); }
    tiles.forEach((t, i) => {
      const cx = pad + (i % cols) * (tileW + pad), cy = head + pad + Math.floor(i / cols) * (th + lab + pad);
      x.fillStyle = t.warn ? '#ffb340' : '#ddd'; x.fillText(t.label, cx, cy + lab / 2);
      const b = imgs.get(t.key); if (b) x.drawImage(b, cx, cy + lab, tileW, th);
    });
    return toB64(c);
  };
  const crop = async (key, sx, sy, sw, sh, line) => {
    const b = imgs.get(key);
    const c = new OffscreenCanvas(sw, sh); const x = c.getContext('2d');
    x.drawImage(b, sx, sy, sw, sh, 0, 0, sw, sh);
    if (line !== undefined) { x.strokeStyle = 'rgba(255,0,200,0.8)'; x.setLineDash([6, 6]); x.beginPath(); x.moveTo(0, line - sy - 3); x.lineTo(12, line - sy - 3); x.moveTo(sw - 12, line - sy - 3); x.lineTo(sw, line - sy - 3); x.stroke(); }
    return toB64(c, 0.9);
  };
  /** rows where the luminance steps by minStep or more across two rows, concentrated (not a steep gradient), over at
   * least minFrac of the columns no mask covers, where those columns are at least minWidth of the frame */
  const seams = (key, masks, k, opts) => {
    const B = imgs.get(key), w = B.width, h = B.height;
    const L = lum(pixels(B, w, h));
    // a 5 px horizontal box blur, against dithering and grain
    const S = new Float32Array(L.length);
    for (let y = 0; y < h; y++) { let acc = 0; for (let x = 0; x < w; x++) { acc += L[y * w + x]; if (x >= 5) acc -= L[y * w + x - 5]; S[y * w + x] = acc / Math.min(5, x + 1); } }
    const masked = new Uint8Array(w * h);
    for (const [l, t, r, b] of masks) { const x0 = Math.max(0, Math.floor(l * k) - 2), x1 = Math.min(w, Math.ceil(r * k) + 2), y0 = Math.max(0, Math.floor(t * k) - 4), y1 = Math.min(h, Math.ceil(b * k) + 4); for (let y = y0; y < y1; y++) masked.fill(1, y * w + x0, y * w + x1); }
    const out = [];
    for (let y = 4; y < h - 4; y++) {
      let open = 0, step = 0, sum = 0;
      for (let x = 0; x < w; x++) {
        if (masked[(y - 3) * w + x] || masked[y * w + x] || masked[(y + 3) * w + x]) continue;
        open++;
        // a step: the change across two rows holds across six (a hairline returns to the same tone, a gradient
        // keeps changing)
        const d2 = S[(y + 1) * w + x] - S[(y - 1) * w + x];
        const d6 = S[(y + 3) * w + x] - S[(y - 3) * w + x];
        if (Math.abs(d2) >= opts.minStep && d2 * d6 > 0 && Math.abs(d6) >= 0.6 * Math.abs(d2) && Math.abs(d6) <= 2.2 * Math.abs(d2)) { step++; sum += Math.abs(d2); }
      }
      if (open >= opts.minWidth * w && step >= opts.minFrac * open) out.push({ y, frac: +(step / open).toFixed(2), open: +(open / w).toFixed(2), mean: +(sum / step).toFixed(1) });
    }
    // one candidate per run of adjacent rows
    const merged = [];
    for (const c of out) { const last = merged[merged.length - 1]; if (last && c.y - last.y2 <= 2) { last.y2 = c.y; if (c.frac > last.frac) Object.assign(last, { y: c.y, frac: c.frac, mean: c.mean, open: c.open }); } else merged.push({ ...c, y2: c.y }); }
    return merged;
  };
  return { load, diff, sheet, crop, seams, drop: (k) => imgs.delete(k), clear: () => imgs.clear() };
})();
`;

// --- reporting -------------------------------------------------------------------------------------------------------
const results = Object.fromEntries(ALL.map((c) => [c, { status: want(c) ? 'PASS' : 'SKIP', summary: [], findings: [], data: {} }]));
const RANK = { PASS: 0, SKIP: 0, WARN: 1, FAIL: 2 };
const find = (check, level, text, data = {}) => {
  const r = results[check];
  r.findings.push({ ...data, level, text });
  if (RANK[level] > RANK[r.status]) r.status = level;
};
const note = (check, text) => results[check].summary.push(text);
const t0 = Date.now();
const log = (s) => { if (process.env.VERBOSE) console.error(`[${((Date.now() - t0) / 1000).toFixed(0)}s] ${s}`); };
const errors = new Set();

// --- the browser ---------------------------------------------------------------------------------------------------
const chrome = await launch({ width: PRIMARY[0], height: PRIMARY[1], dpr: DPR, prefix: 'preflight-' });
const { page } = chrome;
await page.send('Runtime.enable');
await page.send('Page.enable');
await page.send('Page.addScriptToEvaluateOnNewDocument', { source: LIB });
page.on((d) => {
  if (d.method === 'Runtime.exceptionThrown') errors.add(d.params.exceptionDetails?.exception?.description?.split('\n')[0] ?? 'exception');
  else if (d.method === 'Runtime.consoleAPICalled' && d.params.type === 'error') errors.add('console.error: ' + d.params.args.map((a) => a.value ?? a.description ?? '').join(' ').slice(0, 160));
});
const ev = async (expr) => {
  const v = await page.ev(expr);
  if (v && v.__error) throw new Error(`page: ${v.__error}\n  in: ${expr.slice(0, 120)}`);
  return v;
};
const pf = (call) => ev(`window.__pf.${call}`);
const scrollY = () => ev('Math.round(scrollY)');
let VW = PRIMARY[0], VH = PRIMARY[1];
const gx = () => Math.round(VW * 0.62);
const gy = () => Math.round(VH * 0.5);
const move = async (dy, speed = 3000) => { if (Math.abs(dy) >= 1) await gesture(page, dy, { x: gx(), y: gy(), speed }); };
/** Scroll with gestures to page offset y (corrects a gesture that lands short). */
const goTo = async (y, speed = 3000) => {
  for (let k = 0; k < 3; k++) {
    const at = await scrollY();
    if (Math.abs(at - y) <= 1) return at;
    await move(y - at, speed);
  }
  return scrollY();
};
const shoot = async (y, scale, format = 'jpeg', quality = 70) => {
  const params = { format, optimizeForSpeed: true, clip: { x: 0, y, width: VW, height: VH, scale: scale / DPR } };
  if (format === 'jpeg') params.quality = quality;
  return (await page.send('Page.captureScreenshot', params)).data;
};
const tiers = [];
let loaded = null;
page.on((d) => { if (d.method === 'Page.loadEventFired' && loaded) loaded(); });
async function load(w, h) {
  VW = w; VH = h;
  await setViewport(page, w, h, DPR);
  await page.send('Page.navigate', { url: 'about:blank' });
  await sleep(200);
  const fired = new Promise((res) => (loaded = res));
  const nav = await page.send('Page.navigate', { url: pageUrl });
  if (nav.errorText) throw new Error(`could not load ${url}: ${nav.errorText}`);
  await Promise.race([fired, sleep(20000)]);
  loaded = null;
  // the rooms mount their generated layers after first paint, on an idle callback
  await sleep(3500);
  await ev(`scrollTo({ top: 0, behavior: 'instant' }), 1`);
  await sleep(300);
  const i = await pf('info()');
  log(`loaded ${w}x${h}: ${i.h} px tall, tier ${i.tier}`);
  return i;
}
const noteTier = async (where) => {
  const i = await pf('info()');
  if (i.tier !== null) tiers.push({ where, tier: i.tier, changes: i.tierChanges });
  return i;
};

// --- 5. titles: a slow sweep over each title's stretch at each size ---------------------------------------------------
async function painted(i, y) {
  const r = await pf(`headRect(${i})`);
  if (!r || r.w < 2 || r.h < 2) return null;
  const clip = { x: Math.max(0, r.x), y: Math.max(0, r.y) + y, width: Math.min(r.w, VW - Math.max(0, r.x)), height: Math.min(r.h, VH - Math.max(0, r.y)), scale: 0.5 / DPR };
  const grab = async () => (await page.send('Page.captureScreenshot', { format: 'jpeg', quality: 85, optimizeForSpeed: true, clip })).data;
  const a = await grab();
  await pf(`hideHead(${i}, true)`);
  await ev('window.__pf.frames(2)');
  const b = await grab();
  await pf(`hideHead(${i}, false)`);
  await ev('window.__pf.frames(2)');
  const c = await grab();
  const ab = await ev(`window.__pf.paintDiff(${JSON.stringify(a)}, ${JSON.stringify(b)})`);
  const cb = await ev(`window.__pf.paintDiff(${JSON.stringify(c)}, ${JSON.stringify(b)})`);
  const ac = await ev(`window.__pf.paintDiff(${JSON.stringify(a)}, ${JSON.stringify(c)})`);
  const floor = Math.max(0.015, 3 * ac);
  return { painted: ab > floor && cb > floor, hide: +Math.min(ab, cb).toFixed(3), base: +ac.toFixed(3) };
}
const titleRuns = {}; // size -> [{...}]
const shots = []; // evidence images written later
async function titlesAt(w, h) {
  const found = await pf(`findTitles(${JSON.stringify(titleSels)})`);
  for (const m of found.missing) find('titles', 'WARN', `--titles selector ${JSON.stringify(m)} matched nothing`);
  const size = `${w}x${h}`;
  titleRuns[size] = [];
  const fine = Math.round(h * 0.05);
  // a tenth of a screen while nothing of the title shows (a title that appears at once is then measured to within that)
  const coarse = Math.round(h * 0.1);
  const CADENCE = 130;
  for (const t of found.titles) {
    const start = Math.max(0, t.from - h - Math.round(h * 0.25));
    const end = t.to + Math.round(h * 0.5);
    // titles close together: the last sweep ran past this one's start, so it gets a fresh page
    if ((await scrollY()) > start + h * 0.1) { await load(w, h); await pf(`findTitles(${JSON.stringify(titleSels)})`); }
    if (start > (await scrollY())) { await goTo(start, 6000); await sleep(1200); }
    const steps = [];
    let readableSteps = 0, lastPaint = null;
    let seen = false, goneFor = 0, best = null, bestScore = -1, backs = new Set();
    for (let guard = 0; guard < 600; guard++) {
      const tStep = Date.now();
      const st = await pf(`titleState(${t.i})`);
      const y = await scrollY();
      // where it first passes on position and opacity, check that it is painted at all: the heading's box with the
      // heading shown, hidden, and shown again must differ by more than the scene moves on its own. Once only, at
      // that first step: the test takes a third of a second, and a title on a clock (a hold, a dismissal after a
      // pause) must meet the sweep's steady pace everywhere else.
      if (st.ok) {
        readableSteps++;
        if (readableSteps === 1) lastPaint = await painted(t.i, y);
        if (lastPaint && !lastPaint.painted) { st.ok = false; st.why = `not painted: hiding the heading changes ${Math.round(lastPaint.hide * 100)}% of its box, the scene alone ${Math.round(lastPaint.base * 100)}% (behind something, or the scene's own colour)`; }
      }
      steps.push({ t: Date.now(), y, ok: st.ok, okAll: st.okAll, why: st.why, op: st.op, paint: st.ok ? lastPaint : undefined });
      const score = st.op * st.inView + (st.ok ? 1 : 0);
      if (score > bestScore + 0.05) { bestScore = score; best = { y, st, img: await shoot(y, 0.4) }; }
      if (st.ok) { seen = true; goneFor = 0; for (const b of await pf(`titleBackings(${t.i})`)) backs.add(b); }
      const visibleish = st.inView > 0 && st.op > 0.05;
      if (seen && !st.ok) goneFor += 1;
      if ((seen && goneFor * fine > h * 0.6 && !visibleish) || (y >= end && (!visibleish || y > end + 2 * h)) || y >= (await pf('info()')).h - h - 1) break;
      if (steps.length % 3 === 1) await sampleCanvases(size);
      const d = visibleish || (steps.length > 1 && steps[steps.length - 2].op > 0.05) ? fine : coarse;
      await move(d, 3000);
      const spent = Date.now() - tStep;
      if (spent < CADENCE) await sleep(CADENCE - spent);
    }
    // the longest run of steps in which the heading was readable, in screens of scroll
    let run = 0, bestRun = 0, runFrom = null, bestFrom = null, bestTo = null;
    for (let k = 0; k < steps.length; k++) {
      if (steps[k].ok) {
        if (run === 0) runFrom = k;
        run = steps[k].y - steps[runFrom].y + fine;
        if (run > bestRun) { bestRun = run; bestFrom = steps[runFrom].y; bestTo = steps[k].y; }
      } else run = 0;
    }
    let allRun = 0, ar = 0, af = null;
    for (let k = 0; k < steps.length; k++) { if (steps[k].okAll) { if (ar === 0) af = k; ar = steps[k].y - steps[af].y + fine; allRun = Math.max(allRun, ar); } else ar = 0; }
    const screens = +(bestRun / h).toFixed(2);
    const rec = { size, title: t.text, sel: t.sel, screens, from: bestFrom, to: bestTo, allScreens: +(allRun / h).toFixed(2), steps: steps.length, backings: [...backs], trace: steps.map((q, k) => [q.y, k ? q.t - steps[k - 1].t : 0, q.ok ? 1 : 0, q.why || '', q.paint ? q.paint.hide + '/' + q.paint.base : ''].join(' ')) };
    if (!seen) {
      const s = best?.st;
      rec.never = s ? `best seen at y ${best.y}: ${s.why || 'readable'}; heading opacity ${s.op}, ${Math.round(s.inView * 100)}% in the window` : 'never on screen';
    }
    titleRuns[size].push(rec);
    if (best) shots.push({ file: `title-${t.i + 1}-${size}.jpg`, b64: best.img });
    log(`title ${t.text} at ${size}: ${screens} screens (${steps.length} steps)`);
  }
  return found.titles;
}

// --- 2-4, 7, 8: the down and up passes at the primary size ------------------------------------------------------------
const railSeen = { scrollers: new Set(), overflow: [], cut: [], disclosures: new Map() };
const canvasMax = {}; // size -> sel -> {mp, ...}
const sampleCanvases = async (size) => {
  const list = await pf('canvases()');
  const y = await scrollY();
  const m = (canvasMax[size] ??= {});
  let together = 0;
  for (const c of list) {
    if (!c.shown) continue;
    const prev = (m[c.sel] ??= { sel: c.sel, mp: 0, seenMp: 0, unseenMp: 0 });
    if (c.mp > prev.mp) Object.assign(prev, { mp: c.mp, w: c.w, h: c.h, cssW: c.cssW, cssH: c.cssH, y, density: c.cssW ? +(c.w / (c.cssW * DPR)).toFixed(2) : null });
    if (c.seen) { prev.seenMp = Math.max(prev.seenMp, c.mp); together += c.mp; }
    else if (c.mp > prev.unseenMp) { prev.unseenMp = c.mp; prev.unseenY = y; }
  }
  const peak = (canvasPeak[size] ??= { mp: 0, y: 0 });
  if (together > peak.mp) Object.assign(peak, { mp: +together.toFixed(2), y });
};
const canvasPeak = {};
const click = async (x, y) => {
  await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x, y });
  await page.send('Input.dispatchMouseEvent', { type: 'mousePressed', x, y, button: 'left', clickCount: 1 });
  await page.send('Input.dispatchMouseEvent', { type: 'mouseReleased', x, y, button: 'left', clickCount: 1 });
};
const sampleRail = async (size) => {
  const r = await pf('railState()');
  if (!r) return;
  const y = await scrollY();
  for (const s of r.scrollers) railSeen.scrollers.add(s);
  for (const o of r.overflowing) railSeen.overflow.push({ size, y, ...o });
  if (r.sticky && r.bottom > r.vh + 1) railSeen.cut.push({ size, y, bottom: r.bottom, sel: r.bottomSel });
  if (!want('rail')) return;
  for (const d of r.details) {
    const key = `${size} ${d.sel}`;
    if (railSeen.disclosures.has(key)) continue;
    const y0 = await scrollY();
    await click(d.x, d.y);
    await sleep(800);
    const y1 = await scrollY();
    const opened = await pf(`detailsOpen(${JSON.stringify(d.sel)})`);
    const st = await pf('railState()');
    const at = await pf(`summaryAt(${JSON.stringify(d.sel)})`);
    if (at) await click(at.x, at.y);
    await sleep(800);
    const y2 = await scrollY();
    const closed = !(await pf(`detailsOpen(${JSON.stringify(d.sel)})`));
    // the pointer leaves the page again
    await page.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: -10, y: -10 });
    railSeen.disclosures.set(key, { size, sel: d.sel, y: y0, opened, closed, moveOpen: y1 - y0, moveClose: y2 - y0, overflowOpen: st?.overflowing ?? [], cutOpen: st && st.sticky && st.bottom > st.vh + 1 ? st.bottom - st.vh : 0 });
    if (Math.abs(y2 - y0) > 1) await goTo(y0);
  }
};

const dirShots = { down: new Map(), up: new Map() };
const seamShots = [];
let railFrac = 0;
async function passes(w, h, { shots: withShots, seams: withSeams, rail: withRail, settle }) {
  const size = `${w}x${h}`;
  if (withShots) railFrac = await ev(`(() => { const r = document.querySelector('.rail, [data-rail]'); if (!r) return 0; const b = r.getBoundingClientRect(); return b.left < 2 && b.width > 1 ? b.right / innerWidth : 0; })()`);
  const H = (await pf('info()')).h;
  const maxY = H - h;
  const P = [];
  for (let y = 0; y <= maxY; y += h) P.push(y);
  const SETTLE = settle ?? (withShots ? 1000 : 450);
  const sampleRail_ = withRail ? sampleRail : async () => {};
  const sub = withSeams ? 2 : 1;
  for (let k = 0; k < P.length; k++) {
    // arrive at P[k] from above, in `sub` steps (the frames between feed the seam check)
    if (k > 0) {
      for (let s = 1; s <= sub; s++) {
        const target = s === sub ? P[k] : Math.round(P[k - 1] + (h * s) / sub);
        await goTo(target, 5000);
        if (s < sub) {
          await sleep(120);
          const y = await scrollY();
          seamShots.push({ y, vw: w, b64: await shoot(y, 0.5, 'jpeg', 92), masks: await pf('seamMasks()') });
        }
      }
    }
    await sleep(SETTLE);
    const y = await scrollY();
    if (withShots) dirShots.down.set(P[k], { y, b64: await shoot(y, 0.25, 'jpeg', 68) });
    if (withSeams) seamShots.push({ y, vw: w, b64: await shoot(y, 0.5, 'jpeg', 92), masks: await pf('seamMasks()') });
    await sampleCanvases(size);
    await sampleRail_(size);
  }
  // the last stretch of the page, down to the bottom
  if (maxY > P[P.length - 1]) { await goTo(maxY, 5000); await sleep(SETTLE); await sampleCanvases(size); await sampleRail_(size); }
  if (!withShots) return;
  // and back up: arrive at each position from below
  for (let k = P.length - 1; k >= 0; k--) {
    await goTo(P[k], 5000);
    await sleep(SETTLE);
    const y = await scrollY();
    dirShots.up.set(P[k], { y, b64: await shoot(y, 0.25, 'jpeg', 68) });
    await sampleCanvases(size);
    await sampleRail_(size);
  }
}

// --- 3. the caption: every eighth of a screen, down and back up ---------------------------------------------------------
const captionBad = [];
let captionSteps = 0;
async function captionSweep(w, h) {
  const size = `${w}x${h}`;
  const maxY = (await pf('info()')).h - h;
  const step = Math.round(h / 6);
  const ys = [];
  for (let y = 0; y <= maxY; y += step) ys.push(y);
  if (ys[ys.length - 1] !== maxY) ys.push(maxY);
  const seq = [...ys, ...ys.slice(0, -1).reverse()];
  for (let i = 0; i < seq.length; i++) {
    const c = await ev(`(async () => { scrollTo({ top: ${seq[i]}, behavior: 'instant' }); await window.__pf.frames(2); return window.__pf.captionState(); })()`);
    if (!c) return false;
    captionSteps++;
    if (c.shown && c.frac < CAPTION_MIN) captionBad.push({ size, dir: i < ys.length ? 'down' : 'up', ...c });
  }
  return true;
}

// --- 6. the fling ----------------------------------------------------------------------------------------------------
const flingShots = [];
let flingRows = null;
let flingTitles = [];
async function fling(w, h) {
  const found = await pf(`findTitles(${JSON.stringify(titleSels)})`);
  flingTitles = found.titles;
  const maxY = (await pf('info()')).h - h;
  const burst = Math.round(h * 2.5);
  await pf('startSampler()');
  let y = 0, n = 0;
  while (y < maxY - 1) {
    const to = Math.min(maxY, y + burst);
    await move(to - y, 8000);
    n++;
    const y1 = await scrollY();
    const first = await shoot(y1, 0.25, 'jpeg', 66);
    const tFirst = Date.now();
    await sleep(Math.max(0, 400 - (Date.now() - tFirst)));
    const y2 = await scrollY();
    const later = await shoot(y2, 0.25, 'jpeg', 66);
    flingShots.push({ n, y: y1, first, later, y2 });
    y = y2;
  }
  await sleep(600);
  flingRows = await pf('stopSampler()');
}

// --- run ---------------------------------------------------------------------------------------------------------------
const needPasses = ['rail', 'canvases', 'directions', 'seams', 'gallery', 'caption'].some(want);
const galleries = {};
let runError = null;
try {
  // 2000x1200: titles on a fresh page; then the passes, the caption sweep and the gallery; then a fling on a fresh page
  let info = await load(...PRIMARY);
  if (want('titles')) { await titlesAt(...PRIMARY); await sampleCanvases(`${PRIMARY[0]}x${PRIMARY[1]}`); await noteTier('titles 2000x1200'); }
  if (needPasses) {
    if (want('titles')) info = await load(...PRIMARY);
    await passes(...PRIMARY, { shots: want('directions'), seams: want('seams'), rail: true });
    log('passes 2000x1200 done');
    await noteTier('passes 2000x1200');
    if (want('caption') && !(await captionSweep(...PRIMARY))) note('caption', 'no rail caption ([data-room-now]) on this page');
    log('caption 2000x1200 done');
    if (want('gallery')) galleries['2000x1200'] = await pf('gallery()');
  }
  if (want('fling')) { await load(...PRIMARY); await fling(...PRIMARY); await noteTier('fling 2000x1200'); log('fling done'); }
  // 1440x900: titles, then (on the same page, from the top) a quicker pass for the rail, canvases, caption and gallery
  if (want('titles') || ['rail', 'canvases', 'gallery', 'caption'].some(want)) {
    await load(...SECOND);
    if (want('titles')) { await titlesAt(...SECOND); await ev(`scrollTo({ top: 0, behavior: 'instant' }), 1`); await sleep(800); }
    if (['rail', 'canvases', 'gallery', 'caption'].some(want)) {
      await passes(...SECOND, { shots: false, seams: false, rail: true, settle: 400 });
      if (want('gallery')) galleries['1440x900'] = await pf('gallery()');
    }
    await noteTier('1440x900');
    log('1440x900 done');
  }
  // 1280x720: titles
  if (want('titles')) {
    await load(...THIRD);
    if (want('titles')) { await titlesAt(...THIRD); await ev(`scrollTo({ top: 0, behavior: 'instant' }), 1`); await sleep(800); }
    // (the canvases here are sampled during the titles sweep only: the stretches round each title)
    await noteTier('1280x720');
    log('1280x720 done');
  }
} catch (e) {
  // the checks that finished are still judged and reported
  runError = e;
}

{
  // --- judge: gallery ---
  if (want('gallery')) {
    for (const [size, g] of Object.entries(galleries)) {
      if (!g) { find('gallery', 'WARN', `${size}: no photo column (.scroll or section[data-visit]) on this page`); continue; }
      const media = g.blocks.filter((b) => b.kind !== 'text' && b.kind !== 'figure+words');
      const full = (b) => (b.l <= g.col.l + GUTTER_TOL && b.r >= g.col.r - GUTTER_TOL) || (b.l <= GUTTER_TOL && b.r >= g.vw - GUTTER_TOL);
      // the column's edges: the left and right edges the most media blocks share
      const tally = {};
      for (const b of media) if (!full(b)) { const k = `${Math.round(b.l)}|${Math.round(b.r)}`; tally[k] = (tally[k] || 0) + 1; }
      const top = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
      if (!top) { note('gallery', `${size}: no blocks inside the column`); continue; }
      const [L, R] = top[0].split('|').map(Number);
      let okEdges = 0, okGaps = 0, captioned = 0, imgsOk = 0, notLoaded = 0;
      const unloaded = [];
      for (const b of media) {
        if (full(b)) continue;
        const dl = b.l - L, dr = R - b.r;
        if (Math.abs(dl) <= GUTTER_TOL && Math.abs(dr) <= GUTTER_TOL) { okEdges++; continue; }
        const how = dl > 1 && dr > 1 && Math.abs(dl - dr) <= 2 ? `centred, ${Math.round(dl)} px short each side` : dl > 1 && dr > 1 ? `narrower: ${Math.round(dl)} px in from the left edge, ${Math.round(dr)} px from the right` : dl < -1 || dr < -1 ? `overhangs the column (left ${Math.round(dl)}, right ${Math.round(dr)} px)` : Math.abs(dl) <= 1 ? `alone: its right edge is ${Math.round(dr)} px short of the column's` : `alone: its left edge is ${Math.round(dl)} px in from the column's`;
        find('gallery', 'FAIL', `${size} ${b.sel} (${b.kind}) at y ${Math.round(b.t)}: edges ${b.l}–${b.r} against the column's ${L}–${R}: ${how}`, { size, sel: b.sel, y: b.t });
      }
      // rows: cells one gutter apart and one height
      for (const b of media) {
        if (b.cells.length < 2) continue;
        const cs = [...b.cells].sort((x, y) => x.l - y.l);
        for (let i = 1; i < cs.length; i++) {
          const gap = cs[i].l - cs[i - 1].r;
          if (Math.abs(gap - g.gutter) > GUTTER_TOL) find('gallery', 'FAIL', `${size} ${b.sel} at y ${Math.round(b.t)}: cells ${i} and ${i + 1} are ${gap.toFixed(1)} px apart; the gutter is ${g.gutter} px`, { size, sel: b.sel, y: b.t });
        }
        const tall = cs.filter((c) => !c.small);
        const t0c = Math.min(...tall.map((c) => c.t)), b0c = Math.max(...tall.map((c) => c.b));
        for (const c of tall) if (c.t - t0c > GUTTER_TOL || b0c - c.b > GUTTER_TOL) { find('gallery', 'FAIL', `${size} ${b.sel} at y ${Math.round(b.t)}: a cell is ${(c.b - c.t).toFixed(0)} px tall where the row is ${(b0c - t0c).toFixed(0)} px (heights not aligned)`, { size, sel: b.sel, y: b.t }); break; }
      }
      // vertical gaps between neighbouring photograph and clip blocks of a section
      for (let i = 1; i < g.blocks.length; i++) {
        const a = g.blocks[i - 1], b = g.blocks[i];
        if (a.section !== b.section || !['photo', 'clip'].includes(a.kind) || !['photo', 'clip'].includes(b.kind)) continue;
        const gap = b.t - a.b;
        if (Math.abs(gap - g.gutter) <= GUTTER_TOL) { okGaps++; continue; }
        if (a.capBottom !== null && a.capBottom <= b.t + 1) { captioned++; continue; }
        find('gallery', 'FAIL', `${size} between ${a.sel} and ${b.sel} at y ${Math.round(a.b)}: gap ${gap.toFixed(1)} px; the gutter is ${g.gutter} px`, { size, y: a.b });
      }
      // photographs shown larger than their pixels allow
      for (const b of g.blocks) for (const im of b.imgs) {
        if (!im.loaded) { notLoaded++; unloaded.push(`${b.sel.split(' > ').slice(-2).join(' > ')}${im.file ? ` (${im.file})` : ''}`); continue; }
        if (im.density < UPSCALE) find('gallery', 'WARN', `${size} ${im.file} (${b.sel}, y ${im.y}): ${im.nw} px wide shown ${im.shownW} CSS px at ${DPR}x: ${im.density} natural px per device px, under ${UPSCALE}`, { size, file: im.file, y: im.y });
        else imgsOk++;
      }
      note('gallery', `${size}: column ${L}–${R} px, gutter ${g.gutter} px; ${okEdges} blocks on its edges, ${media.filter(full).length} full-bleed (${media.filter(full).map((b) => b.sel.split(' > ').pop()).join(', ') || 'none'}), ${okGaps} gaps of one gutter${captioned ? `, ${captioned} wider gap(s) holding the upper block's caption` : ''}; ${imgsOk} photographs and clips at full resolution${notLoaded ? `, ${notLoaded} not loaded (${unloaded.slice(0, 4).join('; ')})` : ''}`);
    }
  }

  // --- judge: rail ---
  if (want('rail')) {
    const overflowBy = new Map();
    for (const o of railSeen.overflow) { const k = `${o.size} ${o.sel}`; if (!overflowBy.has(k)) overflowBy.set(k, o); }
    for (const o of overflowBy.values()) find('rail', 'FAIL', `${o.size} ${o.sel} at y ${o.y}: scrolls (scrollHeight ${o.scrollHeight} > clientHeight ${o.clientHeight}, scrollTop ${o.scrollTop})`, o);
    const cutBy = new Map();
    for (const c of railSeen.cut) { const k = c.size; if (!cutBy.has(k) || c.bottom > cutBy.get(k).bottom) cutBy.set(k, c); }
    for (const c of cutBy.values()) find('rail', 'FAIL', `${c.size} at y ${c.y}: the pinned rail's content runs to ${c.bottom} px, ${c.bottom - (c.size.endsWith('900') ? 900 : 1200)} px below the window (${c.sel})`, c);
    for (const d of railSeen.disclosures.values()) {
      if (!d.opened) { find('rail', 'WARN', `${d.size} ${d.sel} at y ${d.y}: a click on its summary did not open it`, d); continue; }
      if (Math.abs(d.moveOpen) > 1 || Math.abs(d.moveClose) > 1) find('rail', 'FAIL', `${d.size} ${d.sel} at y ${d.y}: opening moved the page ${d.moveOpen} px, closing ${d.moveClose} px (scrollY)`, d);
      if (d.overflowOpen.length) find('rail', 'FAIL', `${d.size} ${d.sel} at y ${d.y}: while open the rail scrolls (${d.overflowOpen.map((o) => `${o.sel} ${o.scrollHeight}>${o.clientHeight}`).join('; ')})`, d);
      if (d.cutOpen > 0) find('rail', 'FAIL', `${d.size} ${d.sel} at y ${d.y}: while open the rail runs ${d.cutOpen} px below the window`, d);
      if (!d.closed) find('rail', 'WARN', `${d.size} ${d.sel}: a second click did not close it`, d);
    }
    // overflow auto on the rail's inner box comes from Room.astro on every room; what matters is whether it ever
    // overflows, which is measured above at every screen and with every disclosure open
    if (railSeen.scrollers.size) note('rail', `overflow auto/scroll on ${[...railSeen.scrollers].join(', ')}${overflowBy.size || [...railSeen.disclosures.values()].some((d) => d.overflowOpen.length) ? '' : ': it never overflowed, closed or open'}`);
    note('rail', `${railSeen.disclosures.size} disclosure(s) opened and closed (${[...railSeen.disclosures.values()].map((d) => `${d.size} ${d.sel}: page moved ${d.moveOpen}/${d.moveClose} px`).join('; ') || 'none found'})`);
  }

  // --- judge: caption ---
  if (want('caption')) {
    const runs = [];
    for (const c of captionBad) {
      const last = runs[runs.length - 1];
      if (last && last.size === c.size && last.dir === c.dir && last.id === c.id && Math.abs(c.y - last.y2) <= Math.round((c.size.endsWith('900') ? 900 : 1200) / 6) + 1) { last.y2 = c.y; last.n++; last.minFrac = Math.min(last.minFrac, c.frac); last.standFrac = Math.max(last.standFrac, c.standFrac); last.standSel ||= c.standSel; }
      else runs.push({ ...c, y1: c.y, y2: c.y, n: 1, minFrac: c.frac });
    }
    for (const r of runs) {
      const story = r.standFrac >= CAPTION_MIN;
      find('caption', story ? 'WARN' : 'FAIL', `${r.size} scrolling ${r.dir}, y ${Math.min(r.y1, r.y2)}–${Math.max(r.y1, r.y2)} (${r.n} position${r.n > 1 ? 's' : ''}): the caption names "${r.text}" (${r.id}) with ${Math.round(r.minFrac * 100)}% of it on screen${r.photoSel ? ` (${r.photoSel})` : ''}${story ? `; its stand-in ${r.standSel} is ${Math.round(r.standFrac * 100)}% on screen` : ''}`, r);
    }
    note('caption', `${captionSteps} positions at 2000x1200 (every sixth of a screen, down and up), mark ${CAPTION_MIN * 100}% of the named photograph on screen`);
  }

  // --- judge: canvases ---
  if (want('canvases')) {
    // one line per canvas over the mark, with its size at each window size
    const over = new Map();
    for (const [size, m] of Object.entries(canvasMax)) for (const c of Object.values(m)) if (c.mp > CANVAS_MP) { if (!over.has(c.sel)) over.set(c.sel, []); over.get(c.sel).push({ size, ...c }); }
    for (const [sel, list] of over) {
      const first = list[0];
      find('canvases', 'WARN', `${sel}: ${list.map((c) => `${c.mp} MP at ${c.size} (${c.w}x${c.h}${c.seenMp < CANVAS_MP ? ', only while off screen or transparent' : ''})`).join(', ')}; ${first.density} backing px per device px at ${first.size}, first at y ${first.y}; mark ${CANVAS_MP} MP`, { sizes: list });
    }
    for (const [size, m] of Object.entries(canvasMax)) {
      const list = Object.values(m).filter((c) => c.mp > 0);
      const short = (c) => c.sel.split(' > ').slice(-2).join(' > ');
      note('canvases', `${size}: ${list.map((c) => `${short(c)} ${c.mp} MP`).join(', ') || 'none'}; at most ${canvasPeak[size]?.mp ?? 0} MP of canvas on screen at once (y ${canvasPeak[size]?.y ?? 0})`);
    }
  }

  // --- judge: titles ---
  if (want('titles')) {
    const all = Object.values(titleRuns).flat();
    if (!all.length) { results.titles.status = 'SKIP'; note('titles', 'no [data-announce] title on this page (and no --titles)'); }
    for (const r of all) {
      const ok = r.screens >= TITLE_MARK;
      const msg = `${r.size} "${r.title}" (${r.sel}): readable for ${r.screens} of a screen${r.from !== null ? ` (y ${r.from}–${r.to})` : ''}, mark ${TITLE_MARK}${r.never ? `; ${r.never}` : ''}`;
      if (!ok) find('titles', 'FAIL', msg, r);
      else note('titles', msg);
    }
    // one line per backing (its opacity varies from step to step: the highest is kept)
    const backs = new Map();
    for (const r of all) for (const b of r.backings) {
      const key = r.sel + ' ' + b.replace(/ opacity [\d.]+/, '');
      const op = +(b.match(/ opacity ([\d.]+)/) || [0, 1])[1];
      const prev = backs.get(key);
      if (!prev || op > prev.op) backs.set(key, { b, r, op, sizes: [...new Set([...(prev?.sizes ?? []), r.size])] });
      else prev.sizes = [...new Set([...prev.sizes, r.size])];
    }
    for (const { b, r, sizes } of backs.values()) find('titles', 'WARN', `"${r.title}" paints a backing behind its words (${sizes.join(', ')}): ${b}`, { sel: r.sel });
  }

  // --- judge: fling ---
  if (want('fling') && flingRows) {
    if (!flingTitles.length) note('fling', 'no announce titles to time');
    for (const t of flingTitles) {
      let best = 0, bestAt = null, start = null, prevT = null, prevOk = false;
      for (const [tm, y, flags] of flingRows) {
        const ok = flags[t.i] === '1';
        if (ok && !prevOk) start = { tm, y };
        if (!ok && prevOk && start) { const d = prevT - start.tm + 16; if (d > best) { best = d; bestAt = start.y; } }
        prevOk = ok; prevT = tm;
      }
      if (prevOk && start) { const d = prevT - start.tm + 16; if (d > best) { best = d; bestAt = start.y; } }
      const s = +(best / 1000).toFixed(2);
      const msg = `"${t.text}" (${t.sel}): readable for ${s} s at most during a fling of 2.5-screen bursts${bestAt !== null ? ` (from y ${bestAt})` : ' (never readable)'}, mark ${FLING_MARK} s`;
      if (s < FLING_MARK) find('fling', 'FAIL', msg, { sel: t.sel, seconds: s });
      else note('fling', msg);
    }
    note('fling', `${flingShots.length} bursts; contact sheet fling.jpg (first frame after each burst, and 400 ms later)`);
  }

}

try {
  // --- image work: on a blank page in the same tab ---
  const write = (name, b64) => writeFileSync(join(outDir, name), Buffer.from(b64, 'base64'));
  for (const s of shots) write(s.file, s.b64);
  if (want('fling') || want('directions') || want('seams')) {
    await page.send('Page.navigate', { url: 'about:blank' });
    await sleep(500);
    await ev(ANA + '; 1');
    const loadImg = (key, b64, mime = 'image/jpeg') => ev(`window.__ana.load(${JSON.stringify(key)}, ${JSON.stringify(b64)}, ${JSON.stringify(mime)})`);
    if (want('fling') && flingShots.length) {
      const tiles = [];
      for (const f of flingShots) {
        await loadImg(`f${f.n}a`, f.first); await loadImg(`f${f.n}b`, f.later);
        tiles.push({ key: `f${f.n}a`, label: `burst ${f.n} · y ${f.y} · first frame` }, { key: `f${f.n}b`, label: `+400 ms · y ${f.y2}` });
      }
      write('fling.jpg', await ev(`window.__ana.sheet(${JSON.stringify(tiles)}, 4, 420, ${JSON.stringify(`Fling: ${url}, 2000x1200, bursts of 2.5 screens`)})`));
      await ev('window.__ana.clear(), 1');
    }
    if (want('directions')) {
      const pairs = [];
      for (const [p, d] of dirShots.down) {
        const u = dirShots.up.get(p);
        if (!u) continue;
        await loadImg(`d${p}`, d.b64); await loadImg(`u${p}`, u.b64);
        const sc = await ev(`window.__ana.diff('d${p}', 'u${p}', ${railFrac})`);
        pairs.push({ p, dy: d.y, uy: u.y, ...sc });
      }
      pairs.sort((a, b) => b.mean - a.mean);
      // calibrated October 3 on the finished rooms: Abisko's cloud bank drifting on its own clock scored 18.5 (its
      // edge at the same height both ways), Australia's waves 12.6; below this the sheet is for looking, not a warning
      const DIR_WARN = 25;
      // the sheet: the six most different frames, and the four whose rail strips differ most
      const worst = [...new Set([...pairs.slice(0, 6), ...[...pairs].sort((a, b) => b.rail - a.rail).slice(0, 4), ...pairs.slice(6)])].slice(0, 10);
      if (worst.length) {
        const tiles = worst.flatMap((q) => [{ key: `d${q.p}`, label: `y ${q.p} · arriving from above`, warn: q.mean >= DIR_WARN }, { key: `u${q.p}`, label: `from below · difference ${q.mean}, rail ${q.rail} (${Math.round(q.big * 100)}% of pixels off by >32)`, warn: q.mean >= DIR_WARN }]);
        write('directions.jpg', await ev(`window.__ana.sheet(${JSON.stringify(tiles)}, 2, 640, ${JSON.stringify(`Both directions: ${url}, 2000x1200, the ${worst.length} most different of ${pairs.length} positions`)})`));
      }
      for (const q of pairs.filter((x) => x.mean >= DIR_WARN)) find('directions', 'WARN', `y ${q.p}: arriving from above and from below differ by ${q.mean} (mean luminance, 0-255; ${Math.round(q.big * 100)}% of pixels off by more than 32); look at directions.jpg`, q);
      results.directions.data.pairs = pairs;
      note('directions', `${pairs.length} positions, one per screen; worst ${pairs.slice(0, 3).map((q) => `y ${q.p}: ${q.mean}`).join(', ') || 'none'}; rail strip worst ${[...pairs].sort((a, b) => b.rail - a.rail).slice(0, 3).map((q) => `y ${q.p}: ${q.rail}`).join(', ')} (the rail strip alone does not separate a defect from a scene drawn over the rail); sheet directions.jpg; WARN at ${DIR_WARN}`);
      await ev('window.__ana.clear(), 1');
    }
    if (want('seams') && seamShots.length) {
      const k = 0.5; // image px per CSS px
      const cands = [];
      for (let i = 0; i < seamShots.length; i++) {
        const s = seamShots[i];
        await loadImg(`s${i}`, s.b64);
        const found = await ev(`window.__ana.seams('s${i}', ${JSON.stringify(s.masks)}, ${k}, { minStep: 4, minFrac: 0.6, minWidth: 0.4 })`);
        for (const c of found) cands.push({ shot: i, y: s.y, page: Math.round(s.y + c.y / k), view: Math.round(c.y / k), frac: c.frac, open: c.open, mean: c.mean });
        if (i >= 3) await ev(`window.__ana.drop('s${i - 3}'), 1`);
      }
      // a seam: the same page offset (within 3 px) in both frames that show it (they are half a screen apart, and
      // the scene's own motion moves anything that is not fixed to the page between them)
      const confirmed = [];
      for (const c of cands) {
        const next = cands.find((o) => o.shot === c.shot + 1 && Math.abs(o.page - c.page) <= 3);
        if (!next || confirmed.some((o) => Math.abs(o.page - c.page) <= 6)) continue;
        c.frames = 2 + (cands.some((o) => o.shot === c.shot + 2 && Math.abs(o.page - c.page) <= 3) ? 1 : 0);
        confirmed.push(c);
      }
      for (const [n, c] of confirmed.entries()) {
        const s = seamShots[c.shot];
        await loadImg('crop', s.b64);
        const line = (c.page - s.y) * k;
        const cy = Math.max(0, Math.round(line - 60));
        write(`seam-${n + 1}.jpg`, await ev(`window.__ana.crop('crop', 0, ${cy}, ${Math.round(s.vw * k)}, 120, ${line})`));
        if (process.env.KEEP) write(`seam-${n + 1}-frame.jpg`, s.b64);
        find('seams', 'WARN', `page y ${c.page}: a horizontal step of ${c.mean}/255 across ${Math.round(c.frac * 100)}% of the unmasked width (${Math.round(c.open * 100)}% of the window unmasked), in ${c.frames} frames running; seam-${n + 1}.jpg`, c);
      }
      results.seams.data.candidates = cands;
      note('seams', `${seamShots.length} frames half a screen apart; ${cands.length} single-frame candidates, ${confirmed.length} held at one page offset in consecutive frames`);
    }
  }
} catch (e) {
  runError ??= e;
}

// --- report ----------------------------------------------------------------------------------------------------------
const lines = [];
for (const c of ALL) {
  const r = results[c];
  if (r.status === 'SKIP' && !r.summary.length) continue;
  const worst = r.findings.filter((f) => f.level === r.status);
  lines.push(`${r.status.padEnd(4)} ${c.padEnd(10)} ${worst.length ? `${worst.length} finding${worst.length > 1 ? 's' : ''}: ${worst[0].text}` : r.summary[0] ?? ''}`);
  for (const f of r.findings.slice(worst.length ? 1 : 0, 12)) lines.push(`       ${f.level} ${f.text}`);
  if (r.findings.length > 12) lines.push(`       ... ${r.findings.length - 12} more in report.json`);
  for (const s of r.summary.slice(worst.length ? 0 : 1, 8)) lines.push(`       · ${s}`);
}
const tierLine = tiers.length ? `governor tier${tier === 'auto' ? ' (free)' : ` (held by ?tier=${tier})`}: ${tiers.map((t) => `${t.where} ${t.tier}`).join(', ')}${tiers.some((t) => t.changes.length) ? ` (changes: ${[...new Set(tiers.flatMap((t) => t.changes.map((c) => `${c.from}->${c.to} at ${(c.at / 1000).toFixed(0)} s: ${c.why}`)))].slice(0, 4).join('; ')})` : ''}` : '';
console.log(`preflight ${url}`);
for (const l of lines) console.log(l);
if (tierLine) console.log(tierLine);
if (errors.size) console.log('page errors: ' + [...errors].slice(0, 6).join(' | '));
if (runError) console.log(`ERROR the run stopped early, so the checks above may be incomplete: ${runError.stack ?? runError}`);
console.log(`report ${join(outDir, 'report.json')} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
writeFileSync(join(outDir, 'report.json'), JSON.stringify({ url, at: new Date().toISOString(), seconds: Math.round((Date.now() - t0) / 1000), error: runError ? String(runError.stack ?? runError) : null, checks: results, titles: titleRuns, canvases: canvasMax, tiers, errors: [...errors] }, null, 1));
await chrome.close();
process.exit(runError ? 2 : Object.values(results).some((r) => r.status === 'FAIL') ? 1 : 0);
