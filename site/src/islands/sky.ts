// The world layer: the sky dome, the light it gives, and the air (the manual, types.ts: LIGHT and ROUND TWO).
//
// THE DOME. A direction map (equirectangular, 512 x 256, north at its centre column) of his photographs' colours
// by bearing and elevation, written by pipeline/island_sky.py (or drawn here from `sky.stops`), is turned into
// scene-linear light once, at mount: each texel is the colour that comes out as the photograph's under the
// island's tone curve and exposure (renderer.ts, sceneFromShown). Over it the physical sky's glow round the sun is
// put back for the island's own sun: the circumsolar factor of the Perez distribution with Preetham's turbidity
// fits, (1 + C e^(D gamma) + E cos^2 gamma) over its value 90 degrees from the sun, to the power `sky.sunGlow`
// (the pipeline takes the same power out of each photograph with that photograph's sun). The sun's disc is
// drawn in the dome (not in the light it gives: the key light is the sun). The dome is the scene's background,
// sampled per pixel by direction, so it turns with the orbit.
//
// Under the horizon the dome is air, not ground (see AIR below): the map's band of his sea or land holds from the
// horizon (a sharp line: the sky and the ground are read from the map apart) and gives way to light, muted air
// that meets one colour at the nadir. His frame's clouds, where the map's JSON names a patch, lie over the sky as
// one bank moved whole on the record's wind (CLOUDS below), each cloud in its own shape. With 'lowered'
// the dome is tilted about the camera's right axis, so its
// horizon is a great circle lying straight across the window (LOWERED below).
//
// THE LIGHT. The environment is the dome itself, drawn into a 256 x 128 target and filtered into the
// environment's mips (PMREM) at mount and again whenever the sun has moved by half a degree; the hemisphere
// fill goes to 0. The sun's colour and strength come from its altitude through the air: the air mass by Kasten
// and Young (1989), Rayleigh extinction (Hansen and Travis's fit) and aerosol extinction from the visibility
// (Koschmieder's 3.912 / V, an Angstrom exponent of 1.3 over a 1.2 km layer); its strength is the ratio of the
// direct sun to the zenith sky's luminance that Preetham's model gives for that sun and turbidity, times the
// dome's own zenith, so sun and sky stay in the photograph's proportion.
//
// THE AIR. On every material that keeps fog on (scene.fogNode): a share exp(-3.912 d / V) of the surface comes
// through (d the path from the slab's near side: the orbit's distance less the slab's half-diagonal is not
// counted, since from the orbit the camera stands far off a diorama; from his vantage d is the whole path), and the rest is the dome's own colour in the view direction (so far ground fades into exactly the
// sky behind it, glow round the sun included); `air.mist`, an exponential layer below its top, over that.
//
// Credits: A. J. Preetham, P. Shirley, B. Smits, "A Practical Analytic Model for Daylight", SIGGRAPH 1999 (the
// Perez coefficients' turbidity fits, the zenith luminance); F. Kasten, A. T. Young, "Revised optical air mass
// tables and approximation formula", Applied Optics 28, 1989; J. E. Hansen, L. D. Travis, Space Science Reviews
// 16, 1974 (Rayleigh optical depth). Written here from the published formulae; no code ported.
import {
  ClampToEdgeWrapping,
  Color,
  DataTexture,
  DataUtils,
  HalfFloatType,
  LinearFilter,
  LinearSRGBColorSpace,
  MeshBasicNodeMaterial,
  PMREMGenerator,
  QuadMesh,
  RGBAFormat,
  RenderTarget,
  RepeatWrapping,
  Vector3,
  type PerspectiveCamera,
  type Scene,
  type WebGPURenderer,
} from 'three/webgpu';
import {
  Fn,
  acos,
  asin,
  atan,
  cameraPosition,
  cos,
  dot,
  exp,
  normalize,
  float,
  fract,
  fwidth,
  length,
  max,
  mix,
  output,
  positionLocal,
  positionWorld,
  pow,
  screenUV,
  sin,
  smoothstep,
  texture,
  uniform,
  uv,
  varying,
  vec2,
  vec3,
  vec4,
} from 'three/tsl';
import { sceneFromShown, shownFromScene } from './renderer';
import type { IslandAir, IslandSky, TslNode } from './types';

const RAD = Math.PI / 180;
const MW = 512;
const MH = 256;
/** The share of the circumsolar factor a map has taken out when its JSON does not say. */
const GLOW_DEFAULT = 0.6;

/** What pipeline/island_sky.py writes beside a map. */
export interface SkyMapMeta {
  glow_removed?: number;
  /** The share of the circumsolar factor the engine puts back, where it differs from what was taken out (a map
   *  that keeps the dawn's warmth to a low band of its own, High places'): `sky.sunGlow` still wins. */
  sun_glow?: number;
  /** The air under the horizon for this map, where it differs from AIR's: how far toward the band's colour, and
   *  its saturation, the elevation (degrees) its haze is read at and the depression its band is read at (High places': his lake's teal-blue through
   *  the haze, not a grey; the haze read over its low warm band, so the air toward the sun is not peach). */
  air_under?: { from_band?: number; sat?: number; haze_at?: number; band_at?: number };
  turbidity?: number;
  visibility_m?: number;
  /** His frame's clouds, cut from its sky: a patch by bearing and elevation (pipeline/island_sky.py). */
  clouds?: {
    map: string;
    bearing: [number, number];
    elevation: [number, number];
    /** 'stacked': an opaque image, the colour over the cloud's share as grey (a PNG's own alpha comes back from
     *  the browser's canvas premultiplied in 8 bits, a faint cloud's colour in rainbow steps); else RGBA */
    layout?: 'stacked';
  } | null;
}

export type Horizon = 'true' | 'lowered';

