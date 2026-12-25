/**
 * Place search without a server. The names of the world lie sorted in small static files (site/tools/places.py makes them);
 * a query reads the one or two files that its letters fall into, so an answer costs a few KB once and nothing after that.
 *
 *   const search = new Search("/places/");
 *   input.onfocus = () => search.warm();
 *   input.oninput = async () => show(await search.find(input.value));
 *
 * Street addresses are not in the files: `address` asks a free public service, so call it on Enter only.
 */
import { json } from "../../viewer/src/ask";
import { moved } from "../../viewer/src/sources";

export interface Place {
  name: string;
  where: string;
  kind: string;
  lat: number;
  lon: number;
  score: number;
  /** half the size of the thing in metres, where the data knows it */
  radius?: number;
}

/**
 * `n` the names. `w` says where: a number is a row of `regions`, a negative one the same without the region's name,
 * "Town|7" a town and the row of its region, "" nothing. `g` holds sixteen characters a row, six bits each: latitude + 90
 * and longitude + 180 in 1e-5 degrees (5 + 5), the index into `w` (2), the kind (2) and the score (2).
 * `q` holds the key of a row whose key is not its own name; "~" marks a key that starts inside the name.
 * `r` is half the size of the thing, in hundreds of metres.
 */
interface Shard {
  w: (string | number)[];
  n: string[];
  g: string;
  q: Record<string, string>;
  r: Record<string, number>;
}

interface Manifest {
  release: string;
  places: number;
  kinds: string[];
  /** the first key of every shard */
  starts: string[];
  /** prefixes that more than two shards hold, each with a page of its best */
  heads: string[];
  /** region, the row of its country, and more words that mean it */
  regions: [string, number, string][];
  /** country, and more words that mean it */
  countries: [string, string][];
}

interface Page {
  d: Shard;
  keys: string[];
  /** 1 where the key starts inside the name */
  inner: Uint8Array;
  words: (Set<string> | undefined)[];
}

interface Hit {
  place: Place;
  points: number;
}

const KEEP = 160;

// ---- names ----------------------------------------------------------------------------------------------------------

const LETTER: Record<string, string> = {
  ß: "ss", ø: "o", ł: "l", đ: "d", æ: "ae", œ: "oe", ı: "i", ð: "d", þ: "th", ħ: "h", ŋ: "n", ə: "e", ς: "σ",
  أ: "ا", إ: "ا", آ: "ا", "\u0671": "ا", "\u0629": "ه", "\u0649": "ي", "\u06cc": "ي", "\u06a9": "ك",
};
const GONE = new Set(["'", "’", "‘", "`", "´", "·", "\u0640", "\u0670", "\u200c", "\u200d", "\u200e", "\u200f", "\ufeff"]);
const SHORT: Record<string, string> = { st: "saint", ste: "sainte", mt: "mount", ft: "fort" };
const seen = new Map<string, string>();
/** Words that no place is missed for. */
const SMALL = new Set("of the and in at near de la le el di da do du des del der den al a y e et und".split(" "));
/** Words that say what a thing is, and not which. */
const PLAIN = new Set("mount lake castle island islands park bridge tower river beach falls cape saint fort north south east west upper lower grand great little museum mountain palace temple church bay valley square street road avenue rainbow golden marble ring tiger rock city town".split(" "));

function letter(c: string): string {
  let r = seen.get(c);
  if (r === undefined) {
    const o = c.codePointAt(0) ?? 0;
    const own = LETTER[c];
    if (own !== undefined) r = own;
    else if (GONE.has(c) || (o >= 0x300 && o <= 0x36f) || (o >= 0x2b0 && o <= 0x2ff) || (o >= 0x64b && o <= 0x65f)) r = "";
    else r = c === "." || /[\p{L}\p{N}\p{M}]/u.test(c) ? c : " ";
    seen.set(c, r);
  }
  return r;
}

/** The key of a name. The same rules as `norm` in site/tools/places.py: change both or neither. */
export function norm(text: string): string {
  let s = "";
  for (const c of text.toLowerCase().normalize("NFKD")) s += letter(c);
  const out: string[] = [];
  for (const w of s.normalize("NFC").split(/\s+/)) {
    if (w.includes(".")) {
      const p = w.split(".");
      if (p.every((x) => [...x].length < 2)) out.push(p.join(""));
      else out.push(...p);
    } else out.push(w);
  }
  const words = out.filter((w) => w !== "");
  return words.map((w, i) => (i < words.length - 1 && Object.hasOwn(SHORT, w) ? SHORT[w] : w)).join(" ");
}

