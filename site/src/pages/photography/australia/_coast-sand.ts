// The coast's sand page (driven by _coast.ts): what lies on the beach under the coast's photographs, in the coast
// section's own layer slot, so it scrolls with the page natively and sits behind everything.
//
// - The ground's grain and wind ripples: one seamless tile computed once (after first paint) and laid over the
//   section at a few percent. Ripples as in the bird-tracks photograph: asymmetric (a long gentle slope to the
//   wind, a short steep lee face), braided (two sets a few degrees apart that merge and split), dying out and
//   reappearing, low in contrast; the steep faces lit and the gentle ones a touch cool, the sun being to the north.
//   Their crests run across the recorded wind (Open-Meteo's ECMWF IFS 10 m wind at the coast, 2 pm: from
//   SSW, 199°, so the crests run west-northwest to east-southeast). Drawn; the record sets only their bearing.
// - A slight cast by group: wet turquoise behind WATER, the clifftop heath's olive behind THE CLIFFTOP, each
//   changing over a long soft run, never a band. (Off: the living ground carries the casts; under WATER the shallows,
//   _coast-shallows.ts, and under THE CLIFFTOP the heath, _coast-heath.ts, to which the ripples yield: yieldTo,
//   yieldHeath.)
// - The sun's shadows: every photograph lies a quarter of an inch above the sand and casts a soft warm shadow
//   at the sun's computed azimuth and altitude for its minute and place (sun.json, Astronomy Engine): short and
//   toward the south at 1:47 pm with the sun 53° high in the north, longer and toward the east-southeast at
//   4:57 pm with it 31° high in the west-northwest. Photographs with no time cast their group's median shadow.
// Still by nature: nothing here moves on its own (the record says the sky was clear; no cloud shadow is drawn).
//
// Debug: ?sand=ripples:off, ?sand=tint:off, ?sand=strong (ripples at 4x, to judge their shape), ?shadow=off,
// ?shadow=15:30 (every photograph's shadow at that local minute's sun), ?shadow=strong (3x).

export interface SunRow {
  id: string;
  utc: string;
  local: string;
  time_source: string;
  azimuth_deg: number;
  altitude_deg: number;
}

const TILE = 512; // css px, the ripple tile
// The wind at 2 pm, from 199°: the ripples' wave vector lies along it. Whole cycles per tile so the tile is
// seamless: (16, -46) is 19.2° east of north, a wavelength of 10.5 px (the gull's print is about 15 px long, about one
// and a half ripples, as in the tracks photograph).
const K1: [number, number] = [16, -46];
const K2: [number, number] = [13, -47]; // a second set, 4° round: the braids
const SAND_GROUND = '#eddbc5';

function hash2(x: number, y: number, s: number): number {
  let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 982451653);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
/** Periodic value noise: `p` lattice cells across the tile, coordinates in tile units 0..1. */
function pnoise(u: number, v: number, p: number, s: number): number {
  const x = u * p;
  const y = v * p;
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const sx = fx * fx * (3 - 2 * fx);
  const sy = fy * fy * (3 - 2 * fy);
  const w = (i: number) => ((i % p) + p) % p;
  const a = hash2(w(ix), w(iy), s);
  const b = hash2(w(ix + 1), w(iy), s);
  const c = hash2(w(ix), w(iy + 1), s);
  const d = hash2(w(ix + 1), w(iy + 1), s);
  return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
}
function pfbm(u: number, v: number, p: number, s: number, oct: number): number {
  let t = 0;
  let a = 0.5;
  let n = 0;
  for (let k = 0; k < oct; k++) {
    t += a * pnoise(u, v, p << k, s + k * 17);
    n += a;
    a *= 0.5;
  }
  return t / n;
}
/** The ripple's cross-section, phase 0..1: a long gentle stoss slope up to the crest, a short steep lee face. */
function profile(ph: number): number {
  const f = ph - Math.floor(ph);
  const up = 0.78;
  return f < up ? Math.sin((f / up) * Math.PI * 0.5) : Math.cos(((f - up) / (1 - up)) * Math.PI * 0.5);
}

