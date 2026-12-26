// STREETS THAT HAVE BEEN LOOKED AT: where a draft was opened on this street, looking this way, people who were shown it beside others said a visitor may be greeted
// with it. A town keeps such a view until a better one is found there; elsewhere the rules in `chosen` (make.ts) find one by themselves.
import type { Frame } from './frame';

const PROVEN: [lat: number, lon: number, yaw: number, /** told for a lookout alone, which then is taken as it stands; or the street's name where the map has none */ pitch?: number | string, /** how much it takes in from top to bottom, if not 48 degrees */ lens?: number][] = [
  [39.95005, -75.1701, 94], // Walnut Street, Philadelphia
  [40.72738, -73.98471, 298], // Saint Marks Place, New York
  [64.14473, -21.92416, 294], // Laugavegur, Reykjavik
  [53.86814, 10.68633, 18], // Breite Straße, Lübeck
  [38.7115, -9.14288, 351], // Rua da Misericórdia, Lisbon
  [41.03172, 28.97608, 13], // İstiklal Caddesi, Istanbul
  [35.65999, 139.66734, 175], // 下北沢南口商店街, Tokyo
  [-33.92804, 18.41261, 212], // Kloof Street, Cape Town
  [-37.79844, 144.97892, 88], // Johnston Street, Melbourne
  [-13.51733, -71.97974, 140], // Plaza Kusipata, Cusco
  [31.62899, -7.98735, 105], // Placette Arrahba, Marrakech
  [35.16902, -5.26170, 82], // Rue Saida El Hora, Chefchaouen
  [-1.03882, 37.08358, 89], // Kenyatta Highway, Thika
  [45.51212, -122.62515, 260], // Southeast Hawthorne Boulevard, Portland
  [0.31513, 32.57435, 314], // Nakivubo Road, Kampala
  [40.01809, -105.27871, 156], // 13th Street, Boulder
  [33.41499, -111.83329, 90], // West Main Street, Mesa
  [41.75251, -88.16025, 282], // Appomattox Circle, Naperville
  [-34.58795, -58.42938, 130], // El Salvador at Jorge Luis Borges, Buenos Aires (chosen by eye: Thames is walls and trees)
  [48.85374, 2.33797, 284], // Rue de Buci, Paris
  [6.50903, 3.36968, 246], // Popo Street, Lagos
  [40.72721, -73.51513, 95], // Squirrel Lane, Levittown (chosen by eye: houses and lawns, where Jerusalem Avenue is four lanes of tar)
  [14.58839, 120.98470, 156], // San Marcelino Street, Manila
  [53.48878, -10.02160, 56], // Main Street, Clifden
  [33.04799, -96.75553, 180], // Cassidy Drive, Plano
  [48.07704, 7.35725, 125], // Rue des Marchands, Colmar (chosen by eye)
  [49.44122, 1.09229, 113, 'Rue du Gros-Horloge'], // Rue du Gros-Horloge to the cathedral, Rouen
  [43.77000, 11.25528, 140, 17, 60], // Over Piazza della Signoria to Palazzo Vecchio, Florence (chosen by eye)
  [43.77533, 11.25929, 221, 'Via dei Servi'], // Via dei Servi to the dome, Florence (chosen by eye)
  [40.84810, 14.25441, 246, 'Via Benedetto Croce'], // Spaccanapoli, Naples
  [43.31860, 11.33121, 127, 17.5, 56], // Over the Campo to its palace and tower, Siena (chosen by eye)
  [43.40197, 10.85992, 250, 23, 65], // Over Piazza dei Priori to its palace, Volterra (chosen by eye)
  [43.11210, 12.38914, 253, 9, 52], // From before the cathedral to Palazzo dei Priori and down the Corso, Perugia (chosen by eye)
  [43.46774, 11.04300, 50, 21, 62], // The towers over the palace's square, San Gimignano (chosen by eye)
  [50.08694, 14.42102, 54, 8], // Over the Old Town Square to the Týn church, Prague (chosen by eye)
  [44.49373, 11.34315, 291, 12, 56], // Over Piazza Maggiore to Palazzo d'Accursio and its clock, Bologna (chosen by eye)
  [43.72259, 10.39522, 63, 12], // Over the lawn to the cathedral and the leaning tower, Pisa (chosen by eye)
  [50.06344, 19.94029, 206.5], // Floriańska to Saint Mary's, Kraków
  [48.29588, 4.07341, 55], // Rue Émile Zola, Troyes
  [48.29681, 4.07455, 227.9], // Rue Urbain IV, Troyes
  [52.19348, -1.70762, 137.7], // Henley Street, Stratford
  [43.84183, 10.50299, 10.4], // Via Beccheria, Lucca
  [43.71880, 10.40214, 2.1], // Via Guglielmo Oberdan, Pisa
  [-0.21863, -78.51138, 42.5], // García Moreno, Quito
  [-2.89682, -79.00388, 11.6], // Luis Cordero, Cuenca
  [52.16019, 4.49217, 270.6], // Haarlemmerstraat, Leiden
  [46.94745, 7.44887, 94.5], // Münstergasse to the minster, Bern
  [51.20986, 3.22461, 174.4], // Vlamingstraat to the belfry, Bruges
  [49.37563, 10.17969, 163], // Untere Schmiedgasse, Rothenburg (chosen by eye)
  [40.62864, 14.48973, 250, -5], // Over the beach and the church to the town and the sea, Positano (chosen by eye)
  [41.90970, -87.67626, 300], // North Milwaukee Avenue, Chicago
  [19.99661, 73.79133, 99], // Fadke Road, Nashik
  [16.56398, 104.74756, 264], // ຖະໜົນອຸດົມສິນ, Savannakhet
  [26.92093, 75.82201, 14], // Chaura Rasta, Jaipur
  [51.53889, -0.14290, 230], // Britannia Junction, London
  [-33.89576, 151.17797, 153], // Australia Street, Sydney
  [-8.51251, 115.26092, 182], // Jalan Monkey Forest, Ubud
  [46.69023, 7.86192, 148, 6], // Over the Aare to the Jungfrau, Interlaken (chosen by eye)
  [46.60948, 7.92275, 166, 6], // Over the village to the Jungfrau and down the valley, Wengen (chosen by eye)
  [46.01926, 7.75182, 238, 8], // Over the roofs to the Matterhorn, Zermatt (chosen by eye)
];

/** The streets of them in the middle of a draft: where one stands, and which way one looks. */
export const pinned = (frame: Frame): { x: number; z: number; yaw: number; name?: string }[] =>
  PROVEN.filter(([la, lo, , pitch]) => typeof pitch !== 'number' && Math.abs(la - frame.lat) < 0.01 && Math.abs(lo - frame.lon) < 0.02).map(([la, lo, yaw, name]) => { const [x, z] = frame.plan(la, lo); return { x: +x.toFixed(2), z: +z.toFixed(2), yaw, ...(name ? { name: `Along ${name}` } : {}) }; }).filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) < 480);

/** The lookout by eye there is within the middle of a draft: over houses and out to the peaks a rule finds the nearest slope as good as the famous one. */
export function lookout(frame: Frame): { x: number; z: number; yaw: number; pitch: number; lens?: number } | null {
  for (const [la, lo, yaw, pitch, lens] of PROVEN) if (typeof pitch === 'number' && Math.abs(la - frame.lat) < 0.01 && Math.abs(lo - frame.lon) < 0.02) { const [x, z] = frame.plan(la, lo); if (Math.max(Math.abs(x), Math.abs(z)) < 500) return { x, z, yaw, pitch, ...(lens ? { lens } : {}) }; }
  return null;
}
