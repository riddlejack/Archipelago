// THE WEATHER OF A DATE AND HOUR somebody asks for, in any world: the record of that very hour, and what the hours before it have left on
// the ground. A world built by photocopy brings the year round its own date along (`doc.year`); every other day since 1940 comes from the
// public archive (weather-archive.ts). What is read is a stretch of ten days, eight of them before the hour asked for, because snow that
// lies fell some time ago.
//
// An `Hour` is all that others need: `record` has the names doc.weather has, for the sky; `air` the haze; `folk` what people dress by; `snow`
// and `wet` what lies about. Everything between two full hours is in between. app.ts hands it round (`App.weather`).
import { CAMS, ERA5, HOUR, IFS, LAND, series } from './weather-archive';
import type { AirDoc } from './folk';
import type { Source, WorldDoc } from './load';
import { sun } from './astro';

export type Haze = NonNullable<WorldDoc['air']>;
/** How a year of hours lies in the file beside world.json: a byte an hour, each written as the step from the hour before. */
export interface YearDoc { file: string; from: number; hours: number; rows: [name: Name, least: number, step: number, power: number][] }

export interface Hour {
  ms: number;
  /** by doc.weather's names: degrees, per cent, metres a second, millimetres and centimetres in an hour, metres */
  record: Record<string, number>;
  /** millimetres of water an hour, as rain and as snow */
  rain: number; snowfall: number;
  /** metres of snow in the open; and how much of what stands about (roofs, cars, walls), of twigs, of pavements and of roads is white, 0 to 1 */
  deep: number; things: number; twigs: number; paved: number; road: number;
  /** how far a great storm has shut the streets, 0 to 1: neither ploughed nor shovelled, kerb and carriageway one */
  lost: number;
  /** how wet the ground is, 0 to 1, whether or not it rains */
  wet: number;
  /** what a metre of air at the ground takes of green light, falling rain and snow counted in, and how much of that they are */
  haze: number; drops: number;
  air: Haze | null;
  folk: AirDoc;
  /** what the warmest hour of the day feels like, and how many of those who would be out, or sit about, on the best of days do (folk_spots.py `willing`) */
  high: number; out: number; sit: number;
}

const NAMES = ['temperature_2m', 'dew_point_2m', 'precipitation', 'snowfall_water_equivalent', 'cloud_cover_low', 'cloud_cover_mid', 'cloud_cover_high', 'wind_u_component_10m', 'wind_v_component_10m', 'boundary_layer_height', 'snow_depth'] as const;
const MORE = ['aerosol_optical_depth', 'pm2_5', 'pm10', 'dust', 'visibility'] as const;
type Name = (typeof NAMES)[number] | (typeof MORE)[number];
type Rows = Partial<Record<Name, Float32Array>>;
const BEFORE = 8 * 24, AFTER = 48;

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const smooth = (a: number, b: number, v: number): number => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); };
const along = (v: number, x: number[], y: number[]): number => { let i = 1; while (i < x.length - 1 && v > x[i]) i++; return y[i - 1] + (y[i] - y[i - 1]) * clamp((v - x[i - 1]) / (x[i] - x[i - 1])); };

/** Haze drinks from damp air and swells: how much more it hides at this humidity than when dry (photocopy/sources/air.py). */
const swell = (rh: number): number => clamp((0.65 / Math.max(0.02, 1 - rh / 100)) ** 0.6, 1, 5);
/** Relative humidity from the temperature and the dew point (Magnus). */
const damp = (t: number, dew: number): number => { const e = (x: number): number => Math.exp((17.625 * x) / (243.04 + x)); return clamp((100 * e(dew)) / e(t), 1, 100); };
/** What a metre of it takes, falling at so many millimetres of water an hour: flakes hide ten times what drops do. */
const inRain = (mm: number): number => (mm > 0 ? 2.5e-4 * mm ** 0.63 : 0), inSnow = (mm: number): number => (mm > 0 ? 2.6e-3 * mm ** 0.75 : 0);

