// What birds and beasts say, note by note: how the pitch of each syllable goes, how many harmonics it has, how it rasps. From
// what is written of their calls and what pictures of them (spectrograms) show. sound-who.ts says which kind has which.
import { between, pick, seconds, sing, type Note, type Peak, type Rand } from './sound-sums';

/** n notes one after another; `f` gives each, its time counted from the end of the last. */
function row(n: number, gap: number | ((i: number) => number), f: (i: number, u: number) => Omit<Note, 't'>, t = 0): Note[] {
  const out: Note[] = [];
  for (let i = 0; i < n; i++) { const q = f(i, n > 1 ? i / (n - 1) : 0); out.push({ t, ...q }); t += q.d + (typeof gap === 'number' ? gap : gap(i)); }
  return out;
}
/** So many of the same, each asked for by its number. */
const many = (n: number, f: (i: number) => Note[]): Note[] => Array.from({ length: n }, (_, i) => f(i)).flat();
const end = (n: readonly Note[]): number => n.reduce((m, q) => Math.max(m, q.t + q.d), 0);
const then = (a: Note[], gap: number, b: Note[]): Note[] => { const t = end(a) + gap; return [...a, ...b.map((q) => ({ ...q, t: q.t + t }))]; };
const times = (f: readonly number[], k: number): number[] => f.map((v) => v * k);

const GULL: Peak[] = [[1500, 0.6, 1], [2900, 0.5, 0.7]], CROW: Peak[] = [[1350, 0.5, 1], [2500, 0.4, 0.45]], NASAL: Peak[] = [[950, 0.45, 1], [2000, 0.4, 0.75], [3100, 0.3, 0.35]];
const FLUTE = [1, 0.12, 0.03], WHISTLE = [1, 0.05], REED = [1, 0.55, 0.35, 0.2, 0.1];

/** Notes that slide about between two pitches, hardly two alike: the stuff of a warbler's song. */
const warble = (r: Rand, n: number, lo: number, hi: number, d: [number, number], gap: [number, number], h: readonly number[] = WHISTLE): Note[] => {
  let f = between(r, lo, hi);
  return row(n, () => between(r, ...gap), () => {
    const to = lo * (hi / lo) ** r(), mid = Math.sqrt(f * to) * between(r, 0.8, 1.25), q = { d: between(r, ...d), f: [f, mid, to], h, g: between(r, 0.5, 1), a: 0.008, r: 0.015 };
    f = r() < 0.6 ? to : lo * (hi / lo) ** r();
    return q;
  });
};
const caws = (r: Rand, n: number, d: number, f: number, rough: [number, number], hiss: number, body: Peak[], gap: number): Note[] => row(n, () => gap * between(r, 0.85, 1.2), () => ({ d: d * between(r, 0.9, 1.1), f: times([0.86, 1.04, 1, 0.94, 0.8], f), h: 14, body, rough, hiss, a: 0.02, r: 0.07 }));

