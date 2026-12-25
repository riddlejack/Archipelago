// Kiosks along the roads of Africa south of the Sahara: huts of painted corrugated iron with a hatch over the counter, sticks and
// sacking for whoever sells tomatoes, and the narrow booth where phones are topped up. They stand on the bare strip between the road
// and the plots, in twos and threes, never in front of a shop and never where people walk.
import { GLOW, both, type Kit, type Prop } from './props';
import { hash, type At, type Road, along } from './roads';
import type { Furniture } from './furniture';

/** how many of them stand by a hundred metres of busy street, both sides together */
const MANY: Record<string, number> = { KE: 5, UG: 5, TZ: 4.5, RW: 1.5, BI: 3, ET: 3.5, GH: 5, NG: 5, CI: 4, SN: 3.5, CM: 4, BJ: 4.5, TG: 4.5, BF: 4, ML: 4, NE: 3.5, CD: 4.5, CG: 3.5, ZM: 4, MW: 4, MZ: 4, ZW: 2, SS: 4, SO: 4, LR: 4.5, SL: 4.5, GN: 4.5, MG: 4 };
const FRENCH = /^(CI|SN|CM|BJ|TG|BF|ML|NE|CD|CG|GN|MG|BI)$/, SWAHILI = /^(KE|TZ|UG)$/;

const RUST = 0x6d4a35, POLE = 0x7a6146, DARK = 0x15130f, GOODS = [0xb3261e, 0xd9a41e, 0x1f4f9a, 0xe8e4d8, 0x2f7a3f, 0xd9661e, 0xf0d24a, 0x8a2f7a];

/** Corrugated iron, standing: ribs before a sheet. Looks along +z before it is turned by `ry` about its own middle. */
function iron(k: Kit, near: boolean, w: number, h: number, x: number, y: number, z: number, ry = 0): void {
  k.box(w, h, 0.012, x, y, z, 0, ry, 0);
  if (!near) return;
  const n = Math.round(w / 0.13), c = Math.cos(ry), s = Math.sin(ry);
  for (let i = 0; i < n; i++) { const u = ((i + 0.5) / n - 0.5) * w; k.box(0.05, h, 0.03, x + u * c, y, z - u * s, 0, ry, 0); }
}
/** Its roof: one sheet that falls to the back and stands out over the counter. */
function lid(k: Kit, near: boolean, w: number, front: number, back: number, y: number): void {
  const d = front + back, tilt = 0.12;
  k.paint(0x8c7f74, 0.62, 0.35).box(w, 0.012, d, 0, y, (front - back) / 2, -tilt);
  if (near) for (let i = 0, n = Math.round(w / 0.15); i < n; i++) k.paint(i % 5 === 2 ? RUST : 0x94887c, 0.65, 0.3).box(0.055, 0.03, d, ((i + 0.5) / n - 0.5) * w, y + 0.006, (front - back) / 2, -tilt);
}

