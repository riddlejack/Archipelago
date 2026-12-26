// Where one is set down. A country, a state or an island has its name in the middle of its area, and nothing is there: whoever typed Singapore stood in the woods by its
// reservoirs, Hong Kong on a hillside, Italy on a farm. So a land opens on the town that people picture when they hear its name, and that town's name stands over it.
import type { Place } from './search';

export interface Landing { lat: number; lon: number; name?: string; where?: string }

/** Kind of place: its name (a state's with its country), the town where it is not of the same name, latitude and longitude. The spots of towns are those of the search. */
const LANDS: Record<string, string> = {
  country: 'Singapore|Boat Quay|1.2862|103.853;Hong Kong|Central|22.283|114.1545;Vatican City|Saint Peter\'s Square|41.9022|12.4585;Monaco|Monte Carlo|43.7393|7.4275;' +
    'Macau|Senado Square|22.1937|113.54;Luxembourg||49.6113|6.1298;Albania|Tirana|41.3284|19.818;Andorra|Andorra la Vella|42.5069|1.5212;Slovakia|Bratislava|48.1435|17.1083;' +
    'Slovenia|Ljubljana|46.05|14.5069;Cyprus|Nicosia|35.1746|33.3639;Moldova|Chișinău|47.0245|28.8323;Uruguay|Montevideo|-34.9059|-56.1913;Belize|Belize City|17.5003|-88.1989;' +
    'Barbados|Bridgetown|13.0978|-59.6184;Bahrain|Manama|26.2235|50.5822;Greenland|Nuuk|64.1767|-51.7361;East Timor|Dili|-8.5537|125.5784;' +
    'Papua New Guinea|Port Moresby|-9.4743|147.16;Israel|Tel-Aviv|32.0853|34.7818;Bhutan|Thimphu|27.4714|89.6337;Comoros|Moroni|-11.704|43.2519;' +
    'Brunei|Bandar Seri Begawan|4.8895|114.9418;Tuvalu|Funafuti|-8.52|179.1983;Benin|Cotonou|6.3677|2.4253;Mauritius|Port Louis|-20.1624|57.5028;' +
    'Botswana|Gaborone|-24.6581|25.9089;Mongolia|Ulaanbaatar|47.9185|106.9177;Antigua and Barbuda|St. John\'s|17.1185|-61.8449;Seychelles|Victoria|-4.6232|55.4524;' +
    'Burundi|Bujumbura|-3.3638|29.3675;Laos|Luang Prabang|19.8887|102.1359;Bahamas|Nassau|25.0782|-77.3383;Equatorial Guinea|Malabo|3.7419|8.7741;' +
    'Costa Rica|San José|9.9327|-84.0797;Turkmenistan|Ashgabat|37.9822|65.5888;Kuwait|Kuwait City|29.3797|47.9734;Eritrea|Asmara|15.339|38.9327;' +
    'Federated States of Micronesia|Kolonia|6.9643|158.2091;Dominican Republic|Santo Domingo|18.4714|-69.8918;Tajikistan|Dushanbe|38.5767|68.7854;' +
    'Democratic Republic of the Congo|Kinshasa|-4.3217|15.3123;The Gambia|Banjul|13.4553|-16.5756;Central African Republic|Bangui|4.3635|18.5836;' +
    'Suriname|Paramaribo|5.8248|-55.1704;Guyana|Georgetown|6.8033|-58.1455;Zambia|Lusaka|-15.4163|28.2818;Zimbabwe|Harare|-17.8318|31.0457;' +
    'Honduras|Tegucigalpa|14.1058|-87.2047;Gabon|Libreville|0.4087|9.4419;Guinea|Conakry|9.5171|-13.6998;Haiti|Port-au-Prince|18.5473|-72.3396;' +
    'Namibia|Windhoek|-22.5776|17.0773;Panama|Panama City|8.9715|-79.5342;Rwanda|Kigali|-1.9534|30.114;Guinea-Bissau|Bissau|11.8613|-15.5831;Fiji|Suva|-18.1416|178.4422;' +
    'Liberia|Monrovia|6.3204|-10.8061;El Salvador|San Salvador|13.6976|-89.1912;Nicaragua|Granada|11.9304|-85.9535;Uganda|Kampala|0.3177|32.5814;' +
    'Solomon Islands|Honiara|-9.4311|159.9553;Eswatini|Mbabane|-26.3257|31.1447;Niger|Niamey|13.5248|2.1098;Republic of the Congo|Brazzaville|-4.2694|15.2712;' +
    'Paraguay|Asuncion|-25.28|-57.6344;Malawi|Lilongwe|-13.9875|33.7681;Togo|Lomé|6.1304|1.2158;Tonga|Nuku\'alofa|-21.1343|-175.2018;Sri Lanka|Colombo|6.9389|79.8542;' +
    'Lesotho|Maseru|-29.3101|27.4782;Sierra Leone|Freetown|8.479|-13.268;Djibouti||11.5937|43.1473;South Sudan|Juba|4.8459|31.5959;Mauritania|Nouakchott|18.0792|-15.978;' +
    'San Marino||43.9356|12.4473;Kosovo|Pristina|42.6639|21.1641;Nauru|Yaren|-0.5471|166.9163;Malta|Valletta|35.899|14.5137;Marshall Islands|Majuro|7.091|171.3816;' +
    'Maldives|Malé|4.178|73.5107;Saint Vincent and the Grenadines|Kingstown|13.1562|-61.228;Jamaica|Kingston|17.9712|-76.7928;Trinidad and Tobago|Port of Spain|10.6573|-61.518;' +
    'Jersey|St Helier|49.1857|-2.1102;Saint Kitts and Nevis|Basseterre|17.2961|-62.7223;Vanuatu|Port Vila|-17.7415|168.315;Gibraltar|Main Street|36.14|-5.3536;' +
    'Cape Verde|Mindelo|16.8873|-24.9864;Dominica|Roseau|15.2992|-61.3873;Saint Lucia|Castries|14.0096|-60.9902;São Tomé and Príncipe|São Tomé|0.3389|6.7313;' +
    'Grenada|St. George\'s|12.0535|-61.7518;Faroe Islands|Tórshavn|62.0101|-6.7716;Samoa|Apia|-13.8345|-171.7631;Liechtenstein|Vaduz|47.1393|9.5228;' +
    'Turks and Caicos Islands|Cockburn Town|21.4608|-71.14;Bermuda|Hamilton|32.2943|-64.7853;French Guiana|Cayenne|4.9371|-52.3259;Cayman Islands|George Town|19.2953|-81.3808;' +
    'Cook Islands|Avarua|-21.2075|-159.7708;Palau|Koror|7.3433|134.4767;Isle of Man|Douglas|54.1498|-4.4779;French Polynesia|Papeete|-17.5374|-149.566;' +
    'Falkland Islands|Stanley|-51.6931|-57.8565;American Samoa|Pago Pago|-14.2755|-170.7048;Réunion|Saint-Denis|-20.88|55.4481;Åland Islands|Mariehamn|60.1024|19.9413;' +
    'Guernsey|Saint Peter Port|49.4568|-2.539;Puerto Rico|San Juan|18.4653|-66.1167;British Virgin Islands|Road Town|18.4258|-64.6231;' +
    'Martinique|Fort-de-France|14.6028|-61.0677;Guadeloupe|Pointe-à-Pitre|16.2409|-61.5334;Curacao|Willemstad|12.1067|-68.9351;Aruba|Oranjestad|12.5201|-70.0371;' +
    'Kiribati|Bairiki|1.3296|172.9777;Greece|Athens|37.9756|23.7348;Canada|Toronto|43.6535|-79.3839;Morocco|Marrakesh|31.6258|-7.9892;Peru|Cusco|-13.5171|-71.9785;' +
    'Bosnia and Herzegovina|Mostar|43.3436|17.8077;Tanzania|Zanzibar|-6.1665|39.2074;Brazil|Copacabana|-22.9708|-43.1825;',
  region: 'Kilimanjaro, Tanzania|Amboseli|-2.7|37.26;Alabama, United States|Birmingham|33.5207|-86.8024;Alaska, United States|Juneau|58.302|-134.4197;Arizona, United States|Phoenix|33.4484|-112.0741;' +
    'Arkansas, United States|Little Rock|34.7465|-92.2896;California, United States|San Francisco|37.7879|-122.4075;Colorado, United States|Denver|39.7392|-104.9849;' +
    'Connecticut, United States|New Haven|41.3082|-72.925;Delaware, United States|Wilmington|39.7383|-75.5528;Florida, United States|Ocean Drive, Miami Beach|25.78|-80.131;' +
    'Georgia, United States|Savannah|32.079|-81.0921;Hawaii, United States|Waikiki|21.2793|-157.8294;Idaho, United States|Boise|43.6166|-116.2009;' +
    'Illinois, United States|Chicago|41.8756|-87.6244;Indiana, United States|Indianapolis|39.7683|-86.1583;Iowa, United States|Des Moines|41.5869|-93.6249;' +
    'Kansas, United States|Lawrence|38.9719|-95.2359;Kentucky, United States|Louisville|38.2542|-85.7594;Louisiana, United States|French Quarter|29.958|-90.065;' +
    'Maine, United States|Portland|43.6574|-70.2587;Maryland, United States|Annapolis|38.9786|-76.4928;Massachusetts, United States|Boston|42.3588|-71.0578;' +
    'Michigan, United States|Ann Arbor|42.2814|-83.7485;Minnesota, United States|Minneapolis|44.9773|-93.2655;Mississippi, United States|Natchez|31.5604|-91.4032;' +
    'Missouri, United States|Saint Louis|38.6254|-90.19;Montana, United States|Bozeman|45.6794|-111.044;Nebraska, United States|Omaha|41.2587|-95.9384;' +
    'Nevada, United States|The Strip, Las Vegas|36.1126|-115.1728;New Hampshire, United States|Portsmouth|43.0751|-70.7602;New Jersey, United States|Princeton|40.3497|-74.6597;' +
    'New Mexico, United States|Santa Fe|35.6876|-105.9385;New York, United States||40.7127|-74.006;North Carolina, United States|Asheville|35.5954|-82.5508;' +
    'North Dakota, United States|Fargo|46.8772|-96.7898;Ohio, United States|Columbus|39.9623|-83.0007;Oklahoma, United States|Oklahoma City|35.473|-97.517;' +
    'Oregon, United States|Portland|45.5202|-122.6742;Pennsylvania, United States|Philadelphia|39.9527|-75.1635;Rhode Island, United States|Providence|41.824|-71.4128;' +
    'South Carolina, United States|Charleston|32.7884|-79.9399;South Dakota, United States|Rapid City|44.0806|-103.228;Tennessee, United States|Nashville|36.1623|-86.7743;' +
    'Texas, United States|Austin|30.2649|-97.7474;Utah, United States|Salt Lake City|40.7596|-111.8868;Vermont, United States|Burlington|44.4762|-73.2129;' +
    'Virginia, United States|Richmond|37.5385|-77.4343;Washington, United States|Seattle|47.6038|-122.3301;West Virginia, United States|Charleston|38.3506|-81.6333;' +
    'Wisconsin, United States|Madison|43.0747|-89.3842;Wyoming, United States|Jackson|43.48|-110.7618;Scotland, United Kingdom|Edinburgh|55.9534|-3.1884;' +
    'Wales, United Kingdom|Cardiff|51.4817|-3.1792;England, United Kingdom|London|51.5074|-0.1278;Northern Ireland, United Kingdom|Belfast|54.5964|-5.9302;' +
    'Tuscany, Italy|Florence|43.7698|11.2556;Bavaria, Germany|Munich|48.1371|11.5754;Sicily, Italy|Palermo|38.1112|13.3524;Sardinia, Italy|Cagliari|39.2172|9.1133;' +
    'Lombardy, Italy|Milan|45.4642|9.1896;Veneto, Italy|Venice|45.4372|12.3346;Lazio, Italy|Rome|41.8933|12.4829;Campania, Italy|Naples|40.8359|14.2488;' +
    'Liguria, Italy|Genoa|44.4073|8.9339;Umbria, Italy|Perugia|43.112|12.389;Apulia, Italy|Lecce|40.357|18.1718;Brittany, France|Saint-Malo|48.6495|-2.026;' +
    'Normandy, France|Rouen|49.4405|1.094;Occitania, France|Toulouse|43.6045|1.4442;Andalusia, Spain|Seville|37.3886|-5.9953;Catalonia, Spain|Barcelona|41.3826|2.1771;' +
    'Autonomous Community of the Basque Country, Spain|San Sebastián|43.3224|-1.9839;Galicia, Spain|Santiago de Compostela|42.8827|-8.5382;' +
    'Quebec, Canada|Quebec City|46.8137|-71.2084;Ontario, Canada|Toronto|43.6535|-79.3839;British Columbia, Canada|Gastown|49.2838|-123.1085;' +
    'Alberta, Canada|Banff|51.1751|-115.5721;Nova Scotia, Canada|Halifax|44.6486|-63.5859;Newfoundland and Labrador, Canada|St. John\'s|47.5647|-52.7067;' +
    'Manitoba, Canada|Winnipeg|49.8955|-97.1385;Saskatchewan, Canada|Saskatoon|52.1318|-106.6608;New Brunswick, Canada|Fredericton|45.9632|-66.6432;' +
    'Prince Edward Island, Canada|Charlottetown|46.2354|-63.1265;Yukon, Canada|Dawson City|64.0607|-139.4317;Queensland, Australia|Brisbane|-27.469|153.0235;' +
    'New South Wales, Australia|Sydney|-33.8698|151.2083;Tasmania, Australia|Hobart|-42.8825|147.3281;Western Australia, Australia|Perth|-31.9559|115.8606;' +
    'South Australia, Australia|Adelaide|-34.9282|138.5999;Northern Territory, Australia|Darwin|-12.4604|130.841;Kerala, India|Kochi|9.9679|76.2444;' +
    'Rajasthan, India|Jaipur|26.9155|75.819;Goa, India|Panaji|15.499|73.8282;Maharashtra, India|Colaba|18.9227|72.8331;Punjab, Pakistan|Lahore|31.5657|74.3142;' +
    'Tamil Nadu, India|Chennai|13.0801|80.2808;West Bengal, India|Kolkata|22.5726|88.3639;Karnataka, India|Bengaluru|12.9768|77.5901;' +
    'Azores, Portugal|Angra do Heroísmo|38.6593|-27.2196;',
  island: 'Martha\'s Vineyard|Edgartown|41.389|-70.5133;Bali|Ubud|-8.4961|115.2622;Maui|Paia|20.9025|-156.3727;Oʻahu|Waikiki|21.2793|-157.8294;Kauai|Hanalei|22.203|-159.4957;Hawaii|Hilo|19.7074|-155.0816;' +
    'Santorini|Oia|36.4622|25.3757;Corsica|Ajaccio|41.9264|8.7376;Java|Yogyakarta|-7.8014|110.3647;Hokkaido|Sapporo|43.0619|141.3543;Crete|Chania|35.5121|24.0191;' +
    'Skye|Portree|57.413|-6.1944;Tenerife|La Orotava|28.3899|-16.5236;Hong Kong Island|Central|22.283|114.1545;Long Island|Montauk|41.0347|-71.9443;' +
    'Honshu|Kyoto|35.0116|135.7681;Kyūshū|Nagasaki|32.7502|129.8781;Mont-Saint-Michel|the causeway|48.63158|-1.50831;',
  archipelago: 'Hawaiian Islands|Waikiki|21.2793|-157.8294;Lofoten|Reine|67.9325|13.0888;Madeira|Funchal|32.6497|-16.9087;Galápagos Islands|Puerto Ayora|-0.7472|-90.3134;' +
    'Canary Islands|Las Palmas|28.1289|-15.4349;',
  city: 'Rome|the Colosseum|41.8902|12.4922;Mumbai|Colaba|18.9227|72.8331;Vancouver|Gastown|49.2838|-123.1085;' +
    'New York|Times Square|40.7577|-73.9857;San Francisco|Lombard Street|37.8021|-122.4187;Chicago|the river|41.8885|-87.6249;Sydney|the Opera House|-33.8568|151.2153;' +
    'Budapest|Batthyány tér|47.5066|19.04;Copenhagen|Nyhavn|55.6799|12.5885;Agra|the Taj Mahal|27.1735|78.0422;Las Vegas|the Strip|36.1147|-115.1728;Miami|Ocean Drive|25.7806|-80.1303;Tokyo|Shibuya Crossing|35.6595|139.7005;',
  // a park, a peak, a lake: where people stand who look at it
  'national park': 'Yosemite National Park|Tunnel View|37.7156|-119.677;Yellowstone National Park|Artist Point|44.7202|-110.48;Grand Canyon National Park|Mather Point|36.0618|-112.108;' +
    'Zion National Park|Canyon Overlook|37.2134|-112.941;Arches National Park|Park Avenue|38.6243|-109.6;Bryce Canyon National Park|Inspiration Point|37.6155|-112.171;' +
    'Death Valley National Park|Zabriskie Point|36.4201|-116.812;Joshua Tree National Park|Hidden Valley|34.0125|-116.168;Everglades National Park|Royal Palm|25.3825|-80.6075;' +
    'Great Smoky Mountains National Park|Newfound Gap|35.6111|-83.4249;Acadia National Park|Jordan Pond|44.3206|-68.2533;' +
    'Rocky Mountain National Park|Sprague Lake|40.3205|-105.604;Grand Teton National Park|Mormon Row|43.6595|-110.664;Banff National Park|Moraine Lake|51.3275|-116.183;' +
    'Lake District National Park|Castlerigg stone circle|54.6028|-3.0983;Peak District National Park|Castleton|53.343|-1.7765;Serengeti National Park|Seronera|-2.458|34.822;' +
    'Cinque Terre|Vernazza|44.1349|9.6846;Torres del Paine National Park|Salto Grande|-51.072|-72.997;Plitvice Lakes National Park|Veliki Slap|44.9033|15.6105;' +
    'Glacier National Park|Lake McDonald|48.527|-113.993;',
  valley: 'Grand Canyon|Mather Point|36.0618|-112.108;',
  desert: 'Death Valley|Zabriskie Point|36.4201|-116.812;Sahara|Merzouga|31.0992|-4.012;',
  peak: 'Grand Teton|Mormon Row|43.6595|-110.664;Mount Everest|Kala Patthar|27.9957|86.8285;Matterhorn|Riffelsee|45.9843|7.7615;Mont Blanc|Chamonix|45.9233|6.8695;' +
    'Annapurna|Poon Hill|28.4001|83.6896;K2|Concordia|35.743|76.515;Denali|Wonder Lake|63.465|-150.875;Aoraki / Mount Cook|Mount Cook Village|-43.7343|170.097;' +
    'Zugspitze|Eibsee|47.4562|10.9933;Jungfrau|Kleine Scheidegg|46.5853|7.9609;Eiger|Grindelwald|46.6242|8.0414;',
  volcano: 'Mount Fuji|Lake Kawaguchi|35.5229|138.747;Mount Kilimanjaro|Amboseli|-2.7|37.26;Mount Rainier|Paradise|46.7865|-121.736;Mount Etna|Taormina|37.8526|15.292;' +
    'Mount Vesuvius|Naples|40.8308|14.2493;',
  hamlet: 'Lake Louise||51.4173|-116.216;',
  rock: 'Uluru|Sunset viewing area|-25.3242|131.01;',
  mountains: 'Snowdonia|Llynnau Mymbyr|53.099|-3.928;Black Forest|Triberg|48.1309|8.2329;Alps|Lauterbrunnen|46.5935|7.9091;Himalayas|Kala Patthar|27.9957|86.8285;' +
    'Torres del Paine|Salto Grande|-51.072|-72.997;',
  reef: 'Great Barrier Reef|Green Island|-16.7605|145.972;',
  peninsula: 'Cape Cod|Provincetown|42.0518|-70.1862;',
  lake: 'Lake Como|Varenna|46.0108|9.2837;Loch Ness|Urquhart Castle|57.324|-4.4419;Lake Tahoe|Emerald Bay|38.9544|-120.11;',
  cliff: 'Table Mountain|Signal Hill|-33.9175|18.403;',
  // and a sight that nobody has finished by hand: where its pictures are taken from
  bridge: 'Golden Gate Bridge|Battery Spencer|37.8276|-122.4817;Charles Bridge|Smetanovo nábřeží|50.0857|14.4132;Rialto Bridge|Riva del Vin|45.43788|12.33531;Ponte Vecchio|Lungarno Acciaiuoli|43.76895|11.2515;Millau Viaduct|the Tarn valley|44.0855|3.04;Pont du Gard|the river bank|43.9467|4.5371;',
  wall: 'Alhambra|San Nicolás|37.18108|-3.5927;',
  castle: 'Edinburgh Castle|the Vennel|55.9462|-3.1974;Prague Castle|Smetanovo nábřeží|50.0857|14.4132;Neuschwanstein Castle|Marienbrücke|47.55496|10.74941;Windsor Castle|the Long Walk|51.4765|-0.6052;',
  'ancient site': 'Machu Picchu|the guardhouse|-13.1655|-72.5448;',
  tower: 'CN Tower|Toronto Islands|43.625|-79.38;',
  building: 'Burj Khalifa|Business Bay|25.187|55.2745;Palace of Versailles|Place d\'Armes|48.80375|2.1255;Potala Palace|Potala Square|29.6536|91.1172;Himeji Castle|Sannomaru Square|34.8363|134.6927;Osaka Castle|before the moat|34.6856|135.5262;Gateway of India|the square|18.9227|72.8335;',
  cantilever: 'Forth Bridge|South Queensferry|55.99035|-3.395;',
  pier: 'Santa Monica Pier|the beach|34.007|-118.493;',
  museum: 'Louvre Museum|Cour Napoléon|48.8609|2.334;',
  university: 'Harvard University|Harvard Yard|42.3744|-71.1172;',
  'historic place': 'Hollywood Sign|Lake Hollywood Park|34.1285|-118.3262;',
  palace: 'Forbidden City|Jingshan Hill|39.9233|116.3905;',
};

