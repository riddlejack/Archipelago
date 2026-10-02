// The Abisko room (brief: docs/photography-run/rooms/abisko.md, approved by Jack on September 30,
// 2026; restructured after his review of October 1). Data only: the photos by id, the rows, the grounds and
// the story slots. The opener; the aurora section, all the night material together, opening on a full
// screen of sky (the title, then the four-night scrubber); the cloud passage into the day; the day; and back
// under the sky for the ending, the storm night replaying by itself. The night sections are dark (the live ambient), the day section light (the day
// ground); the room interpolates between them (components/room/ground.ts).
import type { Basemap, RoomConfig } from '../../../components/room/room';
import basemap from './_basemap.json';
import clips from './_media/clips.json';
import { GAP_VH } from './_arrival';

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
  cabinAurora: 'abisko-20250320-004', // IMG_5384, the cabin under the aurora
  woman: 'abisko-20250324-016', // abisko_woman_under_aurora.jpg, under the aurora in a blue coat
  headOn: 'abisko-20250324-015', // abisko_dogs_running_headon.jpg, four dogs running in harness
  darkEyes: 'abisko-20250324-017', // abisko_dark_dog_eyes_strip.jpg, the second 3:1 eyes strip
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
    captionClears: true,
    basemap: basemap as Basemap,
    map: 'relief',
    relief: 'abisko',
    layout: [
      { id: 'opener', ground: 'dark', items: [{ kind: 'photo', id: PHOTO.tree }] },
      {
        // All the night material together, with no dates: nobody knows which night each aurora frame is from.
        id: 'lights',
        label: 'The lights',
        ground: 'dark',
        items: [
          // The sky first, full screen: the title, then the four-night scrubber (_SkyBand.astro).
          { kind: 'slot', name: 'sky-lights' },
          // Three talls at one height, edge to edge: the signpost, the cabin, the woman under the aurora.
          { kind: 'row', cells: [{ id: PHOTO.signpost }, { id: PHOTO.cabinAurora }, { id: PHOTO.woman }] },
          { kind: 'photo', id: PHOTO.snowmobiles },
          // The hunt: the headlamp frames (the process, 20 March, 20:34 to 20:35), with the northern-lights
          // clip as the row's fourth cell, then the story.
          { kind: 'row', cells: [{ id: PHOTO.dig }, { id: PHOTO.headlamps }, { id: PHOTO.red }, { slot: 'clip-lights', ar: clipAr('abisko-lights') }] },
          { kind: 'slot', name: 'story-hunt' },
        ],
      },
      {
        id: 'day',
        label: '21–23 March 2025',
        ground: 'light',
        // The whiteout: the cloud bank (_day.ts, _cloud.ts) rises from under the hunt story, covers the
        // screen and thins away to clean white; none of it is ever behind the story. Then the day switches
        // on (snow, frost, live ice) with the ice's title, "Click the ice", in the gap's last stretch (the
        // slot, _Abisko.astro); then the gap's foot: the day's label and the first row (_arrival.ts).
        gap: { vh: GAP_VH, slot: 'ice-call' },
        items: [
          { kind: 'label', text: 'Ice fishing on Torneträsk · Duortnosjávri' },
          { kind: 'row', cells: [{ id: PHOTO.figure }, { id: PHOTO.lying }, { id: PHOTO.hole }] },
          { kind: 'photo', id: PHOTO.panorama },
          { kind: 'slot', name: 'story-lake' },
          { kind: 'row', cells: [{ id: PHOTO.char }, { id: PHOTO.crack }] },
          // The afternoon of 22 March, two wides at one height. The tele view of the cabin was taken on the
          // 23rd (13:02) on the snowmobile outing and stands with the boat there.
          { kind: 'label', text: 'The lake by afternoon' },
          { kind: 'row', cells: [{ id: PHOTO.cabinWide }, { id: PHOTO.sled }] },
          { kind: 'label', text: 'The dogs' },
          // The sled team, drawn in ink, runs along its own strip above the dog rows (_team.ts).
          { kind: 'slot', name: 'team' },
          // The team head-on leads, beside the team running: two wides at half the column each.
          { kind: 'row', cells: [{ id: PHOTO.headOn }, { id: PHOTO.running }] },
          // The white dog's eyes at the full width of the column, between the running pair and the portraits
          // (Jack, October 1).
          { kind: 'photo', id: PHOTO.eyes },
          { kind: 'row', cells: [{ id: PHOTO.dog1373 }, { id: PHOTO.dog1374 }, { id: PHOTO.dog1377 }, { id: PHOTO.dog1379 }] },
          { kind: 'row', cells: [{ id: PHOTO.dog1378 }, { id: PHOTO.dog1380 }, { id: PHOTO.dog1382 }] },
          { kind: 'row', cells: [{ id: PHOTO.dog1381 }, { id: PHOTO.rolling }] },
          // The dark dog's pale eyes at the full width of the column, under the last portraits. The export is
          // 1987 px wide, upscaled at this width on a large 2x screen; a larger export from Jack is a swap of
          // PHOTO.darkEyes's id above (or of the file behind it in the pipeline), nothing else.
          { kind: 'photo', id: PHOTO.darkEyes },
          {
            kind: 'row',
            cells: [{ id: PHOTO.jackDog }, { slot: 'clip-sled-1', ar: clipAr('abisko-sled-1') }, { slot: 'clip-sled-2', ar: clipAr('abisko-sled-2') }],
          },
          { kind: 'label', text: 'Snowmobiles' },
          { kind: 'row', cells: [{ id: PHOTO.snowmobileTall }, { id: PHOTO.guide }, { id: PHOTO.group }] },
          { kind: 'row', cells: [{ id: PHOTO.boat }, { id: PHOTO.cabinTele }] },
        ],
      },
      {
        // Back under the sky: the white page darkens through the computed dusk (the gap, _night.ts), then
        // one last full screen of sky, the storm night of 21 March replaying on a slow loop. No photographs.
        id: 'ending',
        ground: 'dark',
        gap: { vh: 150 },
        items: [{ kind: 'slot', name: 'sky-ending' }],
      },
      { id: 'colophon', ground: 'dark', items: [{ kind: 'slot', name: 'colophon' }] },
    ],
  };
}
