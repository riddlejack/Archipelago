// The faces of road signs, each drawn once on a canvas: what the world has of them, in the words, shapes and colours of the
// country. Every pictogram here is our own drawing. Lengths are centimetres, y down, from a face's top left corner.
import { css, type Side } from './roadside-look';
import { measure, write, type Hand } from './sign-letters';

type Ctx = OffscreenCanvasRenderingContext2D;
export type Outline = 'octagon' | 'up' | 'down' | 'disc' | 'diamond' | 'rect' | 'house';
export interface Face { out: Outline; /** centimetres */ w: number; h: number; /** pixels a centimetre */ px: number; ground: string; draw(g: Ctx, w: number, h: number): void; /** a picture to lay over it once it is read, as a data URL */ picture?: string }

const WHITE = '#dcdcd6', BLACK = '#161616', RED = '#ad1620', BLUE = '#12468f', YELLOW = '#d9a406', GREEN = '#0c6b45', NEON = '#c3d92a';
const TAU = Math.PI * 2;

// -------------------------------------------------------------------------------------------------------------- strokes

const disc = (g: Ctx, x: number, y: number, r: number, c: string): void => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); };
const poly = (g: Ctx, p: number[], c?: string): void => { if (c) g.fillStyle = c; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.closePath(); g.fill(); };
const line = (g: Ctx, p: number[], wide: number, c?: string, cap: CanvasLineCap = 'round'): void => { if (c) g.strokeStyle = c; g.lineWidth = wide; g.lineCap = cap; g.lineJoin = 'round'; g.beginPath(); for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); g.stroke(); };
const box = (g: Ctx, x: number, y: number, w: number, h: number, r: number, c: string): void => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
/** a line round the inside of a board */
const rim = (g: Ctx, w: number, h: number, inset: number, wide: number, r: number, c: string): void => { g.strokeStyle = c; g.lineWidth = wide; g.beginPath(); g.roundRect(inset + wide / 2, inset + wide / 2, w - inset * 2 - wide, h - inset * 2 - wide, r); g.stroke(); };
const text = (g: Ctx, s: string, x: number, y: number, h: number, c: string, hand: Hand = {}, most = 1e9): void => { g.fillStyle = c; write(g, s, x, y, h, hand, most); };
/** draw in a box of 100 by 100 laid at x, y, so big */
const at = (g: Ctx, x: number, y: number, size: number, f: () => void, mirror = false): void => { g.save(); g.translate(x, y); g.scale((mirror ? -size : size) / 100, size / 100); f(); g.restore(); };
/** a triangle with round corners: the middle of its foot, its sides, a circle at each corner */
const tri = (g: Ctx, x: number, foot: number, side: number, r: number, c: string, down = false): void => {
  const h = side * 0.866, s = down ? -1 : 1, a = [x, foot - s * h], b = [x + side / 2, foot], d = [x - side / 2, foot];
  g.fillStyle = c; g.beginPath(); g.moveTo((a[0] + d[0]) / 2, (a[1] + d[1]) / 2);
  g.arcTo(a[0], a[1], b[0], b[1], r); g.arcTo(b[0], b[1], d[0], d[1], r); g.arcTo(d[0], d[1], a[0], a[1], r); g.closePath(); g.fill();
};

