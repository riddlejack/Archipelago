// What the lit boards of a bright square show (screens.ts): photographs (public/screens, made by tools/screens: things arranged and
// path traced, and real places out of open panoramas) with a line of lettering over them in the words of the country. Nobody's trade
// mark is among them, and none belongs here: every name on a board is made up. The running words and the boards that stand out over the
// pavement are painted here.
import type { Source } from './load';

type G = OffscreenCanvasRenderingContext2D;
type R = () => number;
/** what runs round the corner over the shops */
interface Words { fresh: string; tonight: string; hello: string; listen: string; look: string; drive: string; fly: string; show: string }

const EN: Words = { fresh: 'FRESH', tonight: 'TONIGHT', hello: 'HELLO', listen: 'LISTEN', look: 'LOOK UP', drive: 'NIGHT DRIVE', fly: 'FLY AWAY', show: 'THE LAST TRAIN HOME' };
const WORDS: Record<string, Words> = {
  JP: { fresh: '搾りたて', tonight: '今夜', hello: 'こんにちは', listen: '聴こう', look: '見上げて', drive: '夜のドライブ', fly: '旅に出よう', show: '終電の歌' },
  HK: { fresh: '鮮榨', tonight: '今晚', hello: '你好', listen: '細聽', look: '抬頭看', drive: '夜車', fly: '出發', show: '尾班車' },
  TW: { fresh: '現榨', tonight: '今晚', hello: '你好', listen: '聆聽', look: '抬頭看', drive: '夜行', fly: '出發', show: '末班車' },
  CN: { fresh: '鲜榨', tonight: '今晚', hello: '你好', listen: '聆听', look: '抬头看', drive: '夜行', fly: '出发', show: '末班车' },
  KR: { fresh: '신선한', tonight: '오늘 밤', hello: '안녕하세요', listen: '들어봐요', look: '위를 봐', drive: '밤의 드라이브', fly: '떠나요', show: '막차' },
  TH: { ...EN, hello: 'สวัสดี', fresh: 'สดใหม่', tonight: 'คืนนี้' },
  ES: { fresh: 'FRESCO', tonight: 'ESTA NOCHE', hello: 'HOLA', listen: 'ESCUCHA', look: 'MIRA ARRIBA', drive: 'DE NOCHE', fly: 'VUELA', show: 'EL ÚLTIMO TREN' },
};
/** countries that say it as another does */
const AS: Record<string, string> = { AR: 'ES', MX: 'ES', MO: 'HK', SG: 'EN', MY: 'EN' };

/** A word as an outline (tools/screens/letters.py): how wide and high its ink is, the path, and how far its top is above the line it stands on. */
type Ink = [number, number, string, number];
type Say = Record<string, Ink[]> & { stand: Ink[][] };

/** One picture and its words. Boxes are x, y, width and height in shares of the picture. */
interface Card {
  file: string;
  say?: string;
  box?: [number, number, number, number];
  ink?: string;
  /** -1 sets it from the left of its box, 1 from the right, 0 in the middle */
  to?: -1 | 0 | 1;
  /** names and small print: which, where its middle (or left, or right end) is, how high its letters are, colour, from where */
  small?: [string, number, number, number, string?, (-1 | 0 | 1)?][];
  /** what it is about, where another picture is of the same */
  kin?: string;
  /** a strip out of a picture twice as high: how far down it begins */
  band?: number;
  /** no picture, but a made-up maker's name as large as its box takes it, on plain colour: the ground, a second colour, and what that draws (0 a disc behind it, 1 slanting bands, 2 a bar below, 3 a frame) */
  mark?: [string, string, string, number];
}
const WHITE = '#ffffff', CREAM = '#fff4e2';

