// SHAPES IN ONE PARCEL. What one worker hands another is copied thing by thing, and a town is thirty thousand things, each with a list of points and a list of
// words of its own: half a second of a big city's draft went into handing its map to the helpers. Here all points lie in one list, and each
// word that is said of many in a list of its own, which goes over at once.
import type { Props } from './mvt';
import type { Shape } from './plot';

export interface Parcel {
  layers: string[]; layer: Uint8Array; kind: Uint8Array; cut: Uint8Array; id: string[];
  /** where each shape's rings begin among all rings, and each ring among all points; one more than there are */
  first: Uint32Array; ring: Uint32Array; p: Float64Array;
  /** what is said: the word, of which shapes, and what of each */
  said: { key: string; of: Uint32Array; is: (string | number | boolean)[] }[];
}

/** `keys`: of what is said of them, no more than this. */
export function pack(all: readonly Shape[], keys?: readonly string[]): Parcel {
  const n = all.length, layers: string[] = [], layer = new Uint8Array(n), kind = new Uint8Array(n), cut = new Uint8Array(n), id = new Array<string>(n), first = new Uint32Array(n + 1), said = new Map<string, { of: number[]; is: (string | number | boolean)[] }>();
  let rings = 0, many = 0;
  for (const s of all) { rings += s.p.length; for (const q of s.p) many += q.length; }
  const ring = new Uint32Array(rings + 1), p = new Float64Array(many);
  let r = 0, o = 0, was = '', at = 0;
  for (let i = 0; i < n; i++) {
    const s = all[i], q = s.props;
    if (s.layer !== was) { was = s.layer; at = layers.indexOf(was); if (at < 0) at = layers.push(was) - 1; }
    layer[i] = at; kind[i] = s.kind; cut[i] = s.cut ? 1 : 0; id[i] = s.id;
    for (const l of s.p) { p.set(l, o); o += l.length; ring[++r] = o; }
    first[i + 1] = r;
    for (const k of keys ?? Object.keys(q)) {
      const v = q[k];
      if (v === undefined) continue;
      let c = said.get(k);
      if (!c) said.set(k, (c = { of: [], is: [] }));
      c.of.push(i); c.is.push(v);
    }
  }
  return { layers, layer, kind, cut, id, first, ring, p, said: [...said].map(([key, { of, is }]) => ({ key, of: Uint32Array.from(of), is })) };
}

/** The shapes again. Their points stay where they lie. */
export function unpack({ layers, layer, kind, cut, id, first, ring, p, said }: Parcel): Shape[] {
  const out = id.map((name, i): Shape => {
    const l: Float64Array[] = [];
    for (let r = first[i]; r < first[i + 1]; r++) l.push(p.subarray(ring[r], ring[r + 1]));
    const s: Shape = { layer: layers[layer[i]], kind: kind[i] as Shape['kind'], p: l, props: {} as Props, id: name };
    if (cut[i]) s.cut = true;
    return s;
  });
  for (const { key, of, is } of said) for (let i = 0; i < of.length; i++) out[of[i]].props[key] = is[i];
  return out;
}

/** A whole map, layer by layer. */
export const packed = (map: Record<string, Shape[] | undefined>): Record<string, Parcel> => Object.fromEntries(Object.entries(map).flatMap(([k, l]) => (l ? [[k, pack(l)]] : [])));
export const unpacked = (map: Record<string, Parcel>): Record<string, Shape[]> => Object.fromEntries(Object.entries(map).map(([k, l]) => [k, unpack(l)]));