/** somebody walking to the right */
const walker = (g: Ctx, c: string): void => {
  disc(g, 53, 11, 8.5, c);
  line(g, [51, 29, 48, 55], 14, c);
  line(g, [49, 54, 61, 73, 68, 95], 9); line(g, [47, 55, 40, 76, 24, 93], 9);
  line(g, [53, 28, 65, 44, 78, 49], 6.5); line(g, [47, 28, 34, 41, 31, 57], 6.5);
};
/** an arrow from a to b, its head so long */
const arrow = (g: Ctx, ax: number, ay: number, bx: number, by: number, wide: number, head: number, c: string, spread = 0.62): void => {
  const l = Math.hypot(bx - ax, by - ay), u = (bx - ax) / l, v = (by - ay) / l, x = bx - u * head, y = by - v * head, k = head * spread;
  line(g, [ax, ay, x + u * 0.5, y + v * 0.5], wide, c, 'butt');
  poly(g, [bx, by, x - v * k, y + u * k, x + v * k, y - u * k], c);
};
/** the road ahead, bending right */
const bend = (g: Ctx, c: string, sharp: boolean): void => {
  g.strokeStyle = c; g.lineWidth = 11; g.lineCap = 'butt'; g.beginPath(); g.moveTo(36, 96);
  if (sharp) { g.lineTo(36, 40); g.lineTo(62, 40); g.lineJoin = 'miter'; } else { g.lineTo(36, 66); g.bezierCurveTo(36, 46, 50, 42, 58, 28); }
  g.stroke();
  poly(g, sharp ? [86, 40, 60, 22, 60, 58] : [71, 4, 45, 21, 69, 37], c);
};
const twice = (g: Ctx, c: string): void => { g.strokeStyle = c; g.lineWidth = 11; g.lineCap = 'butt'; g.beginPath(); g.moveTo(40, 98); g.bezierCurveTo(40, 72, 66, 72, 62, 50); g.bezierCurveTo(60, 40, 46, 42, 45, 22); g.stroke(); poly(g, [45, 2, 29, 26, 61, 26], c); };
const signals = (g: Ctx, c: string): void => { box(g, 32, 4, 36, 92, 7, c); disc(g, 50, 21, 11, '#b3141a'); disc(g, 50, 50, 11, '#d99a08'); disc(g, 50, 79, 11, '#14804a'); };
const hump = (g: Ctx, c: string): void => { g.fillStyle = c; g.beginPath(); g.moveTo(4, 74); g.lineTo(22, 74); g.bezierCurveTo(34, 74, 36, 42, 50, 42); g.bezierCurveTo(64, 42, 66, 74, 78, 74); g.lineTo(96, 74); g.lineTo(96, 86); g.lineTo(4, 86); g.fill(); };
const hand = (g: Ctx, c: string): void => { box(g, 30, 44, 42, 48, 12, c); for (let i = 0; i < 4; i++) line(g, [35 + i * 10.7, 56, 34 + i * 11.4, [22, 11, 9, 18][i]], 9.2, c); line(g, [70, 74, 88, 50], 9.5, c); };
const deer = (g: Ctx, c: string): void => {
  poly(g, [18, 52, 24, 44, 52, 44, 62, 32, 66, 20, 74, 17, 84, 23, 74, 29, 70, 46, 62, 60, 30, 60], c);
  line(g, [27, 56, 15, 72, 8, 90], 5, c); line(g, [32, 56, 26, 74, 32, 92], 5); line(g, [58, 56, 70, 68, 62, 80], 5); line(g, [62, 54, 82, 60, 86, 72], 5);
  line(g, [68, 19, 58, 8, 60, 0], 3); line(g, [72, 17, 72, 4, 80, -2], 3); line(g, [60, 9, 52, 6], 3); line(g, [72, 8, 66, 2], 3);
};
const children = (g: Ctx, c: string): void => { at(g, -8, 0, 92, () => walker(g, c)); at(g, 46, 26, 70, () => walker(g, c)); };

// ---------------------------------------------------------------------------------------------------------------- boards

/** the drawings a warning can carry */
const WARNS: Record<string, (g: Ctx, c: string) => void> = {
  'bend R': (g, c) => bend(g, c, false), 'bend L': (g, c) => { g.translate(100, 0); g.scale(-1, 1); bend(g, c, false); },
  'turn R': (g, c) => bend(g, c, true), 'turn L': (g, c) => { g.translate(100, 0); g.scale(-1, 1); bend(g, c, true); },
  bends: twice, walk: walker, signals, hump, children, deer,
  cross: (g, c) => { line(g, [50, 6, 50, 94], 14, c, 'butt'); line(g, [6, 50, 94, 50], 14, c, 'butt'); },
  saltire: (g, c) => { line(g, [16, 16, 84, 84], 15, c, 'butt'); line(g, [84, 16, 16, 84], 15, c, 'butt'); },
  tee: (g, c) => { line(g, [50, 94, 50, 30], 13, c, 'butt'); line(g, [10, 30, 90, 30], 13, c, 'butt'); },
  mark: (g, c) => { line(g, [50, 8, 50, 62], 13, c); disc(g, 50, 88, 8, c); },
  side: (g, c) => { line(g, [50, 96, 50, 4], 14, c, 'butt'); line(g, [50, 50, 90, 50], 9, c, 'butt'); },
};
/** who strikes a letter through rather than keeping the disc blue: Latin America and those who learnt from it */
const E = new Set('MX GT HN SV NI CR PA CU DO AR UY PY BO PE EC CO VE BR CL'.split(' ')), LETTER: Record<string, string> = { PH: 'P', ID: 'P', ZA: 'P', NA: 'P', BW: 'P', LS: 'P', SZ: 'P', AU: 'P', NZ: 'P', CL: 'E' };
const SADC = new Set(['ZA', 'NA', 'BW', 'LS', 'SZ']); // (S for no stopping, where others strike the P out twice)
const YELLOWISH = new Set(['SE', 'FI', 'IS', 'AX']); // the ring round a speed holds yellow too
const FINE: Hand = { bold: 13, narrow: 0.8 }, THIN: Hand = { bold: 13, narrow: 0.62 }, STOUT: Hand = { bold: 17, narrow: 0.95 };

