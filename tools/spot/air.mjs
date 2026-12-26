// THE GROUND FROM ABOVE, for map.mjs --air: countries' own aerial pictures that are open to everybody, and Sentinel's satellite picture for the rest of the Earth (10 metres a dot, for a map of
// a few kilometres). A photo from open country shows what no map draws: a bend of a track, a lone tree, a hut, the edge of a scree, a sand bar. Only the map's corners go out.
const wms = (base, layer) => (box, px) => `${base}${base.includes('?') ? '&' : '?'}SERVICE=WMS&REQUEST=GetMap&VERSION=1.3.0&LAYERS=${layer}&STYLES=&CRS=EPSG:3857&BBOX=${box}&WIDTH=${px}&HEIGHT=${px}&FORMAT=image/jpeg`;
const arc = (base) => (box, px) => `${base}?bbox=${box}&bboxSR=3857&imageSR=3857&size=${px},${px}&format=jpg&f=image`;
/** where each lies, roughly [south, west, north, east], and whose picture it is; two that meet at a border are both asked */
const OPEN = [
  [[41.3, -5.3, 51.2, 9.6], '© IGN, BD ORTHO (Licence Ouverte 2.0)', wms('https://data.geopf.fr/wms-r/wms', 'ORTHOIMAGERY.ORTHOPHOTOS')],
  [[-21.5, 55.1, -20.8, 55.9], '© IGN, BD ORTHO (Licence Ouverte 2.0)', wms('https://data.geopf.fr/wms-r/wms', 'ORTHOIMAGERY.ORTHOPHOTOS')],
  [[45.8, 5.9, 47.9, 10.6], '© swisstopo, SWISSIMAGE', wms('https://wms.geo.admin.ch/', 'ch.swisstopo.swissimage')],
  [[35.9, -9.4, 43.9, 4.4], '© IGN España, PNOA (CC BY 4.0)', wms('https://www.ign.es/wms-inspire/pnoa-ma', 'OI.OrthoimageCoverage')],
  [[27.5, -18.3, 29.5, -13.3], '© IGN España, PNOA (CC BY 4.0)', wms('https://www.ign.es/wms-inspire/pnoa-ma', 'OI.OrthoimageCoverage')],
  [[36.9, -9.6, 42.2, -6.1], '© DGT Portugal (CC BY 4.0)', wms('https://ortos.dgterritorio.gov.pt/wms/ortosat2023', 'ortoSat2023-CorVerdadeira')],
  [[50.7, 3.3, 53.6, 7.3], 'Beeldmateriaal Nederland (CC BY 4.0)', wms('https://service.pdok.nl/hwh/luchtfotorgb/wms/v1_0', 'Actueel_orthoHR')],
  [[48.5, 12.0, 51.1, 18.9], '© ČÚZK, Ortofoto ČR (CC BY 4.0)', wms('https://ags.cuzk.gov.cz/arcgis1/services/ORTOFOTO/MapServer/WMSServer', '0')],
  [[24.4, -125, 49.4, -66.9], 'USDA NAIP, USGS (public domain)', arc('https://imagery.nationalmap.gov/arcgis/rest/services/USGSNAIPPlus/ImageServer/exportImage')],
  [[-37.6, 140.9, -28.1, 153.7], '© Spatial Services NSW (CC BY 4.0)', arc('https://maps.six.nsw.gov.au/arcgis/rest/services/public/NSW_Imagery/MapServer/export')],
];
const SPACE = ['Sentinel-2 cloudless by EOX (Copernicus data 2016, CC BY 4.0)', wms('https://tiles.maps.eox.at/wms', 's2cloudless_3857')];

/** Pictures of a square seen from above: `lat`, `lon` its middle, `km` from there to the edge. Those that hold something, the poorest first, as { bytes, credit, fine }. */
export async function overhead({ lat, lon, km, px = 1500, get }) {
  const R = 6378137, x = (R * lon * Math.PI) / 180, y = R * Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360)), h = (km * 1000) / Math.cos((lat * Math.PI) / 180) * (40075016.686 / (2 * Math.PI * R)), box = [x - h, y - h, x + h, y + h].map((v) => v.toFixed(1)).join(',');
  const ask = async (credit, url, fine) => {
    try { const r = await get(url(box, px)); if (!r || !/^image/.test(r.headers.get('content-type') ?? '')) return null; const bytes = new Uint8Array(await r.arrayBuffer()); return bytes.length > px * 20 ? { bytes, credit, fine } : null; } // (an empty picture packs into nearly nothing)
    catch { return null; }
  };
  const fine = (await Promise.all(OPEN.filter(([[s, w, n, e]]) => lat > s && lat < n && lon > w && lon < e).map(([, credit, url]) => ask(credit, url, true)))).filter(Boolean).sort((a, b) => a.bytes.length - b.bytes.length);
  if (fine.length) return fine.slice(-1);
  const far = km >= 0.8 ? await ask(...SPACE, false) : null; return far ? [far] : [];
}
