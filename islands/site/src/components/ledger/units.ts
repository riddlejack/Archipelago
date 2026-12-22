// Display units for the whole site: the records stay metric (as their sources give them); every number
// a visitor reads is converted here, at display time, to the units Jack asked for (October 1, 2026):
// temperatures in °F, wind in mph, distances in miles (feet for short ones), elevations and climbs in
// feet. Coordinates stay decimal degrees; scientific quantities (nT, Kp, seconds, f-stops, ISO, focal
// lengths in mm, sky brightness) stay as they are. Explanations ("How these were measured", hover
// sources) may carry the metric original in parentheses.
import type { ShownEntry } from './ledger';

export const KM_PER_MILE = 1.609344;
export const M_PER_FOOT = 0.3048;
export const MS_PER_MPH = 0.44704;

/** A true minus sign. */
export const minus = (s: string) => s.replace(/^-/, '−');
const group = (n: number) => n.toLocaleString('en-US');

/** °C to °F, unrounded. */
export const fahrenheit = (c: number) => (c * 9) / 5 + 32;
/** "21 °F" (whole degrees, a true minus sign). */
export const degF = (c: number) => `${minus(String(Math.round(fahrenheit(c))))} °F`;

/** m/s to mph, whole. */
export const mph = (ms: number) => Math.round(ms / MS_PER_MPH);

/** km to miles as shown: one decimal under ten miles, whole above. The polar dial and the ledgers share it. */
export function miles(km: number): number {
  const mi = km / KM_PER_MILE;
  return mi < 10 ? Math.round(mi * 10) / 10 : Math.round(mi);
}
/** "124 mi". */
export const milesText = (km: number) => `${group(miles(km))} mi`;

/** m to feet; `step` rounds to tens (or more) where the metre figure was itself rounded. */
export const feet = (m: number, step = 1) => Math.round(m / M_PER_FOOT / step) * step;
/** "1,080 ft". */
export const feetText = (m: number, step = 1) => `${group(feet(m, step))} ft`;

/** A length for a scale bar or a caption: feet below a fifth of a mile, miles above. */
export function lengthText(m: number): string {
  return m < 0.2 * KM_PER_MILE * 1000 ? feetText(m, m > 300 ? 10 : 1) : milesText(m / 1000);
}

/** Round scale-bar lengths, in metres, that read as round imperial figures. */
export const SCALE_STEPS_M = [
  ...[100, 200, 500, 1000, 2000].map((ft) => ft * M_PER_FOOT),
  ...[0.5, 1, 2, 5, 10, 20, 50].map((mi) => mi * KM_PER_MILE * 1000),
];
/** "500 ft", "1 mi", "½ mi" for one of SCALE_STEPS_M. */
export function scaleLabel(m: number): string {
  const ft = m / M_PER_FOOT;
  if (ft < 2500) return `${group(Math.round(ft))} ft`;
  const mi = m / (KM_PER_MILE * 1000);
  return `${Math.abs(mi - 0.5) < 1e-6 ? '½' : group(Math.round(mi))} mi`;
}
/** The scale step nearest a target length (m). */
export const scaleStep = (target: number) => SCALE_STEPS_M.reduce((b, s) => (Math.abs(s - target) < Math.abs(b - target) ? s : b));

const NUM = String.raw`[-−]?\d[\d,]*(?:\.\d+)?`;
const num = (s: string) => Number(s.replace(/,/g, '').replace('−', '-'));
const dec = (x: number, d: number) => minus(group(Number(x.toFixed(d))));

/**
 * Metric figures inside a sentence, converted with the original in parentheses:
 * "values of -6.1 and -6.1 °C" to "values of 21 and 21 °F (−6.1 and −6.1 °C)". With `keep` false the
 * original is dropped (for a value on the ledger line itself).
 */
export function imperialText(s: string, keep = true): string {
  const orig = (t: string) => (keep ? ` (${t.replace(/(^|\s)-/g, '$1−')})` : '');
  const F = (x: string) => minus(String(Math.round(fahrenheit(num(x)))));
  // one pass per unit, each figure (or pair of figures) converted once
  return s
    .replace(new RegExp(`(${NUM})(?: and (${NUM}))? °C`, 'g'), (t, a, b) => `${F(a)}${b ? ` and ${F(b)}` : ''} °F${orig(t)}`)
    .replace(new RegExp(`(${NUM})(?: and (${NUM}))? m/s`, 'g'), (t, a, b) => `${mph(num(a))}${b ? ` and ${mph(num(b))}` : ''} mph${orig(t)}`)
    .replace(new RegExp(`(${NUM}) by (${NUM}) km\\b|(${NUM}) km\\b|(${NUM}) m(?![\\w/²³])`, 'g'), (t, a, b, k, m) =>
      a !== undefined
        ? `${dec(num(a) / KM_PER_MILE, 1)} by ${dec(num(b) / KM_PER_MILE, 1)} mi${orig(t)}`
        : k !== undefined
          ? `${milesText(num(k))}${orig(t)}`
          : `${feetText(num(m), num(m) >= 100 ? 10 : 1)}${orig(t)}`,
    );
}

/** A ledger entry as the visitor reads it: the value in imperial units, the explanation with the metric original. */
export function imperialEntry<E extends Pick<ShownEntry, 'value' | 'unit'> & { detail?: string; exact?: number }>(e: E): E {
  const out = { ...e };
  if (e.detail) out.detail = imperialText(e.detail);
  const x = typeof e.exact === 'number' && Number.isFinite(e.exact) ? e.exact : typeof e.value === 'number' ? e.value : null;
  if (x !== null && e.unit === '°C') {
    out.value = Math.round(fahrenheit(x));
    out.unit = '°F';
    out.detail = [out.detail, `the record: ${dec(x, 1)} °C`].filter(Boolean).join('; ');
  } else if (x !== null && e.unit === 'm') {
    out.value = feet(x, x >= 100 ? 10 : 1);
    out.unit = 'ft';
    out.detail = [out.detail, `the record: ${group(Math.round(x))} m`].filter(Boolean).join('; ');
  } else if (x !== null && e.unit === 'km') {
    out.value = miles(x);
    out.unit = 'mi';
  } else if (x !== null && /^m\/s\b/.test(e.unit)) {
    out.value = mph(x);
    out.unit = e.unit.replace(/^m\/s/, 'mph');
    out.detail = [out.detail, `the record: ${dec(x, 1)} m/s`].filter(Boolean).join('; ');
  } else if (typeof e.value === 'string') {
    out.value = imperialText(e.value, false);
  }
  return out;
}