export const CALLS: Record<string, (r: Rand) => Note[]> = {
  // ---------------------------------------------------------------- by the water
  'gull-long': (r) => {
    const p = between(r, 0.92, 1.08), q = { h: 8, body: GULL, bare: 0.3, rough: [68, 0.16] as const, hiss: 0.05 };
    const low = row(2, 0.12, () => ({ d: 0.34, f: times([560, 700, 690, 560], p), g: 0.45, ...q }));
    const long = then(low, 0.1, [{ t: 0, d: 0.78, f: times([640, 1020, 1200, 1180, 860], p), r: 0.06, ...q }]);
    return then(long, 0.07, row(6 + Math.floor(r() * 4), 0.075, (_, u) => ({ d: 0.29 - 0.05 * u, f: times([800, 1190, 1130, 760], p * (1 - 0.1 * u)), g: 1 - 0.45 * u, r: 0.05, ...q })));
  },
  'gull-mew': (r) => { const p = between(r, 0.88, 1.12); return row(1 + Math.floor(r() * 2.4), 0.25, () => ({ d: between(r, 0.42, 0.65), f: times([700, 1080, 1090, 930, 690], p), h: 8, body: GULL, bare: 0.3, hiss: 0.05, rough: [70, 0.12], r: 0.09 })); },
  'gull-ha': (r) => row(3 + Math.floor(r() * 2), 0.09, () => ({ d: 0.11, f: [520, 700, 640], h: 9, body: GULL, bare: 0.25, hiss: 0.12, rough: [75, 0.3], r: 0.04 })),
  'gull-small': (r) => { const p = between(r, 0.9, 1.12); return row(1 + Math.floor(r() * 3), () => between(r, 0.12, 0.3), () => ({ d: between(r, 0.22, 0.42), f: times([1200, 1750, 1680, 1150], p), h: 6, body: [[2600, 0.8, 1]], bare: 0.35, rough: [92, 0.5], hiss: 0.16, r: 0.06 })); },
  tern: (r) => many(1 + Math.floor(r() * 2), (i) => [{ t: i * 0.6, d: 0.17, f: [2500, 3700, 3600], h: [1, 0.5, 0.2], rough: [135, 0.6], hiss: 0.2 }, { t: i * 0.6 + 0.19, d: between(r, 0.18, 0.28), f: [3300, 2900, 2100], h: [1, 0.5, 0.2], rough: [120, 0.6], hiss: 0.2, r: 0.07 }] as Note[]),
  oystercatcher: (r) => row(5 + Math.floor(r() * 8), (i) => Math.max(0.05, 0.17 - i * 0.012), () => ({ d: 0.085, f: [2500, 3500, 3350, 2800], h: [1, 0.35, 0.12], a: 0.006 })),
  plover: (r) => [{ t: 0, d: between(r, 0.4, 0.55), f: [1850, 2080, 2050, 1780], h: FLUTE, e: [0.4, 1, 0.9, 0.3], r: 0.1 }],
  lapwing: (r) => row(5 + Math.floor(r() * 5), 0.055, (i) => ({ d: i % 2 ? 0.1 : 0.14, f: i % 2 ? [2500, 1700] : [1700, 2600, 2500], h: REED, rough: [110, 0.25] })),
  heron: (r) => row(1 + Math.floor(r() * 2), 0.5, () => ({ d: between(r, 0.32, 0.5), f: [230, 300, 270, 210], h: 16, body: [[820, 0.5, 1], [1900, 0.5, 0.6]], rough: [47, 0.75], hiss: 0.55, r: 0.12 })),
  cormorant: (r) => row(2, 0.2, () => ({ d: between(r, 0.4, 0.8), f: [130, 145, 120], h: 14, body: [[420, 0.6, 1], [1000, 0.5, 0.4]], rough: [24, 0.85], hiss: 0.4, r: 0.15 })),
  gannet: (r) => row(5 + Math.floor(r() * 4), 0.06, () => ({ d: 0.17, f: [260, 330, 260], h: 12, body: [[800, 0.6, 1], [1700, 0.5, 0.5]], rough: [58, 0.7], hiss: 0.45, g: between(r, 0.7, 1) })),
  penguin: (r) => row(5 + Math.floor(r() * 3), 0.08, (i, u) => ({ d: i % 2 ? 0.22 : 0.5, f: i % 2 ? [620, 760] : [260, 380, 360, 260], h: 12, body: [[700, 0.7, 1], [1600, 0.5, 0.6]], rough: [44, 0.5], hiss: i % 2 ? 0.7 : 0.2, g: 0.4 + 0.6 * Math.sin(Math.PI * (0.15 + 0.75 * u)) })),
  flamingo: (r) => row(2 + Math.floor(r() * 3), 0.16, (i) => ({ d: i % 2 ? 0.14 : 0.2, f: [330, 430, 360], h: 12, body: NASAL, rough: [52, 0.45], hiss: 0.2 })),
  ibis: (r) => row(1 + Math.floor(r() * 3), 0.3, () => ({ d: 0.26, f: [300, 370, 300], h: 12, body: [[700, 0.5, 1], [1500, 0.4, 0.5]], rough: [40, 0.5], hiss: 0.3 })),
  /** a stork has no voice: it claps its bill */
  stork: (r) => row(34 + Math.floor(r() * 18), (i) => 0.105 - Math.min(0.045, i * 0.002), (_, u) => ({ d: 0.022, f: [1150, 900], h: 3, body: [[1200, 0.8, 1], [2600, 0.5, 0.5]], hiss: 0.6, a: 0.0015, r: 0.018, g: 0.4 + 0.6 * Math.sin(Math.PI * Math.min(1, u + 0.12)) * between(r, 0.8, 1) })),

  // ---------------------------------------------------------------- crows and pigeons
  caw: (r) => caws(r, 2 + Math.floor(r() * 4), 0.3, between(r, 470, 560), [62, 0.35], 0.32, CROW, 0.24),
  kraa: (r) => caws(r, 3 + Math.floor(r() * 2), 0.38, between(r, 380, 450), [92, 0.6], 0.34, [[1150, 0.5, 1], [2100, 0.45, 0.5]], 0.3),
  rook: (r) => caws(r, 1 + Math.floor(r() * 3), 0.42, between(r, 360, 430), [78, 0.45], 0.45, [[980, 0.55, 1], [1900, 0.5, 0.4]], 0.4),
  kaa: (r) => caws(r, 3 + Math.floor(r() * 5), 0.22, between(r, 520, 640), [70, 0.4], 0.38, [[1600, 0.55, 1], [2900, 0.4, 0.5]], 0.17),
  raven: (r) => caws(r, 1 + Math.floor(r() * 3), 0.34, between(r, 270, 330), [36, 0.85], 0.3, [[860, 0.45, 1], [1650, 0.5, 0.45]], 0.34),
  chough: (r) => (r() < 0.5 ? row(2, 0.25, () => ({ d: 0.42, f: [2300, 3700, 3300, 2100], h: FLUTE, r: 0.1 })) : [{ t: 0, d: 0.5, f: [2700, 3000, 2600], h: FLUTE, rough: [31, 0.9] }]),
  nutcracker: (r) => row(2 + Math.floor(r() * 2), 0.16, () => ({ d: 0.3, f: [900, 1000, 900], h: 6, body: [[2400, 0.7, 1]], rough: [66, 0.9], hiss: 0.6 })),
  /** the Australian magpie sings with two voices at once */
  carol: (r) => { const one = warble(r, 12, 700, 1900, [0.09, 0.34], [0.0, 0.05], [1, 0.3, 0.12]); return [...one, ...one.filter(() => r() < 0.6).map((q) => ({ ...q, f: times(q.f as number[], pick(r, [1.26, 1.41, 1.68])), g: 0.4, vib: [24, 0.02] as const }))]; },
  magpie: (r) => row(8 + Math.floor(r() * 7), 0.048, () => ({ d: 0.048, f: [1300, 1700, 1300], h: 5, body: [[2700, 0.8, 1]], bare: 0.2, hiss: 0.62, a: 0.004, r: 0.02, g: between(r, 0.75, 1) })),
  jay: (r) => row(3 + Math.floor(r() * 4), 0.11, () => ({ d: 0.13, f: [1500, 1800, 1500], h: 5, body: [[3100, 0.7, 1]], bare: 0.2, rough: [105, 0.6], hiss: 0.5 })),
  chow: (r) => row(2 + Math.floor(r() * 2), 0.15, () => ({ d: 0.17, f: [1500, 2200, 1350], h: REED })),
  pigeon: (r) => { const p = between(r, 0.92, 1.1), h = [1, 0.16, 0.05]; return many(2, (i) => [{ t: i * 1.75, d: 0.36, f: times([250, 330, 315], p), h, rough: [27, 0.5], a: 0.06, r: 0.08, g: 0.7 }, { t: i * 1.75 + 0.4, d: 0.24, f: times([330, 390, 340], p), h, rough: [25, 0.55], a: 0.03 }, { t: i * 1.75 + 0.7, d: 0.55, f: times([310, 360, 340, 270], p), h, a: 0.05, r: 0.2, g: 0.85 }] as Note[]); },
  woodpigeon: (r) => {
    const p = between(r, 0.94, 1.07), one: [number, number, number][] = [[0, 0.24, 430], [0.3, 0.52, 500], [0.9, 0.46, 470], [1.52, 0.2, 460], [1.78, 0.3, 440]];
    return [...Array.from({ length: 3 }, (_, i) => one.map(([t, d, f]) => ({ t: t + i * 2.35, d, f: times([f * 0.96, f, f * 0.95], p), h: [1, 0.12, 0.04], hiss: 0.05, a: 0.05, r: 0.09 }))).flat(), { t: 7.05, d: 0.18, f: times([430, 420], p), h: [1, 0.1], a: 0.04 }];
  },
  collared: (r) => { const p = between(r, 0.95, 1.06), one: [number, number, number][] = [[0, 0.26, 490], [0.32, 0.55, 570], [0.95, 0.2, 480]]; return Array.from({ length: 4 }, (_, i) => one.map(([t, d, f]) => ({ t: t + i * 1.35, d, f: times([f * 0.94, f, f * 0.93], p), h: [1, 0.2, 0.06], rough: [55, 0.12] as const, a: 0.035, r: 0.07 }))).flat(); },
  purr: (r) => row(3, 0.14, () => ({ d: between(r, 0.6, 0.85), f: [560, 640, 580], h: [1, 0.2, 0.05], rough: [27, 0.85], a: 0.08, r: 0.1 })),
  laughing: (r) => { const p = between(r, 0.94, 1.08); return row(5 + Math.floor(r() * 2), (i) => [0.09, 0.06, 0.05, 0.05, 0.09, 0.1][i], (i) => ({ d: [0.13, 0.16, 0.1, 0.1, 0.17, 0.2, 0.2][i], f: times([[520, 560], [600, 680, 640], [650, 690], [660, 680], [600, 560], [560, 500], [540, 500]][i], p), h: [1, 0.15], a: 0.02, r: 0.04 })); },
  zebradove: (r) => row(8 + Math.floor(r() * 4), (i) => 0.11 - i * 0.006, () => ({ d: 0.085, f: [840, 980, 860], h: FLUTE, rough: [60, 0.3] })),
  whoop: () => row(2, 0.4, () => ({ d: 0.3, f: [380, 520, 420], h: [1, 0.1], a: 0.05, r: 0.1 })),

  // ---------------------------------------------------------------- small birds
  sparrow: (r) => { const p = between(r, 0.9, 1.12); return row(1 + Math.floor(r() * 5), () => between(r, 0.12, 0.42), () => { const top = between(r, 4300, 5700) * p; return { d: between(r, 0.075, 0.13), f: [between(r, 2500, 3300) * p, top, top * 0.92, between(r, 2400, 3100) * p], h: [1, 0.3, 0.1], g: between(r, 0.6, 1), hiss: 0.03, a: 0.008, r: 0.02 }; }); },
  treesparrow: (r) => row(2 + Math.floor(r() * 5), () => between(r, 0.07, 0.2), () => ({ d: 0.05, f: r() < 0.4 ? [3100, 5200] : [5600, 3600, 3000], h: [1, 0.35, 0.1], a: 0.004, r: 0.015 })),
  rufous: () => then([{ t: 0, d: 0.32, f: [4300, 3900, 3500], h: WHISTLE }, { t: 0.36, d: 0.3, f: [3500, 4500, 4600], h: WHISTLE }], 0.05, row(9, 0.045, () => ({ d: 0.05, f: [4500, 3000], h: WHISTLE }))),
  junco: (r) => { const f = between(r, 4000, 5000); return row(14 + Math.floor(r() * 8), 0.028, (_, u) => ({ d: 0.044, f: [f * 1.12, f * 0.86, f * 0.95], h: WHISTLE, g: 0.4 + 0.6 * Math.sin(Math.PI * Math.min(0.9, u + 0.15)), a: 0.005, r: 0.012 })); },
  chaffinch: (r) => { const p = between(r, 0.94, 1.07); return then(then(row(7, 0.055, (i) => ({ d: 0.075, f: times([5200 - i * 60, 3300 - i * 40], p), h: WHISTLE, g: 0.4 + i * 0.05 })), 0.04, row(8, 0.03, (i) => ({ d: 0.062, f: times([4600 - i * 60, 2500 - i * 30], p), h: WHISTLE, g: 0.8 }))), 0.03, [{ t: 0, d: 0.13, f: times([2300, 2500], p), h: FLUTE }, { t: 0.15, d: 0.11, f: times([2600, 5600, 4800], p), h: WHISTLE }, { t: 0.27, d: 0.16, f: times([4900, 2500, 2200], p), h: FLUTE }]); },
  whitecrown: (r) => { const p = between(r, 0.95, 1.06); return then([{ t: 0, d: 0.42, f: times([3350, 3380], p), h: WHISTLE, a: 0.04 }, { t: 0.47, d: 0.26, f: times([4150, 4130], p), h: WHISTLE }, { t: 0.78, d: 0.3, f: times([3900, 3700], p), h: WHISTLE, rough: [104, 0.85] }], 0.04, row(5, 0.04, () => ({ d: 0.085, f: times([5400, 2700], p), h: WHISTLE }))); },
  /** the European robin: thin, high and sad, no two verses alike */
  robin: (r) => { const a = warble(r, 5, 2600, 5200, [0.09, 0.26], [0.01, 0.06]), t = between(r, 4800, 6900); return then(then(a, 0.04, row(4 + Math.floor(r() * 7), 0.022, () => ({ d: 0.042, f: [t * 1.1, t * 0.85], h: WHISTLE, g: 0.6 }))), 0.05, warble(r, 4, 2300, 6200, [0.05, 0.22], [0.01, 0.05])); },
  redstart: (r) => then(then(row(6, 0.05, () => ({ d: 0.06, f: [4800, 3900], h: WHISTLE })), 0.25, [{ t: 0, d: 0.65, f: [4200, 4400], h: 2, body: [[4500, 0.6, 1]], hiss: 0.9, rough: [44, 0.95], g: 0.8 }]), 0.05, row(4, 0.04, () => ({ d: 0.09, f: [between(r, 3000, 5000), between(r, 2500, 4500)], h: WHISTLE }))),
  warble: (r) => warble(r, 14 + Math.floor(r() * 9), 2300, 5600, [0.045, 0.17], [0.005, 0.045]),
  reel: (r) => row(30 + Math.floor(r() * 12), 0.022, (i, u) => ({ d: 0.045, f: [5200 + 2200 * Math.sin(i * 0.9 + u * 3), 7200, 5400], h: WHISTLE, g: 0.35 + 0.65 * u })),
  wagtail: (r) => many(1 + Math.floor(r() * 2), (i) => [{ t: i * 0.42, d: 0.055, f: [5900, 4300], h: [1, 0.2] }, { t: i * 0.42 + 0.085, d: 0.075, f: [4200, 6300, 3900], h: [1, 0.2] }] as Note[]),
  swift: (r) => { const p = between(r, 0.92, 1.08); return [{ t: 0, d: between(r, 0.8, 1.5), f: times([4300, 5700, 5500, 5800, 5400, 4400], p), h: [1, 0.35, 0.1], vib: [31, 0.022], rough: [118, 0.5], hiss: 0.08, a: 0.1, r: 0.25, e: [0.3, 1, 1, 0.8, 0.3] }]; },
  swallow: (r) => then(warble(r, 15, 2700, 6300, [0.035, 0.09], [0.008, 0.04], [1, 0.25]), 0.03, row(13, 0.02, () => ({ d: 0.022, f: [2700, 2300], h: [1, 0.5, 0.3], a: 0.003, r: 0.01 }))),

  // ---------------------------------------------------------------- the thrush's cousins
  /** a blackbird: a few slow fluted notes, then a scribble it seems to be ashamed of */
  blackbird: (r) => then(row(4 + Math.floor(r() * 4), () => between(r, 0.02, 0.08), () => { const a = between(r, 1500, 2700); return { d: between(r, 0.13, 0.36), f: [a, a * between(r, 0.82, 1.2), a * between(r, 0.8, 1.25)], h: FLUTE, a: 0.02, r: 0.04, vib: r() < 0.25 ? [19, 0.03] : undefined, g: between(r, 0.75, 1) }; }), 0.05, warble(r, 6, 3600, 7200, [0.03, 0.07], [0.01, 0.03]).map((q) => ({ ...q, g: (q.g ?? 1) * 0.28 }))),
  /** the American robin: cheerily, cheer up, cheerio */
  cheerily: (r) => { let all: Note[] = []; for (let p = 0, n = 4 + Math.floor(r() * 4); p < n; p++) all = then(all, p ? between(r, 0.28, 0.5) : 0, row(2 + Math.floor(r() * 2), 0.035, () => { const a = between(r, 1900, 2600), up = r() < 0.5; return { d: between(r, 0.12, 0.2), f: up ? [a, a * 1.35, a * 1.2] : [a * 1.4, a * 1.1, a * 0.95], h: FLUTE, a: 0.02, r: 0.03, vib: r() < 0.3 ? [27, 0.03] : undefined }; })); return all; },
  mocker: (r) => { let all: Note[] = []; for (let p = 0, n = 3 + Math.floor(r() * 2); p < n; p++) { const m = warble(r, 1 + Math.floor(r() * 3), 1700, 4600, [0.06, 0.18], [0.01, 0.05], pick(r, [WHISTLE, FLUTE, [1, 0.4, 0.25]])), gap = between(r, 0.05, 0.13); for (let k = 0, c = 3 + Math.floor(r() * 3); k < c; k++) all = then(all, k ? gap : 0.22, m); } return all; },
  kiskadee: () => [{ t: 0, d: 0.17, f: [2100, 3300, 3000], h: REED, rough: [130, 0.25] }, { t: 0.2, d: 0.1, f: [2700, 2200], h: REED }, { t: 0.34, d: 0.4, f: [2700, 3700, 3300, 2100], h: REED, rough: [120, 0.25], r: 0.08 }],
  bulbul: (r) => warble(r, 5 + Math.floor(r() * 3), 1500, 2900, [0.07, 0.16], [0.02, 0.06], [1, 0.25, 0.1]),
  miner: (r) => row(5 + Math.floor(r() * 7), 0.1, () => ({ d: 0.115, f: [2300, 2950, 2700], h: [1, 0.5, 0.25, 0.1], rough: [95, 0.12] })),
  shriek: (r) => many(2 + Math.floor(r() * 2), (i) => [{ t: i * 0.85, d: 0.32, f: [2500, 3700, 3500, 3300], h: [1, 0.45, 0.25], rough: [140, 0.3] }, { t: i * 0.85 + 0.35, d: 0.26, f: [3300, 2900, 2300], h: [1, 0.45, 0.2], rough: [120, 0.3] }] as Note[]),
  creak: () => [{ t: 0, d: 0.1, f: [1500, 1400], h: REED }, { t: 0.12, d: 0.42, f: [1700, 2600, 4300], h: [1, 0.4], hiss: 0.45, rough: [88, 0.4], e: [0.5, 1, 0.7, 0.2] }],
  spreeoo: () => [{ t: 0, d: 0.24, f: [1900, 2900, 2800], h: FLUTE }, { t: 0.27, d: 0.42, f: [2800, 2200, 1750], h: FLUTE, r: 0.12 }],
  starling: (r) => then(then([{ t: 0, d: 0.75, f: pick(r, [[1700, 4300, 2100], [5200, 2600, 1500], [1500, 2900, 1700]]), h: FLUTE, a: 0.05, r: 0.1 }], 0.12, row(12, 0.032, () => ({ d: 0.018, f: [2600, 2000], h: [1, 0.6, 0.4], hiss: 0.45, a: 0.002, r: 0.012, g: 0.6 }))), 0.06, warble(r, 16, 2600, 7000, [0.03, 0.09], [0.01, 0.03], [1, 0.3]).map((q) => ({ ...q, g: (q.g ?? 1) * 0.6 }))),
  myna: (r) => { let all: Note[] = []; for (let p = 0; p < 3; p++) { const m = pick(r, [[{ t: 0, d: 0.13, f: [900, 1200, 1000], h: REED, rough: [60, 0.6], hiss: 0.2 }], warble(r, 2, 1700, 3400, [0.09, 0.2], [0.02, 0.05], FLUTE), [{ t: 0, d: 0.07, f: [2400, 1500], h: REED }]] as Note[][]); for (let k = 0; k < 2 + Math.floor(r() * 2); k++) all = then(all, 0.08, m); } return all; },

  // ---------------------------------------------------------------- parrots, and one that laughs
  parakeet: (r) => { const p = between(r, 0.92, 1.12); return row(3 + Math.floor(r() * 5), () => between(r, 0.08, 0.26), () => ({ d: between(r, 0.1, 0.16), f: times([2300, 3200, 3000, 2100], p), h: [1, 0.7, 0.4, 0.2], rough: [170, 0.35], hiss: 0.08, a: 0.008 })); },
  macaw: (r) => row(1 + Math.floor(r() * 3), 0.25, () => ({ d: between(r, 0.4, 0.65), f: [620, 830, 780, 600], h: 10, body: [[1700, 0.7, 1], [3200, 0.4, 0.5]], rough: [57, 0.55], hiss: 0.42, r: 0.1 })),
  cockatoo: (r) => row(1 + Math.floor(r() * 2), 0.35, () => ({ d: between(r, 0.55, 0.9), f: [1100, 1650, 1580, 1250, 900], h: 6, body: [[2500, 0.7, 1]], bare: 0.35, rough: [84, 0.6], hiss: 0.42, r: 0.16 })),
  galah: (r) => row(2 + Math.floor(r() * 3), 0.13, () => ({ d: 0.15, f: [1600, 2500, 2300, 1700], h: [1, 0.6, 0.45, 0.2], rough: [100, 0.2] })),
  kea: (r) => [{ t: 0, d: between(r, 0.6, 0.85), f: [2300, 3200, 3000, 2200, 1500], h: [1, 0.5, 0.25], rough: [62, 0.35], hiss: 0.12, r: 0.12 }],
  kookaburra: (r) => { const p = between(r, 0.95, 1.06), b: Peak[] = [[1500, 0.6, 1], [2700, 0.5, 0.5]]; return then(row(8, 0.05, (i) => ({ d: 0.13, f: times([420, 540 + i * 25, 460], p), h: 7, body: b, bare: 0.4, g: 0.3 + i * 0.05 })), 0.04, [...row(17, 0.06, (_, u) => ({ d: 0.155, f: times([720, 1150 + 480 * Math.sin(Math.PI * u), 800], p), h: 7, body: b, bare: 0.3, rough: [82, 0.3] as const, hiss: 0.1, g: 0.65 + 0.35 * Math.sin(Math.PI * u) })), ...row(6, 0.09, (i) => ({ d: 0.17, f: times([600, 780 - i * 30, 520], p), h: 6, body: b, bare: 0.4, g: 0.7 - i * 0.09 }), 3.85)]); },

  // ---------------------------------------------------------------- on ponds and rivers
  quack: (r) => { const p = between(r, 0.9, 1.1), n = 4 + Math.floor(r() * 5); return row(n, 0.075, (_, u) => ({ d: 0.2 - 0.08 * u, f: times([215, 262, 240, 205], p), h: 22, body: NASAL, bare: 0.08, rough: [58, 0.15], hiss: 0.1, a: 0.015, r: 0.05, g: 1 - 0.6 * u })); },
  whistduck: () => [{ t: 0, d: 0.14, f: [3500, 4200], h: FLUTE, hiss: 0.1 }, { t: 0.17, d: 0.1, f: [4300, 4000], h: FLUTE }, { t: 0.3, d: 0.36, f: [4000, 4900, 4200, 3100], h: FLUTE, hiss: 0.1, r: 0.1 }],
  honk: (r) => many(1 + Math.floor(r() * 3), (i) => { const p = between(r, 0.92, 1.08), t = i * 0.62 + r() * 0.08; return [{ t, d: 0.11, f: times([300, 350], p), h: 14, body: [[900, 0.6, 1], [1900, 0.5, 0.4]], bare: 0.15, r: 0.015, g: 0.55 }, { t: t + 0.1, d: 0.25, f: times([540, 640, 610, 490], p), h: 9, body: [[1200, 0.7, 1], [2500, 0.4, 0.4]], bare: 0.25, hiss: 0.06, a: 0.015, r: 0.07 }] as Note[]; }),
  greylag: (r) => row(3 + Math.floor(r() * 3), 0.07, (i) => ({ d: i ? 0.13 : 0.24, f: i ? [470, 560, 440] : [360, 540, 480], h: 12, body: NASAL, rough: [66, 0.3], hiss: 0.12, g: i ? 0.8 : 1 })),
  swan: (r) => row(1 + Math.floor(r() * 2), 0.18, () => ({ d: 0.34, f: [300, 390, 380, 310], h: 10, body: [[720, 0.6, 1], [1400, 0.4, 0.4]], bare: 0.2, r: 0.08 })),
  coot: (r) => row(1 + Math.floor(r() * 3), () => between(r, 0.2, 0.5), () => ({ d: 0.07, f: [800, 1150, 780], h: 8, body: [[2200, 0.7, 1]], bare: 0.4, hiss: 0.12, a: 0.004 })),
  moorhen: () => [{ t: 0, d: 0.26, f: [700, 980, 760], h: 8, body: [[1900, 0.7, 1]], bare: 0.3, rough: [41, 0.85], hiss: 0.12 }],
  loon: (r) => (r() < 0.6 ? [{ t: 0, d: 0.5, f: [560, 620, 640], h: [1, 0.12, 0.05], a: 0.12, g: 0.7, r: 0.02 }, { t: 0.49, d: 1.2, f: [820, 960, 960, 900], h: [1, 0.15, 0.06], a: 0.04, r: 0.05 }, { t: 1.67, d: 0.55, f: [700, 620, 590], h: [1, 0.12], r: 0.3, g: 0.7 }] : row(2, 0.1, () => ({ d: 0.85, f: [800, 1150, 1250, 1000], h: [1, 0.18, 0.06], vib: [9, 0.13], a: 0.05, r: 0.15 }))),
  eider: () => [{ t: 0, d: 0.8, f: [360, 420, 570, 540, 400], h: [1, 0.2, 0.06], a: 0.12, r: 0.25, e: [0.3, 0.7, 1, 0.8, 0.3] }],

  // ---------------------------------------------------------------- hunters
  /** the red-tailed hawk, which films lend to every eagle */
  redtail: (r) => { const p = between(r, 0.94, 1.06); return [{ t: 0, d: between(r, 1.9, 2.5), f: times([2200, 3250, 3150, 2850, 2400, 1950, 1600], p), h: [1, 0.55, 0.25], rough: [165, 0.35], hiss: 0.28, a: 0.03, r: 0.6, e: [0.7, 1, 0.95, 0.8, 0.5, 0.25] }]; },
  buzzard: (r) => { const p = between(r, 0.92, 1.08); return row(1 + Math.floor(r() * 2), 0.9, () => ({ d: 0.8, f: times([2300, 2850, 2600, 2050, 1650], p), h: [1, 0.35, 0.15], hiss: 0.05, r: 0.25, e: [0.6, 1, 0.8, 0.5, 0.2] })); },
  bald: (r) => then(row(2, 0.13, () => ({ d: 0.12, f: [2700, 3400, 2900], h: FLUTE, hiss: 0.06 })), 0.1, row(6 + Math.floor(r() * 4), 0.055, (_, u) => ({ d: 0.085, f: times([3200, 3900, 3100], 1 - 0.16 * u), h: FLUTE, hiss: 0.06, g: 1 - 0.55 * u }))),
  yelp: (r) => row(2 + Math.floor(r() * 3), 0.35, () => ({ d: 0.17, f: [1500, 2100, 1450], h: [1, 0.4, 0.15], hiss: 0.07 })),
  osprey: (r) => row(6 + Math.floor(r() * 5), 0.12, (_, u) => ({ d: 0.13, f: times([2150, 2900, 2600], 0.92 + 0.16 * Math.sin(Math.PI * u)), h: FLUTE, hiss: 0.04, g: 0.5 + 0.5 * Math.sin(Math.PI * Math.min(1, u + 0.2)) })),
  redkite: () => then([{ t: 0, d: 0.62, f: [2100, 2850, 2500, 2150], h: FLUTE, a: 0.05 }], 0.06, row(4, 0.05, () => ({ d: 0.15, f: [2350, 2900, 2300], h: FLUTE }))),
  blackkite: () => [{ t: 0, d: 0.3, f: [2500, 2900, 2850], h: FLUTE }, { t: 0.31, d: 1.15, f: [2850, 2700, 2450, 2100], h: FLUTE, vib: [11, 0.035], rough: [11, 0.6], r: 0.4 }],
  rattle: (r) => row(12 + Math.floor(r() * 6), 0.03, () => ({ d: 0.035, f: [1100, 900], h: 5, body: [[1700, 0.9, 1]], hiss: 0.65, a: 0.002 })),

  // ---------------------------------------------------------------- by night
  tawny: (r) => { const p = between(r, 0.94, 1.06), h = [1, 0.07, 0.02]; return [{ t: 0, d: 0.75, f: times([700, 830, 800, 700], p), h, a: 0.12, r: 0.25 }, { t: 2.6, d: 0.14, f: times([700, 740], p), h, a: 0.05, g: 0.4 }, { t: 3.0, d: 1.75, f: times([740, 850, 840, 800, 700], p), h, rough: [13, 0.55], a: 0.2, r: 0.6 }]; },
  horned: (r) => { const p = between(r, 0.9, 1.1), h = [1, 0.12, 0.03]; return [[0, 0.16], [0.24, 0.14], [0.55, 0.5], [1.4, 0.42], [2.15, 0.4]].map(([t, d]) => ({ t, d, f: times([300, 325, 305], p), h, a: 0.05, r: 0.1 })); },
  boobook: (r) => many(3 + Math.floor(r() * 3), (i) => [{ t: i * 1.15, d: 0.24, f: [690, 760, 720], h: [1, 0.06], a: 0.04, r: 0.06 }, { t: i * 1.15 + 0.3, d: 0.27, f: [580, 610, 540], h: [1, 0.06], a: 0.04, r: 0.09 }] as Note[]),
  scops: (r) => row(3, 2.3, () => ({ d: 0.26, f: times([1230, 1320, 1220], between(r, 0.99, 1.01)), h: WHISTLE, a: 0.04, r: 0.09 })),
  /** the screech owl's whinny */
  whinny: (r) => row(9, 0.1, (_, u) => ({ d: 0.1, f: [900 - 200 * u, 700 - 150 * u], h: [1, 0.1], g: 0.5 + 0.5 * Math.sin(Math.PI * u) * between(r, 0.9, 1), a: 0.02 })),

  // ---------------------------------------------------------------- on the ground
  grouse: () => then(row(3, 0.05, () => ({ d: 0.3, f: [92, 105, 95], h: 16, body: [[950, 0.6, 1], [1900, 0.5, 0.5]], rough: [30, 0.9], hiss: 0.3 })), 0.05, row(9, (i) => 0.05 + i * 0.008, (i) => ({ d: 0.055, f: [210, 180], h: 10, body: [[1100, 0.7, 1]], hiss: 0.3, a: 0.004, g: 1 - i * 0.06 }))),
  guinea: (r) => row(4 + Math.floor(r() * 4), 0.13, (i) => ({ d: i % 2 ? 0.2 : 0.1, f: i % 2 ? [1100, 1500, 2100] : [1200, 1000], h: REED, rough: [90, 0.4], hiss: 0.15 })),
  weka: (r) => row(5 + Math.floor(r() * 4), 0.12, () => ({ d: 0.32, f: [1100, 1900, 2150], h: [1, 0.35, 0.1], hiss: 0.05 })),
  baa: (r) => { const f = between(r, 170, 290); return [{ t: 0, d: between(r, 0.7, 1.15), f: times([0.92, 1.08, 1.03, 0.9], f), h: 24, body: [[720, 0.4, 1], [1500, 0.35, 0.8], [2700, 0.3, 0.4]], bare: 0.05, vib: [8.5, 0.035], rough: [8.5, 0.5], hiss: 0.1, a: 0.05, r: 0.2 }]; },
  moo: (r) => { const f = between(r, 88, 128); return [{ t: 0, d: 0.45, f: times([0.9, 1], f), h: 20, body: [[260, 0.7, 1]], bare: 0.02, a: 0.15, g: 0.5, r: 0.03 }, { t: 0.42, d: between(r, 1.1, 1.7), f: times([1.05, 1.5, 1.62, 1.35, 1], f), h: 26, body: [[420, 0.55, 1], [950, 0.45, 0.55], [2300, 0.35, 0.16]], bare: 0.02, hiss: 0.05, a: 0.12, r: 0.45 }]; },
  neigh: (r) => { const p = between(r, 0.92, 1.08); return [{ t: 0, d: 1.55, f: times([620, 1250, 1350, 1150, 850, 560], p), h: 8, body: [[1500, 0.8, 1], [3000, 0.5, 0.5]], bare: 0.2, vib: [11, 0.09], rough: [11, 0.6], hiss: 0.12, a: 0.06, r: 0.4 }]; },
  snort: () => [{ t: 0, d: 0.55, f: [90, 70], h: 6, body: [[500, 1, 1], [2200, 0.9, 0.6]], rough: [21, 0.8], hiss: 0.95, a: 0.02, r: 0.3 }],
  bark: (r) => { const f = between(r, 330, 620), n = 1 + Math.floor(r() * 4); return row(n, () => between(r, 0.18, 0.4), () => ({ d: between(r, 0.13, 0.19), f: times([0.8, 1.25, 1.05, 0.7], f), h: 12, body: [[f * 2.1, 0.6, 1], [f * 4.2, 0.6, 0.4]], bare: 0.12, hiss: 0.25, a: 0.008, r: 0.06 })); },
  howl: (r) => { const p = between(r, 0.9, 1.15); return then(row(3, 0.07, () => ({ d: 0.13, f: times([700, 1300, 800], p), h: REED, hiss: 0.06 })), 0.05, [{ t: 0, d: 2.2, f: times([600, 1100, 1220, 1190, 1130, 760], p), h: [1, 0.35, 0.15, 0.05], a: 0.1, r: 0.6, vib: [5, 0.01] }]); },
  roar: (r) => row(2 + Math.floor(r() * 3), 0.35, (i) => ({ d: i ? 0.75 : 1.9, f: [95, 150, 140, 105], h: 22, body: [[380, 0.5, 1], [900, 0.45, 0.6], [1900, 0.4, 0.2]], bare: 0.04, rough: [33, 0.5], hiss: 0.2, a: 0.1, r: 0.3 })),
  bugle: () => then([{ t: 0, d: 2.5, f: [380, 900, 1900, 2350, 2400, 2380, 1700], h: [1, 0.3, 0.1], a: 0.2, r: 0.15, hiss: 0.05 }], 0.15, row(4, 0.12, () => ({ d: 0.16, f: [160, 130], h: 14, body: [[600, 0.8, 1]], hiss: 0.3 }))),
  grunt: (r) => row(1 + Math.floor(r() * 2), 0.3, () => ({ d: between(r, 0.35, 0.7), f: [70, 82, 62], h: 22, body: [[210, 0.6, 1], [600, 0.6, 0.5]], bare: 0.03, rough: [26, 0.7], hiss: 0.3, a: 0.06, r: 0.2 })),
  gnu: (r) => row(2 + Math.floor(r() * 2), 0.18, () => ({ d: 0.22, f: [125, 145, 115], h: 18, body: [[380, 0.5, 1], [900, 0.5, 0.4]], bare: 0.03, rough: [40, 0.4], hiss: 0.12, a: 0.03, r: 0.1 })),
  zebra: (r) => row(4 + Math.floor(r() * 3), 0.13, (i) => ({ d: i % 2 ? 0.16 : 0.22, f: i % 2 ? [1100, 1500] : [500, 820, 560], h: REED, hiss: i % 2 ? 0.6 : 0.15, rough: [70, 0.3] })),
  camel: () => [{ t: 0, d: 1.9, f: [140, 210, 190, 170, 120], h: 22, body: [[480, 0.5, 1], [1300, 0.5, 0.5]], rough: [31, 0.6], hiss: 0.2, a: 0.15, r: 0.5 }],
  seal: (r) => [{ t: 0, d: between(r, 1.6, 2.6), f: [260, 420, 520, 480, 300], h: [1, 0.45, 0.25, 0.1, 0.05], hiss: 0.06, a: 0.3, r: 0.7, vib: [4, 0.012] }],
  sealion: (r) => row(5 + Math.floor(r() * 6), 0.13, () => ({ d: 0.19, f: [330, 460, 400, 330], h: 14, body: [[780, 0.6, 1], [1700, 0.6, 0.5]], bare: 0.1, rough: [61, 0.5], hiss: 0.2, a: 0.015, r: 0.05 })),
  marmot: (r) => row(1 + Math.floor(r() * 3), 0.35, () => ({ d: 0.17, f: [2300, 2950, 2850], h: [1, 0.12], a: 0.006, r: 0.03 })),
  gopher: (r) => row(3 + Math.floor(r() * 4), 0.16, () => ({ d: 0.05, f: [5200, 4200, 3300], h: WHISTLE, a: 0.004 })),
  squirrel: (r) => then(row(6 + Math.floor(r() * 6), 0.12, () => ({ d: 0.05, f: [1700, 1300], h: 5, body: [[3000, 0.9, 1]], hiss: 0.5, a: 0.003 })), 0.08, [{ t: 0, d: 0.6, f: [2300, 2600, 1900], h: [1, 0.5, 0.2], hiss: 0.4, rough: [70, 0.5], r: 0.25 }]),
  monkey: (r) => row(1 + Math.floor(r() * 3), 0.25, () => ({ d: between(r, 0.25, 0.45), f: [480, 640, 720, 600], h: [1, 0.6, 0.35, 0.15, 0.06], hiss: 0.05, a: 0.04, r: 0.1 })),
  fox: (r) => row(3, 0.22, () => ({ d: 0.22, f: [700, 1150, 900, 600], h: 7, body: [[1700, 0.7, 1]], bare: 0.2, rough: [75, 0.5], hiss: 0.35, g: between(r, 0.8, 1) })),
  meow: () => [{ t: 0, d: 0.75, f: [480, 720, 760, 640, 450], h: 10, body: [[1100, 0.6, 1], [2600, 0.5, 0.5]], bare: 0.2, a: 0.08, r: 0.25 }],
};

export function call(what: string, rate: number, r: Rand): Float32Array {
  const n = CALLS[what](r);
  return sing(seconds(end(n) + 0.06, rate), rate, n, r);
}