const spots = new Map<string, Landing>();
for (const [kind, all] of Object.entries(LANDS)) for (const row of all.split(';')) {
  const [name, town, lat, lon] = row.split('|');
  if (lon) spots.set(`${kind}:${name}`, { lat: +lat, lon: +lon, name: town || name.replace(/,.*/, '') });
}

/** The spot for a place that was asked for by name, or null where its own is right. A land that is not in the table opens on its best known town (`famous`, best first). */
export async function landing(p: Pick<Place, 'lat' | 'lon'> & { name?: string; where?: string; kind?: string }, famous: () => Promise<Place[]>): Promise<Landing | null> {
  const kind = p.kind ?? '', name = p.name ?? '', where = p.where ?? '';
  if (!name) return null;
  const land = where.split(', ').pop()!, spot = spots.get(`${kind}:${name}${kind === 'region' && land ? `, ${land}` : ''}`);
  const over = [...new Set([name, ...where.split(', ')])].filter(Boolean).join(', ');
  // (another place may bear a famous one's name: Vancouver in Washington)
  if (spot && (/^(country|region|desert|mountains)$/.test(kind) || Math.hypot(spot.lat - p.lat, (spot.lon - p.lon) * Math.cos((p.lat * Math.PI) / 180)) < 6)) return { ...spot, where: over === spot.name ? '' : /^(desert|mountains)$/.test(kind) ? name : over };
  if (kind !== 'country' && kind !== 'region') return null;
  const town = (await famous()).find((q) => /^(city|town)$/.test(q.kind) && (q.where === over || q.where.endsWith(`, ${over}`)));
  return town ? { lat: town.lat, lon: town.lon, name: town.name, where: town.where } : null;
}

