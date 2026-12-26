// What stands over the door of a shop that the map has no name for: its trade, in the language of the street. Half the shops of the world are not on
// the map, and a row of blank boards is seen in no town. A trade is no claim about anybody: no firm's name is made up here.

import { BUSTLE } from './crowds';
import type { Plot, Shape } from './plot';

// which words of a place's kind make it a shop: photocopy/facades.py's own, but a bank has desks in it like a hotel, not a chemist's shelves
const TRADE = ['restaurant food diner bistro pizza sushi noodle burger steak eatery buffet deli sandwich', 'cafe coffee tea bakery ice_cream dessert patisserie donut juice smoothie', 'bar pub brewery wine nightlife lounge cocktail beer',
  'grocery supermarket convenience market butcher fishmonger liquor food_store greengrocer', 'clothing fashion shoe jewelry boutique apparel department_store accessories', 'salon barber beauty nail spa hair massage tattoo',
  'pharmacy drugstore optician optical laundr cleaner', 'store shop book hardware furniture flower florist gift toy electronics antique bicycle retail art_gallery gallery pet print', 'bank atm post_office hotel hostel theatre cinema gym fitness yoga'].map((s) => s.split(' '));
const known_ = new Map<string, number>();
export const trade = (word: string): number => { let k = known_.get(word); if (k === undefined) known_.set(word, (k = TRADE.findIndex((w) => w.some((q) => word.includes(q))))); return k; };

