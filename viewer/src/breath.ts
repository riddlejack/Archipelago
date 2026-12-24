// A WORLD THAT OPENS WHILE ANOTHER IS RIDDEN THROUGH. Both live in one page (stage.ts), so whatever the one does to get ready the other stands still for:
// a fifth of a second in which the streets are laid is a fifth of a second in which the bicycle does not move. So a world that nobody sees yet
// works a few thousandths of a second at a time and lets a frame go by after each. One that is waited for does it all at once.
const quiet = (): boolean => {
  try { return !!(window.parent as unknown as { photocopyStage?: { next: { frame: Element } | null } }).photocopyStage && (window.parent as unknown as { photocopyStage: { next: { frame: Element } | null } }).photocopyStage.next?.frame === window.frameElement && !!window.frameElement; } catch { return false; }
};
/** milliseconds of work between two frames of the world that is seen */
export const SPELL = 7;
let since = 0;

/** Whether somebody is riding through another world while this one is made. */
export const unseen = quiet;

/** Let a frame go by if enough has been done since the last one. */
export async function breath(now = false): Promise<void> {
  if (!quiet() || (!now && performance.now() - since < SPELL)) return;
  await new Promise<void>((f) => requestAnimationFrame(() => setTimeout(f, 0)));
  since = performance.now();
}

/** Work that says `yield` wherever it can be put down: all at once, or in spells. */
export function atOnce<T>(work: Generator<unknown, T>): T { for (;;) { const s = work.next(); if (s.done) return s.value; } }
export async function inSpells<T>(work: Generator<unknown, T>): Promise<T> {
  if (!quiet()) return atOnce(work);
  await breath(performance.now() - since > 40); // (whatever ran before this one did not count its time)
  for (;;) { const s = work.next(); if (s.done) return s.value; await breath(); }
}
