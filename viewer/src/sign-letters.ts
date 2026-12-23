// Letters for road signs, drawn as strokes of one width, as the alphabets of road signs are. No computer has those alphabets
// installed, and a sign set in Arial is wrong at first glance. What is not here (other scripts) comes from the system's fonts.

type Ctx = OffscreenCanvasRenderingContext2D;
/** width, path in a box whose capitals run from 0 at the top to 100 at the foot, and where slanted ends are cut off square */
type Glyph = [width: number, path: string, top?: number, foot?: number];

const BOWL = 'A24 24 0 0 1 48 52V76A24 24 0 0 1 0 76';
const G: Record<string, Glyph> = {
  A: [62, 'M-3 110L31 -10L65 110M10 68H52', 0, 100], B: [58, 'M30 47H0M0 0H32A23.5 23.5 0 0 1 32 47A26.5 26.5 0 0 1 32 100H0Z'], C: [58, 'M58 34V29A29 29 0 0 0 0 29V71A29 29 0 0 0 58 71V66'],
  D: [58, 'M0 0H29A29 29 0 0 1 58 29V71A29 29 0 0 1 29 100H0Z'], E: [48, 'M48 0H0V100H48M0 48H40'], F: [46, 'M46 0H0V100M0 48H38', 0, 100], G: [58, 'M58 32V29A29 29 0 0 0 0 29V71A29 29 0 0 0 58 71V54H34'],
  H: [58, 'M0 -9V109M58 -9V109M0 48H58', 0, 100], I: [0, 'M0 -9V109', 0, 100], J: [44, 'M44 -9V74A22 26 0 0 1 0 74V68', 0], K: [56, 'M0 -9V109M57 -8L0 62M20 40L62 110', 0, 100], L: [46, 'M0 -9V100H46', 0],
  M: [70, 'M0 109V0L35 66L70 0V109', 0, 100], N: [58, 'M0 109V0L58 100V-9', 0, 100], O: [60, 'M0 30A30 30 0 0 1 60 30V70A30 30 0 0 1 0 70Z'], P: [56, 'M0 109V0H30A26 26 0 0 1 30 52H0', 0, 100],
  Q: [60, 'M0 30A30 30 0 0 1 60 30V70A30 30 0 0 1 0 70ZM34 70L68 112', 0, 104], R: [58, 'M0 109V0H30A26 26 0 0 1 30 52H0M28 50L63 112', 0, 100], S: [56, 'M56 29V27A28 27 0 0 0 0 27C0 62 56 40 56 73A28 27 0 0 1 0 73V70'],
  T: [52, 'M0 0H52M26 0V109', 0, 100], U: [58, 'M0 -9V71A29 29 0 0 0 58 71V-9', 0], V: [60, 'M-4 -12L30 112L64 -12', 0, 100], W: [86, 'M-3 -12L22 112L43 -8L64 112L89 -12', 0, 100], X: [58, 'M-5 -10L63 110M63 -10L-5 110', 0, 100],
  Y: [58, 'M-7 -12L29 56L65 -12M29 50V109', 0, 100], Z: [52, 'M0 0H52L0 100H52'],
  0: [52, 'M0 26A26 26 0 0 1 52 26V74A26 26 0 0 1 0 74Z'], 1: [22, 'M-4 26L22 0V109', 0, 100], 2: [52, 'M0 31V26A26 26 0 0 1 52 26C52 56 0 70 0 100H52'], 3: [52, 'M0 27V24A25 24 0 0 1 50 24A23 23 0 0 1 27 47H17M27 47A25 26.5 0 0 1 26 100A26 26 0 0 1 0 76V72'],
  4: [54, 'M41 109V-2L0 70H56', 0, 100], 5: [52, 'M48 0H6L3 54M3 52A26 30 0 1 1 0 76'], 6: [52, 'M50 24A25 24 0 0 0 0 30V74A26 26 0 0 0 52 74V68A26 26 0 0 0 0 68'], 7: [52, 'M0 0H52L17 112', 0, 100],
  8: [52, 'M26 47A22 23.5 0 0 1 26 0A22 23.5 0 0 1 26 47A26 26.5 0 0 0 26 100A26 26.5 0 0 0 26 47'], 9: [52, 'M2 76A25 24 0 0 0 52 70V26A26 26 0 0 0 0 26V32A26 26 0 0 0 52 32'],
  a: [44, 'M2 42A21 14 0 0 1 44 44V109M44 63H22A18.5 18.5 0 0 0 22 100C34 100 44 94 44 82', 0, 100], b: [48, `M0 -9V109M0 52${BOWL}`, 0, 100], c: [44, 'M44 48A22 20 0 0 0 0 50V78A22 22 0 0 0 44 80'], d: [48, 'M48 -9V109M48 52A24 24 0 0 0 0 52V76A24 24 0 0 0 48 76', 0, 100],
  e: [46, 'M0 63H46V50A23 22 0 0 0 0 50V78A23 22 0 0 0 44 83'], f: [28, 'M30 0H26A14 16 0 0 0 12 16V109M0 30H28', 0, 100], g: [48, 'M48 20V106A24 21 0 0 1 3 114M48 52A24 24 0 0 0 0 52V74A24 24 0 0 0 48 74', 28], h: [46, 'M0 -9V109M0 52A23 24 0 0 1 46 52V109', 0, 100],
  i: [0, 'M0 28V109M0 -2V13', 0, 100], ı: [0, 'M0 28V109', 0, 100], j: [10, 'M10 28V110A12 15 0 0 1 -4 126M10 -2V13', 0], k: [44, 'M0 -9V109M43 22L0 74M14 56L50 112', 0, 100], l: [0, 'M0 -9V109', 0, 100], m: [72, 'M0 20V109M0 50A18 22 0 0 1 36 50V109M36 50A18 22 0 0 1 72 50V109', 28, 100],
  n: [46, 'M0 20V109M0 52A23 24 0 0 1 46 52V109', 28, 100], o: [48, `M0 52${BOWL}Z`], p: [48, `M0 20V138M0 52${BOWL}`, 28, 128], q: [48, 'M48 20V138M48 52A24 24 0 0 0 0 52V76A24 24 0 0 0 48 76', 28, 128], r: [22, 'M0 20V109M0 54A22 24 0 0 1 24 30', 28, 100],
  s: [42, 'M42 45A21 17 0 0 0 0 46C0 70 42 58 42 82A21 18 0 0 1 0 82'], t: [28, 'M12 4V84A14 16 0 0 0 28 100M0 30H28'], u: [46, 'M0 20V76A23 24 0 0 0 46 76M46 20V109', 28, 100], v: [46, 'M-4 16L23 112L50 16', 28, 100], w: [70, 'M-3 16L18 112L35 22L52 112L73 16', 28, 100],
  x: [44, 'M-6 18L50 110M50 18L-6 110', 28, 100], y: [46, 'M-4 16L24 104M50 16L13 140', 28, 128], z: [40, 'M0 28H40L0 100H40'], ß: [46, 'M0 109V22A19 22 0 0 1 38 22C38 40 23 40 23 52C23 64 46 62 46 82A17 18 0 0 1 14 97', 0, 100],
  '.': [0, 'M0 90V109', 0, 100], ',': [4, 'M4 90V104L-3 116'], '-': [26, 'M0 55H26'], '–': [40, 'M0 55H40'], "'": [0, 'M0 -9V22', 0], '’': [0, 'M0 -9V22', 0], '/': [40, 'M46 -14L-6 114', 0, 100], ':': [0, 'M0 40V54M0 90V109', 0, 100], '(': [16, 'M18 -6A60 80 0 0 0 18 106'], ')': [16, 'M-2 -6A60 80 0 0 1 -2 106'],
  '&': [60, 'M62 104L12 34A17 18 0 1 1 42 24C42 44 0 48 0 76A24 24 0 0 0 44 84L58 56'], Ø: [60, 'M0 30A30 30 0 0 1 60 30V70A30 30 0 0 1 0 70ZM-6 108L66 -8'], ø: [48, `M0 52${BOWL}ZM-6 108L54 20`], Æ: [86, 'M-6 110L42 -10M46 0V100M86 0H36M46 48H80M86 100H46M16 68H46', 0, 100], Ł: [46, 'M0 -9V100H46M-12 62L24 36', 0], ł: [0, 'M0 -9V109M-13 62L13 38', 0, 100], Đ: [58, 'M0 0H29A29 29 0 0 1 58 29V71A29 29 0 0 1 29 100H0ZM-12 48H26'],
  Ð: [58, 'M0 0H29A29 29 0 0 1 58 29V71A29 29 0 0 1 29 100H0ZM-12 48H26'], đ: [48, 'M48 -9V109M48 52A24 24 0 0 0 0 52V76A24 24 0 0 0 48 76M22 8H60', 0, 100], ð: [48, 'M8 -4C34 6 48 32 48 60V76A24 24 0 0 1 0 76V56A24 24 0 0 1 46 50M10 24L38 2'], Þ: [54, 'M0 -9V109M0 22H28A25 25 0 0 1 28 74H0', 0, 100], þ: [48, `M0 -9V138M0 52${BOWL}`, 0, 128],
  æ: [76, 'M2 42A19 14 0 0 1 38 46V80A19 20 0 0 0 76 82M38 63H20A18.5 18.5 0 0 0 20 100C32 100 38 92 38 80M38 63H76V50A19 22 0 0 0 38 50'], œ: [84, `M44 63H84V50A20 22 0 0 0 44 50V78A20 22 0 0 0 82 83M44 52A22 24 0 0 0 0 52V76A22 24 0 0 0 44 76`],
  '←': [84, 'M92 50H4M40 12L2 50L40 88'], '→': [84, 'M-8 50H80M44 12L82 50L44 88'], '↑': [60, 'M30 109V6M-6 44L30 6L66 44', undefined, 100],
};
/** marks over and under letters, about the middle of the letter, 0 at its top */
const MARK: Record<string, string> = {
  '\u0300': 'M-13 -31L5 -17', '\u0301': 'M13 -31L-5 -17', '\u0302': 'M-17 -15L0 -31L17 -15', '\u0308': 'M-14 -31V-17M14 -31V-17', '\u0303': 'M-20 -18C-14 -36 14 -12 20 -30', '\u030a': 'M-9 -23A9 9 0 1 1 9 -23A9 9 0 1 1 -9 -23', '\u030c': 'M-17 -31L0 -15L17 -31',
  '\u0304': 'M-17 -22H17', '\u0307': 'M0 -31V-17', '\u0306': 'M-16 -30A16 13 0 0 0 16 -30', '\u030b': 'M-3 -31L-15 -17M17 -31L5 -17', '\u0327': 'M2 104C16 112 6 126 -8 120', '\u0328': 'M6 104C-10 114 0 128 12 120', '\u0326': 'M4 112L-4 128', '\u0309': 'M-7 -30A8 7 0 0 1 8 -26C8 -20 0 -21 0 -14', '\u0323': 'M0 114V128', '\u031b': 'M20 6C32 6 34 -2 32 -12',
};
const paths = new Map<string, Path2D>();
const path = (d: string): Path2D => { let p = paths.get(d); if (!p) paths.set(d, (p = new Path2D(d))); return p; };