/** Everything a country's signs can say, by name; `speed 50` and the like carry their number. */
export function faceOf(name: string, s: Side): Face {
  const [kind, arg = ''] = name.split(':'), { cc, signs, american } = s, latin = E.has(cc), us = american && cc !== 'CA', ring = YELLOWISH.has(cc) ? YELLOW : WHITE;
  const warn = (what: string, ground = signs.warn[1] === 'yellow' ? YELLOW : WHITE): Face => {
    const draw = WARNS[what] ?? WARNS.cross;
    if (signs.warn[0] === 'diamond') return { out: 'diamond', w: 76, h: 76, px: 5, ground, draw: (g, w) => {
      g.save(); g.translate(w / 2, w / 2); g.rotate(Math.PI / 4); const k = w / Math.SQRT2; rim(g, k, k, 0, 0, 0, ground); g.translate(-k / 2, -k / 2); rim(g, k, k, 1.4, 1.5, 3, BLACK); g.restore();
      at(g, w * 0.26, w * 0.26, w * 0.48, () => draw(g, BLACK));
    } };
    const edge = signs.warn[2] === 'black' ? BLACK : RED;
    return { out: 'up', w: 90, h: 78, px: 5, ground: edge, draw: (g, w, h) => { tri(g, w / 2, h - 5.6, 74, 3, ground); at(g, w / 2 - 20, h - 48, 40, () => draw(g, BLACK)); } };
  };
  switch (kind) {
    case 'stop': {
      const words = signs.stop[1].split(' ').filter(Boolean);
      if (signs.stop[0] === 'triangle') return { out: 'down', w: 80, h: 70, px: 6.4, ground: RED, draw: (g, w) => {
        g.strokeStyle = WHITE; g.lineWidth = 1.3; g.lineJoin = 'round'; g.beginPath(); g.moveTo(7.4, 3.9); g.lineTo(w - 7.4, 3.9); g.lineTo(w / 2, 62); g.closePath(); g.stroke();
        text(g, words[0], w / 2, 25.5, 12.5, WHITE, {}, 36); text(g, words[1] ?? '', w / 2, 37.5, 5.6, WHITE, { bold: 16 });
      } };
      const palm = /hand/.test(signs.stop[1]), lines = palm ? [] : words.length ? words : ['STOP'];
      return { out: signs.stop[0] === 'circle' ? 'disc' : 'octagon', w: 76, h: 76, px: 6.6, ground: WHITE, draw: (g, w) => {
        const k = w / 2 - 1.9, a = k * Math.tan(Math.PI / 8);
        if (signs.stop[0] === 'circle') disc(g, w / 2, w / 2, k, RED);
        else { g.save(); g.translate(w / 2, w / 2); poly(g, [-a, -k, a, -k, k, -a, k, a, a, k, -a, k, -k, a, -k, -a], RED); g.restore(); }
        if (palm) { at(g, w * 0.2, w * 0.18, w * 0.6, () => hand(g, WHITE)); return; }
        // the word fills a third of the height; two share it
        const tall = lines.length > 1 ? 17 : 25.4, one = lines[0].length;
        lines.forEach((t, i) => text(g, t, w / 2, w / 2 + (lines.length > 1 ? (i ? 23.5 : -2.5) : tall / 2), tall, WHITE, one > 5 ? THIN : { bold: 14.5, narrow: one > 4 ? 0.72 : 0.8 }, w * 0.84));
      } };
    }
    case 'allway': return board(45, 15, WHITE, 8, (g, w, h) => { box(g, 0, 0, w, h, 0, RED); rim(g, w, h, 0.9, 0.9, 1.5, WHITE); text(g, cc === 'CA' ? 'ALL-WAY' : 'ALL WAY', w / 2, 11, 7.2, WHITE, FINE, w - 6); });
    case 'yield': return { out: 'down', w: 90, h: 78, px: 5, ground: RED, draw: (g, w) => {
      const word = signs.yield_word.split(' ').filter(Boolean);
      tri(g, w / 2, american ? 9 : 7, american ? 60 : 70, 2.4, ring, true);
      if (!word.length) return;
      if (american) { text(g, word.join(' '), w / 2, 22.6, 9.6, RED, FINE, 40); return; }
      const n = word.length;
      word.forEach((t, i) => text(g, t, w / 2, (n > 2 ? 21 : n > 1 ? 23 : 28) + i * (n > 2 ? 8.6 : 11), n > 2 ? 6.6 : 8.6, BLACK, FINE, 52 - i * 13));
    } };
    case 'speed': {
      const n = arg;
      if (american) return cc === 'CA' ? board(60, 75, WHITE, 5, (g, w) => { rim(g, w, 75, 1.4, 1.2, 3, BLACK); text(g, 'MAXIMUM', w / 2, 20, 10, BLACK, FINE, w - 9); text(g, n, w / 2, 64, 35, BLACK, STOUT, w - 12); })
        : board(60, 75, WHITE, 5.4, (g, w) => { rim(g, w, 75, 1.1, 1.3, 3.4, BLACK); text(g, 'SPEED', w / 2, 16.4, 10, BLACK, FINE); text(g, 'LIMIT', w / 2, 30, 10, BLACK, FINE); text(g, n, w / 2, 67.5, 30, BLACK, STOUT); });
      return { out: 'disc', w: 60, h: 60, px: 5.6, ground: RED, draw: (g, w) => { disc(g, 30, 30, w / 2 - (cc === 'JP' ? 6 : 7), ring); text(g, n, 30, 30 + (n.length > 2 ? 9.4 : 12), n.length > 2 ? 18.8 : 24, cc === 'JP' ? '#1b3f94' : BLACK, { bold: 17, narrow: n.length > 2 ? 0.66 : 0.82 }); } };
    }
    case 'national': return { out: 'disc', w: 60, h: 60, px: 3.4, ground: WHITE, draw: (g) => { rim(g, 60, 60, 0, 0.6, 30, '#77777a'); line(g, [48, 10, 12, 50], 9, BLACK, 'butt'); } };
    case 'noentry': return us ? board(75, 75, WHITE, 5.2, (g, w) => { disc(g, w / 2, w / 2, 34, RED); text(g, 'DO NOT', w / 2, 29, 9.4, WHITE, FINE); box(g, 11.5, 32.8, 52, 9.4, 0, WHITE); text(g, 'ENTER', w / 2, 55.6, 9.4, WHITE, FINE); })
      : american ? board(60, 60, WHITE, 4.4, (g) => { disc(g, 30, 30, 27, RED); box(g, 10, 25, 40, 10, 0, WHITE); })
      : { out: 'disc', w: 60, h: 60, px: 5, ground: cc === 'SE' || cc === 'FI' ? RED : WHITE, draw: (g) => { disc(g, 30, 30, 28.8, RED); box(g, 8, 25, 44, 10, 0.6, ring); } };
    case 'oneway': { // R, L: pointing to that hand; U: straight on
      if (american && cc !== 'CA') return board(91, 30, BLACK, 5, (g, w, h) => {
        rim(g, w, h, 0.9, 0.9, 1.6, WHITE);
        g.save(); if (arg === 'L') { g.translate(w, 0); g.scale(-1, 1); }
        poly(g, [6, 8.6, 66, 8.6, 66, 3.6, 86, 15, 66, 26.4, 66, 21.4, 6, 21.4], WHITE); g.restore();
        text(g, 'ONE WAY', w / 2 + (arg === 'L' ? 5 : -5), 18.8, 7.6, BLACK, FINE);
      });
      if (cc === 'CA') return board(60, 24, BLACK, 5, (g, w, h) => { box(g, 0.8, 0.8, w - 1.6, h - 1.6, 2, WHITE); box(g, 1.9, 1.9, w - 3.8, h - 3.8, 1.4, BLACK); arrow(g, arg === 'L' ? 54 : 6, 12, arg === 'L' ? 5 : 55, 12, 6, 15, WHITE); });
      if (cc === 'AU' || cc === 'NZ') return board(75, 30, WHITE, 4.6, (g, w, h) => { rim(g, w, h, 0.9, 1, 1.6, BLACK); g.save(); if (arg === 'L') { g.translate(w, 0); g.scale(-1, 1); } poly(g, [5, 8.4, 54, 8.4, 54, 4, 71, 15, 54, 26, 54, 21.6, 5, 21.6], BLACK); g.restore(); text(g, 'ONE WAY', w / 2 + (arg === 'L' ? 5 : -5), 18.6, 7, WHITE, FINE); });
      if (latin) return board(60, 20, BLACK, 5, (g, w, h) => { rim(g, w, h, 0.7, 0.6, 1.2, WHITE); arrow(g, arg === 'L' ? 55 : 5, 10, arg === 'L' ? 4 : 56, 10, 5, 13, WHITE); });
      if (arg !== 'U' || cc === 'JP' || cc === 'DE' || cc === 'AT') return board(cc === 'JP' ? 75 : 80, cc === 'JP' ? 25 : 30, BLUE, 4.6, (g, w, h) => {
        if (cc !== 'JP') rim(g, w, h, 0.8, 0.8, 1.6, WHITE);
        g.save(); if (arg === 'L') { g.translate(w, 0); g.scale(-1, 1); }
        const m = h / 2; poly(g, [6, m - 5.8, w - 24, m - 5.8, w - 24, m - 11, w - 5, m, w - 24, m + 11, w - 24, m + 5.8, 6, m + 5.8], WHITE); g.restore();
        if (cc === 'DE' || cc === 'AT') text(g, cc === 'AT' ? 'Einbahn' : 'Einbahnstraße', w / 2 + (arg === 'L' ? 7 : -7), m + 3.2, 6, BLUE, THIN, w - 32);
      });
      return board(60, 60, BLUE, 4, (g, w, h) => { rim(g, w, h, 0.9, 0.9, 2.4, WHITE); arrow(g, 30, 54, 30, 6, 9, 22, WHITE, 0.72); });
    }
    case 'nopark': // B a second kind, where there is one: no stopping, or street cleaning
      if (american) return board(30, 45, WHITE, 8, (g, w, h) => {
        rim(g, w, h, 0.8, 0.5, 1.6, RED);
        if (cc === 'CA') { text(g, 'P', w / 2, 23, 14, BLACK, STOUT); g.strokeStyle = RED; g.lineWidth = 2.6; g.beginPath(); g.arc(w / 2, 15.6, 11, 0, TAU); g.stroke(); line(g, [w / 2 - 7.6, 8, w / 2 + 7.6, 23.2], 2.6, RED, 'butt'); if (arg === 'B') text(g, '8:00-9:30', w / 2, 34, 4, BLACK, FINE); arrow(g, 15, 39.6, 26, 39.6, 1.6, 5, RED); arrow(g, 15, 39.6, 4, 39.6, 1.6, 5, RED); return; }
        if (arg === 'B') { // cleaning: the P struck out, then when
          text(g, 'NO', 21.6, 9.4, 5.6, RED, FINE); text(g, 'PARKING', w / 2, 17.6, 4.7, RED, FINE, w - 4);
          g.strokeStyle = RED; g.lineWidth = 1.1; g.beginPath(); g.arc(8.2, 6.8, 4, 0, TAU); g.stroke(); text(g, 'P', 8.2, 9.2, 5, BLACK, STOUT); line(g, [5.4, 4, 11, 9.6], 1.1, RED, 'butt');
          box(g, 2, 19.6, w - 4, 11.8, 0, RED); text(g, '8AM-9:30AM', w / 2, 24.7, 3.8, WHITE, FINE, w - 6); text(g, 'TUES & FRI', w / 2, 30.1, 3.8, WHITE, FINE, w - 6); text(g, 'STREET CLEANING', w / 2, 35.4, 2.5, RED, FINE, w - 5);
        } else { text(g, 'NO', w / 2, 11, 7.4, RED, FINE); text(g, 'PARKING', w / 2, 20.4, 5.6, RED, FINE, w - 4); text(g, 'ANY', w / 2, 28.4, 5, RED, FINE); text(g, 'TIME', w / 2, 35.4, 5, RED, FINE); }
        arrow(g, 15, 40.3, 27, 40.3, 1.2, 4, RED); arrow(g, 15, 40.3, 3, 40.3, 1.2, 4, RED);
      });
      if (latin || LETTER[cc]) return { out: 'disc', w: 60, h: 60, px: 4.4, ground: RED, draw: (g) => { disc(g, 30, 30, 23.6, WHITE); const halt = arg === 'B' && SADC.has(cc); text(g, halt ? 'S' : LETTER[cc] ?? 'E', 30, 43.6, 27, BLACK, STOUT); line(g, [13, 13, 47, 47], 5.4, RED, 'butt'); if (arg === 'B' && !halt) line(g, [47, 13, 13, 47], 5.4, RED, 'butt'); } };
      return { out: 'disc', w: 60, h: 60, px: 4.4, ground: RED, draw: (g) => { disc(g, 30, 30, 23.6, BLUE); line(g, [13, 13, 47, 47], 5.8, RED, 'butt'); if (arg === 'B') line(g, [47, 13, 13, 47], 5.8, RED, 'butt'); } };
    case 'park':
      if (american) return board(30, 45, WHITE, 8, (g, w, h) => { rim(g, w, h, 0.8, 0.5, 1.6, GREEN); text(g, '2', 8.4, 15, 11, GREEN, STOUT); text(g, 'HOUR', 20.6, 14.4, 4.6, GREEN, FINE, 14); text(g, 'PARKING', w / 2, 22.6, 4.8, GREEN, FINE, w - 4); text(g, '9AM-6PM', w / 2, 29, 4, GREEN, FINE, w - 5); text(g, 'EXCEPT SUNDAY', w / 2, 34, 2.8, GREEN, FINE, w - 5); arrow(g, 15, 39.6, 27, 39.6, 1.2, 4, GREEN); arrow(g, 15, 39.6, 3, 39.6, 1.2, 4, GREEN); });
      return board(50, 50, BLUE, 4.4, (g, w, h) => { rim(g, w, h, 1, 0.9, 2, WHITE); text(g, 'P', w / 2 + 1, 40, 30, WHITE, STOUT); });
    case 'crossing': // where people cross, at the crossing itself
      if (american || s.signs.warn[0] === 'diamond' && cc !== 'IE' && cc !== 'JP') return american ? warn('walk', NEON) : warn('walk');
      return { out: cc === 'JP' ? 'house' : 'rect', w: 60, h: 60, px: 5, ground: BLUE, draw: (g, w) => {
        if (cc !== 'JP') rim(g, w, w, 0.8, 0.7, 2.4, WHITE);
        tri(g, 30, cc === 'JP' ? 54 : 52, cc === 'JP' ? 50 : 52, 1.6, WHITE);
        g.save(); g.beginPath(); g.moveTo(30, 8); g.lineTo(55, 51.4); g.lineTo(5, 51.4); g.clip(); for (let i = 0; i < 6; i++) poly(g, [9 + i * 8, 51.5, 14 + i * 8, 51.5, 15.6 + i * 6.4, 46, 12 + i * 6.4, 46], BLACK); g.restore();
        at(g, 17, 20.6, 27, () => walker(g, BLACK), false);
      } };
    case 'priority': return { out: 'diamond', w: 64, h: 64, px: 3.6, ground: WHITE, draw: (g, w) => { const m = w / 2; g.save(); g.translate(m, m); poly(g, [0, -23, 23, 0, 0, 23, -23, 0], YELLOW); g.strokeStyle = BLACK; g.lineWidth = 0.5; g.strokeRect(0, 0, 0, 0); g.beginPath(); for (const [x, y] of [[0, -30.4], [30.4, 0], [0, 30.4], [-30.4, 0]]) g.lineTo(x, y); g.closePath(); g.stroke(); g.restore(); } };
    case 'chevron': { const [ground, ink] = s.chevron.map(css), wide = american || s.signs.warn[0] === 'diamond', w0 = wide ? 45 : 50, h0 = wide ? 60 : 50; return board(w0, h0, ground, 4.6, (g, w, h) => { const m = arg === 'L' ? -1 : 1, x = w / 2 + m * w * 0.36, b = w * 0.36; poly(g, [x, h / 2, x - m * h * 0.42, h * 0.04, x - m * (h * 0.42 + b), h * 0.04, x - m * b, h / 2, x - m * (h * 0.42 + b), h * 0.96, x - m * h * 0.42, h * 0.96], ink); }); }
    case 'keep': // pass on that hand
      if (us) return board(61, 76, WHITE, 5, (g, w, h) => { rim(g, w, h, 1.1, 1.2, 3.4, BLACK); text(g, 'KEEP', w / 2, 16, 10.5, BLACK, FINE); text(g, arg === 'L' ? 'LEFT' : 'RIGHT', w / 2, 30, 10.5, BLACK, FINE); arrow(g, arg === 'L' ? w - 16 : 16, 40, arg === 'L' ? 15 : w - 15, 68, 6.5, 17, BLACK); });
      return { out: 'disc', w: 60, h: 60, px: 4.4, ground: WHITE, draw: (g) => { disc(g, 30, 30, 28.8, BLUE); arrow(g, arg === 'L' ? 44 : 16, 16, arg === 'L' ? 14 : 46, 46, 8, 20, WHITE, 0.7); } };
    case 'arrow': return board(60, 30, NEON, 3.6, (g, w, h) => { rim(g, w, h, 1, 1, 1.6, BLACK); arrow(g, arg === 'L' ? 50 : 10, arg === 'L' ? 7 : 7, arg === 'L' ? 14 : 46, 23, 5, 13, BLACK); });
    case 'warn': return warn(arg);
    case 'button': return board(13, 20, WHITE, 9, (g, w) => { rim(g, w, 20, 0.4, 0.3, 0.8, BLACK); at(g, 3.2, 1.2, 6.6, () => walker(g, BLACK)); text(g, 'PUSH BUTTON', w / 2, 10.6, 1.4, BLACK, FINE, w - 2); text(g, 'FOR', w / 2, 13, 1.3, BLACK, FINE); arrow(g, 2.6, 16.6, 10.6, 16.6, 1.1, 3, BLACK); });
    case 'stickers': return board(24, 24, '#b9bdbd', 8, (g) => stickers(g));
    default: return warn('cross');
  }
}
const board = (w: number, h: number, ground: string, px: number, draw: Face['draw']): Face => ({ out: 'rect', w, h, px, ground, draw });

