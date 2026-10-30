// Whether this page has sound at all, and the lazy door to it. While sound is a prototype it is behind ?sound=on
// (Jack's picks first; docs/photography-run/SOUND-MAP-2026-10-29.md), kept for the visit in sessionStorage as the
// photography switches are (PhotoSwitches.astro), so the islands page and the rooms agree; ?sound=off forgets it.
// With the switch off nothing below loads: the rooms and the islands pay one small module (this one and cue.ts).

const KEY = 'photo-sound';

/** The prototype's switch: ?sound=on|off, else what this visit said last. */
export function soundSwitch(): boolean {
  const v = new URLSearchParams(location.search).get('sound');
  try {
    if (v === 'on' || v === 'off') sessionStorage.setItem(KEY, v);
    return (v ?? sessionStorage.getItem(KEY)) === 'on';
  } catch {
    return v === 'on';
  }
}

/** The page's scene by name: a room's id (its RoomConfig id), or 'islands'. */
const SCENES: Record<string, () => Promise<{ default: import('./index').SceneMaker }>> = {
  abisko: () => import('./scenes/abisko'),
  'high-places': () => import('./scenes/elevation'),
  'holy-cities': () => import('./scenes/holy-cities'),
  islands: () => import('./scenes/islands'),
};

/** Load the speaker control and the page's scene, if the switch is on and the page has one. Returns the controller
 *  (the islands page tells it which island is awake), or null. */
export async function bootSound(page: string): Promise<import('./index').SoundController | null> {
  if (!soundSwitch() || !SCENES[page]) return null;
  const [{ startSound }, scene] = await Promise.all([import('./index'), SCENES[page]()]);
  return startSound(page, scene.default);
}
