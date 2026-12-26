// What shape.ts sees in the outlines: node plans.mjs OUT.svg SITE.json ...  (front at the left of each, its axis red, arms blue, the far end green, teeth as dots)
import { readFileSync, writeFileSync } from 'node:fs';
import { read, from } from '../../src/draft/great/shape';
import { plan } from '../../src/draft/great/plan';
import { brief } from '../../src/draft/great/brief';
const [out, ...fs] = process.argv.slice(2), C = 320, per = 5, o: string[] = [];
fs.forEach((f, k) => { const s = JSON.parse(readFileSync(f, 'utf8')), b = brief(s), S = read(s, b.kind === 'church' ? 'east' : 'street'), m = (C - 40) / Math.max(S.frame.L, ...S.left.map((v, i) => v + S.right[i])), X = (k % per) * C + 20, Y = Math.floor(k / per) * C + C / 2, p = (q: readonly number[]): string => { const [a, t] = from(S.frame, q[0], q[1]); return `${(X + a * m).toFixed(1)},${(Y + t * m).toFixed(1)}`; };
  const Q = b.kind === 'church' ? plan(s, S, b) : null, poly = (r: readonly (readonly number[])[], c: string): void => { o.push(`<polygon points="${r.map(p).join(' ')}" fill="none" stroke="${c}" stroke-width="1.5"/>`); };
  o.push(`<polygon points="${S.ring.map(p).join(' ')}" fill="#ddd" stroke="#888"/>`, ...S.holes.map((h) => `<polygon points="${h.map(p).join(' ')}" fill="#fff" stroke="#888"/>`));
  if (Q) { poly(Q.body, '#0a0'); if (Q.cross) poly(Q.cross, 'blue'); poly(Q.vessel, 'red'); for (const t of Q.towers) o.push(`<rect x="${X + (t.s - t.r) * m}" y="${Y + (t.t - t.r) * m}" width="${2 * t.r * m}" height="${2 * t.r * m}" fill="${t.told ? '#f808' : '#fc06'}"/>`, `<text x="${X + (t.s - t.r) * m}" y="${Y + t.t * m}" font-size="9">${t.shaft.toFixed(0)}/${t.top.toFixed(0)}</text>`); }
  else { o.push(`<line x1="${X}" x2="${X + S.frame.L * m}" y1="${Y}" y2="${Y}" stroke="red"/>`, ...S.towers.map((t) => `<circle cx="${X + t.s * m}" cy="${Y + t.t * m}" r="${t.r * m}" fill="#f808"/>`)); }
  o.push(...S.teeth.map((t) => { const q = p([t.x, t.z]).split(','); return `<circle cx="${q[0]}" cy="${q[1]}" r="2" fill="#c0c"/>`; }), `<text x="${X}" y="${Y - C / 2 + 14}" font-size="11">${k} ${s.name.replace(/[&<]/g, '').slice(0, 26)} ${s.cc} ${b.manner} ${b.year}</text>`, `<text x="${X}" y="${Y - C / 2 + 26}" font-size="10">L${S.frame.L.toFixed(0)} h${s.height.toFixed(1)} known${s.known?.height ?? '-'} parts${s.pieces.length}${Q ? ` n${Q.n.toFixed(1)}/${Q.half.toFixed(1)} a${Q.aisles} low${Q.low.toFixed(0)} high${Q.high.toFixed(0)}+${Q.rise.toFixed(0)} bays${Q.bays.length - 1} rank${b.rank.toFixed(2)}` : ''}</text>`);
});
writeFileSync(out, `<svg xmlns="http://www.w3.org/2000/svg" width="${C * per}" height="${Math.ceil(fs.length / per) * C}" style="background:#fff"><rect width="100%" height="100%" fill="#fff"/>${o.join('')}</svg>`);
