// The shared world's one page. The globe lies on the glass; choosing a place is one fall down to its street plan, which is drawn
// from the open map while the draft is being made; then the copier's lamp crosses the glass and the plan has become the place.
import type { App } from '../../viewer/src/app';
import { sun } from '../../viewer/src/astro';
import { weak } from '../../viewer/src/less';
import type { WorldDoc } from '../../viewer/src/load';
import { Stage } from '../../viewer/src/stage';
import { about } from './about';
import { Begun, type Making } from './begun';
import { compare, pairs } from './compare';
import { known, said as written } from './day';
import { calm, el, icon, wait } from './dom';
import face from './fonts/libre-franklin-latin-wght-normal.woff2?url';
import { draft, forget, from, kept, ready, Rest, type Step, type Told } from './draft';
import { Earth } from './earth';
import { Finder } from './finder';
import { Frame } from './frame';
import { closer, NEAR } from './reveal/closer';
import { again as onMap, eyed, type Guess, guesses as places_, near, question, towns, unsure } from './reveal/guesses';
import { laid as brought, live, look as looks, type Heard } from './reveal/look';
import { study } from './reveal/auto';
import { sight } from './reveal/sights';
import { begin } from './reveal';
import { cardless } from './reveal/sheet';
import { Rise } from './rise';
import { landing, unnamed, type Landing } from './arrive';
import { WET } from './shore';
import { Makers } from './makers';
import { ahead, rest } from '../../viewer/src/ahead';
import { Better, clip } from './panel';
import { metres, Places, plain, type Improved, type Spot, type World, row as hanging } from './places';
import { lens, light, print, shot, stand, type Shot } from './photo';
import { Plate } from './plate';
import { norm } from './search';
import { strips, wordmark } from './sheet';
import { entrance, land, overhead } from './world';

if (location.hostname.startsWith('www.')) location.replace(location.href.replace('//www.', '//')); // one address for everything that is copied and kept
const q = new URLSearchParams(location.search), page = document.getElementById('page')!, glass = document.getElementById('glass')!, held = document.getElementById('held')!, laid = document.getElementById('laid')!, lamp = document.getElementById('lamp')!;
/** written down after each build: site/tools/ahead.mjs */
const SHADERS = new URL('shaders.gzb', location.href).href;
/** metres of ground across the window's shorter side, where the globe's fall ends and the place begins */
const across = () => (Math.min(innerWidth, innerHeight) < 600 ? 430 : 720);
const PARTS: Record<Step['part'], string> = { heights: 'Ground', map: 'Map', colour: 'Color', ground: 'Soil', houses: 'Houses', roads: 'Streets', trees: 'Trees', water: 'Water' };
const TITLE = document.title, FONT = new URL(face, import.meta.url).href;