/** A hut of painted iron on a frame of poles, its hatch propped up, shelves behind and a counter before. */
const duka = (): Prop => both((k, near) => {
  const W = 2.1, D = 1.5, H = 2.1;
  k.paint(0x8a8378, 0.95).box(W + 0.1, 0.12, D + 0.1, 0, 0.04, 0);
  k.paint(0xffffff, 0.6, 0.15, GLOW.tint);
  iron(k, near, D, H, -W / 2, H / 2 + 0.08, 0, Math.PI / 2); iron(k, near, D, H, W / 2, H / 2 + 0.08, 0, Math.PI / 2); iron(k, near, W, H, 0, H / 2 + 0.08, -D / 2);
  iron(k, near, W, 0.95, 0, 0.555, D / 2);
  k.box(0.28, 1.15, 0.03, -W / 2 + 0.14, 1.6, D / 2).box(0.28, 1.15, 0.03, W / 2 - 0.14, 1.6, D / 2).box(W, 0.3, 0.035, 0, 2.06, D / 2 + 0.01);
  k.box(W - 0.6, 0.012, 0.82, 0, 1.99, D / 2 + 0.38, 0.3); // the hatch
  if (near) for (const e of [-1, 1]) k.paint(POLE, 0.85).bar([[e * 0.68, 1.05, D / 2 + 0.05], [e * 0.72, 1.86, D / 2 + 0.72]], 0.014, 0.014, 4);
  k.paint(DARK, 1).box(W - 0.1, 0.012, D - 0.1, 0, 0.12, 0).box(W - 0.06, H - 0.1, 0.01, 0, H / 2 + 0.08, -D / 2 + 0.03);
  k.paint(0x6e5338, 0.85).box(W - 0.4, 0.04, 0.42, 0, 1.05, D / 2 + 0.08);
  for (const [i, y] of [1.12, 1.45, 1.78].entries()) {
    k.paint(0x6e5338, 0.85).box(W - 0.16, 0.025, 0.26, 0, y, -D / 2 + 0.2);
    for (let j = 0; j < (near ? 11 : 5); j++) { const n = near ? 11 : 5, h = 0.13 + 0.12 * hash(j, i + 3); k.paint(GOODS[(j * 3 + i * 5) % 8], 0.5).box((W - 0.3) / n - 0.02, h, 0.14, ((j + 0.5) / n - 0.5) * (W - 0.3), y + 0.013 + h / 2, -D / 2 + 0.2); }
  }
  if (near) {
    for (let j = 0; j < 4; j++) k.paint([0xc88a3a, 0xe8e4d8, 0xd9661e, 0x2f7a3f][j], 0.5).box(0.2, 0.12 + 0.05 * (j % 2), 0.2, -0.6 + j * 0.27, 1.14, D / 2 + 0.06);
    for (let j = 0; j < 9; j++) k.paint(GOODS[(j * 5) % 8], 0.35).box(0.1, 0.17, 0.008, -0.62 + j * 0.155, 1.76, D / 2 - 0.05); // sachets on a string
  }
  lid(k, near, W + 0.3, D / 2 + 0.2, D / 2 + 0.2, H + 0.2);
  k.paint(0x6b6257, 0.9); for (const [x, z] of near ? [[-0.7, 0.2], [0.5, -0.3], [0.2, 0.45]] : []) k.box(0.22, 0.09, 0.14, x, H + 0.27 + (z > 0 ? 0.02 : -0.03), z, 0, x); // stones hold it down
}, 45, 260, 1.7, 2.2);

/** Four poles, a sheet of sacking over them, a table of planks with heaps of what is ripe. */
const mama = (): Prop => both((k, near) => {
  const W = 1.9;
  k.paint(POLE, 0.9);
  for (const e of [-1, 1]) k.bar([[e * W / 2, 0, 0.42], [e * (W / 2 + 0.03), 1.2, 0.44], [e * W / 2, 2.12, 0.42]], 0.03, 0.024, 5).bar([[e * W / 2, 0, -0.5], [e * (W / 2 - 0.02), 1.1, -0.48], [e * W / 2, 1.9, -0.5]], 0.03, 0.024, 5);
  k.box(W + 0.12, 0.035, 0.95, 0, 0.76, 0, 0.1);
  if (near) for (let i = 0; i < 5; i++) k.box(W + 0.1, 0.05, 0.035, 0, 0.78 - (i - 2) * 0.021, (i - 2) * 0.22);
  k.paint(0xffffff, 0.9, 0, GLOW.tint);
  for (let i = 0; i < 4; i++) k.box((W + 0.5) / 4 + 0.01, 0.008, 1.7, ((i + 0.5) / 4 - 0.5) * (W + 0.5), 2.04 - [0, 0.05, 0.05, 0][i], 0.05, 0.13, 0, [-0.09, -0.02, 0.02, 0.09][i]);
  const at: [number, number, number, number][] = [[-0.75, 0.25, 0xb9281c, 0.036], [-0.4, 0.25, 0xb9281c, 0.036], [-0.05, 0.26, 0xb9281c, 0.036], [-0.7, -0.15, 0x5f7f2a, 0.06], [-0.3, -0.15, 0x7a2f4a, 0.034], [0.35, 0.22, 0xe0a81e, 0.045], [0.75, 0.22, 0xd97a1e, 0.04], [0.3, -0.18, 0x3f6f2a, 0.05], [0.72, -0.18, 0xc9b48a, 0.05]];
  for (const [x, z, hue, r] of at) for (let i = 0; i < (near ? 10 : 3); i++) {
    const up = near ? (i < 6 ? 0 : i < 9 ? 1 : 2) : 0, a = i * 2.4, q = [0.095, 0.05, 0][up], R = near ? r : r * 2, y = 0.785 - z * 0.1 + up * r * 1.5, s = near ? 6 : 4;
    k.paint(hue, 0.42).ball(R, R, R, x + Math.cos(a) * q, y + R, z + Math.sin(a) * q, s);
  }
  k.paint(0xc9b98f, 0.95).turned([[0.2, 0], [0.25, 0.2], [0.22, 0.42], [0.15, 0.5]], 1.25, 0.1, near ? 9 : 5);
  k.paint(0x2f5fa8, 0.6).box(0.34, 0.03, 0.34, 0.3, 0.42, -0.85); for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) k.box(0.03, 0.42, 0.03, 0.3 + x * 0.14, 0.21, -0.85 + z * 0.14); // a stool
}, 40, 220, 1.4, 1.9);

