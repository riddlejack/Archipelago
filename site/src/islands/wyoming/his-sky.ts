// Wyoming island, the river bend: HIS EDIT'S SKY at infinity (November 6, 2026; N47).
//
// His re-edit of the cover ("The river bend under the range", Lightroom, 6 November) has a pale sky with streaky high
// cloud; the island's sky is the record of that minute, the 8 August cumulus (cumulus.ts). Jack, that afternoon: "I
// really like the impact of it on the photo much more than the actual conditions that day... We could keep the island
// clouds the way that they are and then transition even if the clouds don't match up one to one." So the island keeps
// the record, and where the island hands over to his photograph or takes over from it (the room's opening move and its
// way back up, _wyoming-room.ts; the island's Enter, bend.ts), the sky CROSS-FADES: his sky drawn in the bend's sky
// behind the world, by `amount`, the cumulus under it.
//
// WHY IT IS EXACT. The sky is at infinity for a camera that moves a few hundred metres, so each of his sky pixels laid
// on its direction through his camera (bend.json `pose`: the camera poseVantage gives the island at his pose) is his
// sky in that direction from anywhere on the bend. The island's range, trees and ground are drawn over the sky, so his
// sky shows only where the island's own sky does, whatever the camera does; under his range's line the file holds a
// fill of his sky carried down (pipeline/wyoming_bend_his_sky.py), so where the camera has risen and the island's range
// stands lower than his did, it is sky there too, not his rock.
//
// COLOUR. The file is his pixels as shown (sRGB, the site's 4096 rendition); the texture decodes them to linear and the
// engine's ACES curve is undone in closed form per pixel (renderer.ts sceneFromShown, the same algebra), so the island's
// tone curve gives his pixels back.
//
// OUTSIDE HIS FRAME (the island's window reaches past it: the island page's lens, the Enter's flight, other headings)
// his-sky-ext.webp, the upper hemisphere: his frame inside, his sky continued outside (the bake), so at `amount` 1
// there is no cumulus left anywhere in the sky and no edge at his frame's. ?bendsky=his (not the default; for Jack to
// compare): his sky on the whole island.
import { ClampToEdgeWrapping, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, SRGBColorSpace, Texture, Vector3 } from 'three/webgpu';
import * as TSL from 'three/tsl';
import { toneInForce } from '../renderer';

/* eslint-disable @typescript-eslint/no-explicit-any */
const { atan, asin, clamp, dot, float, max, min, mix, smoothstep, sqrt, step, texture, uniform, vec2, vec3, vec4 } = TSL as any;
type N = any;
const RAD = Math.PI / 180;

export interface HisSkyFrame {
  width: number; height: number; rows: number; f: number; cx: number; cy: number;
  heading: number; pitch: number; roll: number;
}

export interface HisSky {
  /** In a real-space unit direction (east, north, up): his sky, scene-linear (rgb), and how much of it is his (a: 1
   *  everywhere with the extension; without it 1 inside his frame, easing to 0 over its edges). */
  at: (dir: N) => N;
  /** How much of his sky the bend's sky shows (0 the cumulus, 1 his), set each frame by whoever hands over. */
  amount: { value: number };
  frame: HisSkyFrame;
  dispose: () => void;
}

// renderer.ts's ACES matrices (aces(): in and out), inverted here as renderer.ts sceneFromShown inverts them
const ACES_IN = [[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]];
const ACES_OUT = [[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]];
const inv3 = (m: number[][]): number[][] => {
  const [a, b, c] = m[0], [d, e, f] = m[1], [g, h, i] = m[2];
  const A = e * i - f * h, B = -(d * i - f * g), C = d * h - e * g;
  const det = a * A + b * B + c * C;
  return [
    [A / det, -(b * i - c * h) / det, (b * f - c * e) / det],
    [B / det, (a * i - c * g) / det, -(a * f - c * d) / det],
    [C / det, -(a * h - b * g) / det, (a * e - b * d) / det],
  ];
};
const IN_INV = inv3(ACES_IN);
const OUT_INV = inv3(ACES_OUT);

