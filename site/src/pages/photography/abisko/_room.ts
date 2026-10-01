// The Abisko room (brief: docs/photography-run/rooms/abisko.md, approved by Jack on September 30,
// 2026). Data only: the photos by id, the rows, the grounds and the story slots. Night, day, night:
// the night sections are dark (the live ambient), the day section light (the day ground); the room
// interpolates between them (components/room/ground.ts).
import type { Basemap, RoomConfig } from '../../../components/room/room';
import basemap from './_basemap.json';
import clips from './_media/clips.json';

export const PHOTO = {
  tree: 'abisko-20250324-012', // IMG_1384, opener: aurora over the lone tree
  dig: 'abisko-20250320-003', // IMG_1285, headlamps in the snow, wide
  headlamps: 'abisko-20250320-002', // IMG_1284, same minute
  red: 'abisko-20250320-001', // IMG_1283, the red light
  snowmobiles: 'abisko-20250324-013', // IMG_1386, snowmobiles under the aurora; Story A
  figure: 'abisko-20250321-002', // flicks, figure on the ice
  lying: 'abisko-20250321-003', // flicks-2, lying on the ice
  hole: 'abisko-20250321-001', // IMG_1294, the guide's head in the hole
  panorama: 'abisko-20250321-004', // flicks-3, the panorama at the hole; Story B
  char: 'abisko-20250321-005', // DSC_2014, the Arctic char
  crack: 'abisko-20250322-004', // flicks-5, the ice crack
  cabinWide: 'abisko-20250322-003', // flicks-4, the cabin on the ice
  cabinTele: 'abisko-20250323-001', // DSC_3021, the cabin, tele
  sled: 'abisko-20250322-005', // flicks-6, two on the sled with the Samoyed
  dog1373: 'abisko-20250324-002',
  dog1374: 'abisko-20250324-003',
  dog1377: 'abisko-20250324-006',
  dog1379: 'abisko-20250324-008',
  dog1378: 'abisko-20250324-007',
  dog1380: 'abisko-20250324-009',
  dog1382: 'abisko-20250324-011',
  dog1381: 'abisko-20250324-010',
  running: 'abisko-20250324-005', // IMG_1376
  rolling: 'abisko-20250324-004', // IMG_1375
  eyes: 'abisko-20250324-001', // IMG_1372, the 3:1 strip
  jackDog: 'abisko-20250323-006', // IMG_1319
  snowmobileTall: 'abisko-20250323-004', // IMG_1414
  guide: 'abisko-20250323-005', // flicks-9
  group: 'abisko-20250323-002', // flicks-7
  boat: 'abisko-20250323-003', // flicks-8
  signpost: 'abisko-20250324-014', // IMG_1411
  cabinAurora: 'abisko-20250320-004', // IMG_5384, the room ends on it
} as const;

/** A clip's aspect, from the manifest pipeline/clips.py wrote. */
export function clipAr(id: string): number {
  const c = clips.clips.find((x) => x.id === id);
  if (!c) throw new Error(`no clip ${id} in _media/clips.json`);
  return c.width / c.height;
}