/** who writes this into a shop's own name has found it shut for good */
export const GONE = /\b(closed|closed down|cerrado|fermé|geschlossen|chiuso|vacant|relocated|moved to|coming soon)\b|^(piazz(a|etta|ale)|largo|pra(ç|c)a|pla(ç|z)a|place) (d[aeio]|del|dell[aeo]|do|dos|das|des|du|de (la|los|las)) ?[\p{L}' ]{3,24}$/iu; // (or that are the name of the square they stand on)
/** Whether a place on the map is a shop with a window on the street, and not an office behind some door. */
export function windowed(s: Shape): boolean {
  if (typeof s.props.kind === 'number') return s.props.kind >= 0 && !s.props.above; // (places.ts has looked at it already)
  let is = shops.get(s);
  if (is === undefined) shops.set(s, (is = kept(s)));
  return is;
}
const shops = new WeakMap<Shape, boolean>();
function kept(s: Shape): boolean {
  return s.kind === 1 && Number(s.props.confidence) > 0.55 && !!s.props['@name'] && !GONE.test(String(s.props['@name'])) && (s.props.operating_status ?? 'open') === 'open' && trade(String(s.props.basic_category ?? s.props.category ?? '').toLowerCase()) >= 0;
}

/** The streets everybody comes through, as spots every 8 m, by squares of 24 m. */
function through(plot: Plot): (p: Float64Array) => boolean {
  const spots = new Map<number, number[]>(), key = (x: number, z: number): number => Math.floor(x / 24) * 65536 + Math.floor(z / 24);
  for (const s of plot.map.segment ?? []) {
    if (s.kind !== 2 || !/^(primary|secondary|tertiary)$/.test(String(s.props.class ?? ''))) continue;
    for (const p of s.p) for (let i = 0; i + 3 < p.length; i += 2) {
      const L = Math.hypot(p[i + 2] - p[i], p[i + 3] - p[i + 1]);
      if (L > 4000) continue;
      for (let d = 0; d < L; d += 8) {
        const x = p[i] + ((p[i + 2] - p[i]) * d) / L, z = p[i + 1] + ((p[i + 3] - p[i + 1]) * d) / L, k = key(x, z), had = spots.get(k);
        if (had) had.push(x, z); else spots.set(k, [x, z]);
      }
    }
  }
  const by = (x: number, z: number): boolean => {
    for (let i = -1; i < 2; i++) for (let j = -1; j < 2; j++) {
      const l = spots.get(key(x + i * 24, z + j * 24));
      if (l) for (let q = 0; q < l.length; q += 2) if ((l[q] - x) ** 2 + (l[q + 1] - z) ** 2 < 576) return true;
    }
    return false;
  };
  return (p) => { for (let i = 0; i + 1 < p.length; i += 2) if (by(p[i], p[i + 1])) return true; return false; };
}

/** How likely a house keeps a shop that the map has not heard of. Where life is lived in the street every other ground floor is one, a roller beside the
 * next, and on the streets one comes through nearly every one; elsewhere it is those between shops that are known. */
export function keeping(plot: Plot): (s: Shape) => number {
  const lively = plot.living === 'city' && BUSTLE.test(plot.kit.cc), main = lively ? through(plot) : null, known = plot.living !== 'city' ? [] : (plot.map.place ?? []).filter(windowed).map((s) => s.p[0]);
  // (by squares of 45 m: every house of London asked every shop of London once, a second in all)
  const by = new Map<number, ArrayLike<number>[]>(), key = (a: number, b: number): number => a * 65536 + b;
  for (const q of known) { const k = key(Math.floor(q[0] / 45), Math.floor(q[1] / 45)), l = by.get(k); if (l) l.push(q); else by.set(k, [q]); }
  return (s) => {
    if (!lively && known.length < 4) return 0;
    const p = s.p[0], m = p.length / 2;
    let x = 0, z = 0, n = 0;
    for (let i = 0; i < p.length; i += 2) { x += p[i] / m; z += p[i + 1] / m; }
    for (let i = -1, a = Math.floor(x / 45), b = Math.floor(z / 45); i < 2; i++) for (let j = -1; j < 2; j++) for (const q of by.get(key(a + i, b + j)) ?? []) if ((q[0] - x) ** 2 + (q[1] - z) ** 2 < 2025) n++;
    if (plot.known && !lively) return n > 1 ? Math.min(0.2, 0.05 * n) : 0; // (there it has nothing over its window)
    return lively ? Math.min(0.92, (main!(p) ? 0.76 : 0.38) + 0.13 * n) : n > 3 ? Math.min(0.6, 0.1 * n) : 0;
  };
}

/** Whether a spot lies before shops, by squares of four metres out to half a kilometre: nobody grows a lawn up to a shop window, nor before the door between two of them. */
export function shopfronts(plot: Plot): (x: number, z: number) => boolean {
  const near = new Uint8Array(256 * 256), all = (plot.map.place ?? []).filter((s) => s.p[0] && Math.max(Math.abs(s.p[0][0]), Math.abs(s.p[0][1])) < 540 && windowed(s)).map((s) => s.p[0]);
  for (const [x, z] of all) {
    let round = 0;
    for (let i = 0; i < all.length && round < 4; i++) if ((all[i][0] - x) ** 2 + (all[i][1] - z) ** 2 < 1600) round++;
    const r = round > 3 ? 26 : 11, k = Math.ceil(r / 4), a = Math.floor((x + 512) / 4), b = Math.floor((z + 512) / 4);
    for (let j = Math.max(0, b - k); j <= Math.min(255, b + k); j++) for (let i = Math.max(0, a - k); i <= Math.min(255, a + k); i++) if ((i * 4 - 510 - x) ** 2 + (j * 4 - 510 - z) ** 2 < r * r) near[j * 256 + i] = 1;
  }
  return (x, z) => near[Math.floor((z + 512) / 4) * 256 + Math.floor((x + 512) / 4)] === 1;
}

/** kind of shop as facades.py counts them, the map's word for the trade (the goods in the window go by it), and how many there are of it */
const TRADES: [number, string, number][] = [[0, 'restaurant', 5], [1, 'cafe', 3], [1, 'bakery', 3], [2, 'bar', 2], [3, 'grocery_store', 5], [3, 'butcher_shop', 2], [4, 'clothing_store', 4], [4, 'shoe_store', 2], [4, 'fabric_store', 2], [5, 'hair_salon', 4],
  [6, 'pharmacy', 2], [6, 'optician', 1], [6, 'laundry', 1], [7, 'hardware_store', 2], [7, 'stationery_store', 2], [7, 'mobile_phone_store', 3], [7, 'florist', 1], [7, 'gift_shop', 2]];

/** by language, the trades in that order; `|` between words for the same one, `-` where there is no such shop */
const WORDS: Record<string, string> = {
  en: 'Restaurant|Takeaway|Fish & Chips|Kebab House|Indian Restaurant|Pizza;Café|Coffee Shop|Tea Room|Sandwich Bar;Bakery|Patisserie;Bar|Wine Bar;Grocery|Mini Market|Convenience Store|Food & Wine|Greengrocer;Butcher|Family Butcher;Clothing|Fashions|Menswear|Charity Shop|Vintage;Shoes|Shoe Repairs;Tailor|Alterations|Fabrics;Hair Salon|Barber|Hair & Beauty|Nails;Pharmacy|Chemist;Optician|Opticians;Laundry|Dry Cleaners|Launderette;Hardware|DIY & Homeware|Paint & Tools;Books & Stationery|Bookshop|News;Phone Repairs|Mobile Phones;Florist|Flowers;Gifts|Cards & Gifts|Antiques',
  us: 'Restaurant|Pizza|Diner|Thai Kitchen|Taqueria|Noodle House|Burgers & Shakes|Barbecue;Coffee Shop|Corner Coffee|Espresso|Coffee & Tea;Bakery|Donuts|Bagels|Bread & Pastry;Bar & Grill|Tavern|Taproom;Market|Deli|Liquors|Corner Market|Wine & Spirits;Meat Market;Boutique|Clothing|Vintage|Consignment|Thrift Shop|Outfitters;Shoes|Shoe Repair;Tailor|Alterations;Barber Shop|Hair & Nails|Nail Salon|Hair Studio;Pharmacy|Drugs;Eye Care|Optical;Laundromat|Dry Cleaners|Cleaners;Hardware|Paint & Hardware;Books|Used Books|Books & Records;Wireless|Phone Repair;Flowers|Florist;Gifts|Antiques|Frame Shop|Toys',
  in: 'Restaurant|Family Restaurant|Pure Veg;Tea Stall|Juice Centre;Sweets & Bakery|Sweet Mart;-;Kirana & General Store|Provision Store|Super Market;-;Garments|Readymade Garments|Sarees;Footwear;Tailors|Cloth Centre|Textiles;Hair Saloon|Beauty Parlour;Medical Store|Medical & General;Opticians;Dry Cleaners;Hardware & Paints|Electricals;Stationery & Xerox|Book Depot;Mobile Shop|Mobile Repairing;Flowers;Gift Centre|Jewellers',
  af: 'Restaurant|Fast Food|Café;Coffee House|Snacks;Bakery;Pub;Supermarket|Mini Mart|Provisions|General Shop;Butchery;Boutique|Fashion House;Shoes;Tailoring|Fabrics;Hair Salon|Barber Shop|Beauty Salon;Chemist|Pharmacy;Opticals;Dry Cleaners;Hardware|Electricals|Paints;Stationery & Printing;Phones & Accessories|Mobile Money;-;Cosmetics',
  za: 'Restaurant|Takeaways|Grill|Pizza;Coffee Shop|Café|Coffee Roastery;Bakery|Pies & Bread;Bar|Bottle Store|Liquor Store;Superette|Supermarket|Corner Shop|Fruit & Veg;Butchery;Boutique|Clothing|Fashions;Shoes|Shoe Repairs;Tailor|Alterations|Fabrics;Hair Salon|Barber|Hair & Beauty|Nails;Pharmacy;Optometrist;Laundromat|Dry Cleaners;Hardware|Paint & Hardware;Stationers|Print & Copy|Books;Cell Phones|Cell Repairs;Florist|Flowers;Gifts|Crafts|Antiques',
  au: 'Restaurant|Takeaway|Thai Restaurant|Noodle Bar|Fish & Chips|Pizza;Café|Espresso Bar|Coffee;Bakery|Hot Bread;Bottle Shop|Wine Bar|Cellars;Milk Bar|Convenience Store|Fruit & Veg|Delicatessen|Grocer;Butcher|Quality Meats;Clothing|Boutique|Op Shop|Vintage;Shoes|Shoe Repairs;Tailor|Alterations|Fabrics;Hairdresser|Barber|Nails|Beauty;Chemist|Pharmacy;Optometrist;Laundrette|Dry Cleaners;Hardware|Paint & Hardware;Newsagent|Books|Second Hand Books;Phone Repairs|Mobile Phones;Florist|Flowers;Gifts|Antiques|Homewares',
  gh: 'Fast Food|Chop Bar;Coffee House|Snacks;Bakery;Pub;Supermarket|Mini Mart|Provisions|General Shop;Butchery;Boutique|Fashion House;Shoes;Tailoring|Fabrics;Hair Salon|Barber Shop|Beauty Salon;Chemist|Pharmacy;Opticals;Dry Cleaners;Hardware|Electricals|Paints;Stationery & Printing;Phones & Accessories|Mobile Money;-;Cosmetics',
  es: 'Restaurante|Comidas|Pollos;Cafetería|Heladería;Panadería|Pastelería;Bar;Alimentación|Supermercado|Frutería;Carnicería;Moda|Ropa;Zapatería|Calzados;Mercería|Tejidos;Peluquería|Barbería;Farmacia;Óptica;Tintorería|Lavandería;Ferretería;Papelería|Librería;Móviles;Floristería;Regalos|Bazar',
  mx: 'Taquería|Cocina Económica|Tortas|Restaurante;Cafetería|Jugos y Licuados;Panadería|Pastelería;Cantina;Abarrotes|Miscelánea|Minisúper;Carnicería|Pollería;Ropa|Boutique;Zapatería;Mercería|Telas;Estética|Barbería|Peluquería;Farmacia;Óptica;Lavandería|Tintorería;Ferretería|Tlapalería;Papelería;Celulares|Reparación de Celulares;Florería;Regalos|Novedades',
  pe: 'Restaurante|Pollería|Chifa|Picantería;Cafetería|Juguería;Panadería|Pastelería;Bar;Bodega|Minimarket;Carnicería|Avícola;Ropa|Boutique;Zapatería|Calzados;Telas|Bazar;Peluquería|Barbería;Botica|Farmacia;Óptica;Lavandería;Ferretería;Librería;Celulares|Servicio Técnico;Florería;Artesanías|Regalos',
  pt: 'Restaurante|Churrasqueira;Café|Snack-Bar;Padaria|Pastelaria;Bar|Cervejaria;Mercearia|Minimercado|Frutaria;Talho;Pronto a Vestir|Modas;Sapataria;Retrosaria|Tecidos;Cabeleireiro|Barbearia;Farmácia;Óptica;Lavandaria;Ferragens|Drogaria;Papelaria|Livraria;Telemóveis;Florista;Bazar',
  br: 'Restaurante|Lanchonete|Pizzaria|Pastelaria;Cafeteria|Sorveteria|Sucos;Padaria|Confeitaria;Bar|Boteco;Mercado|Mercearia|Hortifruti;Açougue;Modas|Roupas|Moda Infantil;Calçados;Tecidos|Armarinho;Cabeleireiro|Barbearia|Salão de Beleza;Farmácia|Drogaria;Ótica;Lavanderia;Ferragens|Materiais Elétricos;Papelaria|Livraria;Celulares|Assistência Técnica;Floricultura;Presentes|Utilidades',
  fr: 'Restaurant|Brasserie|Traiteur;Café|Salon de Thé;Boulangerie|Pâtisserie;Bar|Tabac;Alimentation Générale|Épicerie|Primeurs;Boucherie|Charcuterie;Prêt-à-Porter|Mode;Chaussures|Cordonnerie;Mercerie|Tissus;Coiffure|Coiffeur|Barbier;Pharmacie;Opticien;Pressing|Laverie;Quincaillerie|Droguerie;Librairie|Papeterie|Presse;Téléphonie;Fleuriste;Cadeaux|Antiquités',
  it: 'Trattoria|Pizzeria|Ristorante|Rosticceria;Caffè|Gelateria;Panificio|Pasticceria;Bar|Enoteca;Alimentari|Frutta e Verdura|Salumeria;Macelleria;Abbigliamento;Calzature|Calzolaio;Merceria|Tessuti|Sartoria;Parrucchiere|Barbiere;Farmacia;Ottica;Lavanderia;Ferramenta|Casalinghi;Cartoleria|Libreria|Edicola;Telefonia;Fiori;Tabacchi|Articoli da Regalo',
  de: 'Restaurant|Imbiss|Gasthaus;Café|Eiscafé;Bäckerei|Konditorei;Kneipe|Weinstube;Lebensmittel|Feinkost|Getränke;Metzgerei|Fleischerei;Mode|Damenmoden;Schuhe|Schuhmacher;Änderungsschneiderei|Stoffe;Friseur|Friseursalon;Apotheke;Optiker;Reinigung|Waschsalon;Eisenwaren|Haushaltswaren;Buchhandlung|Schreibwaren;Handyreparatur;Blumen;Geschenke|Antiquitäten',
  nl: 'Restaurant|Snackbar|Eetcafé;Koffie & Thee|Lunchroom;Bakkerij|Banketbakker;Café;Supermarkt|Groenten en Fruit|Kaas;Slagerij;Mode|Kleding;Schoenen|Schoenmaker;Stoffen|Kledingreparatie;Kapper|Kapsalon;Apotheek|Drogist;Opticien;Wasserette|Stomerij;IJzerhandel|Fietsen;Boekhandel|Kantoorboekhandel;Telefoonreparatie;Bloemen;Cadeaus|Antiek',
  da: 'Restaurant|Grill|Pizzeria;Café|Kaffe;Bageri|Konditori;Bodega;Kiosk|Købmand;Slagter;Tøj|Modetøj;Sko|Skomager;Skrædder|Stoffer;Frisør|Barber;Apotek;Optiker;Renseri|Vaskeri;Isenkram|Cykler;Boghandel;Mobilreparation;Blomster;Antikviteter|Gaver',
  no: 'Restaurant|Gatekjøkken;Kafé|Kaffebar;Bakeri|Konditori;Pub;Dagligvarer|Kiosk;Slakter;Klær|Motebutikk;Sko|Skomaker;Skredder|Garn;Frisør;Apotek;Optiker;Renseri;Jernvare|Sport;Bokhandel;Mobilreparasjon;Blomster;Gaver|Interiør',
  sv: 'Restaurang|Grill|Pizzeria;Café|Konditori;Bageri;Pub;Livs|Kiosk|Närköp;Kött & Chark;Kläder|Mode;Skor|Skomakeri;Skrädderi|Tyger;Frisör;Apotek;Optiker;Kemtvätt;Järnhandel|Cyklar;Bokhandel;Mobilreparation;Blommor;Presenter|Antikt',
  fi: 'Ravintola|Grilli;Kahvila;Leipomo;Baari|Olutravintola;Ruokakauppa|Kioski;Lihakauppa;Vaatteet|Muoti;Kengät|Suutari;Ompelimo|Kankaat;Parturi-Kampaamo;Apteekki;Optikko;Pesula;Rautakauppa;Kirjakauppa;Puhelinhuolto;Kukkakauppa;Lahjatavarat',
  is: 'Veitingastaður;Kaffihús;Bakarí;Bar;Matvörur|Söluturn;Kjötbúð;Fatabúð;Skóbúð;Garn;Hárgreiðsla|Rakarastofa;Apótek;Gleraugu;Þvottahús;Járnvörur;Bókabúð;Símaviðgerðir;Blómabúð;Gjafavörur',
  pl: 'Restauracja|Bar Mleczny|Pierogarnia;Kawiarnia|Lody;Piekarnia|Cukiernia;Pub;Sklep Spożywczy|Delikatesy|Warzywa Owoce;Sklep Mięsny;Odzież;Obuwie|Szewc;Pasmanteria|Krawiec;Fryzjer|Salon Fryzjerski;Apteka;Optyk;Pralnia;Artykuły Metalowe;Księgarnia|Papiernik;Serwis Telefonów;Kwiaty|Kwiaciarnia;Upominki|Antyki',
  cs: 'Restaurace|Občerstvení;Kavárna|Cukrárna;Pekařství;Hospoda|Pivnice|Vinotéka;Potraviny|Večerka|Ovoce Zelenina;Řeznictví;Oděvy;Obuv;Galanterie|Krejčovství;Kadeřnictví;Lékárna;Optika;Čistírna;Železářství|Domácí Potřeby;Knihkupectví|Papírnictví;Mobily;Květiny|Květinářství;Dárky|Starožitnosti',
  sk: 'Reštaurácia|Občerstvenie;Kaviareň|Cukráreň;Pekáreň;Pivnica|Vináreň;Potraviny|Ovocie Zelenina;Mäsiarstvo;Odevy;Obuv;Galantéria|Krajčírstvo;Kaderníctvo;Lekáreň;Optika;Čistiareň;Železiarstvo;Kníhkupectvo|Papiernictvo;Mobily;Kvety|Kvetinárstvo;Darčeky',
  hu: 'Étterem|Büfé;Kávézó|Cukrászda;Pékség;Söröző|Borozó;Élelmiszer|Zöldség-Gyümölcs;Húsbolt|Hentes;Ruházat|Divat;Cipőbolt|Cipész;Méteráru|Varroda;Fodrászat;Gyógyszertár|Patika;Optika;Tisztító|Mosoda;Vasbolt;Könyvesbolt|Papír-Írószer;Telefonszerviz;Virágbolt|Virág;Ajándék',
  ro: 'Restaurant|Fast Food;Cafenea|Cofetărie;Brutărie|Patiserie;Bar|Terasă;Magazin Mixt|Alimentara|Legume Fructe;Carmangerie;Îmbrăcăminte|Haine;Încălțăminte|Cizmărie;Croitorie|Mercerie;Frizerie|Coafor|Salon;Farmacie;Optică;Curățătorie;Fierărie;Librărie|Papetărie;Service GSM;Florărie|Flori;Cadouri|Amanet',
  hr: 'Restoran|Konoba|Pečenjara;Kavana|Slastičarna;Pekara;Caffe Bar;Mini Market|Voće i Povrće;Mesnica;Moda|Odjeća;Obuća|Postolar;Krojač|Galanterija;Frizer|Frizerski Salon;Ljekarna;Optika;Kemijska Čistionica;Željezarija;Knjižara|Papirnica;Servis Mobitela;Cvjećarnica;Suveniri|Pokloni',
  sr: 'Restoran|Ćevabdžinica|Pečenjara;Kafe|Poslastičarnica;Pekara;Kafana;Mini Market|Voće i Povrće;Mesara;Butik|Odeća;Obuća|Obućar;Krojač|Metraža;Frizer|Frizerski Salon;Apoteka;Optika;Hemijsko Čišćenje;Gvožđara;Knjižara;Servis Mobilnih;Cvećara;Pokloni',
  sl: 'Restavracija|Gostilna;Kavarna|Slaščičarna;Pekarna;Bar;Živila|Sadje in Zelenjava;Mesnica;Oblačila;Čevlji|Čevljar;Krojač;Frizer|Frizerski Salon;Lekarna;Optika;Čistilnica;Železnina;Knjigarna|Papirnica;Servis Telefonov;Cvetličarna;Darila',
  sq: 'Restorant|Fast Food|Zgara;Kafe|Pastiçeri;Furrë Buke;Bar Kafe;Market|Ushqimore|Fruta Perime;Mish;Veshje|Butik;Këpucë;Rrobaqepësi;Berber|Parukeri;Farmaci;Optikë;Lavanteri|Pastrim Kimik;Elektrike|Hidraulike;Librari;Celularë;Lule;Dhurata',
  et: 'Restoran;Kohvik;Pagariäri;Pubi;Toidukaubad;Lihapood;Rõivad;Kingad;Õmblustöökoda;Juuksur;Apteek;Optika;Puhastus;Ehituskaubad;Raamatupood;Telefonide Remont;Lilled;Kingitused|Antiik',
  lv: 'Restorāns;Kafejnīca|Konditoreja;Maizes Veikals;Bārs;Pārtika;Gaļa;Apģērbi;Apavi;Audumi|Šūšana;Frizētava;Aptieka;Optika;Ķīmiskā Tīrītava;Saimniecības Preces;Grāmatas;Telefonu Remonts;Ziedi;Dāvanas|Antikvariāts',
  lt: 'Restoranas|Užeiga;Kavinė;Kepyklėlė;Baras|Aludė;Maisto Prekės;Mėsa;Drabužiai;Avalynė;Audiniai|Siuvykla;Kirpykla;Vaistinė;Optika;Valykla;Ūkinės Prekės;Knygos;Telefonų Remontas;Gėlės;Dovanos|Antikvariatas',
  ru: 'Кафе|Столовая|Шаурма;Кофейня|Кофе;Пекарня|Кулинария|Хлеб;Бар|Пиво;Продукты|Овощи Фрукты|Магазин;Мясо;Одежда;Обувь|Ремонт Обуви;Ткани|Ателье;Парикмахерская|Салон Красоты;Аптека;Оптика;Химчистка;Хозтовары|Электротовары;Книги|Канцтовары;Ремонт Телефонов|Связь;Цветы;Подарки',
  uk: 'Кафе|Їдальня|Піцерія;Кавʼярня|Кава;Пекарня|Хліб;Бар|Пиво;Продукти|Овочі Фрукти;Мʼясо;Одяг;Взуття|Ремонт Взуття;Тканини|Ательє;Перукарня|Салон Краси;Аптека;Оптика;Хімчистка;Господарські Товари;Книги|Канцтовари;Ремонт Телефонів;Квіти;Подарунки',
  bg: 'Ресторант|Закуски|Скара;Кафе|Сладкарница;Хлебарница|Баничарница;Бар|Механа;Хранителни Стоки|Плод и Зеленчук;Месо;Дрехи;Обувки|Обущар;Шивач|Платове;Фризьор|Фризьорски Салон;Аптека;Оптика;Химическо Чистене;Железария;Книжарница;Телефони;Цветя;Подаръци',
  mk: 'Ресторан|Скара;Кафе|Слаткарница;Пекара|Бурекџилница;Бар;Маркет|Овошје и Зеленчук;Месарница;Облека|Бутик;Обувки|Чевлар;Кројач|Ткаенини;Фризер|Бербер;Аптека;Оптика;Хемиско Чистење;Железарија;Книжарница;Мобилни;Цвеќарница;Подароци',
  el: 'Ταβέρνα|Ψησταριά|Εστιατόριο;Καφέ|Ζαχαροπλαστείο;Αρτοποιείο|Φούρνος;Μπαρ|Κάβα;Παντοπωλείο|Μίνι Μάρκετ|Οπωροπωλείο;Κρεοπωλείο;Ενδύματα|Μόδα;Υποδήματα;Ραφείο|Υφάσματα;Κομμωτήριο|Κουρείο;Φαρμακείο;Οπτικά;Καθαριστήριο;Σιδηρικά|Χρώματα;Βιβλιοπωλείο|Χαρτικά;Κινητά;Άνθη;Δώρα|Είδη Δώρων',
  tr: 'Lokanta|Kebap Salonu|Dönerci|Pide Salonu;Kahvehane|Çay Ocağı|Pastane;Fırın|Unlu Mamuller;Birahane|Tekel Bayii;Market|Bakkal|Manav|Kuruyemiş;Kasap;Giyim|Butik;Ayakkabı|Kundura;Terzi|Kumaş|Tuhafiye;Kuaför|Berber|Erkek Kuaförü;Eczane;Optik;Kuru Temizleme;Nalbur|Hırdavat|Elektrik;Kırtasiye|Kitabevi;Cep Telefonu|İletişim;Çiçekçi;Hediyelik Eşya|Kuyumcu',
  az: 'Restoran|Kafe|Dönər;Çay Evi|Kofe;Çörək|Şirniyyat;-;Market|Ərzaq|Meyvə Tərəvəz;Ət Dükanı;Geyim;Ayaqqabı;Dərzi|Parça;Bərbər|Gözəllik Salonu;Aptek;Optika;Kimyəvi Təmizləmə;Təsərrüfat Malları;Kitab|Dəftərxana;Telefon Təmiri;Gül;Hədiyyələr',
  ka: 'რესტორანი|სასადილო|ხინკალი;კაფე|ყავა;პური|საცხობი;ბარი|ღვინო;მარკეტი|სურსათი|ხილი ბოსტნეული;ხორცი;ტანსაცმელი;ფეხსაცმელი;ატელიე|ქსოვილები;სილამაზის სალონი|საპარიკმახერო;აფთიაქი;ოპტიკა;ქიმწმენდა;სამეურნეო;წიგნები;მობილურები;ყვავილები;საჩუქრები',
  hy: 'Ռեստորան|Խորտկարան;Սրճարան|Սուրճ;Հաց|Հրուշակեղեն;Բար|Գինի;Մթերք|Մրգեր;Միս;Հագուստ;Կոշիկ;Կարի Սրահ;Վարսավիրանոց|Գեղեցկության Սրահ;Դեղատուն;Օպտիկա;Քիմմաքրում;Տնտեսական Ապրանքներ;Գրքեր;Հեռախոսներ;Ծաղիկներ;Նվերներ',
  ar: 'مطعم|مشويات|فطائر;مقهى|عصائر;مخبز|حلويات;-;بقالة|سوبر ماركت|خضار وفواكه;ملحمة|جزارة;ملابس|أزياء;أحذية;خياط|أقمشة;حلاق|صالون حلاقة;صيدلية;نظارات;مغسلة;أدوات كهربائية|خردوات|دهانات;مكتبة|قرطاسية;هواتف|صيانة جوالات;زهور;هدايا|مجوهرات|عطور',
  he: 'מסעדה|פלאפל|שווארמה;בית קפה|מיצים;מאפייה;פאב;מכולת|מינימרקט|פירות וירקות;אטליז;אופנה|בגדים;נעליים|סנדלר;תופרת|בדים;מספרה;בית מרקחת;אופטיקה;מכבסה;חומרי בניין|כלי בית;ספרים;סלולר;פרחים;מתנות|תכשיטים',
  fa: 'رستوران|کبابی|ساندویچی;کافه|آبمیوه بستنی;نانوایی|شیرینی;-;سوپرمارکت|میوه و تره بار;قصابی;پوشاک;کفش;خیاطی|پارچه;آرایشگاه;داروخانه;عینک;خشکشویی;ابزار|الکتریکی|لوازم خانگی;لوازم التحریر|کتاب;موبایل|تعمیرات موبایل;گل;هدیه|طلا و جواهر',
  ur: 'ہوٹل|ریسٹورنٹ|تکہ کباب;چائے|جوس کارنر;بیکری|سویٹس;-;جنرل سٹور|کریانہ سٹور;گوشت;گارمنٹس|کلاتھ ہاؤس;شوز;ٹیلرز;ہیئر سیلون;میڈیکل سٹور|فارمیسی;آپٹکس;ڈرائی کلینرز;ہارڈویئر|الیکٹرک سٹور;بک ڈپو|سٹیشنری;موبائل سنٹر;پھول;جیولرز|گفٹ سنٹر',
  hi: 'भोजनालय|ढाबा|रेस्टोरेंट;चाय|जूस सेंटर;मिष्ठान भंडार|स्वीट्स;-;किराना स्टोर|जनरल स्टोर;-;वस्त्र भंडार|गारमेंट्स|साड़ी सेंटर;फुटवियर|शू सेंटर;टेलर्स;हेयर सैलून|ब्यूटी पार्लर;मेडिकल स्टोर;चश्मा घर;ड्राई क्लीनर्स;हार्डवेयर|इलेक्ट्रिकल्स;बुक डिपो|स्टेशनरी;मोबाइल सेंटर;फूल माला;ज्वैलर्स|गिफ्ट सेंटर',
  bn: 'রেস্তোরাঁ|হোটেল|বিরিয়ানি হাউস;চা|জুস বার;মিষ্টান্ন ভান্ডার|বেকারি;-;জেনারেল স্টোর|মুদি দোকান;-;বস্ত্রালয়|গার্মেন্টস;জুতা;টেইলার্স;সেলুন|বিউটি পার্লার;ফার্মেসী|মেডিকেল হল;চশমা ঘর;লন্ড্রি;হার্ডওয়্যার|ইলেকট্রিক;লাইব্রেরী|স্টেশনারী;মোবাইল সেন্টার;ফুল;জুয়েলার্স',
  th: 'ร้านอาหาร|ข้าวแกง|ก๋วยเตี๋ยว;กาแฟ|ร้านน้ำชา;เบเกอรี่;-;ร้านชำ|มินิมาร์ท;-;เสื้อผ้า;รองเท้า;ร้านตัดผ้า|ผ้าไหม;เสริมสวย|ร้านตัดผม;ร้านขายยา;แว่นตา;ซักรีด|ซักอบรีด;วัสดุก่อสร้าง|เครื่องไฟฟ้า;เครื่องเขียน;มือถือ|ซ่อมมือถือ;ดอกไม้;ร้านทอง|ของฝาก',
  vi: 'Phở|Cơm Bình Dân|Bún Chả|Quán Ăn;Cà Phê|Trà Sữa|Sinh Tố;Bánh Mì|Tiệm Bánh;Bia Hơi;Tạp Hóa|Siêu Thị Mini;-;Thời Trang|Quần Áo;Giày Dép;May Đo|Vải;Cắt Tóc|Làm Tóc|Làm Nails;Nhà Thuốc;Kính Mắt;Giặt Ủi;Điện Nước|Sơn|Kim Khí;Văn Phòng Phẩm|Nhà Sách;Điện Thoại|Sửa Điện Thoại;Hoa Tươi;Vàng Bạc|Quà Tặng',
  id: 'Rumah Makan|Warung Makan|Nasi Goreng|Bakso;Warung Kopi|Es Teh;Roti & Kue;-;Toko Kelontong|Minimarket|Sembako;-;Toko Baju|Busana Muslim;Toko Sepatu;Penjahit|Toko Kain;Pangkas Rambut|Salon;Apotek;Optik;Laundry Kiloan;Toko Bangunan|Toko Listrik;Alat Tulis|Fotokopi;Pulsa & Aksesoris HP|Servis HP;Toko Bunga;Toko Emas|Oleh-Oleh',
  ms: 'Restoran|Nasi Kandar|Kedai Makan;Kopitiam|Kedai Kopi;Kedai Roti|Kek;-;Kedai Runcit|Pasar Mini;-;Butik|Pakaian;Kasut;Kedai Jahit|Tekstil;Kedai Gunting Rambut|Salun;Farmasi;Optik|Cermin Mata;Dobi;Hardware|Kedai Elektrik;Alat Tulis|Buku;Telefon Bimbit;Kedai Bunga;Kedai Emas|Cenderamata',
  tl: 'Carinderia|Eatery|Lechon Manok;Coffee Shop|Milk Tea;Bakery|Bakeshop;Videoke Bar;Sari-Sari Store|Mini Mart|Grocery;Meat Shop;RTW|Boutique;Shoes;Tailoring;Barber Shop|Beauty Salon|Parlor;Botika|Pharmacy;Optical Clinic;Laundry Shop;Hardware|Electrical Supply;School Supplies|Xerox;Cellphone Repair|Load;Flower Shop;Pawnshop|General Merchandise',
  lo: 'ຮ້ານອາຫານ|ເຝີ;ກາເຟ;ເຂົ້າຈີ່;-;ຮ້ານຂາຍເຄື່ອງ|ມິນິມາກ;-;ເສື້ອຜ້າ;ເກີບ;ຕັດຫຍິບ;ຕັດຜົມ|ເສີມສວຍ;ຮ້ານຂາຍຢາ;ແວ່ນຕາ;ຊັກລີດ;ວັດສະດຸກໍ່ສ້າງ;ເຄື່ອງຂຽນ;ໂທລະສັບ;ດອກໄມ້;ຂອງທີ່ລະນຶກ',
  km: 'អាហារដ្ឋាន|បាយសាច់ជ្រូក;កាហ្វេ;នំប៉័ង;-;ទំនិញចម្រុះ;-;សម្លៀកបំពាក់;ស្បែកជើង;កាត់ដេរ;កាត់សក់|អ៊ុតសក់;ឱសថស្ថាន;វ៉ែនតា;បោកអ៊ុត;គ្រឿងសំណង់;សៀវភៅ;ទូរស័ព្ទ;ផ្កាស្រស់;ហាងមាស',
  ja: '食堂|そば処|ラーメン|居酒屋|定食;喫茶|珈琲;パン|和菓子;スナック|酒場;食料品|酒|青果;精肉店;洋品店|婦人服;靴;呉服|手芸;理容|美容室;薬局;めがね;クリーニング;金物|電器;書店|文具;携帯電話修理;生花店;雑貨|時計',
  ko: '식당|분식|국밥|치킨|삼겹살;커피|카페;베이커리|떡집;호프|포차;슈퍼|마트|과일;정육점;의류|옷가게;신발;수선|커튼;미용실|헤어;약국;안경;세탁소;철물|전기;문구|서점;휴대폰;꽃집;금은방|잡화',
  zh: '餐馆|小吃|面馆|烧烤;咖啡|奶茶;面包房|糕点;酒吧;便利店|超市|水果店|烟酒;鲜肉店;服装|女装;鞋店;裁缝|布艺;美发|理发店;药房|大药房;眼镜;干洗;五金|电器;文具|书店;手机维修|手机;鲜花;礼品|茶叶',
  tw: '小吃|麵館|便當|火鍋;咖啡|手搖飲|茶行;麵包店|糕餅;酒吧;雜貨|超市|水果行;肉舖;服飾|童裝;鞋店;裁縫|布行;美髮|理髮;藥局;眼鏡;洗衣店|自助洗衣;五金行|水電行;文具|書局;通訊行|手機維修;花店;銀樓|禮品',
  mn: 'Зоогийн Газар|Цайны Газар;Кофе;Талх|Бялуу;Паб;Хүнсний Дэлгүүр;Мах;Хувцас;Гутал;Оёдол;Үсчин;Эмийн Сан;Оптик;Хими Цэвэрлэгээ;Барилгын Материал;Ном;Гар Утас;Цэцэг;Бэлэг',
  sw: 'Mgahawa|Hoteli;Chai|Juisi Baridi;Mkate;-;Duka la Jumla|Duka|Supermarket;Bucha;Nguo|Mitumba;Viatu;Fundi Cherehani|Vitenge;Kinyozi|Saluni;Duka la Dawa|Famasia;Miwani;Dobi;Vifaa vya Ujenzi|Umeme;Vitabu|Stationery;Simu|Wakala;-;Zawadi',
  am: 'ምግብ ቤት;ቡና|ሻይ ቤት;ዳቦ ቤት|ኬክ ቤት;-;ሱቅ|ሱፐር ማርኬት;ስጋ ቤት;ልብስ;ጫማ;ልብስ ስፌት;ፀጉር ቤት|የውበት ሳሎን;ፋርማሲ;መነፅር;ላውንደሪ;የግንባታ ዕቃዎች;የጽህፈት መሳሪያ;ሞባይል;አበባ;ጌጣጌጥ',
};

/** the languages over the shops of a country, the commonest first; the second one on every third board */
const SPOKEN: Record<string, string> = {
  US: 'us', CA: 'us', GB: 'en', IE: 'en', AU: 'au', NZ: 'au', ZA: 'za', NA: 'za', BW: 'za', JM: 'en', TT: 'en', MT: 'en', SG: 'en zh', FJ: 'en', LK: 'in', IN: 'in hi', NP: 'in hi', BT: 'in', MV: 'en', PK: 'ur in', BD: 'bn in',
  NG: 'af', GH: 'gh af', SL: 'af', LR: 'af', GM: 'af', ZM: 'af', ZW: 'af', MW: 'af', UG: 'af', RW: 'af', SS: 'af', KE: 'af sw', TZ: 'sw af', ET: 'am af',
  ES: 'es', AR: 'es', CL: 'es', UY: 'es', PY: 'es', PE: 'pe', BO: 'pe', EC: 'pe', CO: 'pe', VE: 'pe', MX: 'mx', GT: 'mx', HN: 'mx', SV: 'mx', NI: 'mx', CR: 'mx', PA: 'mx', CU: 'mx', DO: 'mx', PR: 'mx',
  PT: 'pt', BR: 'br', AO: 'pt', MZ: 'pt', CV: 'pt', FR: 'fr', LU: 'fr', MC: 'fr', BE: 'nl fr', NL: 'nl', DE: 'de', AT: 'de', LI: 'de', CH: 'de', IT: 'it', SM: 'it',
  SN: 'fr', CI: 'fr', ML: 'fr', BF: 'fr', NE: 'fr', TG: 'fr', BJ: 'fr', CM: 'fr', GA: 'fr', CG: 'fr', CD: 'fr', MG: 'fr', GN: 'fr', TD: 'fr', CF: 'fr', BI: 'fr', DJ: 'fr ar', HT: 'fr', RE: 'fr', MU: 'en fr',
  DK: 'da', GL: 'da', FO: 'da', NO: 'no', SE: 'sv', FI: 'fi', IS: 'is', PL: 'pl', CZ: 'cs', SK: 'sk', HU: 'hu', RO: 'ro', MD: 'ro', HR: 'hr', BA: 'hr', RS: 'sr', ME: 'sr', SI: 'sl', AL: 'sq', XK: 'sq', EE: 'et', LV: 'lv', LT: 'lt',
  RU: 'ru', BY: 'ru', KZ: 'ru', KG: 'ru', UA: 'uk', BG: 'bg', MK: 'mk', GR: 'el', CY: 'el', TR: 'tr', AZ: 'az', GE: 'ka', AM: 'hy', MN: 'mn',
  MA: 'ar fr', DZ: 'ar fr', TN: 'ar fr', LY: 'ar', EG: 'ar', SD: 'ar', JO: 'ar', PS: 'ar', LB: 'ar fr', SY: 'ar', IQ: 'ar', SA: 'ar en', AE: 'ar en', QA: 'ar en', KW: 'ar en', BH: 'ar en', OM: 'ar en', YE: 'ar', MR: 'ar fr', IL: 'he', IR: 'fa', AF: 'fa',
  TH: 'th', VN: 'vi', ID: 'id', MY: 'ms zh', BN: 'ms', PH: 'tl', KH: 'km', LA: 'lo', JP: 'ja', KR: 'ko', CN: 'zh', HK: 'tw', MO: 'tw', TW: 'tw',
};

/** Whether it is known here what they speak in that country. */
export const tongued = (cc: string): boolean => cc in SPOKEN;

/** where no street has a bar or a pork butcher over its door, whatever language the board is in */
const DRY = /^(MA|DZ|TN|LY|EG|MR|SN|ML|NE|SD|SO|DJ|KM|SA|YE|OM|QA|KW|BH|AE|IQ|IR|JO|PS|SY|AF|PK|BD|MV|BN)$/;
/** The board of a shop without a name in that country: what is written there, its kind and the map's word for it. Null where the shop keeps its board blank. `r` gives chances from 0 to 1. */
export function boardOf(cc: string, r: (k: number) => number): { name: string; kind: number; t: string } | null {
  const tongues = (SPOKEN[cc] ?? '').split(' ').filter((q) => WORDS[q]);
  if (!tongues.length) return null;
  const words = WORDS[tongues[1] && r(0) < 0.33 ? tongues[1] : tongues[0]].split(';'), have = TRADES.map(([kind, t, n], i) => ({ kind, t, n: t === 'mobile_phone_store' && /US|CA|GB|IE|AU|NZ/.test(cc) ? 1 : n, w: DRY.test(cc) ? (t === 'bar' ? '-' : (words[i] ?? '-').replace(/\|?(Charcuterie|Brasserie)/, '')) : words[i] ?? '-' })).filter((q) => q.w !== '-');
  let left = r(1) * have.reduce((s, q) => s + q.n, 0);
  const got = have.find((q) => (left -= q.n) <= 0) ?? have[have.length - 1], of = got.w.split('|');
  return { name: of[Math.floor(r(2) * of.length) % of.length], kind: got.kind, t: got.t };
}

/** the map's many words for the trades above */
const ALIKE: [string, RegExp][] = [['butcher_shop', /butcher/], ['bakery', /bakery|patisserie|donut|confection|candy|chocol/], ['cafe', /cafe|coffee|tea|ice_cream|juice|dessert/], ['restaurant', /restaurant|pizza|diner|fast_food|sandwich|eatery|steak|bistro/], ['bar', /^(bar|pub|biergarten|nightclub)|_bar$|_pub$|lounge|liquor|wine/],
  ['grocery_store', /grocery|supermarket|convenience|food|deli|produce|greengrocer/], ['shoe_store', /shoe/], ['fabric_store', /fabric|sewing|tailor|yarn/], ['clothing_store', /cloth|fashion|boutique|lingerie|bridal/], ['hair_salon', /hair|barber|beauty|nail|spa$|skin_care|foot_care|tanning/],
  ['pharmacy', /pharmac|drugstore|chemist/], ['optician', /opti[ck]|eyewear|optomet/], ['laundry', /laundr|dry_clean/], ['hardware_store', /hardware|electrical|paint|plumbing/], ['stationery_store', /book|stationery|newspaper|office_supply/], ['mobile_phone_store', /phone/], ['florist', /florist|flower/], ['gift_shop', /gift|antique|souvenir|toy|jewel/]];
/** What a shop of a known trade has over its door where its own name isn't told, in the language of its street. */
export function worded(cc: string, t: string, r: number): string | null {
  const tongue = (SPOKEN[cc] ?? '').split(' ').find((q) => WORDS[q]), is = ALIKE.find(([, w]) => w.test(t))?.[0], w = tongue && is ? WORDS[tongue].split(';')[TRADES.findIndex(([, q]) => q === is)] : undefined;
  return w && w !== '-' ? w.split('|')[is === 'restaurant' ? 0 : Math.floor(r * w.split('|').length)] : null;
}

/** Names that a map's own translator has been at: "Chemist Dr. Rellecati" is a Farmacia, over a door in Rome. Only a trade before a name, where they speak something else, and in our letters. */
const TURNED: [RegExp, string][] = [[/^(chemist|pharmacy|drugstore) (?=\S)/i, 'pharmacy'], [/^bakery (?=\S)/i, 'bakery'], [/^butcher('?s)? (?=\S)/i, 'butcher'], [/^(hairdresser|barber)('?s)? (?=\S)/i, 'hair'], [/^(grocery|grocer'?s) (?=\S)/i, 'grocery'], [/^(ironmonger|hardware store) (?=\S)/i, 'hardware'], [/^restaurant (?=da )/i, 'restaurant']];
const PLAIN = /^(?:(?:the|a|and|&|of|for|my|your|our|old|new|best|good|great|main|street|road|corner|square|town|city|center|centre|royal|king'?s?|queen'?s?|little|big|local|fresh|happy|house|home|family|traditional|men'?s|women'?s|lady|ladies|gentlemen'?s|gentleman|barbers?|barbershop|hair|beauty|salon|shop|store|gifts?|souvenirs?|shoes?|clothes|clothing|fashion|books?|bookshop|bakery|bread|butcher|coffee|tea|kitchen|food|grocery|pharmacy|jewell?ery|flowers?|toys?|phone|repair|wine|beer)(?: |$))+$/i;
export function untranslated(cc: string, name: string): string {
  if (!/^(IT|ES|FR|PT|BR|DE|AT|CH|NL|BE|PL|CZ|MX|AR|CL|CO|PE)$/.test(cc)) return name;
  if (cc === 'IT') name = name.replace(/^charcuterie (?=\S)/i, 'Salumeria ');
  // ("Main Street Barber" in Kraków, twice over one door: a board of nothing but plain English says to somebody who has just arrived that they are not there)
  const here = name.includes(' ') && PLAIN.test(name) ? worded(cc, name.toLowerCase().replace(/ /g, '_'), 0) : null;
  if (here) return here;
  const is = TURNED.find(([w]) => w.test(name)), own = is && worded(cc, is[1], 0);
  return own ? name.replace(is[0], `${own} `) : name;
}

/** Who is upstairs in a street of shops, by language: a dentist, evening classes, a lodge. Each has a board of its own there. */
const UPSTAIRS: Record<string, string> = {
  in: 'Dental Clinic|Coaching Classes|Computer Classes|Lodge|Photo Studio|Advocate & Notary|Tax Consultants|Travels|Gym|Eye Clinic|Spoken English|Boarding & Lodging|Pathology Lab|Tours & Travels',
  hi: 'दंत चिकित्सालय|कोचिंग क्लासेस|लॉज|फोटो स्टूडियो|कंप्यूटर क्लासेस|ट्रेवल्स|जिम|नेत्रालय',
  bn: 'ডেন্টাল ক্লিনিক|কোচিং সেন্টার|আবাসিক হোটেল|কম্পিউটার ট্রেনিং|ফটো স্টুডিও|ট্রাভেলস|আইনজীবী',
  ur: 'ڈینٹل کلینک|کوچنگ سنٹر|ہوٹل|کمپیوٹر کالج|فوٹو سٹوڈیو|ٹریول ایجنسی|لاء چیمبر|لیبارٹری',
  ar: 'عيادة أسنان|محامي|فندق|مختبر تحاليل|مدرسة لغات|وكالة أسفار|محاسب|استوديو تصوير',
  vi: 'Nha Khoa|Ngoại Ngữ|Tin Học|Nhà Nghỉ|Khách Sạn|Văn Phòng Luật|Yoga|Ảnh Viện|Spa',
  id: 'Klinik Gigi|Kursus Bahasa Inggris|Notaris|Losmen|Foto Studio|Bimbingan Belajar|Travel|Pijat Refleksi',
  ms: 'Klinik Gigi|Pusat Tuisyen|Peguam|Hotel Bajet|Klinik|Pusat Komputer|Refleksologi|Akauntan',
  tl: 'Dental Clinic|Review Center|Law Office|Lodging House|Notary Public|Photo Studio|Computer Shop|Travel & Tours|Fitness Gym',
  km: 'គ្លីនិកធ្មេញ|សាលាភាសា|ផ្ទះសំណាក់|មេធាវី|ថតរូប',
  af: 'Dental Clinic|Computer College|Guest House|Advocates|Photo Studio|Cyber Café|Medical Laboratory|Driving School|Insurance|Lodge',
  sw: 'Kliniki ya Meno|Chuo cha Kompyuta|Nyumba ya Wageni|Wakili|Studio ya Picha|Bima|Maabara',
  am: 'የጥርስ ክሊኒክ|ሆቴል|ጠበቃ|ኮምፒውተር ትምህርት|ፎቶ ስቱዲዮ|ክሊኒክ',
  mx: 'Dentista|Abogados|Hotel|Clases de Inglés|Computación|Contador Público|Fotografía|Gimnasio|Laboratorio Clínico|Notaría',
  pe: 'Dentista|Abogados|Hotel|Clases de Inglés|Computación|Contador Público|Fotografía|Gimnasio|Laboratorio Clínico|Notaría',
  tr: 'Diş Kliniği|Avukat|Otel|Dil Kursu|Fotoğraf Stüdyosu|Muhasebe|Sürücü Kursu|Güzellik Merkezi|Sigorta',
  ja: '歯科|英会話|学習塾|法律事務所|不動産|整体|麻雀|カラオケ|囲碁|ヨガ|税理士事務所|居酒屋',
  ko: '치과|영어학원|노래방|당구장|한의원|부동산|PC방|피부과|태권도|법무사|수학학원|요가',
  zh: '牙科|培训中心|宾馆|律师事务所|网吧|台球|健身|足浴|摄影|棋牌|旅行社|美容',
  tw: '牙醫|補習班|旅社|律師事務所|網咖|健身|足浴|攝影|美容|診所|會計師|英文',
};
/** countries where whoever is upstairs has a board out, and how full those floors are (trimmings-lay.ts hangs them: TOWERS, BOARDED) */
const OUT: Record<string, number> = { JP: 1.1, KR: 1.6, CN: 0.7, TW: 1.5, HK: 1.7, MO: 1.4, IN: 0.75, PK: 0.8, BD: 1, NP: 0.9, LK: 0.5, EG: 0.6, VN: 0.6, PH: 0.7, ID: 0.35, MY: 0.8, KH: 0.4, NG: 0.5, GH: 0.4, KE: 0.7, ET: 0.7, TZ: 0.4, UG: 0.6, MX: 0.35, PE: 0.6, EC: 0.4, BO: 0.5, CO: 0.45, GT: 0.4, PY: 0.3, DO: 0.3, TR: 0.5, IQ: 0.6, JO: 0.6 };

/** Boards for those upstairs in a front of `units` shops under `floors` floors, beside the `known` ones the map has. */
export function tenants(cc: string, units: number, floors: number, known: number, r: (k: number) => number): string[] {
  const tongues = (SPOKEN[cc] ?? '').replace(/^(au|za)$/, 'en').split(' ').filter((q) => UPSTAIRS[q]), full = OUT[cc] ?? 0;
  if (!tongues.length || !full || floors < 1) return [];
  const many = Math.min(8, Math.floor(units * Math.min(floors, 3) * 0.55 * full * (0.3 + 1.2 * r(0)) + r(1))) - known, out: string[] = [];
  for (let i = 0; i < many; i++) {
    const all = UPSTAIRS[tongues[1] && r(20 + i) < 0.33 ? tongues[1] : tongues[0]].split('|'), it = all[Math.floor(r(2 + i) * all.length) % all.length];
    if (!out.includes(it)) out.push(it);
  }
  return out;
}