/**
 * Under the horizon. The map's band (his sea to a sharp horizon, his land through the air) holds from the horizon
 * and gives way to air between `band0` and `band1` (sines of the depression: about 2 and 11.5 degrees). The air:
 * the horizon's haze in that bearing mixed `fromBand` toward the band's colour 2 degrees down, its saturation
 * `sat` of that; its bearing's share eases out as cos(elevation)^1.5, so every bearing meets one colour at the
 * nadir (their mean) and no fan or pinch shows there; `dark` of depth gained toward the nadir.
 */
const AIR = { band0: 0.035, band1: 0.2, fromBand: 0.35, sat: 0.6, dark: 0.16 };
/**
 * The lowered horizon: a great circle, tilted about the camera's right axis, so it lies straight across the
 * window. Its height: `above` of the way from the window's centre to its top edge while the orbit looks down by
 * up to `climbFrom` degrees; from there it climbs out of the window as fast as the camera tips, so looking down
 * shows only air; at eye level it is the true horizon (the tilt eases to 0 over `knee` degrees).
 */
const LOWERED = { above: 0.62, climbFrom: 50, knee: 4 };
/** Cumulus base over the coast (metres): with the wind, how fast the clouds cross the sky. */
const CLOUD_BASE = 1000;
/** The clouds drift from his frame's arrangement for half this either way (s), then fade and begin again there. */
const CLOUD_LOOP = 1200;
/**
 * His clouds are a picture of bodies standing over the horizon, not a painting on the plane of their base: laid on
 * that plane, a cloud a degree high at 3 degrees is 12 km deep, and any drift shears it into a smear. So the patch
 * moves whole, as one bank on its base at the distance `foot` of its height up is seen at: the wind's crossing
 * part turns its bearing, its approach scales it about its foot on the horizon (nearer, larger and higher, never
 * by more than `scale` either way), and every cloud keeps its aspect at every bearing and elevation.
 */
const CLOUDS = { foot: 0.35, scale: 1.6 };

// ---------------------------------------------------------------------------------------------------------------
// the physical sky's numbers

/** Turbidity as Preetham's paper defines it, (molecules + haze) / molecules in optical depth at 550 nm. */
export function turbidityFor(visibility: number): number {
  // held at 2 or more: the paper's fits are for turbidities from 2 (very clear) upward
  return Math.max(2, 1 + aerosolDepth(visibility) / rayleighDepth(0.55));
}
/** Aerosol optical depth at 550 nm from the meteorological range (Koschmieder), over a 1.2 km layer. */
function aerosolDepth(visibility: number): number {
  return Math.max(0, (3.912 / (visibility / 1000) - 0.01162) * 1.2);
}
/** Rayleigh optical depth of the whole atmosphere at sea level, wavelength in micrometres (Hansen and Travis 1974). */
function rayleighDepth(l: number): number {
  return 0.008569 * Math.pow(l, -4) * (1 + 0.0113 * Math.pow(l, -2) + 0.00013 * Math.pow(l, -4));
}
/** Kasten and Young (1989): the relative optical air mass at an altitude in degrees. */
function airMass(altitude: number): number {
  const z = 90 - Math.max(-1, altitude);
  return 1 / (Math.cos(z * RAD) + 0.50572 * Math.pow(96.07995 - z, -1.6364));
}
/** Preetham's luminance coefficients A..E for a turbidity. */
function perezY(T: number): number[] {
  return [0.1787 * T - 1.463, -0.3554 * T + 0.4275, -0.0227 * T + 5.3251, 0.1206 * T - 2.5771, -0.067 * T + 0.3703];
}
/** Preetham's zenith luminance, kcd/m^2, for a sun at an altitude (degrees) and a turbidity. */
function zenithLuminance(altitude: number, T: number): number {
  const ts = (90 - altitude) * RAD;
  const chi = (4 / 9 - T / 120) * (Math.PI - 2 * ts);
  return (4.0453 * T - 4.971) * Math.tan(chi) - 0.2155 * T + 2.4192;
}

/**
 * The sun through the air: its colour (linear, green 1) and its strength in the scene's units, given the dome's
 * zenith luminance there. Below the horizon, nothing.
 */
export function sunThroughAir(altitude: number, visibility: number, zenithScene: number): { colour: [number, number, number]; intensity: number } {
  if (altitude <= 0) return { colour: [1, 0.6, 0.4], intensity: 0 };
  const m = airMass(altitude);
  const ta = aerosolDepth(visibility);
  const T = Math.max(2, 1 + ta / rayleighDepth(0.55));
  const t = (l: number): number => Math.exp(-m * (rayleighDepth(l) + ta * Math.pow(l / 0.55, -1.3)));
  const g = t(0.55);
  const colour: [number, number, number] = [t(0.61) / g, 1, t(0.465) / g];
  // direct normal illuminance (lx; ozone and water vapour as a flat 0.02) over the zenith sky's luminance (cd/m^2)
  const direct = 128000 * Math.exp(-m * (rayleighDepth(0.55) + ta + 0.02));
  const ratio = direct / (Math.max(0.5, zenithLuminance(Math.min(altitude, 89), T)) * 1000);
  return { colour, intensity: ratio * zenithScene };
}

// ---------------------------------------------------------------------------------------------------------------
// the map

type SkyMap = { data: Uint8ClampedArray; w: number; h: number };
/** Maps asked for before makeSky needs them (prefetchSkyMap), each taken once. */
const early = new Map<string, Promise<SkyMap>>();
/** Begin fetching and decoding a sky map (and its cloud patch's, given) now: the engine, at the mount's start. */
export function prefetchSkyMap(url: string): void {
  if (!early.has(url)) {
    const p = readMap(url);
    p.catch(() => undefined);
    early.set(url, p);
  }
}
function loadMap(url: string): Promise<SkyMap> {
  const p = early.get(url);
  if (p) {
    early.delete(url);
    return p;
  }
  return readMap(url);
}

