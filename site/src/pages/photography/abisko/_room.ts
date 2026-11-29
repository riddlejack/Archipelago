// The Abisko room (brief: docs/photography-run/rooms/abisko.md, approved by Jack on September 30,
// 2026; restructured after his review of October 1). Data only: the photos by id, the rows, the grounds and
// the story slots. The opener; the aurora section, all the night material together, its photographs first and
// then a full screen of sky (the title, then the four-night scrubber; November 24, 2026); the cloud passage
// into the day; the day; and back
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
  snowmobiles: 'abisko-20250324-013', // IMG_1386, snowmobiles under the aurora; Story A
  // The day's re-edits of 2 October 2026 (the _v2 files in ~/Pictures/Lightroom Exports/abisko/): new files, so
  // new ids; the earlier versions' ids are bound in content/photography/absent-ids.json and are not shown.
  figure: 'abisko-20250321-007', // abisko_figure_on_frozen_lake_v2, 16:9
  lying: 'abisko-20250321-008', // abisko_lying_on_ice_by_hole_v2, 16:9
  hole: 'abisko-20250321-006', // abisko_guide_head_in_ice_hole_v2, the phone frame of 10:28:01, 3:4
  panorama: 'abisko-20250321-009', // abisko_fishing_hole_wide_1_before_v2, the wide frame at the hole; Story B
  after: 'abisko-20250321-010', // abisko_fishing_hole_wide_2_after_v2, the same scene and crop a moment later
  char: 'abisko-20250321-011', // abisko_arctic_char_v2, 16:9
  crack: 'abisko-20250322-007', // abisko_ice_crack_v2, the ice crack (the ice's colours are sampled from it: _ice/paint.ts)
  cabinWide: 'abisko-20250322-006', // abisko_cabin_on_frozen_lake_v2, 16:9
  cabinTele: 'abisko-20250323-010', // abisko_cabin_on_ice_from_afar_v2, the cabin, tele
  sled: 'abisko-20250322-009', // DSC_2441, Jack's edit, November 27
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
  eyes: 'abisko-20250324-018', // abisko_white_dog_eyes_strip_v2 (the re-edit of IMG_1372), the 3:1 strip
  jackDog: 'abisko-20250323-006', // IMG_1319
  snowmobileTall: 'abisko-20250323-009', // abisko_snowmobiles_below_mountainside_v2, 4:5
  guide: 'abisko-20250323-011', // abisko_guide_on_snowmobile_v2
  group: 'abisko-20250323-012', // DSC_2907, Jack's edit, November 27; the 4:5 crop that keeps the mountains
  boat: 'abisko-20250323-013', // DSC_2945, Jack's edit, November 27
  signpost: 'abisko-20250324-014', // IMG_1411
  cabinAurora: 'abisko-20250320-004', // IMG_5384, the cabin under the aurora
  woman: 'abisko-20250324-016', // abisko_woman_under_aurora.jpg, under the aurora in a blue coat
  headOn: 'abisko-20250324-015', // abisko_dogs_running_headon.jpg, four dogs running in harness
  darkEyes: 'abisko-20250324-019', // abisko_dark_dog_eyes_strip_v2.jpg, the second 3:1 eyes strip (6000 px wide)
} as const;

/** The chapter card (components/room/ChapterRail.astro): the room's four parts, by night, by day and by night again.
 *  - The lights: from the section's top, its aurora photographs; the sky band (its title, then the scrubber) follows them.
 *  - The lake: from the top of the cloud gap, so the passage into the day is the lake's; a click lands 1.3 screens
 *    below it (a = 2.3 in _arrival.ts terms): past the day's beat, with the ice's title in its place in the page, 38 vh
 *    above the gap's foot (_arrival.ts CALL_BOTTOM_VH; on the screen until a = 2.38), and the day's labels and first
 *    row under it.
 *  - The dogs: from their label (the sled team's strip follows it); a click lands with the label 0.15 of a screen
 *    down, the ice's title long gone above it.
 *  - The storm: the ending, from its section's top: the storm night replaying over the whole screen. */
export const CHAPTERS = [
  { id: 'lights', label: 'The lights', anchor: '#lights' },
  { id: 'lake', label: 'The lake', anchor: '.ground-gap:has(+ #day)', offset: 1.3 },
  { id: 'dogs', label: 'The dogs', anchor: '#day > .visit__label--sub:has(+ [data-team])', offset: -0.15 },
  { id: 'storm', label: 'The storm', anchor: '#ending' },
];

/** A clip's aspect, from the manifest pipeline/clips.py wrote. */
export function clipAr(id: string): number {
  const c = clips.clips.find((x) => x.id === id);
  if (!c) throw new Error(`no clip ${id} in _media/clips.json`);
  return c.width / c.height;
}