/** The booth of whoever sells airtime and sends money: narrow, painted, a window with bars. */
const booth = (): Prop => both((k, near) => {
  const W = 1.15, H = 2.05;
  k.paint(0xffffff, 0.5, 0, GLOW.tint).box(0.03, H, W, -W / 2, H / 2 + 0.06, 0).box(0.03, H, W, W / 2, H / 2 + 0.06, 0).box(W, H, 0.03, 0, H / 2 + 0.06, -W / 2).box(W, 1.0, 0.03, 0, 0.56, W / 2).box(W, 0.36, 0.03, 0, 1.93, W / 2).box(0.12, 0.8, 0.03, -W / 2 + 0.06, 1.4, W / 2).box(0.12, 0.8, 0.03, W / 2 - 0.06, 1.4, W / 2);
  k.paint(DARK, 1).box(W - 0.04, H - 0.05, 0.01, 0, H / 2 + 0.06, -W / 2 + 0.03).box(W - 0.04, 0.01, W - 0.04, 0, 0.1, 0);
  k.paint(0x6e5338, 0.85).box(W + 0.02, 0.035, 0.34, 0, 1.07, W / 2 + 0.1);
  if (near) { k.paint(0x2a2a2a, 0.5, 0.4); for (let i = 0; i < 7; i++) k.box(0.012, 0.72, 0.012, -0.42 + i * 0.14, 1.43, W / 2); k.paint(0xf2efe6, 0.7).box(0.34, 0.46, 0.006, -0.3, 0.62, W / 2 + 0.02).paint(0xd9a41e, 0.7).box(0.3, 0.2, 0.006, 0.28, 0.72, W / 2 + 0.02); }
  k.paint(0x8c7f74, 0.62, 0.35).box(W + 0.35, 0.02, W + 0.5, 0, H + 0.13, 0.1, -0.07);
}, 40, 240, 1.3, 1.6);

const HUES = [0x2f6b4a, 0x2f5f9a, 0xa83226, 0x7fa8b8, 0x8a8378, 0xc9b48a, 0x3f7f86, 0x9a958c], SACKS = [0x9a8a6a, 0x3f5f8a, 0xb0a890, 0x4a6a4a, 0xa89a80], BOOTHS = [0x2a5f38, 0x7f2a20, 0x2f6640, 0xa8832a, 0x274a78];
const SAYS = { sw: ['DUKA', 'SODA BARIDI', 'MATUNDA', 'KINYOZI', 'CHAI', 'MITUMBA', 'MKATE'], fr: ['BOUTIQUE', 'CAFÉ', 'ALIMENTATION', 'COIFFURE', 'PAIN'], en: ['PROVISIONS', 'COLD DRINKS', 'BARBER', 'SNACKS', 'KIOSK', 'BREAD'] }, MONEY = { sw: 'PESA & AIRTIME', fr: 'CRÉDIT', en: 'AIRTIME' };
const p: At = { x: 0, z: 0, dx: 0, dz: 0 };

