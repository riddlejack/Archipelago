// The Hallstatt room (brief: docs/photography-run/rooms/hallstatt.md, approved by Jack
// on September 30, 2026). Data only: the photos by id, their order, the pairs, the
// story slots, and the two atmosphere variants Jack will choose between.
import type { Basemap, RoomConfig } from '../../../components/room/room';
import basemap from './_basemap.json';

export const PHOTO = {
  stack: 'hallstatt-apr-20250428-001', // 1, the lake stack, opening photograph
  setup: 'hallstatt-apr-20250428-002', // IMG_1917, inside Story A only
  houses: 'hallstatt-feb-20250224-002', // 2
  shoreline: 'hallstatt-feb-20250224-003', // 3
  boat: 'hallstatt-feb-20250224-004', // 4
  dusk: 'hallstatt-feb-20250224-005', // 5
  classic: 'hallstatt-feb-20250224-001', // 6, pair with 1
  jack: 'hallstatt-feb-20250225-001', // 7, small
  cliff: 'hallstatt-feb-20250225-002', // 8, beside 11
  slope: 'hallstatt-feb-20250225-003', // 9
  restaurant: 'hallstatt-feb-20250225-004', // 10
  basin: 'hallstatt-feb-20250225-005', // 11
  group: 'hallstatt-feb-20250225-006', // 12
  route: 'hallstatt-apr-20250427-002', // 13, opens Story B
  night: 'hallstatt-apr-20250427-001', // 14, last photograph, sky behind
} as const;

/** The staircase clips are portrait iPhone video, 720 x 1280. */
export const CLIP_AR = 720 / 1280;

export type Variant = 'relief' | 'palette';

export const VARIANTS: Record<Variant, { label: string; href: string }> = {
  relief: { label: 'Relief map', href: '/photography/hallstatt/' },
  palette: { label: 'Palette only', href: '/photography/hallstatt/palette/' },
};

export function hallstattRoom(variant: Variant): RoomConfig {
  return {
    id: 'hallstatt',
    title: 'Hallstatt',
    trips: ['hallstatt-feb', 'hallstatt-apr'],
    ambient: 'palette-live',
    basemap: basemap as Basemap,
    map: variant === 'relief' ? 'relief' : 'none',
    relief: 'hallstatt',
    variants: (Object.keys(VARIANTS) as Variant[]).map((v) => ({ ...VARIANTS[v], current: v === variant })),
    layout: [
      { id: 'lake', items: [{ kind: 'photo', id: PHOTO.stack }, { kind: 'slot', name: 'story-lake' }] },
      {
        id: 'february',
        trip: 'hallstatt-feb',
        items: [
          { kind: 'row', cells: [{ id: PHOTO.houses }, { id: PHOTO.boat }, { id: PHOTO.cliff }] },
          { kind: 'row', cells: [{ id: PHOTO.dusk }, { id: PHOTO.classic }] },
          { kind: 'row', cells: [{ id: PHOTO.shoreline }, { id: PHOTO.basin }] },
          { kind: 'row', cells: [{ id: PHOTO.slope }, { id: PHOTO.restaurant }, { id: PHOTO.group }, { id: PHOTO.jack, small: true }] },
        ],
      },
      {
        id: 'april',
        trip: 'hallstatt-apr',
        items: [
          {
            kind: 'row',
            cells: [{ id: PHOTO.route }, { slot: 'stairs-up', ar: CLIP_AR }, { slot: 'stairs-down', ar: CLIP_AR }],
          },
          { kind: 'slot', name: 'story-climb' },
          { kind: 'photo', id: PHOTO.night, size: 'sky' },
          { kind: 'slot', name: 'night-ledger' },
        ],
      },
    ],
  };
}
