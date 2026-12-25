// What stands on the sides of vans and lorries: a trade, whose it is, and where to ring. The firms are made up, and so are their
// numbers. It is drawn dark on white, for it is laid over light paint only, and takes light away from it as ink does.
import { mulberry } from './random';

/** Two across: so many, and how large each. */
export const NAMES = { n: 16, w: 512, h: 128 };
/** Where on its side each design has room for it: middle along it and up, half its length, half its height, in metres. With `/front` after its name, on what faces ahead: there
 *  the first is where its middle is across, and half its length is told below zero. Two is added to half its height where it
 *  bears no firm's name but the first of the country's OWN boards, four where the second. */
export const BOARDS: Record<string, [z: number, y: number, long: number, high: number]> = {
  box_truck: [-1.75, 2.12, 2.3, 0.575], box_truck_old: [-1.85, 2.02, 2.1, 0.525], van: [-1.15, 1.66, 1.12, 0.28], van_tall: [-1.2, 1.68, 1.15, 0.29], van_old: [-1.15, 1.42, 1.0, 0.25], van_city: [-1.05, 1.22, 0.72, 0.18], jeepney: [-0.59, 0.7375, 0.51, 2.1175], 'jeepney/front': [0, 2.093, -0.5, 2.108],
  tricycle: [-0.18, 1.745, 0.36, 4.06], 'tricycle/front': [-0.24, 0.62, -0.27, 4.0675],
};

type Words = { who: string[]; what: string[]; of?: (who: string, what: string) => [string, string] };
const EN: Words = {
  who: ['Marino Bros.', 'Harbor', 'A-1', 'Kowalski & Sons', 'Bright Star', 'Five Corners', 'Golden Lion', 'Rivera', 'O’Dowd', 'Sunrise', 'Chen & Lee', 'Northside', 'Blue Anchor', 'Delgado', 'Maple Leaf', 'Twin Oaks'],
  what: ['Plumbing & Heating', 'Fruit & Produce', 'Glass & Mirror', 'Moving & Storage', 'Electric Corp.', 'Restaurant Supply', 'Seafood', 'Carpentry', 'Roofing', 'Linen Service', 'Bakery', 'Locksmiths', 'Beverages', 'Floor Covering', 'Air Conditioning', 'Paper Goods'],
};
const BY: Record<string, Words> = {
  en: EN,
  de: { who: ['Krüger', 'Weber & Sohn', 'Lindner', 'Hoffmann', 'Gebr. Schuster', 'Brandt', 'Seidel', 'Vogt'], what: ['Sanitär · Heizung', 'Malerbetrieb', 'Elektrotechnik', 'Umzüge', 'Bäckerei', 'Tischlerei', 'Dachdeckermeister', 'Getränke'] },
  fr: { who: ['Morel', 'Ets Girard', 'Lefort Frères', 'Dubreuil', 'Maison Perrin', 'Caron & Fils', 'Vasseur', 'Blanchet'], what: ['Plomberie · Chauffage', 'Menuiserie', 'Électricité générale', 'Déménagements', 'Fruits & Légumes', 'Peinture', 'Couverture', 'Boissons'] },
  es: { who: ['Hnos. Molina', 'Serrano', 'La Huerta', 'Castaño e Hijos', 'Robledo', 'El Faro', 'Vidal', 'Peralta'], what: ['Fontanería', 'Electricidad', 'Frutas y Verduras', 'Mudanzas', 'Carpintería', 'Pinturas', 'Reformas', 'Bebidas'] },
  it: { who: ['F.lli Bruni', 'Ditta Sartori', 'Marchetti', 'Conti & Figli', 'Fabbri', 'La Rosa', 'Pellegrini', 'Gallo'], what: ['Idraulica', 'Impianti elettrici', 'Ortofrutta', 'Traslochi', 'Falegnameria', 'Tinteggiature', 'Panificio', 'Bevande'] },
  pt: { who: ['Irmãos Teixeira', 'Pacheco', 'Casa Moura', 'Figueira & Filhos', 'Bom Sol', 'Queiroz', 'Barros', 'Leal'], what: ['Canalizações', 'Eletricidade', 'Frutas e Legumes', 'Mudanças', 'Carpintaria', 'Pinturas', 'Padaria', 'Bebidas'] },
  nl: { who: ['De Graaf', 'Gebr. Mulder', 'Van Leeuwen', 'Kuipers', 'Dekker & Zn.', 'Bosman', 'Hoekstra', 'Verhagen'], what: ['Loodgieters', 'Schilderwerken', 'Elektrotechniek', 'Verhuizingen', 'Groente & Fruit', 'Timmerbedrijf', 'Dakwerken', 'Bakkerij'] },
  tl: { who: ['Dela Cruz', 'Mabuhay', 'R. M. Garcia', 'Golden Harvest', 'Villanueva', 'Santos & Sons', 'Bagong Araw', 'Triple J'], what: ['Trucking & Hauling', 'Rice Trading', 'Aircon Services', 'Bakery', 'Construction Supply', 'Water Refilling', 'Hardware', 'Catering'] },
  ja: { who: ['山田', '鈴木', '中村', '丸井', '東和', '大栄', '小川', '松本'], what: ['運送', '電気工事', '青果', '水道設備', '引越センター', '酒店', '製パン', '建材'], of: (a, b) => [a + b, '株式会社'] },
};
/** What the buses and cabs of a country bear that no firm does: where a jeepney runs and its owner's motto; a tricycle's number, and the drivers' association it belongs to. */
const OWN: Record<string, [string[], string[]][]> = {
  tl: [
    [['Poblacion – Palengke', 'San Jose – Plaza', 'Santa Cruz – City Hall', 'Santo Niño – Terminal', 'San Isidro – Poblacion'], ['God Bless Our Trip', 'King of the Road', 'Biyaheng Langit', 'Katas ng Pawis', 'Lucky Seven']],
    [['0146', '1336', '0823', '2180', '0579'], ['San Roque TODA', 'Poblacion TODA', 'Sta. Cruz TODA', 'Bagong Silang TODA', 'San Isidro TODA']],
  ],
};
const TONGUE: Record<string, string> = { US: 'en', GB: 'en', IE: 'en', CA: 'en', AU: 'en', NZ: 'en', DE: 'de', AT: 'de', FR: 'fr', ES: 'es', MX: 'es', AR: 'es', CL: 'es', CO: 'es', PE: 'es', IT: 'it', PT: 'pt', BR: 'pt', NL: 'nl', JP: 'ja', PH: 'tl' };
const INKS = ['#1c2f63', '#8f1f1f', '#1d4a2c', '#22211f', '#5b1c2c', '#a4491a', '#2a4f7a'];