/** sRGB bytes (rows from the zenith down, north at the centre column) from a PNG. */
async function readMap(url: string): Promise<SkyMap> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`island sky: ${url}: ${res.status}`);
  const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = new OffscreenCanvas(bmp.width, bmp.height);
  const g = c.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('island sky: no 2d context to read the map');
  g.drawImage(bmp, 0, 0);
  const img = g.getImageData(0, 0, bmp.width, bmp.height);
  bmp.close();
  return { data: img.data, w: img.width, h: img.height };
}

/** The map drawn from colour bands by bearing (`sky.stops`, or a night's two colours), sRGB bytes. */
function mapFromStops(stops: NonNullable<IslandSky['stops']>): { data: Uint8ClampedArray; w: number; h: number } {
  const sorted = stops.slice().sort((a, b) => a.bearing - b.bearing);
  const lin = (c: Color): number[] => [c.r, c.g, c.b];
  const S = sorted.map((s) => ({
    b: ((s.bearing % 360) + 360) % 360,
    z: lin(new Color(s.zenith)),
    h: lin(new Color(s.horizon)),
    u: lin(new Color(s.below)),
    n: lin(new Color(s.nadir)),
  }));
  const data = new Uint8ClampedArray(MW * MH * 4);
  const enc = (c: number): number => 255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055);
  for (let i = 0; i < MW; i++) {
    const bearing = (((i + 0.5) / MW - 0.5) * 360 + 360) % 360;
    // the two stops either side, round the compass
    let lo = S.length - 1;
    for (let k = 0; k < S.length; k++) if (S[k].b <= bearing) lo = k;
    const hi = (lo + 1) % S.length;
    const span = ((S[hi].b - S[lo].b + 360) % 360) || 360;
    const t = S.length === 1 ? 0 : ((bearing - S[lo].b + 360) % 360) / span;
    const at = (key: 'z' | 'h' | 'u' | 'n'): number[] => S[lo][key].map((v, c) => v * (1 - t) + S[hi][key][c] * t);
    const z = at('z');
    const h = at('h');
    const u = at('u');
    const n = at('n');
    for (let j = 0; j < MH; j++) {
      const el = (0.5 - (j + 0.5) / MH) * Math.PI;
      const s = Math.sin(el);
      const q = (j * MW + i) * 4;
      for (let c = 0; c < 3; c++) {
        const v = s >= 0 ? h[c] + (z[c] - h[c]) * Math.pow(s, 0.5) : u[c] + (n[c] - u[c]) * Math.pow(-s, 0.7);
        data[q + c] = enc(Math.min(1, Math.max(0, v)));
      }
      data[q + 3] = 255;
    }
  }
  return { data, w: MW, h: MH };
}

// ---------------------------------------------------------------------------------------------------------------

export interface WorldSkyOptions {
  sky: IslandSky;
  air: IslandAir;
  meta: SkyMapMeta;
  horizon: Horizon;
  /** The compass bearing the world's -z faces. */
  upBearing: number;
  /** The exposure and curve the map's colours are fixed for (the island's own). */
  exposure: number;
  /** Night: the dome and the haze only, no glow, no disc, the light left to the island. */
  night?: boolean;
  /** The island's own word for what its ground gives back (`light.sky.ground` times its intensity, linear): the
   *  environment's lower half eases to it, since a far map cannot know the sand at a cliff's foot. */
  bounce?: [number, number, number] | null;
  /** The camera the background is drawn for (the lowered horizon's tilt follows it). */
  camera?: PerspectiveCamera | null;
  /** The record's wind (`water.wind` or `water.look.wind`): the clouds drift on it. */
  wind?: { speed: number; from: number } | null;
}

export interface WorldSky {
  /** The dome as the scene's background (with the sun's disc and the page's veil). */
  background: TslNode;
  /** The air on every material that keeps fog on. */
  fog: TslNode;
  /** ctx.sky.at: the dome's colour in a world direction (vec3, scene-linear, no disc). */
  at: (direction: TslNode) => TslNode;
  /** ctx.sky.haze: vec4(rgb added, a transmitted) for a world position. */
  haze: (position: TslNode) => TslNode;
  /** The dome's scene-linear colour in a world direction, on the CPU (the same sums as the nodes). */
  colourAt: (d: readonly number[]) => [number, number, number];
  /** The dome as the screen shows it at the exposure in force, sRGB 0..255, times `scale` in light first. */
  shown: (d: readonly number[], scale?: number, exposure?: number) => [number, number, number];
  /** The sun's colour and strength for its altitude through this air. */
  sunLight: (altitude: number) => { colour: [number, number, number]; intensity: number };
  /** Give the scene the dome as its environment (at mount, and when the sun has moved). */
  environment: (scene: Scene, renderer: WebGPURenderer) => void;
  /** Per drawn frame: the sun's direction (world, toward the light), the page's veil, the island's time (s, the
   *  clouds' drift). True when the environment was redrawn. */
  update: (sun: Vector3, veil: { amount: number; bottom: number }, hazeStart: number, scene: Scene, renderer: WebGPURenderer, t?: number) => boolean;
  /** Draw the dome's horizon (and the dome with it) this far under the level, radians: the sea horizon's dip for an
   *  eye above the sea (the engine sets it on a cut's last part, engine.ts; 0 elsewhere). The light is untouched. */
  dip: (radians: number) => void;
  dispose: () => void;
}