// ---- points typed or pasted -----------------------------------------------------------------------------------------

function point(lat: number, lon: number, name?: string): Place | null {
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  const at = `${lat.toFixed(5)}, ${lon.toFixed(5)}`;
  return { name: name || at, where: name ? at : "Coordinates", kind: "point", lat, lon, score: 100 };
}

const NUM = String.raw`[-+−]?\d{1,3}(?:\.\d+)?`;
const PAIR = new RegExp(String.raw`^\s*[([]?\s*(${NUM})\s*°?\s*(?:[,;/]|\s)\s*(${NUM})\s*°?\s*[)\]]?\s*$`);

function num(s: string): number {
  return Number(s.replace("−", "-"));
}

/** "41.9, 12.48", "41°53'24"N 12°29'E", "N 41 53.4 E 12 29". Null when the text is not a pair of coordinates. */
export function coordinates(text: string): Place | null {
  const m = PAIR.exec(text);
  if (m) {
    const [, a = "", b = ""] = m;
    // "paris 75 001" is no point, and nor is "12 30": bare whole numbers need a comma or a degree sign
    if (!/[.,;°]/.test(text)) return null;
    return point(num(a), num(b));
  }
  if (!/^[\d\s.,;:°º'’′"”″+\-−NSEWnsew()dms]+$/.test(text)) return null;
  const marks = [...text.matchAll(/[NSEW]/gi)];
  if (marks.length !== 2) return null;
  const [p, q] = marks.map((x) => ({ at: x.index, c: x[0].toUpperCase() }));
  if (!p || !q || "NS".includes(p.c) === "NS".includes(q.c)) return null;
  const leads = !/\d/.test(text.slice(0, p.at));
  const parts = leads ? [text.slice(p.at + 1, q.at), text.slice(q.at + 1)] : [text.slice(0, p.at), text.slice(p.at + 1, q.at)];
  const deg = parts.map((s) => {
    const n = (s.match(/\d+(?:\.\d+)?/g) ?? []).map(Number);
    if (n.length < 1 || n.length > 3 || (n[1] ?? 0) >= 60 || (n[2] ?? 0) >= 60) return NaN;
    return (n[0] ?? NaN) + (n[1] ?? 0) / 60 + (n[2] ?? 0) / 3600;
  });
  const v = { [p.c]: deg[0] ?? NaN, [q.c]: deg[1] ?? NaN };
  return point(v.N ?? -(v.S ?? NaN), v.E ?? -(v.W ?? NaN));
}

/** The point inside a Google, Apple, OpenStreetMap, Bing or geo: link. It reads the text; it never opens the link. */
export function link(text: string): Place | null {
  const t = text.trim();
  if (!/^(https?:\/\/|geo:|www\.|maps\.|(google|openstreetmap|osm)\.)/i.test(t)) return null;
  let u = t.replace(/\+/g, " ");
  try {
    u = decodeURIComponent(u);
  } catch {
    // a stray % stays as it is
  }
  const named = /\/place\/([^/@?]+)/.exec(u)?.[1]?.trim();
  const name = named && !coordinates(named) ? named.slice(0, 80) : undefined;
  const N = String.raw`([-+]?\d{1,3}(?:\.\d+)?)`;
  const forms = [
    String.raw`!3d${N}!4d${N}`, // Google: the pin itself, before the middle of the view
    String.raw`[?&#]mlat=${N}&(?:amp;)?mlon=${N}`,
    String.raw`[?&](?:coordinate|ll|q|query|destination|daddr|center|sll|loc|near)=(?:loc:)?\s*${N}\s*,\s*${N}`,
    String.raw`@${N},\s*${N}`,
    String.raw`#map=[\d.]+\/${N}\/${N}`,
    String.raw`[?&]cp=${N}~${N}`,
    String.raw`[?&#]lat(?:itude)?=${N}&(?:amp;)?(?:lon|lng|longitude)=${N}`,
    String.raw`^geo:${N},${N}`,
    String.raw`\/(?:search|dir|place)\/(?:[^/]*\/)?\s*${N}\s*,\s*${N}`,
  ];
  for (const f of forms) {
    const m = new RegExp(f, "i").exec(u);
    if (m) {
      const p = point(num(m[1] ?? ""), num(m[2] ?? ""), name);
      if (p) return p;
    }
  }
  return null;
}

const PLUS = "23456789CFGHJMPQRVWX";

/** Degrees of the middle of a full plus code (8 to 11 digits). */
function plus(code: string): { lat: number; lon: number } | null {
  const c = code.replace("+", "").toUpperCase();
  let lat = -90, lon = -180, h = 400, w = 400;
  for (let i = 0; i < Math.min(c.length, 10); i += 2) {
    const a = PLUS.indexOf(c[i] ?? "?"), b = PLUS.indexOf(c[i + 1] ?? "?");
    if (a < 0 || b < 0) return null;
    h /= 20;
    w /= 20;
    lat += a * h;
    lon += b * w;
  }
  if (c.length > 10) {
    const k = PLUS.indexOf(c[10] ?? "?");
    if (k < 0) return null;
    h /= 5;
    w /= 4;
    lat += Math.floor(k / 4) * h;
    lon += (k % 4) * w;
  }
  return { lat: lat + h / 2, lon: lon + w / 2 };
}

// ---- the files ------------------------------------------------------------------------------------------------------

const DIGITS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_";
const VALUE = new Uint8Array(128);
for (let i = 0; i < 64; i++) VALUE[DIGITS.charCodeAt(i)] = i;

function digits(g: string, at: number, width: number): number {
  let v = 0;
  for (let i = at; i < at + width; i++) v = v * 64 + (VALUE[g.charCodeAt(i)] ?? 0);
  return v;
}

function lower(list: string[], key: string): number {
  let a = 0, b = list.length;
  while (a < b) {
    const m = (a + b) >> 1;
    if ((list[m] ?? "") < key) a = m + 1;
    else b = m;
  }
  return a;
}

function km(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * R) / 2) ** 2 + Math.cos(a.lat * R) * Math.cos(b.lat * R) * Math.sin(((b.lon - a.lon) * R) / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** Edits between two words, a swap of neighbours counting as one; `most` + 1 when there are more. */
function edits(a: string, b: string, most: number): number {
  if (Math.abs(a.length - b.length) > most) return most + 1;
  let old: number[] = [], prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    let least = i;
    for (let j = 1; j <= b.length; j++) {
      const same = a[i - 1] === b[j - 1] ? 0 : 1;
      let v = Math.min((prev[j] ?? 0) + 1, (row[j - 1] ?? 0) + 1, (prev[j - 1] ?? 0) + same);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, (old[j - 2] ?? 0) + 1);
      row.push(v);
      if (v < least) least = v;
    }
    if (least > most) return most + 1;
    old = prev;
    prev = row;
  }
  return prev[b.length] ?? most + 1;
}

