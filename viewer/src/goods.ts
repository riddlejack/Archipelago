// What a shop has in its window and on its shelves: pictures of goods that were built and photographed for this (library/make/goods),
// a sheet for each kind of shop, of which a world loads only those it has shops for. All makers' names on them are made up.
import * as THREE from 'three/webgpu';
import { aside, before, later, once } from './aside';
import { GOODS_H, GOODS_W } from './goods-sums';
import { Source, type WorldDoc } from './load';

type Shop = NonNullable<WorldDoc['buildings']>['shops'][number];

/** `full`: its front row is one of figures as tall as people; else low things stand before tall ones. `rack`: up to which of its shelves
 *  the same goods stand in the middle of the floor, metres. */
export const GOODS: Record<string, { full?: true; rack: number }> = {
  grocer: { rack: 1.17 }, clothes: { full: true, rack: 1.12 }, shoes: { rack: 1.02 }, chemist: { rack: 1.05 }, books: { rack: 1.06 }, bakery: { rack: 0.90 },
  jewels: { rack: 0 }, electric: { rack: 1.14 }, bar: { rack: 0 }, hardware: { rack: 1.08 }, fabrics: { rack: 0.96 }, general: { rack: 1.28 }, luggage: { rack: 0.80 },
  florist: { rack: 1.22 }, butcher: { rack: 0.94 }, fish: { rack: 0.86 }, toys: { rack: 1.28 },
  // where people eat: tables behind the pane, and a bench under pictures along the wall; and a counter with boards over it that say what there is
  dining: { full: true, rack: 0 }, kebab: { full: true, rack: 0 }, snack: { full: true, rack: 0 },
};

/** Of all places to eat those that hand it over a counter, by their name or by the map's word: some of them with a spit in the window. */
const SPIT = /kebab|kebap|d[oö]ner|shawarma|shoarma|falafel|gyros?\b|шаурм|шаверм|شاورما|ケバブ/;
const QUICKLY = /\bfrit|\bfries|\bchips\b|burger|pizz|\btacos?\b|taquer|burrito|sandwich|\bsubs?\b|\bhot.?dogs?\b|chicken|poulet|pollo|\bwings\b|snack|fast.?food|take.?a?way|take.?out|\bimbiss|wurst|empanad|pastel|\bwok\b|noodle|dumpling|\bbao\b|canteen|lanchonete|бургер|пицц|小吃|快餐|弁当|餃子|チキン/;