/** Steadman's outdoor temperature in the warm, wind chill in the cold, a little more in the sun (photocopy/folk.py `_feels`). */
function feels(t: number, dew: number, wind: number, bright: number): number {
  const e = 6.105 * Math.exp((17.27 * dew) / (237.7 + dew)), warm = t + 0.33 * e - 0.7 * wind - 4, k = Math.max(wind * 3.6, 4.8) ** 0.16;
  const cold = Math.min(13.12 + 0.6215 * t - 11.37 * k + 0.3965 * t * k, t), m = clamp((t - 10) / 10);
  return cold * (1 - m) + warm * m + 2.5 * bright;
}
/** folk.py's `ease` and `idle`: they are used to their own weather, `usual` these days and `year` the year round. */
const ease = (f: number, usual: number): number => along(f < 12 ? f + 0.45 * Math.max(0, 8 - usual) : f - Math.min(0.9 * Math.max(0, usual - 24), 4), [-30, -18, -6, 4, 14, 28, 33, 38, 43, 48], [0.25, 0.45, 0.72, 0.9, 1, 1, 0.92, 0.72, 0.42, 0.2]);
const idle = (f: number, usual: number, year: number): number => along(f < 24 ? f + clamp((14 - year) * 0.5, 0, 5) : f - 0.3 * Math.max(0, usual - 26), [2, 9, 15, 20, 30, 35, 40, 45], [0.02, 0.12, 0.5, 1, 1, 0.6, 0.22, 0.04]);

/** Hours that the clocks of a place are before those of Greenwich at some moment. */
export function clockOf(doc: WorldDoc, ms: number): number {
  const z = doc.time.zone;
  if (!z || Math.abs(ms - Date.parse(doc.time.utc)) < HOUR) return doc.time.offset_h;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: z, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric' }).formatToParts(ms).map((q) => [q.type, Number(q.value)]));
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - ms) / 9e5) / 4;
  } catch { return doc.time.offset_h; }
}
/** The moment that a date and hour by the place's own clock are: "2020-12-17T09:30", or "now". */
export function moment(doc: WorldDoc, said: string): number {
  if (said === 'now') return Date.now();
  const t = Date.parse(`${said.length < 11 ? `${said}T12:00` : said}Z`);
  return t - clockOf(doc, t - clockOf(doc, t) * HOUR) * HOUR;
}

/** What the hours have left lying, hour by hour. */
interface Lying { deep: Float32Array; things: Float32Array; twigs: Float32Array; paved: Float32Array; road: Float32Array; wet: Float32Array; /** how far the streets are lost under it */ lost: Float32Array }

function lie(r: Rows, n: number, town: number): Lying {
  const at = (k: Name, i: number, no = 0): number => { const v = r[k]?.[i]; return v === undefined || Number.isNaN(v) ? no : v; }, row = (): Float32Array => new Float32Array(n);
  const out: Lying = { deep: row(), things: row(), twigs: row(), paved: row(), road: row(), wet: row(), lost: row() }, falls = row();
  // centimetres of snow on each, and millimetres of water on the ground
  let open = at('snow_depth', 0) * 100, things = Math.min(open, 3), twigs = 0, paved = open * 0.2, road = 0, water = 0, day = 0, late = 0;
  for (let i = 0; i < n; i++) {
    const t = at('temperature_2m', i, 10), white = at('snowfall_water_equivalent', i), rain = Math.max(0, at('precipitation', i) - white), wind = Math.hypot(at('wind_u_component_10m', i), at('wind_v_component_10m', i));
    // a centimetre of snow holds a millimetre of water when it is cold, more when it is about to melt
    const fell = white * along(t, [-6, -1, 1.5], [1.15, 0.95, 0.55]), thaw = Math.max(0, t) * 0.055 + rain * 0.10 * clamp(t / 4) + (i ? Math.max(0, out.deep[i - 1] - 0.05) * 0.10 : 0); // (deep snow sinks under its own weight)
    open = Math.max(0, open + fell - thaw);
    // past a foot in a day ploughs and shovels fall behind, and a great storm shuts a town for days
    day += (falls[i] = fell) - (i >= 24 ? falls[i - 24] : 0);
    late = Math.max(late * 0.985, clamp((day - 32) / 18));
    const tended = town * (1 - late), swept = 1 - Math.exp(-1 / (22 - 18.5 * tended)), walked = 1 - Math.exp(-1 / (30 - 22 * tended));
    // the record of the land speaks for ten kilometres of country: it knows what fell before these days
    const known = at('snow_depth', i, -1) * 100;
    if (known >= 0) open += (Math.max(open, known) - open) * (i ? 0.25 : 1);
    things = clamp(things + fell - thaw * 1.7 - things * 0.012 * (1 + clamp(t + 4, 0, 8)), 0, Math.max(open, fell));
    twigs = clamp(twigs + fell - thaw * 3 - twigs * (0.05 + 0.02 * wind + 0.1 * clamp((t + 2) / 3)), 0, 4);
    paved = clamp(paved + fell - thaw * 1.5 - paved * walked * (1 - late) - 0.2 * tended, 0, 30 - 24 * tended + 40 * late); // (and there it is shovelled)
    road = clamp(road + fell - thaw * 1.5 - road * swept * (1 - late) - (t > -9 ? 0.4 : 0.1) * tended, 0, 30 - 26 * tended + 40 * late); // (salt, and the plough comes when there is a hand's breadth)
    const drip = Math.min(1.5, thaw * 0.9 + (t > -9 && road > 0.05 ? 0.3 : 0)) * (open > 0.2 ? 1 : 0);
    water = clamp(water + rain + drip - (0.05 + 0.03 * wind) * clamp(0.25 + t / 14, 0.25, 2.2) - water * 0.12, 0, 4);
    out.deep[i] = open / 100;
    out.things[i] = smooth(0.05, 1.6, things);
    out.twigs[i] = smooth(0.1, 1.6, twigs);
    out.paved[i] = smooth(0.1, 1.8, paved);
    out.road[i] = smooth(0.1, 2.2, road);
    out.wet[i] = clamp(Math.sqrt(water / 0.9));
    out.lost[i] = smooth(9, 24, road);
  }
  return out;
}

