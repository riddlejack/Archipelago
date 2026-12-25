// Which shop is in which house, and whose name may stand over a door?
//   node tests/shops.mjs
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const viewer = fileURLToPath(new URL('../viewer/', import.meta.url)), esbuild = createRequire(createRequire(viewer + 'package.json').resolve('vite'))('esbuild');
const load = async (path) => { const r = await esbuild.build({ entryPoints: [`${viewer}src/${path}`], bundle: true, format: 'esm', write: false, logLevel: 'silent' }); return import(`data:text/javascript;base64,${Buffer.from(r.outputFiles[0].contents).toString('base64')}`); };
const { settle, alike } = await load('draft/places.ts'), { discreet } = await load('draft/given-names.ts'), { enter, unlike, era } = await load('draft/registers.ts');
let bad = 0;
const say = (what, ok, more = '') => { if (!ok) bad++; console.log(`${ok ? 'ok ' : 'BAD'} ${what}${ok ? '' : ` ${more}`}`); };

// ---- nobody's whole name (every person here is made up)
for (const [name, word, want] of [["Pauline's Hair Salon", 'hair_salon', "Pauline's Hair Salon"], ['Robson & Sons', 'hardware_store', 'Robson & Sons'], ['Martina Beispiel', 'hair_salon', ''], ['Salon Fryzjerski Anna Przykładowa', 'barber', 'Salon Fryzjerski'],
  ['Foto Dülberg Inh. Heinrich Beispiel', 'camera_store', 'Foto Dülberg'], ['Yves Rocher', 'cosmetics_store', 'Yves Rocher'], ['Dr. Jane Sample DDS', 'dentist', ''], ['Exemple Laurence', 'clothing_store', ''], ['Santa Maria', 'restaurant', 'Santa Maria'], ['Café Buon Giorno', 'cafe', 'Café Buon Giorno'], ['Chestnut Street Flowers', 'florist', 'Chestnut Street Flowers']])
  say(`"${name}" has "${want}" over its door`, discreet(name, word) === want, `got "${discreet(name, word)}"`);
say('two maps write one shop two ways', alike('Bijouterie jaume', 'Jaume') && alike('Cash Express Vendome', 'Cash Express') && !alike('Le Blé Noir', 'Le Grand Café'));

// ---- a street from west to east at z = 0, four houses north of it with their fronts at z = -5, numbered 2 to 8, and one south of it
const house = (id, x0, x1, z0, z1) => ({ layer: 'building', kind: 3, id, p: [Float64Array.from([x0, z0, x1, z0, x1, z1, x0, z1])], props: {} }), dot = (layer, x, z, props) => ({ layer, kind: 1, id: `${layer}${x}/${z}`, p: [Float64Array.from([x, z])], props });
const houses = [0, 1, 2, 3].map((i) => house(`n${i}`, i * 10, i * 10 + 10, -15, -5)).concat(house('s', 0, 20, 5, 15)), street = { layer: 'segment', kind: 2, id: 'w', p: [Float64Array.from([-60, 0, 100, 0])], props: { subtype: 'road', '@name': 'Elm Street' } };
const doors = [2, 4, 8].map((n, i) => dot('address', [5, 15, 35][i], -10, { street: 'Elm Street', number: String(n) })), place = (name, x, z, line, primary, more = {}) => dot('place', x, z, { '@name': name, confidence: 0.95, operating_status: 'open', taxonomy: JSON.stringify({ primary, hierarchy: ['shopping', primary] }), addresses: JSON.stringify([{ freeform: line, locality: 'Winnetka' }]), sources: '[{"dataset":"meta"}]', ...more });
const run = (given, second = []) => settle(given, doors, second, houses, [street], 300), find = (t, n) => t.places.find((p) => p.props['@name'] === n);
let t = run([place('Bakehouse', 32, 9, '4 Elm St', 'bakery'), place('Between', -9, 30, '6 Elm St.', 'bookstore'), place('Gone', 5, -4, '2 Elm St', 'bakery', { operating_status: 'permanently_closed' }), place('Loose Dot', 12, 4.4, '', 'shoe_store')]);
say('a shop stands in the house of its number, wherever its dot lies', find(t, 'Bakehouse')?.props.house === 'n1');
say('and before the wall on its street', Math.abs(find(t, 'Bakehouse')?.p[0][1] + 4.3) < 0.01);
say('a number nobody has written down lies between its neighbours', find(t, 'Between')?.props.house === 'n2');
say('what has closed is gone', !find(t, 'Gone'));
say('a dot without an address goes to the house beside it', find(t, 'Loose Dot')?.props.house === 's');
t = run([place('Bakehouse', 32, 9, '', 'bakery'), place('Old Bank', 5, -10, '', 'bank', { operating_status: 'permanently_closed' })], [dot('second', 5, -8, { name: 'The Bakehouse', shop: 'bakery' }), dot('second', 6, -9, { name: 'Old Bank', amenity: 'bank' }), dot('second', 35, -9, { name: 'Elm School', amenity: 'school' })]);
say('the second map puts it in the right house, once', t.places.length === 1 && t.places[0].props.house === 'n0', JSON.stringify(t.places.map((p) => p.props)));
say('and does not bring back a bank that closed', !find(t, 'Old Bank'));
say('a school has its name on a board toward the street', t.names.length === 1 && t.names[0].k === 'school' && Math.abs(t.names[0].yaw) < 1e-6);

// ---- what a register says
const old = house('r', 0, 10, 0, 10);
say('a register writes on the house its dot lies in', enter([old], [{ x: 5, z: 5, year: 1850, floors: 3, stuff: 'stone', roof: 'slate' }]) === 1 && old.props['@year'] === 1850 && old.props.num_floors === 3);
say('a stone house of 1850 is no new brick one', unlike({ year: 1850, stuff: 'stone' }, era('modern infill'), 16) === 4 && unlike({ year: 1850, stuff: 'stone' }, era('stone village'), 19) === 0);
if (bad) process.exit(1);