/** What people stick on the backs of signs: a sheet of four, none of them anybody's. */
function stickers(g: Ctx): void {
  box(g, 0.6, 0.6, 10.8, 10.8, 0, '#d8d4c8'); disc(g, 6, 5.4, 3.4, '#20262b'); disc(g, 4.8, 4.8, 0.8, '#d8d4c8'); disc(g, 7.2, 4.8, 0.8, '#d8d4c8'); text(g, 'NOPE', 6, 11, 1.9, '#20262b', STOUT);
  disc(g, 18, 6, 5.3, '#1d6f73'); disc(g, 18, 6, 4.1, '#e3b32a'); line(g, [15.6, 7.6, 18, 3.6, 20.4, 7.6], 1, '#1d6f73');
  box(g, 0.6, 13.4, 10.8, 7.4, 0.6, '#b3262b'); text(g, 'HELLO', 6, 17, 2.4, '#e6e2d6', STOUT); box(g, 1.4, 17.8, 9.2, 2.2, 0, '#e6e2d6'); g.strokeStyle = '#23272b'; g.lineWidth = 0.4; g.beginPath(); g.moveTo(2, 19.4); g.bezierCurveTo(4, 16.8, 5, 21, 7, 18.6); g.bezierCurveTo(8, 17.6, 9, 20, 10, 18.8); g.stroke();
  poly(g, [18, 12.8, 23, 22.6, 13, 22.6], '#17191b'); poly(g, [18, 15.4, 20.9, 21.4, 15.1, 21.4], '#d9d5ca');
}

export { measure };