export class Search {
  private readonly base: string;
  private readonly pages = new Map<string, Promise<Page | null>>();
  private man: Promise<Manifest | null> | undefined;
  private names: Promise<string[]> | undefined;

  constructor(base: string) {
    this.base = base.endsWith("/") ? base : base + "/";
  }

  /** Reads the two small files that every search needs. Call it when the box gets the focus. */
  async warm(): Promise<void> {
    await Promise.all([this.manifest(), this.page("top.json")]);
  }

  private json(path: string): Promise<unknown> {
    return json(this.base + path);
  }

  private manifest(): Promise<Manifest | null> {
    this.man ??= this.json("manifest.json").then((m) => m as Manifest).catch(() => {
      this.man = undefined; // the next key tries again
      return null;
    });
    return this.man;
  }

  private page(path: string): Promise<Page | null> {
    let p = this.pages.get(path);
    if (p) {
      this.pages.delete(path); // to the young end
    } else {
      p = this.json(path).then((x) => {
        const d = x as Shard;
        const inner = new Uint8Array(d.n.length);
        const keys = d.n.map((n, i) => {
          const k = d.q[i];
          if (k === undefined) return norm(n);
          if (!k.startsWith("~")) return k;
          inner[i] = 1;
          return k.slice(1);
        });
        return { d, keys, inner, words: new Array<Set<string> | undefined>(d.w.length) };
      }).catch(() => {
        this.pages.delete(path);
        return null;
      });
    }
    this.pages.set(path, p);
    if (this.pages.size > KEEP) for (const k of this.pages.keys()) if (k !== "top.json") { this.pages.delete(k); break; }
    return p;
  }