/** renderer.ts sceneFromShown (ACES, exposure 1) on a node: shown linear rgb in, scene-linear out. */
export const sceneFromShownNode = (o0: N): N => {
  const o = min(max(o0, vec3(0, 0, 0)), vec3(0.995, 0.995, 0.995));
  const row = (m: number[][], k: number, v: N): N => dot(vec3(m[k][0], m[k][1], m[k][2]), v);
  const v = vec3(row(OUT_INV, 0, o), row(OUT_INV, 1, o), row(OUT_INV, 2, o));
  const t = clamp(v, 0, 1);
  const a = float(1).sub(t.mul(0.983729));
  const b = float(0.0245786).sub(t.mul(0.432951));
  const c = t.mul(0.238081).add(0.000090537).negate();
  const x = b.negate().add(sqrt(max(b.mul(b).sub(a.mul(c).mul(4)), 0))).div(a.mul(2));
  const rgb = vec3(row(IN_INV, 0, x), row(IN_INV, 1, x), row(IN_INV, 2, x));
  return max(rgb.mul(0.6), vec3(0, 0, 0));
};

/** pipeline/wyoming_island_poses.py axes (views.ts axes): east, north, up. */
const axes = (h: number, p: number, r: number): { fwd: number[]; right: number[]; up: number[] } => {
  h *= RAD; p *= RAD; r *= RAD;
  const fwd = [Math.cos(p) * Math.sin(h), Math.cos(p) * Math.cos(h), Math.sin(p)];
  const right0 = [Math.cos(h), -Math.sin(h), 0];
  const up0 = [-Math.sin(p) * Math.sin(h), -Math.sin(p) * Math.cos(h), Math.cos(p)];
  return {
    fwd,
    right: right0.map((v, k) => Math.cos(r) * v + Math.sin(r) * up0[k]),
    up: right0.map((v, k) => -Math.sin(r) * v + Math.cos(r) * up0[k]),
  };
};

async function bitmapTexture(url: string, name: string, repeatS: boolean): Promise<Texture> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new Texture(bmp as unknown as HTMLImageElement);
  t.name = name;
  t.colorSpace = SRGBColorSpace;
  t.flipY = false;
  t.wrapS = repeatS ? RepeatWrapping : ClampToEdgeWrapping;
  t.wrapT = ClampToEdgeWrapping;
  t.magFilter = LinearFilter;
  t.minFilter = LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  t.needsUpdate = true;
  return t;
}

/** His sky from `base` (the bend's folder: his-sky.webp, his-sky-ext.webp and his-sky.json). */
export async function loadHisSky(base: string, ext = true): Promise<HisSky> {
  if (toneInForce() !== 'aces') console.warn('wyoming his sky: the tone curve is not ACES; his pixels will not come back exactly');
  const [meta, tex, extTex] = await Promise.all([
    fetch(`${base}his-sky.json`).then((r) => { if (!r.ok) throw new Error(`his-sky.json: ${r.status}`); return r.json(); }),
    bitmapTexture(`${base}his-sky.webp`, 'wyoming bend his sky (frame)', false),
    ext ? bitmapTexture(`${base}his-sky-ext.webp`, 'wyoming bend his sky (extension)', true) : Promise.resolve(null),
  ]);
  const F = meta.frame as HisSkyFrame;
  const A = axes(F.heading, F.pitch, F.roll);
  const fwd = uniform(new Vector3(...A.fwd)), right = uniform(new Vector3(...A.right)), up = uniform(new Vector3(...A.up));
  const amount = uniform(0);
  const at = (d: N): N => {
    const zc = dot(d, fwd);
    const z = max(zc, 0.05);
    const u = dot(d, right).mul(F.f).div(z).add(F.cx);
    const v = float(F.cy).sub(dot(d, up).mul(F.f).div(z));
    // inside his frame, easing out over its last 1.5% at the sides and its top 2%; under his rows the fill's last row
    const inFrame = step(0.1, zc).mul(smoothstep(0, F.width * 0.015, u)).mul(smoothstep(0, F.width * 0.015, float(F.width).sub(u))).mul(smoothstep(0, F.height * 0.02, v));
    const his = texture(tex, vec2(u.div(F.width), min(v, F.rows - 1).div(F.rows))).rgb;
    if (!extTex) return vec4(sceneFromShownNode(his), inFrame);
    // the extension: bearing 0..360 left to right, elevation 90 at the top row to 0 at the bottom
    const b = atan(d.x, d.y).mul(1 / (2 * Math.PI));
    const e = asin(clamp(d.z, 0, 1)).mul(2 / Math.PI);
    // (its top mip: the bearing wraps at north, where a derivative-picked level would draw a seam; it is magnified
    // at any lens the island has, 5.7 texels a degree)
    const out = texture(extTex, vec2(b, float(1).sub(e))).level(0).rgb;
    return vec4(sceneFromShownNode(mix(out, his, inFrame)), 1);
  };
  return {
    at,
    amount,
    frame: F,
    dispose: () => { tex.dispose(); extTex?.dispose(); },
  };
}
