// Generic IslandDef loader for real-terrain slabs created by starter/make_island.py.
// Plugs directly into mountIsland() on the Archipelago WebGPU/WebGL2 engine with
// physically accurate sun position, cut-slab skirts, and optional shallow water.
import type { HeightsMeta, IslandDef } from './types';

export interface CustomIslandMeta {
  id: string;
  title: string;
  subtitle: string;
  utc: string;
  centre: { lat: number; lon: number };
  up_bearing_deg: number;
  elevation_range_m: [number, number];
  has_water: boolean;
  weather?: {
    source: string;
    utc: string;
    temperature_c: number | null;
    cloud_cover_pct: number | null;
    wind_speed_kmh: number | null;
    wind_direction_deg: number | null;
    precipitation_mm: number | null;
  } | null;
  heights_bin: string;
  heights_json: string;
}

export async function loadCustomIsland(
  slug: string,
  baseUrl = '',
): Promise<{ def: IslandDef; meta: CustomIslandMeta }> {
  const root = baseUrl.replace(/\/$/, '');
  const infoRes = await fetch(`${root}/_islands/custom/${slug}/island.json`);
  if (!infoRes.ok) {
    throw new Error(`Could not load island metadata for "${slug}" (${infoRes.status})`);
  }
  const meta = (await infoRes.json()) as CustomIslandMeta;
  const hRes = await fetch(`${root}${meta.heights_json}`);
  if (!hRes.ok) {
    throw new Error(`Could not load heightfield metadata for "${slug}" (${hRes.status})`);
  }
  const heightsMeta = (await hRes.json()) as HeightsMeta;

  const span = Math.max(10, heightsMeta.max_m - heightsMeta.min_m);
  const datum = meta.has_water ? 0 : heightsMeta.min_m;
  const baseDepth = Math.max(heightsMeta.size_m[0] * 0.06, span * 0.14);

  const def: IslandDef = {
    id: meta.id,
    heights: {
      bin: `${root}${meta.heights_bin}`,
      meta: heightsMeta,
    },
    datum,
    sun: {
      utc: meta.utc,
      intensity: 2.8,
    },
    light: {
      exposure: 1.0,
      tone: 'aces',
      sky: {
        zenith: '#4c79b8',
        horizon: '#d8e3ee',
        ground: '#3a3733',
        intensity: 1.0,
        glow: 0.7,
      },
    },
    camera: {
      azimuth: -34,
      elevation: 26,
      zoom: 0.96,
      driftPeriod: 180,
    },
    slab: {
      baseDepth,
    },
    ...(meta.has_water
      ? {
          water: {
            level: 0,
            grid: 192,
            open: ['north', 'east', 'south', 'west'],
            clarity: 12,
            deepColor: '#0e2c3f',
            shallowColor: '#2d7a78',
          },
        }
      : {}),
  };

  return { def, meta };
}
