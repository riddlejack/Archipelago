// The arranging page (README.md): each room's photographs in their rows at true proportions, to drag, resize, crop
// (crop.js) and move from room to room, and its parts and drawn pieces, to move about the room. The rooms are read from their built pages ([data-arrange], Room.astro); every change is saved to the
// review copy's server as it is made, and "Show it in the rooms" builds the real pages with it.
(() => {
  const COL = 1660, PAD = 24, GAP = 12, WINH = 1200; // the photograph column at a 2000 x 1200 window, its margins, a row's gap
  const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const el = (tag, cls, props = {}) => Object.assign(document.createElement(tag), { className: cls ?? '', ...props });
  const copy = (x) => JSON.parse(JSON.stringify(x));
  const S = { rooms: {}, order: [], at: null, photos: {}, held: [], aside: {}, crops: {}, ends: {}, stays: {}, drawn: new Set(), inside: {}, edits: {}, tied: {}, pieces: {}, sel: null, over: false, undo: [], redo: [], z: 0.42, dirty: new Set(), dirtyCrops: new Set(), built: {} };
  // the drawn pieces whose names in the code say little, and what else moves with one
  const NAMES = { wyoming: { opener: 'Opening screen', caterpillar: 'The caterpillar', 'open-ride': 'Open sage, “The ride”', 'breath-a': 'Open sage (a)', 'breath-b': 'Open sage (b)', 'gate-pen': 'The range, drawn', 'open-fire': 'The fire', foot: 'The ending' } };
  const NOTES = { wyoming: { caterpillar: 'The river runs from the top of the room down to him', 'open-fire': 'The sunset begins above it and holds to the foot', 'gate-pen': 'Drawn from the gate’s photograph' } };
  const col = $('[data-col]'), stage = $('[data-stage]'), pick = $('[data-pick]'), status = $('[data-status]');
  const pic = (id, w = 960) => `/photos/${id}/${Math.min(w, S.photos[id]?.big ?? w)}.webp`;
  const ar = (id) => S.crops[id]?.ar ?? S.photos[id].w / S.photos[id].h;
  const pxOf = (id) => S.photos[id].w * (S.crops[id]?.w ?? 1); // its width as the rows show it, the file's pixels
  const geom = (c) => (c ? [c.cx, c.cy, c.w, c.ar, c.a ?? 0, c.t ?? 0, c.flip ? 1 : 0].map((v) => Math.round(v * 1e5) / 1e5).join() : '');

  // --- the model: S.rooms[room].sections = [{ id, label, items: [...] }] -----------------------------------------------
  const cellsOf = (it) => (it.kind === 'photo' ? [it] : it.kind === 'row' ? it.cells : []);
  const idsOf = (it) => (it.kind === 'duo' || it.kind === 'toggle' ? it.ids : cellsOf(it).flatMap((c) => [c.id, c.under?.id].filter(Boolean)));
  const everyId = (r) => S.rooms[r].sections.flatMap((s) => s.items.flatMap(idsOf));
  const where = (id) => {
    for (const r of S.order) for (const [si, s] of S.rooms[r].sections.entries()) for (const [ii, it] of s.items.entries()) { const ci = cellsOf(it).findIndex((c) => c.id === id); if (ci >= 0) return { r, si, ii, ci, it, s }; }
    return null;
  };
  const locked = (id) => S.order.some((r) => S.rooms[r].opener === id);
  const homeOf = (id) => S.order.find((r) => everyId(r).includes(id)) ?? null; // the room whose rows hold it
  const snap = () => ({ rooms: Object.fromEntries(S.order.map((r) => [r, copy(S.rooms[r].sections)])), held: copy(S.held), aside: copy(S.aside), crops: copy(S.crops) });
  const put = (s) => { for (const r of S.order) S.rooms[r].sections = copy(s.rooms[r]); S.held = copy(s.held); S.aside = copy(s.aside); S.crops = copy(s.crops); };
  const change = (fn) => {
    const before = snap();
    fn();
    for (const r of S.order) for (const s of S.rooms[r].sections) s.items = s.items.filter((it) => it.kind !== 'row' || it.cells.length).map((it) => (it.kind === 'row' && it.cells.length === 1 && it.cells[0].id && !it.cells[0].under ? { kind: 'photo', id: it.cells[0].id, ...(it.w ? { w: it.w } : {}), ...(it.align ? { align: it.align } : {}) } : it));
    S.order.forEach(settle);
    if (JSON.stringify(before) === JSON.stringify(snap())) return;
    S.undo.push(before); if (S.undo.length > 200) S.undo.shift(); S.redo = [];
    touched(before); draw(); save();
  };
  const touched = (before) => {
    for (const r of S.order) if (JSON.stringify([before.rooms[r], before.aside[r]]) !== JSON.stringify([S.rooms[r].sections, S.aside[r]])) S.dirty.add(r);
    for (const id of new Set([...Object.keys(before.crops), ...Object.keys(S.crops)])) if (geom(before.crops[id]) !== geom(S.crops[id])) S.dirtyCrops.add(id);
  };
  const step = (from, to) => { if (!from.length) return; const now = snap(); to.push(now); put(from.pop()); touched(now); draw(); save(); };

  // --- parts and drawn pieces (arrange.ts holds the same rules) -----------------------------------------------------------------
  const words = (name) => name.replace(/[-_]+/g, ' ').replace(/^./, (c) => c.toUpperCase());
  const keyOf = (it) => (it.kind === 'slot' ? `slot:${it.name}` : it.kind === 'label' ? `label:${it.text}` : null);
  const isKey = (x) => /^(slot|label):/.test(x ?? '');
  const pieceName = (name) => NAMES[S.at]?.[name] ?? words(name);
  const keyName = (key) => (key.startsWith('slot:') ? pieceName(key.slice(5)) : key.slice(6));
  const whereKey = (key, r = S.at) => { for (const [si, s] of S.rooms[r].sections.entries()) { const ii = s.items.findIndex((it) => keyOf(it) === key); if (ii >= 0) return { r, si, ii, s, it: s.items[ii] }; } return null; };
  const hidden = (it) => it.kind === 'slot' && S.pieces[S.at]?.pieces?.[it.name]?.h === 0; // nothing of its own in the scroll
  /** why a piece stays where it is, or null */
  const pinned = (r, key) => {
    const c = S.rooms[r].coded, has = (s) => s.items.some((it) => keyOf(it) === key);
    if (key === `slot:${S.ends[r]}`) return 'It ends the room, so it stays last';
    const own = S.stays[r]?.[key.slice(5)]; if (key.startsWith('slot:') && own) return `Its scene is ${words(own.id)}’s own, so it goes with that part`;
    if (key.startsWith('slot:') && c.length > 2 && has(c[0])) return 'It belongs to the room’s opening';
    if (key.startsWith('slot:') && c.length > 2 && has(c[c.length - 1])) return 'It belongs to the foot of the room';
    return null;
  };
  /** why a part does not take a photograph (or a piece), or null */
  const shut = (r, s, piece) => {
    const c = S.rooms[r].coded;
    if (s.id === c[c.length - 1].id) return 'The room ends here';
    if (s.id === c[0].id && !c[0].items.some((it) => idsOf(it).length)) return 'The opening screen is whole';
    if (piece && s.id === c[0].id) return 'The opening keeps its own pieces';
    if (piece && s.drawnIn) return 'This part is drawn inside a passage: it takes photographs only';
    return null;
  };
  /** why the parts can't stand in this order, or null */
  const canOrder = (r, ids) => {
    const c = S.rooms[r].coded, by = new Map(c.map((s) => [s.id, s])), out = ids.map((id) => by.get(id));
    const before = (list, id) => { const own = list.filter((s) => !s.drawnIn); return own.slice(0, own.findIndex((s) => s.id === id)).filter((s) => s.ground).pop()?.ground; };
    if (ids[0] !== c[0].id) return `${words(c[0].id)} opens the room, so it stays first`;
    if (ids[ids.length - 1] !== c[c.length - 1].id) return 'The foot of the room stays last';
    if (by.has('ending') && ids[ids.length - 2] !== 'ending') return 'The ending stays last';
    for (const [i, s] of out.entries()) {
      if (s.drawnIn && out.slice(i).find((x) => !x.drawnIn)?.gap !== s.drawnIn) return `${words(s.id)} is drawn in the passage ${words(s.drawnIn).toLowerCase()} and goes with it`;
      if (s.follows && out[i - 1]?.id !== s.follows) return `${words(s.id)} opens out of ${words(s.follows).toLowerCase()}, so it comes straight after it`;
      if (s.fixed && before(out, s.id) === 'light') return `${words(s.id)} has a black ground of its own, so it follows a dark part`;
      if (typeof s.gap === 'string' && before(out, s.id) !== before(c, s.id)) return `The passage into ${words(s.id)} (${words(s.gap).toLowerCase()}) starts from a ${before(c, s.id)} part`;
    }
    return null;
  };
  const orderOf = (r) => S.rooms[r].sections.map((s) => s.id);
  /** the parts as they move: one drawn inside a passage goes with the part the passage comes to, and one a passage opens out of with the part it opens */
  const blocks = (r) => { const out = [], list = S.rooms[r].sections; let b = []; for (const [i, s] of list.entries()) { b.push(s.id); if (!s.drawnIn && list[i + 1]?.follows !== s.id) { out.push(b); b = []; } } if (b.length) out.push(b); return out; };
  const reordered = (r, id, to) => { const bs = blocks(r), [b] = bs.splice(bs.findIndex((x) => x.includes(id)), 1); bs.splice(Math.max(0, to), 0, b); return bs.flat(); };
  const setOrder = (r, ids) => { const by = new Map(S.rooms[r].sections.map((s) => [s.id, s])); S.rooms[r].sections = ids.map((id) => by.get(id)); };
  const nudged = (r, id, d) => { const bs = blocks(r), at = bs.findIndex((x) => x.includes(id)); return at + d < 0 || at + d >= bs.length ? null : reordered(r, id, at + d); };
  /** the room's ending last again, and each scene that stays its part's first or last */
  const settle = (r) => {
    for (const [name, { id, at: end }] of Object.entries(S.stays[r] ?? {})) {
      const at = whereKey(`slot:${name}`, r), s = S.rooms[r].sections.find((x) => x.id === id); if (!at || s.items[end === 'first' ? 0 : s.items.length - 1] === at.it) continue;
      at.s.items.splice(at.ii, 1); end === 'first' ? s.items.unshift(at.it) : s.items.push(at.it);
    }
    const name = S.ends[r], secs = S.rooms[r].sections, at = name && whereKey(`slot:${name}`, r), last = secs[secs.length - 2];
    if (!at || last.items[last.items.length - 1] === at.it) return;
    at.s.items.splice(at.ii, 1); last.items.push(at.it);
  };
  const asidePiece = (key) => { const at = whereKey(key); if (!at || pinned(S.at, key)) return; at.s.items.splice(at.ii, 1); S.aside[S.at].push(at.it); S.sel = null; };
  const unaside = (key) => { const i = S.aside[S.at].findIndex((x) => keyOf(x) === key); return i < 0 ? null : S.aside[S.at].splice(i, 1)[0]; };
  const movePiece = (key, d) => {
    const at = whereKey(key), secs = S.rooms[S.at].sections; if (!at || pinned(S.at, key)) return;
    const items = at.s.items; let j = at.ii + d; while (items[j] && hidden(items[j])) j += d;
    if (items[j] && !idsOf(items[j]).some(locked)) { items.splice(at.ii, 1); items.splice(j, 0, at.it); return; }
    let k = at.si + d; while (secs[k] && shut(S.at, secs[k], true)) k += d;
    if (!secs[k]) return;
    items.splice(at.ii, 1); d > 0 ? secs[k].items.unshift(at.it) : secs[k].items.push(at.it);
  };

  // --- saving ------------------------------------------------------------------------------------------------------------
  let timer = 0;
  const say = (html, bad = false) => { status.innerHTML = html; status.classList.toggle('bad', bad); };
  const asObj = (r) => {
    const coded = S.rooms[r].coded.map((s) => s.id), by = new Map(S.rooms[r].sections.map((s) => [s.id, s.items])), order = orderOf(r);
    return { sections: Object.fromEntries(coded.map((id) => [id, by.get(id)])), ...(order.join() !== coded.join() ? { order } : {}), ...(S.aside[r].length ? { aside: S.aside[r] } : {}) };
  };
  const isCoded = (r) => JSON.stringify(asObj(r)) === JSON.stringify({ sections: Object.fromEntries(S.rooms[r].coded.map((s) => [s.id, s.items])) });
  /** all a room shows, to tell whether the built page has it */
  const sigOf = (secs, crops) => JSON.stringify([secs.map((s) => [s.id, s.items]), secs.flatMap((s) => s.items.flatMap(idsOf)).filter((id) => crops[id]).sort().map((id) => [id, geom(crops[id])])]);
  const sig = (r) => sigOf(S.rooms[r].sections, S.crops);
  const post = async (path, body) => { const q = await fetch(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await q.json(); if (!q.ok) throw new Error(j.error ?? q.status); return j; };
  const save = () => { clearTimeout(timer); say('Saving'); timer = setTimeout(flush, 350); localStorage.setItem('arrange-held', JSON.stringify(S.held)); };
  let saving = Promise.resolve();
  const flush = () => { clearTimeout(timer); return (saving = saving.then(saveAll)); }; // (one save after another, so the newest is the last to land)
  const saveAll = async () => {
    const each = async (set, fn) => { for (const x of [...set]) { set.delete(x); try { await fn(x); } catch (e) { set.add(x); throw e; } } };
    try {
      await each(S.dirtyCrops, (id) => post('/arrange/api/crop', { id, crop: S.crops[id] ?? null }));
      await each(S.dirty, (r) => post('/arrange/api/save', isCoded(r) ? { room: r, sections: null } : { room: r, ...asObj(r) }));
      say(stale() ? 'Saved. Not yet in the rooms.' : 'Saved');
    } catch (e) { say(`Not saved: ${e.message}`, true); }
  };
  const stale = () => S.order.some((r) => sig(r) !== S.built[r]);
  addEventListener('beforeunload', (e) => { if (S.dirty.size || S.dirtyCrops.size) { flush(); e.preventDefault(); } });

  // --- edit still needed: a mark on a photograph, kept apart from the orders (edits.json); it changes nothing in a room ----
  const drawnIn = (id) => S.order.find((r) => S.inside[r].includes(id)) ?? null;
  const needs = async (id, on = !S.edits[id]) => {
    if (!S.photos[id]) return;
    const before = S.edits, p = S.photos[id];
    S.edits = { ...before }; if (on) S.edits[id] = { file: p.file, title: p.title }; else delete S.edits[id];
    draw();
    try { S.edits = (await post('/arrange/api/edit', { id, on, file: p.file, title: p.title, room: homeOf(id) ?? drawnIn(id) ?? '' })).edits; } catch (e) { S.edits = before; draw(); say(`The mark was not saved: ${e.message}`, true); }
  };
  const fileName = (id) => S.photos[id].file.replace(/\.[a-z]+$/i, '').split('__')[0].replace(/_(?:camera|edited|lr-preview|from-tif|lightroom-).*$/, '');
  const edits = () => {
    const ids = Object.keys(S.edits).filter((id) => S.photos[id]), box = $('[data-edits]');
    $('[data-edits-title]').textContent = `Edit still needed (${ids.length})`;
    $('[data-edits-copy]').hidden = !ids.length;
    box.replaceChildren();
    for (const r of [...S.order, null]) {
      const order = r ? everyId(r) : [], of = ids.filter((id) => (homeOf(id) ?? drawnIn(id)) === r).sort((a, b) => order.indexOf(a) - order.indexOf(b));
      if (!of.length) continue;
      box.append(el('h3', '', { textContent: r ? S.rooms[r].title : 'In no room' }));
      for (const id of of) {
        const p = S.photos[id], row = el('div', 'need'), b = el('button', 'need__go'), say = el('span', '');
        say.append(p.title ?? '', el('br'), fileName(id)); b.append(el('img', '', { src: pic(id, 480), alt: '', loading: 'lazy' }), say); b.title = `${p.title ?? ''}\n${p.file}`;
        b.onclick = () => go(homeOf(id) ?? drawnIn(id) ?? S.at, id);
        row.append(b, Object.assign(el('button', 'need__off', { textContent: 'Done', title: 'It has its edit: take it off the list' }), { onclick: () => needs(id, false) }));
        box.append(row);
      }
    }
  };
  $('[data-edits-copy]').onclick = async (e) => {
    const names = [...new Set(Object.keys(S.edits).filter((id) => S.photos[id]).map(fileName))].join(', '), b = e.currentTarget;
    try { await navigator.clipboard.writeText(names); b.textContent = 'Copied'; } catch { prompt('The file names', names); }
    setTimeout(() => { b.textContent = 'Copy file names'; }, 1600);
  };

  // --- drawing -------------------------------------------------------------------------------------------------------------
  const inner = () => (COL - 2 * PAD) * S.z;
  const scaleOf = (c) => c.scale ?? (c.small ? 0.58 : 1);
  const kOf = (c) => { const a = c.id ? ar(c.id) : c.ar; if (!c.under) return a; const u = c.under.id ? ar(c.under.id) : c.under.ar; return 1 / (1 / a + 1 / u); };
  const rowWidth = (it) => {
    const full = COL - 2 * PAD, gaps = (it.cells.length - 1) * GAP;
    if (it.w) return full * it.w;
    const sum = it.cells.reduce((a, c) => a + kOf(c) * scaleOf(c), 0);
    return Math.min(full, ((it.maxVh ?? 72) / 100) * WINH * sum + gaps);
  };
  const widthOf = (it) => (it.kind === 'row' ? rowWidth(it) : it.kind === 'photo' ? (it.w ? (COL - 2 * PAD) * it.w : it.size === 'small' ? 560 : COL - 2 * PAD) : COL - 2 * PAD);
  const shownW = (id) => { const e = $(`.ph[data-id="${CSS.escape(id)}"]`, col); return e ? e.getBoundingClientRect().width / S.z : 0; };
  const soft = (id, w) => w * 2 * 0.9 > pxOf(id);

  const photo = (id, extra = {}) => {
    const d = el('div', 'ph'); d.dataset.id = id; d.tabIndex = 0;
    const p = S.photos[id];
    d.title = `${p.title ?? ''}\n${p.file}`;
    const c = extra.tray ? null : S.crops[id], img = el('img', '', { src: pic(id, c ? [960, 1440, 2200, 3200].find((v) => v >= 900 / c.w) ?? 3200 : 960), loading: 'lazy', alt: p.title ?? id, draggable: false });
    if (c) { const cut = el('div', 'cut'); img.style.cssText = Crop.css(c, p.w, p.h); cut.append(img); d.append(cut); } else d.append(img);
    const tag = el('div', 'ph__tag');
    if (locked(id)) { d.classList.add('ph--lock'); tag.append(el('span', '', { textContent: 'Opens the room' })); }
    else if (S.tied[id]) tag.append(Object.assign(el('span', 'tied', { textContent: 'A drawing follows it' }), { title: S.tied[id].join(', ') }));
    if (extra.tray) tag.replaceChildren();
    if (S.crops[id]) tag.append(Object.assign(el('span', 'tied', { textContent: 'Cropped' }), { title: 'Double-click to change it' }));
    if (S.edits[id]) tag.append(el('span', 'needs', { textContent: 'Edit needed' }));
    if (tag.children.length) d.append(tag);
    if (extra.inside) d.classList.add('ph--in');
    if (S.sel === id) d.classList.add('on');
    return d;
  };
  const drawItem = (it, si, ii) => {
    let d;
    if (it.kind === 'photo') {
      d = el('div', 'item'); d.style.width = `${widthOf(it) * S.z}px`;
      const p = photo(it.id); p.style.aspectRatio = `${ar(it.id)}`; d.append(p);
    } else if (it.kind === 'row') {
      d = el('div', 'item'); const W = rowWidth(it) * S.z; d.style.width = `${W}px`;
      const row = el('div', 'row'); const g = GAP * S.z;
      if (it.cells.some((c) => c.under)) {
        const ks = it.cells.map(kOf), H = (W - (it.cells.length - 1) * g + it.cells.reduce((a, c, n) => a + (c.under ? ks[n] : 0), 0) * g) / ks.reduce((a, b) => a + b, 0);
        it.cells.forEach((c, n) => {
          const w = c.under ? (H - g) * ks[n] : H * ks[n];
          const mk = (x) => { const e = x.id ? photo(x.id) : clip(x); e.style.width = `${w}px`; e.style.aspectRatio = `${x.id ? ar(x.id) : x.ar}`; return e; };
          if (!c.under) return row.append(mk(c));
          const st = el('div', 'stack'); st.append(mk(c), mk(c.under)); row.append(st);
        });
      } else {
        const sum = it.cells.reduce((a, c) => a + kOf(c) * scaleOf(c), 0), H = (W - (it.cells.length - 1) * g) / sum;
        for (const c of it.cells) {
          const e = c.id ? photo(c.id) : clip(c), k = scaleOf(c);
          e.style.width = `${H * kOf(c) * k}px`; e.style.height = `${H * k}px`; if (k < 1) e.style.alignSelf = 'flex-end';
          if (c.id && !locked(c.id)) e.append(Object.assign(el('div', 'size'), { title: 'Smaller or larger in its row' }));
          row.append(e);
        }
      }
      d.append(row);
    } else if (it.kind === 'slot') {
      const m = S.pieces[S.at]?.pieces?.[it.name];
      if (hidden(it)) d = el('div', 'item item--none');
      else { d = el('div', 'item item--gap'); d.style.width = `${COL * S.z}px`; d.style.marginLeft = `${-PAD * S.z}px`; d.append(hold(piece(pieceName(it.name), m), keyOf(it))); }
    } else if (it.kind === 'label') { d = el('div', 'item'); d.append(hold(el('div', 'text', { textContent: it.text }), keyOf(it))); }
    else { d = el('div', 'item'); d.append(el('div', 'text', { textContent: it.kind })); }
    d.dataset.si = si; d.dataset.ii = ii; d.dataset.kind = it.kind;
    if (it.align) d.dataset.align = it.align;
    const ids = idsOf(it);
    if ((it.kind === 'row' || it.kind === 'photo') && !ids.some(locked)) {
      d.append(Object.assign(el('div', 'grip', { textContent: '⋮⋮' }), { title: 'Move the whole row' }));
      d.append(Object.assign(el('div', 'size'), { title: 'Drag to resize' }));
    }
    return d;
  };
  /** a piece or a label under the hand */
  const hold = (e, key) => {
    e.dataset.key = key; const why = pinned(S.at, key), note = NOTES[S.at]?.[key.slice(5)];
    e.classList.add(why ? 'pinned' : 'holds'); if (S.sel === key) e.classList.add('on');
    e.title = [why ?? 'Drag it anywhere in this room', note, e.title].filter(Boolean).join('\n');
    return e;
  };
  // a drawn piece, or the passage between two parts, with a frame or two of it and the photographs that stay in it
  const piece = (name, m, shots = m?.shots, tall = m?.h) => {
    const p = el('div', 'piece'), say = el('span', '', { textContent: name }); p.append(say);
    if (!m || !m.h) { p.classList.add('piece--thin'); return p; }
    if (m.h > 1300) say.textContent += `, ${(m.h / WINH).toFixed(1)} screens`;
    const inside = (m.ids ?? []).filter((id) => S.photos[id] && S.drawn.has(id));
    if (inside.length) { const t = [...new Set(inside.map((id) => S.photos[id].title).filter(Boolean))]; say.textContent += t.length && t.length < 4 ? ` · ${t.join(', ')}` : ` · ${inside.length} photograph${inside.length > 1 ? 's' : ''}`; p.title += `\nThe photograph${inside.length > 1 ? 's' : ''} inside stay${inside.length > 1 ? '' : 's'} with it`; }
    if (inside.some((id) => S.edits[id])) p.append(el('span', 'needs', { textContent: 'Edit needed' }));
    if (!shots?.length) { p.classList.add('piece--thin'); return p; }
    const w = COL / shots.length; p.style.height = `${Math.max(64, Math.min(tall, (w * WINH) / COL)) * S.z}px`;
    const strip = el('div', 'piece__shots'); for (const f of shots) { const x = el('i'); x.style.backgroundImage = `url(/arrange/pieces/${f})`; strip.append(x); } p.prepend(strip);
    return p;
  };
  /** a part's name and what moves it: drag it, or its arrows */
  const partBar = (s, drag = true) => {
    const b = el('div', 'part'), n = s.items.flatMap(idsOf).length, k = s.items.filter((it) => it.kind === 'slot' && !hidden(it)).length, ids = blocks(S.at).find((x) => x.includes(s.id));
    const arrow = (d, t) => { const to = nudged(S.at, s.id, d), why = to ? canOrder(S.at, to) : null, x = el('button', 'part__go', { type: 'button', textContent: t, disabled: !to || !!why, title: why ?? (d < 0 ? 'Move this part up' : 'Move this part down') }); x.onclick = () => { change(() => setOrder(S.at, to)); show2(s.id); }; return x; };
    const free = [-1, 1].some((d) => { const to = nudged(S.at, s.id, d); return to && !canOrder(S.at, to); });
    b.dataset.part = s.id; if (free) b.dataset.free = '';
    b.title = free ? 'Drag to move the whole part' : 'This part stays where it is';
    b.append(el('span', 'part__grip', { textContent: '⋮⋮' }), el('b', '', { textContent: s.name ?? words(s.id) }), el('span', 'part__n', { textContent: [n && `${n} photograph${n > 1 ? 's' : ''}`, k && `${k} drawn`, ids.length > 1 && s.drawnIn && `goes with ${words(ids[ids.length - 1])}`].filter(Boolean).join(', ') }), el('span', 'part__sp'));
    if (free) b.append(arrow(-1, '↑'), arrow(1, '↓'));
    return b;
  };
  const show2 = (id) => $(`[data-sec="${CSS.escape(id)}"]`, col)?.scrollIntoView({ block: 'nearest' });
  // the overview: every part as its name and a line of small pictures, the whole room at once
  const TILE = 76;
  const tile = (it, si, ii) => {
    const d = el('div', 'tile'); d.dataset.si = si; d.dataset.ii = ii; d.dataset.kind = it.kind;
    const pic1 = (id) => { const p = photo(id); p.style.height = `${TILE}px`; p.style.width = `${Math.min(TILE * 3, Math.max(24, TILE * ar(id)))}px`; return p; };
    if (it.kind === 'photo') d.append(pic1(it.id));
    else if (it.kind === 'row') for (const c of it.cells.flatMap((x) => (x.under ? [x, x.under] : [x]))) { if (c.id) d.append(pic1(c.id)); else { const e = clip(c); e.style.height = `${TILE}px`; e.style.width = `${Math.min(TILE * 2, TILE * c.ar)}px`; d.append(e); } }
    else if (it.kind === 'slot') {
      if (hidden(it)) { d.classList.add('tile--none'); return d; }
      const m = S.pieces[S.at]?.pieces?.[it.name], e = el('div', 'tile__piece'); e.append(el('span', '', { textContent: pieceName(it.name) }));
      if (m?.shots?.[0]) e.style.backgroundImage = `url(/arrange/pieces/${m.shots[0]})`;
      d.append(hold(e, keyOf(it)));
    } else if (it.kind === 'label') d.append(hold(el('div', 'tile__text', { textContent: it.text }), keyOf(it)));
    else d.append(el('div', 'tile__text', { textContent: it.kind }));
    return d;
  };
  const overview = () => {
    col.style.width = 'min(1500px, 100%)';
    S.rooms[S.at].sections.forEach((s, si) => {
      const d = el('section', 'card'), list = el('div', 'card__list'); d.dataset.si = si; d.dataset.sec = s.id;
      s.items.forEach((it, ii) => list.append(tile(it, si, ii)));
      if (!s.items.some((it) => !hidden(it))) list.append(el('span', 'card__none', { textContent: 'Nothing in it' }));
      d.append(partBar(s), list); col.append(d);
    });
  };
  const gapName = (s) => (s.gap === true ? `Into ${words(s.id).replace(/^./, (c) => c.toLowerCase())}` : words(s.gap));
  const clip = (c) => { const e = el('div', 'clip', { textContent: words(c.slot) }); e.dataset.slot = c.slot; const f = S.pieces[S.at]?.clips?.[c.slot]?.shots?.[0]; if (f) { e.style.backgroundImage = `url(/arrange/pieces/${f})`; e.classList.add('clip--seen'); e.replaceChildren(el('span', '', { textContent: words(c.slot) })); } return e; };
  const draw = () => {
    const top = stage.scrollTop;
    col.replaceChildren(); col.style.width = `${COL * S.z}px`; document.documentElement.style.setProperty('--z', S.z); col.classList.toggle('col--over', S.over);
    if (S.over) overview(); else rooms();
    stage.scrollTop = top;
    if (!S.over) for (const p of $$('.ph', col)) { const w = p.getBoundingClientRect().width / S.z; if (soft(p.dataset.id, w)) { let t = $('.ph__tag', p); if (!t) p.append((t = el('div', 'ph__tag'))); t.append(Object.assign(el('span', 'soft', { textContent: 'Soft at this size' }), { title: `${S.crops[p.dataset.id] ? 'The crop' : 'The file'} is ${Math.round(pxOf(p.dataset.id))} px wide; on your laptop this size draws ${Math.round(w * 2)}` })); } }
    tabs(); tray(); edits(); bar();
    $('[data-undo]').disabled = !S.undo.length; $('[data-redo]').disabled = !S.redo.length; $('[data-reset]').disabled = isCoded(S.at); $('[data-over]').setAttribute('aria-pressed', String(S.over));
  };
  const rooms = () => {
    const R = S.rooms[S.at]; const ground = S.pieces[S.at]?.ground ?? {};
    const between = (name, m, shots, tall) => { const d = el('div', 'between'); d.append(piece(name, m, shots, tall)); col.append(d); };
    R.sections.forEach((s, si) => {
      // the passage before it; one that draws a part of its own (drawnIn) stands above and below that part
      const gaps = S.pieces[S.at]?.gaps ?? {}, part = R.sections[si - 1]?.drawnIn;
      if (s.drawnIn) { const host = R.sections.slice(si).find((x) => x.gap === s.drawnIn), m = host && gaps[host.id]; between(words(s.drawnIn), m, m?.shots?.slice(0, 1), 560); }
      else if (s.gap && part === s.gap) between(`${words(s.gap)}, the rest of it`, { h: 1 }, gaps[s.id]?.shots?.slice(-1), 560);
      else if (s.gap === true && S.rooms[S.at].coded[si]?.id !== s.id && R.sections[si - 1] && (ground[R.sections[si - 1].id] ?? R.sections[si - 1].ground) === (ground[s.id] ?? s.ground)) ; // (the grounds now meet without one)
      else if (s.gap && (gaps[s.id]?.h ?? 0) >= 200) between(gapName(s), gaps[s.id]);
      const d = el('section', 'sec'); d.dataset.si = si; d.dataset.sec = s.id;
      const g = ground[s.id]; if (g) { d.style.background = g; const n = parseInt(g.slice(1), 16), l = 0.3 * (n >> 16) + 0.59 * ((n >> 8) & 255) + 0.11 * (n & 255); if (l < 120) d.dataset.dark = ''; }
      else if (s.ground === 'dark') { d.style.background = '#1d201f'; d.dataset.dark = ''; } else d.style.background = '#ebe7de';
      d.append(partBar(s));
      if (s.label) d.append(el('div', 'sec__label', { textContent: s.label }));
      s.items.forEach((it, ii) => d.append(drawItem(it, si, ii)));
      col.append(d);
    });
  };
  const tabs = () => {
    const t = $('[data-tabs]');
    t.replaceChildren(...S.order.map((r) => { const b = el('button', '', { textContent: `${S.rooms[r].title} ${everyId(r).length}` }); b.dataset.room = r; b.setAttribute('aria-current', String(r === S.at)); if (!isCoded(r)) b.append(Object.assign(el('span', 'dot'), { title: 'Rearranged' })); b.onclick = () => go(r); return b; }));
  };
  const tray = () => {
    const placed = new Set(S.order.flatMap(everyId));
    S.held = S.held.filter((id) => !placed.has(id));
    const spare = Object.keys(S.photos).filter((id) => !placed.has(id) && !S.held.includes(id) && !S.drawn.has(id));
    const inside = S.inside[S.at].filter((id) => !placed.has(id) && !S.held.includes(id) && !spare.includes(id));
    $('[data-pieces]').replaceChildren(...S.aside[S.at].map((it) => hold(el('div', 'chip', { textContent: keyName(keyOf(it)) }), keyOf(it))));
    $('[data-held]').replaceChildren(...S.held.map((id) => photo(id, { tray: true })));
    $('[data-spare]').replaceChildren(...spare.map((id) => photo(id, { tray: true })));
    $('[data-spare-title]').textContent = `Not in any room (${spare.length})`;
    $('[data-inside]').replaceChildren(...inside.map((id) => photo(id, { tray: true, inside: true })));
    const box = $('[data-inside]').closest('details'); box.hidden = !inside.length;
    $('[data-inside-title]').textContent = `Drawn into ${S.rooms[S.at].title} (${inside.length})`;
  };
  const go = (r, id) => { if (r !== S.at) { S.at = r; stage.scrollTop = 0; S.sel = null; history.replaceState(null, '', `?room=${r}`); draw(); } if (id) { S.sel = id; draw(); const e = $(`.ph[data-id="${CSS.escape(id)}"]`, col) ?? $(`.tray .ph[data-id="${CSS.escape(id)}"]`), d = e?.closest('details'); if (d) d.open = true; e?.scrollIntoView({ block: 'center' }); bar(); } };

  // --- the chosen photograph ------------------------------------------------------------------------------------------------
  const bar = () => {
    if (isKey(S.sel) && !drag) return pieceBar(S.sel);
    if (!S.sel || !S.photos[S.sel] || drag) { pick.hidden = true; return; }
    const id = S.sel, at = where(id), e = $(`.ph[data-id="${CSS.escape(id)}"]`, col);
    pick.replaceChildren(el('span', 'pick__name', { textContent: S.photos[id].title ?? S.photos[id].file }), el('i'));
    const b = (t, fn, on, off) => { const x = el('button', '', { textContent: t, onclick: fn }); if (on !== undefined) x.setAttribute('aria-pressed', String(on)); x.disabled = !!off; pick.append(x); return x; };
    if (!locked(id) && !S.drawn.has(id)) { b(S.crops[id] ? 'Crop…' : 'Crop', () => crop(id), !!S.crops[id]); if (S.crops[id]) b('Uncrop', () => change(() => setCrop(id, null))); }
    b('Edit still needed', () => needs(id), !!S.edits[id]).classList.add('needs');
    if (at && e && at.r === S.at && !locked(id)) { pick.append(el('i')); tools(at, b); }
    if (homeOf(id) === S.at || S.inside[S.at].includes(id)) b('See it in the room', () => visit(`/photography/${S.paths[S.at]}/?see=${id}`));
    pick.hidden = false; seat();
  };
  const pieceBar = (key) => {
    const at = whereKey(key), out = S.aside[S.at].some((x) => keyOf(x) === key), why = pinned(S.at, key), note = NOTES[S.at]?.[key.slice(5)];
    if (!at && !out) { pick.hidden = true; return; }
    pick.replaceChildren(el('span', 'pick__name', { textContent: [keyName(key), why ?? note].filter(Boolean).join(' · ') }), el('i'));
    const b = (t, fn, off) => { const x = el('button', '', { textContent: t, onclick: fn }); x.disabled = !!off; pick.append(x); };
    if (out) b('Put it back', () => { const it = unaside(key), c = S.rooms[S.at].coded.find((s) => s.items.some((x) => keyOf(x) === key)), s = S.rooms[S.at].sections.find((x) => x.id === c.id), n = c.items.findIndex((x) => keyOf(x) === key); S.aside[S.at].push(it); change(() => { unaside(key); s.items.splice(Math.min(n, s.items.length), 0, it); }); show1(key); });
    else if (!why) { b('↑ Up', () => { change(() => movePiece(key, -1)); show1(key); }); b('↓ Down', () => { change(() => movePiece(key, 1)); show1(key); }); b('Set aside', () => change(() => asidePiece(key))); }
    pick.hidden = false; seat();
  };
  const show1 = (key) => $(`[data-key="${CSS.escape(key)}"]`, col)?.scrollIntoView({ block: 'nearest' });
  const seat = () => {
    const sr = stage.getBoundingClientRect(); // at the foot of the page, clear of every corner
    pick.style.left = `${Math.max(sr.left + 8, sr.left + (sr.width - pick.offsetWidth) / 2)}px`;
  };
  const tools = (at, b) => {
    const it = at.it, one = it.kind === 'photo';
    if (S.over) { b('Set aside', () => change(() => aside(S.sel))); return; }
    const narrow = widthOf(it) < (COL - 2 * PAD) * 0.995;
    b('Left', () => change(() => { it.align = 'left'; }), it.align === 'left', !narrow);
    b('Centre', () => change(() => { delete it.align; }), !it.align, !narrow);
    b('Right', () => change(() => { it.align = 'right'; }), it.align === 'right', !narrow);
    pick.append(el('i'));
    if (!one) b('On its own', () => change(() => alone(at)));
    b(one ? 'Full width' : 'Row to full width', () => change(() => { it.w = 1; delete it.align; delete it.size; }), undefined, !narrow);
    pick.append(el('i'));
    b('Set aside', () => change(() => aside(S.sel)));
    const s = el('select', ''); s.append(el('option', '', { textContent: 'Move to…', value: '' }), ...S.order.filter((r) => r !== S.at).map((r) => el('option', '', { textContent: S.rooms[r].title, value: r })));
    s.onchange = () => { const id = S.sel, r = s.value; if (!r) return; change(() => { take(id); S.held = S.held.filter((x) => x !== id); const secs = S.rooms[r].sections, last = [...secs].reverse().find((x) => x.items.some((y) => idsOf(y).length)); const at2 = last.items.map((x, n) => (idsOf(x).length ? n : -1)).reduce((a, c) => Math.max(a, c), -1); last.items.splice(at2 + 1, 0, { kind: 'photo', id }); }); go(r, id); };
    pick.append(s);
  };
  addEventListener('resize', () => bar());

  // --- cropping (crop.js): how the rows show a photograph; opening it on the site still shows all of it ------------------------
  const crop = async (id) => {
    if (!S.photos[id] || Crop.now) return;
    if (locked(id)) return say('The photograph that opens a room stays whole.');
    if (S.drawn.has(id)) return say('It belongs to a drawing, so it stays whole.');
    S.sel = id; pick.hidden = true;
    const p = S.photos[id], c = await Crop.open({ src: pic(id, 3200), W: p.w, H: p.h, crop: S.crops[id] ?? null, title: p.title ?? fileName(id), note: S.tied[id] ? `A drawing follows this photograph (${S.tied[id].join(', ')}). It will not follow the crop.` : 'The room’s rows show the crop. Opening the photograph still shows all of it.' });
    if (c !== undefined) change(() => setCrop(id, c));
    draw();
  };
  /** alone in the column a photograph keeps its height, so a tall crop doesn't grow down the page */
  const setCrop = (id, c) => {
    const was = ar(id), at = where(id), w = at?.it.kind === 'photo' ? widthOf(at.it) / (COL - 2 * PAD) : 0;
    if (c) S.crops[id] = c; else delete S.crops[id];
    if (!w || Math.abs(ar(id) / was - 1) < 0.005) return;
    const n = Math.min(1, Math.max(0.15, (w * ar(id)) / was)); delete at.it.size;
    if (n > 0.995) delete at.it.w; else at.it.w = +n.toFixed(4);
  };
  let tapped = { id: null, t: 0 };
  /** a second click on the same photograph opens its crop (drawing replaces it between the two, so no dblclick) */
  const tap = (id) => { const t = performance.now(), twice = tapped.id === id && t - tapped.t < 420; tapped = { id: twice ? null : id, t }; if (twice) crop(id); };
  const take = (id) => { const at = where(id); if (!at) return; const items = at.s.items; if (at.it.kind === 'photo') items.splice(items.indexOf(at.it), 1); else { const c = at.it.cells[at.ci]; if (c.under?.id) S.held.push(c.under.id); at.it.cells.splice(at.ci, 1); } };
  const aside = (id) => { if (locked(id)) return; take(id); if (!S.held.includes(id)) S.held.push(id); S.sel = null; };
  const alone = (at) => { const c = at.it.cells.splice(at.ci, 1)[0]; at.s.items.splice(at.s.items.indexOf(at.it) + 1, 0, c.under ? { kind: 'photo', id: c.id } : { kind: 'photo', id: c.id }); if (c.under?.id) S.held.push(c.under.id); };

  // --- dragging ----------------------------------------------------------------------------------------------------------------
  let drag = null;
  const read = el('div', 'read'); const mark = el('div', 'drop');
  addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || Crop.now) return;
    const key = e.target.closest('.holds, .pinned')?.dataset.key, part = e.target.closest('.part');
    if (e.target.closest('.part__go')) return;
    if (part) { if (part.dataset.free === undefined) return; drag = { part: part.dataset.part, r: S.at, x: e.clientX, y: e.clientY, started: false }; e.preventDefault(); document.activeElement?.blur?.(); return; }
    if (key) { e.preventDefault(); document.activeElement?.blur?.(); if (pinned(S.at, key)) { S.sel = key; return draw(); } drag = { piece: key, r: S.at, x: e.clientX, y: e.clientY, started: false, from: e.target.closest('.holds') }; return; }
    const size = e.target.closest('.size'), grip = e.target.closest('.grip'), ph = e.target.closest('.ph');
    if (size) return startSize(e, size);
    if (grip) { const it = grip.closest('.item'); drag = { row: { si: +it.dataset.si, ii: +it.dataset.ii, r: S.at }, id: $('.ph', it).dataset.id, x: e.clientX, y: e.clientY, started: false, from: it }; }
    else if (ph) { const id = ph.dataset.id; if (locked(id) || ph.matches('.ph--in')) { S.sel = id; draw(); return tap(id); } const row = ph.closest('.tile[data-kind="row"]'); drag = { id, ...(row ? { row: { si: +row.dataset.si, ii: +row.dataset.ii, r: S.at } } : {}), x: e.clientX, y: e.clientY, started: false, from: row ?? ph }; }
    else { if (!e.target.closest('.pick, .bar, .tray')) { S.sel = null; $$('.ph.on').forEach((x) => x.classList.remove('on')); pick.hidden = true; } return; }
    e.preventDefault(); document.activeElement?.blur?.();
  });
  addEventListener('pointermove', (e) => {
    if (sizing) return moveSize(e);
    if (!drag) return;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 5) return;
      drag.started = true; pick.hidden = true;
      drag.mx = e.clientX; drag.my = e.clientY;
      drag.ghost = drag.id ? el('img', 'ghost', { src: pic(drag.id) }) : el('div', 'ghost ghost--word', { textContent: drag.part ? words(drag.part) : keyName(drag.piece) }); document.body.append(drag.ghost);
      if (drag.part) {
        // a part is moved in the overview: the room's other parts in reach
        if (!S.over) { drag.back = true; S.over = true; draw(); const q = $(`[data-sec="${CSS.escape(drag.part)}"]`, col)?.getBoundingClientRect(); if (q) stage.scrollTop += q.top + 16 - e.clientY; }
        for (const id of blocks(S.at).find((x) => x.includes(drag.part))) $(`[data-sec="${CSS.escape(id)}"]`, col)?.classList.add('going');
      } else (drag.row ? $$('.ph', drag.from) : [drag.from]).forEach((x) => x.classList.add('going'));
      tick();
    }
    drag.mx = e.clientX; drag.my = e.clientY;
    drag.ghost.style.left = `${e.clientX + 14}px`; drag.ghost.style.top = `${e.clientY + 10}px`;
    aim();
  });
  const tick = () => { if (!drag?.started) return; const r = stage.getBoundingClientRect(); if (drag.mx > r.left && drag.mx < r.right) { const up = r.top + 90 - drag.my, dn = drag.my - (r.bottom - 90); const v = up > 0 ? -up : dn > 0 ? dn : 0; if (v && drag.my > r.top - 4) { stage.scrollTop += Math.sign(v) * Math.min(34, Math.abs(v) * 0.4); aim(); } } requestAnimationFrame(tick); };
  let hover = { r: null, t: 0 };
  const tip = (text) => { if (!text) return read.remove(); read.textContent = text; document.body.append(read); read.style.left = `${Math.min(drag.mx + 16, innerWidth - read.offsetWidth - 10)}px`; read.style.top = `${Math.min(drag.my + 34, innerHeight - 40)}px`; };
  const aim = () => {
    tip(null);
    if (drag.part) return aimPart();
    drag.to = null; mark.remove(); $('[data-tray]').classList.remove('over'); $$('.tabs button').forEach((b) => b.classList.remove('hover'));
    const under = document.elementFromPoint(drag.mx, drag.my); if (!under) return;
    const tab = under.closest('.tabs button');
    if (tab && drag.piece) return tip(tab.dataset.room === S.at ? null : `It stays in ${S.rooms[S.at].title}`);
    if (tab && tab.dataset.room !== S.at) { tab.classList.add('hover'); if (hover.r !== tab.dataset.room) hover = { r: tab.dataset.room, t: performance.now() }; const r = hover.r; setTimeout(() => { if (drag?.started && hover.r === r && performance.now() - hover.t > 480) { hover = { r: null, t: 0 }; S.at = r; stage.scrollTop = 0; draw(); aim(); } }, 520); return; }
    hover = { r: null, t: 0 };
    if (under.closest('.tray')) { $('[data-tray]').classList.add('over'); drag.to = { tray: true }; return; }
    if (!under.closest('.stage')) return;
    if (S.over) return aimOver(under);
    // the item under the pointer, or the nearest above or below it
    const items = $$('.item:not(.item--none)', col).map((d) => ({ d, r: d.getBoundingClientRect() })).filter((x) => x.r.bottom > -400 && x.r.top < innerHeight + 400);
    const sec = under.closest('.sec'), no = (si) => { const why = shut(S.at, S.rooms[S.at].sections[si], !!drag.piece); if (why) tip(why); return why; };
    if (!items.length) { if (sec && !no(+sec.dataset.si)) drag.to = { si: +sec.dataset.si, ii: 0 }; return; }
    const near = items.reduce((a, x) => { const g = drag.my < x.r.top ? x.r.top - drag.my : drag.my > x.r.bottom ? drag.my - x.r.bottom : 0; return g < a.g ? { ...x, g } : a; }, { g: 1e9 });
    // an empty part under the pointer takes it
    if (sec && !$('.item:not(.item--none)', sec)) { if (no(+sec.dataset.si)) return; drag.to = { si: +sec.dataset.si, ii: 0 }; const q = sec.getBoundingClientRect(); show(q.left + PAD * S.z, q.bottom - 12, q.width - 2 * PAD * S.z, 5); return; }
    const { d, r } = near, si = +d.dataset.si, ii = +d.dataset.ii, it = S.rooms[S.at].sections[si].items[ii];
    if (no(si)) return;
    const edge = Math.min(46, Math.max(16, r.height * 0.22));
    const isPhotos = it.kind === 'photo' || it.kind === 'row';
    const opens = idsOf(it).some(locked);
    if (isPhotos && !opens && !drag.row && !drag.piece && drag.my > r.top + edge && drag.my < r.bottom - edge && !(it.kind === 'photo' && it.id === drag.id)) {
      const n = it.kind === 'row' ? it.cells.length : 1, mine = cellsOf(it).some((c) => c.id === drag.id);
      if (n < 6 || mine) {
        const kids = it.kind === 'row' ? [...$('.row', d).children] : [$('.ph', d)];
        let best = { g: 1e9 };
        kids.forEach((k, c) => { const q = k.getBoundingClientRect(); for (const [x, at] of [[q.left, c], [q.right, c + 1]]) { const g = Math.abs(drag.mx - x); if (g < best.g) best = { g, at, x }; } });
        drag.to = { si, ii, ci: best.at };
        show(best.x - 3, r.top, 6, r.height); return;
      }
    }
    const after = drag.my > r.top + r.height / 2 && !(false);
    if (opens && !after) { drag.to = { si, ii: ii + 1 }; show(r.left, r.bottom + 2, r.width, 5); return; }
    drag.to = { si, ii: after ? ii + 1 : ii };
    const c = col.getBoundingClientRect();
    show(c.left + PAD * S.z, after ? r.bottom + 3 * S.z : r.top - 8 * S.z, c.width - 2 * PAD * S.z, 5);
  };
  // in the overview: before or after the nearest tile of the part under the pointer
  const aimOver = (under) => {
    const cards = $$('.card', col).map((d) => ({ d, r: d.getBoundingClientRect() }));
    const card = cards.reduce((a, x) => { const g = drag.my < x.r.top ? x.r.top - drag.my : drag.my > x.r.bottom ? drag.my - x.r.bottom : 0; return g < a.g ? { ...x, g } : a; }, { g: 1e9 });
    const si = +card.d.dataset.si, why = shut(S.at, S.rooms[S.at].sections[si], !!drag.piece); if (why) return tip(why);
    const tiles = $$('.tile:not(.tile--none)', card.d).map((d) => ({ d, r: d.getBoundingClientRect() }));
    if (!tiles.length) { const q = $('.card__list', card.d).getBoundingClientRect(); drag.to = { si, ii: 0 }; return show(q.left, q.top, 4, q.height); }
    const near = tiles.reduce((a, x) => { const gx = drag.mx < x.r.left ? x.r.left - drag.mx : drag.mx > x.r.right ? drag.mx - x.r.right : 0, gy = drag.my < x.r.top ? x.r.top - drag.my : drag.my > x.r.bottom ? drag.my - x.r.bottom : 0, g = gx + gy * 4; return g < a.g ? { ...x, g } : a; }, { g: 1e9 });
    const ii = +near.d.dataset.ii, opens = idsOf(S.rooms[S.at].sections[si].items[ii]).some(locked), after = opens || drag.mx > near.r.left + near.r.width / 2;
    drag.to = { si, ii: after ? ii + 1 : ii }; show(after ? near.r.right + 3 : near.r.left - 7, near.r.top, 4, near.r.height);
  };
  const aimPart = () => {
    drag.to = null; mark.remove();
    const rest = blocks(S.at).filter((b) => !b.includes(drag.part)).map((b) => { const a = $(`[data-sec="${CSS.escape(b[0])}"]`, col).getBoundingClientRect(), z = $(`[data-sec="${CSS.escape(b[b.length - 1])}"]`, col).getBoundingClientRect(); return { top: a.top, bottom: z.bottom, left: a.left, width: a.width }; });
    const to = rest.filter((q) => (q.top + q.bottom) / 2 < drag.my).length, ids = reordered(S.at, drag.part, to);
    if (ids.join() === orderOf(S.at).join()) return;
    const why = canOrder(S.at, ids); if (why) return tip(why);
    drag.to = { order: ids };
    const q = rest[Math.min(to, rest.length - 1)]; show(q.left, to < rest.length ? q.top - 9 : q.bottom + 4, q.width, 5);
  };
  const show = (x, y, w, h) => { const c = col.getBoundingClientRect(); mark.style.cssText = `left:${x - c.left}px;top:${y - c.top}px;width:${w}px;height:${h}px`; col.append(mark); };
  addEventListener('pointerup', () => {
    if (sizing) return endSize();
    if (!drag) return;
    const d = drag; drag = null; mark.remove(); read.remove(); d.ghost?.remove(); $('[data-tray]').classList.remove('over');
    if (d.part) { if (d.back) S.over = false; if (d.started && d.to) change(() => setOrder(S.at, d.to.order)); draw(); if (d.started) $(`[data-sec="${CSS.escape(d.part)}"]`, col)?.scrollIntoView({ block: d.back ? 'start' : 'nearest' }); return; }
    if (!d.started) { S.sel = d.piece ?? d.id; draw(); if (d.id) tap(d.id); return; }
    if (!d.to) return draw();
    S.sel = d.piece ?? d.id;
    change(() => drop(d));
    draw();
  });
  const drop = (d) => {
    const secs = S.rooms[S.at].sections;
    if (d.piece) {
      if (d.r !== S.at) return;
      if (d.to.tray) return asidePiece(d.piece);
      const at = whereKey(d.piece), dst = secs[d.to.si].items, ref = dst[d.to.ii];
      if (at && ref === at.it) return;
      const it = at ? at.s.items.splice(at.ii, 1)[0] : unaside(d.piece);
      if (it) dst.splice(ref ? dst.indexOf(ref) : dst.length, 0, it);
      return;
    }
    if (d.row) {
      const src = S.rooms[d.row.r].sections[d.row.si].items, it = src[d.row.ii];
      if (d.to.tray) { src.splice(d.row.ii, 1); for (const id of idsOf(it)) if (!S.held.includes(id)) S.held.push(id); S.sel = null; return; }
      const clips = it.kind === 'row' && it.cells.some((c) => c.slot || c.under);
      if (clips && d.row.r !== S.at) return; // a clip stays in its room
      if (clips && secs[d.to.si].drawnIn) return; // a passage's rows hold photographs only
      const dst = secs[d.to.si].items, ref = dst[d.to.ii];
      if (ref === it) return;
      src.splice(src.indexOf(it), 1);
      dst.splice(ref ? dst.indexOf(ref) : dst.length, 0, it);
      return;
    }
    if (d.to.tray) return aside(d.id);
    const dst = secs[d.to.si].items, ref = dst[d.to.ii], at = where(d.id);
    if (d.to.ci !== undefined) {
      const same = at && at.it === ref;
      const cells = ref.kind === 'row' ? ref.cells : null;
      if (same && cells) { const [c] = cells.splice(at.ci, 1); cells.splice(d.to.ci > at.ci ? d.to.ci - 1 : d.to.ci, 0, c); return; }
      take(d.id); S.held = S.held.filter((x) => x !== d.id);
      if (cells) { cells.splice(Math.min(d.to.ci, cells.length), 0, { id: d.id }); return; }
      const pos = dst.indexOf(ref), pair = d.to.ci === 0 ? [{ id: d.id }, { id: ref.id }] : [{ id: ref.id }, { id: d.id }];
      dst[pos] = { kind: 'row', cells: pair, maxVh: 1000, ...(ref.w ? { w: ref.w } : {}), ...(ref.align ? { align: ref.align } : {}) };
      return;
    }
    // a photograph already alone there keeps its size; one from a row stands at the column's width
    const was = at && at.it.kind === 'photo' ? at.it : null;
    if (was && (ref === was || dst[d.to.ii - 1] === was)) return;
    const next = was ? { ...was } : { kind: 'photo', id: d.id };
    take(d.id); S.held = S.held.filter((x) => x !== d.id);
    const pos = ref ? dst.indexOf(ref) : dst.length;
    dst.splice(pos < 0 ? Math.min(d.to.ii, dst.length) : pos, 0, next);
  };

  // --- resizing --------------------------------------------------------------------------------------------------------------------
  let sizing = null;
  const SNAP = [0.25, 1 / 3, 0.4, 0.5, 0.6, 2 / 3, 0.75, 0.85, 1];
  const startSize = (e, h) => {
    e.preventDefault(); e.stopPropagation();
    const d = h.closest('.item'), it = S.rooms[S.at].sections[+d.dataset.si].items[+d.dataset.ii], ph = h.closest('.ph');
    const inCell = ph && h.parentElement === ph && it.kind === 'row' ? ph.dataset.id : null;
    sizing = { h, d, it, cell: inCell, x: e.clientX, y: e.clientY, before: snap(), r: (inCell ? ph : d).getBoundingClientRect(), k0: inCell ? scaleOf(it.cells.find((c) => c.id === inCell)) : 0 };
    h.classList.add('on'); pick.hidden = true; document.body.append(read);
    moveSize(e);
  };
  const moveSize = (e) => {
    const s = sizing, si = s.d.dataset.si, ii = s.d.dataset.ii;
    if (s.cell) {
      const c = s.it.cells.find((x) => x.id === s.cell);
      let k = s.k0 * Math.max(0.1, (s.r.height + (e.clientY - s.y)) / s.r.height); k = Math.min(1, Math.max(0.25, k));
      if (k > 0.96) k = 1; delete c.small; if (k < 1) c.scale = +k.toFixed(3); else delete c.scale;
    } else {
      const mid = s.it.align ? 1 : 2, dx = (e.clientX - s.x) * (s.it.align === 'right' ? 1 : 1) * mid;
      let w = Math.min(1, Math.max(0.15, (s.r.width + dx) / inner()));
      const n = SNAP.find((v) => Math.abs(v - w) < 0.012); if (n && !e.altKey) w = n;
      s.it.w = +w.toFixed(4); delete s.it.size;
    }
    const nd = drawItem(s.it, +si, +ii); s.d.replaceWith(nd); s.d = nd;
    const q = s.cell ? $(`.ph[data-id="${CSS.escape(s.cell)}"]`, nd) : nd, b = q.getBoundingClientRect(), id = s.cell ?? (s.it.kind === 'photo' ? s.it.id : null);
    const w = b.width / S.z, hh = b.height / S.z;
    read.innerHTML = `${s.cell ? `${Math.round(scaleOf(s.it.cells.find((x) => x.id === s.cell)) * 100)}% of its row's height` : `${Math.round((s.it.w ?? 1) * 100)}% of the column`} · ${Math.round(w)} × ${Math.round(hh)} on your laptop${id && soft(id, w) ? ' · <span class="soft">soft at this size</span>' : ''}`;
    read.style.left = `${Math.min(e.clientX + 16, innerWidth - read.offsetWidth - 10)}px`; read.style.top = `${Math.min(e.clientY + 18, innerHeight - 40)}px`;
  };
  const endSize = () => { const b = sizing.before; sizing = null; read.remove(); if (JSON.stringify(b) !== JSON.stringify(snap())) { S.undo.push(b); S.redo = []; touched(b); save(); } draw(); };

  // --- keys ----------------------------------------------------------------------------------------------------------------------------
  addEventListener('keydown', (e) => {
    if (e.target.matches('input, select, textarea') || Crop.now) return;
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); return e.shiftKey ? step(S.redo, S.undo) : step(S.undo, S.redo); }
    if (e.key === 'Escape') { if (drag) { if (drag.back) S.over = false; drag.ghost?.remove(); mark.remove(); read.remove(); drag = null; draw(); } else { S.sel = null; draw(); } return; }
    if (S.sel && e.key.toLowerCase() === 'e' && !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat) { e.preventDefault(); return needs(S.sel); }
    const plain = !e.metaKey && !e.ctrlKey && !e.altKey && !e.repeat;
    if (plain && e.key.toLowerCase() === 'o') { e.preventDefault(); return $('[data-over]').click(); }
    if (S.sel && S.photos[S.sel] && plain && e.key.toLowerCase() === 'r') { e.preventDefault(); return crop(S.sel); }
    if (isKey(S.sel)) {
      const key = S.sel, d = e.key === 'ArrowUp' || (S.over && e.key === 'ArrowLeft') ? -1 : e.key === 'ArrowDown' || (S.over && e.key === 'ArrowRight') ? 1 : 0;
      if (d) { e.preventDefault(); change(() => movePiece(key, d)); show1(key); bar(); } else if (e.key === 'Delete' || e.key === 'Backspace') { e.preventDefault(); change(() => asidePiece(key)); }
      return;
    }
    const at = S.sel && where(S.sel); if (!at || at.r !== S.at || locked(S.sel)) return;
    const items = at.s.items, k = e.key;
    if (k === 'Delete' || k === 'Backspace') { e.preventDefault(); change(() => aside(S.sel)); }
    else if (k === '+' || k === '=' || k === '-') { e.preventDefault(); change(() => { const w = (at.it.w ?? widthOf(at.it) / (COL - 2 * PAD)) + (k === '-' ? -0.05 : 0.05); at.it.w = +Math.min(1, Math.max(0.15, w)).toFixed(3); delete at.it.size; }); }
    else if (k === 'ArrowLeft' || k === 'ArrowRight') { if (at.it.kind !== 'row') return; e.preventDefault(); const to = at.ci + (k === 'ArrowLeft' ? -1 : 1); if (to < 0 || to >= at.it.cells.length) return; change(() => { const [c] = at.it.cells.splice(at.ci, 1); at.it.cells.splice(to, 0, c); }); }
    else if (k === 'ArrowUp' || k === 'ArrowDown') {
      e.preventDefault(); const d = k === 'ArrowUp' ? -1 : 1;
      change(() => {
        if (at.it.kind === 'row') { const c = at.it.cells.splice(at.ci, 1)[0]; items.splice(items.indexOf(at.it) + (d > 0 ? 1 : 0), 0, { kind: 'photo', id: c.id }); if (c.under?.id) S.held.push(c.under.id); return; }
        const i = items.indexOf(at.it), j = i + d;
        if (j >= 0 && j < items.length && !idsOf(items[j]).some(locked)) { items.splice(i, 1); items.splice(j, 0, at.it); }
        else { const sec = S.rooms[S.at].sections[at.si + d]; if (!sec || sec.items.some((x) => idsOf(x).some(locked)) || shut(S.at, sec, false) || sec.id === 'ending') return; items.splice(i, 1); d > 0 ? sec.items.unshift(at.it) : sec.items.push(at.it); }
      });
      $(`.ph[data-id="${CSS.escape(S.sel)}"]`, col)?.scrollIntoView({ block: 'nearest' }); bar();
    }
  });

  // --- the tools -----------------------------------------------------------------------------------------------------------------------------
  $('[data-undo]').onclick = () => step(S.undo, S.redo);
  $('[data-redo]').onclick = () => step(S.redo, S.undo);
  $('[data-reset]').onclick = () => { const r = S.at; if (confirm(`Put ${S.rooms[r].title} back as it was built? Undo brings your order back.`)) change(() => { S.rooms[r].sections = copy(S.rooms[r].coded); S.aside[r] = []; const here = new Set(everyId(r)); for (const q of S.order) if (q !== r) for (const s of S.rooms[q].sections) for (const it of s.items) if (it.kind === 'row') it.cells = it.cells.filter((c) => !here.has(c.id)); for (const q of S.order) if (q !== r) for (const s of S.rooms[q].sections) s.items = s.items.filter((it) => it.kind !== 'photo' || !here.has(it.id)); }); };
  $('[data-over]').onclick = () => {
    // the part in the middle of the window stays in it
    const mid = stage.getBoundingClientRect().top + stage.clientHeight / 3, at = $$('[data-sec]', col).find((d) => d.getBoundingClientRect().bottom > mid)?.dataset.sec;
    S.over = !S.over; draw(); if (at) $(`[data-sec="${CSS.escape(at)}"]`, col)?.scrollIntoView({ block: S.over ? 'center' : 'start' });
  };
  const zoom = $('[data-zoom]');
  zoom.oninput = () => { const mid = (stage.scrollTop + stage.clientHeight / 2) / Math.max(1, stage.scrollHeight); S.z = zoom.value / 100; localStorage.setItem('arrange-zoom', zoom.value); draw(); stage.scrollTop = mid * stage.scrollHeight - stage.clientHeight / 2; };
  // the room in its own tab, built first when an order is newer than what it shows
  let waiting = null;
  const visit = async (url) => {
    const w = open('', 'arranged-room');
    if (!stale()) { w.location = url; return; }
    try { w.document.body.innerHTML = '<p style="font:16px ui-sans-serif,system-ui;margin:15vh auto;width:max-content">Building the rooms with your order, about a minute.</p>'; } catch {}
    waiting = { w, url }; build();
  };
  const build = async () => { await flush(); S.sent = Object.fromEntries(S.order.map((r) => [r, sig(r)])); await post('/arrange/api/build', {}); watch(); };
  const watch = async () => {
    const b = await (await fetch('/arrange/api/build')).json();
    const btn = $('[data-build]');
    if (b.state === 'building') { btn.disabled = true; say('Building the rooms, about a minute'); return setTimeout(watch, 1200); }
    btn.disabled = false;
    if (b.state === 'failed') { waiting?.w.close(); waiting = null; return say(`The build failed: ${b.error}`, true); }
    if (b.state === 'done') { if (waiting) { waiting.w.location = waiting.url; waiting = null; } for (const r of S.order) S.built[r] = S.sent?.[r] ?? S.built[r]; say(`In the rooms now. <a href="/photography/${S.paths[S.at]}/${S.photos[S.sel] ? `?see=${S.sel}` : ''}" target="arranged-room">Open ${S.rooms[S.at].title}</a>`); }
  };
  $('[data-build]').onclick = build;

  // --- start -----------------------------------------------------------------------------------------------------------------------------------
  (async () => {
    say('Reading the rooms');
    const st = await (await fetch('/arrange/api/state')).json();
    S.tied = st.tied; S.pieces = st.pieces; S.paths = st.rooms; S.held = JSON.parse(localStorage.getItem('arrange-held') ?? '[]'); S.edits = st.edits ?? {}; S.crops = st.crops ?? {};
    for (const [r, path] of Object.entries(st.rooms)) {
      const html = await (await fetch(`/photography/${path}/`, { cache: 'no-store' })).text(), doc = new DOMParser().parseFromString(html, 'text/html');
      const j = JSON.parse($('[data-arrange]', doc).textContent);
      Object.assign(S.photos, j.photos);
      S.stays[r] = {};
      for (const s of [...j.sections, ...j.coded]) for (const it of s.items) { if (it.end) S.ends[r] = it.name; if (it.stays) S.stays[r][it.name] = { id: s.id, at: it.stays }; delete it.end; delete it.stays; }
      const layoutIds = new Set([...j.sections, ...j.coded].flatMap((s) => s.items.flatMap(idsOf)));
      S.inside[r] = [...new Set([...$$('[data-photo]', doc).map((f) => f.dataset.photo), ...[...html.matchAll(/\/photos\/([a-z0-9-]+-\d{8}-\d{3})\//g)].map((m) => m[1])])].filter((id) => !layoutIds.has(id));
      for (const id of S.inside[r]) S.drawn.add(id);
      S.built[r] = sigOf(j.sections, j.crops ?? {});
      const saved = st.saved[r] ?? {}, byId = new Map(copy(j.coded).map((s) => [s.id, { ...s, items: saved.sections?.[s.id] ?? s.items }]));
      const order = saved.order?.length === byId.size && saved.order.every((id) => byId.has(id)) ? saved.order : [...byId.keys()];
      S.rooms[r] = { title: j.title, opener: j.opener, coded: j.coded, sections: order.map((id) => byId.get(id)) };
      S.aside[r] = saved.aside ?? [];
      S.order.push(r);
    }
    S.held = S.held.filter((id) => S.photos[id]);
    for (const id of Object.keys(S.crops)) if (!S.photos[id]) delete S.crops[id]; // (kept on the server)
    const arranged = new Set(S.order.flatMap((r) => [...S.rooms[r].coded.flatMap((s) => s.items.flatMap(idsOf)), ...everyId(r)]));
    for (const r of S.order) S.inside[r] = S.inside[r].filter((id) => S.photos[id] && !arranged.has(id)); // (a card for another room is that room's photograph)
    for (const id of arranged) S.drawn.delete(id);
    const q = new URLSearchParams(location.search), z = localStorage.getItem('arrange-zoom') ?? '50';
    zoom.value = z; S.z = z / 100; S.at = S.order.includes(q.get('room')) ? q.get('room') : S.order[0];
    draw(); say(stale() ? 'Saved. Not yet in the rooms.' : '');
    if (q.get('photo') && S.photos[q.get('photo')]) go(S.at, q.get('photo'));
    if (st.building.state === 'building') watch();
    window.__arrange = S;
  })().catch((e) => say(`Could not read the rooms: ${e.message}`, true));
})();
