// The one field of the front page: type any place, and the globe turns to what the list under it has its finger on.
import { address, Search, type Place } from './search';
import { DATA } from './places';
import { dayOf, said } from './day';
import { el } from './dom';

const SKIP = new Set(['place', 'Coordinates']);

export class Finder {
  readonly root: HTMLElement;
  readonly field: HTMLInputElement;
  private readonly list: HTMLElement;
  private readonly note: HTMLElement;
  readonly search = new Search(`${DATA}places/`);
  private found: Place[] = [];
  private at = -1;
  private asked = 0;
  private turn = 0;
  /** street addresses have been asked for with these words */
  private deep = '';

  constructor(private readonly on: { pick(p: Place, when?: string): void; look(p: Place | null): void; open(is: boolean): void; /** places built in full by such a name */ built(text: string): Place[]; /** what is to be said of a place found that is one of these */ tag(p: Place): string }) {
    this.field = el('input', {
      type: 'text', id: 'find', placeholder: 'Or any place on Earth', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'go', role: 'combobox', 'aria-label': 'Any place or address',
      'aria-expanded': 'false', 'aria-controls': 'found', 'aria-autocomplete': 'list',
      oninput: () => { this.reading = this.read().catch(() => undefined); }, onfocus: () => void this.search.warm(), onkeydown: (e: KeyboardEvent) => this.key(e),
    });
    this.list = el('ul', { id: 'found', role: 'listbox', 'aria-label': 'Places found' });
    this.note = el('p', { class: 'found-note', role: 'status' });
    this.root = el('form', { class: 'finder', role: 'search', onsubmit: (e: Event) => { e.preventDefault(); void this.enter(); } }, el('div', { class: 'line' }, this.field, el('button', { class: 'enter' }, 'Copy')), el('div', { class: 'below' }, this.note, this.list));
  }

  /** what was typed last, being looked up */
  private reading: Promise<void> = Promise.resolve();
  /** the words the list belongs to */
  private of = '';
  /** the day that was typed beside the place */
  private when: string | undefined;

  private async read(): Promise<void> {
    const typed = this.field.value, n = ++this.asked, { place: text, day, no } = dayOf(typed);
    this.when = day ?? undefined;
    this.root.toggleAttribute('data-full', typed.trim() !== '');
    if (!text.trim()) { this.show([]); this.note.textContent = ''; this.on.look(null); return; }
    const done = this.on.built(text), got = [...done, ...(await this.search.find(text)).filter((p) => !done.some((d) => d.name === p.name || (Math.abs(d.lat - p.lat) + Math.abs(d.lon - p.lon) < 0.004)))].slice(0, 7);
    if (n !== this.asked) return;
    this.of = typed;
    this.show(got);
    this.note.textContent = got.length ? this.day(no) : text.trim() ? 'Press Enter to look for it as a street address.' : '';
    clearTimeout(this.turn);
    if (got[0]) this.turn = window.setTimeout(() => this.on.look(got[this.at] ?? got[0]), 420);
  }

  private day(no = ''): string { return this.when ? this.when === 'now' ? 'In the weather it has right now.' : `In the real weather of ${said(this.when)}.` : no; }

  private show(l: Place[]): void {
    this.found = l;
    this.at = l.length ? 0 : -1;
    this.list.replaceChildren(...l.map((p, i) => {
      const tag = this.on.tag(p), li = el('li', { role: 'option', id: `found-${i}` }, el('b', {}, p.name), el('span', {}, tag || [p.where, SKIP.has(p.kind) || p.where === 'Coordinates' ? '' : p.kind].filter(Boolean).join(', ')));
      li.toggleAttribute('data-done', tag !== '');
      li.addEventListener('pointerdown', (e) => e.preventDefault()); // (the field keeps the focus)
      li.addEventListener('click', () => this.choose(p));
      li.addEventListener('pointermove', () => { if (this.at !== i) this.move(i); });
      return li;
    }));
    this.point();
    this.field.setAttribute('aria-expanded', String(l.length > 0));
    this.on.open(l.length > 0);
  }
  private point(): void {
    [...this.list.children].forEach((c, i) => { c.setAttribute('aria-selected', String(i === this.at)); if (i === this.at) c.scrollIntoView({ block: 'nearest' }); });
    if (this.at >= 0) this.field.setAttribute('aria-activedescendant', `found-${this.at}`); else this.field.removeAttribute('aria-activedescendant');
  }
  private move(to: number): void {
    this.at = to;
    this.point();
    clearTimeout(this.turn);
    this.turn = window.setTimeout(() => this.on.look(this.found[to] ?? null), 260);
  }
  private key(e: KeyboardEvent): void {
    const n = this.found.length;
    if (e.isComposing) return;
    if (e.key === 'ArrowDown' && n) { e.preventDefault(); this.move((this.at + 1) % n); }
    else if (e.key === 'ArrowUp' && n) { e.preventDefault(); this.move((this.at + n - 1) % n); }
    else if (e.key === 'Escape') { this.clear(); this.on.look(null); }
  }
  /** Enter: the place under the finger; or, where no place has such a name or the words have a house number, street addresses. */
  private async enter(): Promise<void> {
    const { place, day, no } = dayOf(this.field.value), text = place.trim();
    this.when = day ?? undefined;
    if (!text) return this.field.focus();
    // (whoever types fast presses Enter before the names have come: the list still shows what was typed a moment ago, or nothing)
    const was = this.asked;
    await Promise.race([this.reading, new Promise((f) => setTimeout(f, 4000))]);
    if (was !== this.asked) return;
    const p = this.of === this.field.value ? this.found[this.at] : undefined, numbered = /\d/.test(text) && /\p{L}{3}/u.test(text) && p?.kind !== 'point';
    if (p && (!numbered || this.deep === text)) return this.choose(p);
    const n = ++this.asked;
    this.note.textContent = 'Looking for the address';
    this.deep = text;
    const got = await address(text);
    if (n !== this.asked) return;
    const near = got.length ? got : await this.search.find(text);
    if (n !== this.asked) return;
    // (a town by just that name, whose names were slow to come, is what was meant)
    if (near[0] && !/\d/.test(text) && near[0].name.toLowerCase() === text.toLowerCase()) return this.choose(near[0]);
    this.note.textContent = got.length ? this.day(no) : near.length ? 'Couldn\u2019t find that address. These are the closest.' : 'Nothing by that name. Try the town, or paste a link from any map.';
    this.of = this.field.value;
    this.show(near);
    if (near[0]) this.on.look(near[0]);
  }
  private choose(p: Place): void {
    clearTimeout(this.turn);
    this.asked++;
    this.on.pick(p, this.when);
  }
  /** What the field asks. */
  ask(what: string): void { this.field.placeholder = what; this.field.setAttribute('aria-label', what); }
  /** Type it for the visitor. */
  say(text: string): void { this.field.value = text; this.field.focus(); this.reading = this.read().catch(() => undefined); }
  clear(): void {
    clearTimeout(this.turn);
    this.asked++;
    this.field.value = '';
    this.when = undefined;
    this.deep = '';
    this.note.textContent = '';
    this.root.removeAttribute('data-full');
    this.show([]);
  }
}
