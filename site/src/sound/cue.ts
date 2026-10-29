// The one line a room's own code needs to make a sound: cue('ice', { x, strength }) where the thing happens (a crack
// made, a scrubber dragged). It costs nothing when sound is off or not yet loaded: the call goes nowhere. The sound
// module (index.ts), once the visitor turns sound on, takes the cues and hands them to the page's scene.
//
// Call it only from the visitor's own input (a DOM listener), never from the ghost pointer's demonstration or the
// page's own clock: the cue is the visitor's, and the scene trusts that.

export type CueDetail = Record<string, number | string | boolean | undefined>;
type Handler = (name: string, detail: CueDetail) => void;
let handler: Handler | null = null;

export function cue(name: string, detail: CueDetail = {}): void {
  handler?.(name, detail);
}

/** The sound module's side; null lets go. */
export function onCue(h: Handler | null): void {
  handler = h;
}
