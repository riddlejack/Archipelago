// Local curation page. Every mark is POSTed to the local server, which writes
// review.csv and nothing else. content.json only changes when the pipeline runs.
// Each mark carries the sha256 of the photo this page showed: the server refuses
// it if content.json has moved on to other bytes since, and review.csv keeps it,
// because people and final_confirmed hold only for the file they were marked on.

const CURATION_LABEL = { candidate: 'Candidate', keep: 'Keep', flagship: 'Flagship', reject: 'Reject' };
const PEOPLE_LABEL = {
  '': 'Not set', none: 'No people', strangers: 'Strangers',
  'friends-cleared': 'Friends, cleared', 'friends-uncleared': 'Friends, not cleared',
};
const VERSION_OPTS = [['unconfirmed', 'Not confirmed'], ['final', 'Confirmed final'], ['wrong', 'Wrong version']];
const VERSION_CHANGES = {
  unconfirmed: { final_confirmed: false, wrong_version: false },
  final: { final_confirmed: true, wrong_version: false },
  wrong: { final_confirmed: false, wrong_version: true },
};
const KEYS = { c: 'candidate', k: 'keep', f: 'flagship', r: 'reject' };
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

let state = null;
let filter = 'all';
let instance = 0;
let viewerId = null;
const cards = new Map(); // id -> { card, controls }
let viewerControls = null;

const $ = (id) => document.getElementById(id);

function el(tag, attrs = {}, ...children) {
  const n = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v === null || v === undefined || v === false) continue;
    if (k === 'class') n.className = v;
    else if (k === 'text') n.textContent = v;
    else n.setAttribute(k, v === true ? '' : String(v));
  }
  for (const c of children) if (c !== null && c !== undefined) n.append(c);
  return n;
}

const versionOf = (m) => (m.wrong_version ? 'wrong' : m.final_confirmed ? 'final' : 'unconfirmed');
const versionLabel = (m) => VERSION_OPTS.find(([v]) => v === versionOf(m))[1];

function prettyDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || '');
  return m ? `${Number(m[3])} ${MONTHS[Number(m[2]) - 1]} ${m[1]}` : iso || 'no date';
}

async function api(path, options = {}) {
  const res = await fetch(path, { cache: 'no-store', ...options });
  let body = null;
  try { body = await res.json(); } catch { /* not JSON */ }
  if (!res.ok) throw new Error(body && body.error ? body.error : `${res.status} ${res.statusText}`);
  return body;
}

const view = (id) => state.photos.find((p) => p.id === id);

function matches(p, f = filter) {
  switch (f) {
    case 'all': return true;
    case 'pending': return p.pending.length > 0;
    case 'people-unset': return p.marks.people === '';
    case 'wrong': return p.marks.wrong_version;
    default: return p.marks.curation === f;
  }
}

// ---------- controls (used on each card and in the viewer) ----------

function radioGroup(name, legend, options, onPick) {
  const fs = el('fieldset', { class: 'seg' }, el('legend', { text: legend }));
  const opts = el('div', { class: 'opts' });
  const inputs = [];
  for (const [value, label] of options) {
    const id = `${name}-${inputs.length}`;
    const input = el('input', { type: 'radio', name, id, value });
    input.addEventListener('change', () => { if (input.checked) onPick(value); });
    inputs.push(input);
    opts.append(input, el('label', { for: id, 'data-value': value, text: label }));
  }
  fs.append(opts);
  return {
    fs,
    set(value) { for (const i of inputs) i.checked = i.value === value; },
    disable(b) { fs.disabled = b; },
  };
}

