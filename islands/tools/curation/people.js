// The people page (October 12, 2026): the photographs a publish build would refuse because Jack has not said who is
// in them, each with the Mac's suggestion (content/photography/people-suggested.json, people-suggest.py). A mark is
// POSTed to the same endpoint as the curation page, one photograph at a time, with the sha256 of the photo shown, and
// only when he picks it or presses "Save: no people in these". A suggestion alone is never saved.

const LABEL = {
  none: 'No people', strangers: 'Strangers',
  'friends-cleared': 'Friends or family, OK to show', 'friends-uncleared': 'Friends or family, keep off',
};
const OPTS = ['none', 'strangers', 'friends-cleared', 'friends-uncleared'];
const GROUP_OPTS = ['strangers', 'friends-cleared', 'friends-uncleared'];
const $ = (id) => document.getElementById(id);

let state = null; // /api/state
let ids = []; // the photographs this page is for (the suggestion file's)
let suggested = {}; // id -> { suggest, figures, small_figures }
const choice = new Map(); // id -> the answer shown (a saved mark, a pick not yet saved, or the suggestion)
const cards = new Map(); // id -> { root, buttons: Map(value -> button), stateEl }
let busy = false;

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v);
  }
  for (const c of children) n.append(c);
  return n;
}

async function api(path, options = {}) {
  const res = await fetch(path, { cache: 'no-store', ...options });
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw new Error(body && body.error ? body.error : `${res.status} ${res.statusText}`);
  return body;
}

const photo = (id) => state.photos.find((p) => p.id === id);
const saved = (id) => photo(id)?.marks.people || '';

function banner(text) {
  const b = $('banner');
  b.textContent = text;
  b.hidden = !text;
}

async function save(id, value) {
  const c = cards.get(id);
  c.stateEl.textContent = 'Saving…';
  c.stateEl.classList.remove('err');
  try {
    state = await api('/api/marks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, sha256: photo(id).sha256, changes: { people: value } }),
    });
    choice.set(id, value);
  } catch (e) {
    c.stateEl.textContent = `Not saved: ${e.message}`;
    c.stateEl.classList.add('err');
    return false;
  }
  paint(id);
  count();
  return true;
}

function paint(id) {
  const c = cards.get(id);
  const v = choice.get(id) || '';
  const isSaved = saved(id) !== '' && saved(id) === v;
  for (const [value, b] of c.buttons) {
    b.setAttribute('aria-pressed', String(value === v));
    b.classList.toggle('suggested', value === v && !isSaved);
  }
  c.root.classList.toggle('saved', isSaved);
  if (!c.stateEl.classList.contains('err')) c.stateEl.textContent = isSaved ? 'Saved' : v ? 'Suggested' : '';
}

function count() {
  const done = ids.filter((id) => saved(id) !== '').length;
  $('count').textContent = `${done} of ${ids.length} answered`;
  $('done').hidden = done < ids.length;
  const left = ids.filter((id) => suggested[id]?.suggest === 'none' && saved(id) === '' && choice.get(id) === 'none').length;
  $('confirm-none').disabled = busy || left === 0;
  $('confirm-none').textContent = left ? `Save: no people in these ${left}` : 'Saved';
}

function card(id, immediate) {
  const p = photo(id);
  const img = el('img', { src: p.thumb || '', srcset: p.srcset || '', sizes: '240px', alt: p.title || p.place || id, loading: 'lazy' });
  img.addEventListener('click', () => {
    const big = p.srcset.split(', ').map((s) => s.split(' ')[0]).pop();
    $('big-img').src = big;
    $('big').showModal();
  });
  const stateEl = el('span', { class: 'pp-state' });
  const buttons = new Map();
  const opts = el('div', { class: 'pp-opts' });
  for (const v of OPTS) {
    const b = el('button', { type: 'button', 'aria-pressed': 'false', text: LABEL[v] });
    b.addEventListener('click', () => {
      choice.set(id, v);
      if (immediate || v !== 'none' || saved(id) !== '') save(id, v); else { paint(id); count(); }
    });
    buttons.set(v, b);
    opts.append(b);
  }
  const root = el('div', { class: 'pp-card' }, img, el('div', { class: 'pp-meta' }, el('span', { text: `${p.place} · ${p.date}` }), stateEl), opts);
  cards.set(id, { root, buttons, stateEl });
  return root;
}

async function saveMany(list, value) {
  busy = true;
  count();
  let failed = 0;
  for (const id of list) if (!(await save(id, value))) failed += 1;
  busy = false;
  count();
  banner(failed ? `${failed} not saved: see the red lines on their cards.` : '');
}

async function load() {
  try {
    [state, suggested] = await Promise.all([api('/api/state'), api('/api/suggested').then((s) => s.photos || {})]);
  } catch (e) {
    $('count').textContent = '';
    return banner(`Could not load: ${e.message}`);
  }
  ids = Object.keys(suggested).filter((id) => photo(id));
  for (const id of ids) choice.set(id, saved(id) || suggested[id].suggest || '');
  // No one found: one grid, the suggestion shown, saved by the button (a pick of another answer saves at once).
  const none = ids.filter((id) => suggested[id].suggest === 'none');
  $('n-none').textContent = `(${none.length})`;
  $('grid-none').append(...none.map((id) => card(id, false)));
  $('sec-none').hidden = none.length === 0;
  $('confirm-none').addEventListener('click', () =>
    saveMany(none.filter((id) => saved(id) === '' && choice.get(id) === 'none'), 'none'));
  // People found: grouped by trip, each pick saved at once, and a whole trip in one press.
  const found = ids.filter((id) => suggested[id].suggest !== 'none');
  $('n-found').textContent = `(${found.length})`;
  const byTrip = new Map();
  for (const id of found) {
    const t = photo(id).trip || photo(id).place;
    if (!byTrip.has(t)) byTrip.set(t, []);
    byTrip.get(t).push(id);
  }
  for (const [trip, list] of byTrip) {
    const h = el('h3', {}, `${photo(list[0]).place || trip} `, el('span', { class: 'n', text: `(${list.length})` }), el('span', { class: 'all', text: 'all of them:' }));
    for (const v of GROUP_OPTS) {
      const b = el('button', { type: 'button', text: LABEL[v] });
      b.addEventListener('click', () => saveMany(list, v));
      h.append(b);
    }
    $('groups').append(el('div', { class: 'pp-group' }, h, el('div', { class: 'pp-grid' }, ...list.map((id) => card(id, true)))));
  }
  $('sec-found').hidden = found.length === 0;
  for (const id of ids) paint(id);
  count();
  $('big-close').addEventListener('click', () => $('big').close());
  $('big').addEventListener('click', (e) => { if (e.target === $('big')) $('big').close(); });
}

load();
