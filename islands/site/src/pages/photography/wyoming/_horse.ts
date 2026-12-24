// The horse's cell (_Horse.astro): the control that switches between the cut-out and its frame. A click on either
// button, or the arrow keys within the control, sets the state; the cross-fade itself is CSS. The room's viewer,
// if there is one, opens on whichever photograph is shown (the anchor's data-open follows the state).
// Debug: ?horse=frame shows the frame from the first paint (no fade).
export type HorseState = 'cutout' | 'frame';

export interface HorseHandle {
  set(state: HorseState): void;
  state(): HorseState;
  destroy(): void;
}

export function mountHorse(el: HTMLElement): HorseHandle {
  const buttons = [...el.querySelectorAll<HTMLButtonElement>('[data-hz-show]')];
  const open = el.querySelector<HTMLAnchorElement>('[data-hz-open]');
  const pics = new Map([...el.querySelectorAll<HTMLElement>('[data-hz-pic]')].map((p) => [p.dataset.hzPic as HorseState, p]));
  const cleanup: Array<() => void> = [];

  const set = (state: HorseState) => {
    el.dataset.state = state;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.hzShow === state));
    const pic = pics.get(state);
    if (open && pic) {
      open.dataset.open = pic.dataset.id ?? '';
      if (pic.dataset.full) open.href = pic.dataset.full;
      open.setAttribute('aria-label', `${pic.dataset.title || 'The horse'}, open full size`);
    }
  };

  for (const b of buttons) {
    const click = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
      set(b.dataset.hzShow as HorseState);
    };
    b.addEventListener('click', click);
    cleanup.push(() => b.removeEventListener('click', click));
  }
  const group = el.querySelector<HTMLElement>('[data-hz-toggle]');
  if (group) {
    const key = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const next: HorseState = e.key === 'ArrowLeft' ? 'cutout' : 'frame';
      set(next);
      buttons.find((b) => b.dataset.hzShow === next)?.focus();
    };
    group.addEventListener('keydown', key);
    cleanup.push(() => group.removeEventListener('keydown', key));
  }

  if (new URLSearchParams(location.search).get('horse') === 'frame') {
    // pinned: no fade on the way in
    const was = el.style.getPropertyValue('--hz-fade');
    el.style.setProperty('--hz-fade', '0s');
    set('frame');
    requestAnimationFrame(() =>
      requestAnimationFrame(() => (was ? el.style.setProperty('--hz-fade', was) : el.style.removeProperty('--hz-fade'))),
    );
  } else set('cutout');

  return {
    set,
    state: () => (el.dataset.state as HorseState) ?? 'cutout',
    destroy() {
      for (const fn of cleanup) fn();
    },
  };
}
