// Which Enter film (the trip's: site/src/islands/page/trip.ts) each window takes, and how large it draws its part of
// it (flight28, October 28, 2026). No browser: trip.ts's own choice, its partOf and heightForLens copied below.
//
//   node tools/page-checks/trip-cover.mjs [island] [--set trip|trip-max] [--json <out>]
//
// For each window (screens.mjs): the film (by its upTo), the H.264 height trip.ts asks for and the scale its
// part is drawn at, at the worst of the start and the cut (a part's height between them moves one way); and where the
// film has an HEVC at its recorded size, the same for it. Over 1 is enlarged; over 1.1 is soft.
import { readFileSync } from 'node:fs';
import { WINDOWS } from './screens.mjs';

const argv = process.argv.slice(2);
const opt = (name, fallback) => { const i = argv.indexOf(`--${name}`); return i < 0 ? fallback : argv[i + 1]; };
const id = argv.find((a, i) => !a.startsWith('--') && !argv[i - 1]?.startsWith('--')) ?? 'wyoming';
const set = opt('set', 'trip-max');
const made = JSON.parse(readFileSync(new URL('../../site/src/islands/page/fallbacks.json', import.meta.url), 'utf8')).islands[id];
const films = ['a', 'b'].map((k) => made[`${set}-${k}`]).filter(Boolean).map((t) => ({ ...t, aspect: t.w / t.h }));
if (!films.length) { console.error(`${id}: no ${set}-a/b in fallbacks.json`); process.exit(2); }

// ---- trip.ts's own (copied: partOf, its helpers and heightForLens; POSTER the poster's aspect)
const POSTER = 2;
const glide = (t) => { const c = Math.min(1, Math.max(0, t)); return c * c * c * (c * (c * 6 - 15) + 10); };
const lerp4 = (a, b, e) => [0, 1, 2, 3].map((i) => a[i] + (b[i] - a[i]) * e);
function crop(whole, at, a) {
  const [L, R, B, T] = whole, W = R - L, H = T - B;
  const w = W / H > a ? H * a : W, h = W / H > a ? H : W / a;
  const x0 = L + (W - w) * at[0], top = T - (H - h) * at[1];
  return [x0, x0 + w, top - h, top];
}
const progressOf = (l, n) => (n <= 0 ? 0 : l.ps ? (l.ps[Math.min(n, l.ps.length) - 1] ?? 1) : Math.min(1, (l.p1 ?? 0) + (n - 1) * (l.dp ?? 0)));
function tAt(l, n) {
  const ts = l.ts, tk = l.tk ?? 4;
  if (!ts || ts.length < 2) return l.t;
  const i = Math.max(0, Math.min(Math.floor(n / tk), ts.length - 2)), ni = i * tk, nj = Math.min((i + 1) * tk, l.n - 1);
  return ts[i] + ((ts[i + 1] - ts[i]) * (n - ni)) / Math.max(1, nj - ni);
}
function partOf(l, A, a, n) {
  const e = glide(progressOf(l, n)), t = tAt(l, n);
  const U = lerp4([-t * A, t * A, -t, t], l.u1, e);
  const b0 = a <= POSTER ? [-t * a, t * a, -t, t] : [-t * POSTER, t * POSTER, (-t * POSTER) / a, (t * POSTER) / a];
  const R = lerp4(b0, crop(l.photo, l.at, a), e);
  return { w: (R[1] - R[0]) / (U[1] - U[0]), h: (R[3] - R[2]) / (U[3] - U[2]) };
}
/** the share of the film's height the window's part takes, at its smallest (trip.ts heightForLens); a colour's film
 *  is shown whole, object-fit cover */
const share = (f, a) => (f.lens ? Math.max(0.2, Math.min(partOf(f.lens, f.aspect, a, 0).h, partOf(f.lens, f.aspect, a, f.lens.n - 1).h)) : a <= f.aspect ? 1 : f.aspect / a);

let n = 0, softA = 0, softH = 0;
const rows = [];
for (const [label, w, h, dpr] of WINDOWS) {
  if (w < 720) continue; // a phone takes the phone's film (tall-descent.mp4)
  const a = w / h, canvas = h * Math.min(dpr, 2);
  const f = films.find((x) => x.upTo == null || a <= x.upTo + 1e-6) ?? films[films.length - 1];
  const need = canvas / share(f, a);
  const hAvc = f.sizes.find((x) => x >= need * 0.92) ?? f.sizes[f.sizes.length - 1];
  // (the HEVC films: trip.ts's own rule over their heights; an older entry's one `hevc` taken as a list of one)
  const hevcs = (f.hevcs ?? (f.hevc ? [f.hevc] : [])).map((x) => x.h).sort((x, y) => x - y);
  const hHevc = hevcs.length ? hevcs.find((x) => x >= need * 0.92) ?? hevcs[hevcs.length - 1] : null;
  const sAvc = need / hAvc, sHevc = hHevc ? need / hHevc : null;
  n++;
  if (sAvc > 1.1) softA++;
  if ((sHevc ?? sAvc) > 1.1) softH++;
  rows.push({ label, w, h, dpr, film: f.file ?? `${set}-${f.upTo == null ? 'b' : 'a'}`, avc: hAvc, avcScale: Math.round(sAvc * 100) / 100, hevc: hHevc, hevcScale: sHevc && Math.round(sHevc * 100) / 100 });
  console.log(`${label.padEnd(44)} ${String(w).padStart(4)}x${String(h).padEnd(4)} @${String(dpr).padEnd(4)} canvas ${String(Math.round(canvas)).padStart(4)}  ${f.upTo == null ? 'b' : 'a'}: H.264 ${hAvc} x${sAvc.toFixed(2)}${hHevc ? `   HEVC ${hHevc} x${sHevc.toFixed(2)}` : ''}`);
}
console.log(`\n${id} ${set}: ${n} windows; drawn over 1.1x (soft): H.264-only browsers ${softA}, HEVC browsers ${softH}`);
for (const f of films) console.log(`  ${set}-${f.upTo == null ? 'b' : 'a'}: ${f.w * 2} x ${f.h * 2} recorded, H.264 ${f.sizes.join(' / ')} (${f.bytes.map((b) => (b / 1e6).toFixed(1)).join(' / ')} MB)${(f.hevcs ?? (f.hevc ? [f.hevc] : [])).map((x) => `, HEVC ${x.w} x ${x.h} ${(x.bytes / 1e6).toFixed(1)} MB`).join('')}${f.fps ? `, ${f.fps} fps` : ', 30 fps'}`);
if (opt('json')) (await import('node:fs')).writeFileSync(opt('json'), JSON.stringify({ id, set, rows }, null, 1));