  /** The pages that hold the keys that start with `key`: all of them where they are few, else the best and the first. */
  private async holding(key: string, man: Manifest): Promise<Page[]> {
    const a = Math.max(0, lower(man.starts, key) - 1);
    const b = Math.max(a, lower(man.starts, key + "\uffff") - 1);
    const file = (dir: string, i: number) => `${dir}/${Math.floor(i / 100)}/${i}.json`;
    let want: string[] = [];
    const h = b - a >= 2 ? lower(man.heads, key) : -1;
    if (h >= 0 && man.heads[h] === key) {
      want = [file("h", h)];
      if (key.length > 2) want.push(file("s", a), file("s", a + 1)); // the exact name stands first in the row
    } else for (let i = a; i <= Math.min(b, a + 3); i++) want.push(file("s", i));
    return (await Promise.all(want.map((w) => this.page(w)))).filter((p) => p !== null);
  }

  private place(p: Page, i: number, man: Manifest): Place {
    const d = p.d;
    const r = d.r[i];
    const [town, region, country] = this.stands(p, i, man);
    const out: Place = {
      name: d.n[i] ?? "", where: [...new Set([town, region, country])].filter((x) => x !== "").join(", "), kind: man.kinds[digits(d.g, i * 16 + 12, 2)] ?? "place",
      lat: Math.round(digits(d.g, i * 16, 5) - 9e6) / 1e5, lon: Math.round(digits(d.g, i * 16 + 5, 5) - 18e6) / 1e5, score: digits(d.g, i * 16 + 14, 2),
    };
    if (r) out.radius = r * 100;
    return out;
  }

  /** Town, region and country to show, then all the words that a query may name them by. */
  private stands(p: Page, i: number, man: Manifest): [string, string, string, string] {
    const w = p.d.w[digits(p.d.g, i * 16 + 10, 2)] ?? "";
    if (w === "") return ["", "", "", ""];
    let town = "", at = 0, region = true;
    if (typeof w === "number") {
      at = w < 0 ? -w - 1 : w;
      region = w >= 0;
    } else {
      const cut = w.lastIndexOf("|");
      town = w.slice(0, cut);
      at = Number(w.slice(cut + 1));
      region = false;
    }
    const [r, land, more] = man.regions[at] ?? ["", -1, ""];
    const [c, also] = man.countries[land] ?? ["", ""];
    return [town, region ? r : "", c, `${town} ${r} ${c} ${more} ${also}`];
  }

  /** The words around a place: what stands under its name, and other names of its country and region. */
  private around(p: Page, i: number, man: Manifest): Set<string> {
    return (p.words[digits(p.d.g, i * 16 + 10, 2)] ??= new Set(norm(this.stands(p, i, man)[3]).split(" ")));
  }

  /** Known names a slip of the finger away, the nearest and best known first. */
  private async alike(q: string): Promise<[string, number][]> {
    this.names ??= this.json("names.json").then((x) => x as string[]).catch(() => {
      this.names = undefined;
      return [];
    });
    const most = q.length > 7 ? 2 : 1;
    const near: [string, number][] = [];
    for (const key of await this.names) {
      const e = edits(q, key, most);
      if (e > 0 && e <= most) near.push([key, e]);
    }
    return near.sort((a, b) => a[1] - b[1]).slice(0, 4); // the file is in order of fame, and the sort keeps it
  }

  /** The best known places, to be written on a map. */
  async famous(): Promise<Place[]> {
    const [man, top] = await Promise.all([this.manifest(), this.page("top.json")]);
    if (!man || !top) return [];
    const out = new Map<string, Place>();
    for (let i = 0; i < top.d.n.length; i++) {
      const p = this.place(top, i, man), id = `${p.name}|${p.lat.toFixed(1)}|${p.lon.toFixed(1)}`;
      if (!out.has(id)) out.set(id, p);
    }
    return [...out.values()].sort((a, b) => b.score - a.score);
  }