/** The ripple and grain tile, as a canvas at `scale` device px per css px. `gain` multiplies the contrast. */
export function rippleTile(scale: number, gain = 1): HTMLCanvasElement {
  const N = Math.round(TILE * scale);
  const H = new Float32Array(N * N);
  for (let j = 0; j < N; j++) {
    const v = j / N;
    for (let i = 0; i < N; i++) {
      const u = i / N;
      // the crests meander: a slow warp of their phase (in cycles), and a quicker, smaller one
      const warp = 1.5 * (pfbm(u, v, 3, 3, 3) - 0.5) + 0.45 * (pfbm(u, v, 9, 7, 2) - 0.5);
      const p1 = K1[0] * u + K1[1] * v + warp;
      const p2 = K2[0] * u + K2[1] * v + warp * 1.2 + 0.8 * (pfbm(u, v, 4, 31, 2) - 0.5);
      // where the two sets meet the crests fork and join
      const m = Math.min(1, Math.max(0, (pfbm(u, v, 3, 41, 3) - 0.42) * 5));
      const r = profile(p1) * (1 - m) + profile(p2) * m;
      // ripples die out and come back in patches
      const amp = Math.min(1, Math.max(0, (pfbm(u, v, 4, 51, 3) - 0.28) * 2.4));
      // broad undulation of the beach, very low
      const swell = pfbm(u, v, 2, 61, 2);
      H[j * N + i] = r * (0.15 + 0.85 * amp) + swell * 1.5;
    }
  }
  const c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d')!;
  const im = g.createImageData(N, N);
  const d = im.data;
  // light from the sun, to the north-north-west and about 45° up (the afternoon's middle)
  const lx = -0.35;
  const ly = -0.62; // screen y runs south
  const lz = 0.7;
  const k = 2.6 / scale; // slope scale
  let seed = 977;
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const hx = H[j * N + ((i + 1) % N)] - H[j * N + ((i - 1 + N) % N)];
      const hy = H[((j + 1) % N) * N + i] - H[((j - 1 + N) % N) * N + i];
      const nx = -hx * k;
      const ny = -hy * k;
      const nl = Math.hypot(nx, ny, 1);
      const sh = (nx * lx + ny * ly + lz) / nl - lz; // 0 on the flat, + facing the sun, - away
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const grain = ((seed >> 8) & 255) / 255 - 0.5;
      const o = (j * N + i) * 4;
      // lit faces: a warm white; faces away: a cool shade (the tracks photograph's blue); grain both ways
      const s = sh * gain;
      if (s > 0) {
        d[o] = 255;
        d[o + 1] = 250;
        d[o + 2] = 240;
        d[o + 3] = Math.min(255, (s * 0.3 + Math.max(0, grain) * 0.05) * 255);
      } else {
        d[o] = 132;
        d[o + 1] = 112;
        d[o + 2] = 98;
        d[o + 3] = Math.min(255, (-s * 0.3 + Math.max(0, -grain) * 0.06) * 255);
      }
    }
  }
  g.putImageData(im, 0, 0);
  return c;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.floor((s.length - 1) / 2)] : NaN;
};
const minutesOf = (iso: string) => {
  const m = /T(\d\d):(\d\d)/.exec(iso);
  return m ? Number(m[1]) * 60 + Number(m[2]) : NaN;
};

export interface SandOptions {
  section: HTMLElement;
  slot: HTMLElement;
  sun: SunRow[];
  still: boolean;
}