const mark = (name: string, box: [number, number, number, number], ink: string, ground: string, second: string, draws: number): Card => ({ file: '', kin: `mark ${name}`, box, ink, mark: [name, ground, second, draws] });
/** For each shape of board (photocopy/screens.py, SHAPES) what may be on it. Boards that stand out come after. */
export const PLAY: Card[][] = [
  [
    { file: 'fire', say: 'fly', box: [0.06, 0.30, 0.42, 0.40], ink: WHITE, to: -1, small: [['meridia', 0.94, 0.80, 0.055, WHITE, 1]] },
    { file: 'nightdrive', say: 'drive', box: [0.05, 0.10, 0.42, 0.24], ink: WHITE, to: -1, small: [['halden', 0.95, 0.13, 0.06, WHITE, 1]] },
    { file: 'macarons', kin: 'cake' },
    { file: 'bund' },
    { file: 'ribbon' },
    { file: 'curtain', say: 'open', box: [0.27, 0.20, 0.46, 0.26], ink: '#ffe9c4', small: [['lumen', 0.5, 0.60, 0.055, '#ffe9c4']], kin: 'stage' },
    { file: 'piano', small: [['hallowick', 0.05, 0.15, 0.06, CREAM, -1]] },
    { file: 'dunes', say: 'away', box: [0.455, 0.46, 0.21, 0.40], ink: WHITE, small: [['meridia', 0.95, 0.86, 0.055, WHITE, 1]] },
    { file: 'train', band: 0.46, say: 'rail', box: [0.05, 0.12, 0.30, 0.42], ink: WHITE, to: -1, small: [['vallonia', 0.95, 0.14, 0.06, WHITE, 1]] },
    { file: 'wristwatch', band: 0.24, say: 'time', box: [0.06, 0.24, 0.36, 0.36], ink: CREAM, to: -1, small: [['aldren', 0.06, 0.80, 0.07, WHITE, -1]], kin: 'pocketwatch' },
    { file: 'veiled', band: 0.40, say: 'soon', box: [0.04, 0.12, 0.42, 0.14], ink: WHITE, to: -1, small: [['halden', 0.96, 0.18, 0.055, '#ffffffb0', 1]] },
    { file: 'sneaker', band: 0.22, say: 'run', box: [0.04, 0.16, 0.20, 0.62], ink: WHITE, to: -1, small: [['volanta', 0.96, 0.14, 0.06, WHITE, 1]] },
    { file: 'windowseat', band: 0.18, small: [['meridia', 0.29, 0.86, 0.055, '#5a4a3c']] },
    { file: 'hills', band: 0.24, say: 'wild', box: [0.05, 0.52, 0.34, 0.34], ink: WHITE, to: -1, small: [['farholt', 0.95, 0.86, 0.06, WHITE, 1]] },
    { file: 'poolside', band: 0.46, small: [['marenza', 0.04, 0.16, 0.07, WHITE, -1]] },
    { file: 'citrus', band: 0.5, say: 'ripe', box: [0.26, 0.08, 0.46, 0.22], ink: '#7a3300' },
    // (of the boards on such a square a good third are hardly more than a name)
    mark('volanta', [0.12, 0.24, 0.76, 0.52], '#0b0b0d', '#ffd21a', '#ffbe00', 1),
    mark('ovelo', [0.20, 0.22, 0.60, 0.56], '#ffffff', '#0b2bd6', '#2a55ff', 0),
    mark('frostwick', [0.10, 0.26, 0.80, 0.48], '#d61f2c', '#f6f3ec', '#d61f2c', 3),
    mark('murmur', [0.16, 0.24, 0.68, 0.50], '#f7f4ee', '#0a0a0c', '#ff3d2e', 2),
  ],
  [
    { file: 'citrus', say: 'fresh', box: [0.10, 0.36, 0.80, 0.28], ink: WHITE, small: [['grove', 0.5, 0.90, 0.032, '#7a3300']] },
    { file: 'veiled', say: 'soon', box: [0.25, 0.075, 0.50, 0.062], ink: WHITE, small: [['halden', 0.5, 0.92, 0.024, '#ffffffb0']] },
    { file: 'hills', say: 'wild', box: [0.07, 0.58, 0.40, 0.19], ink: WHITE, to: -1, small: [['farholt', 0.07, 0.88, 0.034, WHITE, -1]] },
    { file: 'phone', say: 'fresh2', box: [0.07, 0.34, 0.30, 0.26], ink: WHITE, to: -1, small: [['ovelo', 0.07, 0.18, 0.05, WHITE, -1], ['ovelo2', 0.07, 0.76, 0.034, '#ffffffc0', -1]], kin: 'ribbon' }, // (the same bright folds, on its glass)
    { file: 'pocketwatch', say: 'time', box: [0.07, 0.36, 0.38, 0.22], ink: CREAM, to: -1, small: [['aldren', 0.07, 0.80, 0.034, CREAM, -1], ['aldren2', 0.07, 0.86, 0.026, '#fff4e2b0', -1]] },
    { file: 'piazza' },
    { file: 'stage', say: 'show', box: [0.14, 0.09, 0.72, 0.18], ink: '#ffe9c4', small: [['lumen', 0.5, 0.905, 0.03, CREAM], ['lumen2', 0.5, 0.955, 0.024, CREAM]] },
    { file: 'football', say: 'play', box: [0.06, 0.20, 0.36, 0.46], ink: WHITE, to: -1, small: [['volanta', 0.06, 0.88, 0.034, WHITE, -1]] },
    { file: 'lounge', say: 'rest', box: [0.06, 0.16, 0.34, 0.15], ink: CREAM, to: -1, small: [['elmhus', 0.94, 0.90, 0.045, CREAM, 1]] },
    { file: 'beach', small: [['meridia', 0.5, 0.88, 0.032, WHITE]], kin: 'fire' },
    { file: 'wristwatch', small: [['aldren', 0.07, 0.46, 0.06, WHITE, -1], ['aldren2', 0.07, 0.56, 0.032, '#ffffffb0', -1]], kin: 'pocketwatch' },
    { file: 'sneaker', say: 'run', box: [0.05, 0.08, 0.22, 0.32], ink: WHITE, to: -1, small: [['volanta', 0.95, 0.10, 0.036, WHITE, 1]] },
    { file: 'burger', say: 'hungry', box: [0.06, 0.28, 0.40, 0.20], ink: CREAM, to: -1, small: [['patty', 0.06, 0.60, 0.05, '#ffc21a', -1]] },
    { file: 'train', say: 'rail', box: [0.05, 0.06, 0.25, 0.19], ink: WHITE, to: -1, small: [['vallonia', 0.95, 0.10, 0.03, WHITE, 1]] },
    { file: 'poolside', say: 'stay', box: [0.27, 0.06, 0.27, 0.11], ink: '#43234c', small: [['marenza', 0.95, 0.925, 0.045, WHITE, 1]] },
    { file: 'windowseat', say: 'seat', box: [0.30, 0.86, 0.40, 0.055], ink: WHITE, small: [['meridia', 0.5, 0.955, 0.026, WHITE]] },
    mark('kohaku', [0.14, 0.30, 0.72, 0.36], '#ffffff', '#d4121f', '#ef2f2c', 0),
    mark('patty', [0.12, 0.26, 0.76, 0.44], '#ffcf1a', '#5c0f12', '#ffcf1a', 2),
    mark('halden', [0.14, 0.34, 0.72, 0.30], '#f2f3f5', '#101418', '#1b222a', 1),
    mark('marlow', [0.14, 0.30, 0.72, 0.38], '#143a2a', '#e9e2d0', '#143a2a', 3),
  ],
  [
    { file: 'headphones', say: 'listen', box: [0.12, 0.74, 0.76, 0.12], ink: CREAM, small: [['murmur', 0.5, 0.925, 0.034, CREAM]] },
    { file: 'cake', say: 'sweet', box: [0.12, 0.08, 0.76, 0.16], ink: '#6d1023', small: [['clou', 0.5, 0.92, 0.045, '#6d1023']] },
    { file: 'ring', say: 'tonight', box: [0.20, 0.835, 0.60, 0.055], ink: WHITE, small: [['lumen', 0.5, 0.95, 0.022, WHITE]] },
    { file: 'lipstick', say: 'bloom', box: [0.14, 0.06, 0.72, 0.17], ink: CREAM, small: [['petalle', 0.07, 0.94, 0.04, CREAM, -1]] },
    { file: 'coffee', say: 'wake', box: [0.36, 0.05, 0.58, 0.15], ink: '#4a2a12', to: 1 },
    { file: 'pines', say: 'breathe', box: [0.14, 0.76, 0.72, 0.09], ink: WHITE, small: [['pines', 0.5, 0.92, 0.028, WHITE]] },
    { file: 'boombox', say: 'listen', box: [0.10, 0.08, 0.80, 0.18], ink: '#ffc21a', small: [['tidewater', 0.5, 0.93, 0.032, WHITE]], kin: 'headphones' },
    { file: 'pour', kin: 'ribbon' },
    { file: 'icecream', say: 'melt', box: [0.06, 0.08, 0.27, 0.27], ink: WHITE, to: -1, small: [['frostwick', 0.06, 0.93, 0.04, WHITE, -1]] },
    { file: 'vinyl', say: 'spin', box: [0.07, 0.065, 0.50, 0.12], ink: '#ff9a3a', to: -1, small: [['tidewater2', 0.07, 0.94, 0.03, CREAM, -1]] },
    { file: 'roses', say: 'yours', box: [0.14, 0.06, 0.72, 0.13], ink: WHITE, small: [['marlow', 0.5, 0.30, 0.034, WHITE]] },
    { file: 'chess', say: 'again', box: [0.12, 0.08, 0.76, 0.12], ink: CREAM, small: [['rook', 0.5, 0.27, 0.026, CREAM]] },
    mark('brack', [0.12, 0.34, 0.76, 0.32], '#ffffff', '#ff5a1f', '#ff7a35', 0),
    mark('yuza', [0.16, 0.32, 0.68, 0.36], '#123c1c', '#c9ec3a', '#b4dc22', 1),
  ],
  [
    { file: 'perfume', small: [['solenne', 0.5, 0.075, 0.034, CREAM], ['solenne2', 0.5, 0.115, 0.018, CREAM]] },
    { file: 'soda', say: 'cold', box: [0.08, 0.045, 0.84, 0.16], ink: WHITE, small: [['yuza2', 0.5, 0.97, 0.018, WHITE]] },
    { file: 'caramel', small: [['clou', 0.5, 0.5, 0.036, CREAM]], kin: 'cake' },
    { file: 'jewel', say: 'shine', box: [0.12, 0.07, 0.76, 0.09], ink: WHITE, small: [['verrane', 0.5, 0.94, 0.03, WHITE]] },
    { file: 'shades', say: 'look', box: [0.12, 0.07, 0.76, 0.16], ink: WHITE, small: [['brack', 0.5, 0.93, 0.02, WHITE], ['brack2', 0.5, 0.965, 0.017, WHITE]] },
    { file: 'falls', say: 'breathe', box: [0.14, 0.80, 0.72, 0.05], ink: WHITE, kin: 'pines' },
    { file: 'iced', small: [['kohaku', 0.5, 0.075, 0.026, CREAM]] },
    { file: 'tower', say: 'ripe', box: [0.14, 0.04, 0.72, 0.075], ink: CREAM, small: [['grove', 0.5, 0.955, 0.02, CREAM]], kin: 'citrus' },
    { file: 'balloons', say: 'rise', box: [0.20, 0.055, 0.60, 0.07], ink: WHITE, small: [['farholt', 0.5, 0.955, 0.02, WHITE]] },
    { file: 'handbag', small: [['orsavelle', 0.5, 0.09, 0.030, WHITE]] },
    { file: 'serum', say: 'glow', box: [0.24, 0.055, 0.52, 0.085], ink: WHITE, small: [['petalle', 0.5, 0.95, 0.026, WHITE]], kin: 'perfume' },
    { file: 'quietmoon', say: 'moon', box: [0.10, 0.80, 0.80, 0.085], ink: CREAM, small: [['film', 0.5, 0.925, 0.016, '#fff4e2c0']] },
    { file: 'sparkling', say: 'cheers', box: [0.14, 0.035, 0.72, 0.075], ink: '#ffe0a0', small: [['belorme', 0.5, 0.965, 0.024, '#ffe0a0']] },
  ],
];
const FORM = [4, 2, 1, 0.5], STANDS = 8;
export const SIDE = 768;
/** A line of running words lies in a picture as so many rows, one after the other. */
export const ROWS = 8;
/** Of each shape, which pictures are its own: the first, and how many. After the five shapes come the running words. */
export interface Album { count: number; first: number[]; many: number[]; /** what each picture shows: the same number for the same subject in another picture */ of: number[] }