  /** The best eight for what is typed so far. */
  async find(text: string, near?: { lat: number; lon: number }): Promise<Place[]> {
    const pasted = link(text) ?? coordinates(text);
    if (pasted) return [pasted];
    if (/^\s*(https?:\/\/|geo:)/i.test(text)) return [];
    const code = /^\s*([23456789CFGHJMPQRVWX]{4,8}\+[23456789CFGHJMPQRVWX]{2,3})(?:[\s,]+(.+))?$/i.exec(text);
    if (code?.[1]) return this.coded(code[1], code[2], near);

    const [man, top] = await Promise.all([this.manifest(), this.page("top.json")]);
    if (!man) return [];
    const q = norm(text.slice(0, 120));
    if (q === "") {
      const best = new Map<string, Place>();
      if (top) for (let i = 0; best.size < 8 && i < top.d.n.length; i++) best.set(top.d.n[i] ?? "", this.place(top, i, man));
      return [...best.values()];
    }

    const words = q.split(" "), typed = text.trim().toLowerCase();
    const open = /[\s,]$/.test(text) ? "" : words[words.length - 1] ?? ""; // the word still being typed
    const whole = new Map<string, Hit>(), part = new Map<string, Hit>();

    /** Every row of a page whose key starts with words[i..j); the words outside must stand around the place. */
    const take = (p: Page, i: number, j: number) => {
      const seg = words.slice(i, j).join(" ");
      const typing = j === words.length && open !== "";
      const rest = [...words.slice(0, i), ...words.slice(j)].filter((w) => !SMALL.has(w) || w === open);
      p.keys.forEach((key, x) => {
        if (!key.startsWith(seg)) return;
        const end = key.length === seg.length ? 2 : key[seg.length] === " " ? 1 : 0;
        if (end === 0 && !typing) return;
        let lost = 0;
        if (rest.length) {
          const about = this.around(p, x, man), own = key.slice(seg.length).split(" ");
          for (const w of rest) {
            if (about.has(w) || own.includes(w)) continue;
            if (w === open && [...about, ...own].some((v) => v.startsWith(w))) continue;
            lost++;
          }
        }
        const place = this.place(p, x, man);
        // half a query is worth showing for its first words, or for a well known town at its end: "some street new york"
        if (lost && (end !== 2 || p.inner[x] || lost > 2 || (i > 0 ? place.score < 60 || j < words.length : seg.length < 4 || PLAIN.has(seg)))) return;
        let points = place.score + (end === 2 ? (p.d.q[x] === undefined ? 28 : 16) : end === 1 ? 6 : 0) - (p.inner[x] ? 10 : 0) - (i > 0 ? (lost ? 40 : 3) : 0) - lost * 28;
        if (place.name.toLowerCase() === typed) points += 4; // accents and all
        if (near) points += 14 * Math.exp(-km(near, place) / 400);
        const into = lost ? part : whole;
        const id = `${place.name}|${place.lat}|${place.lon}`;
        if ((into.get(id)?.points ?? -1e9) < points) into.set(id, { place, points });
      });
    };
    const look = async (i: number, j: number) => {
      for (const p of await this.holding(words.slice(i, j).join(" "), man)) take(p, i, j);
    };

    const n = words.length;
    if (top) for (let j = n; j > 0; j--) take(top, 0, j);
    const jobs = [look(0, n)];
    for (let j = n - 1; j > 0 && j >= n - 5; j--) jobs.push(look(0, j)); // "paris texas": Paris, with Texas around it
    await Promise.all(jobs);
    if (n > 1 && best(whole) < 45) {
      const more: Promise<void>[] = []; // "paris eiffel tower", "rome trastevere"
      for (let i = 1; i < Math.min(n, 4); i++) for (let j = n; j > i && j >= n - 1; j--) more.push(look(i, j));
      await Promise.all(more);
    }
    if (best(whole) < 45) {
      const exact = [...whole.values()].some((h) => norm(h.place.name) === q) ? 28 : 0; // what was typed exists: guesses go below it
      const cut = text.indexOf(","); // "Izmayil, Ukraine": the slip is before the comma, and Ukraine must still be around
      const head = cut > 0 ? norm(text.slice(0, cut)) : q, tail = cut > 0 ? norm(text.slice(cut)).split(" ").filter((w) => w !== "") : [];
      if (head.length > 3) for (const [key, e] of await this.alike(head)) {
        for (const p of await this.holding(key, man)) p.keys.forEach((k, x) => {
          if (k !== key || p.inner[x]) return;
          if (tail.length) {
            const about = this.around(p, x, man);
            if (!tail.every((w) => about.has(w) || (w === open && [...about].some((v) => v.startsWith(w))))) return;
          }
          const place = this.place(p, x, man), id = `${place.name}|${place.lat}|${place.lon}`;
          if (place.score >= 40 && !whole.has(id)) whole.set(id, { place, points: place.score + 8 - 14 * e - exact });
        });
      }
    }
    const rank = (m: Map<string, Hit>) => [...m.values()].sort((a, b) => b.points - a.points);
    return [...rank(whole), ...(whole.size < 3 ? rank(part) : [])].slice(0, 8).map((h) => h.place);
  }

