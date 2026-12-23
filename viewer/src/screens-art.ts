// What the lit boards of a bright square show (screens.ts). Every picture is painted here, from nothing: drinks, shows, flights
// and flowers that nobody sells, in the words of the country. No real maker's name or badge is among them, and none belongs here.

type G = OffscreenCanvasRenderingContext2D;
type R = () => number;
export interface Words { cold: string; fresh: string; tonight: string; hello: string; hungry: string; listen: string; look: string; drive: string; bloom: string; wake: string; fly: string; fresh2: string; show: string; stand: string[] }

const EN: Words = { cold: 'ICE COLD', fresh: 'FRESH', tonight: 'TONIGHT', hello: 'HELLO', hungry: 'HUNGRY?', listen: 'LISTEN', look: 'LOOK UP', drive: 'NIGHT DRIVE', bloom: 'BLOOM', wake: 'WAKE UP', fly: 'FLY AWAY', fresh2: 'NEW', show: 'THE LAST TRAIN HOME', stand: ['HOTEL', 'PIZZA', 'THEATRE', 'GIFTS', 'DELI', 'PARKING', 'CAMERAS', 'TICKETS'] };
const WORDS: Record<string, Words> = {
  JP: { cold: 'つめたい', fresh: '搾りたて', tonight: '今夜', hello: 'こんにちは', hungry: 'お腹すいた?', listen: '聴こう', look: '見上げて', drive: '夜のドライブ', bloom: '満開', wake: 'おはよう', fly: '旅に出よう', fresh2: '新発売', show: '終電の歌', stand: ['居酒屋', 'ラーメン', 'カラオケ', '焼肉', '喫茶', '寿司', '薬局', '電気'] },
  HK: { cold: '冰涼透心', fresh: '鮮榨', tonight: '今晚', hello: '你好', hungry: '肚餓未?', listen: '細聽', look: '抬頭看', drive: '夜車', bloom: '花開', wake: '早晨', fly: '出發', fresh2: '新登場', show: '尾班車', stand: ['海鮮酒家', '茶餐廳', '珠寶金行', '藥房', '相機', '燒臘', '酒樓', '冰室'] },
  TW: { cold: '冰涼', fresh: '現榨', tonight: '今晚', hello: '你好', hungry: '餓了嗎?', listen: '聆聽', look: '抬頭看', drive: '夜行', bloom: '花開', wake: '早安', fly: '出發', fresh2: '新上市', show: '末班車', stand: ['牛肉麵', '火鍋', '藥局', '電影院', '眼鏡', '滷味', '書店', '咖啡'] },
  CN: { cold: '冰爽', fresh: '鲜榨', tonight: '今晚', hello: '你好', hungry: '饿了吗?', listen: '聆听', look: '抬头看', drive: '夜行', bloom: '花开', wake: '早安', fly: '出发', fresh2: '新品', show: '末班车', stand: ['火锅', '酒店', '药房', '小吃', '茶楼', '眼镜', '书店', '面馆'] },
  KR: { cold: '시원하게', fresh: '신선한', tonight: '오늘 밤', hello: '안녕하세요', hungry: '배고파요?', listen: '들어봐요', look: '위를 봐', drive: '밤의 드라이브', bloom: '활짝', wake: '좋은 아침', fly: '떠나요', fresh2: '신상품', show: '막차', stand: ['노래방', '치킨', '카페', '약국', '서점', '냉면', '호텔', '안경'] },
  TH: { ...EN, hello: 'สวัสดี', cold: 'เย็นชื่นใจ', fresh: 'สดใหม่', tonight: 'คืนนี้', stand: ['กาแฟ', 'โรงแรม', 'อาหาร', 'HOTEL', 'MASSAGE', 'GOLD'] },
  ES: { cold: 'BIEN FRÍO', fresh: 'FRESCO', tonight: 'ESTA NOCHE', hello: 'HOLA', hungry: '¿HAMBRE?', listen: 'ESCUCHA', look: 'MIRA ARRIBA', drive: 'DE NOCHE', bloom: 'FLORECE', wake: 'DESPIERTA', fly: 'VUELA', fresh2: 'NUEVO', show: 'EL ÚLTIMO TREN', stand: ['TEATRO', 'CAFÉ', 'HOTEL', 'PIZZA', 'CINE', 'LIBROS', 'TANGO', 'FARMACIA'] },
};
WORDS.AR = WORDS.ES; WORDS.MX = WORDS.ES; WORDS.MO = WORDS.HK;
export const wordsOf = (cc: string): Words => WORDS[cc] ?? EN;

const SANS = 'Inter, "Helvetica Neue", Arial, "Hiragino Sans", "Noto Sans CJK JP", "PingFang HK", "Microsoft YaHei", IPAPGothic, "Noto Sans", sans-serif', SERIF = 'Georgia, "Times New Roman", "Hiragino Mincho ProN", "Songti TC", "Liberation Serif", serif';