function buildControls(id) {
  const n = ++instance;
  const root = el('div', { class: 'controls' });
  const cur = radioGroup(`cur${n}`, 'Curation',
    state.choices.curation.map((v) => [v, CURATION_LABEL[v] || v]), (v) => save(id, { curation: v }));
  const ver = radioGroup(`ver${n}`, 'Version', VERSION_OPTS, (v) => save(id, VERSION_CHANGES[v]));
  const ppl = radioGroup(`ppl${n}`, 'People in frame',
    [['', PEOPLE_LABEL['']], ...state.choices.people.map((v) => [v, PEOPLE_LABEL[v] || v])],
    (v) => save(id, { people: v }));
  const noteId = `note${n}`;
  const note = el('textarea', { id: noteId, rows: 2, spellcheck: 'true' });
  note.addEventListener('change', () => save(id, { notes: note.value }));
  note.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) note.blur(); });
  const noteLabel = el('label', { class: 'note', for: noteId }, el('span', { text: 'Note (stays in review.csv)' }));
  const status = el('p', { class: 'status' });
  const warn = el('p', { class: 'warn' });
  const err = el('p', { class: 'err', role: 'alert' });
  root.append(cur.fs, ver.fs, ppl.fs, noteLabel, note, status, warn, err);

  return {
    root,
    sync(p) {
      cur.set(p.marks.curation);
      ver.set(versionOf(p.marks));
      ppl.set(p.marks.people);
      if (document.activeElement !== note) note.value = p.marks.notes;
      const a = p.applied;
      const applied = `${CURATION_LABEL[a.curation] || a.curation} · ${versionLabel(a)} · people ${PEOPLE_LABEL[a.people] ? PEOPLE_LABEL[a.people].toLowerCase() : a.people}`;
      status.replaceChildren();
      if (p.pending.length) {
        status.append(el('span', { class: 'pill', text: 'Not applied yet' }),
          ` content.json still has: ${applied}. Run ${state.rerun} to apply.`);
      } else {
        status.append(`content.json: ${applied}`);
      }
      warn.textContent = p.warnings.join(' ');
      warn.hidden = !p.warnings.length;
      const locked = Boolean(state.review_error);
      for (const g of [cur, ver, ppl]) g.disable(locked);
      note.disabled = locked;
    },
    error(msg) { err.textContent = msg || ''; err.hidden = !msg; },
    busy(b) { root.classList.toggle('busy', b); },
  };
}

// ---------- cards ----------

function frameContent(p, sizes, lazy) {
  if (!p.thumb && p.stale_thumb) {
    return el('span', { class: 'missing', text: `Not shown: ${p.stale_thumb}.` });
  }
  if (!p.thumb) {
    return el('span', { class: 'missing', text: `Rendition missing: ${p.missing_thumb}. Run ${state.rerun} to write it.` });
  }
  return el('img', {
    src: p.thumb, srcset: p.srcset, sizes, alt: p.title || p.place,
    width: p.width, height: p.height, loading: lazy ? 'lazy' : null, decoding: 'async',
  });
}

function buildCard(p, index) {
  const card = el('article', { class: 'card', id: `p-${p.id}` });
  const frame = el('button', { type: 'button', class: 'frame', 'aria-label': `Open ${p.title || p.place} larger` },
    frameContent(p, '(max-width: 900px) 100vw, (max-width: 1360px) 50vw, 33vw', index > 5));
  frame.addEventListener('click', () => openViewer(p.id));
  if (!p.thumb) frame.disabled = true;

  const when = el('span', { class: 'when', text: `${prettyDate(p.date)}${p.time ? ` · ${p.time}` : ''}` });
  if (!p.time_corrected) when.append(el('span', { class: 'flag', title: 'Camera clock as recorded; not yet corrected', text: 'camera clock' }));
  const meta = el('div', { class: 'meta' },
    el('div', { class: 'place-line' }, el('h3', { text: p.place }), when),
    p.title ? el('p', { class: 'title', text: p.title }) : null,
    el('p', { class: 'ids' }, el('code', { text: p.id }), ` · ${p.file_name}`));
  if (p.same_frame_as.length) {
    const sf = el('p', { class: 'same' }, 'Same frame, different crop: ');
    p.same_frame_as.forEach((other, i) => {
      if (i) sf.append(', ');
      sf.append(el('a', { href: `#p-${other}`, text: other }));
    });
    meta.append(sf);
  }
  const controls = buildControls(p.id);
  card.append(frame, meta, controls.root);
  cards.set(p.id, { card, controls });
  return card;
}

