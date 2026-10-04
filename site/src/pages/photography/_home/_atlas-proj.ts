// The atlas's arithmetic: longitude and latitude to the map and back, and where the map sits in a window.
//
// The map is the azimuthal equidistant projection on a sphere, centred on Vienna, north up there, that
// pipeline/home_atlas.py drew the coast and the relief in. Its one useful property: a straight line from Vienna on the
// map is the shortest path over the Earth and is at true scale (4.8 km to a map unit), so straight-line distances
// from Vienna can be drawn as plain lines. Away from Vienna the scale across a line from Vienna stretches (by 2 % at
// 2,200 km, 15 % at 5,700 km): only lines through Vienna are true.
//
// Nothing is typed twice: the centre, the radius, the frame and the layout rule are read from _atlas.json's
// `projection` block (a named import, so a client script that imports this file does not carry the coast with it),
// and this file's own projection is checked on load against two figures the pipeline wrote there.

import { projection as P } from './_atlas.json';

/** The map's size in its own units (the SVG viewBox of the coast; the relief images cover exactly this). */
export const ATLAS_W: number = P.width;
export const ATLAS_H: number = P.height;
/** Kilometres to a map unit, along any line from Vienna. */
export const KM_PER_UNIT: number = P.km_per_unit;

const RAD = Math.PI / 180;
const R_KM = P.radius_m / 1000;
const SIN0 = Math.sin(P.lat0 * RAD);
const COS0 = Math.cos(P.lat0 * RAD);

/** Longitude and latitude (degrees) to map units: x from the left edge, y down from the top edge. */
export function project(lon: number, lat: number): [number, number] {
  const ph = lat * RAD;
  const dl = (lon - P.lon0) * RAD;
  const cc = SIN0 * Math.sin(ph) + COS0 * Math.cos(ph) * Math.cos(dl);
  const c = Math.acos(Math.max(-1, Math.min(1, cc)));
  const k = c < 1e-12 ? 1 : c / Math.sin(c);
  const east = R_KM * k * Math.cos(ph) * Math.sin(dl);
  const north = R_KM * k * (COS0 * Math.sin(ph) - SIN0 * Math.cos(ph) * Math.cos(dl));
  return [(east - P.frame_km.west) / KM_PER_UNIT, (P.frame_km.north - north) / KM_PER_UNIT];
}

/** Map units back to [longitude, latitude] in degrees. */
export function unproject(x: number, y: number): [number, number] {
  const east = x * KM_PER_UNIT + P.frame_km.west;
  const north = P.frame_km.north - y * KM_PER_UNIT;
  const rho = Math.hypot(east, north);
  if (rho < 1e-9) return [P.lon0, P.lat0];
  const c = rho / R_KM;
  const lat = Math.asin(Math.max(-1, Math.min(1, Math.cos(c) * SIN0 + (north * Math.sin(c) * COS0) / rho)));
  const lon = P.lon0 * RAD + Math.atan2(east * Math.sin(c), rho * COS0 * Math.cos(c) - north * SIN0 * Math.sin(c));
  return [lon / RAD, lat / RAD];
}

/** Vienna on the map. */
export const VIENNA: [number, number] = project(P.lon0, P.lat0);

/** Kilometres from Vienna to a point, in a straight line over the sphere the map is drawn on (its length on the map). */
export function kmFromVienna(lon: number, lat: number): number {
  const [x, y] = project(lon, lat);
  return Math.hypot(x - VIENNA[0], y - VIENNA[1]) * KM_PER_UNIT;
}

// The pipeline's own projection of one point, and its Vienna to Abisko distance, checked against this file's, so
// nothing placed with project() can drift off the coast the pipeline drew.
{
  const [cx, cy] = project(P.check.lon, P.check.lat);
  if (Math.hypot(cx - P.check.xy[0], cy - P.check.xy[1]) > 0.01) throw new Error('_atlas-proj: the projection disagrees with _atlas.json');
  const [lon, lat] = unproject(cx, cy);
  if (Math.abs(lon - P.check.lon) > 1e-6 || Math.abs(lat - P.check.lat) > 1e-6) throw new Error('_atlas-proj: the inverse projection does not return');
  const km = kmFromVienna(P.check_distance.lon, P.check_distance.lat);
  if (Math.abs(km - P.check_distance.km) > 0.5) throw new Error('_atlas-proj: Vienna to Abisko disagrees with _atlas.json');
}

