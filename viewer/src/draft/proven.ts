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
  [43.31860, 11.33121, 127, 20, 61], // Over the Campo to its palace and tower, Siena (chosen by eye)
  [43.40197, 10.85992, 250, 23, 65], // Over Piazza dei Priori to its palace, Volterra (chosen by eye)
  [43.11210, 12.38914, 253, 9, 52], // From before the cathedral to Palazzo dei Priori and down the Corso, Perugia (chosen by eye)
  [43.46774, 11.04300, 50, 19, 71], // The towers over the palace's square, San Gimignano (chosen by eye)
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
  [37.71555, -119.67730, 75, 3], // Tunnel View to Yosemite National Park (chosen by eye)
  [44.72020, -110.47960, 259, -4], // Artist Point to Yellowstone National Park (chosen by eye)
  [36.06185, -112.10770, 18, -6], // Mather Point to Grand Canyon (chosen by eye)
  [37.21340, -112.94100, 254, -2], // Canyon Overlook to Zion National Park (chosen by eye)
  [38.62430, -109.59970, 340, 2], // Park Avenue to Arches National Park (chosen by eye)
  [37.61550, -112.17100, 40, -8], // Inspiration Point to Bryce Canyon National Park (chosen by eye)
  [36.42010, -116.81210, 298, -2], // Zabriskie Point to Death Valley (chosen by eye)
  [44.32060, -68.25330, 7, 1], // Jordan Pond to Acadia National Park (chosen by eye)
  [40.32050, -105.60430, 239, 4], // Sprague Lake to Rocky Mountain National Park (chosen by eye)
  [43.65950, -110.66430, 309, 4], // Mormon Row to Grand Teton (chosen by eye)
  [27.99570, 86.82850, 95, 7], // Kala Patthar to Mount Everest (chosen by eye)
  [35.52290, 138.74680, 185, 3], // Lake Kawaguchi to Mount Fuji (chosen by eye)
  [45.98430, 7.76150, 264, 5], // Riffelsee to Matterhorn (chosen by eye)
  [45.92330, 6.86950, 182, 8], // Chamonix to Mont Blanc (chosen by eye)
  [-2.70000, 37.26000, 165, 1], // Amboseli to Mount Kilimanjaro (chosen by eye)
  [51.32750, -116.18250, 220, 5], // Moraine Lake to Banff National Park (chosen by eye)
  [51.41730, -116.21650, 232, 5], // Lake Louise to Lake Louise (chosen by eye)
  [-25.32420, 131.01000, 130, 3], // Sunset viewing area to Uluru (chosen by eye)
  [36.37260, -121.90280, 144, -2], // The turnout north of it to Bixby Bridge (chosen by eye)
  [53.09900, -3.92800, 262, 3], // Llynnau Mymbyr to Snowdonia (chosen by eye)
  [46.59350, 7.90910, 187, 5], // Lauterbrunnen to Alps (chosen by eye)
  [46.64350, 11.71520, 137, 6], // Santa Maddalena to Dolomites (chosen by eye)
  [38.95440, -120.10990, 72, -4], // Emerald Bay to Lake Tahoe (chosen by eye)
  [28.40010, 83.68960, 30, 4], // Poon Hill to Annapurna (chosen by eye)
  [35.74300, 76.51500, 0, 6], // Concordia to K2 (chosen by eye)
  [63.46500, -150.87500, 188, 2], // Wonder Lake to Denali (chosen by eye)
  [46.78650, -121.73550, 346, 8], // Paradise to Mount Rainier (chosen by eye)
  [37.85260, 15.29200, 247, 2], // Taormina to Mount Etna (chosen by eye)
  [40.83080, 14.24930, 94, 1], // Naples to Mount Vesuvius (chosen by eye)
  [-43.73430, 170.09660, 13, 4], // Mount Cook Village to Aoraki / Mount Cook (chosen by eye)
  [-33.91750, 18.40300, 173, 2], // Signal Hill to Table Mountain (chosen by eye)
  [47.45620, 10.99330, 189, 8], // Eibsee to Zugspitze (chosen by eye)
  [46.58530, 7.96090, 179, 6], // Kleine Scheidegg to Jungfrau (chosen by eye)
  [46.62420, 8.04140, 208, 8], // Grindelwald to Eiger (chosen by eye)
  [-51.07200, -72.99700, 359, 4], // Salto Grande to Torres del Paine (chosen by eye)
  [48.52700, -113.99300, 46, 2], // Lake McDonald to Glacier National Park (chosen by eye)
  [-49.33140, -72.88630, 300, 5], // El Chaltén to Patagonia (chosen by eye)
  [37.82760, -122.48170, 160, -2], // Battery Spencer to the Golden Gate Bridge (chosen by eye)
  [37.18108, -3.59270, 157, 1, 32], // San Nicolás to Alhambra (chosen by eye)
  [55.94620, -3.19740, 329, 8], // The Vennel to Edinburgh Castle (chosen by eye)
  [50.08570, 14.41320, 300, 3], // Smetanovo nábřeží to Charles Bridge and Prague Castle (chosen by eye)
  [35.65925, 139.70070, 318, 4], // Hachikō's square to Shibuya Crossing (chosen by eye)
  [47.55496, 10.74941, 5, -1, 28], // Marienbrücke to Neuschwanstein Castle (chosen by eye)
  [-13.16550, -72.54480, 350, -3], // The guardhouse to Machu Picchu (chosen by eye)
  [43.62500, -79.38000, 344, 6], // Toronto Islands to CN Tower (chosen by eye)
  [25.18700, 55.27450, 359, 16, 62], // Business Bay to Burj Khalifa (chosen by eye)
  [51.47650, -0.60520, 4, 3], // The Long Walk to Windsor Castle (chosen by eye)
  [48.63158, -1.50831, 335, 5], // The causeway to Mont-Saint-Michel (chosen by eye)
  [55.99035, -3.39500, 20, 3], // South Queensferry to Forth Bridge (chosen by eye)
  [45.43788, 12.33531, 79, 3], // Riva del Vin to Rialto Bridge (chosen by eye)
  [45.43431, 12.33881, 71, 9, 62], // Piazza San Marco to the basilica (chosen by eye): the Rialto's view won here from 480 m away, and stood under water
  [43.76895, 11.25150, 130, 2], // Lungarno Acciaiuoli to Ponte Vecchio (chosen by eye)
  [44.08550, 3.04000, 246, 5], // The Tarn valley to Millau Viaduct (chosen by eye)
  [34.00700, -118.49300, 287, 2], // The beach to Santa Monica Pier (chosen by eye)
  [48.80375, 2.12550, 287, 3], // Place d'Armes to Palace of Versailles (chosen by eye)
  [48.86090, 2.33400, 83, 5], // Cour Napoléon to Louvre Museum (chosen by eye)
  [29.65360, 91.11720, 0, 9], // Potala Square to Potala Palace (chosen by eye)
  [34.83630, 134.69270, 20, 8], // Sannomaru Square to Himeji Castle (chosen by eye)
  [34.68560, 135.52620, 351, 9], // Before the moat to Osaka Castle (chosen by eye)
  [18.92270, 72.83350, 126, 6], // The square to Gateway of India (chosen by eye)
  [42.37440, -71.11720, 90, 3], // Harvard Yard to Harvard University (chosen by eye)
  [34.12850, -118.32620, 34, 6], // Lake Hollywood Park to Hollywood Sign (chosen by eye)
  [43.94670, 4.53710, 293, 8], // The river bank to Pont du Gard (chosen by eye)
  [39.92330, 116.39050, 179, -6], // Jingshan Hill to Forbidden City (chosen by eye)
  [47.50660, 19.04000, 82, 5], // Over the Danube to the Parliament, Budapest (chosen by eye)
  [55.67990, 12.58850, 115, 3], // Down Nyhavn, Copenhagen (chosen by eye)
  [46.69023, 7.86192, 148, 6], // Over the Aare to the Jungfrau, Interlaken (chosen by eye)
  [46.60948, 7.92275, 166, 6], // Over the village to the Jungfrau and down the valley, Wengen (chosen by eye)
  [46.01926, 7.75182, 238, 8], // Over the roofs to the Matterhorn, Zermatt (chosen by eye)
];

