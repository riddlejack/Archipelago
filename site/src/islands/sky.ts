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
// Under the horizon the dome is air, not ground: with `horizon: 'true'` the photographs' colours there (sea,
// sand, lake, land) are desaturated and mixed mostly toward the horizon's own haze in that bearing, and darken a
// little toward the nadir, where every bearing meets one colour (no seam at the pole). With 'lowered' the
// whole dome is squeezed so the horizon stands at -30 degrees (sine -0.5): from the orbit the photograph's sky
// and its sea or land then stand behind the island, less muted.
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
  turbidity?: number;
  visibility_m?: number;
}

export type Horizon = 'true' | 'lowered';

/** Under the horizon, by choice: how much of the photographs' hue shows through the air, its saturation, how much it darkens toward the nadir. */
const AIR: Record<Horizon, { hue: number; sat: number; dark: number; lower: number }> = {
  true: { hue: 0.4, sat: 0.65, dark: 0.18, lower: 0 },
  lowered: { hue: 0.85, sat: 0.9, dark: 0.3, lower: -0.5 },
};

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

/** sRGB bytes (rows from the zenith down, north at the centre column) from a PNG. */
async function loadMap(url: string): Promise<{ data: Uint8ClampedArray; w: number; h: number }> {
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
  /** Per drawn frame: the sun's direction (world, toward the light) and the page's veil. True when the environment was redrawn. */
  update: (sun: Vector3, veil: { amount: number; bottom: number }, hazeStart: number, scene: Scene, renderer: WebGPURenderer) => boolean;
  dispose: () => void;
}

