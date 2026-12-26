// A TOWER AGAINST THE SKY. Where a photograph shows a tower with sky on both sides of it, its edges can simply be followed: down from its tip, row by row, as long as sky stands left and right.
// That measures what no map tells: how slender it is, how far it stands over the roof beside it, and which colors go round it at what height. Nothing is guessed: if no such tower is
// found, or its edges run into trees or houses at once, there is no answer, and the habits of the land have the say. Only proportions come out of it, never metres.

/** What was measured off one photograph. Heights and widths in units of the tower's own width. */
export interface Rising {
  /** how many towers rise from the same roof, alike in height: 1, 2 ... */ many: number;
  /** from its tip down to where sky ends on one side, over the width of its shaft */ free: number;
  /** of that, the part that narrows to the tip: a spire, a dome, a lantern */ cap: number;
  /** of two alike: from the middle of the one to the middle of the other */ apart?: number;
  /** width up on the shaft over width at the foot of what is seen */ thin: number;
  /** the colors down its shaft from the gallery, each with the share of the free height where it begins */ tones: { at: number; l: number; a: number; b: number }[];
  /** 0 to 1 */ sure: number;
  /** where, in the picture: middle, tip, end of the free part, width; in pixels */ box: [number, number, number, number];
}

/** Where the picture shows sky: all that is smooth from the upper edge down; and whatever floats in it, for that is cloud. `way` 0: only bright or blue, 1: gray and evening skies too, 2: the same, but it must stay near the color it began with, 3: torn clouds. */
function skyOf(L: Float32Array, A: Float32Array, B: Float32Array, w: number, h: number, way: number): Uint8Array {
  const n = w * h, sky = new Uint8Array(n), todo: number[] = [], pale = (i: number): number => Math.hypot(A[i], B[i]), like = way ? (i: number): boolean => (B[i] < -0.015 && L[i] > 0.25) || (pale(i) < 0.045 && L[i] > 0.45) || (L[i] > 0.55 && pale(i) < 0.09 && (i / w | 0) < h * 0.55) : (i: number): boolean => (B[i] < -0.022 && L[i] > 0.36) || (L[i] > 0.72 && pale(i) < 0.034 && B[i] < 0.02), step = way === 3 ? 0.065 : way ? 0.032 : 0.035, turn = way === 3 ? 0.05 : way ? 0.026 : 0.03;
  const l = way === 2 ? L.slice() : L, u = way === 2 ? A.slice() : A, v = way === 2 ? B.slice() : B;
  for (let x = 0; x < w; x++) for (const y of [0, 1, 2]) { const i = y * w + x; if (like(i) && !sky[i]) { sky[i] = 1; todo.push(i); } }
  for (let at = 0; at < todo.length; at++) { const i = todo[at], x = i % w, y = (i - x) / w; for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (a < 0 || b < 0 || a >= w || b >= h * 0.93) continue; const j = b * w + a; if (sky[j] || !like(j) || Math.abs(L[i] - L[j]) >= step || Math.hypot(A[i] - A[j], B[i] - B[j]) >= turn) continue;
    if (way === 2) { if (Math.abs(L[j] - l[i]) > 0.09 || Math.hypot(A[j] - u[i], B[j] - v[i]) > 0.03) continue; l[j] = l[i] + (L[j] - l[i]) * 0.04; u[j] = u[i] + (A[j] - u[i]) * 0.04; v[j] = v[i] + (B[j] - v[i]) * 0.04; }
    sky[j] = 1; todo.push(j); } }
  todo.length = 0;
  const land = new Uint8Array(n); for (let x = 0; x < w; x++) { const i = (h - 1) * w + x; if (!sky[i]) { land[i] = 1; todo.push(i); } }
  while (todo.length) { const i = todo.pop()!, x = i % w, y = (i - x) / w; for (const [a, b] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) { if (a < 0 || b < 0 || a >= w || b >= h) continue; const j = b * w + a; if (!sky[j] && !land[j]) { land[j] = 1; todo.push(j); } } }
  for (let i = 0; i < n; i++) sky[i] = land[i] ? 0 : 1; return sky;
}
/** The one tower that counts in a picture; L, A, B its colors (Oklab). */
export function rising(L: Float32Array, A: Float32Array, B: Float32Array, w: number, h: number): Rising | null {
  let best: { r: Rising; v: number } | null = null; for (const way of [0, 1, 2, 3]) { const q = against(skyOf(L, A, B, w, h, way), L, A, B, w, h); if (q && (!best || q.v > best.v)) best = q; }
  return best && best.r;
}
function against(sky: Uint8Array, L: Float32Array, A: Float32Array, B: Float32Array, w: number, h: number): { r: Rising; /** how much it looks like the one that is meant */ v: number } | null {
  // thin things against the sky (wires, twigs, masts, crosses) are no buildings: the first row of a column where six solid pixels follow each other
  const need = Math.max(3, Math.round(h * 0.016)), top = new Int32Array(w).fill(h);
  for (let x = 0; x < w; x++) { let run = 0; for (let y = 0; y < h; y++) { run = sky[y * w + x] ? 0 : run + 1; if (run === need) { top[x] = y - need + 1; break; } } }
  // the peaks of that line, highest first, each followed down while there is sky on both sides
  interface Peak { x: number; y: number; rows: [number, number, number][]; }
  const followed = (x0: number): Peak | null => {
    const y0 = top[x0], rows: [number, number, number][] = []; let l = x0, r = x0, lost = 0;
    for (let y = y0; y < h * 0.97; y++) {
      // the run of solid pixels that holds the run above; small holes (belfry windows, a lantern's glass) are stepped over
      let m = Math.round((l + r) / 2); if (sky[y * w + m]) { let f = -1; for (let d = 1; d <= Math.max(2, r - l); d++) { if (m - d >= 0 && !sky[y * w + m - d]) { f = m - d; break; } if (m + d < w && !sky[y * w + m + d]) { f = m + d; break; } } if (f < 0 || f < l - 3 || f > r + 3) { if (++lost > need) break; continue; } m = f; }
      lost = 0; const gap = Math.max(2, Math.round((r - l) * 0.35)); let a = m, b = m;
      for (let x = m, g = 0; x >= 0 && g <= gap; x--) if (sky[y * w + x]) g++; else if (g > 1 && x < l - 2) break; else { a = x; g = 0; } // (over a hole inside itself, but not across the sky to its twin)
      for (let x = m, g = 0; x < w && g <= gap; x++) if (sky[y * w + x]) g++; else if (g > 1 && x > r + 2) break; else { b = x; g = 0; }
      if (a <= 1 || b >= w - 2) break; rows.push([y, a, b]); l = a; r = b;
    }
    return rows.length > h * 0.06 ? { x: x0, y: y0, rows } : null;
  };
  // the shaft: the longest stretch where the width grows but slowly, as a tower's does and a spire's or a gable's doesn't; it ends where the run opens into a roof, a house, a wood
  const shaftOf = (p: Peak): { n: number; wide: number; cap: number; thin: number } | null => {
    const raw = p.rows.map((q) => q[2] - q[1] + 1), n0 = raw.length, W = raw.map((_, i) => { const q = raw.slice(Math.max(0, i - 2), i + 3).sort((a, b) => a - b); return q[q.length >> 1]; }), mean = (q: number[]): number => q.reduce((s, v) => s + v, 0) / (q.length || 1); let best: { n: number; wide: number; cap: number; thin: number; v: number } | null = null;
    for (let i = 0; i < n0; i += 2) { if (W[i] < 4) continue; let j = i + 1, base = W[i]; const step = Math.max(3, Math.round(W[i] * 0.3)); // (over a third of its width it may gain a seventh, or lose as much)
      while (j < n0) { const was = W[Math.max(i, j - step)]; if (W[j] > was * 1.15 + 1.2 || W[j] < was * 0.8 - 1.2 || W[j] > base * 2.1) break; base = Math.min(base, Math.max(W[j], 4)); j++; }
      const len = j - i, wide = mean(W.slice(i, j)); if (len < wide * 0.4) continue; const worth = len * Math.sqrt(wide) * Math.min(1, len / wide) ** 0.5 * (wide > w * 0.38 ? 0.3 : 1); /* (so broad a thing is a whole front, if a tower rises from it) */ if (!best || worth > best.v) { const q = Math.max(3, Math.round(len * 0.2)); best = { n: j, wide, cap: i, thin: mean(W.slice(i, i + q)) / mean(W.slice(j - q, j)), v: worth }; } }
    // (what narrows to the tip is its spire, dome or lantern: down to where it is nearly as wide as the shaft)
    if (best) { const part = W.slice(best.cap, best.n).sort((a, b) => a - b), full = part[Math.floor(part.length * 0.8)]; let c = 0; while (c < best.n - 4 && !(W[c] > full * 0.78 && W[c + 1] > full * 0.78 && W[c + 2] > full * 0.78)) c++; const q = Math.max(3, Math.round((best.n - c) * 0.2)); best = { ...best, cap: c, wide: mean(W.slice(c, best.n)), thin: mean(W.slice(c, c + q)) / mean(W.slice(best.n - q, best.n)) }; }
    return best;
  };
  const taken = new Uint8Array(w), found: { p: Peak; s: NonNullable<ReturnType<typeof shaftOf>> }[] = [], order = Array.from({ length: w - 8 }, (_, i) => i + 4).filter((x) => top[x] < h * 0.8 && top[x] > 1).sort((a, b) => top[a] - top[b]);
  for (const x of order) { if (taken[x]) continue; const p = followed(x); if (!p) { taken[x] = 1; continue; } const s = shaftOf(p), last = p.rows[(s?.n ?? p.rows.length) - 1]; for (let i = Math.max(0, last[1] - 3); i <= Math.min(w - 1, last[2] + 3); i++) taken[i] = 1; if (s) found.push({ p, s }); if (found.length > 7) break; }
  // (the one that is meant stands high, is wide and free, near the middle)
  const worth = (f: typeof found[0]): number => { const u = (f.p.x / w - 0.5) / 0.42; return (f.s.n / h) * Math.min(1, f.s.wide / (w * 0.05)) * Math.exp(-u * u) * Math.min(1.5, f.s.n / f.s.wide); };
  found.sort((a, b) => worth(b) - worth(a)); const best = found[0]; if (!best) return null; const { p, s } = best, free = s.n / s.wide;
  const alike = found.filter((f) => f === best || (Math.abs(f.s.wide - s.wide) < 0.3 * s.wide && Math.abs(f.p.y - p.y) < 0.3 * s.n && f.s.n > 0.5 * s.n));
  const mate = alike.length === 2 ? alike.find((f) => f !== best)! : null, axis = (f: typeof best): number => { const q = f.p.rows[Math.min(f.p.rows.length, f.s.n) - 1]; return (q[1] + q[2]) / 2; }, apart = mate ? Math.abs(axis(mate) - axis(best)) / ((s.wide + mate.s.wide) / 2) : undefined;
  // its colors, off the middle of each row: a tenth of the shaft at a time, like ones joined
  const tones: Rising['tones'] = [], steps = Math.min(40, Math.max(6, Math.floor((s.n - s.cap) / 3)));
  for (let k = 0; k < steps; k++) { const v: [number, number, number][] = []; for (let i = s.cap + Math.floor(((s.n - s.cap) * k) / steps); i < s.cap + Math.floor(((s.n - s.cap) * (k + 1)) / steps); i++) { const [y, a, b] = p.rows[i]; for (let x = Math.round(a + (b - a) * 0.22); x <= Math.round(a + (b - a) * 0.78); x++) { const j = y * w + x; if (!sky[j]) v.push([L[j], A[j], B[j]]); } }
    if (!v.length) continue; const mid = (c: number): number => { const q = v.map((z) => z[c]).sort((a, b) => a - b); return q[q.length >> 1]; }; tones.push({ at: k / steps, l: mid(0), a: mid(1), b: mid(2) }); }
  const sure = Math.min(1, s.n / (h * 0.2)) * Math.min(1, s.wide / 10) * (free > 0.9 ? 1 : 0.5) * (found.length > 6 ? 0.3 : 1) * (s.wide > w * 0.6 || free > 11 ? 0 : 1); // (a line with that many peaks is a wood's, or a sky full of cloud)
  return { v: worth(best), r: { many: alike.length, ...(apart ? { apart } : {}), free, cap: s.cap / s.wide, thin: s.thin, tones, sure, box: [Math.round((p.rows[s.n - 1][1] + p.rows[s.n - 1][2]) / 2), p.y, p.rows[s.n - 1][0], s.wide] } };
}