const places = new Places(), makers = new Makers(), earth = new Earth(held), plate = new Plate();
laid.append(plate.root);
const stage = new Stage(window, new URLSearchParams());
stage.page = 'view.html';
stage.sources = from;
/** The viewer's program, on its way as soon as somebody has chosen a place: it is a megabyte, and the page that needs it opens last. */
const early = (): void => {
  if (early.done) return;
  early.done = true;
  void fetch('view.html').then((r) => r.text()).then((t) => { for (const [, tag, to] of t.matchAll(/<(script|link)[^>]*?(?:src|href)="([^"]+\.(?:js|css))"/g)) document.head.append(el('link', { rel: tag === 'script' ? 'modulepreload' : 'prefetch', href: to, as: tag === 'script' ? 'script' : 'style', crossorigin: '' })); }).catch(() => {});
};
early.done = false;
/** And with nobody in a hurry: the frame the next place will open in, with its program read, the graphics card found and what all places share laid ready (stage.ts, `early`). It takes the page a
 *  quarter of a second, so not while somebody turns the globe. A small computer keeps its memory until somebody has chosen. Switch: ?waiting=off. */
async function beforehand(): Promise<void> {
  const { connection: line, deviceMemory: gb = 8 } = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number };
  if (line?.saveData || gb < 8 || (navigator.hardwareConcurrency || 2) < 4 || new URLSearchParams(location.search).get('waiting') === 'off') return;
  await tried;
  for (let i = 0; i < 100 && !now; i++) {
    if (earth.quiet && !document.hidden) { early(); stage.early(); return; }
    await wait(300);
  }
}
(window as unknown as { photocopyStage: Stage }).photocopyStage = stage;

interface Going { /** the photo it was opened from */ shot?: Shot; spot: Spot; where: string; /** the day whose weather it is to have: "1978-02-07", with or without an hour */ when?: string; stop: AbortController; world: World | null; work: Improved | null; /** the photo as it is being lined up */ reveal?: ReturnType<typeof begin>; /** its paper model, while a rough copy is made */ rise?: Rise | null; /** a rough copy that was begun before the photo's spot was known */ begun?: Begun }
let now: Going | null = null, app: App | null = null;
const at5 = (v: number) => Number(v.toFixed(5));

// ---------------------------------------------------------------- the page's own pieces

/** What a visitor points at when it is a spot and no town. */
const HERE = new Set(['point', 'address', 'street']);
/** The page has asked which town a photo is from (`which`): what to do with the answer. */
let remembers: ((town: { name: string; lat: number; lon: number; kind?: string }) => void) | null = null;
const finder = new Finder({
  pick: async (p, when) => {
    if (remembers && waiting && !HERE.has(p.kind)) return remembers(p); // (a street or an address is the spot itself)
    const was = now, to = await shore(p);
    if (now === was) go({ name: p.kind === 'point' ? '' : to.name ?? p.name, lat: to.lat, lon: to.lon }, p.kind === 'point' ? '' : to.where ?? p.where, undefined, when);
  },
  look: (p) => look(p),
  open: (is) => document.body.toggleAttribute('data-finding', is),
  tag: (p) => (p.kind !== 'point' && places.world(p) ? places.done(p) ? 'Finished' : 'Not finished yet' : ''),
  // (a photo is looked for from the town that was typed, not from the one place in it that is finished)
  built: (text) => {
    const t = norm(text);
    return t.length < 2 || waiting ? [] : [...unnamed(text), ...places.worlds.filter((w) => norm(w.name).split(' ').some((_, i, l) => l.slice(i).join(' ').startsWith(t))).slice(0, 3).map((w) => ({ name: plain(w.name), where: '', kind: 'place', lat: w.at[0], lon: w.at[1], score: 1 }))];
  },
});
/** Where to stand for a place that was asked for by name: a lake's lies out on the water, and one is set down on its shore; a country's in the middle of nowhere, and one is
 *  set down in the town it is known by. Asked for already while it is only looked at. */
const shores = new Map<string, Promise<Landing>>();
async function shore(p: { lat: number; lon: number; name?: string; where?: string; kind?: string }): Promise<Landing> {
  if (places.world(p)) return { lat: p.lat, lon: p.lon };
  const to = await landing(p, () => finder.search.famous()).catch(() => null);
  if (!to) return waterside(p);
  // (a finished place a short walk from there says more than a rough copy: Singapore's Marina Bay)
  const off = (w: { at: [number, number] }): number => Math.hypot(w.at[0] - to.lat, (w.at[1] - to.lon) * Math.cos((to.lat * Math.PI) / 180)) * 111.2, near = places.finished.filter((w) => off(w) < 3).sort((a, b) => off(a) - off(b))[0];
  return near ? { lat: near.at[0], lon: near.at[1], name: plain(near.name), where: to.where } : to;
}
function waterside(p: { lat: number; lon: number; kind?: string }): Promise<Landing> {
  if (!WET.test(p.kind ?? '')) return Promise.resolve({ lat: p.lat, lon: p.lon });
  const key = `${p.lat},${p.lon}`;
  let to = shores.get(key);
  if (!to) shores.set(key, (to = earth.shore(p).then((s) => s ?? { lat: p.lat, lon: p.lon })));
  return to;
}
/** The globe turns to a place somebody has a finger on, and what a draft of it would ask first is asked meanwhile. */
function look(p: { lat: number; lon: number; name?: string; kind?: string } | null): void {
  earth.look(p);
  clearTimeout(resting);
  if (!p) return;
  const w = places.world(p);
  if (w?.picture) { new Image().src = w.picture; return; }
  const at = shore(p).then((s) => ({ name: s.name, lat: at5(s.lat), lon: at5(s.lon) }));
  void at.then((s) => ready(s));
  // most who rest on a place go there. It is fetched on a guess for a few of them only: other people's open maps pay for it
  if (guesses.left) resting = window.setTimeout(() => void at.then((s) => { if (!now && guesses.left) { guesses.take(); void ready(s, true, strong ? told({ ...s, name: p.kind === 'point' ? '' : plain(s.name ?? p.name ?? '') }) : undefined); } }), 350);
}
let resting = 0, had = 4, since = 0;
/** Four guesses, and another every twelve seconds: whoever looks round the Earth for ten minutes finds the next place as well prepared as the first. */
const guesses = {
  get left(): number { const t = performance.now(), n = Math.floor((t - since) / 12000); if (n > 0) { had = Math.min(4, had + n); since += n * 12000; } return had; },
  take(): void { if (this.left === 4) since = performance.now(); had--; },
};
/** Whether the globe goes on turning evenly beside a copy that is being made. */
const strong = (navigator.hardwareConcurrency || 2) > 7;
/** What a rough copy of a spot is asked for with; the same while it is only looked at as in the end. */
const told = (s: Spot): Told => ({ name: s.name || plain(places.work(s)?.name ?? '') || undefined, stories: places.stories(s) });
const word = (text: string, f: () => void, more: Record<string, string> = {}) => el('button', { type: 'button', class: 'word', onclick: f, ...more }, text);
const made = el('button', { type: 'button', class: 'word', hidden: true, onclick: () => void roll() });
const pick = el('input', { type: 'file', accept: 'image/*,.heic,.heif', hidden: true, tabindex: '-1', onchange: () => { const f = pick.files?.[0]; pick.value = ''; if (f) void lay(f); } });
const frame = new Frame(() => pick.click());
/** The photo comes first; any place on Earth is right under it. */
const photo_ = el('div', { class: 'photo' }, frame.root, el('button', { type: 'button', class: 'put', onclick: () => pick.click() }, 'Put in a photo and step into it'));
const lying = el('div', { class: 'lying', 'aria-live': 'polite' });
const tabs = strips({ go: (s) => go(s), look: (s) => look(s), mine });
const finished = el('p', { class: 'say finished', hidden: true });
const others = el('span', { class: 'others', hidden: true }, word('Cities other people built', () => makers.show(go)));
/** What else there is, in the corner beside the name where a window is wide enough for it. */
const all = el('button', { type: 'button', class: 'word', hidden: true, onclick: () => void roll() }), theirs = el('span', { hidden: true }, word('Cities other people built', () => makers.show(go)));
const corner = el('nav', { class: 'corner', 'aria-label': 'About Photocopy' }, el('button', { type: 'button', class: 'word how', onclick: () => about(null) }, 'How it works'), all, theirs);
const front = el('section', { class: 'front', 'aria-label': 'Choose a place' },
  el('div', { class: 'ask' }, photo_, lying, finder.root,
    el('p', { class: 'near' }, `${matchMedia('(pointer: coarse)').matches ? 'Tap' : 'Click'} to come closer, then ${matchMedia('(pointer: coarse)').matches ? 'tap' : 'click'} a street to make a rough copy of it.`),
    el('p', { class: 'say' }, 'Your browser makes a rough 3D copy of the place to walk around in. The photo and the copy stay with you. ', el('button', { type: 'button', class: 'word how', onclick: () => about(null) }, 'How it works')),
    finished,
    el('p', { class: 'say daily' }, 'Add a day, and it has that day\u2019s real weather: ', word('Boston, February 7, 1978', () => finder.say('Boston, February 7, 1978')), '.'),
    el('p', { class: 'say more' }, others)),
  pick, tabs, corner);

const receipt = el('ol', { class: 'receipt' }), goingName = el('h2', { tabindex: '-1' }), goingWhere = el('p', { class: 'where' }), kind = el('p', { class: 'kind' }), state = el('p', { class: 'state', role: 'status' }), acts = el('p', { class: 'acts' });
const going = el('section', { class: 'going', 'aria-label': 'On the way' }, el('div', {}, goingName, goingWhere, kind, receipt, state, acts));
const maps = el('small', { class: 'maps' }, '© OpenStreetMap contributors, Overture Maps Foundation');
const bar = el('i', {}), rule = el('div', { class: 'rule', 'aria-hidden': 'true' }, bar);

const name = el('h2', {}), status = el('p', {}), also = el('div', {});
/** What to call a spot that was only pointed at: the town it lies in. */
const spoken = (p?: { neighborhood?: string; locality?: string; county?: string }): string => [p?.neighborhood, p?.locality ?? p?.county].filter((v, i, l) => v && l.indexOf(v) === i).join(', ');
const called = (): string => now?.spot.name || plain(spoken(app?.doc.place));
const better = new Better(() => app, () => ({ name: called(), where: now?.where ?? '', lat: anchor().lat, lon: anchor().lon, link: address(app).replace(/#.*$/, ''), again: !!now?.work }), (open) => { document.body.toggleAttribute('data-better', open); stage.shown?.contentDocument?.body.toggleAttribute('data-side', open); call.setAttribute('aria-expanded', String(open)); });
const call = el('button', { type: 'button', class: 'main', 'aria-expanded': 'false', onclick: () => better.show(!better.open) }, 'Make it better');
const share = el('button', { type: 'button', class: 'tool', title: 'Copy a link to exactly this view', onclick: () => void send() }, icon('share'), el('span', {}, 'Share'));
const head = el('header', { class: 'bar' }, el('div', { class: 'label' },
  el('button', { type: 'button', class: 'home', 'aria-label': 'Back to the globe', title: 'Back to the globe', onclick: () => home() }, icon('globe')),
  el('div', { class: 'here' }, name, status, also)), el('nav', { 'aria-label': 'This place' }, share, call));
const said = el('div', { class: 'said', role: 'status' });
document.getElementById('name')!.append(wordmark());
/** Always there: closer, farther, and back to where one began. */
const zoom = el('div', { class: 'zoom', role: 'group', 'aria-label': 'The globe' },
  el('button', { type: 'button', class: 'whole', onclick: () => void earth.up() }, icon('globe'), el('span', {}, 'Whole Earth')),
  el('button', { type: 'button', 'aria-label': 'Farther', title: 'Farther', onclick: () => earth.nearer(1 / 2.2) }, icon('less')),
  el('button', { type: 'button', 'aria-label': 'Closer', title: 'Closer', onclick: () => earth.nearer(2.2) }, icon('more')));
earth.onNear = (near) => document.body.toggleAttribute('data-near', near);
// the globe lies on the name: what is under it of the name can't be seen, nor pressed
earth.onHang = (x, y, R) => { const r = R + 4; document.getElementById('name')!.style.clipPath = `path(evenodd, "M0 0H${innerWidth}V${innerHeight}H0Z M${x - r} ${y}a${r} ${r} 0 1 0 ${2 * r} 0a${r} ${r} 0 1 0 ${-2 * r} 0Z")`; };
addEventListener('keydown', (e) => { if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('dialog[open]')) { if (document.body.dataset.at === 'going') home(); else if (document.body.dataset.at === 'globe' && document.body.hasAttribute('data-near') && !finder.field.value) void earth.up(); } });
page.append(front, zoom, going, maps, rule, better.flags.root, head, better.root, said);
let hush = 0;
function say(text: string): void { said.textContent = text; said.setAttribute('data-on', ''); clearTimeout(hush); hush = window.setTimeout(() => said.removeAttribute('data-on'), 2600); }
/** Which of the page's three states it is in; what belongs to the others can't be reached by keyboard either. */
function be(s: 'globe' | 'going' | 'there'): void {
  document.body.dataset.at = s;
  front.inert = zoom.inert = earth.offstage = s !== 'globe'; going.inert = s !== 'going'; head.inert = s !== 'there';
}
be('globe');
/** The list of places hangs under the field, or stands on it where too little is left below. */
function room(): void {
  const at = finder.root.getBoundingClientRect(), up = innerHeight - at.bottom < 184 && at.top > innerHeight - at.bottom;
  finder.root.toggleAttribute('data-up', up);
  document.body.style.setProperty('--list', `${Math.round(up ? Math.min(at.top - 14, 240) : innerHeight - at.bottom - 14)}px`);
}
finder.field.addEventListener('focus', () => requestAnimationFrame(room));
finder.field.addEventListener('blur', () => requestAnimationFrame(room));
/** The picture gets the room that the words leave above the strips; upright on a phone, some of it stays the globe's. Where that leaves it a mere slit, words go, the least needed first. */
function fit(): void {
  if (document.body.hasAttribute('data-near')) return room();
  const all = [finder.root, ...front.querySelectorAll<HTMLElement>('.say')], wide = photo_.parentElement!.offsetWidth;
  for (let tight = 0; tight <= 4; tight++) {
    document.body.dataset.tight = String(tight);
    const words = all.filter((x) => x.offsetHeight), foot = tabs.offsetHeight ? tabs.getBoundingClientRect().top : innerHeight;
    if (!words.length) break; // (an AI is being asked: the picture stays as it was)
    const left = frame.root.offsetHeight + foot - 14 - words[words.length - 1].getBoundingClientRect().bottom - (innerWidth < innerHeight ? 104 : 0);
    if (left < wide * .35 && tight < 4) continue;
    document.body.style.setProperty('--frame', `${Math.round(Math.max(96, Math.min(wide * .65, left)))}px`);
    break;
  }
  room();
}
addEventListener('resize', fit, { capture: true }); // (before the globe asks how far the words go)
void document.fonts.ready.then(() => dispatchEvent(new Event('resize')));

void makers.ready.then(() => { others.hidden = theirs.hidden = !makers.all.length; dispatchEvent(new Event('resize')); });
void places.ready.then(() => {
  tabs.hang(hanging(places));
  // the print on the front page has its own place among the finished ones, exactly as its camera saw it
  const old = places.worlds.find((w) => w.shot);
  if (old) frame.offer(() => go({ name: plain(old.name), lat: old.at[0], lon: old.at[1] }, '', { placed: true, lat: old.at[0], lon: old.at[1], bearing: old.shot!.yaw, fov: null, tall: false, ms: null, clock: null, url: old.shot!.url, pose: old.shot!, outside: old.shot!.outside, whose: 'Ansel Adams, 1942' }), old.shot!.outside);
  const lights = new Map<string, { name: string; lat: number; lon: number; by: string[] }>();
  for (const w of places.finished) lights.set(w.id, { name: plain(w.name), lat: w.at[0], lon: w.at[1], by: (places.work({ lat: w.at[0], lon: w.at[1] })?.by ?? []).map((b) => plain(b, 39)) });
  earth.shine([...lights.values()]);
  setTimeout(() => earth.scan(), 900);
  const n = places.finished.length;
  if (n) {
    made.hidden = finished.hidden = all.hidden = false;
    all.textContent = n > 1 ? `${n} finished places` : 'One finished place';
    made.textContent = n > 1 ? `${n} places are finished` : 'One place is finished';
    finished.append(made, n > 1 ? ', the spots of color on the globe. Anyone can finish another.' : ', the spot of color on the globe. Anyone can finish another.');
    dispatchEvent(new Event('resize'));
  }
});
void finder.search.famous().then((l) => earth.write(l.filter((p) => !/^(country|region|river|wetland|sea|ocean|desert|mountains|archipelago)$/.test(p.kind)).map((p) => ({ ...p, name: p.name })))).catch(() => {});
earth.onPick = (s) => go({ name: s.light?.name ?? '', lat: s.lat, lon: s.lon });
// (what a rough copy of that spot asks first is asked while the mouse rests there, and the copy is begun with the click, though the globe still waits for a second one; on a strong computer already
// once the mouse has rested for half a second)
earth.onAim = (s, sure) => {
  clearTimeout(resting);
  if (!s || now) return;
  const p = { lat: at5(s.lat), lon: at5(s.lon) }, w = places.world(p);
  if (w) { early(); if (w.picture) new Image().src = w.picture; return; }
  const what = (): Told => told({ ...p, name: plain(s.light?.name ?? '') });
  void ready(p, sure, sure ? what() : undefined);
  if (!sure && guesses.left) resting = window.setTimeout(() => { if (!now && guesses.left) { guesses.take(); void ready(p, true, strong ? what() : undefined); } }, 250);
};

/** What is finished, and then everything people have begun to make better, town by town, as the index of an atlas has it: the town, and in one run of words what is there. */
async function roll(): Promise<void> {
  const towns = (await finder.search.famous().catch(() => [])).filter((p) => /city|town|capital|village/.test(p.kind)), groups: { name: string; at: { lat: number; lon: number }; town: boolean; all: Improved[] }[] = [];
  const link = (p: { name: string; at: [number, number] }) => el('a', { class: 'word', href: `?at=${at5(p.at[0])},${at5(p.at[1])}&name=${encodeURIComponent(plain(p.name))}`, onclick: (e: MouseEvent) => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); dialog.close(); go({ name: plain(p.name), lat: p.at[0], lon: p.at[1] }); } }, plain(p.name));
  const run = (l: { name: string; at: [number, number] }[]) => l.flatMap((p, i) => [...(i ? [', '] : []), link(p)]);
  const begun = places.improved.filter((p) => !places.done({ lat: p.at[0], lon: p.at[1] }));
  for (const p of [...begun].sort((x, y) => y.touches - x.touches)) {
    const at = { lat: p.at[0], lon: p.at[1] }, near = towns.map((t) => ({ t, d: metres(t, at) })).filter((q) => q.d < 25e3).sort((x, y) => x.d - y.d)[0]?.t;
    const g = groups.find((q) => (near ? q.town && q.name === near.name : !q.town) && metres(q.at, at) < 25e3);
    if (g) g.all.push(p); else groups.push({ name: near?.name ?? plain(p.name), at, town: !!near, all: [p] });
  }
  // what lies alone comes last, all of it together
  const alone = groups.filter((g) => !g.town && g.all.length === 1);
  for (const g of alone) groups.splice(groups.indexOf(g), 1);
  groups.sort((x, y) => y.all.length - x.all.length || y.all[0].touches - x.all[0].touches);
  if (alone.length) groups.push({ name: 'Elsewhere', at: alone[0].at, town: true, all: alone.flatMap((g) => g.all) });
  const dialog = el('dialog', { class: 'about roll', 'aria-label': 'Finished places' }, el('button', { type: 'button', class: 'shut', 'aria-label': 'Close', onclick: () => dialog.close() }, icon('shut')), el('h2', {}, 'Finished'),
    el('p', {}, ...run(places.finished.sort((a, b) => a.name.localeCompare(b.name))), '.'),
    ...(begun.length ? [el('h2', {}, 'Begun'), el('p', {}, `People have started on ${begun.length === 1 ? 'one more place' : `${begun.length} more`}. Most of these still open as a rough copy.`)] : []),
    el('dl', {}, ...groups.flatMap((g) => [el('dt', {}, g.town ? g.name : `Around ${g.name}`), el('dd', {}, ...run(g.all))])));
  dialog.addEventListener('close', () => { dialog.remove(); made.focus(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  document.body.append(dialog);
  dialog.showModal();
}

/** A photo on the glass: off to where it was taken. */
async function lay(f: File): Promise<void> {
  const s = await shot(f).catch(() => null);
  if (!s) return say('That isn\u2019t a picture this can read.');
  if (s.placed) return go({ name: '', lat: s.lat, lon: s.lon }, '', s);
  if (now) home();
  waits(s);
}
/** A photo that doesn't say where it was taken lies on the front page, and its place is asked for; null takes it away. */
let waiting: Shot | null = null;
function waits(s: Shot | null, asked = live): void {
  if (waiting && waiting !== s && now?.shot !== waiting) URL.revokeObjectURL(waiting.url);
  waiting = s;
  remembers = null;
  document.body.toggleAttribute('data-photo', !!s);
  finder.ask(s ? 'Place, street or address' : 'Or any place on Earth');
  frame.show(s?.url ?? null);
  if (!s) { document.body.removeAttribute('data-asks'); lying.replaceChildren(); dispatchEvent(new Event('resize')); return; }
  document.body.removeAttribute('data-asks');
  const phone = /iPhone|iPad/.test(navigator.userAgent);
  const old = el('input', { type: 'checkbox', onchange: () => { s.old = old.checked; } });
  old.checked = !!s.old;
  // (the page knows some of the world's famous sights: then there is nothing to ask)
  const ask = el('button', { type: 'button', class: 'main', onclick: () => asks(s) }, 'Ask my AI');
  s.sight ??= sight(s.url).catch(() => null);
  void s.sight.then((c) => { if (!c || waiting !== s || now || s.guesses || finder.field.value.trim() || lying.querySelector('textarea')?.value) return; go({ name: c.name ?? '', lat: c.lat, lon: c.lon }, 'A famous sight', s); });
  // (what the photo shows is looked at right away: it takes the networks a second or two, and has to be known before any place can be held against it)
  s.study ??= cardless() && !q.has('patient') ? Promise.resolve(null) : study(s.url, AbortSignal.timeout(60000)).catch(() => null);
  void s.study.then((r) => { if (r && waiting === s && !now) frame.trace(r.edge); });
  if (asked && !s.guesses) return watches(s);
  lying.replaceChildren(el('h2', {}, 'Where was this taken?'), el('p', {}, 'Your photo stays in this browser, so your own AI has to look.'), ask,
    el('p', {}, 'Or type a place, or find it on the globe. ', word('Take it off again', () => waits(null))),
    el('label', {}, old, 'It\u2019s an old print'),
    ...(phone ? [el('p', { class: 'aside' }, 'Next time, tap Options in the photo picker and turn on Location, and it goes there by itself.')] : []));
  dispatchEvent(new Event('resize')); // (the globe makes room for it)
  if (!matchMedia('(pointer: coarse)').matches) ask.focus({ preventScroll: true });
}
/** The photo came with the visitor's own AI at the other end of a line (reveal/look.ts): it is looking already, and what it finds is told as it says it. */
function watches(s: Shot): void {
  const stop = new AbortController(), says = el('p', {}, 'Reading every sign, and what stands where.'), signs = el('p', { class: 'aside' }), gone = (): boolean => stop.signal.aborted || waiting !== s || !!now;
  let first: Guess | null = null;
  const said = ({ all, signs: words }: Heard): void => {
    if (gone()) return;
    if (words.length) signs.textContent = `It reads ${words.slice(0, 5).map((w) => `\u201c${w}\u201d`).join(', ')}.`;
    const [g] = all;
    if (!g || first) return;
    first = g;
    says.textContent = g.name ? `It could be ${g.name}.` : 'It has a place in mind.';
    // (the globe turns there, and the maps of the place are on their way before the next line is said)
    const at = { name: g.name, lat: at5(g.lat), lon: at5(g.lon) };
    earth.look(at);
    void ready(at, g.radius <= 2);
  };
  lying.replaceChildren(el('h2', {}, 'Your AI is looking'), says, signs, el('p', {}, word('I know where it was', () => { stop.abort(); waits(s, false); })));
  document.body.removeAttribute('data-asks');
  dispatchEvent(new Event('resize'));
  const { first: one, second } = looks(s.url, { said }, stop.signal);
  // (what the page sees by itself, until the AI says more)
  void s.study?.then((r) => { if (r?.shows.length && !gone() && !first) says.textContent = `The page sees ${r.shows.length > 1 ? `${r.shows.slice(0, -1).join(', ')} and ${r.shows[r.shows.length - 1]}` : r.shows[0]}. Your AI is reading every sign.`; });
  void one.then((h) => {
    if (gone()) return;
    if (h === 'ask') { waits(s, false); lying.querySelector('p')!.textContent = 'Your AI would rather not guess, because this is mainly a picture of a person or was taken indoors. Roughly where was this?'; return; }
    which(Object.assign(s, { eyed: h.eyed, second }), h.all);
  }).catch((e: unknown) => { if (gone()) return; console.warn('no look', e); waits(s, false); say(e instanceof Error ? e.message : 'Your AI gave no answer.'); });
}
/** What an AI has named is looked at; but where it isn't sure of the town, somebody may remember that, and one friendly question is worth more than any search. */
function which(s: Shot, all: Guess[], /** it was told already */ told?: { lat: number; lon: number }): void {
  const [g] = all, open_ = (l: Guess[], where = 'Where your AI thinks it was taken') => go({ name: l[0].name, lat: l[0].lat, lon: l[0].lon }, where, Object.assign(s, { guesses: l }));
  if (told) { const there = near(all, told); return open_(there.length ? there : all); }
  if (!unsure(all)) return open_(all);
  waits(s, false);
  const known = towns(all), at = { lat: at5(g.lat), lon: at5(g.lon), name: g.name };
  // (of its guesses only those in that town are left. If it named no spot there, it looks once more and knows the town now)
  const said = (t: { name: string; lat: number; lon: number }): void => { const there = near(all, t).filter((x) => x.radius <= 2); finder.clear(); if (there.length) open_(there); else asks(s, undefined, t); };
  const aside = el('p', { role: 'status' });
  remembers = (t) => { if (t.kind === 'country' || t.kind === 'region') aside.textContent = 'That is a little wide. Do you remember a town, an island or a trail?'; else said(t); };
  finder.ask('Town, island or trail');
  lying.replaceChildren(el('h2', {}, 'Do you remember the town?'), aside, ...(known.length ? [el('div', { class: 'towns' }, ...known.map((t) => el('button', { type: 'button', class: 'town', onclick: () => said({ name: t.name, lat: t.guess.lat, lon: t.guess.lon }) }, t.name)))] : []),
    el('p', {}, word('I don\u2019t remember', () => open_(all))));
  aside.textContent = known.length > 1 ? 'Pick one, or type a town, an island or a trail.' : 'Your AI isn\u2019t sure. A town, an island or a trail is enough.';
  dispatchEvent(new Event('resize'));
  earth.look(at);
  void ready(at);
  if (!matchMedia('(pointer: coarse)').matches) finder.field.focus({ preventScroll: true });
}
/** Nobody remembers where: the visitor's own AI is asked. The page only hands over the question; the photo goes there by the visitor's hand or not at all. */
function asks(s: Shot, /** the place it named before, to be held against a map of it */ named?: Guess, /** what the visitor remembers */ town?: { name: string; lat: number; lon: number }): void {
  const back = () => waits(s), aside = el('p', { class: 'aside', role: 'status' }), map = el('button', { type: 'button', class: 'main', disabled: true }, 'Drawing the map');
  // (behind the preview's door nobody's AI could fetch them: the same files from the repository then)
  let asked = question(/\.workers\.dev$/.test(location.hostname) ? 'https://raw.githubusercontent.com/riddlejack/Archipelago/main/tools/spot/' : new URL('spot/', location.href).href, town);
  if (named) void closer(named, s.eyed, AbortSignal.timeout(30000)).then(({ picture, words }) => {
    asked = onMap(words, named.hand ? Math.round(named.radius * 10) * 100 : undefined);
    // (a drawn map can also be dragged into the chat, or saved)
    const name = 'map.png', url = URL.createObjectURL(picture), save = () => { el('a', { href: url, download: name }).click(); map.textContent = 'Saved as map.png'; };
    map.replaceWith(el('img', { class: 'map', src: url, alt: 'The map for your AI' }), map);
    map.disabled = copy.disabled = false;
    map.textContent = 'Copy the map';
    map.onclick = () => { void navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]).then(() => { map.textContent = 'Copied. Copy it again'; }, save); };
  }).catch(() => { map.textContent = 'The map didn\u2019t come'; });
  const copy = el('button', { type: 'button', class: 'main', onclick: () => { void navigator.clipboard.writeText(asked).then(() => { copy.textContent = 'Copied. Copy it again'; }, () => { field.value = asked; field.select(); aside.textContent = 'Copy it from the field above, then empty the field.'; }); } }, 'Copy the question');
  const read = (): void => {
    const all = places_(field.value);
    if (all === 'ask') {
      back();
      lying.querySelector('p')!.textContent = 'Your AI would rather not guess, because this is mainly a picture of a person or was taken indoors. Roughly where was this?';
      lying.querySelector('.main')!.remove();
      finder.field.focus({ preventScroll: true });
      return;
    }
    if (!all) { aside.textContent = field.value.trim() ? 'There is no place in that. It needs the lines that begin with PLACE.' : ''; return; }
    if (now) home();
    const told_ = eyed(field.value);
    if (named && !told_.line.length && s.eyed) told_.line = s.eyed.line;
    which(Object.assign(s, { eyed: { ...s.eyed, ...told_ } }), [...all, ...(named ? (s.guesses ?? []).filter((g) => !all.some((n) => metres(n, g) < 1000 * g.radius)) : [])].slice(0, 5), town); // (the same photo, not a copy: the page lets go of the picture of any other)
  };
  const field = el('textarea', { rows: '3', 'aria-label': 'What your AI answered', placeholder: 'Paste its answer here', oninput: read });
  if (named) lying.replaceChildren(el('h2', {}, 'Show it the map'), el('p', {}, 'With a map your AI can often find the very corner. Paste both into the same chat, and its answer here. ', word('Back', back)), el('div', { class: 'both' }, map, copy), field, aside);
  else if (town) lying.replaceChildren(el('h2', {}, `So it\u2019s ${town.name.split(',')[0]}`), el('p', {}, 'Tell your AI that, in the same chat. It can look for the very spot now. ', word('Find it on the map myself', () => go({ name: town.name, lat: town.lat, lon: town.lon }, '', Object.assign(s, { guesses: undefined }))), ' or go ', word('back', back)), copy, field, aside);
  else lying.replaceChildren(el('h2', {}, 'Ask your AI'), el('p', {}, 'Claude, ChatGPT or any other AI that sees pictures can often tell. Give it your photo with this question, and paste back what it says. Your photo goes to them then. We never get it. ', word('Back', back)), copy, field, aside);
  document.body.toggleAttribute('data-asks', true);
  dispatchEvent(new Event('resize'));
  copy.disabled = !!named;
  (named ? field : copy).focus({ preventScroll: true });
}
for (const k of ['dragenter', 'dragover', 'dragleave', 'drop'] as const) addEventListener(k, (e) => {
  if (!e.dataTransfer?.types.includes('Files')) return;
  e.preventDefault();
  document.body.toggleAttribute('data-lid', k === 'dragenter' || k === 'dragover');
  const f = k === 'drop' ? e.dataTransfer.files[0] : null;
  if (f) void lay(f);
});

if (live) void brought().then(lay, () => say('The photo didn\u2019t come. Put it in here.'));

function mine(): void {
  if (!navigator.geolocation) return say('This browser can\u2019t tell where you are. Type your street instead.');
  say('Asking your browser where you are');
  navigator.geolocation.getCurrentPosition((p) => go({ name: '', lat: p.coords.latitude, lon: p.coords.longitude }, '', undefined, 'now'), () => say('Your browser wouldn\u2019t say where you are. Type your street instead.'), { timeout: 12000, maximumAge: 600000 });
}

// ---------------------------------------------------------------- addresses

const anchor = () => app?.doc.anchor ?? now?.spot ?? { lat: 0, lon: 0 };
/** The address that opens this place again. */
function address(a: App | null): string {
  const u = new URL(location.href), p = a?.doc.anchor ?? now?.spot;
  u.hash = '';
  for (const k of [...u.searchParams.keys()]) if (['at', 'name', 'ride', 'when'].includes(k)) u.searchParams.delete(k);
  const keep = u.searchParams.toString();
  u.search = '';
  const when = a ? a.weather && a.now ? new Date(a.now.ms + a.offset(a.now.ms) * 3.6e6).toISOString().slice(0, 16) : '' : now?.when;
  if (!p) return u.href + (keep ? `?${keep}` : '');
  return `${u.href}?at=${at5(p.lat)},${at5(p.lon)}${now?.spot.name ? `&name=${encodeURIComponent(now.spot.name).replace(/%20/g, '+').replace(/%2C/g, ',')}` : ''}${when ? `&when=${when}` : ''}${keep ? `&${keep}` : ''}`;
}
stage.address = (a) => address(a);

function route(): void {
  const u = new URLSearchParams(location.search), a = u.get('at')?.split(',').map(Number);
  if (a && a.length >= 2 && Math.abs(a[0]) <= 85 && Math.abs(a[1]) <= 180) {
    const s = { name: plain(u.get('name')), lat: a[0], lon: a[1] };
    if (now && Math.abs(now.spot.lat - s.lat) + Math.abs(now.spot.lon - s.lon) < 2e-5) return;
    void open(s, '', location.hash, undefined, known(u.get('when')));
  } else if (now) void leave();
}
addEventListener('popstate', route);

function go(s: Spot, where = '', photo?: Shot, when?: string): void {
  if (Math.abs(s.lat) > 85) return say('That is too close to the pole. The maps stop before it.');
  if (!photo && waiting) { photo = waiting.old ? { ...waiting, bearing: null, fov: null, ms: null, clock: null } : waiting; waiting = null; } // (what a camera writes into a picture of a print is about the camera, not the print)
  const spot = { name: plain(s.name), lat: at5(s.lat), lon: at5(s.lon) }, was = now;
  now = { spot, when } as Going;
  const to = address(null);
  now = was;
  history.pushState(null, '', to);
  void open(spot, where, '', photo, when);
  waits(null);
}
function home(): void {
  const u = new URL(location.href);
  u.hash = '';
  for (const k of ['at', 'name', 'ride', 'when']) u.searchParams.delete(k);
  history.pushState(null, '', u);
  void leave();
}

// ---------------------------------------------------------------- on the way

const row = (part: string, text: string, done: boolean): void => {
  let li = [...receipt.children].find((c) => (c as HTMLElement).dataset.part === part) as HTMLElement | undefined;
  if (!li) { li = el('li', { 'data-part': part }, el('b', {}, PARTS[part as Step['part']] ?? 'Weather'), el('span', {})); receipt.append(li); }
  if (text) li.lastElementChild!.textContent = text;
  li.toggleAttribute('data-done', done);
};
let far = 0, original: HTMLElement | null = null;
/** How far along, 0 to 1: it only ever goes on. */
const along_ = (v: number) => { far = Math.max(far, v); bar.style.transform = `scaleX(${far.toFixed(4)})`; plate.far(far); now?.reveal?.along(far); };

async function open(spot: Spot, where: string, hash: string, photo?: Shot, when?: string, again?: string): Promise<void> {
  now?.stop.abort();
  if (now?.shot && now.shot !== photo) URL.revokeObjectURL(now.shot.url);
  original?.remove();
  original = null;
  const stop = new AbortController(), me: Going = (now = { spot, where, stop, world: null, work: null, shot: photo, when }), gone = () => now !== me;
  early();
  put(false);
  finder.clear();
  better.clear();
  app = null;
  stage.close();
  plate.clear();
  receipt.replaceChildren();
  acts.replaceChildren(word('Choose another place', () => home()), ...(photo?.placed && !photo.pose ? [word('It wasn\u2019t taken here', () => { home(); waits({ ...photo, placed: false, old: true }); })] : []));
  kind.textContent = '';
  state.textContent = again ?? '';
  far = 0; bar.style.transform = 'scaleX(0)';
  goingName.textContent = spot.name || `${Math.abs(spot.lat).toFixed(4)}° ${spot.lat < 0 ? 'S' : 'N'}, ${Math.abs(spot.lon).toFixed(4)}° ${spot.lon < 0 ? 'W' : 'E'}`;
  goingName.toggleAttribute('data-spot', !spot.name);
  goingWhere.textContent = [where, when ? written(when) : '', photo?.whose ?? (photo?.placed ? 'Where your photo says it was taken' : '')].filter(Boolean).join(', ');
  document.title = `${goingName.textContent} · Photocopy`;
  be('going');
  (document.activeElement as HTMLElement | null)?.blur?.();
  goingName.focus({ preventScroll: true });
  earth.asleep = false;
  const fall = earth.down(spot, across(), !places.world(spot)?.picture || !!photo && !photo.placed); // (somebody who has to show where the photo was taken needs the map)
  const layer = document.getElementById('reveal')!, reveal = photo ? begin({
    shot: photo, spot, layer, signal: stop.signal, globe: earth, name: () => goingName.hasAttribute('data-spot') ? '' : goingName.textContent ?? '', finished: () => !!me.world, home: () => home(),
    begin: photo.placed || !roomy ? undefined : (at) => (me.begun ??= new Begun(at.lat, at.lon, stop.signal, (how) => guessed(me, at, how), (f) => { if (f) void forget(f); })),
    elsewhere: photo.pose ? undefined : photo.placed ? () => { home(); waits({ ...photo, placed: false, old: true }); } : () => { home(); photo.guesses = photo.eyed = photo.second = undefined; waits(photo, false); },
    closer: photo.guesses && photo.guesses[0].radius > NEAR && photo.guesses[0].radius <= 10 ? (at) => { const g: Guess = at ? { lat: at.lat, lon: at.lon, radius: at.km, chance: 1, hand: true, name: goingName.hasAttribute('data-spot') ? '' : goingName.textContent ?? '' } : photo.guesses![0]; home(); waits(photo); asks(photo, g); } : undefined,
    called: (name) => { spot.name = plain(name); goingName.textContent = spot.name; goingName.removeAttribute('data-spot'); document.title = `${spot.name} · Photocopy`; },
    own: photo.outside ? () => pick.click() : undefined,
  }) : null;
  if (reveal) me.reveal = reveal;
  stop.signal.addEventListener('abort', () => { layer.replaceChildren(); document.body.removeAttribute('data-reveal'); });
  document.body.toggleAttribute('data-reveal', !!reveal);
  // (when a photo's place got how far, seconds from the photo: site/tools/photo.mjs keeps it)
  const from_ = performance.now(), course: Record<string, number> = {}, passes = (k: string): void => { course[k] = +((performance.now() - from_) / 1000).toFixed(2); };
  try {
    if (again) { await wait(1500); if (gone()) return; } // (the browser needs a moment to find the card again)
    await places.ready;
    if (reveal && !photo!.placed) {
      const at = await reveal.spot;
      if (gone()) return;
      passes('spot');
      if (at) { spot.lat = at5(at.lat); spot.lon = at5(at.lon); }
      // (it lies in the copy that is begun already: that one's middle is this one's)
      if (at && me.begun?.holds(at, 0.01) && !places.world(spot)) { spot.lat = me.begun.lat; spot.lon = me.begun.lon; }
      else if (me.begun) { me.begun.drop(); me.begun = undefined; stage.anew(); }
      if (at) history.replaceState(null, '', address(null));
    }
    me.world = places.world(spot);
    if (!me.world && !me.begun) void weathered(me, spot).catch(() => undefined);
    me.work = places.work(spot);
    if (me.work && !spot.name) { spot.name = plain(me.work.name); goingName.textContent = spot.name; goingName.removeAttribute('data-spot'); }
    kind.textContent = me.world ? me.world.begun ? 'Not finished yet' : 'Finished' : 'A rough copy, made on the spot';
    await Promise.race([tried, wait(600)]); // (who comes by a link is here before the graphics card has been tried)
    if (gone()) return;
    if (!me.world) stage.early();
    if (!me.begun) ahead(SHADERS, me.world ? me.world.id : 'draft');
    // what it will look like lies on the glass meanwhile, and nothing of the globe is drawn any more
    const shows = me.world?.picture ? plate.lay(me.world.picture, me.world.sharp).then((ok) => { if (ok && !gone()) earth.asleep = true; else if (!gone()) void earth.down(spot, across()); return ok && !gone(); }) : Promise.resolve(false);
    // of a rough copy there is a paper model long before it is made: the plan folds up into it
    const rise = (me.rise = me.world || photo ? null : new Rise(across(), stop.signal));
    if (rise) { laid.append(rise.root); void rise.there.then((ok) => { if (ok && !gone()) earth.asleep = true; }); }
    if (me.world && reveal) void onPaper(me);
    const files = me.world ? me.world.path : await (me.begun ? wanted(me, me.begun) : making(me, rise));
    if (gone()) return;
    passes('made');
    if (!me.world) along_(0.72);
    state.textContent = me.world ? 'Opening it' : 'Putting it together';
    const held = rise?.hold() ?? null;
    void held?.then((p) => { if (!p) earth.asleep = false; });
    const next = stage.first(files, `${spot.lat},${spot.lon}`);
    next.frame.title = `${goingName.textContent} in 3D`;
    next.frame.tabIndex = 0;
    Object.assign(next.frame.style, { opacity: '1', zIndex: '0', transition: 'transform .34s cubic-bezier(.2,.8,.2,1)' });
    let stops!: (e: Error) => void, was = '', same = 0;
    const stands = new Promise<never>((_, no) => { stops = no; });
    const watch = setInterval(() => {
      const a = (next.frame.contentWindow as unknown as { photocopy?: App & { /** how much of it is put up, 0 to 1 */ raised?: number } } | null)?.photocopy, src = a?.src, from = me.world ? 0 : 0.72;
      if (!src?.total) return;
      // (nothing more has come, and nothing more was put up, for forty seconds in which the page had its hands free: it won't get any further. Counted, so that a computer that is busy is not cut short.
      // A weak card makes its shaders for more than a minute while the page itself is idle: as long as it is at that, three minutes. And so where the page
      // can't be told what the card is at, without WebGPU: on a slow machine Times Square was given up at 0.4 while its shaders were still being made)
      const card = a?.atWork ?? ((a?.renderer?.backend as { isWebGLBackend?: boolean } | undefined)?.isWebGLBackend ? '' : null), is = `${src.done} ${src.total} ${a?.raised} ${card}`;
      if (is !== was) { was = is; same = 0; } else if (!document.hidden && ++same > (card === null ? 80 : 360)) stops(new Error('it came to a stop'));
      const got = src.done / Math.max(src.total, 30), up = a?.raised ?? 0;
      along_(from + (0.97 - from) * (0.6 * got + 0.4 * up));
      if (me.world) state.textContent = src.done < src.total ? `${src.done} of ${src.total} parts are here, ${(src.bytes / 1e6).toFixed(0)} MB` : 'All of it is here. Your computer is putting it up';
    }, 500); // (each change of the page waits for a card that is busy with the place)
    const a = await Promise.race([next.app, stands]).finally(() => clearInterval(watch));
    if (gone()) return;
    if (!a?.show) throw new Error(stage.trouble || 'The place did not open.');
    app = a;
    a.onLost = () => lost(a);
    dress(next.frame);
    // a finished place opens in the very picture that lies there; anything else under the plan of its streets
    const there = !photo && (await shows) && entrance(a, hash);
    reveal?.face(a);
    passes('open');
    const paper = await held;
    if (gone()) return;
    if (paper) a.show.rig.set(paper, 'stand');
    else if (!there && !reveal) overhead(a, across(), spot);
    if (photo?.clock) { const c = Date.parse(`${photo.clock}Z`); photo.ms = c - a.offset(c) * 3.6e6; } // the clock on the wall there
    // (many a camera's clock was never set, or stands on another continent's time: what is bright was not taken at night, and gets the noon of that day)
    if (photo?.ms && sun(spot.lat, spot.lon, photo.ms).alt < -4 && (await light(photo.url).catch(() => 90)) > 125) { const h = 3.6e6, off = a.offset(photo.ms) * h; photo.ms = Math.floor((photo.ms + off) / (24 * h)) * 24 * h + 12 * h - off; }
    // (and what is dark was not taken at noon)
    if (photo && !photo.ms && !me.when && !photo.old && (await light(photo.url).catch(() => 90)) < 40) a.show.hour(21.5);
    // the weather of the day that was asked for, or of the day of the photo, is there before the lamp passes
    const day = me.when ?? (photo?.ms && photo.ms > Date.UTC(1940, 0, 10) && photo.ms < Date.now() ? new Date(photo.ms + a.offset(photo.ms) * 3.6e6).toISOString().slice(0, 16) : '');
    if (day) {
      row('weather', '', false);
      const [had, { words }] = await Promise.all([a.show.date(day), import('../../viewer/src/weather')]);
      if (gone()) return;
      row('weather', had && a.now ? Object.values(words(a.now, a.show.ui.miles)).slice(0, 2).join(', ') : 'No record of that day', had);
    }
    // the plants, the cars and the people wait behind the lamp: made while it passes, they held it up for more than a second
    let passed = (): void => {};
    if (!reveal) a.curtain = new Promise<void>((f) => { passed = f; });
    passes('weather');
    await a.whole();
    passes('whole');
    along_(1);
    await fall;
    if (paper) await rise!.stands;
    if (gone()) return;
    a.run();
    me.where ||= [a.doc.place.locality ?? a.doc.place.park ?? a.doc.place.county, a.doc.place.region, a.doc.place.country].filter((v, i, l) => v && v !== spot.name && !spot.name.endsWith(`, ${v}`) && l.indexOf(v) === i).join(', ');
    title();
    if (reveal) console.debug('course:', JSON.stringify({ begun: !!me.begun, ...course }));
    if (reveal) await reveal.meet({ app: a, frame: next.frame, uncover: () => { put(true); plate.clear(); } });
    else await cross();
    passed();
    rise?.end();
    if (gone()) return;
    if (reveal) { layer.replaceChildren(); document.body.removeAttribute('data-reveal'); }
    be('there');
    next.frame.style.pointerEvents = 'auto';
    next.frame.contentWindow?.focus();
    const led = new URLSearchParams(location.search).get('ride');
    if (photo) page.append(original = print(photo, reveal?.pose ? () => reveal.again() : undefined));
    if (!reveal) await land(a, hash, me.work, photo ? { pose: photo.placed ? stand(a, photo) : null, ms: photo.ms, vfov: lens(photo) } : null, there);
    if (gone()) return;
    better.reach();
    if (led !== null) await a.show.mountUp(led === 'led');
  } catch (e) {
    if (!gone() && !(/graphics card was lost/.test(String(e)) && lighter(me)) && !(/came to a stop/.test(String(e)) && afresh(me))) trouble(e, me);
  }
}

/** A finished place has no draft; the paper that a photo is lined up on is made for it all the same, and nothing more than that. */
async function onPaper(me: Going): Promise<void> {
  const enough = new AbortController(), parts = new Set<string>();
  await draft(me.spot.lat, me.spot.lon, { signal: AbortSignal.any([me.stop.signal, enough.signal]), onPaper: (p) => { me.reveal!.paper(p); for (const k of Object.keys(p)) parts.add(k); if (parts.has('houses') && parts.has('far') && parts.has('marks')) enough.abort(); } }).catch(() => undefined);
}

/** Whether there is room to make a copy while the photo is still being looked at: both ask much of a computer. Switch: ?begun=off, and on for any computer. */
const roomy = ((): boolean => {
  const { connection: line, deviceMemory: gb = 8 } = navigator as Navigator & { connection?: { saveData?: boolean }; deviceMemory?: number }, said = q.get('begun');
  return said ? said === 'on' : !line?.saveData && gb >= 8 && (navigator.hardwareConcurrency || 2) >= 8 && !matchMedia('(pointer: coarse)').matches;
})();
/** The copy round a spot that was only guessed so far (begun.ts). */
async function guessed(me: Going, at: { lat: number; lon: number }, how: Making): Promise<Record<string, string>> {
  await Promise.all([places.ready, Promise.race([tried, wait(600)])]);
  if ((stage.less && q.get('begun') !== 'on') || places.world(at)) throw new Error('better made when the spot is known');
  if (how.signal.aborted) throw new DOMException('', 'AbortError');
  void weathered(me, at).catch(() => undefined);
  stage.early();
  ahead(SHADERS, 'draft');
  return making(me, null, how, at);
}
/** ... and once that was the spot. */
async function wanted(me: Going, begun: Begun): Promise<Record<string, string>> {
  await kept();
  begun.hear((p) => { if (now === me) me.reveal?.paper(p, true); });
  begun.keep(me.reveal?.tops);
  const files = await begun.files;
  if (files || now !== me) return files ?? {};
  stage.anew(); // (it came to nothing: once more, as if there had been none)
  return making(me, null);
}

/** The weather of the photo's day, or of the day that was asked for, is asked for along with the maps: the copy asks once more when it stands, and has it from the browser's own store. */
async function weathered(me: Going, { lat, lon }: { lat: number; lon: number }): Promise<void> {
  const clock = me.when ? `${me.when.length === 10 ? `${me.when}T12:00` : me.when}Z` : me.shot?.clock ? `${me.shot.clock}Z` : '', ms = clock ? Date.parse(clock) - Math.round(lon / 15) * 3.6e6 : me.shot?.ms ?? NaN;
  if (!(ms > Date.UTC(1940, 0, 10) && ms < Date.now())) return;
  const { Weather } = await import('../../viewer/src/weather');
  await Weather.load({ anchor: { lat, lon } } as WorldDoc, null as never, ms); // (none of its files is a world's own: that is asked of a finished one alone, by `year`)
}

/** Have the draft made, and say what is found as it is found. */
async function making(me: Going, rise: Rise | null, how?: Making, at: { lat: number; lon: number } = me.spot): Promise<Record<string, string>> {
  const did = new Map<string, number>(), all = Object.keys(PARTS).length;
  const show = how?.show ?? ((f: () => void) => f()), on = (): boolean => now === me && !how?.signal.aborted;
  // (a maker of which nothing at all is heard for two minutes won't be done any more: begun once more, as a place that comes to a stop while it is put up, and counted like that)
  // (one that was begun on a guess waits for the spot, and somebody may look for that on the map as long as they like)
  let quiet = 0, asked = !how, stops!: (e: Error) => void;
  show(() => { state.textContent = 'Making it now'; quiet = 0; asked = true; });
  const silent = new Promise<never>((_, no) => { stops = no; }), watch = setInterval(() => { if (asked && !document.hidden && !stopped && ++quiet > 240) stops(new Error('it came to a stop')); }, 500);
  return Promise.race([silent, draft(at.lat, at.lon, {
    ...told({ ...me.spot, lat: at.lat, lon: at.lon }), ...(how ? { trial: true, later: how.later, signal: how.signal } : { tops: me.reveal?.tops, signal: me.stop.signal }),
    onKit: (c) => { quiet = 0; if (on()) stage.soon(c); },
    onPaper: how ? how.paper : me.reveal || rise ? (p) => { quiet = 0; if (now === me) (me.reveal ? me.reveal.paper(p) : rise!.add(p)); } : undefined,
    ...(stage.waits && !stopped && !new URLSearchParams(location.search).has('whole') ? { onLies: (f) => { quiet = 0; if (on()) stage.lies(f); }, onPiece: (f, doc) => { quiet = 0; if (on()) stage.piece(f, doc); } } : {}),
    onStep: (s) => {
      quiet = 0;
      if (!on()) return;
      did.set(s.part, Math.max(did.get(s.part) ?? 0, s.done));
      const got = [...did.values()].reduce((a, b) => a + b, 0) / all;
      show(() => {
        along_(0.7 * got);
        if (s.name && !me.spot.name) { me.spot.name = plain(s.name); goingName.textContent = me.spot.name; goingName.removeAttribute('data-spot'); }
        if (s.say) row(s.part, s.say, s.done >= 1);
      });
    },
  })]).finally(() => clearInterval(watch));
}
stage.draft = async (lat, lon) => {
  const s = { lat: at5(lat), lon: at5(lon) };
  return places.world(s)?.path ?? draft(s.lat, s.lon, { stories: places.stories(s) });
};
stage.onDone = (f) => void forget(f);
stage.onOver = (a) => {
  app = a;
  a.onLost = () => lost(a);
  original?.remove();
  original = null;
  const s = a.doc.anchor;
  if (stage.shown) dress(stage.shown);
  now = { spot: { name: '', lat: s.lat, lon: s.lon }, where: a.doc.place.country ?? '', stop: new AbortController(), world: places.world(s), work: places.work(s) };
  now.spot.name = plain(now.work?.name ?? (spoken(a.doc.place) || (a.doc.title ?? '')));
  history.replaceState(null, '', address(a));
  title();
  better.clear();
};

let gaveUp = false;
const tried = weak().then((w) => { stage.less ||= w; }, () => undefined);
/** Open a place again with less on the card, if that has not been tried in this visit. */
function lighter(me: Going): boolean {
  if (gaveUp) return false;
  gaveUp = stage.less = true;
  console.warn('the graphics card was lost: the place is opened again with less on it');
  void open(me.spot, me.where, location.hash, me.shot, me.when, 'Your graphics card gave up on it. Opening it again, with less to draw');
  return true;
}

/** Open a place that came to a stop once more, all of it at once and not piece by piece. */
let stopped = false;
function afresh(me: Going): boolean {
  if (stopped) return false;
  stopped = true;
  console.warn('the place came to a stop: it is begun once more');
  void open(me.spot, me.where, location.hash, me.shot, me.when, 'It got stuck. Starting over');
  return true;
}

/** The graphics card let go of the place one was in. The first time it is opened again by itself, at the same view and with less on the card; after that whoever
 *  looks on decides. */
function lost(a: App): void {
  if (app !== a || !now) return;
  const u = new URL(address(a));
  if (document.body.dataset.at === 'there' && a.show) u.hash = a.show.view;
  history.replaceState(null, '', u);
  original?.remove();
  original = null;
  if (lighter(now)) return;
  put(false);
  be('going');
  trouble(new Error('The graphics card was lost.'), now);
}

function trouble(e: unknown, me: Going): void {
  if (!(e instanceof Rest)) console.error(e);
  const why = e instanceof Error ? e.message : String(e), shows = !!document.createElement('canvas').getContext('webgl2'), busy = /fetch|network|load failed|no answer|\b(403|404|429|5\d\d)\b/i.test(why), rests = e instanceof Rest;
  stage.close();
  app = null;
  me.reveal?.end();
  if (me.world) { plate.clear(); earth.asleep = false; void earth.down(me.spot, across()); }
  state.textContent = !navigator.onLine ? 'You are offline, and the maps have to be downloaded.'
    : !shows ? 'This browser can’t draw 3D: WebGPU and WebGL 2 are both missing or turned off. A recent Chrome, Edge, Firefox or Safari will work.'
    : rests ? (e.until ? `That’s a lot of places in an hour. The maps are free for everybody, so there’s a limit. You can copy more from ${new Date(e.until + 6e4).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : 'Rough copies are resting for now: more people came than the open maps can take.')
    : busy ? 'The open maps this is copied from are busy right now.'
    : /memory|device|lost|allocation/i.test(why) ? 'The graphics card stopped drawing this place. It may have run out of room, and closing other tabs often helps.'
    : `Couldn’t make this place. ${why.slice(0, 160)}`;
  bar.style.transform = 'scaleX(0)';
  // (what is finished needs none of those maps)
  const near = shows && (rests || busy) && navigator.onLine && !me.world ? places.near(me.spot, 3) : [];
  if (near.length) state.append(' These places are finished, and open all the same:', el('span', { class: 'open' }, ...near.map((w) => word(plain(w.name), () => go({ name: plain(w.name), lat: w.at[0], lon: w.at[1] })))));
  acts.replaceChildren(...(shows && !(rests && !e.until) ? [word('Try again', () => { now = null; void open(me.spot, me.where, location.hash, me.shot, me.when); })] : []), word('Choose another place', () => home()));
}

// ---------------------------------------------------------------- the lamp

/** The glass is lifted from the bottom upward behind the lamp, and what lay on it as a drawing stands there. */
async function cross(): Promise<void> {
  const ms = calm ? 1 : 1000, how: KeyframeAnimationOptions = { duration: ms, easing: 'cubic-bezier(.45,.05,.4,1)', fill: 'forwards' };
  document.body.setAttribute('data-crossing', '');
  // the glass goes up and what lies on it goes down as much, so that only its edge is seen to move. All three are layers the browser moves by itself,
  // however busy the page is with the place, and on one clock: the edge never leaves the lamp
  const all = [glass.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], how), laid.animate([{ transform: 'none' }, { transform: 'translateY(100%)' }], how), lamp.animate([{ transform: 'translateY(100vh)' }, { transform: 'none' }], how)];
  await Promise.all(all.map((a) => a.finished)).catch(() => {});
  put(true);
  for (const a of all) a.cancel();
  plate.clear();
  document.body.removeAttribute('data-crossing');
}
/** The glass with the globe on it: away, or back. */
function put(away: boolean): void { glass.style.visibility = away ? 'hidden' : ''; earth.asleep = away; if (!away) dispatchEvent(new Event('resize')); }

async function leave(): Promise<void> {
  original?.remove();
  original = null;
  const was = app?.doc.anchor ?? now?.spot;
  now?.stop.abort();
  now = null;
  better.clear();
  document.title = TITLE;
  plate.clear();
  if (app && was) earth.cut(was, across());
  app?.halt();
  put(false);
  be('globe');
  if (!calm) await glass.animate([{ opacity: 0 }, { opacity: 1 }], { duration: app ? 420 : 1, easing: 'ease-out' }).finished.catch(() => {});
  if (now) return;
  app = null;
  stage.close();
  await earth.up();
  if (!now) { void ready(); setTimeout(() => void beforehand(), 1500); }
}

// ---------------------------------------------------------------- in the place

/** The viewer's own page, inside this one: its title and its link are here already. */
function dress(f: HTMLIFrameElement): void {
  const d = f.contentDocument;
  if (!d || d.getElementById('framed')) return;
  const s = d.createElement('style');
  s.id = 'framed';
  s.textContent = `@font-face{font-family:Franklin;src:url(${FONT}) format("woff2");font-weight:100 900}
:root{color-scheme:light;--ink:#131313;--dim:#585856;--pane:#f4f4f2;--line:#0000;--lamp:#087a3c}
body{font-family:Franklin,"Helvetica Neue",Arial,sans-serif;font-weight:450}
header,.was{display:none}[data-k="link"],[data-k="receipt"],[data-k="shutter"]{display:none!important}
.dock,.sheet,.toast{background:#f4f4f2;color:#131313;backdrop-filter:none;border:0;border-radius:0}
.dock{padding:0;gap:0;align-items:stretch}.dock>*+*{border-left:1px solid #c9c9c5}.day{padding:12px 14px 10px}
.day output{font-weight:650;font-size:15px}.day input{accent-color:#131313}.day input:focus-visible{accent-color:#087a3c}
.pass{border-radius:0;opacity:1;align-self:center}.pass[aria-pressed="true"],.spot[data-on]{background:#131313;color:#f4f4f2}
.open{height:50px;padding:0 13px 0 17px;border-radius:0;font-weight:650;font-size:15px}.open[aria-expanded="true"]{background:#131313;color:#f4f4f2}
.list{background:#f4f4f2;color:#131313;border:0;border-radius:0;padding:0;font-size:15px}.list>button{border-radius:0;min-height:44px;padding:4px 17px 4px 14px}.list>button+button{border-top:1px solid #dededa}.list>[aria-pressed]::after{font-size:14px;color:#585856}.list>[aria-pressed="true"]::after{color:inherit;font-weight:650}.list>button:hover::after{color:inherit}
.help dt{font-weight:650}.help dd{color:#131313}
.hint{border-radius:0;background:#131313;color:#f4f4f2;padding:8px 14px 9px;text-shadow:none;font-size:15px}.toast{font-size:15px;padding:10px 16px;text-shadow:none}.hint[data-on]~.toast{bottom:calc(var(--foot) + 62px)}
.ways{gap:0}.ways button{height:50px;padding:0 17px 0 13px;border-radius:0;opacity:1;font-weight:650;font-size:15px}.ways button[aria-pressed="true"]{background:#131313;color:#f4f4f2}
.stick,.lift button{border:0;border-radius:0;background:#f4f4f2b8}.stick i{border-radius:0;background:#131313}.lift button{background:#f4f4f2;color:#131313}
.tools{right:14px}.sheet{top:78px;border:0;padding:24px 26px}.sheet h2{font:800 28px/1 Franklin,sans-serif;letter-spacing:-.035em}.sheet h3::before{border-radius:0}
.story{left:auto;right:14px;top:78px;border-radius:0;background:#f4f4f2;color:#131313;padding:16px 18px 18px;font-size:16px}.story b{font-weight:800;font-size:20px;line-height:1.12;letter-spacing:-.02em;margin-bottom:6px}.story small{font-size:14px;opacity:1;color:#585856}
.sky{border:0;border-top:1px solid #dededa;border-bottom:1px solid #dededa;padding:12px 14px 14px}.sky b{font-weight:800;font-size:20px;letter-spacing:-.02em}.sky p{font-size:14px;color:#585856}
.sky input,.sky button{border-radius:0;height:36px;font-size:14px}.sky input{background:#fff;border:1px solid #131313}.sky button{background:#131313;color:#f4f4f2;padding:0 11px}
.surveyed{--c:#131313}.mapped{--c:#585856}.inferred{--c:#8c8c88}.invented{--c:#c9c9c5}
@media(hover:hover){.ways button:hover,.list>button:hover,.open:hover,.pass:hover{background:#131313;color:#f4f4f2}}
@media(max-width:860px){.dash{top:76px}.dock{bottom:8px;max-width:calc(100vw - 16px)}}
@media(max-width:760px){.story{left:8px;right:8px;top:74px;width:auto}.dock{bottom:58px}}
.name,.name.of-spot{color:#131313;background:#f4f4f2;padding:1px 7px 3px;text-shadow:none;font-size:13px;font-weight:650}.name::after{border-color:#f4f4f2}
.marks{mask-image:linear-gradient(#0000 76px,#000 104px)}
[data-side] .dock,[data-side] .hint,[data-side] .toast{left:calc(50% - 215px)}
@media(max-width:1000px){[data-side] .dock,[data-side] .stick,[data-side] .lift,[data-side] .hint{visibility:hidden}}`;
  d.head.append(s);
  const sky = d.querySelector('.sky');
  if (sky) new MutationObserver(() => { if (document.body.dataset.at === 'there') title(); }).observe(sky, { childList: true, characterData: true, subtree: true });
  d.addEventListener('keydown', (e) => { if (e.key === 'Escape' && better.open) better.show(false); if (e.key === 'h' || e.key === 'H') setTimeout(() => document.body.toggleAttribute('data-bare', !d.body.hasAttribute('data-ui'))); });
}

/** Whoever has just pressed something in the strip above is still in the place: the keys that walk and fly go down to it. */
addEventListener('keydown', (e) => {
  const f = stage.shown, t = e.target as HTMLElement, w = f?.contentWindow as (Window & typeof globalThis) | null | undefined;
  if (document.body.dataset.at !== 'there' || !f || !w || better.open || e.metaKey || e.ctrlKey || e.altKey || t.closest('input,textarea,select,dialog')) return;
  if (/^(Tab|Enter|Escape)$/.test(e.key) || (e.code === 'Space' && t.closest('button,a'))) return;
  e.preventDefault();
  f.focus();
  w.document.body.dispatchEvent(new w.KeyboardEvent('keydown', { key: e.key, code: e.code, shiftKey: e.shiftKey, repeat: e.repeat, bubbles: true }));
});

function title(): void {
  const n = now;
  if (!n) return;
  const by = (n.work?.by ?? []).map((b) => plain(b, 39));
  name.textContent = called() || n.where || goingName.textContent;
  document.title = `${name.textContent} · Photocopy`;
  // a draft that has corrections near it has them laid on only once it is rebuilt: who made them is said of finished worlds
  const day = app && stage.shown ? weather(app, stage.shown.contentDocument) : '';
  status.replaceChildren(...(n.world ? [el('b', {}, n.world.begun ? 'Not finished yet' : 'Finished'), by.length ? `, made by ${by.join(', ')}` : ''] : day ? [el('b', {}, 'Rough copy')] : [el('b', {}, 'Rough copy'), el('span', { class: 'wide' }, ', made just now in your browser')]), day);
  if (n.world && n.work) {
    const id = n.work.id;
    void pairs(id, n.world.pairs ?? 0).then((p) => { if (p.length && now === n) status.append(' ', el('button', { type: 'button', class: 'word', onclick: () => compare(name.textContent ?? '', by, p) }, 'Before and after')); });
  }
  also.replaceChildren(...[makers.line(n.spot, go)].filter((l) => l !== null));
  if (!status.querySelector('.credit')) status.append(' ', el('button', { type: 'button', class: 'word credit', onclick: () => about(app?.doc ?? null) }, 'Credits'));
}

/** ". Heavy snow, 27 °F on February 7, 1978", as the viewer's own card has it, while it shows the weather of a day. */
function weather(a: App, d: Document | null): string {
  const sky = d?.querySelector('.sky b')?.textContent, t = a.now?.ms;
  return a.weather && t && sky ? `. ${sky} on ${written(new Date(t + a.offset(t) * 3.6e6).toISOString())}` : '';
}

async function send(): Promise<void> {
  if (!app?.show) return;
  const url = `${address(app)}#${app.show.view}`, touch = matchMedia('(pointer: coarse)').matches;
  history.replaceState(null, '', url);
  if (touch && navigator.share) { try { await navigator.share({ title: document.title, url }); return; } catch (e) { if ((e as Error).name === 'AbortError') return; } }
  say((await clip(url)) ? 'Link to this exact view copied' : 'The address bar now links to this exact view');
}

if (q.has('at')) route();
else {
  if (!matchMedia('(pointer: coarse)').matches) finder.field.focus({ preventScroll: true });
  // (once the globe is there: nobody has typed a name before that)
  // and not while somebody turns it: getting ready stops the page for a moment
  const soon = (tries: number): void => { if (!now) { if (earth.quiet || !tries) void ready(); else setTimeout(() => soon(tries - 1), 300); } };
  setTimeout(() => soon(20), 1200);
  // (and the globe lies still: what takes a place's first visit longest is made meanwhile)
  setTimeout(() => void beforehand(), 2200);
  setTimeout(() => ahead(SHADERS), 2500);
  for (const t of ['pointerdown', 'pointermove', 'wheel'] as const) held.addEventListener(t, (e) => { if (t !== 'pointermove' || e.buttons) rest(700); }, { passive: true });
}
(window as unknown as { photocopySite: unknown }).photocopySite = { earth, stage, better, get app() { return app; }, get rise() { return now?.rise ?? null; } };
