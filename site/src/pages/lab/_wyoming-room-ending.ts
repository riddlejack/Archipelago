// The Wyoming room's ending (October 9, 2026; the simplest honest version, rough). At the page's foot the camera tilts
// back up, on a clock, to the range: the opening move's own machinery (_wyoming-room.ts: one path, a live perspective
// draw at half pixels) run backwards on a second path that starts from the ride's lens over the page's LAST window
// and ends at his bend pose's heading, pitch and lens, from an eye standing east of the page's foot.
//
// THE NIGHT IS A GRADE, NOT A LIGHTING: the island is not relit (its sun stays at his minute, 8 August, 4:08 pm; no
// edit under site/src/islands). The live picture is multiplied by the same colour the strips' night is
// (_wyoming-room-night.ts, the last stop), by a multiply layer inside the engine's window, so the hand-over from the
// night strips to the live scene changes no tone. The shade in it is therefore the afternoon sun's, not the moon's
// (the moon of 10 August at 11 pm stood at azimuth 116.9, behind this camera: it is not in the frame, rightly).
//
// The page is not held (it is the end of the page). Scrolling back up lets the live picture go in a short fade and
// the strips are there under it.
// Switches: ?ending=0 ?endSecs=2 ?endBack=45 (the eye, metres east of the foot's middle) ?endUp=5 (metres over the ground)
/* eslint-disable @typescript-eslint/no-explicit-any */
export interface EndingApi {
  host: HTMLElement;
  /** the strips' making stopped and finished; and started again with the engine back at the strips' size */
  pause: () => Promise<void>; resume: () => Promise<void>;
  /** the move's path: the room's opening one, or the foot's */
  setPath: (foot: boolean) => void;
  setMode: (move: boolean) => Promise<void>;
  place: (v: number) => void;
  drawOnce: () => Promise<void>;
  ready: () => boolean;
  q: URLSearchParams;
}
const ease = (t: number): number => t * t * t * (t * (t * 6 - 15) + 10);
const NIGHT = 'rgb(51, 68, 105)'; // the night stop's multiplier (0.2, 0.265, 0.41)

export function mountEnding(api: EndingApi) {
  const { q, host } = api;
  const num = (k: string, d: number): number => (q.has(k) && q.get(k) !== '' && Number.isFinite(Number(q.get(k))) ? Number(q.get(k)) : d);
  const SECS = num('endSecs', 2), FADE = 0.35;
  const st = { phase: 'off' as 'off' | 'prep' | 'up' | 'held' | 'leaving', v: 1, plays: 0 };
  if (q.get('ending') === '0') return st;
  const veil = document.createElement('div');
  veil.style.cssText = `position:absolute;inset:0;background:${NIGHT};mix-blend-mode:multiply;display:none;pointer-events:none;z-index:2`;
  host.appendChild(veil);
  // the link to the next room: the page's own (in its foot slot) is under the engine's window, so a copy stands in it
  const link = document.querySelector<HTMLElement>('.wy-next');
  let copy: HTMLElement | null = null;
  if (link) { copy = link.cloneNode(true) as HTMLElement; copy.style.cssText = `left:${Math.round(link.getBoundingClientRect().left)}px;z-index:3;display:none`; host.appendChild(copy); }
  const root = document.documentElement;
  const atFoot = (): boolean => window.scrollY >= root.scrollHeight - root.clientHeight - 2;
  let run = 0;
  const leave = async (): Promise<void> => {
    if (st.phase !== 'up' && st.phase !== 'held') return;
    const id = ++run;
    st.phase = 'leaving';
    const a = performance.now();
    await new Promise<void>((res) => { const f = (): void => { const u = Math.min(1, (performance.now() - a) / (FADE * 1000)); host.style.opacity = String(1 - u); if (u < 1) requestAnimationFrame(f); else res(); }; f(); });
    host.style.visibility = 'hidden'; host.style.opacity = '0';
    veil.style.display = 'none';
    if (copy) copy.style.display = 'none';
    api.setPath(false);
    await api.resume();
    if (id === run) st.phase = 'off';
    root.dataset.wyEnding = '';
  };
  const play = async (): Promise<void> => {
    if (st.phase !== 'off' || !api.ready()) return;
    const id = ++run;
    st.phase = 'prep';
    st.plays++;
    await api.pause();
    api.setPath(true);
    await api.setMode(true);
    api.place(1);
    await api.drawOnce();
    if (!atFoot()) { st.phase = 'held'; host.style.opacity = '0'; return void leave(); }
    veil.style.display = 'block';
    if (copy) copy.style.display = '';
    host.style.visibility = ''; host.style.opacity = '0';
    root.dataset.wyEnding = 'on';
    st.phase = 'up';
    const t0 = performance.now();
    let last = 0;
    const f = (now: number): void => {
      if (id !== run || st.phase !== 'up') return;
      const u = (performance.now() - t0) / 1000;
      host.style.opacity = String(Math.min(1, u / FADE));
      if (now - last > 12) { // a clean 60 on a fast display, as the opening move
        last = now;
        st.v = 1 - ease(Math.min(1, Math.max(0, (u - FADE * 0.5) / SECS)));
        api.place(st.v);
        void api.drawOnce();
      }
      if (u >= SECS + FADE) { st.phase = 'held'; host.style.opacity = ''; return; }
      requestAnimationFrame(f);
    };
    requestAnimationFrame(f);
  };
  window.addEventListener('scroll', () => { if (st.phase === 'off' && atFoot()) void play(); else if ((st.phase === 'up' || st.phase === 'held') && !atFoot()) void leave(); }, { passive: true });
  Object.assign(st, { play, leave, at: async (v: number) => { st.v = v; api.place(v); await api.drawOnce(); } });
  return st;
}