/** Are there words for the vans here? Elsewhere they stay blank, which is truer than another country's. */
export const lettered = (cc: string): boolean => cc in TONGUE;

/** How many of the sheet's names are firms', and how many each of the country's own boards has. */
export const sheets = (cc: string): [firms: number, each: number] => { const own = OWN[TONGUE[cc]]; return own ? [NAMES.n - own.length * own[0][0].length, own[0][0].length] : [NAMES.n, 1]; };

const CITIES: Record<string, string> = { Chicago: '312 773 872', 'New York': '212 718 646', 'Los Angeles': '213 323', 'San Francisco': '415', Boston: '617', Seattle: '206', Philadelphia: '215', Miami: '305 786', Houston: '713 281', Dallas: '214', Austin: '512', Denver: '303 720', Atlanta: '404',
  Washington: '202', Detroit: '313', Portland: '503', 'San Diego': '619', 'Las Vegas': '702', Phoenix: '602', Minneapolis: '612', 'New Orleans': '504', Nashville: '615', Pittsburgh: '412', Cleveland: '216', 'St. Louis': '314', Baltimore: '410', Honolulu: '808', Bloomington: '812', Savannah: '912', Charleston: '843', 'Key West': '305' };
const STATES: Record<string, string> = { AK: '907', AL: '205', AR: '501', AZ: '602 520', CA: '916 805', CO: '303 970', CT: '203 860', DC: '202', DE: '302', FL: '305 407', GA: '404 912', HI: '808', IA: '515 319', ID: '208', IL: '217 815', IN: '317 812', KS: '316 785', KY: '502 606', LA: '504 318', MA: '617 508', MD: '410 301', ME: '207', MI: '313 616',
  MN: '612 218', MO: '314 816', MS: '601', MT: '406', NC: '704 919', ND: '701', NE: '402 308', NH: '603', NJ: '201 609', NM: '505', NV: '702 775', NY: '518 716', OH: '216 614', OK: '405 918', OR: '503 541', PA: '215 717', RI: '401', SC: '803 843', SD: '605', TN: '615 901', TX: '512 915', UT: '801', VA: '804 540', VT: '802', WA: '206 509', WI: '414 608', WV: '304', WY: '307' };