export function mountSand(o: SandOptions) {
  const q = new URLSearchParams(location.search);
  const sandQ = q.getAll('sand').join(',');
  const shadowQ = q.get('shadow');
  const ripplesOff = /ripples:off/.test(sandQ);
  const tintOff = /tint:off/.test(sandQ);
  const strong = /strong/.test(sandQ);
  const shadowOff = shadowQ === 'off';
  const shadowGain = shadowQ === 'strong' ? 3 : 1;
  const pinMin = shadowQ && /^\d{1,2}:\d\d$/.test(shadowQ) ? Number(shadowQ.split(':')[0]) * 60 + Number(shadowQ.split(':')[1]) : null;

  const root = document.createElement('div');
  root.className = 'au-sand';
  root.setAttribute('aria-hidden', 'true');
  const tex = document.createElement('div');
  tex.className = 'au-sand__tex';
  const tints = document.createElement('div');
  tints.className = 'au-sand__tints';
  const shadows = document.createElement('div');
  shadows.className = 'au-sand__shadows';
  root.append(tints, tex, shadows);
  o.slot.prepend(root);

  if (!document.getElementById('au-sand-style')) {
    const s = document.createElement('style');
    s.id = 'au-sand-style';
    s.textContent = `
.au-sand{position:absolute;inset:0;pointer-events:none;--fadeL:0px}
.au-sand>div{position:absolute;inset:0}
.au-sand__tex{background-repeat:repeat;background-size:${TILE}px ${TILE}px;opacity:0;transition:opacity 1.2s ease;--texOp:0.55;
  -webkit-mask-image:linear-gradient(to bottom,transparent 0,#000 46vh,#000 calc(100% - 60vh),transparent 100%),linear-gradient(to right,transparent 0,#000 var(--fadeL),#000 calc(100% - 80px),transparent 100%);
  mask-image:linear-gradient(to bottom,transparent 0,#000 46vh,#000 calc(100% - 60vh),transparent 100%),linear-gradient(to right,transparent 0,#000 var(--fadeL),#000 calc(100% - 80px),transparent 100%);
  -webkit-mask-composite:source-in;mask-composite:intersect}
.au-sand__tints{-webkit-mask-image:linear-gradient(to right,transparent 0,#000 var(--fadeL),#000 calc(100% - 80px),transparent 100%);mask-image:linear-gradient(to right,transparent 0,#000 var(--fadeL),#000 calc(100% - 80px),transparent 100%)}
.au-sand__tint{position:absolute;left:0;right:0}
.au-sand__shadow{position:absolute;border-radius:1px}
`;
    document.head.appendChild(s);
  }

  // --- the tile, once, after first paint ---
  if (!ripplesOff) {
    const make = () => {
      const scale = Math.min(2, window.devicePixelRatio || 1);
      const c = rippleTile(scale, strong ? 4 : 1);
      c.toBlob((b) => {
        if (!b) return;
        tex.style.backgroundImage = `url(${URL.createObjectURL(b)})`;
        tex.style.opacity = '0.55';
      });
    };
    const ric = (window as unknown as { requestIdleCallback?: (f: () => void, o?: object) => void }).requestIdleCallback;
    if (ric) ric(make, { timeout: 2500 });
    else setTimeout(make, 600);
  }

  // --- groups, tints and shadows: measured on layout changes only ---
  const sunBy = new Map(o.sun.map((r) => [r.id, r]));
  const timed = o.sun.filter((r) => r.time_source !== 'none');
  const sunAt = (min: number) => {
    // the sun's azimuth and altitude at a local minute, from the computed rows (interpolated; they lie on one
    // smooth track within a mile or two)
    const rows = [...timed].sort((a, b) => minutesOf(a.local) - minutesOf(b.local));
    if (min <= minutesOf(rows[0].local)) return rows[0];
    for (let i = 1; i < rows.length; i++) {
      const a = rows[i - 1];
      const b = rows[i];
      const ma = minutesOf(a.local);
      const mb = minutesOf(b.local);
      if (min <= mb) {
        const k = mb > ma ? (min - ma) / (mb - ma) : 0;
        return { ...a, azimuth_deg: a.azimuth_deg + (b.azimuth_deg - a.azimuth_deg) * k, altitude_deg: a.altitude_deg + (b.altitude_deg - a.altitude_deg) * k };
      }
    }
    return rows[rows.length - 1];
  };

  let measured = '';
  let lastCheck = 0;
  const docTop = (el: Element) => el.getBoundingClientRect().top + window.scrollY;
  const measure = () => {
    const sec = o.section;
    const sr = sec.getBoundingClientRect();
    const top0 = sr.top + window.scrollY;
    // the key: the section's size and where its photographs sit in it (a row changing height inside an unchanged
    // section must move the shadows too)
    const st0 = sec.querySelectorAll<HTMLElement>('[data-photo] .photo__stage, .flip__stage');
    let sig = 0;
    st0.forEach((e, i) => {
      const r = e.getBoundingClientRect();
      sig += (i + 1) * (Math.round(r.top - sr.top) * 7 + Math.round(r.height) * 13 + Math.round(r.left - sr.left));
    });
    const key = `${Math.round(sr.width)}x${Math.round(sr.height)}|${sig}`;
    if (key === measured) return;
    measured = key;
    // the rail's side: the texture and the tints fade out toward the photo column's left edge (the rail stands on
    // plain sand), so neither ever ends in a line
    root.style.setProperty('--fadeL', window.innerWidth >= 960 ? '150px' : '0px');
    // groups by their labels
    const labels = [...sec.querySelectorAll<HTMLElement>(':scope > .visit__label--sub')];
    const ys = labels.map((l) => docTop(l) - top0);
    const groupOf = (y: number) => (ys.length >= 3 ? (y < ys[1] ? 0 : y < ys[2] ? 1 : 2) : 0);
    // tints: a cool wet turquoise behind WATER, olive heath behind THE CLIFFTOP, over long runs
    tints.textContent = '';
    // (the group casts are now the room's dynamic ground's to carry: no bands here, which read as panels)
    if (false && !tintOff && ys.length >= 3) {
      const H = sr.height;
      const vh = window.innerHeight;
      const run = Math.min(0.9 * vh, 700);
      const band = (from: number, to: number, rgba: string) => {
        const d = document.createElement('div');
        d.className = 'au-sand__tint';
        const a = Math.max(0, from - run / 2);
        const b = Math.min(H, to + run / 2);
        d.style.top = `${a}px`;
        d.style.height = `${b - a}px`;
        const p = (y: number) => `${(((y - a) / (b - a)) * 100).toFixed(2)}%`;
        d.style.background = `linear-gradient(to bottom, transparent 0%, ${rgba} ${p(from + run / 2)}, ${rgba} ${p(to - run / 2)}, transparent 100%)`;
        tints.appendChild(d);
      };
      band(ys[1] - 40, ys[2], 'rgba(96,170,176,0.085)');
      band(ys[2] - 40, H, 'rgba(118,128,72,0.075)');
    }
    // shadows
    shadows.textContent = '';
    if (shadowOff) return;
    const stages = [...sec.querySelectorAll<HTMLElement>('[data-photo] .photo__stage, .flip__stage')];
    const cells = stages.map((st) => {
      const fig = st.closest<HTMLElement>('[data-photo]') ?? st.closest<HTMLElement>('[data-flipbook]');
      const id = fig?.dataset.photo ?? fig?.dataset.roomPhoto ?? '';
      const r = st.getBoundingClientRect();
      const y = r.top + window.scrollY - top0;
      const row = st.closest<HTMLElement>('.row') ?? st;
      return { id, row, x: r.left - sr.left, y, w: r.width, h: r.height, g: groupOf(y + r.height / 2) };
    });
    // each photograph casts its own shadow; inside a row, the side facing its neighbour is cut, so no shadow falls in
    // the gutter between the two
    const rows = new Map<HTMLElement, typeof cells>();
    for (const c of cells) rows.set(c.row, [...(rows.get(c.row) ?? []), c]);
    const items = cells.map((c) => {
      const mates = (rows.get(c.row) ?? []).filter((m) => m !== c);
      const leftN = mates.some((m) => m.x + m.w <= c.x + 1 && Math.abs(m.y - c.y) < c.h);
      const rightN = mates.some((m) => m.x >= c.x + c.w - 1 && Math.abs(m.y - c.y) < c.h);
      return { ...c, leftN, rightN };
    });
    // each group's median minute, for photographs with no time of their own
    const groupMin = [0, 1, 2].map((g) =>
      median(items.filter((it) => it.g === g && sunBy.get(it.id)?.time_source !== 'none' && sunBy.has(it.id)).map((it) => minutesOf(sunBy.get(it.id)!.local))),
    );
    for (const it of items) {
      if (it.w < 20 || it.h < 20) continue;
      const row = sunBy.get(it.id);
      const min = pinMin ?? (row && row.time_source !== 'none' ? minutesOf(row.local) : groupMin[it.g]);
      const s = pinMin !== null || !row || row.time_source === 'none' ? sunAt(min) : row;
      const az = ((s.azimuth_deg + 180) * Math.PI) / 180; // the shadow falls away from the sun
      const alt = (Math.max(5, s.altitude_deg) * Math.PI) / 180;
      // a print lying about a quarter of an inch (6 px at this scale) above the sand: the shadow's length is that
      // height over the tangent of the sun's altitude; its penumbra widens with the length
      const len = (4 / Math.tan(alt)) * Math.sqrt(shadowGain);
      const dx = Math.sin(az) * len;
      const dy = -Math.cos(az) * len;
      const blur = 3 + len * 0.9;
      const d = document.createElement('div');
      d.className = 'au-sand__shadow';
      d.style.left = `${it.x}px`;
      d.style.top = `${it.y}px`;
      d.style.width = `${it.w}px`;
      d.style.height = `${it.h}px`;
      const a = Math.min(0.6, 0.22 * shadowGain);
      // the photograph's own shape, offset away from the sun and softened: warm, as sun shadows on sand are
      d.style.boxShadow = `${dx.toFixed(1)}px ${dy.toFixed(1)}px ${blur.toFixed(1)}px -${(blur * 0.35).toFixed(1)}px rgba(104,70,40,${a.toFixed(3)})`;
      // the side toward a neighbour in the same row casts nothing into the gutter
      const m = 60;
      d.style.clipPath = `inset(${-m}px ${it.rightN ? 0 : -m}px ${-m}px ${it.leftN ? 0 : -m}px)`;
      d.dataset.id = it.id;
      d.dataset.min = String(min);
      shadows.appendChild(d);
    }
  };

  const ro = new ResizeObserver(() => {
    measured = '';
    requestAnimationFrame(measure);
  });
  ro.observe(o.section);
  // and every child of the section (rows, photographs loading): any layout change re-reads
  for (const c of o.section.children) ro.observe(c);
  measure();

  /** The wind ripples yield to the shallows under the Water group (_coast-shallows.ts) and to the heath under The
   *  clifftop (_coast-heath.ts): the dry sand's ripples ease out as the wet (or the grass) comes in and back as it goes
   *  (section px), so neither runs under a dry texture. Where the heath starts at the shallows' foot the ripples stay
   *  out between the two (no strip of dry ripples between the damp and the grass). */
  type Band = { top: number; full: number; fade: number; bottom: number };
  const yielded: { shallows: Band | null; heath: Band | null } = { shallows: null, heath: null };
  const applyYield = () => {
    const h = 'linear-gradient(to right,transparent 0,#000 var(--fadeL),#000 calc(100% - 80px),transparent 100%)';
    const list = [yielded.shallows, yielded.heath].filter((b): b is Band => !!b).sort((a, b) => a.top - b.top);
    const merged: Band[] = [];
    for (const b of list) {
      const prev = merged[merged.length - 1];
      if (prev && b.top <= prev.bottom + 60) merged[merged.length - 1] = { ...prev, fade: Math.max(prev.fade, b.fade), bottom: Math.max(prev.bottom, b.bottom) };
      else merged.push({ ...b });
    }
    const px = (n: number) => `${n.toFixed(0)}px`;
    const v = merged.length
      ? `linear-gradient(to bottom,transparent 0,#000 46vh,${merged.map((b) => `#000 ${px(b.top)},transparent ${px(b.full)},transparent ${px(b.fade)},#000 ${px(b.bottom)}`).join(',')},#000 calc(100% - 60vh),transparent 100%)`
      : '';
    for (const k of ['mask-image', '-webkit-mask-image']) {
      if (v) tex.style.setProperty(k, `${v},${h}`);
      else tex.style.removeProperty(k);
    }
  };
  const yieldTo = (b: Band | null) => {
    yielded.shallows = b;
    applyYield();
  };
  const yieldHeath = (b: Band | null) => {
    yielded.heath = b;
    applyYield();
  };

  return {
    yieldTo,
    yieldHeath,
    measure: () => {
      measured = '';
      measure();
    },
    /** a cheap re-check on scroll frames (every half second at most): re-places the shadows if anything moved */
    check(now: number) {
      if (now - lastCheck < 500) return;
      lastCheck = now;
      measure();
    },
    ground: SAND_GROUND,
  };
}
