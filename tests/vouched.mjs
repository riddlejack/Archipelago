// A find is claimed only where something else than the photo's own lines says so (site/src/reveal/proof.ts). node tests/vouched.mjs
import { vouched } from '../site/src/reveal/proof.ts';
let bad = 0;
const is = (what, a, b) => { const ok = a === b; if (!ok) bad++; console.log(ok ? 'good' : 'BAD ', what); };
const at = { lat: 41.88228, lon: -87.62296 }, street = { lat: 41.88162, lon: -87.62351, error: 120, from: 'street' };
is('nobody said anything', vouched(null, at), false);
is('the lines alone', vouched({ by: 'lines', sure: 'yes', spots: [{ ...at, error: 15 }, { ...at, error: 200, name: 'the AI' }] }, at), false);
is('photos of the same street', vouched({ by: 'lines', sure: 'maybe', spots: [{ ...at, error: 15 }, street] }, at), true);
is('photos of a street farther off', vouched({ by: 'lines', sure: 'maybe', spots: [{ ...at, error: 15 }, { ...street, lat: 41.878 }] }, at), false);
is('a famous sight', vouched({ by: 'sight', sure: 'yes', spots: [{ ...at, error: 5 }] }, at), true);
const ai = { ...at, error: 10, from: 'map' };
is('a corner two looks agree on', vouched({ by: 'lines', sure: 'yes', spots: [{ ...at, error: 15 }, ai] }, at), true);
is('a corner only one of two was sure of', vouched({ by: 'lines', sure: 'yes', spots: [{ ...at, error: 15 }, { ...ai, once: true }] }, at), false);
process.exit(bad ? 1 : 0);