/** Words in a shop's name, or in what the map calls it, that say what it sells: English, then as it is painted over doors elsewhere. */
const SELLS: [string, RegExp][] = [
  ['', /\b(bank|atm|post.?office|laundr|dry.?clean|cleaners|travel|real.?estate|agency|checks? cashed|gallery|museum|insurance|dentist|doctor|clinic|optic|barber|hair|solicitors?\b|lawyers?\b|attorney|avocat|avvocat|abogad|notai?r|studio legale|rechtsanw|veterinar|v[ée]t[ée]rinair)|coiff|friseur|fris[öo]r|parrucch|peluquer|barbier[ei]|\bkapper|cabelei?r|fryzjer|парикмах|美容|理容/],
  ['jewels', /jewel|diamond|\bgems?\b|\bgold\b|watch|\bpearls?\b|goldsmith|bijou|horlog|gioiell|orolog|orefic|joyer|relojer|juwel|uhrmacher|\buhren|ourives|joalher|ювелир|宝石|珠宝|時計|钟表/],
  ['luggage', /luggage|suitcase|handbag|\bbags?\b|valise|maroquinerie|pelletteria|marroquiner|koffer|leather/],
  ['shoes', /shoe|\bboots?\b|sneaker|footwear|cobbler|chaussur|calzatur|scarpe|zapat|calzado|schuh|sapat|обув|靴|鞋/],
  ['fabrics', /fabric|textile|\bcloth\b|\bsilks?\b|haberdash|curtain|yarn|\bwool\b|tissus|tessuti|telas|stoffe|tecidos|ткани|\bsari|布/],
  ['books', /book|librair|libreria|librería|buchhand|bücher|livraria|книг|書店|书店|stationer|papeterie|cartoleria|papeler|newsagent|\bcomics?\b|\bprint(s|er|ers|ing)?\b/],
  ['chemist', /pharma|chemist|\bdrugs?\b|drug.?store|droger|farmac|apothe|аптек|薬|药|perfum|parfum|cosmetic|beauty|vitamin/],
  ['electric', /electronic|\bphones?\b|mobile|wireless|\bcell|camera|\bphoto\b|video|computer|\baudio|hi.?fi|television|\bradio(?! city)|gaming|elettronic|electrónic|électroni|elektronik|téléphon|telefon|celular|электроник|電気|电器|手机/],
  ['bakery', /baker|boulanger|patisser|pâtisser|panader|panificio|pasticcer|padaria|konditor|bäcker|bagel|donut|doughnut|\bcakes?\b|cupcake|пекарн|булочн|ベーカリー|面包/],
  ['hardware', /hardware|droguerie|\btools?\b|\bpaints?\b|quincaill|ferrament|ferreter|eisenwaren|baumarkt|electrical|plumb|locksmith|bicycle|\bbikes?\b|cycles\b|bicicl|v[ée]los?\b|fahrr[aä]d|fiets(?!pad)|rowery|\bcykel|велос|自転車|ferragens|金物|五金/],
  ['bar', /liquor|\bwines?\b|spirits|\bvins?\b|cave à|vinoteca|enoteca|bodega de vino|\bpub\b|\bbar\b|tavern|brewery|weinhand|酒/],
  ['florist', /florist|\bflowers?\b|\bfleurs?\b|fleuriste|\bfior[ai]|florer[ií]a|floricultura|blumen|цвет|花屋|花店|garden cent/],
  ['toys', /\btoys?\b|jouets?\b|giocattol|jugueter|spielwaren|spielzeug|brinquedo|игруш|玩具|おもちゃ|model shop|hobby/],
  ['butcher', /butcher|\bmeats?\b|boucher|charcut|macell|salumer|carnicer|metzger|fleischer|açougue|talho|мяс|肉/],
  ['fish', /^(?!.*(cloth|\bpets?\b|aquari|tropical|tackle|fishing|surf|gifts?\b|\bchips?\b)).*(fishmonger|\b(fish|seafoods?|shellfish|oysters?|lobsters?|crabs?)\b|poissonn|mar[ée]yeur|pescher|pescader|pescater|peixar|fisch(gesch|hand|markt|laden)|vis(handel|winkel)\b|fiske(hand|but|aff)|balıkç|рыб|морепродукт|ψαρ|ιχθυο|سمك|أسماك|魚屋|鮮魚|魚店|鱼店|海鮮|海鲜|水産|생선|수산)/],
  ['grocer', /grocer|market|\bdeli\b|bodega|fruit|vegetable|pickle|convenience|épicerie|alimenta|frutería|frutta|abarrotes|lebensmittel|mercearia|продукт|八百屋|食品/],
  ['clothes', /cloth|fashion|boutique|apparel|\bwear|hosiery|tailor|dress|menswear|\bmode\b|moda\b|\bropa\b|abbigliamento|vestid|bekleidung|одежд|服/],
  ['general', /gift|souvenir|antique|furniture|\blamps?\b|\bhome\b|houseware|variety|bazar|novelt|regalos|geschenk|cadeaux|flea|thrift/],
];
/** and what one of each kind (facades.py, SHOP_WORDS) sells whose name says nothing, a few so many to one */
const USUAL: string[][] = [[], ['bakery'], ['bar'], ['grocer', 'grocer', 'grocer', 'butcher'], ['clothes', 'clothes', 'clothes', 'clothes', 'fabrics', 'shoes'], ['chemist', '', ''], ['chemist', '', ''],
  ['books', 'hardware', 'general', 'shoes', 'general', 'fabrics', 'luggage', 'clothes', 'jewels', 'electric', 'florist', 'toys'], []];
/** ... and one whose name is on the map, but says nothing to these tables: what it may well be, and nothing that would look a mistake */
const NAMED: string[][] = [[], ['bakery'], ['bar'], ['grocer'], ['clothes'], ['chemist', ''], [''], ['', '', 'general'], []]; // (a name that tells no trade: dim glass, rather than cloth behind the sign of a radio shop)

