// People who have built a world of their own of some city: whoever stands in that city here is shown the way to theirs.
// earth/makers.json: [{ place, maker, url, at: [lat, lon], within, profile?, code?, anywhere?, post? }], `within` in metres; `anywhere` for a world that isn't of one place (it needs no `at`), `post` where the link is what its maker wrote about it. Every link was looked at by a person or
// an agent before it went in. Nothing of theirs is shown but the name and the link, and nothing says that they had a part in this.
import { json } from '../../viewer/src/ask';
import { el, icon } from './dom';
import { metres, plain, type Spot } from './places';

interface Maker { place: string; maker: string; url: string; at: [number, number]; within: number; profile?: string; code?: string; anywhere?: boolean; post?: boolean }
const web = (s: unknown): string => { try { const u = new URL(String(s)); return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : ''; } catch { return ''; } };
/** An address as people say it: no https, no slash at the end, and of a long one only whose it is. */
const short = (url: string): string => { const s = url.replace(/^https?:\/\/(www\.)?/, '').replace(/[/?#]*$/, ''); return s.length > 40 ? s.replace(/\/.*$/, '') : s; };
/** A handle keeps its @ and its underscores. */
const person = (s: unknown): string => String(s ?? '').normalize('NFC').replace(/[^\p{L}\p{M}\p{N} @_.,'’&()\-]/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 48);
const out = (text: string, url: string) => el('a', { class: 'word', href: url, target: '_blank', rel: 'noopener' }, text);

export class Makers {
  all: Maker[] = [];
  readonly ready: Promise<void> = json<unknown>('./earth/makers.json').catch(() => []).then((l) => {
    this.all = (Array.isArray(l) ? (l as Maker[]) : []).filter((m) => m && (m.anywhere === true || (Array.isArray(m.at) && m.at.every(Number.isFinite)))).map((m) => ({ place: plain(m.place), maker: person(m.maker), url: web(m.url), at: m.at ?? [0, 0], within: Math.min(200e3, Number(m.within) || 3000), anywhere: m.anywhere === true, profile: web(m.profile), code: web(m.code), post: m.post === true }))
      .filter((m) => m.place && m.maker && m.url);
  });
  /** Whose world has a spot in it, the closest first. */
  at(s: { lat: number; lon: number }): Maker[] {
    return this.all.filter((m) => !m.anywhere).map((m) => ({ m, d: metres({ lat: m.at[0], lon: m.at[1] }, s) })).filter((q) => q.d < q.m.within).sort((a, b) => a.d - b.d).map((q) => q.m);
  }
  /** "See also Vancouver by Somebody", for the label of a place; null where nobody else has been. */
  line(s: { lat: number; lon: number }, go: (s: Spot) => void): HTMLElement | null {
    const [first, ...more] = this.at(s);
    return first ? el('p', { class: 'also' }, 'See also ', out(`${first.place} by ${first.maker}`, first.url), more.length > 0 && ' and ', more.length > 0 && el('button', { type: 'button', class: 'word', onclick: () => this.show(go) }, `${more.length} more`)) : null;
  }
  /** Everybody, place by place. */
  show(go: (s: Spot) => void): void {
    const from = document.activeElement as HTMLElement | null, towns = new Map<string, Maker[]>();
    for (const m of this.all.filter((q) => !q.anywhere).sort((a, b) => a.place.localeCompare(b.place) || a.maker.localeCompare(b.maker))) towns.set(m.place, [...(towns.get(m.place) ?? []), m]);
    const theirs = (m: Maker) => el('dd', {}, out(m.post ? 'A post about it' : short(m.url), m.url), ' by ', m.profile ? out(m.maker, m.profile) : m.maker, m.code ? ', ' : '', m.code ? out('open source', m.code) : ''), any = this.all.filter((m) => m.anywhere);
    const dialog = el('dialog', { class: 'about roll', 'aria-label': 'Worlds other people built' }, el('button', { type: 'button', class: 'shut', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('shut')),
      el('h2', {}, 'Worlds other people built'),
      el('p', {}, 'Each of these is somebody’s own work. The name of a place opens our copy of it, the address under it leads to theirs.'),
      el('dl', {}, ...[...towns].flatMap(([place, l]) => [
        el('dt', {}, el('button', { type: 'button', class: 'word', onclick: () => { dialog.close(); go({ name: place, lat: l[0].at[0], lon: l[0].at[1] }); } }, place)),
        ...l.map(theirs),
      ]), ...(any.length ? [el('dt', {}, 'Anywhere'), ...any.map(theirs)] : [])));
    dialog.addEventListener('close', () => { dialog.remove(); from?.focus?.(); });
    dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
    document.body.append(dialog);
    dialog.showModal();
  }
}