/** The sky for an island. `mapUrl` or `sky.stops` gives the colours; `sun` its direction at mount (world). */
export async function makeSky(o: WorldSkyOptions, mapUrl: string | null, sun: Vector3): Promise<WorldSky> {
  const cloudMeta = mapUrl && o.meta.clouds && !o.night ? o.meta.clouds : null;
  const [src, cloudSrc] = await Promise.all([
    mapUrl ? loadMap(mapUrl) : Promise.resolve(mapFromStops(o.sky.stops ?? [])),
    cloudMeta ? loadMap(mapUrl!.replace(/[^/]*$/, cloudMeta.map)).catch(() => null) : Promise.resolve(null),
  ]);
  const visibility = Math.max(100, o.air.visibility);
  const T = o.meta.turbidity ?? turbidityFor(visibility);
  const glowPower = o.night ? 0 : (o.sky.sunGlow ?? o.meta.sun_glow ?? o.meta.glow_removed ?? GLOW_DEFAULT);
  const lowered = o.horizon === 'lowered';
  const airK = { fromBand: o.meta.air_under?.from_band ?? AIR.fromBand, sat: o.meta.air_under?.sat ?? AIR.sat };

  // ---- the map in light: each texel what comes out as the photograph's colour (rows from the nadir up)
  const base = new Float32Array(MW * MH * 3);
  const half = new Uint16Array(MW * MH * 4);
  const rgb = [0, 0, 0];
  for (let j = 0; j < MH; j++) {
    const sy = Math.min(src.h - 1, Math.floor(((MH - 1 - j + 0.5) / MH) * src.h));
    for (let i = 0; i < MW; i++) {
      const sx = Math.min(src.w - 1, Math.floor(((i + 0.5) / MW) * src.w));
      const p = (sy * src.w + sx) * 4;
      rgb[0] = src.data[p];
      rgb[1] = src.data[p + 1];
      rgb[2] = src.data[p + 2];
      const L = sceneFromShown(rgb, o.exposure);
      const q = j * MW + i;
      base[q * 3] = L[0];
      base[q * 3 + 1] = L[1];
      base[q * 3 + 2] = L[2];
      half[q * 4] = DataUtils.toHalfFloat(L[0]);
      half[q * 4 + 1] = DataUtils.toHalfFloat(L[1]);
      half[q * 4 + 2] = DataUtils.toHalfFloat(L[2]);
      half[q * 4 + 3] = DataUtils.toHalfFloat(1);
    }
  }
  const map = new DataTexture(half, MW, MH, RGBAFormat, HalfFloatType);
  map.name = 'island sky map';
  map.colorSpace = LinearSRGBColorSpace;
  map.wrapS = RepeatWrapping;
  map.wrapT = ClampToEdgeWrapping;
  map.minFilter = LinearFilter;
  map.magFilter = LinearFilter;
  map.generateMipmaps = false;
  map.needsUpdate = true;

  // ---- his frame's clouds in light (rows from the horizon up), and their place
  let clouds: DataTexture | null = null;
  let cloudBase: Float32Array | null = null;
  const stacked = cloudMeta?.layout === 'stacked';
  const cw = cloudSrc?.w ?? 1;
  const ch = (cloudSrc?.h ?? 1) / (stacked ? 2 : 1);
  if (cloudSrc && cloudMeta) {
    cloudBase = new Float32Array(cw * ch * 4);
    const ch16 = new Uint16Array(cw * ch * 4);
    for (let j = 0; j < ch; j++) {
      for (let i = 0; i < cw; i++) {
        const p = ((ch - 1 - j) * cw + i) * 4;
        const q = (j * cw + i) * 4;
        const a = stacked ? cloudSrc.data[p + ch * cw * 4] / 255 : cloudSrc.data[p + 3] / 255;
        const L = a > 0 ? sceneFromShown([cloudSrc.data[p], cloudSrc.data[p + 1], cloudSrc.data[p + 2]], o.exposure) : [0, 0, 0];
        for (let c = 0; c < 3; c++) {
          cloudBase[q + c] = L[c];
          ch16[q + c] = DataUtils.toHalfFloat(L[c]);
        }
        cloudBase[q + 3] = a;
        ch16[q + 3] = DataUtils.toHalfFloat(a);
      }
    }
    clouds = new DataTexture(ch16, cw, ch, RGBAFormat, HalfFloatType);
    clouds.name = 'island sky clouds';
    clouds.colorSpace = LinearSRGBColorSpace;
    clouds.wrapS = ClampToEdgeWrapping;
    clouds.wrapT = ClampToEdgeWrapping;
    clouds.minFilter = LinearFilter;
    clouds.magFilter = LinearFilter;
    clouds.generateMipmaps = false;
    clouds.needsUpdate = true;
  }
  const cb0 = cloudMeta?.bearing[0] ?? 0;
  const cbSpan = (cloudMeta?.bearing[1] ?? 1) - cb0;
  const ceTopDeg = cloudMeta?.elevation[1] ?? 1;
  const cbMid = cb0 + cbSpan / 2;
  // the patch's clouds stand on their base at the distance its lower third is seen at (CLOUDS.foot of its height)
  const cloudR = 1 / Math.tan(Math.max(0.5, ceTopDeg * CLOUDS.foot) * RAD);

  // ---- the glow's numbers
  const [, , Cy, Dy, Ey] = perezY(T);
  const G90 = 1 + Cy * Math.exp((Dy * Math.PI) / 2);

  const uSun = uniform(sun.clone().normalize());
  const uUp = uniform(o.upBearing * RAD);
  const uGlow = uniform(glowPower);
  const uDisc = uniform(new Vector3());
  const uBounce = uniform(new Vector3(...(o.bounce ?? [0, 0, 0])));
  const uBounceOn = uniform(o.bounce ? 1 : 0);
  const uVeil = uniform(0);
  const uVeilBottom = uniform(0.2);
  const uBeta = uniform(3.912 / visibility);
  /** the lowered horizon's tilt: the camera's right axis (world) and the angle (radians) */
  const uTiltAxis = uniform(new Vector3(1, 0, 0));
  const uTilt = uniform(0);
  /** the sine of the horizon's dip under the level (WorldSky.dip): the dome is drawn that much lower */
  const uDip = uniform(0);
  /** the clouds' patch moved whole: the bearing its middle stands at now (degrees) and its scale by nearness */
  const uCloudAt = uniform(cbMid);
  const uCloudScale = uniform(1);
  const uCloudFade = uniform(1);
  /** the air at the nadir: every bearing's air, averaged (set below from the CPU twin) */
  const uNadir = uniform(new Vector3());
  /** Metres of the view's path that are not air: the orbit's distance less the slab's half-diagonal (see haze). */
  const uHazeStart = uniform(0);
  const mist = o.air.mist;
  const uMistTop = uniform(mist?.top ?? -1e9);
  const uMistDensity = uniform(mist?.density ?? 0);
  const mistColour = mist?.colour !== undefined ? new Color(mist.colour) : null;
  const uMistColour = uniform(mistColour ? new Vector3(mistColour.r, mistColour.g, mistColour.b) : new Vector3());
  const uMistOwn = uniform(mistColour ? 1 : 0);
  const PI = Math.PI;
  const lumW = vec3(0.2126, 0.7152, 0.0722);
  /** the map's rows either side of the horizon: the sky and the ground are read apart, so the horizon is a line */
  const vSkyMin = 0.5 + 0.5 / MH;
  const vGroundMax = 0.5 - 0.5 / MH;
  const vHaze = 0.5 + (o.meta.air_under?.haze_at ?? 2) / 180;
  const vBand = 0.5 - (o.meta.air_under?.band_at ?? 2) / 180;

  /**
   * The dome in a world direction; `disc`: with the sun's disc; `light`: under the horizon the photographs' own
   * ground (sea, sand, land: the bounce the island is lit by), not the air the eye is shown, and never tilted;
   * `cloud`: his frame's clouds over the sky, and the horizon drawn a pixel wide (by the screen's derivatives:
   * the background only, never a vertex stage). Returns vec3, linear.
   */
  const dome = (dirIn: TslNode, disc: boolean, light = false, cloud = false): TslNode => {
    const d0 = (dirIn as ReturnType<typeof vec3>).normalize();
    // the lowered horizon: the direction turned up about the camera's right axis (Rodrigues), so the dome's
    // horizon is a great circle lying straight across the window
    let d = d0;
    if (lowered && !light) {
      const k = uTiltAxis;
      const ct = cos(uTilt);
      const st = sin(uTilt);
      d = d0.mul(ct).add(k.cross(d0).mul(st)).add(k.mul(k.dot(d0).mul(float(1).sub(ct)))).normalize();
    }
    const a0 = atan(d.x, d.z.negate()); // from the world's -z, clockwise seen from above
    // the horizon's dip for the eye's height (WorldSky.dip; the light's lookups keep the level horizon)
    const s = (light ? d.y : d.y.add(uDip)).clamp(-1, 1);
    const el = asin(s);
    const u = fract(a0.add(uUp).div(2 * PI).add(0.5));
    const v = el.div(PI).add(0.5);
    const skyC = texture(map, vec2(u, v.max(vSkyMin))).rgb;
    const groundC = texture(map, vec2(u, v.min(vGroundMax))).rgb;
    // the horizon a line about a pixel wide (the background is not multisampled)
    const hw = cloud ? fwidth(s).max(0.0002) : float(light ? 0.004 : 0.0015);
    const above = smoothstep(hw.negate(), hw, s);
    // the glow round the sun, from the true direction (the sun stays where it lights from); under the horizon
    // the air's forward scatter only, weaker, and gone toward the nadir
    const cg = dot(d0, uSun).clamp(-1, 1);
    const gamma = acos(cg);
    const G = float(1).add(exp(gamma.mul(Dy)).mul(Cy)).add(cg.mul(cg).mul(Ey)).div(G90);
    const depth = s.negate().clamp(0, 1);
    const glow = pow(max(G, 0.0001), uGlow.mul(mix(float(0.3).mul(float(1).sub(depth)), 1, above)));
    let below: TslNode;
    if (light) {
      below = mix(groundC, uBounce, uBounceOn.mul(smoothstep(0, 0.3, depth)));
    } else {
      // the air: the haze over the horizon in this bearing toward the band's colour, muted; its bearing's share
      // easing out toward the nadir, where every bearing meets their mean
      const haze = texture(map, vec2(u, vHaze)).rgb;
      const band = texture(map, vec2(u, vBand)).rgb;
      const tint = mix(haze, band, airK.fromBand);
      const airB = mix(vec3(dot(tint, lumW)), tint, airK.sat);
      const w = pow(float(1).sub(depth.mul(depth)).max(0), 0.75);
      const air = mix(uNadir, airB, w).mul(float(1).sub(smoothstep(0, 1, depth).mul(AIR.dark)));
      below = mix(groundC, air, smoothstep(AIR.band0, AIR.band1, depth));
    }
    let c = mix(below, skyC, above).mul(glow);
    if (cloud && clouds) {
      // his clouds as he saw them, moved whole: the patch's bearings and elevations shifted by the drift's bearing
      // and scaled about its foot on the horizon by its nearness (CLOUDS below), so every cloud keeps its own shape
      const bs = atan(d.x, d.z.negate()).add(uUp).mul(180 / PI);
      const db = fract(bs.sub(uCloudAt).add(540).div(360)).mul(360).sub(180);
      const du = db.div(uCloudScale).add(cbMid - cb0);
      const cu = du.div(cbSpan);
      const cv = el.mul(180 / PI).div(uCloudScale).div(ceTopDeg);
      const inside = smoothstep(0, 0.002, cu).mul(smoothstep(1, 0.998, cu)).mul(smoothstep(0, 0.004, cv)).mul(smoothstep(1, 0.996, cv));
      const cc = texture(clouds, vec2(cu.clamp(0, 1), cv.clamp(0, 1)));
      c = mix(c, cc.rgb, cc.a.mul(inside).mul(above).mul(uCloudFade).mul(smoothstep(0.0, 0.01, s)));
    }
    if (disc) {
      // the disc: 0.27 degrees in radius, its edge a hundredth of a degree soft
      const inDisc = smoothstep(Math.cos(0.285 * RAD), Math.cos(0.265 * RAD), cg).mul(above);
      c = c.add(uDisc.mul(inDisc));
    }
    return c;
  };


  // ---- the CPU twin (the page's words, the plinth, the sun's strength): the same sums as the nodes
  const sample = (u: number, v: number, out: number[]): number[] => {
    const x = (((u * MW - 0.5) % MW) + MW) % MW;
    const y = Math.min(MH - 1, Math.max(0, v * MH - 0.5));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = (x0 + 1) % MW;
    const y1 = Math.min(MH - 1, y0 + 1);
    const fx = x - x0;
    const fy = y - y0;
    for (let c = 0; c < 3; c++) {
      const a = base[(y0 * MW + x0) * 3 + c] * (1 - fx) + base[(y0 * MW + x1) * 3 + c] * fx;
      const b = base[(y1 * MW + x0) * 3 + c] * (1 - fx) + base[(y1 * MW + x1) * 3 + c] * fx;
      out[c] = a * (1 - fy) + b * fy;
    }
    return out;
  };
  const sampleCloud = (u: number, v: number, out: number[]): number[] => {
    const x = Math.min(cw - 1, Math.max(0, u * cw - 0.5));
    const y = Math.min(ch - 1, Math.max(0, v * ch - 0.5));
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(cw - 1, x0 + 1);
    const y1 = Math.min(ch - 1, y0 + 1);
    const fx = x - x0;
    const fy = y - y0;
    for (let c = 0; c < 4; c++) {
      const a = cloudBase![(y0 * cw + x0) * 4 + c] * (1 - fx) + cloudBase![(y0 * cw + x1) * 4 + c] * fx;
      const b = cloudBase![(y1 * cw + x0) * 4 + c] * (1 - fx) + cloudBase![(y1 * cw + x1) * 4 + c] * fx;
      out[c] = a * (1 - fy) + b * fy;
    }
    return out;
  };
  const smooth = (e0: number, e1: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  /** The lowered horizon's tilt for a camera: [axis x, y, z, angle]. */
  const tiltFor = (cam: PerspectiveCamera | null | undefined): [number, number, number, number] => {
    if (!lowered || !cam) return [1, 0, 0, 0];
    cam.updateMatrixWorld();
    const m = cam.matrixWorld.elements;
    const fy = -m[9] / (Math.hypot(m[8], m[9], m[10]) || 1);
    const down = Math.asin(Math.min(1, Math.max(-1, -fy))) / RAD; // degrees the view looks below level
    const h0 = Math.atan(Math.tan((cam.fov * RAD) / 2) * LOWERED.above) / RAD;
    const h = h0 + Math.max(0, down - LOWERED.climbFrom);
    const x = down - h;
    const k = LOWERED.knee;
    const angle = (0.5 * (x + Math.sqrt(x * x + k * k)) - 0.5 * k) * RAD;
    const n = Math.hypot(m[0], m[1], m[2]) || 1;
    return [m[0] / n, m[1] / n, m[2] / n, Math.max(0, angle)];
  };
  const tA = [0, 0, 0];
  const tS = [0, 0, 0];
  const tG = [0, 0, 0];
  const tH = [0, 0, 0];
  const tB = [0, 0, 0];
  const tC = [0, 0, 0, 0];
  const nadirC = [0, 0, 0];
  let tiltNow: [number, number, number, number] = [1, 0, 0, 0];
  const colourAt = (dirIn: readonly number[], tilt: [number, number, number, number] = tiltNow, withClouds = false): [number, number, number] => {
    const n = Math.hypot(dirIn[0], dirIn[1], dirIn[2]) || 1;
    const d0 = [dirIn[0] / n, dirIn[1] / n, dirIn[2] / n];
    let d = d0;
    if (tilt[3] !== 0) {
      const [kx, ky, kz, a] = tilt;
      const ct = Math.cos(a);
      const st = Math.sin(a);
      const kd = kx * d0[0] + ky * d0[1] + kz * d0[2];
      const cx = ky * d0[2] - kz * d0[1];
      const cy = kz * d0[0] - kx * d0[2];
      const cz = kx * d0[1] - ky * d0[0];
      d = [d0[0] * ct + cx * st + kx * kd * (1 - ct), d0[1] * ct + cy * st + ky * kd * (1 - ct), d0[2] * ct + cz * st + kz * kd * (1 - ct)];
      const m = Math.hypot(d[0], d[1], d[2]) || 1;
      d = [d[0] / m, d[1] / m, d[2] / m];
    }
    const a0 = Math.atan2(d[0], -d[2]);
    const s = Math.min(1, Math.max(-1, d[1]));
    const el = Math.asin(s);
    const u = ((((a0 + (uUp.value as number)) / (2 * Math.PI) + 0.5) % 1) + 1) % 1;
    const v = el / Math.PI + 0.5;
    sample(u, Math.max(v, vSkyMin), tS);
    sample(u, Math.min(v, vGroundMax), tG);
    sample(u, vHaze, tH);
    sample(u, vBand, tB);
    const sv = uSun.value as Vector3;
    const cg = Math.min(1, Math.max(-1, d0[0] * sv.x + d0[1] * sv.y + d0[2] * sv.z));
    const G = (1 + Cy * Math.exp(Dy * Math.acos(cg)) + Ey * cg * cg) / G90;
    const above = s > 0 ? 1 : s < 0 ? 0 : 0.5;
    const depth = Math.min(1, Math.max(0, -s));
    const glow = Math.pow(Math.max(G, 0.0001), (uGlow.value as number) * (0.3 * (1 - depth) * (1 - above) + above));
    const tint = [0, 1, 2].map((c) => tH[c] + (tB[c] - tH[c]) * airK.fromBand);
    const grey = tint[0] * 0.2126 + tint[1] * 0.7152 + tint[2] * 0.0722;
    const w = Math.pow(Math.max(0, 1 - depth * depth), 0.75);
    const dark = 1 - AIR.dark * smooth(0, 1, depth);
    const toAir = smooth(AIR.band0, AIR.band1, depth);
    const out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const airB = grey + (tint[c] - grey) * airK.sat;
      const air = (nadirC[c] + (airB - nadirC[c]) * w) * dark;
      const below = tG[c] + (air - tG[c]) * toAir;
      tA[c] = (below + (tS[c] - below) * above) * glow;
      out[c] = tA[c];
    }
    if (withClouds && cloudBase && s > 0.004) {
      // the same as the nodes: the patch moved whole (its bearing shifted, scaled about its foot)
      const k = uCloudScale.value as number;
      const bs = (a0 + (uUp.value as number)) / RAD;
      const db = ((((bs - (uCloudAt.value as number) + 540) / 360) % 1) + 1) % 1 * 360 - 180;
      const cu = (db / k + cbMid - cb0) / cbSpan;
      const cv = el / RAD / k / ceTopDeg;
      if (cu >= 0 && cu <= 1 && cv >= 0 && cv <= 1) {
        sampleCloud(cu, cv, tC);
        const a = tC[3] * (uCloudFade.value as number) * smooth(0, 0.01, s);
        for (let c = 0; c < 3; c++) out[c] = out[c] + (tC[c] - out[c]) * a;
      }
    }
    return out;
  };
  // the air at the nadir: every bearing's air at the horizon's foot, averaged (the twin with w = 1, no darkening)
  {
    const acc = [0, 0, 0];
    const N = 64;
    for (let k = 0; k < N; k++) {
      const u = (k + 0.5) / N;
      sample(u, vHaze, tH);
      sample(u, vBand, tB);
      const tint = [0, 1, 2].map((c) => tH[c] + (tB[c] - tH[c]) * airK.fromBand);
      const grey = tint[0] * 0.2126 + tint[1] * 0.7152 + tint[2] * 0.0722;
      for (let c = 0; c < 3; c++) acc[c] += (grey + (tint[c] - grey) * airK.sat) / N;
    }
    nadirC[0] = acc[0];
    nadirC[1] = acc[1];
    nadirC[2] = acc[2];
    (uNadir.value as Vector3).set(acc[0], acc[1], acc[2]);
  }
  let exposureNow = o.exposure;
  const shown = (d: readonly number[], scale = 1, exposure = exposureNow): [number, number, number] => {
    // for the page's words: the camera as it stands now (the words' check turns the orbit itself), with clouds
    const c = colourAt(d, tiltFor(o.camera), true);
    return shownFromScene([c[0] * scale, c[1] * scale, c[2] * scale], exposure);
  };
  const zenithLum = (): number => {
    const c = colourAt([0, 1, 0], [1, 0, 0, 0]);
    return c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
  };
  const sunLight = (altitude: number): { colour: [number, number, number]; intensity: number } => sunThroughAir(altitude, visibility, zenithLum());

  // ---- the air
  const haze = (position: TslNode, perVertex = false): TslNode => {
    const p = position as ReturnType<typeof vec3>;
    const v = p.sub(cameraPosition);
    const dist = length(v);
    const dir = v.div(max(dist, 1e-4));
    // the colour behind: per pixel for an island's own call; for the scene's fog, per vertex (it changes slowly
    // across a triangle, and per pixel it cost about 2.5 ms a frame at 4000 x 2400)
    // The air between the slab's near side and the point: from the orbit the camera stands kilometres off a
    // diorama, and that distance is not air he would have looked through; from his vantage (or close in) the
    // start is 0 and the haze is the whole path's.
    const tAir = exp(max(dist.sub(uHazeStart), 0).mul(uBeta).negate());
    const behind = perVertex ? varying(dome(normalize(positionWorld.sub(cameraPosition)), false)) : dome(dir, false);
    const rgb = behind.mul(float(1).sub(tAir));
    if (!mist) return vec4(rgb, tAir);
    // the mist: the share of the path below its top, at its density
    const y0 = cameraPosition.y;
    const y1 = p.y;
    const lo = y0.min(y1);
    const hi = y0.max(y1);
    const inside = uMistTop.sub(lo).div(max(hi.sub(lo), 0.001)).clamp(0, 1);
    const tMist = exp(dist.mul(inside).mul(uMistDensity).negate());
    const mistC = mix(dome(vec3(dir.x, 0.02, dir.z), false), uMistColour, uMistOwn);
    return vec4(rgb.mul(tMist).add(mistC.mul(float(1).sub(tMist))), tAir.mul(tMist));
  };
  const fog = Fn(() => {
    const h = haze(positionWorld, true);
    return vec4(output.rgb.mul(h.a).add(h.rgb), output.a);
  })();

  // ---- the background: the dome with its clouds and disc, the page's veil darkening the sky toward the top edge
  const veil = float(1).sub(uVeil.mul(float(1).sub(smoothstep(uVeilBottom.mul(0.3), uVeilBottom, screenUV.y))));
  const background = dome(positionLocal, !o.night, false, true).mul(veil);

  // ---- the environment: the dome drawn into a small target and filtered
  let envTarget: RenderTarget | null = null;
  let pmrem: RenderTarget | null = null;
  let generator: PMREMGenerator | null = null;
  let quad: QuadMesh | null = null;
  const placed = new Vector3(0, -2, 0);
  const environment = (scene: Scene, renderer: WebGPURenderer): void => {
    if (o.night) return;
    if (!envTarget) {
      envTarget = new RenderTarget(256, 128, { type: HalfFloatType, depthBuffer: false });
      envTarget.texture.name = 'island sky environment';
      envTarget.texture.colorSpace = LinearSRGBColorSpace;
      envTarget.texture.minFilter = LinearFilter;
      envTarget.texture.magFilter = LinearFilter;
      envTarget.texture.generateMipmaps = false;
      const m = new MeshBasicNodeMaterial();
      m.name = 'island sky environment';
      // three's equirectangular layout: u = atan(z, x) / 2 pi + 0.5, v = asin(y) / pi + 0.5
      const q = uv();
      const lon = q.x.sub(0.5).mul(2 * PI);
      const lat = q.y.sub(0.5).mul(PI);
      m.colorNode = dome(vec3(cos(lon).mul(cos(lat)), sin(lat), sin(lon).mul(cos(lat))), false, true);
      m.fog = false;
      m.depthTest = false;
      m.depthWrite = false;
      quad = new QuadMesh(m);
      generator = new PMREMGenerator(renderer);
    }
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(envTarget);
    quad!.render(renderer);
    renderer.setRenderTarget(before);
    pmrem = generator!.fromEquirectangular(envTarget.texture, pmrem) as unknown as RenderTarget;
    scene.environment = pmrem.texture;
    placed.copy(uSun.value as Vector3);
  };

  const sunDisc = (): void => {
    if (o.night) return;
    const sv = uSun.value as Vector3;
    const alt = Math.asin(Math.min(1, Math.max(-1, sv.y))) / RAD;
    const s = sunLight(alt);
    // a disc 0.27 degrees in radius gives the sun's irradiance at about 1.4e4 times the radiance: shown as white
    const k = Math.min(60, s.intensity / (Math.PI * Math.pow(0.27 * RAD, 2)) / 1e3);
    uDisc.value.set(s.colour[0] * k, s.colour[1] * k, s.colour[2] * k);
  };
  sunDisc();

  // the wind, toward where it blows, in the world's x and z (the world's -z faces upBearing)
  const toward = o.wind && o.wind.speed > 0 ? ((o.wind.from + 180 - o.upBearing) * RAD) : null;
  const windX = toward === null ? 0 : Math.sin(toward) * o.wind!.speed;
  const windZ = toward === null ? 0 : -Math.cos(toward) * o.wind!.speed;

  let lastEnv = -Infinity;
  const update = (sunDir: Vector3, v: { amount: number; bottom: number }, hazeStart: number, scene: Scene, renderer: WebGPURenderer, t = 0): boolean => {
    exposureNow = renderer.toneMappingExposure;
    uHazeStart.value = Math.max(0, hazeStart);
    uVeil.value = v.amount;
    uVeilBottom.value = Math.max(0.01, v.bottom);
    if (lowered) {
      tiltNow = tiltFor(o.camera);
      (uTiltAxis.value as Vector3).set(tiltNow[0], tiltNow[1], tiltNow[2]);
      uTilt.value = tiltNow[3];
    }
    if (clouds) {
      // from his frame's arrangement, half a loop either way, fading out and back in at the turn
      const tc = (((t + CLOUD_LOOP / 2) % CLOUD_LOOP) + CLOUD_LOOP) % CLOUD_LOOP;
      const lived = tc - CLOUD_LOOP / 2;
      // the bank's middle on the plane of its base (world x, z, in base heights), carried by the wind
      const b = (cbMid - o.upBearing) * RAD;
      const px = Math.sin(b) * cloudR + (windX * lived) / CLOUD_BASE;
      const pz = -Math.cos(b) * cloudR + (windZ * lived) / CLOUD_BASE;
      uCloudAt.value = Math.atan2(px, -pz) / RAD + o.upBearing;
      uCloudScale.value = Math.min(CLOUDS.scale, Math.max(1 / CLOUDS.scale, cloudR / Math.max(1e-3, Math.hypot(px, pz))));
      uCloudFade.value = smooth(0, 45, tc) * (1 - smooth(CLOUD_LOOP - 45, CLOUD_LOOP, tc));
    }
    const sv = uSun.value as Vector3;
    if (sv.distanceToSquared(sunDir) > 1e-10) {
      sv.copy(sunDir).normalize();
      sunDisc();
    }
    const now = performance.now();
    if (!o.night && placed.angleTo(sv) > 0.5 * RAD && now - lastEnv > 400) {
      lastEnv = now;
      environment(scene, renderer);
      return true;
    }
    return false;
  };

  return {
    background,
    fog,
    at: (direction) => dome(direction, false),
    haze,
    colourAt: (d) => colourAt(d),
    shown,
    sunLight,
    environment,
    update,
    dip: (radians) => {
      uDip.value = Math.sin(radians);
    },
    dispose: () => {
      map.dispose();
      clouds?.dispose();
      envTarget?.dispose();
      pmrem?.dispose();
      generator?.dispose();
      (quad?.material as { dispose: () => void } | undefined)?.dispose();
      envTarget = null;
      pmrem = null;
    },
  };
}
