// The records the Sand to sea page shows, with their sources. Hand-copied for now from the room's status page and the
// greening lab's record (docs/photography-run/rooms/sand-to-sea-status.md, "Records pulled";
// site/src/pages/lab/_sand-to-sea-greening-record.json); a pipeline script will regenerate this file. Every value
// here is a record's, never typed from memory: model output says "modelled".

export interface GreeningStop {
  id: 'dunes' | 'atlas' | 'barcelona' | 'formentor' | 'monterosso';
  /** the stop's name on the rail */
  name: string;
  /** MODIS NDVI, or null where no value has been pulled yet */
  ndvi: number | null;
  lat: number;
  lon: number;
}

/** Greenness from orbit along the route, dunes to Monterosso. */
export const GREENING = {
  product: 'MODIS MOD13Q1 (Terra, 250 m, 16-day NDVI), the composite from April 7, 2025 (A2025097)',
  source: 'ORNL DAAC MODIS/VIIRS fixed-site subsets web service',
  sourceUrl: 'https://modis.ornl.gov/rst/api/v1/',
  licence: 'NASA EOSDIS data, no restrictions on reuse (cite LP DAAC / ORNL DAAC)',
  pulled: 'October 3, 2026; re-checked October 4, 2026',
  stops: [
    { id: 'dunes', name: 'The dunes', ndvi: 0.09, lat: 30.24, lon: -5.6 },
    { id: 'atlas', name: 'The Atlas', ndvi: 0.22, lat: 31.288, lon: -7.383 },
    { id: 'barcelona', name: 'Barcelona', ndvi: null, lat: 41.39, lon: 2.17 },
    { id: 'formentor', name: 'Formentor', ndvi: 0.33, lat: 39.9417, lon: 3.1903 },
    { id: 'monterosso', name: 'Monterosso', ndvi: 0.74, lat: 44.146, lon: 9.654 },
  ] as GreeningStop[],
};

/**
 * The air at Jack's spot on Cap de Formentor at the hour of the stack: 18:52 UTC by the camera's clock read as UTC+1
 * (derived from phone photographs, unconfirmed), so the nearest model hour, 19:00 UTC on 6 April 2025.
 */
export const FORMENTOR_HOUR = {
  source: 'Open-Meteo historical weather API (ERA5 reanalysis): modeled',
  url: 'https://archive-api.open-meteo.com/v1/archive?latitude=39.9592&longitude=3.2093&start_date=2025-04-06&end_date=2025-04-06&hourly=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_direction_10m,wind_gusts_10m&timezone=GMT&temperature_unit=fahrenheit&wind_speed_unit=mph',
  licence: 'CC BY 4.0 (Open-Meteo); ERA5 contains modified Copernicus Climate Change Service information',
  fetched: '2026-10-04',
  gridCell: { lat: 39.965, lon: 3.268, elevationM: 80 },
  utc: '2025-04-06T19:00Z',
  temperatureF: 63.5,
  humidity: 66,
  windMph: 18.9,
  windFromDeg: 283,
  gustMph: 25.7,
};

/** The places phone GPS gives (status page): the camp the star trail was made over. */
export const CAMP = { lat: 30.37, lon: -5.77, night: 'April 3, 2025', source: "Jack's phone photographs' GPS (one night at the camp)" };