/** The sky for an island. `mapUrl` or `sky.stops` gives the colours; `sun` its direction at mount (world). */
export async function makeSky(o: WorldSkyOptions, mapUrl: string | null, sun: Vector3): Promise<WorldSky> {
  const src = mapUrl ? await loadMap(mapUrl) : mapFromStops(o.sky.stops ?? []);
  const visibility = Math.max(100, o.air.visibility);
  const T = o.meta.turbidity ?? turbidityFor(visibility);
  const glowPower = o.night ? 0 : (o.sky.sunGlow ?? o.meta.glow_removed ?? GLOW_DEFAULT);
  const air = AIR[o.horizon];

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

  // ---- the glow's numbers
  const [, , Cy, Dy, Ey] = perezY(T);
  const G90 = 1 + Cy * Math.exp((Dy * Math.PI) / 2);

  const uSun = uniform(sun.clone().normalize());
  const uUp = uniform(o.upBearing * RAD);
  const uLower = uniform(air.lower);
  const uGlow = uniform(glowPower);
  const uHue = uniform(air.hue);
  const uSat = uniform(air.sat);
  const uDark = uniform(air.dark);
  const uDisc = uniform(new Vector3());
  const uBounce = uniform(new Vector3(...(o.bounce ?? [0, 0, 0])));
  const uBounceOn = uniform(o.bounce ? 1 : 0);
  const uVeil = uniform(0);
  const uVeilBottom = uniform(0.2);
  const uBeta = uniform(3.912 / visibility);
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

  /**
   * The dome in a world direction; `disc`: with the sun's disc; `light`: under the horizon the photographs' own
   * ground (sea, sand, land: the bounce the island is lit by), not the air the eye is shown. Returns vec3, linear.
   */
  const dome = (dirIn: TslNode, disc: boolean, light = false): TslNode => {
    const d = (dirIn as ReturnType<typeof vec3>).normalize();
    const a0 = atan(d.x, d.z.negate()); // from the world's -z, clockwise seen from above
    const s = d.y.clamp(-1, 1);
    const sp = s.greaterThanEqual(uLower).select(s.sub(uLower).div(float(1).sub(uLower)), s.sub(uLower).div(float(1).add(uLower))).clamp(-1, 1);
    const el = asin(sp);
    const u = fract(a0.add(uUp).div(2 * PI).add(0.5));
    const v = el.div(PI).add(0.5);
    const at = texture(map, vec2(u, v)).rgb;
    const haze = texture(map, vec2(u, 0.5 + 2 / 180)).rgb;
    // the direction as the dome is drawn (the elevation squeezed when the horizon is lowered), for the glow
    const ce = cos(el);
    const dd = vec3(sin(a0).mul(ce), sp, cos(a0).negate().mul(ce));
    const cg = dot(dd, uSun).clamp(-1, 1);
    const gamma = acos(cg);
    const G = float(1).add(exp(gamma.mul(Dy)).mul(Cy)).add(cg.mul(cg).mul(Ey)).div(G90);
    const above = smoothstep(-0.03, 0.03, sp);
    // under the horizon the glow is the air's forward scatter only: weaker, and gone toward the nadir
    const glow = pow(max(G, 0.0001), uGlow.mul(mix(float(0.3).mul(float(1).sub(sp.negate().clamp(0, 1))), 1, above)));
    // under the horizon: just below it the photographs' own sea or land (a sea horizon from his vantage); further
    // down air, its hue from the photographs, mostly the horizon's haze, a little darker toward the nadir
    const depth = sp.negate().clamp(0, 1);
    const grey = dot(at, lumW);
    const hue = mix(vec3(grey), at, uSat);
    // the horizon's haze differs by bearing; toward the nadir it gives way to the map's own colour there, which is
    // one colour for every bearing (else the bearings would meet at the nadir as a fan)
    const hazeD = mix(haze, at, smoothstep(0.3, 0.9, depth));
    const airC = mix(hazeD, hue, uHue).mul(float(1).sub(uDark.mul(smoothstep(0, 1, depth))));
    const below = light ? mix(at, uBounce, uBounceOn.mul(smoothstep(0, 0.3, depth))) : mix(at, airC, smoothstep(0.01, 0.08, depth));
    let c = mix(below, at, above).mul(glow);
    if (disc) {
      // the disc: 0.27 degrees in radius, its edge a hundredth of a degree soft
      const inDisc = smoothstep(Math.cos(0.285 * RAD), Math.cos(0.265 * RAD), cg).mul(smoothstep(-0.01, 0.01, sp));
      c = c.add(uDisc.mul(inDisc));
    }
    return c;
  };

  // ---- the CPU twin (the page's words, the plinth, the sun's strength)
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
  const smooth = (e0: number, e1: number, x: number): number => {
    const t = Math.min(1, Math.max(0, (x - e0) / (e1 - e0)));
    return t * t * (3 - 2 * t);
  };
  const tA = [0, 0, 0];
  const tH = [0, 0, 0];
  const colourAt = (dirIn: readonly number[]): [number, number, number] => {
    const n = Math.hypot(dirIn[0], dirIn[1], dirIn[2]) || 1;
    const d = [dirIn[0] / n, dirIn[1] / n, dirIn[2] / n];
    const a0 = Math.atan2(d[0], -d[2]);
    const s = Math.min(1, Math.max(-1, d[1]));
    const lo = uLower.value as number;
    const sp = Math.min(1, Math.max(-1, s >= lo ? (s - lo) / (1 - lo) : (s - lo) / (1 + lo)));
    const el = Math.asin(sp);
    const u = ((((a0 + (uUp.value as number)) / (2 * Math.PI) + 0.5) % 1) + 1) % 1;
    sample(u, el / Math.PI + 0.5, tA);
    sample(u, 0.5 + 2 / 180, tH);
    const ce = Math.cos(el);
    const sv = uSun.value as Vector3;
    const cg = Math.min(1, Math.max(-1, Math.sin(a0) * ce * sv.x + sp * sv.y - Math.cos(a0) * ce * sv.z));
    const G = (1 + Cy * Math.exp(Dy * Math.acos(cg)) + Ey * cg * cg) / G90;
    const above = smooth(-0.03, 0.03, sp);
    const glow = Math.pow(Math.max(G, 0.0001), (uGlow.value as number) * (0.3 * (1 - Math.min(1, Math.max(0, -sp))) * (1 - above) + above));
    const depth = Math.min(1, Math.max(0, -sp));
    const grey = tA[0] * 0.2126 + tA[1] * 0.7152 + tA[2] * 0.0722;
    const w = uHue.value as number;
    const dark = 1 - (uDark.value as number) * smooth(0, 1, depth);
    const toAir = smooth(0.01, 0.08, depth);
    const toNadir = smooth(0.3, 0.9, depth);
    const out: [number, number, number] = [0, 0, 0];
    for (let c = 0; c < 3; c++) {
      const hue = grey + (tA[c] - grey) * (uSat.value as number);
      const hz = tH[c] + (tA[c] - tH[c]) * toNadir;
      const airC = (hz + (hue - hz) * w) * dark;
      const below = tA[c] + (airC - tA[c]) * toAir;
      out[c] = (below + (tA[c] - below) * above) * glow;
    }
    return out;
  };
  let exposureNow = o.exposure;
  const shown = (d: readonly number[], scale = 1, exposure = exposureNow): [number, number, number] => {
    const c = colourAt(d);
    return shownFromScene([c[0] * scale, c[1] * scale, c[2] * scale], exposure);
  };
  const zenithLum = (): number => {
    const c = colourAt([0, 1, 0]);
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

  // ---- the background: the dome with its disc, the page's veil darkening the sky toward the top edge
  const veil = float(1).sub(uVeil.mul(float(1).sub(smoothstep(uVeilBottom.mul(0.3), uVeilBottom, screenUV.y))));
  const background = dome(positionLocal, !o.night).mul(veil);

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

  let lastEnv = -Infinity;
  const update = (sunDir: Vector3, v: { amount: number; bottom: number }, hazeStart: number, scene: Scene, renderer: WebGPURenderer): boolean => {
    exposureNow = renderer.toneMappingExposure;
    uHazeStart.value = Math.max(0, hazeStart);
    uVeil.value = v.amount;
    uVeilBottom.value = Math.max(0.01, v.bottom);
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
    colourAt,
    shown,
    sunLight,
    environment,
    update,
    dispose: () => {
      map.dispose();
      envTarget?.dispose();
      pmrem?.dispose();
      generator?.dispose();
      (quad?.material as { dispose: () => void } | undefined)?.dispose();
      envTarget = null;
      pmrem = null;
    },
  };
}