  /** "8FHJVFRR+X2", or a short "VFRR+X2 Rome" that needs the town after it. */
  private async coded(code: string, town: string | undefined, near?: { lat: number; lon: number }): Promise<Place[]> {
    const gap = 8 - code.indexOf("+");
    let at = gap ? null : plus(code);
    if (gap) {
      const ref = town ? (await this.find(town))[0] : near;
      if (!ref || gap % 2) return [];
      // the missing front is that of the place itself, or of the next cell where that one is nearer
      const cell = 20 ** (2 - gap / 2) ;
      let front = "", a = ref.lat + 90, b = ref.lon + 180;
      for (let i = 0, d = 20; i < gap; i += 2, d /= 20) {
        front += (PLUS[Math.floor(a / d)] ?? "2") + (PLUS[Math.floor(b / d)] ?? "2");
        a %= d;
        b %= d;
      }
      at = plus(front + code);
      if (at) {
        const near1 = (v: number, r: number) => (v - r > cell / 2 ? v - cell : r - v > cell / 2 ? v + cell : v);
        at = { lat: near1(at.lat, ref.lat), lon: near1(at.lon, ref.lon) };
      }
    }
    const p = at && point(at.lat, at.lon, code.toUpperCase());
    return p ? [p] : [];
  }
}

function best(m: Map<string, Hit>): number {
  let b = -Infinity;
  for (const h of m.values()) if (h.points > b) b = h.points;
  return b;
}

// ---- street addresses -----------------------------------------------------------------------------------------------

const asked = new Map<string, Promise<Place[]>>();

/**
 * Street addresses from Photon (komoot), a free public service on OpenStreetMap data. Call it when the person presses
 * Enter or picks "Search addresses", never while they type. Any failure is an empty list.
 */
export async function address(text: string): Promise<Place[]> {
  const q = text.trim().replace(/\s+/g, " ").slice(0, 200);
  if (q.length < 3) return [];
  let p = asked.get(q);
  if (!p) {
    p = photon(q);
    asked.set(q, p);
    if (asked.size > 50) for (const k of asked.keys()) { asked.delete(k); break; }
    p.then((r) => { if (!r.length) asked.delete(q); }, () => asked.delete(q));
  }
  return p.catch(() => []);
}

async function photon(q: string): Promise<Place[]> {
  const stop = new AbortController();
  const timer = setTimeout(() => stop.abort(), 7000);
  try {
    const r = await fetch(await moved(`https://photon.komoot.io/api/?q=${encodeURIComponent(q)}&limit=6`), { signal: stop.signal, credentials: "omit", referrerPolicy: "strict-origin-when-cross-origin" });
    if (!r.ok) throw new Error(String(r.status));
    return photonPlaces(await r.json());
  } finally {
    clearTimeout(timer);
  }
}

/** Photon answers with a GeoJSON FeatureCollection of points; every property may be missing. */
export function photonPlaces(answer: unknown): Place[] {
  const features = (answer as { features?: unknown } | null)?.features;
  if (!Array.isArray(features)) return [];
  const out: Place[] = [];
  const had = new Set<string>();
  for (const f of features as { geometry?: { coordinates?: unknown }; properties?: Record<string, unknown> | null }[]) {
    const c = f?.geometry?.coordinates;
    if (!Array.isArray(c) || typeof c[0] !== "number" || typeof c[1] !== "number") continue;
    const t = (k: string) => {
      const v = f.properties?.[k];
      return typeof v === "string" || typeof v === "number" ? String(v) : "";
    };
    // most of the world writes the number after the street; these write it before
    const front = ["US", "CA", "GB", "IE", "AU", "NZ", "FR", "ZA", "IN", "SG", "HK", "MY", "LU", "MC"].includes(t("countrycode").toUpperCase());
    const road = t("street") || (t("type") === "street" ? t("name") : "");
    const house = t("housenumber");
    const line = road && house ? (front ? `${house} ${road}` : `${road} ${house}`) : road;
    const name = t("name") || line || t("city") || t("state") || t("country");
    if (!name) continue;
    const where = [...new Set([line, t("district"), t("city") || t("county"), t("state"), t("country")])].filter((x) => x && x !== name);
    const p: Place = { name, where: where.join(", "), kind: (house ? "address" : t("type") === "street" ? "street" : t("osm_value") || "place").replace(/_/g, " "), lat: c[1], lon: c[0], score: 50 };
    const id = `${p.name}|${p.where}`;
    if (had.has(id)) continue;
    had.add(id);
    out.push(p);
  }
  return out;
}