export class Weather {
  private readonly left: Lying;
  /** degrees these days, and the year round where that is known */
  private readonly usual: number;
  private readonly year: number;
  /** A place that somebody photographed was dry. The record is a mean over 30 km, and drizzles where nothing falls: it has rain in the hour of 203 of 1,066 street photos from all over
   *  the world, and it falls in 14 of those; of 161 streets that it would have wet, 41 are (2026-12-27). No limit told the ones from the others, not even one of a heavy shower.
   *  Snow, clouds, haze and wind stay as they are written. */
  dry = false;

  private constructor(private readonly doc: WorldDoc, private readonly start: number, private readonly n: number, private readonly rows: Rows, year?: number) {
    const t = rows.temperature_2m!, known = t.filter((v) => !Number.isNaN(v)), { lat } = doc.anchor;
    this.usual = known.reduce((a, b) => a + b, 0) / Math.max(1, known.length);
    this.year = year ?? 27 - 0.0085 * lat * lat; // (the sea-level mean by latitude, near enough for how hardy people are)
    this.left = lie(rows, n, doc.buildings ? clamp(doc.buildings.count / 1500, 0.15) : 0);
  }

  /** Whether an hour is among those read, with some before it. */
  has(ms: number): boolean { const i = ms / HOUR - this.start; return i >= Math.min(24, this.n / 4) && i <= this.n - 2 && !Number.isNaN(this.rows.temperature_2m![Math.floor(i)]); }

  /** Ten days round a moment; null if nobody has a record of it. */
  static async load(doc: WorldDoc, src: Source, ms: number): Promise<Weather | null> {
    const first = Math.floor(ms / HOUR) - BEFORE, own = doc.year;
    if (own && first >= own.from && first + BEFORE + 2 < own.from + own.hours) {
      const all = await shipped(own, src).catch(() => null);
      if (all) {
        const a = first - own.from, n = Math.min(BEFORE + AFTER, own.hours - a), t = all.temperature_2m!, rows: Rows = {};
        for (const k in all) rows[k as Name] = all[k as Name]!.subarray(a, a + n);
        return new Weather(doc, first, n, rows, t.reduce((s, v) => s + (v || 0), 0) / t.length);
      }
    }
    const { lat, lon } = doc.anchor, n = BEFORE + AFTER, from = first * HOUR, rows: Rows = {}, now = Date.now(), last = ms > now - 9 * 24 * HOUR;
    const get = async (k: Name, m: Parameters<typeof series>[0], a = 0): Promise<void> => {
      const v = await series(m, k, lat, lon, from + a * HOUR, n - a).catch(() => null);
      if (!v) return;
      const had = (rows[k] ??= new Float32Array(n).fill(NaN));
      for (let i = a; i < n; i++) if (Number.isNaN(had[i])) had[i] = v[i - a];
    };
    await Promise.all(NAMES.map(async (k) => {
      await get(k, k === 'snow_depth' ? LAND : ERA5);
      if (last || (k === 'snow_depth' && !rows[k]?.some((v) => !Number.isNaN(v)))) await get(k, IFS);
    }));
    if (!rows.temperature_2m?.some((v) => !Number.isNaN(v))) return null;
    // what hung in the air, for the days that anybody wrote it down
    if (ms > Date.UTC(2022, 7, 6)) await Promise.all(MORE.map((k) => get(k, k === 'visibility' ? IFS : CAMS, BEFORE - 24)));
    const w = new Weather(doc, first, n, rows);
    return w.has(ms) ? w : null;
  }

