// How to get about, told in a line at the foot of the picture: only what the visitor has not done yet, and only while it is new to them.
import type { Mode } from './controls';
import type { Ui } from './ui';

type Act = 'look' | 'walk' | 'fly' | 'ride' | 'rise' | 'land';
/** seconds a line stands at most */
const LONG = 18;

const LINES: Record<'walk' | 'air' | 'ride' | 'led', [Act, mouse: string, touch: string][]> = {
  walk: [['look', 'Drag to look around.', 'Drag to look around.'], ['walk', 'W A S D to walk, or click a spot to go there.', 'The stick walks, or tap a spot to go there.'], ['rise', 'Space to take off.', '']],
  air: [['fly', 'W A S D to fly, Space to go up, Q to come down.', 'The stick flies, the arrows take you up and down.'], ['land', 'Click a spot to land there.', 'Tap a spot to land there.']],
  ride: [['ride', 'W to go, A and D to steer, S to brake.', 'Push the stick to go, lean it to steer, pull it back to brake.']],
  led: [['ride', 'Sit back and look around, or take over with W A S D.', 'Sit back and look around, or take over with the stick.']],
};

export class Guide {
  private readonly known: Set<Act>;
  private on = false;
  private at: keyof typeof LINES | null = null;
  private for = 0;
  private more = '';

  constructor(private readonly ui: Ui) {
    let had: string[] = [];
    try { had = (localStorage.getItem('photocopy-knows') ?? '').split(' '); } catch { /* a browser that keeps nothing */ }
    this.known = new Set(had as Act[]);
  }

  /** From here on, once the first flight has landed; `more` is said along with the first line. */
  start(more = ''): void { this.on = true; this.for = 0; this.more = more; }

  did(what: 'look' | 'go' | 'rise' | 'there', mode: Mode): void {
    const act: Act = what === 'go' ? (mode === 'air' ? 'fly' : 'walk') : what === 'there' ? (mode === 'air' ? 'land' : 'walk') : what;
    this.learn(act);
  }
  private learn(act: Act): void {
    if (this.known.has(act)) return;
    this.known.add(act);
    try { localStorage.setItem('photocopy-knows', [...this.known].join(' ')); } catch { /* as above */ }
  }

  /** Each frame: how one is going, whether by itself, and whether by one's own hand. */
  update(dt: number, mode: Mode, led: boolean, steered: boolean): void {
    if (!this.on) return;
    if (steered) this.learn('ride');
    const at = mode === 'stand' ? null : mode === 'ride' && led ? 'led' : mode;
    if (at && at !== this.at) { if (this.at) this.more = ''; this.at = at; this.for = 0; }
    this.for += Math.min(dt, 0.1); // (on a slow machine it stands longer)
    const lines = !this.at || this.for > LONG ? [] : LINES[this.at].filter(([act]) => !this.known.has(act)).map((l) => l[this.ui.touch ? 2 : 1]);
    if (this.for < LONG && this.more) lines.push(this.more);
    this.ui.coach(lines.filter(Boolean).join(' ') || null);
  }
}