function renderGrid() {
  const grid = $('grid');
  grid.replaceChildren();
  cards.clear();
  state.photos.forEach((p, i) => grid.append(buildCard(p, i)));
  grid.setAttribute('aria-busy', 'false');
}

function renderFilters() {
  const counts = (f) => state.photos.filter((p) => matches(p, f)).length;
  const defs = [['all', 'All'], ['pending', 'Not applied yet'],
    ...state.choices.curation.map((v) => [v, CURATION_LABEL[v] || v]),
    ['people-unset', 'People not set'], ['wrong', 'Wrong version']];
  const nav = $('filters');
  nav.replaceChildren();
  for (const [f, label] of defs) {
    const b = el('button', { type: 'button', 'aria-pressed': String(filter === f) }, label, el('span', { class: 'n', text: String(counts(f)) }));
    b.addEventListener('click', () => { filter = f; renderFilters(); applyFilter(); });
    nav.append(b);
  }
}

function applyFilter() {
  for (const p of state.photos) cards.get(p.id).card.hidden = !matches(p);
  const shown = state.photos.filter((p) => matches(p)).length;
  $('foot').textContent = shown ? '' : 'No photos match this filter.';
}

function renderHeader() {
  const ps = state.photos;
  const c = (v) => ps.filter((p) => p.marks.curation === v).length;
  const peopleSet = ps.filter((p) => p.marks.people !== '').length;
  $('summary').textContent = `${ps.length} photos · ${state.choices.curation.map((v) => `${c(v)} ${v}`).join(' · ')} · people set on ${peopleSet} of ${ps.length}`;
  const pending = ps.filter((p) => p.pending.length).length;
  const pe = $('pending');
  pe.hidden = !pending;
  pe.replaceChildren();
  if (pending) {
    pe.append(`${pending} photo${pending === 1 ? '' : 's'} marked but not applied yet. Run `,
      el('code', { text: state.rerun }), ' to apply.');
  }
  const generated = state.content_generated_at ? ` (last changed ${state.content_generated_at.replace('T', ' ').replace('Z', ' UTC')})` : '';
  $('where').replaceChildren('Marks save to ', el('code', { text: state.review_path }), ' as you click. ',
    el('code', { text: state.content_path }), `${generated} changes only when `, el('code', { text: state.rerun }), ' runs.');
  const notes = [];
  if (state.review_error) notes.push(`review.csv cannot be read, so marking is off until it is fixed: ${state.review_error}`);
  if (state.withheld) notes.push(`${state.withheld} record${state.withheld === 1 ? ' is' : 's are'} withheld because the source path points into the archive's research folder or outside the archive, or is not a path.`);
  if (state.orphan_rows.length) notes.push(`${state.orphan_rows.length} row${state.orphan_rows.length === 1 ? '' : 's'} in ${state.review_path} belong to photos the pipeline no longer produces; they are kept and not shown.`);
  showBanner(notes.join(' '), state.review_error ? 'error' : 'info');
}

function showBanner(text, kind = 'info') {
  const b = $('banner');
  b.textContent = text || '';
  b.hidden = !text;
  b.dataset.kind = kind;
}

function syncAll() {
  for (const p of state.photos) {
    const c = cards.get(p.id);
    c.controls.sync(p);
    c.card.dataset.curation = p.marks.curation;
    c.card.classList.toggle('is-pending', p.pending.length > 0);
    c.card.classList.toggle('is-wrong', p.marks.wrong_version);
  }
  if (viewerId && viewerControls) {
    const p = view(viewerId);
    if (p) viewerControls.sync(p);
  }
  renderHeader();
  renderFilters();
  applyFilter();
}