/** The streets of them in the middle of a draft: where one stands, and which way one looks. */
export const pinned = (frame: Frame): { x: number; z: number; yaw: number; name?: string }[] =>
  PROVEN.filter(([la, lo, , pitch]) => typeof pitch !== 'number' && Math.abs(la - frame.lat) < 0.01 && Math.abs(lo - frame.lon) < 0.02).map(([la, lo, yaw, name]) => { const [x, z] = frame.plan(la, lo); return { x: +x.toFixed(2), z: +z.toFixed(2), yaw, ...(name ? { name: `Along ${name}` } : {}) }; }).filter(({ x, z }) => Math.max(Math.abs(x), Math.abs(z)) < 480);

/** The lookout by eye there is within the middle of a draft: over houses and out to the peaks a rule finds the nearest slope as good as the famous one. */
export function lookout(frame: Frame): { x: number; z: number; yaw: number; pitch: number; lens?: number } | null {
  let best: { x: number; z: number; yaw: number; pitch: number; lens?: number } | null = null, near = Infinity;
  for (const [la, lo, yaw, pitch, lens] of PROVEN) if (typeof pitch === 'number' && Math.abs(la - frame.lat) < 0.01 && Math.abs(lo - frame.lon) < 0.02) {
    const [x, z] = frame.plan(la, lo), d = Math.hypot(x, z);
    // (the nearest of them: whoever asked for the Ponte Vecchio stood in the square of the Signoria)
    if (Math.max(Math.abs(x), Math.abs(z)) < 500 && d < near) { near = d; best = { x, z, yaw, pitch, ...(lens ? { lens } : {}) }; }
  }
  return best;
}
