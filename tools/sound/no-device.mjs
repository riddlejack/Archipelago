// The sound checks' headless AudioContexts rendered to no device (November 6, 2026). From 02:50 that night, with a dozen
// headless Chromes each holding an output stream, coreaudiod sat at 200% CPU and new contexts never left 'suspended'
// (resume() pending for minutes), so every check hung in its capture. The checks tap the mix's end themselves
// (a ScriptProcessor), so they never need the device: a context made with `sinkId: { type: 'none' }` (Chrome 110+)
// renders on the browser's own clock, at real time, without CoreAudio. The autoplay rule is the browser's either way.
// Each check adds NO_DEVICE to its page's init script. SOUND_DEVICE=1 keeps the device (to hear a check's Chrome).
export const NO_DEVICE = process.env.SOUND_DEVICE ? '' : `(() => { const A = window.AudioContext;
  if (!A || !('setSinkId' in A.prototype)) return;
  window.AudioContext = class AudioContext extends A { constructor(o) { super(Object.assign({ sinkId: { type: 'none' } }, o || {})); } };
})();`;
