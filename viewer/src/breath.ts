// A WORLD THAT OPENS WHILE ANOTHER IS RIDDEN THROUGH. Both live in one page (stage.ts), so whatever the one does to get ready the other stands still for:
// a fifth of a second in which the streets are laid is a fifth of a second in which the bicycle does not move. So a world that nobody sees yet
// works a few thousandths of a second at a time and lets a frame go by after each. One that is waited for does it all at once.
const quiet = (): boolean => {
  try { return !!(window.parent as unknown as { photocopyStage?: { next: { frame: Element } | null } }).photocopyStage && (window.parent as unknown as { photocopyStage: { next: { frame: Element } | null } }).photocopyStage.next?.frame === window.frameElement && !!window.frameElement; } catch { return false; }
};
/** milliseconds of work between two frames of the world that is seen */
export const SPELL = 7;
/** and between two looks at what else the page has to do, for a world that is waited for and nothing of it is seen yet: a globe that turns, a button */
const TURN = 24;
let since = 0;

/** Whether somebody is riding through another world while this one is made. */
export const unseen = quiet;

/** A WORLD THAT IS SEEN BEFORE ALL OF IT IS THERE (App.bring): what still comes in does so in spells as well, for the frames between them are its own. */
let living = false;
export function livingIn(on: boolean): void { living = on; since = performance.now(); }
const spells = (): boolean => living || quiet();
/** How long a spell may be: SPELL, but where a frame itself takes long, a slow card or a slow machine, as much longer, or the rest would never come. */
let spell = SPELL;

let bell: MessagePort | null = null;
const waiting: (() => void)[] = [];
/** The end of the queue of all that the page has to do: a timer would be held back, a frame is up to 16 ms off. */
const turn = (): Promise<void> => new Promise((f) => {
  if (!bell) { const c = new MessageChannel(); c.port1.onmessage = () => waiting.shift()?.(); bell = c.port2; }
  waiting.push(f);
  bell.postMessage(0);
});

/** Let a frame go by if enough has been done since the last one; or, where nobody sees this world yet, whatever else the page has to do. */
export async function breath(now = false): Promise<void> {
  const from = performance.now(), had = from - since;
  if (!spells()) {
    if (had < TURN) return;
    await turn();
    since = performance.now();
    return;
  }
  if (!now && had < spell) return;
  await new Promise<void>((f) => requestAnimationFrame(() => setTimeout(f, 0)));
  since = performance.now();
  spell = Math.min(60, Math.max(SPELL, (since - from) * 0.5));
}

/** Work for later, while somebody looks at something else that must not falter (the globe, the plan that is drawn while a draft is made): a few thousandths
 *  of a second between two of its frames, until it is done or `off` says that nobody wants it any more. */
export async function between(work: Generator<unknown, void>, off: () => boolean = () => false): Promise<void> {
  for (let t = performance.now(); !off() && !work.next().done; ) if (performance.now() - t > SPELL) {
    await new Promise<void>((f) => { let went = false; const on = (): void => { if (!went) { went = true; setTimeout(f, 0); } }; requestAnimationFrame(on); setTimeout(on, 100); });
    t = performance.now();
  }
}

/** Work that says `yield` wherever it can be put down: all at once, or in spells. */
export function atOnce<T>(work: Generator<unknown, T>): T { for (;;) { const s = work.next(); if (s.done) return s.value; } }
export async function inSpells<T>(work: Generator<unknown, T>): Promise<T> {
  await breath(spells() && performance.now() - since > 40); // (whatever ran before this one did not count its time)
  for (;;) { const s = work.next(); if (s.done) return s.value; await breath(); }
}