const split = (s: string): string[] => [...s.normalize('NFD')];
/** Can all of it be written with these strokes? */
export const written = (s: string): boolean => split(s).every((c) => c === ' ' || c in G || c in MARK);

/** `bold`: width of a stroke, of a hundred of height; `narrow`: letters this much of their full width. */
export interface Hand { bold?: number; narrow?: number }
const SANS = '"Arial Narrow", "Roboto Condensed", "Noto Sans", "Noto Sans CJK JP", "Hiragino Sans", "Yu Gothic", "Microsoft YaHei", Arial, sans-serif';

/** Letters whose bars end at the side stop half a stroke short of it, and sit closer to what is next to them. */
const lean = (c: string, end: 0 | 1): number => ((end ? 'EFLTZ' : 'TZJ').includes(c) ? 0.42 : 0);

/** How long a line is, for capitals `h` tall. */
export function measure(g: Ctx, s: string, h: number, hand: Hand = {}): number {
  const { bold = 15, narrow = 0.9 } = hand;
  if (!written(s)) { g.font = `700 ${h * 1.36}px ${SANS}`; return g.measureText(s).width; }
  let x = 0;
  for (const c of split(s)) if (!(c in MARK)) x += c === ' ' ? 34 * narrow : (G[c][0] * narrow) + bold * (1 - lean(c, 0) - lean(c, 1)) + 13 * (0.55 + narrow * 0.45);
  return ((x - 13 * (0.55 + narrow * 0.45)) * h) / 100;
}