  /** One quantity at a moment, between two hours of it. */
  private value(k: Name, i: number, no = NaN): number {
    const r = this.rows[k];
    if (!r) return no;
    const a = clamp(Math.floor(i), 0, this.n - 1), b = Math.min(a + 1, this.n - 1), u = r[a], v = r[b];
    return Number.isNaN(u) ? (Number.isNaN(v) ? no : v) : Number.isNaN(v) ? u : u + (v - u) * clamp(i - a);
  }

  at(ms: number): Hour {
    const i = ms / HOUR - this.start, v = (k: Name, no = NaN): number => this.value(k, i, no), { lat, lon } = this.doc.anchor;
    const t = v('temperature_2m', 10), dew = Math.min(t, v('dew_point_2m', t - 6)), rh = damp(t, dew);
    // (what fell is written down at the end of its hour)
    const all = Math.max(0, this.value('precipitation', i + 0.5, 0)), swe = Math.min(all, Math.max(0, this.value('snowfall_water_equivalent', i + 0.5, 0)));
    // the model lets it rain and snow by turns within an hour near the freezing point: to the eye it is the one or the other
    const share = all > 0 ? smooth(0.35, 0.65, swe / all) : 0, fell = all < 0.06 ? 0 : all, snowfall = fell * share, rain = this.dry ? 0 : fell - snowfall, fall = snowfall + rain;
    const u = v('wind_u_component_10m', 0), w = v('wind_v_component_10m', 0), wind = Math.hypot(u, w);
    let low = v('cloud_cover_low', 0), mid = v('cloud_cover_mid', 0), high = v('cloud_cover_high', 0);
    // nothing falls out of a clear sky; the record's low cloud can be a hole where its rain is
    if (fall > 0) low = Math.max(low, 86 + 12 * smooth(0.06, 0.8, fall));
    const stirred = v('boundary_layer_height', 900), rises = Math.max(125 * (t - dew), fall > 0 ? 300 : 600);
    const base = low >= 10 ? Math.min(rises, 2000) : mid > 20 ? Math.max(rises, 3000) : rises;
    const L = this.left, a = clamp(Math.floor(i), 0, this.n - 1), b = Math.min(a + 1, this.n - 1), f = clamp(i - a), left = (r: Float32Array): number => r[a] + (r[b] - r[a]) * f, deep = left(L.deep);
    const cover = 1 - (1 - low / 100) * (1 - mid / 100) * (1 - high / 200);

    // the air: what was weighed in it that hour, or what the world was built with, swollen by the damp of the hour
    const fine = v('pm2_5'), coarse = v('pm10') - fine, depth = v('aerosol_optical_depth'), own = this.doc.air, was = this.doc.weather;
    let air: Haze | null = own ? { ...own, near: (own.near * swell(rh)) / swell(was?.relative_humidity_2m ?? 55) } : null;
    if (fine >= 0 && depth >= 0) {
      const near = clamp(1e-6 * (3.5 * fine * swell(rh) + 0.6 * Math.max(0, coarse)), 2.5e-6, 2e-3), dust = clamp(v('dust', 0) / Math.max(fine + coarse, 1)), angle = 1.35 - 1.1 * dust;
      air = { near, depth: clamp(Math.max(depth, near * 1000), 0.035, 4), tint: [645, 555, 445].map((l) => clamp((555 / l) ** angle, 0.4, 1.9)) as Haze['tint'], white: [0.945 + 0.02 * dust, 0.945, 0.945 - 0.07 * dust] };
    }
    let haze = air?.near ?? 1.6e-5 * swell(rh), drops = inRain(rain) + inSnow(snowfall);
    haze += drops;
    // how far one saw, where that was written down (it is not looked for beyond some twenty kilometres: there the haze knows better)
    const seen = v('visibility');
    if (seen > 0 && seen < 20000) { const h = 3.9 / Math.max(seen, 60); drops = Math.min(drops * (h / haze), h * 0.98); haze = h; }

    const alt = sun(lat, lon, ms).alt, bright = (1 - 0.75 * cover ** 3.4) * clamp(alt / 12), felt = feels(t, dew, Math.min(wind, 14) * 0.75, bright), lies = deep > 0.02;
    const record: Record<string, number> = {
      temperature_2m: t, dew_point_2m: dew, relative_humidity_2m: rh, precipitation: fall, snowfall: snowfall * 0.7, snow_depth: deep,
      cloud_cover: cover * 100, cloud_cover_low: low, cloud_cover_mid: mid, cloud_cover_high: high, wind_speed_10m: wind, wind_direction_10m: ((Math.atan2(-u, -w) * 180) / Math.PI + 360) % 360, cloud_base: Math.round(base), mixed_layer: Math.round(stirred),
    };
    if (seen > 0) record.visibility = seen;
    return {
      ms, record, rain, snowfall, deep, things: left(L.things), twigs: left(L.twigs), paved: left(L.paved), road: left(L.road), lost: left(L.lost), wet: this.dry ? 0 : left(L.wet), haze, drops, air,
      folk: { feels: felt, wind, wet: fall, sun: bright, snow: snowfall > 0 || lies },
      ...this.willing(ms, wind, fall, snowfall > 0 || lies),
    };
  }

