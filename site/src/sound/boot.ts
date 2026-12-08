// Whether this page has sound at all, and the lazy door to it. Sound is on by default (Jack, October 30, 2026: sound should not wait on a change to the URL; the map: docs/photography-run/SOUND-MAP-2026-10-29.md). ?sound=off takes the module away for the
// visit (the lab's switch), kept in sessionStorage as the photography switches are (PhotoSwitches.astro), so the
// islands page and the rooms agree; ?sound=on brings it back. With it off nothing below loads: the rooms and the
// islands pay one small module (this one and cue.ts). A visitor turns the sound itself off with the speaker
// (index.ts), also for the visit.

const KEY = 'photo-sound';

/** The switch: on unless ?sound=off, or this visit said off last. */
export function soundSwitch(): boolean {
  const v = new URLSearchParams(location.search).get('sound');
  try {
    if (v === 'on' || v === 'off') sessionStorage.setItem(KEY, v);
    return (v ?? sessionStorage.getItem(KEY)) !== 'off';
  } catch {
    return v !== 'off';
  }
}

/** The page's scene by name: a room's id (its RoomConfig id), or 'islands'. */
const SCENES: Record<string, () => Promise<{ default: import('./index').SceneMaker }>> = {
  abisko: () => import('./scenes/abisko'),
  australia: () => import('./scenes/australia'),
  'high-places': () => import('./scenes/elevation'),
  'holy-cities': () => import('./scenes/holy-cities'),
  islands: () => import('./scenes/islands'),
  'sand-to-sea': () => import('./scenes/arrakis'),
  wyoming: () => import('./scenes/wyoming-room'),
};

/** Load the speaker control and the page's scene, if the switch is on and the page has one. Returns the controller
 *  (the islands page tells it which island is awake), or null. */
export async function bootSound(page: string): Promise<import('./index').SoundController | null> {
  if (!soundSwitch() || !SCENES[page]) return null;
  const [{ startSound }, scene] = await Promise.all([import('./index'), SCENES[page]()]);
  return startSound(page, scene.default);
}