export const album: Album = (() => {
  const many = [...PLAY.map((p) => p.length), STANDS, 2], first = many.map((_, i) => many.slice(0, i).reduce((a, b) => a + b, 0)), kin = [...new Set(PLAY.flat().map((c) => c.kin ?? c.file))];
  return { count: many.reduce((a, b) => a + b, 0), first, many, of: [...PLAY.flat().map((c) => kin.indexOf(c.kin ?? c.file)), ...Array.from({ length: STANDS + 2 }, (_, i) => 100 + i)] };
})();

/** What a wall of faces shows (things.py, a part `screen`): portraits of our own modelled people, taken by tools/faces.mjs. */
export const PORTRAITS = 8;
export const portraits: Album = { count: PORTRAITS, first: Array(7).fill(0), many: Array(7).fill(PORTRAITS), of: Array.from({ length: PORTRAITS }, (_, i) => i) };
export async function faces(src: Source): Promise<Uint8Array> {
  const data = new Uint8Array(SIDE * SIDE * 4 * PORTRAITS), out = new OffscreenCanvas(SIDE, SIDE), o = out.getContext('2d', { willReadFrequently: true })!;
  const pics = Array.from({ length: PORTRAITS }, (_, i) => src.bitmap(`screens/faces/${i + 1}.webp`).catch(() => null));
  for (let i = 0; i < PORTRAITS; i++) {
    const pic = await pics[i];
    if (pic) { o.imageSmoothingQuality = 'high'; o.drawImage(pic, 0, 0, SIDE, SIDE); pic.close(); data.set(o.getImageData(0, 0, SIDE, SIDE).data, i * SIDE * SIDE * 4); }
  }
  return data;
}