  private readonly days = new Map<number, number[]>();
  private willing(ms: number, wind: number, wet: number, snow: boolean): { high: number; out: number; sit: number } {
    const { lat, lon } = this.doc.anchor, off = clockOf(this.doc, ms), day = Math.floor(ms / HOUR / 24 + off / 24), first = Math.round(day * 24 - off - this.start);
    let felt = this.days.get(day);
    if (!felt) this.days.set(day, (felt = Array.from({ length: 24 }, (_, h) => {
      const v = (k: Name, no: number): number => this.value(k, first + h, no), t = v('temperature_2m', 10), cover = 1 - (1 - v('cloud_cover_low', 0) / 100) * (1 - v('cloud_cover_mid', 0) / 100);
      return feels(t, Math.min(t, v('dew_point_2m', t - 6)), Math.min(14, Math.hypot(v('wind_u_component_10m', 0), v('wind_v_component_10m', 0))) * 0.75, (1 - 0.75 * cover ** 3.4) * clamp(sun(lat, lon, (this.start + first + h) * HOUR).alt / 12));
    })));
    const dry = snow && wet ? along(wet, [0, 0.5, 2], [1, 0.7, 0.4]) : along(wet, [0, 0.15, 0.6, 2, 6], [1, 0.7, 0.35, 0.12, 0.04]);
    return {
      high: Math.max(...felt),
      out: Math.max(...felt.map((f) => ease(f, this.usual))) * dry * along(wind, [0, 9, 14, 20], [1, 1, 0.6, 0.2]),
      sit: Math.max(...felt.map((f) => idle(f, this.usual, this.year))) * dry * along(wind, [0, 5, 9, 14], [1, 1, 0.55, 0.1]),
    };
  }
}

let year: Promise<Rows> | null = null;
function shipped(d: YearDoc, src: Source): Promise<Rows> {
  return (year ??= src.bin(d.file).then((raw) => {
    const b = new Uint8Array(raw);
    const out: Rows = {};
    d.rows.forEach(([name, least, step, power], j) => {
      const r = (out[name] = new Float32Array(d.hours));
      for (let i = 0, s = 0, o = j * d.hours; i < d.hours; i++) { s = (s + b[o + i]) & 255; r[i] = s === 255 ? NaN : (least + s * step) ** power; }
    });
    return out;
  }));
}

const WINDS = ['north', 'northeast', 'east', 'southeast', 'south', 'southwest', 'west', 'northwest'];
/** The hour in a few words: "Snow, 28 °F, 12 mph from the northeast". */
export function words(h: Hour, miles: boolean): { sky: string; degrees: string; wind: string } {
  const r = h.record, t = r.temperature_2m, low = Math.max(r.cloud_cover_low, r.cloud_cover_mid * 0.8), mph = r.wind_speed_10m * (miles ? 2.237 : 3.6);
  const much = (v: number, a: number, b: number): 0 | 1 | 2 => (v < a ? 0 : v < b ? 1 : 2);
  const sky = h.snowfall > 0 ? ['Light snow', 'Snow', 'Heavy snow'][much(h.snowfall, 0.5, 1.5)] : h.rain > 0 ? (h.rain < 0.3 ? 'Drizzle' : ['Light rain', 'Rain', 'Heavy rain'][much(h.rain, 1.2, 6)])
    : h.haze > 3.9e-3 ? 'Fog' : h.haze > 7e-4 ? 'Mist and haze' : low > 85 ? 'Overcast' : low > 55 ? 'Mostly cloudy' : low > 22 ? 'Partly cloudy' : r.cloud_cover_high > 60 ? 'High thin cloud' : 'Clear';
  return { sky, degrees: `${Math.round(miles ? t * 1.8 + 32 : t).toString().replace('-', '\u2212')} °${miles ? 'F' : 'C'}`, wind: mph < (miles ? 2 : 3) ? 'calm' : `${Math.round(mph)} ${miles ? 'mph' : 'km/h'} from the ${WINDS[Math.round(r.wind_direction_10m / 45) % 8]}` };
}