export function abiskoRoom(): RoomConfig {
  return {
    id: 'abisko',
    title: 'Aurora', // the room's name (Jack, November 29); the place is Abisko
    // The Northern Sámi names: Ábeskovvu from the Institute for Language and Folklore (Isof), "Ortnamn på
    // samiska"; Duortnosjávri from Wikidata Q215818's Northern Sámi (se) label. Sources in the colophon.
    titleNote: { place: 'Abisko', text: 'Ábeskovvu', lang: 'se' },
    mapLabels: [{ lon: 18.79, lat: 68.395, parts: [{ text: 'Torneträsk', lang: 'sv' }, { text: 'Duortnosjávri', lang: 'se' }] }],
    trips: ['abisko'],
    ambient: 'palette-live',
    // The nights are dark: the storm stands on a near-black sky with the photographs' green cast, not on
    // the ambient's mid-teal (its clamps, lightness 0.28, are for a ground under photographs by day too).
    night: { maxL: 0.17, maxC: 0.045 },
    captionClears: true,
    // and the map shows no place then either: at the day's beat the dot sat on the last night photograph's
    mapDotClears: true,
    // and it names only a photograph with a quarter of its picture on screen (as High places and Holy Cities):
    // taken at 4% of the window and held while any sliver showed, it named the opener at 0 to 14%, the cabin
    // under the aurora at 5% and the fishing hole at 19% (preflight, October 16)
    captionMinShare: 0.25,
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
          // Three talls at one height, edge to edge: the signpost, the cabin, the woman under the aurora.
          { kind: 'row', cells: [{ id: PHOTO.signpost }, { id: PHOTO.cabinAurora }, { id: PHOTO.woman }] },
          { kind: 'photo', id: PHOTO.snowmobiles },
          // The hunt: the headlamp frames (the process, 20 March, 20:34 to 20:35), with the northern-lights
          // clip as the row's third cell (the red light, IMG_1283, went with Jack's cut mark of November 9, applied
          // November 27), then the story.
          { kind: 'row', cells: [{ id: PHOTO.dig }, { id: PHOTO.headlamps }, { slot: 'clip-lights', ar: clipAr('abisko-lights') }] },
          { kind: 'slot', name: 'story-hunt' },
          // Then the sky, full screen: the title, then the four-night scrubber (_SkyBand.astro). Below the
          // photographs, so the room scrolls from the cover down through them to the magnetometer (Jack, November
          // 24, 2026, Slate photo-film #363: "move all those Aurora photos so you scroll down past them into the
          // magnetometer"); the cloud bank rises from under it.
          { kind: 'slot', name: 'sky-lights' },
        ],
      },
      {
        id: 'day',
        label: 'March 21–23, 2025',
        ground: 'light',
        // The whiteout: the cloud bank (_day.ts, _cloud.ts) rises from under the lights' sky band, covers the
        // screen and thins away to clean white; none of it is ever behind the story. Then the day switches
        // on (snow, frost, live ice) with the ice's title, "Click the ice", in the gap's last stretch (the
        // slot, _Abisko.astro); then the gap's foot: the day's label and the first row (_arrival.ts).
        gap: { vh: GAP_VH, slot: 'ice-call' },
        items: [
          { kind: 'label', text: 'Ice fishing on Torneträsk · Duortnosjávri' },
          // The phone frame looking down the hole (3:4) leads, then the two wide frames on the lake (16:9): in
          // the order they were taken (10:28, 10:37, 10:55), at one height, edge to edge.
          { kind: 'row', cells: [{ id: PHOTO.hole }, { id: PHOTO.figure }, { id: PHOTO.lying }] },
          // A pair, before and after: the wide frame at the hole at the full width of the column, and the
          // same scene in the same crop a moment later directly beneath it, 12 px apart (Jack, October 2).
          { kind: 'photo', id: PHOTO.panorama },
          { kind: 'photo', id: PHOTO.after },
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
          // The dark dog's pale eyes at the full width of the column, under the last portraits (the 6000 px
          // export of October 2; its 3200 px rendition is the one a 2000 px window at 2x takes).
          { kind: 'photo', id: PHOTO.darkEyes },
          {
            kind: 'row',
            cells: [{ id: PHOTO.jackDog }, { slot: 'clip-sled-1', ar: clipAr('abisko-sled-1') }, { slot: 'clip-sled-2', ar: clipAr('abisko-sled-2') }],
          },
          { kind: 'label', text: 'Snowmobiles' },
          // Two 4:5 talls either side of the guide (3:2), at one height.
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