export interface AtlasLayoutOptions {
  /** Height in px, at the top of the window, kept clear of the span (default 0). */
  top?: number;
  /** Height in px, at the bottom of the window, kept clear of the span (default 120: the night bar). */
  bottom?: number;
  /** Where Vienna sits across the window, 0 to 1 (default 0.6). */
  viennaAt?: number;
}

export interface AtlasLayout {
  /** Px to a map unit. */
  scale: number;
  /** The map's top left corner in the window, px (never above zero: the map always covers the window). */
  x: number;
  y: number;
  /** The whole map's size in px. */
  width: number;
  height: number;
  /** Kilometres to a px, along any line from Vienna. */
  kmPerPx: number;
  /**
   * Whether the whole span (250 km north of Abisko to 250 km south of the Draa valley) is between the bands. False
   * where the window is too wide or too short for the map's frame: the map is then enlarged until it covers the
   * window, and the span is centred between the bands.
   */
  spanInside: boolean;
}

const SPAN_TOP = project(P.layout.north.lon, P.layout.north.lat)[1] - P.layout.north.pad_km / KM_PER_UNIT;
const SPAN_BOTTOM = project(P.layout.south.lon, P.layout.south.lat)[1] + P.layout.south.pad_km / KM_PER_UNIT;
const SPAN = SPAN_BOTTOM - SPAN_TOP;

const options = (o: AtlasLayoutOptions) => ({
  top: o.top ?? P.layout.top_px,
  bottom: o.bottom ?? P.layout.bottom_px,
  at: o.viennaAt ?? P.layout.vienna_at,
});

/**
 * Where the map sits in a window (or any box) of viewportW x viewportH px: Vienna at 60 % across; the span from
 * 250 km north of Abisko to 250 km south of the Draa valley filling the height between a top band and a bottom band;
 * and the map's edge never inside the window.
 */
export function atlasLayout(viewportW: number, viewportH: number, opts: AtlasLayoutOptions = {}): AtlasLayout {
  const { top, bottom, at } = options(opts);
  const band = Math.max(1, viewportH - top - bottom);
  const cover = Math.max((at * viewportW) / VIENNA[0], ((1 - at) * viewportW) / (ATLAS_W - VIENNA[0]), viewportH / ATLAS_H);
  const scale = Math.max(band / SPAN, cover);
  const x = at * viewportW - scale * VIENNA[0];
  const wanted = top + band / 2 - scale * (SPAN_TOP + SPAN / 2);
  const y = Math.min(0, Math.max(viewportH - scale * ATLAS_H, wanted));
  return {
    scale,
    x,
    y,
    width: scale * ATLAS_W,
    height: scale * ATLAS_H,
    kmPerPx: KM_PER_UNIT / scale,
    spanInside: scale * SPAN <= band + 1e-6 && Math.abs(y - wanted) < 1e-6,
  };
}

/** A place in the window's px under a layout. */
export function atlasPoint(layout: AtlasLayout, lon: number, lat: number): [number, number] {
  const [x, y] = project(lon, lat);
  return [layout.x + layout.scale * x, layout.y + layout.scale * y];
}

/**
 * The same rule as CSS, so the map is in place with no script: lengths for an absolutely positioned box inside a
 * container with `container-type: size` (the box takes `aspect-ratio: ATLAS_W / ATLAS_H`). atlasLayout() of the
 * container's width and height gives the same px.
 */
export function atlasLayoutCss(opts: AtlasLayoutOptions = {}): { width: string; left: string; top: string; aspectRatio: string } {
  const { top, bottom, at } = options(opts);
  const n = (v: number) => String(Number(v.toFixed(6)));
  const band = `(100cqh - ${top + bottom}px)`;
  const width = `max(${band} * ${n(ATLAS_W / SPAN)}, 100cqw * ${n((at * ATLAS_W) / VIENNA[0])}, 100cqw * ${n(((1 - at) * ATLAS_W) / (ATLAS_W - VIENNA[0]))}, 100cqh * ${n(ATLAS_W / ATLAS_H)})`;
  return {
    width,
    left: `calc(100cqw * ${n(at)} - ${width} * ${n(VIENNA[0] / ATLAS_W)})`,
    top: `clamp(100cqh - ${width} * ${n(ATLAS_H / ATLAS_W)}, ${top}px + ${band} / 2 - ${width} * ${n((SPAN_TOP + SPAN / 2) / ATLAS_W)}, 0px)`,
    aspectRatio: `${n(ATLAS_W)} / ${n(ATLAS_H)}`,
  };
}