export function abiskoRoom(): RoomConfig {
  return {
    id: 'abisko',
    title: 'Abisko',
    // The Northern Sámi names: Ábeskovvu from the Institute for Language and Folklore (Isof), "Ortnamn på
    // samiska"; Duortnosjávri from Wikidata Q215818's Northern Sámi (se) label. Sources in the colophon.
    titleNote: { text: 'Ábeskovvu', lang: 'se' },
    mapLabels: [{ lon: 18.79, lat: 68.395, parts: [{ text: 'Torneträsk', lang: 'sv' }, { text: 'Duortnosjávri', lang: 'se' }] }],
    trips: ['abisko'],
    ambient: 'palette-live',
    // The nights are dark: the storm stands on a near-black sky with the photographs' green cast, not on
    // the ambient's mid-teal (its clamps, lightness 0.28, are for a ground under photographs by day too).
    night: { maxL: 0.17, maxC: 0.045 },
    basemap: basemap as Basemap,
    map: 'relief',
    relief: 'abisko',
    layout: [
      { id: 'opener', ground: 'dark', items: [{ kind: 'photo', id: PHOTO.tree }] },
      {
        id: 'night-one',
        label: '20 March 2025',
        ground: 'dark',
        items: [
          { kind: 'row', cells: [{ id: PHOTO.dig }, { id: PHOTO.headlamps }, { id: PHOTO.red }] },
          // "Then the sky went green": the open sky after the headlamps, the night's replay at its height.
          { kind: 'slot', name: 'sky-night-one' },
          { kind: 'photo', id: PHOTO.snowmobiles },
          { kind: 'slot', name: 'story-hunt' },
        ],
      },
      {
        id: 'day',
        label: '21–23 March 2025',
        ground: 'light',
        // The whiteout: a screen and two thirds for the cloud bank (_day.ts, _cloud.ts) to rise from under the hunt
        // story, cover the screen and thin away into the day page; none of it is ever behind the story.
        gap: { vh: 170 },
        items: [
          { kind: 'label', text: 'Ice fishing on Torneträsk · Duortnosjávri' },
          { kind: 'row', cells: [{ id: PHOTO.figure }, { id: PHOTO.lying }, { id: PHOTO.hole }] },
          { kind: 'photo', id: PHOTO.panorama },
          { kind: 'slot', name: 'story-lake' },
          { kind: 'row', cells: [{ id: PHOTO.char }, { id: PHOTO.crack }] },
          // The afternoon of 22 March, two wides at one height. The tele view of the cabin was taken on the
          // 23rd (13:02) on the snowmobile outing and stands with the boat there; three wides in one row sat
          // at a third of the dog rows' height.
          { kind: 'label', text: 'The lake by afternoon' },
          { kind: 'row', cells: [{ id: PHOTO.cabinWide }, { id: PHOTO.sled }] },
          { kind: 'label', text: 'The dogs' },
          // The sled team, drawn in ink, runs along its own strip above the dog rows (_team.ts).
          { kind: 'slot', name: 'team' },
          { kind: 'row', cells: [{ id: PHOTO.dog1373 }, { id: PHOTO.dog1374 }, { id: PHOTO.dog1377 }, { id: PHOTO.dog1379 }] },
          { kind: 'row', cells: [{ id: PHOTO.dog1378 }, { id: PHOTO.dog1380 }, { id: PHOTO.dog1382 }] },
          { kind: 'row', cells: [{ id: PHOTO.dog1381 }, { id: PHOTO.running }, { id: PHOTO.rolling }] },
          { kind: 'photo', id: PHOTO.eyes },
          {
            kind: 'row',
            cells: [{ id: PHOTO.jackDog }, { slot: 'clip-sled-1', ar: clipAr('abisko-sled-1') }, { slot: 'clip-sled-2', ar: clipAr('abisko-sled-2') }],
          },
          { kind: 'label', text: 'Snowmobiles' },
          // Two talls either side of the guide, at the dog rows' height; then the boat and the cabin from far
          // off, both from the outing's stops (12:51 and 13:02 on 23 March). The brief's last row (the boat
          // beside IMG_1319) would leave the boat alone, IMG_1319 being in the dog row above.
          { kind: 'row', cells: [{ id: PHOTO.snowmobileTall }, { id: PHOTO.guide }, { id: PHOTO.group }] },
          { kind: 'row', cells: [{ id: PHOTO.boat }, { id: PHOTO.cabinTele }] },
        ],
      },
      {
        id: 'night-two',
        label: 'The lights',
        ground: 'dark',
        // The dusk before it is the night's open sky: the white page darkens through the colours of that
        // evening's twilight (the sun's real altitude, drawn by _night.ts) to night, over the skyline at
        // the gap's foot, in about two thirds of a screen.
        gap: { vh: 66, slot: 'sky-night-two' },
        items: [
          // The ending: the signpost with the phone clip under it, and the cabin, tall, last.
          {
            kind: 'row',
            maxVh: 80,
            cells: [{ id: PHOTO.signpost, under: { slot: 'clip-lights', ar: clipAr('abisko-lights') } }, { id: PHOTO.cabinAurora }],
          },
        ],
      },
      { id: 'colophon', ground: 'dark', items: [{ kind: 'slot', name: 'colophon' }] },
    ],
  };
}
