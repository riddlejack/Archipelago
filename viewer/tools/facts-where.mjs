// node tools/facts-where.mjs KITS > src/draft/facts-where.ts : which few kits have each tree, wall and roof that a photo may show, far from one another, for places whose own kit has none
import { readFileSync, readdirSync } from 'node:fs';
const dir = process.argv[2], at = new Map(JSON.parse(readFileSync(`${dir}/index.json`)).kits.map((k) => [k.id, k.at])), has = {};
const put = (what, kit) => { (has[what] ??= new Set()).add(kit); }, far = (a, b) => { const [p, q, r, s] = [...at.get(a), ...at.get(b)].map((v) => (v * Math.PI) / 180); return Math.acos(Math.min(1, Math.sin(p) * Math.sin(r) + Math.cos(p) * Math.cos(r) * Math.cos(q - s))); };
for (const f of readdirSync(dir).sort()) {
  const id = f.replace('.json', '');
  if (!at.has(id)) continue;
  const k = JSON.parse(readFileSync(`${dir}/${f}`)), list = k.doc?.facing?.list ?? [], name = (v) => { let n = 1; for (const s of list) { n += s.sizes.length; if (v >= 1 && v < n) return s.id; } return null; };
  for (const t of k.trees?.library ?? []) if (t.id) put(t.id, id);
  for (const h of k.houses ?? []) if (h.facts.length > 66) { const w = name(h.facts[56]), r = name(h.facts[62]); if (w) put(`wall ${w}`, id); if (r) put(`roof ${r}`, id); }
}
const out = Object.entries(has).sort(([a], [b]) => (a < b ? -1 : 1)).map(([what, kits]) => {
  const l = [...kits], got = [l[0]];
  while (got.length < Math.min(4, l.length)) got.push(l.reduce((a, b) => (Math.min(...got.map((g) => far(g, b))) > Math.min(...got.map((g) => far(g, a))) ? b : a)));
  return `  '${what}': '${got.join(' ')}',`;
});
console.log(`// Made by tools/facts-where.mjs out of the kits: where to borrow a tree, a wall or a roof that the kits near by don't have.\nexport const WHERE: Record<string, string> = {\n${out.join('\n')}\n};`);