/** always the same for the same shop, and spread evenly from 0 to 1 */
function lot(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 0x85ebca6b);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** What it sells, by GOODS; nothing for a bank. `t` is the map's own word for it, where a world has kept that. */
export function sells(shop: Shop, nth: number): string {
  const said = `${shop.n ?? ''} ${(shop.t ?? '').replaceAll('_', ' ')}`.toLowerCase(), r = lot(`${said}/${shop.n ? '' : `${nth}${shop.c}`}`);
  if (shop.k === 0) return /fishmonger|(sea ?food|\bfish) (market|shop|store)|poissonnerie|pescheria|pescader[ií]a|peixaria|魚屋|鮮魚店/.test(said) ? 'fish' : /\bdeli\b|delicatessen|pickle|market/.test(said) ? 'grocer' : SPIT.test(said) ? 'kebab' : QUICKLY.test(said) ? 'snack' : 'dining'; // where people eat, whatever else its name says
  if (shop.k === 8) return '';
  // (its own name before the map's word for it)
  const by = [shop.n ?? '', (shop.t ?? '').replaceAll('_', ' ')].map((s) => SELLS.find(([, w]) => w.test(s.toLowerCase()))).find((s) => s);
  if (by && !(shop.k === 1 && by[0] !== 'bakery')) return by[0];
  const usual = (shop.n ? NAMED : USUAL)[shop.k] ?? [];
  return usual[Math.floor(r * usual.length)] ?? '';
}

export interface Goods {
  /** two layers for each kind there is: its front row, its outline in alpha; and its wall, alpha 1 at the front of the shelves and 0 half a metre behind.
   *  After them a second front row for each kind. */
  sheet: THREE.DataArrayTexture;
  /** the layer of its shelves, counted from 1, 0 for none; how high its racks are, below zero where it shows figures; and the layer of what stands in its window, from 1 too, and of what takes turns with it along a wide one */
  of(shop: Shop, nth: number): [number, number, number, number];
}

async function opened(src: Source, name: string): Promise<Uint8Array | null> {
  const image = await src.sealed(`goods/${name}.webp`).catch(() => null);
  return image && aside('goodsPixels', { image });
}
/** Open the pictures of all there is to sell before it is known who sells what. */
export function goodsAhead(): void { const src = new Source(''); for (const k of Object.keys(GOODS)) for (const name of [k, `${k}-2`]) before(`goods ${name}`, () => opened(src, name)); }

/** How such pictures are read, which is part of the shader that reads them: also of an empty one, until it is known what is sold (facade.ts, `Walls`). */
export function shelved(t: THREE.DataArrayTexture): THREE.DataArrayTexture {
  t.wrapS = THREE.RepeatWrapping;
  t.wrapT = THREE.ClampToEdgeWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  return t;
}

/** For the shops that are there; nothing if none of them sells goods. */
export function goodsFor(shops: Shop[], year: number): Goods | null {
  // (flat screens and telephones to touch would be wrong in an old street)
  const what = shops.map(sells).map((k) => (k === 'electric' && year < 2008 ? 'general' : k)), kinds = Object.keys(GOODS).filter((k) => what.includes(k));
  if (!kinds.length) return null;
  // a café shows its cakes more often than not, a bar its bottles now and then; every other shop its goods. Of two alike every other one has the second row
  const seen: Record<string, number> = {}, turn = shops.map((s, i) => {
    const k = what[i], share = s.k === 1 ? 0.8 : s.k === 2 ? 0.45 : 1;
    if (!GOODS[k] || lot(`${s.n}${s.c}${i}window`) >= share) return -1;
    seen[k] = (seen[k] ?? -1) + 1;
    return seen[k] % 2;
  });
  const again = kinds.filter((k) => seen[k] >= 0), one = GOODS_W * GOODS_H * 4, layers = kinds.length * 2 + again.length;
  const data = new Uint8Array(one * layers), t = new THREE.DataArrayTexture(data, GOODS_W, GOODS_H, layers);
  shelved(t);
  const src = new Source(''); // (they lie beside the page, not in the world's folder)
  const bring = async (name: string, layer: number, many: number) => {
    const px = await once(`goods ${name}`, () => opened(src, name));
    // (without its picture a shop has bare shelves)
    if (px) data.set(px, layer * one);
    else for (let q = layer * one; q < (layer + many) * one; q += 4) data.set([150, 143, 130, 0], q);
  };
  later(Promise.all([...kinds.map((k, i) => bring(k, i * 2, 2)), ...again.map((k, i) => bring(`${k}-2`, kinds.length * 2 + i, 1))]).then(() => { t.needsUpdate = true; }), true);
  return {
    sheet: t,
    of(_, nth) {
      const k = what[nth], g = GOODS[k];
      if (!g) return [0, 0, 0, 0];
      const i = kinds.indexOf(k) * 2;
      const row = [i + 1, kinds.length * 2 + again.indexOf(k) + 1], t = turn[nth];
      return [i + 2, g.full ? -g.rack : g.rack, t < 0 ? 0 : row[t], t < 0 ? 0 : row[1 - t]];
    },
  };
}
