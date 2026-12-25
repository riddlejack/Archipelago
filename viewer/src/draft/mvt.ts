// VECTOR TILES (Mapbox Vector Tile 2.1): their features as flat lists of numbers in the tile's own units.

export type Props = Record<string, string | number | boolean>;
/** kind: 1 points, 2 lines, 3 areas. Each part is x, y, x, y…; an area's rings are closed without saying the first point twice. */
export interface Raw { kind: 0 | 1 | 2 | 3; props: Props; parts: number[][] }
export interface Layer { extent: number; features: Raw[] }

const text = new TextDecoder(), LETTER = Array.from({ length: 128 }, (_, i) => String.fromCharCode(i));

/** What is said of each thing and never used here: most of a tile's text. */
const IDLE = new Set(['sources', 'version', 'websites', 'socials', 'phones', 'emails', 'hierarchies', 'update_time', 'address_levels',
  'addresses', 'taxonomy', 'brand', 'subclass_rules', 'destinations', 'routes', 'prohibited_transitions']);

/** But of a place it is said there which house it is in, what it is, and who says so (places.ts). */
const HEARD: Record<string, Set<string>> = { place: new Set(['addresses', 'taxonomy', 'sources']) };

/** `box`: x and y from and to, in shares of the tile. What lies whole within the tile and past that box is left out before anything of it is written down: half of a town's tiles
 *  and more, as they hang over what is asked for on all sides. One without an id leaves an empty place (`kind` 0), for those are told apart by their number. */
export function read(buf: ArrayBuffer, want?: Set<string>, box?: [number, number, number, number]): Record<string, Layer> {
  const b = new Uint8Array(buf), dv = new DataView(buf);
  let p = 0;
  const v = () => { let r = 0, m = 1, c; do { c = b[p++]; r += (c & 127) * m; m *= 128; } while (c > 127); return r; };
  const skip = (w: number) => { if (w === 0) v(); else if (w === 2) { const n = v(); p += n; } else p += w === 1 ? 8 : 4; };
  // (nearly all of it is a word or an id in plain letters, and a decoder takes a microsecond only to be asked)
  const str = (n: number): string => {
    const from = p, to = (p += n);
    if (n > 48) return text.decode(b.subarray(from, to));
    let s = '';
    for (let i = from; i < to; i++) { const c = b[i]; if (c > 127) return text.decode(b.subarray(from, to)); s += LETTER[c]; }
    return s;
  };
  const out: Record<string, Layer> = {};
  /** whether the outline from `p` to `end` lies in the tile and past the box */
  const past = (end: number, E: number, [a, b, c, d]: [number, number, number, number]): boolean => {
    let x = 0, y = 0, x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    while (p < end) {
      const q = v();
      if ((q & 7) === 7) continue;
      for (let k = q >> 3; k > 0; k--) {
        const dx = v(), dy = v();
        x += dx % 2 ? -(dx + 1) / 2 : dx / 2;
        y += dy % 2 ? -(dy + 1) / 2 : dy / 2;
        if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
      }
    }
    return x0 >= 0 && y0 >= 0 && x1 <= E && y1 <= E && (x1 < a * E || x0 > c * E || y1 < b * E || y0 > d * E);
  };

  const value = (end: number): string | number | boolean => {
    let got: string | number | boolean = '';
    while (p < end) {
      const t = v();
      switch (t >> 3) {
        case 1: got = str(v()); break;
        case 2: got = dv.getFloat32(p, true); p += 4; break;
        case 3: got = dv.getFloat64(p, true); p += 8; break;
        case 4: case 5: got = v(); break;
        case 6: { const n = v(); got = n % 2 ? -(n + 1) / 2 : n / 2; break; }
        case 7: got = v() !== 0; break;
        default: skip(t & 7);
      }
    }
    return got;
  };

  while (p < b.length) {
    const t = v();
    if (t >> 3 !== 3) { skip(t & 7); continue; }
    const end = v() + p, keys: string[] = [], values: (string | number | boolean | undefined)[] = [], from: number[] = [], at: number[] = [];
    let name = '', extent = 4096;
    while (p < end) {
      const f = v();
      switch (f >> 3) {
        case 1: name = str(v()); break;
        case 2: { const n = v(); at.push(p, p + n); p += n; break; }
        case 3: keys.push(str(v())); break;
        case 4: { const e = v() + p; from.push(p, e); p = e; break; } // (read when something wants it)
        case 5: extent = v(); break;
        default: skip(f & 7);
      }
    }
    if (want && !want.has(name)) { p = end; continue; }
    const features: Raw[] = [], heard = HEARD[name];
    for (let i = 0; i < at.length; i += 2) {
      p = at[i];
      const props: Props = {};
      let kind = 0, g0 = 0, g1 = 0, w0 = 0, w1 = 0;
      while (p < at[i + 1]) {
        const f = v();
        switch (f >> 3) {
          case 2: { const n = v(); w0 = p; w1 = p += n; break; }
          case 3: kind = v(); break;
          case 4: { const n = v(); g0 = p; g1 = p += n; break; }
          default: skip(f & 7);
        }
      }
      if (!kind) continue;
      if (box) {
        p = g0;
        if (past(g1, extent, box)) {
          let named = false;
          for (p = w0; p < w1 && !named;) { named = keys[v()] === 'id'; v(); }
          if (!named) features.push({ kind: 0, props, parts: [] });
          continue;
        }
      }
      for (p = w0; p < w1;) {
        const k = keys[v()], q = v();
        if (IDLE.has(k) && !heard?.has(k)) continue;
        if (values[q] === undefined) { const was = p; p = from[q * 2]; values[q] = value(from[q * 2 + 1]); p = was; }
        props[k] = values[q]!;
      }
      const parts: number[][] = [];
      let x = 0, y = 0, part: number[] = [];
      p = g0;
      while (p < g1) {
        const c = v(), n = c >> 3;
        if ((c & 7) === 7) continue;
        for (let k = 0; k < n; k++) {
          if ((c & 7) === 1 && (kind !== 1 || !part.length)) parts.push((part = []));
          const dx = v(), dy = v();
          x += dx % 2 ? -(dx + 1) / 2 : dx / 2;
          y += dy % 2 ? -(dy + 1) / 2 : dy / 2;
          part.push(x, y);
        }
      }
      features.push({ kind: kind as 1 | 2 | 3, props, parts });
    }
    out[name] = { extent, features };
    p = end;
  }
  return out;
}