/** What one dials before a number of that town; its state's where the town isn't told. */
/** (Hong Kong, Monaco and Singapore have no regions: the file says null there, and not nothing.) */
export const dialled = (rc?: string | null, town?: string | null): string[] => (CITIES[town ??= ''] && !(town === 'Portland' && rc === 'US-ME') && !(town === 'Bloomington' && rc !== 'US-IN') ? CITIES[town] : STATES[(rc ?? '').slice(3)] ?? '').split(' ').filter(Boolean);

/** Draws them all from `top` down. `tags`: how many of them are no firm's, but a painter's of the night. */
export function drawNames(g: OffscreenCanvasRenderingContext2D, top: number, cc: string, tags = 0, dial: string[] = []): void {
  const r = mulberry(77), { n, w, h } = NAMES, t = BY[TONGUE[cc]] ?? EN, us = cc === 'US', own = OWN[TONGUE[cc]], [firms, each] = sheets(cc);
  g.fillStyle = '#fff';
  g.fillRect(0, top, w * 2, (n / 2) * h);
  g.textBaseline = 'middle';
  for (let i = 0; i < n; i++) {
    const x = (i % 2) * w, y = top + (i >> 1) * h, ink = INKS[Math.floor(r() * INKS.length)], other = INKS[Math.floor(r() * INKS.length)];
    g.save();
    g.beginPath(); g.rect(x + 2, y + 2, w - 4, h - 4); g.clip();
    if (i >= n - tags) tag(g, x, y, r);
    else {
      const who = t.who[(i * 5 + 1) % t.who.length], what = t.what[(i * 3 + 2) % t.what.length], mine = own && i >= firms ? own[Math.floor((i - firms) / each)] : null, [a, b] = mine ? [mine[0][(i - firms) % each], mine[1][(i - firms) % each]] : t.of ? t.of(who, what) : [who, what], how = i % 4, face = how === 1 ? 'italic 700' : how === 2 ? '900' : 'bold', kind = how === 1 ? 'Georgia, serif' : how === 3 ? '"Times New Roman", serif' : '"Arial Narrow", "Liberation Sans Narrow", Arial, sans-serif';
      const mark = how === 2 && !mine ? 96 : 0, mid = x + w / 2 + mark / 2, wide = w - 24 - mark, big = how === 0 ? a.toUpperCase() : a, phone = us ? `${dial.length ? `${dial[i % dial.length]} ` : ''}555-01${String(10 + Math.floor(r() * 89))}` : '';
      g.textAlign = 'center';
      if (mark) { g.fillStyle = other; g.beginPath(); g.arc(x + 62, y + 62, 42, 0, 7); g.fill(); g.fillStyle = '#fff'; g.font = '900 54px Arial, sans-serif'; g.fillText(a[0], x + 62, y + 65); }
      g.fillStyle = ink; g.font = `${face} 74px ${kind}`; g.fillText(big, mid, y + 37, wide);
      g.fillStyle = how === 3 ? ink : other; g.font = `${how === 1 ? 'italic ' : ''}600 38px ${kind}`; g.fillText(how === 0 ? b.toUpperCase() : b, mid, y + 86, wide);
      if (how === 0) g.fillRect(x + 40, y + 66, w - 80, 3);
      if (phone) { g.fillStyle = ink; g.font = '600 22px Arial, sans-serif'; g.fillText(phone, mid, y + 115, wide); }
    }
    g.restore();
  }
}

/** Fat letters that lean on each other, filled pale and drawn round in black. */
function tag(g: OffscreenCanvasRenderingContext2D, x: number, y: number, r: () => number): void {
  const word = ['SEKO', 'RAZE', 'NUER', 'KOPE', 'VEX', 'OZIK'][Math.floor(r() * 6)], fill = ['#9fc3d6', '#d9a7bd', '#c9c9c4', '#cfd78f'][Math.floor(r() * 4)];
  g.textAlign = 'left'; g.lineJoin = 'round'; g.font = '900 112px Arial, sans-serif';
  let at = x + 30 + r() * 60;
  for (const c of word) {
    g.save();
    g.translate(at, y + 66 + (r() - 0.5) * 14); g.rotate((r() - 0.5) * 0.34); g.scale(1.1, 1);
    g.lineWidth = 22; g.strokeStyle = '#141416'; g.strokeText(c, 0, 0);
    g.lineWidth = 8; g.strokeStyle = fill; g.strokeText(c, 0, 0); g.fillStyle = fill; g.fillText(c, 0, 0);
    g.lineWidth = 3; g.strokeStyle = 'rgba(20,20,22,0.75)'; g.strokeText(c, 1, 1);
    g.restore();
    at += g.measureText(c).width * 0.92;
  }
}
