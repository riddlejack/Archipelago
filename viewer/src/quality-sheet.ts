// THE QUALITY SWITCH, as it is seen: three plain questions, what the computer manages at the moment, and a word when the world has turned something down by itself.
// What each answer does is `App.quality`'s business; here it is asked, shown and remembered.

export interface Quality {
  /** all of them walking, all of them standing still, or none */
  people: 'all' | 'still' | 'none';
  /** whether anything moves: water, leaves, clouds, traffic, the clock */
  motion: boolean;
  /** how many points the picture has: as many as the screen, some fewer, few enough to be quick, or as the computer manages */
  look: 'sharp' | 'balanced' | 'smooth' | 'auto';
}
/** What the sheet needs of a world. */
export interface Tunable {
  quality(q?: Partial<Quality>): Quality;
  onQuality?: (state: Quality, why: 'you' | 'busy') => void;
  /** a second: what the camera moves at, and whole new pictures of the place */
  readonly pace?: { screen: number; world: number };
}

const KEPT = 'photocopy:quality';
const ASKS: { key: keyof Quality; ask: string; ways: [Quality[keyof Quality], string][] }[] = [
  { key: 'look', ask: 'Picture', ways: [['auto', 'Automatic'], ['sharp', 'Sharp'], ['balanced', 'Middle'], ['smooth', 'Fast']] },
  { key: 'people', ask: 'People', ways: [['all', 'Moving'], ['still', 'Still'], ['none', 'None']] },
  { key: 'motion', ask: 'Everything else', ways: [[true, 'Moving'], [false, 'Still']] },
];

/** What was chosen last time, on this computer. */
export function kept(): Partial<Quality> {
  try {
    const q = JSON.parse(localStorage.getItem(KEPT) ?? '{}') as Record<string, unknown>, out: Record<string, unknown> = {};
    for (const a of ASKS) if (a.ways.some(([v]) => v === q[a.key])) out[a.key] = q[a.key];
    return out as Partial<Quality>;
  } catch { return {}; }
}
function keep(q: Partial<Quality>): void { try { localStorage.setItem(KEPT, JSON.stringify({ ...kept(), ...q })); } catch { /* it holds for this visit, then */ } }

/** The sheet itself. It lies wherever it is put, and stays true while the world changes its mind. */
export function qualitySheet(app: Tunable, close: () => void): HTMLElement {
  const root = document.createElement('section'), title = document.createElement('b'), shut = document.createElement('button'), pace = document.createElement('p');
  root.className = 'quality';
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Quality');
  title.textContent = 'Quality';
  shut.type = 'button';
  shut.className = 'done';
  shut.textContent = 'Done';
  shut.addEventListener('click', close);
  pace.setAttribute('role', 'status');
  const rows = ASKS.map((a) => {
    const f = document.createElement('fieldset'), l = document.createElement('legend');
    l.textContent = a.ask;
    f.append(l, ...a.ways.map(([v, name]) => {
      const label = document.createElement('label'), i = document.createElement('input'), s = document.createElement('span');
      i.type = 'radio';
      i.name = `quality-${a.key}`;
      i.value = String(v);
      s.textContent = name;
      i.addEventListener('change', () => { const q = { [a.key]: v } as Partial<Quality>; keep(q); show(app.quality(q)); });
      label.append(i, s);
      return label;
    }));
    return f;
  });
  let busy = false;
  const show = (q: Quality): void => rows.forEach((f, k) => f.querySelectorAll('input').forEach((i) => { i.checked = i.value === String(q[ASKS[k].key]); }));
  const told = app.onQuality;
  app.onQuality = (q, why) => { told?.(q, why); busy = why === 'busy'; show(q); };
  show(app.quality());
  root.append(title, shut, ...rows, pace);
  // how many pictures a second it comes to, counted while the sheet is open and only then
  let n = 0, since = performance.now();
  const count = (now: number): void => {
    if (!root.isConnected && now - since > 500) { app.onQuality = told; return; }
    n++;
    if (now - since > 1000) {
      const fps = Math.round(app.pace?.world ?? (n * 1000) / (now - since)); // (the slower of the two is the honest one)
      const said = fps ? `${fps} ${fps > 1 ? 'pictures' : 'picture'} a second right now.` : app.quality().motion ? 'Less than one picture a second right now.' : 'Nothing is moving, so your computer rests.';
      pace.textContent = `${said}${busy ? ' Your computer is busy, so some of this was turned down by itself.' : ''}`;
      n = 0; since = now;
    }
    requestAnimationFrame(count);
  };
  requestAnimationFrame(count);
  return root;
}
