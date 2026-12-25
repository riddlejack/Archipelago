// What a place costs: the same town as a rough copy, made better by an agent, and built by the same agent from nothing. Measured by us
// (DATA/cost/cost.json); as long as nobody has measured it, nothing is said of it.
import { compare } from './compare';
import { el } from './dom';
import { DATA } from './places';

type Way = 'rough' | 'photocopy' | 'nothing';
interface Row { way: Way; place: string; seconds: number; tokens: number; dollars: number; score?: number | null; /** a picture beside the file; the same view for all ways of one town */ picture?: string | null }
interface Costs { model: string; date: string; runs: number; outOf?: number; rows: Row[] }

const WAYS: [Way, string][] = [['rough', 'Rough copy'], ['photocopy', 'Agent with Photocopy'], ['nothing', 'Agent without it']];
let had: Promise<Costs | null> | null = null;
const costs = (): Promise<Costs | null> => (had ??= fetch(`${DATA}cost/cost.json`).then((r) => (r.ok ? (r.json() as Promise<Costs>) : null)).then((c) => (c?.rows?.some((r) => r.way === 'photocopy') ? c : null), () => null));

function lasted(s: number): string {
  if (s < 90) return `${Math.round(s)} seconds`;
  const m = Math.round(s / 60);
  if (m < 90) return `${m} minutes`;
  const halves = Math.round(s / 1800);
  return `${Math.floor(halves / 2)}${halves % 2 ? '½' : ''} hours`;
}
const price = (d: number): string => (d <= 0 ? 'Free' : d < 10 ? `$${d.toFixed(2)}` : `$${Math.round(d)}`);
const count = (t: number): string => (t >= 1e6 ? `${(t / 1e6).toFixed(t < 1e7 ? 1 : 0)} million tokens` : `${Math.round(t / 1000)},000 tokens`);
const load = (name: string): Promise<HTMLImageElement | null> => new Promise((f) => { const i = new Image(); i.onload = () => f(i); i.onerror = () => f(null); i.src = `${DATA}cost/${name}`; });

/** One line for whoever is about to hand a place to their agent. */
export async function inShort(more: () => void): Promise<HTMLElement | null> {
  const own = (await costs())?.rows.filter((r) => r.way === 'photocopy') ?? [];
  if (!own.length) return null;
  const mean = (f: (r: Row) => number): number => own.reduce((a, r) => a + f(r), 0) / own.length;
  return el('p', { class: 'price' }, `A small town took our agent ${lasted(mean((r) => r.seconds))} and ${price(mean((r) => r.dollars))} of tokens. `, el('button', { type: 'button', class: 'word', onclick: more }, 'See what that buys'));
}

/** All of it, town by town. */
export async function inFull(): Promise<HTMLElement | null> {
  const c = await costs();
  if (!c) return null;
  const day = new Date(`${c.date}T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
  const scored = c.rows.some((r) => r.score);
  return el('section', { class: 'cost' },
    el('h3', { id: 'cost' }, 'What a place costs'),
    el('p', {}, `We had ${c.model} build the same towns with Photocopy and without it, from the same request.${scored ? ' Reviewers who didn’t know which was which scored them beside real photos.' : ''}`),
    ...[...new Set(c.rows.map((r) => r.place))].map((town) => {
      const of = (w: Way): Row | undefined => c.rows.find((r) => r.way === w && r.place === town);
      const a = of('nothing')?.picture, b = of('photocopy')?.picture;
      const open = a && b ? () => void Promise.all([load(a), load(b)]).then(([x, y]) => { if (x && y) compare(town, [], [[x, y]], ['Without Photocopy', 'With Photocopy']); }) : null;
      return el('div', { class: 'town' }, el('h4', {}, town), el('ul', {}, ...WAYS.flatMap(([w, name]) => {
        const r = of(w);
        if (!r) return [];
        const pic = r.picture ? el('img', { src: `${DATA}cost/${r.picture}`, alt: `${town}: ${name}`, loading: 'lazy', decoding: 'async' }) : null;
        return [el('li', {},
          pic && open && w !== 'rough' ? el('button', { type: 'button', 'aria-label': `Compare ${town} with and without Photocopy`, onclick: open }, pic) : pic,
          el('b', {}, name), el('strong', {}, price(r.dollars)), el('span', {}, lasted(r.seconds)),
          r.tokens > 0 && el('small', {}, count(r.tokens)), !!r.score && el('small', {}, `Scored ${r.score.toFixed(1)} of ${c.outOf ?? 10}`))];
      })));
    }),
    el('p', { class: 'fine' }, `Measured on ${day}, ${c.runs > 1 ? `${c.runs} runs each` : 'one run each, so only large differences mean anything'}. Dollars are what the tokens cost at list price.`));
}