export function kiosks(f: Furniture, cc: string): number {
  const many = MANY[cc] ?? 0, year = Number(f.doc.time.utc.slice(0, 4)), tongue = FRENCH.test(cc) ? 'fr' : SWAHILI.test(cc) ? 'sw' : 'en';
  let n = 0;
  if (!many) return 0;
  // (whoever comes here finds them where the first view looks)
  const v = f.doc.views?.[0], ahead = (x: number, z: number): boolean => { if (!v) return false; const a = (v.yaw * Math.PI) / 180, dx = x - v.x, dz = z - v.z, on = dx * Math.sin(a) - dz * Math.cos(a); return on > 12 && on < 60 && Math.abs(dx * Math.cos(a) + dz * Math.sin(a)) < 6 + 0.5 * on; };
  // (and never one right at the elbow of whoever arrives: its back is a blank board, a fifth of the picture)
  const near = (x: number, z: number): boolean => (f.doc.views ?? []).slice(0, 3).some((q) => { const a = (q.yaw * Math.PI) / 180, dx = x - q.x, dz = z - q.z, on = dx * Math.sin(a) - dz * Math.cos(a); return on > -2 && Math.hypot(dx, dz) < 14; });
  for (const r of f.roads.roads as Road[]) {
    if (r.deck || r.line.len < 24 || !/^(trunk|primary|secondary|tertiary|residential|unclassified|living_street)$/.test(r.c)) continue;
    const m = along(r.line, r.line.len / 2, p), town = f.built.density(m.x, m.z), shops = f.built.shops(m.x, m.z), [s0, s1] = f.span(r, 5);
    if (Math.max(Math.abs(m.x), Math.abs(m.z)) > 520 || town < 0.05) continue;
    const gap = 200 / (many * Math.min(1.5, 0.45 + 2.2 * shops + (r.rank >= 3 ? 0.35 : 0)));
    for (const side of [-1, 1]) for (let s = s0 + gap * hash(r.id, 610 + side) * 0.7, g = 0; s < s1; g++) {
      const group = 1 + Math.floor(hash(r.id * 31 + g, 612 + side) * 3.4);
      for (let i = 0; i < group && s < s1; i++) {
        const id = r.id * 977 + g * 13 + i * 3 + side, kind = hash(id, 613), what = kind < 0.5 ? 'duka' : kind < 0.8 || year < 2005 ? 'mama' : 'booth', half = what === 'booth' ? 0.65 : 1.15;
        s += half + 0.25;
        for (let out = 1.5; out < 6.5; out += 0.35) {
          const at = f.kerb(r, s, side, out), c = Math.cos(at.yaw), e = Math.sin(at.yaw), spot = (u: number, v: number): [number, number] => [at.x + u * c + v * e, at.z - u * e + v * c];
          if (![[-half, 0.95], [half, 0.95], [-half, -0.85], [half, -0.85], [0, 0]].every(([u, v]) => { const q = spot(u, v); return f.open(...q) && !f.onWalk(...q); }) || !f.clear(at.x, at.z, half) || near(at.x, at.z) || f.built.solid(...spot(0, -1.4))) continue;
          if ([-1, 0, 1].some((u) => [1.8, 3, 4.2].some((v) => (f.built.boards?.(...spot(u, -v)) ?? -Infinity) > -Infinity && f.built.solid(...spot(u, -v))))) continue; // (not in front of a shop)
          const y = [[-half, 0.8], [half, 0.8], [-half, -0.8], [half, -0.8]].map(([u, v]) => f.ground.height(...spot(u, v))), low = Math.min(...y);
          if (Math.max(...y) - low > 0.35) break;
          const hues = what === 'duka' ? HUES : what === 'mama' ? SACKS : BOOTHS, yaw = at.yaw + (hash(id, 614) - 0.5) * 0.16;
          f.stock(`${what} stand`, what === 'duka' ? duka : what === 'mama' ? mama : booth).add(at.x, low, at.z, yaw, { tint: hues[Math.floor(hash(id, 615) * hues.length)] });
          f.take(at.x, at.z, half + 0.3);
          if (what !== 'mama' && (what === 'booth' || hash(id, 616) < 0.6)) {
            const words = what === 'booth' ? MONEY[tongue] : SAYS[tongue][Math.floor(hash(id, 617) * SAYS[tongue].length)], deep = what === 'booth' ? 0.6 : 0.785;
            f.signs.painted(words, { x: at.x + Math.sin(yaw) * deep, y: low + (what === 'booth' ? 1.93 : 0.62), z: at.z + Math.cos(yaw) * deep, yaw, seed: hash(id, 618) }, what === 'booth' ? 1.1 : 1.9, what === 'booth' ? 0.2 : 0.44, hash(id, 619) < 0.5 ? 0xf1ecdc : 0xe9c02a, what === 'booth' ? 0x14532a : 0x7a1c14);
          }
          n++;
          break;
        }
        s += half;
      }
      along(r.line, Math.min(s1, s + 4), p);
      s += (ahead(p.x, p.z) ? 0.2 : 1) * gap * (0.5 + hash(r.id * 17 + g, 618 + side));
    }
  }
  return n;
}
