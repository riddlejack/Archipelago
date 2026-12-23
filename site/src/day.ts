// A day beside a place: "Boston, February 7, 1978" is the place as the map has it today, in the weather of that day. The record goes back to 1940.
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const M = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?', D = '(\\d{1,2})(?:st|nd|rd|th)?', Y = '((?:19|20)\\d\\d)';
const month = (s: string): number => MONTHS.findIndex((m) => m.startsWith(s.toLowerCase().slice(0, 3))) + 1;
/** Month before day where the visitor's own dates are written so. */
const american = (() => { try { return new Intl.DateTimeFormat(undefined, { day: 'numeric', month: 'numeric' }).formatToParts(new Date(2000, 0, 2)).find((p) => p.type !== 'literal')?.type === 'month'; } catch { return true; } })();
const SAID: [RegExp, (m: string[]) => [number, number, number]][] = [
  [new RegExp(`${M} ${D},? ${Y}`, 'i'), (m) => [+m[3], month(m[1]), +m[2]]],
  [new RegExp(`${D}\\.? (?:of )?${M},? ${Y}`, 'i'), (m) => [+m[3], month(m[2]), +m[1]]],
  [new RegExp(`${Y}-(\\d\\d)-(\\d\\d)`), (m) => [+m[1], +m[2], +m[3]]],
  [new RegExp(`(\\d{1,2})/(\\d{1,2})/${Y}`), (m) => (american ? [+m[3], +m[1], +m[2]] : [+m[3], +m[2], +m[1]])],
];
/** a day somebody is still typing, behind a comma */
const HALF = new RegExp(`,\\s*(?:on )?(?:${M} ${D}|${D} ${M})(?:,?\\s*\\d{0,3})$`, 'i');

export interface Day { /** what is left of the words: the place */ place: string; /** "1978-02-07" or "now"; null while there is none, or none that has been */ day: string | null; /** why there is none, for the visitor */ no: string }

/** Find the day in what somebody typed, before the place or behind it. */
export function dayOf(text: string, today = new Date()): Day {
  for (const [re, of] of SAID) {
    const m = new RegExp(`(?:^|[\\s,])${re.source}(?=$|[\\s,])`, re.flags).exec(text);
    if (!m) continue;
    const before = text.slice(0, m.index).replace(/[\s,]+(?:on|in)?\s*$/i, ''), after = text.slice(m.index + m[0].length).replace(/^[\s,]+(?:in |at )?/i, '');
    if (before && after) continue; // (in the middle it is something else)
    const [y, mo, d] = of([...m] as string[]), t = Date.UTC(y, mo - 1, d), day = new Date(t);
    if (day.getUTCMonth() !== mo - 1 || day.getUTCDate() !== d) continue;
    const place = before || after;
    if (t > today.getTime()) return { place, day: null, no: 'Nobody has a record of the weather to come.' };
    if (t < Date.UTC(1940, 0, 10)) return { place, day: null, no: 'The record of the weather begins in 1940.' };
    return { place, day: day.toISOString().slice(0, 10), no: '' };
  }
  const now = /^(.*?\S),?\s+(?:right now|now|today)\s*$/i.exec(text);
  if (now) return { place: now[1].replace(/,$/, ''), day: 'now', no: '' };
  return { place: text.replace(HALF, ''), day: null, no: '' };
}

/** "February 7, 1978", or "right now", as the visitor writes dates. */
export const said = (when: string): string => when === 'now' ? 'right now' : new Date(`${when.slice(0, 10)}T12:00Z`).toLocaleDateString(undefined, { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' });
/** What an address may say after `when=`. */
export const known = (s: string | null): string | undefined => (s && /^(now|\d{4}-\d\d-\d\d(T\d\d:\d\d)?)$/.test(s) ? s : undefined);