/** Write a line with its capitals `h` tall, its foot at y and its middle at x. */
export function write(g: Ctx, s: string, x: number, y: number, h: number, hand: Hand = {}, most = 1e9): void {
  const { bold = 15, narrow = 0.9 } = hand, w = measure(g, s, h, hand), fit = Math.min(1, most / w);
  g.save();
  g.translate(x, y);
  g.scale(fit, 1);
  if (!written(s)) {
    g.textAlign = 'center'; g.textBaseline = 'alphabetic';
    g.fillText(s, 0, 0);
    g.restore();
    return;
  }
  const k = h / 100, gap = 13 * (0.55 + narrow * 0.45), deep = (100 - bold) / 100;
  g.scale(k, k);
  g.translate(-w / k / 2, -100);
  g.lineJoin = 'miter'; g.lineCap = 'butt'; g.miterLimit = 6; g.strokeStyle = g.fillStyle;
  let mid = 0, tall = false;
  for (const c of split(s)) {
    if (c === ' ') { g.translate(34 * narrow, 0); continue; }
    if (c in MARK) { // the mark belongs to the letter just passed
      g.save(); g.translate(mid, tall ? 4 : 30); g.lineWidth = bold * 0.8; g.stroke(path(MARK[c])); g.restore();
      continue;
    }
    const [wide, d, top, foot] = G[c], full = wide * narrow + bold;
    g.translate(-bold * lean(c, 0), 0);
    g.save();
    if (top !== undefined || foot !== undefined) { const a = top === undefined ? -40 : top * deep, b = foot === undefined ? 160 : foot >= 100 ? bold + foot * deep : foot; g.beginPath(); g.rect(-bold, a, full + bold * 2, b - a); g.clip(); }
    // strokes keep their width while the letter is squeezed
    const p = new Path2D();
    p.addPath(path(d), new DOMMatrix([narrow, 0, 0, deep, bold / 2, bold / 2]));
    g.lineWidth = bold;
    g.stroke(p);
    g.restore();
    mid = full / 2; tall = c === c.toUpperCase() || 'bdfhkl'.includes(c);
    const step = full + gap - bold * lean(c, 1);
    g.translate(step, 0);
    mid -= step;
  }
  g.restore();
}
