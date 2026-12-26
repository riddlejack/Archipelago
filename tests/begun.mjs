// A copy that is begun on a guess (site/src/begun.ts): nothing of it is lost, nothing shows before somebody wants it, and what the photo shows of its houses goes into copy and paper.
//   node tests/begun.mjs      (after npm ci in site)
import { createRequire } from 'node:module';
const { build } = createRequire(new URL('../site/package.json', import.meta.url))('esbuild');
const load = async (f) => { const { outputFiles } = await build({ entryPoints: [new URL(f, import.meta.url).pathname], bundle: true, format: 'esm', write: false }); return import(`data:text/javascript;base64,${Buffer.from(outputFiles[0].text).toString('base64')}`); };
const { Begun } = await load('../site/src/begun.ts'), { lifted } = await load('../site/src/reveal/tops.ts');

let bad = 0;
console.warn = () => undefined;
const say = (what, good) => { if (!good) bad++; console.log(good ? 'good' : 'BAD ', what); }, soon = () => new Promise((f) => setTimeout(f, 5));
const begin = (page = new AbortController()) => {
  const seen = { shown: [], tops: null, undone: 0, how: null }, b = new Begun(43.763, -79.4114, page.signal, (how) => { seen.how = how; return how.later.then((t) => { seen.tops = t; if (how.signal.aborted) throw new Error('let go'); return { 'world.json': 'blob:' }; }); }, () => { seen.undone++; });
  return { b, seen, page };
};
{
  const { b, seen } = begin(), heard = [], late = [], top = { lat: 1, lon: 2, area: 3, high: 4 };
  b.hear((p) => heard.push(p));
  seen.how.paper('ground'); seen.how.show(() => seen.shown.push('ground'));
  say('nothing shows before it is wanted', !seen.shown.length && heard.join() === 'ground');
  b.keep([top]);
  b.hear((p) => late.push(p));
  seen.how.paper('houses'); seen.how.show(() => seen.shown.push('houses'));
  say('what came before is shown, in order', seen.shown.join() === 'ground,houses');
  say('whoever listens late hears all of its paper', late.join() === 'ground,houses' && heard.join() === 'ground,houses');
  say('it is given its files, and the roofs', !!(await b.files)?.['world.json'] && seen.tops[0] === top);
  b.drop();
  say('what is wanted is not thrown away', !seen.undone && !seen.how.signal.aborted);
}
{
  const { b, seen } = begin(), heard = [];
  b.hear((p) => heard.push(p));
  say('a spot 100 m off lies in it, one 200 m off does not', b.holds({ lat: 43.7639, lon: -79.4114 }) && !b.holds({ lat: 43.7648, lon: -79.4114 }));
  b.drop(); b.drop();
  seen.how.paper('late');
  await soon();
  say('thrown away once, and silent from then on', seen.how.signal.aborted && !heard.length && !b.holds({ lat: 43.763, lon: -79.4114 }));
}
{
  const { b, seen, page } = begin();
  page.abort();
  say('it goes with the page it was for', seen.how.signal.aborted && !b.kept);
}
{
  const b = new Begun(0, 0, new AbortController().signal, async () => { throw new Error('no line (this one is wanted here)'); }, () => undefined);
  say('one that came to nothing says so', (await b.files) === null && b.failed && !b.holds({ lat: 0, lon: 0 }));
}
{
  // two houses of 10 by 10 m, 6 m high, on ground at 2 m
  const ring = [], position = [], index = [], start = [0], from = [0];
  for (const x of [0, 30]) {
    const o = [[x, 0], [x + 10, 0], [x + 10, 10], [x, 10]], at = position.length / 3;
    for (const [a, b] of o) { ring.push(a, b); position.push(a, 1.4, b, a, 8, b); }
    for (let i = 0; i < 4; i++) { const a = at + 2 * i, c = at + 2 * ((i + 1) % 4); index.push(a, c, a + 1, c, c + 1, a + 1); }
    start.push(ring.length / 2); from.push(index.length);
  }
  const houses = { ring: Float32Array.from(ring), position: Float32Array.from(position), index: Uint32Array.from(index), start: Uint32Array.from(start), from: Uint32Array.from(from), foot: Float32Array.of(2, 2), roof: Float32Array.of(8, 8), sure: new Uint8Array(16) };
  const was = houses.position.slice(), frame = { plan: (lat, lon) => [lon, lat] }, p = lifted({ houses }, [{ lat: 0, lon: 30, area: 100, high: 12, move: [1, -2] }], frame).houses;
  say('the house it is about has the new roof, and stands where the photo has it', p.roof[1] === 14 && p.position[3 * 9 + 1] === 14 && Math.abs(p.position[3 * 8 + 1] - 1.4) < 1e-6 && p.position[3 * 8] === 31 && p.ring[9] === -2);
  say('the other one, and the paper as it was, are not touched', p.roof[0] === 8 && p.position.slice(0, 24).every((v, i) => v === was[i]) && houses.position.every((v, i) => v === was[i]) && houses.roof[1] === 8);
}
process.exit(bad ? 1 : 0);
