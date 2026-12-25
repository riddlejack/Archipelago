// "Make it better": what is wrong here, in the visitor's own words and by pointing at it, made into a prompt for their coding agent.
import type { App } from '../../viewer/src/app';
import { about } from './about';
import { inShort } from './cost';
import { el, icon } from './dom';
import { prompt, type Order } from './prompt';
import { Flags, point, woods, type Thing } from './world';

const touch = matchMedia('(pointer: coarse)').matches;

export class Better {
  readonly root: HTMLElement;
  readonly flags: Flags;
  private readonly wrong: HTMLTextAreaElement;
  private readonly things: HTMLElement;
  private readonly text: HTMLElement;
  private readonly story: HTMLTextAreaElement;
  private readonly copy: HTMLButtonElement;
  private readonly says: HTMLElement;
  private list: { thing: Thing; note: string }[] = [];
  private hold: { app: App; tap: NonNullable<App['show']>['rig']['onTap'] } | null = null;
  private from: Element | null = null;
  private busy = false;
  open = false;

  constructor(private readonly app: () => App | null, private readonly order: () => Omit<Order, 'wrong' | 'story' | 'things'>, private readonly on: (open: boolean) => void) {
    this.flags = new Flags(app);
    this.wrong = el('textarea', { id: 'wrong', rows: '3', placeholder: 'The corner house is red brick. A big plane tree stands in front of it.', oninput: () => this.write() });
    this.story = el('textarea', { id: 'story', rows: '2', placeholder: 'What happened here, and where did you read it?', oninput: () => this.write() });
    this.things = el('ol', { class: 'things' });
    this.text = el('pre', { tabindex: '0', 'aria-label': 'The prompt' });
    this.copy = el('button', { type: 'button', class: 'main', onclick: () => void this.take() }, 'Copy the prompt');
    this.says = el('p', { class: 'says', role: 'status' });
    const price = el('p', { hidden: '' });
    void inShort(() => about(this.app()?.doc ?? null, 'cost')).then((p) => { if (p) price.replaceWith(p); });
    this.root = el('aside', { class: 'panel', 'aria-label': 'Make it better', 'aria-hidden': 'true', onkeydown: (e: KeyboardEvent) => { if (e.key === 'Escape') this.show(false); e.stopPropagation(); } },
      el('button', { type: 'button', class: 'shut', 'aria-label': 'Close', onclick: () => this.show(false) }, icon('shut')),
      el('h2', {}, 'Make it better'),
      el('p', {}, 'A program drew this from maps and satellites, so some of it is guessed. Say what is wrong, hand it to your coding agent, and the correction can go in for everyone. Until you send it, nobody else sees any of this.'),
      el('label', { for: 'wrong' }, 'What is wrong here?'), this.wrong,
      el('p', { class: 'aim' }, icon('here'), el('span', {}, `${touch ? 'Tap' : 'Click'} a house, a tree or a street in the picture to point it out.`)), this.things,
      el('label', { for: 'story' }, 'Know a true story about this spot?'), this.story,
      el('details', {}, el('summary', {}, 'Read the prompt'), this.text),
      this.copy, this.says, price,
      el('h3', {}, 'What happens then'),
      el('ol', { class: 'then' }, el('li', {}, 'Your agent looks at open photos of the place and writes down what is wrong.'), el('li', {}, 'You see before and after, and say whether to send it. A robot reviewer then compares both with real photos.'), el('li', {}, 'If yours is closer, it is merged, and everybody who comes here sees it.')));
    this.root.inert = true;
  }

  show(on: boolean): void {
    if (on === this.open) return;
    this.open = on;
    this.root.toggleAttribute('data-open', on);
    this.root.setAttribute('aria-hidden', String(!on));
    this.root.inert = !on;
    this.on(on);
    if (on) {
      this.from = document.activeElement;
      this.write();
      this.reach();
      if (!touch) this.wrong.focus({ preventScroll: true });
    } else {
      this.release();
      (this.from as HTMLElement | null)?.focus?.();
    }
    this.flags.root.toggleAttribute('data-on', on);
  }
  /** Taps in the world point at things for as long as this is open. */
  reach(): void {
    this.release();
    const app = this.app();
    if (!app?.show || !this.open) return;
    void woods(app);
    const rig = app.show.rig;
    this.hold = { app, tap: rig.onTap };
    rig.onTap = (x, y, ask) => { if (ask) void this.pointed(app, x, y); };
    app.renderer.domElement.style.cursor = 'crosshair';
  }
  private release(): void {
    if (!this.hold) return;
    this.hold.app.show && (this.hold.app.show.rig.onTap = this.hold.tap);
    this.hold.app.renderer.domElement.style.cursor = '';
    this.hold = null;
  }
  /** Another place: nothing has been said of it. */
  clear(): void {
    this.show(false);
    this.list = [];
    this.wrong.value = this.story.value = '';
    this.draw();
  }

  private async pointed(app: App, x: number, y: number): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      const thing = await point(app, x, y);
      if (!thing) { this.says.textContent = 'There is nothing there to point at.'; return; }
      this.says.textContent = '';
      if (this.list.length >= 12) this.list.shift();
      this.list.push({ thing, note: '' });
      this.draw();
      const last = this.things.lastElementChild?.querySelector('input');
      last?.scrollIntoView({ block: 'nearest' });
      if (!touch) last?.focus({ preventScroll: true }); // (there a keyboard would come up over the picture)
    } finally { this.busy = false; }
  }
  private draw(): void {
    this.things.replaceChildren(...this.list.map((t, i) => {
      const note = el('input', { type: 'text', 'aria-label': `What is wrong with ${t.thing.short}`, placeholder: ({ house: 'What is it really like?', tree: 'What stands there?', street: 'What is it paved with?', ground: 'What is there?' } as const)[t.thing.sort], value: t.note });
      note.addEventListener('input', () => { t.note = note.value; this.write(); });
      note.addEventListener('keydown', (e) => { if (e.key === 'Enter') this.copy.focus(); });
      return el('li', {}, el('i', {}, String(i + 1)), el('div', {}, el('b', {}, t.thing.short), el('small', {}, `${t.thing.lat.toFixed(5)}, ${t.thing.lon.toFixed(5)}`), note),
        el('button', { type: 'button', 'aria-label': `Leave out ${t.thing.short}`, onclick: () => { this.list.splice(i, 1); this.draw(); } }, icon('shut')));
    }));
    this.flags.set(this.list.map((t) => t.thing));
    this.write();
  }
  private get words(): string { return prompt({ ...this.order(), wrong: this.wrong.value, story: this.story.value, things: this.list }); }
  private write(): void { if (this.open) this.text.textContent = this.words; }

  private async take(): Promise<void> {
    this.write();
    if (await clip(this.words)) {
      this.copy.textContent = 'Copied';
      this.says.textContent = 'Paste it into Claude Code, Codex, Cursor, or any agent that can run commands.';
      setTimeout(() => { this.copy.textContent = 'Copy the prompt'; }, 2600);
    } else {
      this.root.querySelector('details')!.open = true;
      getSelection()?.selectAllChildren(this.text);
      this.says.textContent = 'The browser would not let it be copied. It is selected now: copy it from here.';
    }
  }
}

export async function clip(text: string): Promise<boolean> {
  try { await navigator.clipboard.writeText(text); return true; } catch { /* not over plain http */ }
  const t = el('textarea', { style: 'position:fixed;opacity:0' });
  t.value = text;
  document.body.append(t);
  t.select();
  let ok = false;
  try { ok = document.execCommand('copy'); } catch { /* no */ }
  t.remove();
  return ok;
}