/** One word's outline with the left upper corner of its ink at x, y. */
function put(g: G, [, , d]: Ink, x: number, y: number, k: number, color: string): void {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.fillStyle = color;
  g.fill(new Path2D(d));
  g.restore();
}
/** A line as large as its box takes: its words beside or over each other, whichever comes out larger. */
function set(g: G, line: Ink[], [x, y, w, h]: number[], color: string, to = 0): void {
  const tall = Math.max(...line.map((p) => p[3])), space = tall * 0.54, rows: Ink[][][] = [[line]], step = 1.3;
  for (let n = 2; n <= line.length; n++) { // broken so that no row is longer than it need be
    const each = line.reduce((a, p) => a + p[0] + space, 0) / n, out: Ink[][] = [[]];
    let at = 0;
    line.forEach((p, i) => { if (at > 0 && out.length < n && (at + p[0] / 2 > each || line.length - i <= n - out.length)) { out.push([]); at = 0; } out[out.length - 1].push(p); at += p[0] + space; });
    rows.push(out);
  }
  const wide = (r: Ink[]): number => r.reduce((a, p) => a + p[0] + space, -space), fit = (r: Ink[][]): number => Math.min(w / Math.max(...r.map(wide)), h / (tall * (1 + (r.length - 1) * step)));
  const best = rows.reduce((a, b) => (fit(b) > fit(a) * 1.15 ? b : a)), k = fit(best), top = y + (h - tall * k * (1 + (best.length - 1) * step)) / 2;
  best.forEach((r, i) => {
    let q = x + ((to + 1) / 2) * (w - wide(r) * k);
    for (const p of r) { put(g, p, q, top + tall * k * (1 + i * step) - p[3] * k, k, color); q += (p[0] + space) * k; }
  });
}