/** What people type, and no map has as one thing: name, where, latitude and longitude. */
const UNNAMED = ('Dolomites|Italy|46.6435|11.7152;Big Sur|California, United States|36.3726|-121.9028;Napa Valley|California, United States|38.2975|-122.284;' +
    'Cotswolds|England, United Kingdom|51.8834|-1.7569;Amalfi Coast|Campania, Italy|40.6287|14.4855;Silicon Valley|California, United States|37.4448|-122.162;' +
    'The Hamptons|New York, United States|40.9635|-72.1848;New England|United States|42.3588|-71.0578;Patagonia|Argentina|-49.3314|-72.8863;Provence|France|43.9111|5.2001;' +
    'Scandinavia|Sweden|59.3251|18.0711;French Riviera|France|43.695|7.271;Loire Valley|France|47.6161|1.517;Costa Brava|Spain|41.8892|3.1923;').split(';').filter(Boolean).map((row): Place => {
  const [name, where, lat, lon] = row.split('|');
  return { name, where, kind: 'area', lat: +lat, lon: +lon, score: 60 };
});
/** And what is called so by everybody, but by the map otherwise or not at all: only for whoever has typed nearly all of it, for South Beach may not stand before South Africa. */
const CALLED = ('MIT|Cambridge, Massachusetts, United States|42.35945|-71.0935;UCLA|Los Angeles, California, United States|34.07215|-118.4412;NYU|New York, United States|40.7308|-73.9973;' +
    'Navy Pier|Chicago, United States|41.8917|-87.6085;Rodeo Drive|Beverly Hills, California, United States|34.0687|-118.4017;Las Ramblas|Barcelona, Spain|41.3809|2.1733;' +
    'South Beach|Miami Beach, Florida, United States|25.7806|-80.1303;Route 66|Seligman, Arizona, United States|35.3258|-112.8746;Mall of America|Bloomington, Minnesota, United States|44.8549|-93.2422;' +
    'Disney World|Orlando, Florida, United States|28.4164|-81.5812;Universal Studios|Orlando, Florida, United States|28.4749|-81.4665;Red Rocks|Morrison, Colorado, United States|39.6655|-105.2055;' +
    'The Strip|Las Vegas, United States|36.1147|-115.1728;The Bean|Chicago, United States|41.8827|-87.6233;Moai|Easter Island, Chile|-27.1261|-109.2771').split(';').map((row): Place => {
  const [name, where, lat, lon] = row.split('|');
  return { name, where, kind: 'area', lat: +lat, lon: +lon, score: 60 };
});
export const unnamed = (text: string): Place[] => {
  const t = text.trim().toLowerCase(), bare = t.replace(/^the /, '');
  const called = t.length < 3 ? [] : CALLED.filter((p) => { const n = p.name.toLowerCase(); return (n.startsWith(t) && t.length > n.length - (n.length > 6 ? 3 : 1)) || (n === `the ${t}` && t.length > 4); });
  return [...called, ...(t.length < 4 ? [] : UNNAMED.filter((p) => p.name.toLowerCase().replace(/^the /, '').startsWith(bare)))];
};