/** A line as large as the box takes, in its middle or from its left. */
function line(g: G, s: string, x: number, y: number, w: number, h: number, color: string, o: { weight?: number; serif?: boolean; left?: boolean; italic?: boolean; stroke?: number } = {}): void {
  const font = (n: number): string => `${o.italic ? 'italic ' : ''}${o.weight ?? 800} ${n}px ${o.serif ? SERIF : SANS}`;
  g.font = font(100);
  const n = Math.min((w / Math.max(g.measureText(s).width, 1)) * 100, h * 1.12);
  g.font = font(n);
  g.textAlign = o.left ? 'left' : 'center';
  g.textBaseline = 'middle';
  const px = o.left ? x : x + w / 2, py = y + h / 2 + n * 0.03;
  if (o.stroke) { g.strokeStyle = color; g.lineWidth = o.stroke; g.strokeText(s, px, py); } else { g.fillStyle = color; g.fillText(s, px, py); }
}
/** Two or three words one over another where the box is upright. */
function words(g: G, s: string, x: number, y: number, w: number, h: number, color: string, o: Parameters<typeof line>[7] = {}): void {
  const parts = s.split(' '), rows = h > w * 0.45 && parts.length > 1 ? parts : [s];
  rows.forEach((t, i) => line(g, t, x, y + (h / rows.length) * i, w, (h / rows.length) * 0.92, color, o));
}
function wash(g: G, w: number, h: number, stops: string[], angle = Math.PI / 2): void {
  const c = Math.cos(angle), s = Math.sin(angle), l = (Math.abs(c) * w + Math.abs(s) * h) / 2, q = g.createLinearGradient(w / 2 - c * l, h / 2 - s * l, w / 2 + c * l, h / 2 + s * l);
  stops.forEach((k, i) => q.addColorStop(i / (stops.length - 1), k));
  g.fillStyle = q;
  g.fillRect(0, 0, w, h);
}
function glow(g: G, x: number, y: number, r: number, color: string, rim = 'rgba(0,0,0,0)'): void {
  const q = g.createRadialGradient(x, y, 0, x, y, r);
  q.addColorStop(0, color); q.addColorStop(1, rim);
  g.fillStyle = q;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}
const disc = (g: G, x: number, y: number, r: number, c: string | CanvasGradient): void => { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); };
const slab = (g: G, x: number, y: number, w: number, h: number, r: number, c: string | CanvasGradient): void => { g.fillStyle = c; g.beginPath(); g.roundRect(x, y, w, h, r); g.fill(); };
/** something round and shiny: from its left edge to its right, dark, bright, dark */
function shine(g: G, x: number, w: number, dark: string, mid: string, lit: string): CanvasGradient {
  const q = g.createLinearGradient(x, 0, x + w, 0);
  q.addColorStop(0, dark); q.addColorStop(0.2, mid); q.addColorStop(0.32, lit); q.addColorStop(0.42, mid); q.addColorStop(0.8, mid); q.addColorStop(1, dark);
  return q;
}
/** Where the thing goes and where its words: beside each other on a wide board, one over the other on a tall one. */
function halves(w: number, h: number): { x: number; y: number; s: number; tx: number; ty: number; tw: number; th: number } {
  if (w > h * 1.4) { const s = h * 0.9; return { x: w - s * 0.62 - w * 0.06, y: h / 2, s, tx: w * 0.06, ty: h * 0.2, tw: w - s * 1.17 - w * 0.14, th: h * 0.6 }; }
  if (h > w * 1.4) { const s = Math.min(w * 0.95, h * 0.6); return { x: w / 2, y: h * 0.66, s, tx: w * 0.08, ty: h * 0.05, tw: w * 0.84, th: h * 0.28 }; }
  return { x: w / 2, y: h * 0.58, s: h * 0.72, tx: w * 0.08, ty: h * 0.03, tw: w * 0.84, th: h * 0.19 };
}

type Design = (g: G, w: number, h: number, r: R, k: Words, now: { h: number; m: number; place: string; warm: string }) => void;

