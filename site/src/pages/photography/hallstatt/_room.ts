// The Hallstatt room (brief: docs/photography-run/rooms/hallstatt.md, approved by Jack
// on September 30, 2026). Data only: the photos by id, their order, the pairs, the
// story slots. The basin relief is the room's one map, in the sidebar.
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
  cliff: 'hallstatt-feb-20250225-009', // DSC_9137, Jack's edit, November 27; beside 11
  slope: 'hallstatt-feb-20250225-003', // 9
  restaurant: 'hallstatt-feb-20250225-004', // 10
  basin: 'hallstatt-feb-20250225-005', // 11
  group: 'hallstatt-feb-20250225-006', // 12
  route: 'hallstatt-apr-20250427-002', // 13, opens Story B
  night: 'hallstatt-apr-20250427-001', // 14, last photograph, sky behind
} as const;

/** The staircase clips are portrait iPhone video, 720 x 1280. */
export const CLIP_AR = 720 / 1280;

export function hallstattRoom(): RoomConfig {
  return {
    id: 'hallstatt',
    title: 'Hallstatt',
    trips: ['hallstatt-feb', 'hallstatt-apr'],
    ambient: 'palette-live',
    basemap: basemap as Basemap,
    map: 'relief',
    relief: 'hallstatt',
    layout: [
      { id: 'lake', items: [{ kind: 'photo', id: PHOTO.stack }, { kind: 'slot', name: 'story-lake' }] },
      {
        id: 'february',
        trip: 'hallstatt-feb',
        // Grouped by tone, warm first, then the lake's blues (Jack, September 30): the room
        // warms to orange, then darkens to blue before the night.
        items: [
          { kind: 'row', cells: [{ id: PHOTO.cliff }, { id: PHOTO.restaurant }, { id: PHOTO.slope }] },
          { kind: 'row', cells: [{ id: PHOTO.houses }, { id: PHOTO.jack }] },
          { kind: 'row', cells: [{ id: PHOTO.shoreline }, { id: PHOTO.basin }] },
          { kind: 'row', cells: [{ id: PHOTO.dusk }, { id: PHOTO.boat }] },
          { kind: 'row', cells: [{ id: PHOTO.classic }, { id: PHOTO.group }] },
        ],
      },
      {
        id: 'april',
        trip: 'hallstatt-apr',
        // The night frame first, so the visitor sees why the climb mattered; then the climb.
        items: [
          { kind: 'photo', id: PHOTO.night, size: 'sky' },
          { kind: 'slot', name: 'night-ledger' },
          { kind: 'slot', name: 'story-climb' },
          {
            kind: 'row',
            cells: [{ id: PHOTO.route }, { slot: 'stairs-up', ar: CLIP_AR }, { slot: 'stairs-down', ar: CLIP_AR }],
          },
        ],
      },
      { id: 'colophon', items: [{ kind: 'slot', name: 'colophon' }] },
    ],
  };
}