function applyState(next) {
  const sameSet = state && next.photos.length === state.photos.length
    && next.photos.every((p, i) => p.id === state.photos[i].id && p.thumb === state.photos[i].thumb
      && p.sha256 === state.photos[i].sha256 && p.stale_thumb === state.photos[i].stale_thumb);
  state = next;
  if (!sameSet) renderGrid();
  syncAll();
}

// Saves can overlap (a note blurs as a button is clicked). The server applies
// them one at a time; when several were in flight, re-read the state once they
// have all finished instead of trusting whichever response arrived last.
let inflight = 0;
let overlapped = false;

async function save(id, changes) {
  const targets = [cards.get(id)?.controls, viewerId === id ? viewerControls : null].filter(Boolean);
  targets.forEach((t) => { t.busy(true); t.error(''); });
  inflight += 1;
  if (inflight > 1) overlapped = true;
  let next = null;
  try {
    next = await api('/api/marks', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id, sha256: view(id).sha256, changes }),
    });
  } catch (e) {
    targets.forEach((t) => t.error(`Not saved: ${e.message}`));
  } finally {
    inflight -= 1;
    targets.forEach((t) => t.busy(false));
  }
  if (inflight > 0) return;
  if (overlapped || !next) {
    overlapped = false;
    await load(); // puts every control back to what review.csv holds
  } else {
    applyState(next);
  }
}

async function load() {
  try {
    applyState(await api('/api/state'));
  } catch (e) {
    $('summary').textContent = '';
    showBanner(`Could not load the curation state: ${e.message}`, 'error');
  }
}

// ---------- viewer ----------

function openViewer(id) {
  const dlg = $('viewer');
  const p = view(id);
  if (!p) return;
  viewerId = id;
  $('viewer-figure').replaceChildren(frameContent(p, '(min-width: 900px) calc(100vw - 380px), 100vw', false));
  $('viewer-place').textContent = p.place;
  $('viewer-meta').textContent = [p.title, `${prettyDate(p.date)}${p.time ? ` · ${p.time}` : ''}`, p.id].filter(Boolean).join(' · ');
  viewerControls = buildControls(id);
  $('viewer-controls').replaceChildren(viewerControls.root);
  viewerControls.sync(p);
  const list = state.photos.filter((q) => matches(q) || q.id === id);
  $('viewer-count').textContent = `${list.findIndex((q) => q.id === id) + 1} of ${list.length}`;
  if (!dlg.open) dlg.showModal();
}

function step(dir) {
  const order = state.photos;
  let i = order.findIndex((q) => q.id === viewerId);
  for (let n = 0; n < order.length; n++) {
    i = (i + dir + order.length) % order.length;
    if (matches(order[i])) return openViewer(order[i].id);
  }
}

function initViewer() {
  const dlg = $('viewer');
  $('viewer-close').addEventListener('click', () => dlg.close());
  $('viewer-prev').addEventListener('click', () => step(-1));
  $('viewer-next').addEventListener('click', () => step(1));
  dlg.addEventListener('close', () => {
    const id = viewerId;
    viewerId = null;
    viewerControls = null;
    cards.get(id)?.card.querySelector('.frame')?.focus();
  });
  dlg.addEventListener('keydown', (e) => {
    const t = e.target;
    const typing = t instanceof HTMLTextAreaElement;
    const inRadio = t instanceof HTMLInputElement && t.type === 'radio';
    if (typing || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!inRadio && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
      e.preventDefault();
      step(e.key === 'ArrowRight' ? 1 : -1);
    } else if (KEYS[e.key.toLowerCase()] && !state.review_error) {
      e.preventDefault();
      const v = KEYS[e.key.toLowerCase()];
      if (view(viewerId).marks.curation !== v) save(viewerId, { curation: v });
    }
  });
}

// Pick up pipeline runs and hand edits made while the page was open.
document.addEventListener('visibilitychange', () => { if (!document.hidden && state) load(); });
window.addEventListener('focus', () => { if (state) load(); });

initViewer();
load();