/** A picture with its words. */
function print(g: G, w: number, h: number, c: Card, pic: ImageBitmap | null, say: Say | null, small: Record<string, Ink>): void {
  if (c.mark) {
    const [name, ground, second, draws] = c.mark, m = Math.min(w, h), b = c.box!, p = small[name];
    g.fillStyle = ground; g.fillRect(0, 0, w, h);
    g.fillStyle = g.strokeStyle = second;
    if (draws === 0) { g.beginPath(); g.arc(w * 0.5, h * 0.5, m * 0.46, 0, 7); g.fill(); }
    if (draws === 1) for (let x = -h; x < w + h; x += m * 0.5) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h, 0); g.lineTo(x + h + m * 0.22, 0); g.lineTo(x + m * 0.22, h); g.fill(); }
    if (draws === 2) g.fillRect(w * b[0], h * 0.84, w * b[2], h * 0.045);
    if (draws === 3) { g.lineWidth = m * 0.022; g.strokeRect(m * 0.07, m * 0.07, w - m * 0.14, h - m * 0.14); }
    if (p) set(g, [p], [b[0] * w, b[1] * h, b[2] * w, b[3] * h], c.ink ?? WHITE);
    return;
  }
  if (pic) g.drawImage(pic, 0, (c.band ?? 0) * pic.height, pic.width, c.band == null ? pic.height : (pic.width * h) / w, 0, 0, w, h);
  else { const q = g.createLinearGradient(0, 0, w, h); q.addColorStop(0, '#1a2a55'); q.addColorStop(1, '#5a1c4a'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
  if (c.say && c.box && say?.[c.say]) set(g, say[c.say], [c.box[0] * w, c.box[1] * h, c.box[2] * w, c.box[3] * h], c.ink ?? WHITE, c.to);
  for (const [name, x, y, high, color, to] of c.small ?? []) {
    const p = small[name];
    if (p) { const k = (high * h) / p[1]; put(g, p, x * w - (((to ?? 0) + 1) / 2) * p[0] * k, y * h - (p[1] * k) / 2, k, color ?? WHITE); }
  }
}

/** A board that stands out over the pavement, its word from top to bottom: a box of milky plastic with tubes behind it, or a tin one with the word bent in neon. */
function stand(g: G, w: number, h: number, i: number, word: Ink[], r: R): void {
  const neon = i % 3 === 1, n = word.length, pad = w * (neon ? 0.2 : 0.15), each = (h - pad * 2) / n, wide = Math.max(...word.map((p) => p[0])), tall = Math.max(...word.map((p) => p[1]));
  const k = Math.min((w * (neon ? 0.56 : 0.66)) / wide, (each * 0.8) / tall), letters = (draw: (p: Path2D, k: number) => void): void => word.forEach((p, j) => { g.save(); g.translate((w - p[0] * k) / 2, pad + each * (j + 0.5) - (p[1] * k) / 2); g.scale(k, k); draw(new Path2D(p[2]), k); g.restore(); });
  if (neon) {
    const [tin, tube, core, rim] = [['#1b0d12', '#ff2f4e', '#ffd9d6', '#3fd6ff'], ['#0a1420', '#38d8ff', '#e4fbff', '#ff4fb0'], ['#160f1d', '#ff9a2e', '#fff0cf', '#ff3b5c']][Math.floor(i / 3) % 3];
    g.fillStyle = tin; g.fillRect(0, 0, w, h);
    for (let q = 0; q < 260; q++) { g.fillStyle = `rgba(${r() < 0.5 ? '0,0,0' : '120,110,110'},${0.03 + r() * 0.05})`; const x = r() * w, y = r() * h; g.fillRect(x, y, 1 + r() * 3, 4 + r() * 60); } // rain has run down it for years
    const bend = (color: string, white: string, path: (p: () => void) => void, s: number): void => {
      g.lineJoin = g.lineCap = 'round';
      for (const [line, blur, c, a] of [[s * 1.5, s * 9, color, 0.55], [s * 1.2, s * 3.5, color, 0.8], [s, s, color, 1], [s * 0.42, 0, white, 1]] as [number, number, string, number][]) { g.strokeStyle = g.shadowColor = c; g.shadowBlur = blur; g.globalAlpha = a; path(() => { g.lineWidth = line; }); }
      g.globalAlpha = 1; g.shadowBlur = 0;
    };
    bend(rim, WHITE, (thick) => { thick(); g.beginPath(); g.roundRect(w * 0.08, w * 0.08, w * 0.84, h - w * 0.16, w * 0.08); g.stroke(); }, w * 0.022);
    bend(tube, core, (thick) => letters((p, z) => { thick(); g.lineWidth /= z; g.stroke(p); }), w * 0.02);
    return;
  }
  const [back, ink] = [['#d3121c', '#fff8ea'], ['', ''], ['#fbf3df', '#b30f18'], ['#0b3fa8', '#ffffff'], ['', ''], ['#ffcf1a', '#1a1410'], ['#0a7a45', '#fffbe8'], ['', '']][i % 8];
  g.fillStyle = back || '#fbf3df'; g.fillRect(0, 0, w, h);
  // two tubes stand behind the plastic: it is brighter before them, and darker to the sides and where one is old
  g.globalCompositeOperation = 'multiply';
  for (const [x0, x1] of [[0, 0.32], [1, 0.68]]) { const q = g.createLinearGradient(x0 * w, 0, x1 * w, 0); q.addColorStop(0, 'rgba(60,50,46,0.62)'); q.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
  for (let j = 0; j < 3; j++) { const y = (h * (j + 0.15 + r() * 0.7)) / 3, q = g.createLinearGradient(0, y - h * 0.09, 0, y + h * 0.09), a = 0.12 + r() * 0.22; q.addColorStop(0, 'rgba(120,100,90,0)'); q.addColorStop(0.5, `rgba(120,100,90,${a})`); q.addColorStop(1, 'rgba(120,100,90,0)'); g.fillStyle = q; g.fillRect(0, 0, w, h); }
  g.globalCompositeOperation = 'source-over';
  letters((p) => { g.fillStyle = ink || '#b30f18'; g.fill(p); });
  g.fillStyle = '#0d0d0e'; for (const y of [0.333, 0.667]) g.fillRect(0, h * y - 1.5, w, 3); // where one sheet ends and the next begins
  g.strokeStyle = '#17171a'; g.lineWidth = w * 0.045; g.strokeRect(0, 0, w, h);
}

/** What runs round the corner over the shops: the hour, the weather and good wishes, once round in ROWS rows. */
function running(i: number, k: Words, now: Now): OffscreenCanvas {
  const H = SIDE / ROWS, long = SIDE * ROWS, strip = new OffscreenCanvas(long, H), g = strip.getContext('2d')!, cv = new OffscreenCanvas(SIDE, SIDE), o = cv.getContext('2d')!;
  const time = `${now.h}:${String(now.m).padStart(2, '0')}`, say = i ? [k.hello, now.place, k.tonight, time, k.listen, k.fly, now.warm, k.show] : [now.place, time, now.warm, k.hello, k.fresh, k.look, k.drive, k.tonight];
  g.fillStyle = i ? '#05070c' : '#0c0503'; g.fillRect(0, 0, long, H);
  g.font = `800 ${H * 0.62}px "Helvetica Neue", Arial, "Noto Sans CJK SC", sans-serif`; g.textBaseline = 'middle';
  const said = say.filter(Boolean).map((s) => s.toUpperCase()), wide = said.map((s) => g.measureText(s).width), sum = wide.reduce((a, b) => a + b, 0), times = Math.max(1, Math.floor(long / (sum + said.length * H))), gap = (long / times - sum) / said.length;
  let x = gap / 2;
  for (let t = 0; t < times; t++) said.forEach((s, j) => { g.fillStyle = i ? ['#f4f7ff', '#5fd0ff'][j % 2] : ['#ffb020', '#ff5a36'][j % 2]; g.fillText(s, x, H * 0.54); x += wide[j]; g.fillStyle = i ? '#ffd84a' : '#fff2d0'; g.beginPath(); g.arc(x + gap / 2, H / 2, H * 0.09, 0, 7); g.fill(); x += gap; });
  for (let r = 0; r < ROWS; r++) o.drawImage(strip, r * SIDE, 0, SIDE, H, 0, r * H, SIDE, H);
  return cv;
}

export interface Now { h: number; m: number; place: string; warm: string }
/** Fetch and paint them all, layer on layer. A picture that does not come leaves its words on plain colour. */
export async function paint(cc: string, now: Now, src: Source): Promise<Uint8Array> {
  const own = AS[cc] ?? (cc in WORDS ? cc : 'EN'), k = WORDS[own] ?? EN, data = new Uint8Array(SIDE * SIDE * 4 * album.count);
  const pics = PLAY.map((p) => p.map((c) => c.mark ? null : src.bitmap(`screens/${c.file}.webp`).catch(() => null)));
  const [say, small] = await Promise.all([src.json<Say>(`screens/say/${own.toLowerCase()}.json`).catch(() => null), src.json<Record<string, Ink>>('screens/say/small.json').catch(() => ({} as Record<string, Ink>))]);
  const out = new OffscreenCanvas(SIDE, SIDE), o = out.getContext('2d', { willReadFrequently: true })!;
  let at = 0, seed = 7;
  const r: R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const keep = (cv: OffscreenCanvas): void => { o.imageSmoothingQuality = 'high'; o.drawImage(cv, 0, 0, SIDE, SIDE); data.set(o.getImageData(0, 0, SIDE, SIDE).data, at++ * SIDE * SIDE * 4); };
  for (let i = 0; i < PLAY.length; i++) for (let j = 0; j < PLAY[i].length; j++) {
    const pic = await pics[i][j], w = [1536, 1152, 768, 576][i], h = w / FORM[i], cv = new OffscreenCanvas(w, h);
    print(cv.getContext('2d')!, w, h, PLAY[i][j], pic, say, small);
    pic?.close();
    keep(cv);
    await new Promise((go) => setTimeout(go)); // the page is in use meanwhile
  }
  for (let i = 0; i < STANDS; i++) { const cv = new OffscreenCanvas(288, 1152); stand(cv.getContext('2d')!, 288, 1152, i, say?.stand[i % say.stand.length] ?? [], r); keep(cv); }
  for (let i = 0; i < 2; i++) keep(running(i, k, now));
  return data;
}
