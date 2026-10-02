// The ground from the opener's foot to the library's end: one fixed layer over the whole screen (rail included), at
// the bottom of the room's sky host, painted from _library-dusk.ts and nothing else, and the only thing that colours
// the ground there (no page-anchored field lies over it in the passage's lower half or the library, so it has no
// second colour to meet). Above the passage it is the opener's sand (exactly the room's day ground); through the
// passage the dusk falls (sand, a neutral warm grey, black), always a little darker toward the screen's foot; in the
// library it is the reading room's plain black. At the library's foot it gives way to the water's iris exactly as the
// library's black did. A pure function of the scroll: the same down and up, no clock. Dithered against banding.
import type { LayerState } from '../../../components/room/layers';
import { groundCss, groundOpacity, noiseTile, passageAt, SPREAD } from './_library-dusk';

export function mountGround(sky: HTMLElement) {
  const el = document.createElement('div');
  el.className = 'au-dusk';
  el.setAttribute('aria-hidden', 'true');
  Object.assign(el.style, {
    position: 'absolute',
    inset: '0',
    pointerEvents: 'none',
    backgroundRepeat: 'repeat, no-repeat',
    backgroundSize: '96px 96px, 100% 100%',
  });
  // under everything else in the sky (the water's iris, the mountains' ground), so it can never cover them
  sky.prepend(el);
  const room = sky.closest<HTMLElement>('.room') ?? document.querySelector<HTMLElement>('.room');
  const noise = noiseTile();
  let lastCss = '';
  let lastOp = '';

  return {
    frame(st: LayerState) {
      const p = passageAt(st);
      const lib = st.sections.find((s) => s.id === 'library');
      const op = p === null || !lib ? 0 : groundOpacity(p, (lib.bottom - st.scrollY) / st.vh, room?.dataset.ink === 'night');
      const opS = op.toFixed(3);
      if (opS !== lastOp) el.style.opacity = lastOp = opS;
      if (op <= 0 || p === null) return;
      // outside the passage the ground is one colour: hold the ends rather than rewrite them every scroll
      const pq = Math.round(Math.min(1 + SPREAD, Math.max(-SPREAD, p)) * 4000) / 4000;
      const css = `url(${noise}), ${groundCss(pq)}`;
      if (css !== lastCss) el.style.backgroundImage = lastCss = css;
    },
    wants() {
      return false;
    },
  };
}