const cold: Design = (g, w, h, r, k) => {
  const p = r() < 0.5 ? ['#ff3b2f', '#c1121f', '#7d0a16'] : ['#19c2d8', '#0a7fb0', '#083d77'];
  wash(g, w, h, p, 0.9);
  const b = halves(w, h), s = b.s, cw = s * 0.36, top = b.y - s * 0.46, tall = s * 0.92;
  glow(g, b.x, b.y, s * 0.8, 'rgba(255,255,255,0.45)', 'rgba(255,255,255,0)');
  slab(g, b.x - cw / 2, top + s * 0.05, cw, tall - s * 0.1, s * 0.05, shine(g, b.x - cw / 2, cw, '#8d949c', '#dfe5ea', '#ffffff'));
  slab(g, b.x - cw / 2, top + s * 0.16, cw, tall - s * 0.32, 0, shine(g, b.x - cw / 2, cw, p[2], p[0], '#ffd9d0'));
  g.save(); g.translate(b.x, b.y); g.rotate(-Math.PI / 2); line(g, k.cold.split(' ')[0], -s * 0.27, -cw * 0.3, s * 0.54, cw * 0.6, '#ffffff', { weight: 900, italic: true }); g.restore();
  slab(g, b.x - cw * 0.42, top, cw * 0.84, s * 0.05, s * 0.02, shine(g, b.x - cw * 0.42, cw * 0.84, '#777d85', '#cfd6dc', '#ffffff'));
  for (let i = 0; i < 90; i++) { const x = b.x + (r() - 0.5) * cw * 0.96, y = top + s * 0.1 + r() * tall * 0.8, q = s * (0.003 + r() * 0.008); disc(g, x, y, q, 'rgba(255,255,255,0.55)'); disc(g, x + q * 0.3, y + q * 0.3, q * 0.7, 'rgba(0,30,60,0.18)'); }
  for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(255,255,255,${0.15 + r() * 0.3})`; g.lineWidth = h * 0.004; g.beginPath(); g.arc(r() * w, r() * h, h * (0.01 + r() * 0.03), 0, 7); g.stroke(); }
  words(g, k.cold, b.tx, b.ty, b.tw, b.th, '#ffffff', { weight: 900, italic: true });
};
const travel: Design = (g, w, h, r, k) => {
  wash(g, w, h, r() < 0.5 ? ['#20104f', '#a13a7a', '#ff8a4c', '#ffd27a'] : ['#0b4f9c', '#3aa0dd', '#a8e0f0', '#fff0c9']);
  const sx = w * (0.55 + r() * 0.3), sy = h * 0.62, u = Math.min(w, h);
  glow(g, sx, sy, u * 0.7, 'rgba(255,240,190,0.8)', 'rgba(255,200,120,0)'); disc(g, sx, sy, u * 0.13, '#fff6d8');
  ['#7a4a86', '#4a2f6e', '#241a4a'].forEach((c, i) => {
    g.fillStyle = c; g.beginPath(); g.moveTo(0, h);
    const a = r() * 9, f = 2 + r() * 3;
    for (let x = 0; x <= 60; x++) { const t = x / 60; g.lineTo(t * w, h * (0.68 + i * 0.09) - u * 0.07 * (Math.sin(t * f * 3 + a) + 0.6 * Math.abs(Math.sin(t * f * 7 + a * 2)))); }
    g.lineTo(w, h); g.fill();
  });
  g.save(); g.translate(w * 0.3, h * 0.55); g.rotate(-0.28); g.scale(u * 0.0042, u * 0.0042); g.fillStyle = '#ffffff';
  g.beginPath(); g.ellipse(0, 0, 46, 5.5, 0, 0, 7); g.fill();
  for (const s of [1, -1]) { g.beginPath(); g.moveTo(10, 0); g.lineTo(-16, 34 * s); g.lineTo(-24, 34 * s); g.lineTo(-8, 0); g.fill(); g.beginPath(); g.moveTo(-34, 0); g.lineTo(-46, 13 * s); g.lineTo(-50, 13 * s); g.lineTo(-43, 0); g.fill(); }
  g.restore();
  words(g, k.fly, w * 0.07, h * 0.06, w * 0.86, h * (h > w ? 0.24 : 0.3), '#ffffff', { weight: 900 });
};
const loud: Design = (g, w, h, r, k) => {
  const [a, b] = [['#ffe14d', '#111111'], ['#ff4fa3', '#fff4e8'], ['#1b1bff', '#e8ff3c'], ['#ff5a1f', '#1a0b3b'], ['#00d08a', '#062b22']][Math.floor(r() * 5)], n = Math.max(2, Math.round((h / w) * 4.5)), t = k.fresh2;
  g.fillStyle = a; g.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) { const y = (h / n) * i, full = i === Math.floor(n / 2); line(g, `${t} ${t} ${t}`.slice(0, w > h * 1.5 ? 99 : t.length * 2 + 1), w * 0.02, y + h * 0.01, w * 0.96, (h / n) * 0.9, b, full ? { weight: 900 } : { weight: 900, stroke: h * 0.006 }); }
};
const theatre: Design = (g, w, h, r, k) => {
  wash(g, w, h, r() < 0.5 ? ['#2a0610', '#7c0f1f', '#1a0308'] : ['#050716', '#14224f', '#04050d']);
  const u = Math.min(w, h);
  for (const x of [0.2, 0.8]) { g.save(); g.globalCompositeOperation = 'lighter'; const q = g.createLinearGradient(w * x, 0, w / 2, h); q.addColorStop(0, 'rgba(255,225,160,0.55)'); q.addColorStop(1, 'rgba(255,225,160,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(w * x, -h * 0.05); g.lineTo(w * 0.5 - w * 0.28, h); g.lineTo(w * 0.5 + w * 0.28, h); g.fill(); g.restore(); }
  // a train coming out of the dark, seen from ahead
  const x = w / 2, y = h * 0.78, s = u * 0.2;
  glow(g, x, y, s * 2.6, 'rgba(255,210,120,0.85)', 'rgba(255,190,90,0)');
  slab(g, x - s * 0.62, y - s * 0.95, s * 1.24, s * 1.9, s * 0.3, '#0d0d12'); slab(g, x - s * 0.44, y - s * 0.72, s * 0.88, s * 0.62, s * 0.1, '#ffd98a');
  for (const q of [-1, 1]) disc(g, x + q * s * 0.36, y + s * 0.42, s * 0.15, '#fffbe6');
  for (let i = 0, n = 26; i < n; i++) for (const q of [0.025, 0.975]) { disc(g, (w * (i + 0.5)) / n, h * q, u * 0.012, '#ffdf8f'); if (i < n * (h / w)) disc(g, w * (q < 0.5 ? 0.02 : 0.98), (h * (i + 0.5)) / (n * (h / w)), u * 0.012, '#ffdf8f'); }
  words(g, k.show, w * 0.1, h * 0.09, w * 0.8, h * (h > w ? 0.42 : 0.38), '#ffe7ae', { serif: true, weight: 700 });
  line(g, '★ ★ ★ ★ ★', w * 0.3, h * (h > w ? 0.53 : 0.49), w * 0.4, h * 0.06, '#ffcf5a');
};
const watch: Design = (g, w, h, r, _k, now) => {
  wash(g, w, h, r() < 0.5 ? ['#0b1a14', '#123c2c', '#050b08'] : ['#101014', '#34343c', '#0a0a0c'], 0.6);
  const s = Math.min(w, h) * 0.4, x = w > h * 1.4 ? w * 0.68 : w / 2, y = h > w * 1.4 ? h * 0.6 : h / 2;
  slab(g, x - s * 0.42, -h * 0.1, s * 0.84, h * 1.2, 0, shine(g, x - s * 0.42, s * 0.84, '#2c1a10', '#6b4226', '#a06a42'));
  disc(g, x, y, s * 1.08, shine(g, x - s, s * 2, '#5e4a22', '#d9b562', '#fff3c4')); disc(g, x, y, s * 0.95, '#f3f1ea');
  for (let i = 0; i < 60; i++) { const a = (i * Math.PI) / 30, q = i % 5 ? 0.86 : 0.76; g.strokeStyle = '#1b1b1b'; g.lineWidth = s * (i % 5 ? 0.01 : 0.035); g.beginPath(); g.moveTo(x + Math.sin(a) * s * q, y - Math.cos(a) * s * q); g.lineTo(x + Math.sin(a) * s * 0.9, y - Math.cos(a) * s * 0.9); g.stroke(); }
  for (const [a, l, q] of [[((now.h % 12) + now.m / 60) / 12, 0.5, 0.06], [now.m / 60, 0.76, 0.04]]) { g.strokeStyle = '#16161a'; g.lineCap = 'round'; g.lineWidth = s * q; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.sin(a * 2 * Math.PI) * s * l, y - Math.cos(a * 2 * Math.PI) * s * l); g.stroke(); }
  disc(g, x, y, s * 0.05, '#b8862e');
  const t = `${String(now.h).padStart(2, '0')}:${String(now.m).padStart(2, '0')}`;
  if (w > h * 1.4) line(g, t, w * 0.05, h * 0.3, w * 0.34, h * 0.4, '#f1e3b6', { serif: true, weight: 400 }); else line(g, t, w * 0.2, h * 0.02, w * 0.6, h * 0.12, '#f1e3b6', { serif: true, weight: 400 });
};
const burger: Design = (g, w, h, r, k) => {
  wash(g, w, h, r() < 0.5 ? ['#ffcf33', '#ff9d1c'] : ['#e8422e', '#a81616']);
  const b = halves(w, h), s = b.s * 0.92, x = b.x, y = b.y, t = s * 0.5;
  g.fillStyle = 'rgba(80,20,0,0.25)'; g.beginPath(); g.ellipse(x, y + s * 0.42, t * 1.1, s * 0.06, 0, 0, 7); g.fill();
  const bun = shine(g, x - t, t * 2, '#8a4312', '#d98a34', '#f7c676');
  slab(g, x - t * 0.96, y + s * 0.22, t * 1.92, s * 0.18, s * 0.08, bun);
  slab(g, x - t, y + s * 0.10, t * 2, s * 0.14, s * 0.06, shine(g, x - t, t * 2, '#2a1109', '#5a2a17', '#7d452b'));
  g.fillStyle = '#ffc52e'; g.beginPath(); g.moveTo(x - t * 1.04, y + s * 0.08); g.lineTo(x + t * 1.04, y + s * 0.08); g.lineTo(x + t * 0.5, y + s * 0.2); g.lineTo(x + t * 0.2, y + s * 0.1); g.lineTo(x - t * 0.4, y + s * 0.21); g.fill();
  for (const q of [-0.5, 0.05, 0.55]) slab(g, x + q * t - t * 0.36, y + s * 0.02, t * 0.72, s * 0.07, s * 0.03, '#d6281d');
  g.fillStyle = '#5fae2f'; g.beginPath(); g.moveTo(x - t * 1.08, y); for (let i = 0; i <= 24; i++) g.lineTo(x - t * 1.08 + (t * 2.16 * i) / 24, y + s * (0.035 + 0.03 * Math.sin(i * 1.9))); g.lineTo(x + t * 1.08, y - s * 0.03); g.lineTo(x - t * 1.08, y - s * 0.03); g.fill();
  g.fillStyle = bun; g.beginPath(); g.moveTo(x - t, y - s * 0.02); g.bezierCurveTo(x - t * 1.02, y - s * 0.52, x + t * 1.02, y - s * 0.52, x + t, y - s * 0.02); g.fill();
  for (let i = 0; i < 34; i++) { const a = (r() - 0.5) * 1.6, q = r(); g.save(); g.translate(x + a * t * 0.95 * Math.sqrt(1 - q * 0.6), y - s * (0.10 + 0.25 * q * Math.cos(a * 1.2))); g.rotate(r() * 3); g.fillStyle = '#fff1cf'; g.beginPath(); g.ellipse(0, 0, s * 0.016, s * 0.008, 0, 0, 7); g.fill(); g.restore(); }
  words(g, k.hungry, b.tx, b.ty, b.tw, b.th, r() < 0.5 ? '#fff8e2' : '#4a0f08', { weight: 900 });
};
const fruit: Design = (g, w, h, r, k) => {
  const [sky, rind, flesh, pale] = [['#fff3d6', '#ff8a00', '#ffb347', '#fff0cf'], ['#e9ffd9', '#3d9a1f', '#c6e86a', '#f5ffe0'], ['#ffe3e8', '#e23b4e', '#ff8a8f', '#ffeceb']][Math.floor(r() * 3)], u = Math.min(w, h);
  g.fillStyle = sky; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 7; i++) {
    const R0 = u * (0.16 + r() * 0.24), x = w * r(), y = h * (0.35 + r() * 0.7), a0 = r() * 3;
    disc(g, x, y, R0, rind); disc(g, x, y, R0 * 0.92, pale);
    for (let j = 0; j < 9; j++) { const a = a0 + (j * 2 * Math.PI) / 9; g.save(); g.translate(x, y); g.rotate(a); g.fillStyle = flesh; g.beginPath(); g.moveTo(R0 * 0.08, 0); g.lineTo(R0 * 0.78, -R0 * 0.24); g.quadraticCurveTo(R0 * 0.92, 0, R0 * 0.78, R0 * 0.24); g.fill(); g.restore(); }
    glow(g, x - R0 * 0.3, y - R0 * 0.3, R0 * 0.5, 'rgba(255,255,255,0.45)', 'rgba(255,255,255,0)');
  }
  words(g, k.fresh, w * 0.08, h * 0.05, w * 0.84, h * 0.3, rind, { weight: 900 });
};
const flow: Design = (g, w, h, r) => {
  const p = [['#ff2e63', '#7a1cff', '#08d9d6', '#120a2a'], ['#ffb300', '#ff3d00', '#c2185b', '#1a0533'], ['#00e5a8', '#0077ff', '#5b2bff', '#04102b']][Math.floor(r() * 3)];
  wash(g, w, h, [p[3], p[2], p[3]], r() * 3);
  g.globalCompositeOperation = 'screen';
  for (let i = 0; i < 26; i++) { const a = r() * 6, y = h * (0.1 + 0.8 * (i / 26)), z = h * (0.10 + r() * 0.2); g.strokeStyle = p[i % 3]; g.globalAlpha = 0.45; g.lineWidth = h * (0.02 + r() * 0.05); g.beginPath(); for (let q = 0; q <= 50; q++) { const t = q / 50; g.lineTo(t * w, y + z * Math.sin(t * 5 + a) * Math.cos(t * 2.3 + i * 0.13)); } g.stroke(); }
  g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
};
const eye: Design = (g, w, h, r, k) => {
  wash(g, w, h, ['#f7c9a9', '#e79b7a']);
  const x = w / 2, y = h * (h > w * 1.4 ? 0.6 : 0.55), s = Math.min(w * 0.46, h * 0.62), hue = ['#1f7fd0', '#2f9a5a', '#8a5a24'][Math.floor(r() * 3)];
  const lid = (): void => { g.beginPath(); g.moveTo(x - s, y + s * 0.05); g.bezierCurveTo(x - s * 0.5, y - s * 0.62, x + s * 0.5, y - s * 0.62, x + s, y); g.bezierCurveTo(x + s * 0.5, y + s * 0.45, x - s * 0.5, y + s * 0.45, x - s, y + s * 0.05); };
  g.save(); lid(); g.fillStyle = '#fbf7f2'; g.fill(); g.clip();
  disc(g, x, y - s * 0.06, s * 0.38, '#10202c'); disc(g, x, y - s * 0.06, s * 0.35, hue);
  for (let i = 0; i < 90; i++) { const a = r() * 7, q = 0.17 + r() * 0.05; g.strokeStyle = `rgba(255,255,255,${0.08 + r() * 0.25})`; g.lineWidth = s * 0.006; g.beginPath(); g.moveTo(x + Math.cos(a) * s * q, y - s * 0.06 + Math.sin(a) * s * q); g.lineTo(x + Math.cos(a) * s * 0.34, y - s * 0.06 + Math.sin(a) * s * 0.34); g.stroke(); }
  disc(g, x, y - s * 0.06, s * 0.16, '#050506'); disc(g, x + s * 0.1, y - s * 0.17, s * 0.055, '#ffffff'); g.restore();
  g.strokeStyle = '#2a120c'; g.lineWidth = s * 0.05; lid(); g.stroke();
  for (let i = 0; i < 17; i++) { const t = i / 16, a = -2.6 + t * 2.1, px = x + (t - 0.5) * s * 1.8, py = y - s * 0.45 * Math.sin(Math.PI * (0.08 + t * 0.84)); g.lineWidth = s * 0.022; g.beginPath(); g.moveTo(px, py); g.quadraticCurveTo(px + Math.cos(a) * s * 0.1, py + Math.sin(a) * s * 0.16, px + Math.cos(a) * s * 0.22, py + Math.sin(a) * s * 0.22); g.stroke(); }
  if (h > w * 0.8) words(g, k.look, w * 0.1, h * 0.05, w * 0.8, h * 0.17, '#7a1f2b', { serif: true, weight: 700, italic: true });
};
const city: Design = (g, w, h, r, k) => {
  wash(g, w, h, ['#06071c', '#2b1a5c', '#d1477a']);
  const u = Math.min(w, h);
  disc(g, w * 0.8, h * 0.24, u * 0.1, '#fff2d0');
  for (let l = 0; l < 3; l++) for (let x = -u * 0.05; x < w;) { const b = u * (0.05 + r() * 0.1), t = h * (0.2 + r() * 0.35) * (1 - l * 0.2); g.fillStyle = ['#2a1c55', '#170f38', '#07060f'][l]; g.fillRect(x, h - t, b, t); if (l > 0) for (let yy = h - t + u * 0.02; yy < h; yy += u * 0.026) for (let xx = x + b * 0.12; xx < x + b * 0.85; xx += u * 0.02) if (r() < 0.45) { g.fillStyle = r() < 0.8 ? '#ffd77a' : '#9fd8ff'; g.fillRect(xx, yy, u * 0.009, u * 0.012); } x += b * 1.06; }
  words(g, k.tonight, w * 0.07, h * 0.07, w * (w > h * 1.4 ? 0.6 : 0.86), h * (h > w ? 0.16 : 0.3), '#ffffff', { weight: 900 });
};
const vinyl: Design = (g, w, h, r, k) => {
  const c = ['#ff6b35', '#00b8a9', '#f8c630'][Math.floor(r() * 3)];
  g.fillStyle = c; g.fillRect(0, 0, w, h);
  const b = halves(w, h), s = b.s * 0.52;
  disc(g, b.x + s * 0.04, b.y + s * 0.05, s, 'rgba(0,0,0,0.25)'); disc(g, b.x, b.y, s, '#111113');
  for (let i = 0; i < 26; i++) { g.strokeStyle = `rgba(255,255,255,${i % 5 ? 0.05 : 0.14})`; g.lineWidth = s * 0.006; g.beginPath(); g.arc(b.x, b.y, s * (0.38 + i * 0.023), 0, 7); g.stroke(); }
  for (const a of [0.6, 0.6 + Math.PI]) { g.fillStyle = 'rgba(255,255,255,0.16)'; g.beginPath(); g.moveTo(b.x, b.y); g.arc(b.x, b.y, s * 0.97, a, a + 0.35); g.fill(); }
  disc(g, b.x, b.y, s * 0.33, '#fff3dc'); disc(g, b.x, b.y, s * 0.2, c); disc(g, b.x, b.y, s * 0.035, '#111113');
  words(g, k.listen, b.tx, b.ty, b.tw, b.th, '#151515', { weight: 900 });
};
const road: Design = (g, w, h, r, k) => {
  wash(g, w, h, ['#02030a', '#0c1a3a', '#1c3565', '#070a14']);
  const u = Math.min(w, h), y = h * 0.66, x = w * (w > h * 1.4 ? 0.64 : 0.5), s = u * 0.36;
  for (let i = 0; i < 40; i++) disc(g, r() * w, r() * h * 0.5, u * 0.003, 'rgba(255,255,255,0.7)');
  g.fillStyle = '#0a0c14'; g.fillRect(0, y + s * 0.3, w, h);
  g.fillStyle = '#11131c'; g.beginPath(); g.moveTo(x - s * 1.05, y + s * 0.34); g.bezierCurveTo(x - s * 1.1, y - s * 0.1, x - s * 0.78, y - s * 0.12, x - s * 0.62, y - s * 0.2); g.bezierCurveTo(x - s * 0.45, y - s * 0.55, x + s * 0.45, y - s * 0.55, x + s * 0.62, y - s * 0.2); g.bezierCurveTo(x + s * 0.78, y - s * 0.12, x + s * 1.1, y - s * 0.1, x + s * 1.05, y + s * 0.34); g.fill();
  g.strokeStyle = 'rgba(150,190,255,0.75)'; g.lineWidth = s * 0.012; g.beginPath(); g.moveTo(x - s * 0.62, y - s * 0.2); g.bezierCurveTo(x - s * 0.45, y - s * 0.55, x + s * 0.45, y - s * 0.55, x + s * 0.62, y - s * 0.2); g.stroke();
  for (const q of [-1, 1]) { glow(g, x + q * s * 0.74, y + s * 0.05, s * 0.8, 'rgba(200,225,255,0.9)', 'rgba(120,170,255,0)'); slab(g, x + q * s * 0.74 - s * 0.16, y + s * 0.02, s * 0.32, s * 0.07, s * 0.03, '#ffffff'); }
  words(g, k.drive, w * 0.06, h * 0.07, w * (w > h * 1.4 ? 0.5 : 0.88), h * 0.26, '#dfeaff', { weight: 300 });
};
const flower: Design = (g, w, h, r, k) => {
  const p = [['#ffe9f1', '#ff5d8f', '#ffc2d4'], ['#2b0f54', '#ff9de2', '#ffd6f5'], ['#fff6d6', '#ff7a1a', '#ffd08a']][Math.floor(r() * 3)], u = Math.min(w, h);
  g.fillStyle = p[0]; g.fillRect(0, 0, w, h);
  for (let i = 0; i < 6; i++) { const x = i ? w * r() : w * 0.5, y = i ? h * (0.2 + 0.85 * r()) : h * 0.62, s = u * (i ? 0.12 + r() * 0.14 : 0.36); for (let l = 0; l < 3; l++) for (let j = 0; j < 9; j++) { g.save(); g.translate(x, y); g.rotate((j * 2 * Math.PI) / 9 + l * 0.35 + i); const z = s * (1 - l * 0.28), q = g.createLinearGradient(0, 0, z, 0); q.addColorStop(0, p[1]); q.addColorStop(1, p[2]); g.fillStyle = q; g.strokeStyle = 'rgba(120,0,50,0.15)'; g.lineWidth = z * 0.012; g.beginPath(); g.ellipse(z * 0.55, 0, z * 0.46, z * 0.22, 0, 0, 7); g.fill(); g.stroke(); g.restore(); } disc(g, x, y, s * 0.16, '#ffd23f'); }
  words(g, k.bloom, w * 0.1, h * 0.05, w * 0.8, h * 0.2, p[1], { serif: true, italic: true, weight: 700 });
};
const coffee: Design = (g, w, h, r, k) => {
  wash(g, w, h, r() < 0.5 ? ['#f3e3cd', '#d8b48a'] : ['#12352f', '#0a1f1c']);
  const b = halves(w, h), s = b.s, x = b.x, y = b.y, dark = '#3a1f10';
  g.fillStyle = 'rgba(0,0,0,0.18)'; g.beginPath(); g.ellipse(x, y + s * 0.42, s * 0.42, s * 0.06, 0, 0, 7); g.fill();
  g.strokeStyle = '#ffffff'; g.lineWidth = s * 0.06; g.beginPath(); g.arc(x + s * 0.3, y + s * 0.12, s * 0.13, -1.4, 1.5); g.stroke();
  g.fillStyle = shine(g, x - s * 0.3, s * 0.6, '#b9b4ad', '#f6f3ee', '#ffffff'); g.beginPath(); g.moveTo(x - s * 0.3, y - s * 0.06); g.lineTo(x + s * 0.3, y - s * 0.06); g.bezierCurveTo(x + s * 0.3, y + s * 0.28, x + s * 0.2, y + s * 0.4, x, y + s * 0.4); g.bezierCurveTo(x - s * 0.2, y + s * 0.4, x - s * 0.3, y + s * 0.28, x - s * 0.3, y - s * 0.06); g.fill();
  g.fillStyle = '#f6f3ee'; g.beginPath(); g.ellipse(x, y - s * 0.06, s * 0.3, s * 0.07, 0, 0, 7); g.fill(); g.fillStyle = dark; g.beginPath(); g.ellipse(x, y - s * 0.055, s * 0.265, s * 0.055, 0, 0, 7); g.fill();
  for (const q of [-0.12, 0, 0.12]) { g.strokeStyle = 'rgba(255,255,255,0.6)'; g.lineWidth = s * 0.025; g.beginPath(); g.moveTo(x + q * s, y - s * 0.14); g.bezierCurveTo(x + (q - 0.08) * s, y - s * 0.25, x + (q + 0.08) * s, y - s * 0.33, x + q * s, y - s * 0.46); g.stroke(); }
  words(g, k.wake, b.tx, b.ty, b.tw, b.th, h > 0 && r() < 0.5 ? '#c8642a' : '#e39a4a', { weight: 900 });
};
const ticker: Design = (g, w, h, r, _k, now) => {
  g.fillStyle = '#050505'; g.fillRect(0, 0, w, h);
  const t = `${String(now.h).padStart(2, '0')}:${String(now.m).padStart(2, '0')}`, c = r() < 0.5 ? '#ffb02e' : '#37ff8b';
  line(g, `${t}   ${now.warm}   ${now.place}`, w * 0.03, h * 0.14, w * 0.94, h * 0.72, c, { weight: 700 });
};
const greet: Design = (g, w, h, r, k) => {
  wash(g, w, h, [['#ff9a8b', '#ff6a88', '#ff99ac'], ['#4facfe', '#00f2fe'], ['#43e97b', '#38f9d7'], ['#fa709a', '#fee140']][Math.floor(r() * 4)], 0.7);
  for (let i = 0; i < 9; i++) glow(g, r() * w, r() * h, Math.min(w, h) * (0.2 + r() * 0.4), 'rgba(255,255,255,0.35)', 'rgba(255,255,255,0)');
  words(g, k.hello, w * 0.08, h * 0.25, w * 0.84, h * 0.5, '#ffffff', { weight: 900 });
};

/** For each shape of board (photocopy/screens.py, SHAPES) what may be on it. Boards that stand out come after. */
const PLAY: Design[][] = [
  [ticker, travel, flow, greet, city],
  [cold, travel, theatre, burger, watch, city, road, vinyl],
  [fruit, eye, flower, coffee, loud, theatre, flow],
  [cold, theatre, flower, coffee, watch, loud],
];
const FORM = [4, 2, 1, 0.5];
export const SIDE = 512;
/** A line of running words lies in a picture as so many rows, one after the other. */
export const ROWS = 8;
/** Of each shape, which pictures are its own: the first, and how many. After the five shapes come the running words. */
export interface Album { data: Uint8Array; count: number; first: number[]; many: number[]; /** what each picture shows: the same number for the same subject in another shape */ of: number[] }

/** A board that stands out: its word from top to bottom, in tubes of light on something dark, or dark on something lit. */
function stand(g: G, w: number, h: number, i: number, k: Words): void {
  const [back, ink] = [['#b3121d', '#fff6e0'], ['#0c2f7a', '#ffe14d'], ['#0b0b0d', '#ff3b5c'], ['#f7f3e6', '#c0141f'], ['#0c5b3a', '#fff3c4'], ['#0b0b0d', '#45e6ff'], ['#ffd21f', '#16161a'], ['#5b1390', '#ffe9ff']][i % 8], s = [...k.stand[i % k.stand.length]];
  g.fillStyle = back; g.fillRect(0, 0, w, h);
  g.strokeStyle = ink; g.lineWidth = w * 0.03; g.strokeRect(w * 0.05, w * 0.05, w * 0.9, h - w * 0.1);
  const n = s.length, pad = w * 0.16, each = (h - pad * 2) / n;
  const tall = Math.min(each, w * 0.95);
  s.forEach((c, j) => line(g, c === 'ー' ? '｜' : c, w * 0.12, pad + each * j + (each - tall) / 2, w * 0.76, tall, ink, { weight: 900 })); // a long sound stands upright where words do
}

/** Paint them all. */
/** What runs round the corner over the shops: the hour, the weather and good wishes, once round in ROWS rows. */
function running(i: number, k: Words, now: Parameters<Design>[5]): OffscreenCanvas {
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

export function paint(cc: string, now: Parameters<Design>[5]): Album {
  const k = wordsOf(cc), stands = 8, count = PLAY.reduce((n, p) => n + p.length, 0) + stands + 2, data = new Uint8Array(SIDE * SIDE * 4 * count), first: number[] = [], many: number[] = [];
  const out = new OffscreenCanvas(SIDE, SIDE), o = out.getContext('2d', { willReadFrequently: true })!;
  let at = 0, seed = 7;
  const r: R = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const keep = (cv: OffscreenCanvas): void => { o.imageSmoothingQuality = 'high'; o.drawImage(cv, 0, 0, SIDE, SIDE); data.set(o.getImageData(0, 0, SIDE, SIDE).data, at++ * SIDE * SIDE * 4); };
  PLAY.forEach((p, i) => {
    const w = FORM[i] >= 1 ? 1024 : 512, h = w / FORM[i];
    first.push(at); many.push(p.length);
    for (const d of p) { const cv = new OffscreenCanvas(w, h), g = cv.getContext('2d')!; d(g, w, h, r, k, now); keep(cv); }
  });
  first.push(at); many.push(stands);
  for (let i = 0; i < stands; i++) { const cv = new OffscreenCanvas(256, 1024); stand(cv.getContext('2d')!, 256, 1024, i, k); keep(cv); }
  first.push(at); many.push(2);
  for (let i = 0; i < 2; i++) keep(running(i, k, now));
  const subjects = [...new Set(PLAY.flat())];
  const of = [...PLAY.flat().map((d) => subjects.indexOf(d)), ...Array.from({ length: stands + 2 }, (_, i) => 100 + i)];
  return { data, count, first, many, of };
}