/** The belts of a painted tower, from the gallery down: white, red or black, and where each begins as a share of what is seen of the shaft. Null for a plain one, or a doubtful one. */
export function belts(r: Rising): { tone: 'white' | 'red' | 'black'; at: number }[] | null {
  const t = r.tones, n = t.length; if (n < 6 || r.sure < 0.7) return null; const most = [...t].sort((a, b) => b.l - a.l)[Math.floor(n * 0.12)].l; if (most < 0.42) return null;
  const pale = Math.max(0, Math.min(...t.map((q) => q.a))); // (a dull day's red is no more than a warm dark)
  const of = t.map((q) => { const c = Math.hypot(q.a, q.b); return q.a > Math.min(0.055, 0.024 + pale) && q.a > 0.7 * q.b && q.l < most * 0.85 ? 'red' : q.l > most * 0.76 && q.l > 0.48 && c < 0.075 ? 'white' : q.l < most * 0.56 && c < 0.06 ? 'black' : null; });
  // (a window or a shadow is no belt: each is at least a twelfth of the shaft; what is neither belongs to its neighbor)
  const parts: { tone: 'white' | 'red' | 'black'; at: number; n: number }[] = []; let none = 0; for (let i = 0; i < n; i++) { const c = of[i]; if (!c) { none++; if (parts.length) parts[parts.length - 1].n++; continue; } const p = parts[parts.length - 1]; if (p && p.tone === c) p.n++; else parts.push({ tone: c, at: i / n, n: 1 }); }
  if (none > n * 0.25) return null; for (let k = 0; k < parts.length;) { if (parts[k].n / n >= 0.085 || parts.length === 1) { k++; continue; } const to = parts[k - 1] ?? parts[k + 1]; to.n += parts[k].n; to.at = Math.min(to.at, parts[k].at); parts.splice(k, 1); k = 0; for (let j = 1; j < parts.length;) if (parts[j].tone === parts[j - 1].tone) { parts[j - 1].n += parts[j].n; parts.splice(j, 1); } else j++; }
  const tones = new Set(parts.map((p) => p.tone)); return tones.size === 2 && (tones.has('red') || (tones.has('white') && parts.length > 2)) && parts.length < 13 ? parts.map((p, i) => ({ tone: p.tone, at: i ? p.at : 0 })) : null; // (two halves, light and dark, are mostly sun and shade)
}
