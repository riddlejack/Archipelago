// Writes src/lib/github-squares.json, the snapshot the footer's GitHub squares fall back on when a build cannot reach
// GitHub (src/lib/github.ts). node scripts/github-squares.mjs [user]
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const user = process.argv[2] || 'riddlejack';
const { parseDays, toSquares } = await import('../src/lib/github-calendar.ts');
const r = await fetch(`https://github.com/users/${user}/contributions`, { signal: AbortSignal.timeout(15000) });
if (!r.ok) throw new Error(`GitHub answered ${r.status}`);
const s = toSquares(parseDays(await r.text()));
if (!s) throw new Error('no calendar in the page');
writeFileSync(fileURLToPath(new URL('../src/lib/github-squares.json', import.meta.url)), JSON.stringify(s) + '\n');
console.log(`github-squares.json: ${s.weeks.length} weeks to ${s.to}`);
