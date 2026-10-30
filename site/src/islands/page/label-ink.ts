// The label's ink from what is drawn behind it (the auto treatment, October 29, 2026: St Peter's own since Jack's pick
// that evening, islands.astro LABEL_TREAT; ?labelink=auto for every island). Jack, that evening: black ink gets lost over ground and shadow, white may struggle against the sky's paler stretches, and he dislikes white lettering with a black outline
// (docs/ideation/2026-10-29-islands-review-evening.verbatim.md). One of three mock-ups for his pick (islands.astro, the
// label's treatments): the words bare, white or the kit's dark ink, whichever holds better over the ground behind them
// at the moment.
//
// Every SAMPLE_MS while the island is live, the picture behind the shown label's place (the title line, its text's own
// box: the lines under it take the same ink) is read from the frame on the screen at 32 x 8 points (handle.readTone: renderer.ts, Frame.readTone; read back without a
// stall). Each ink's contrast against each point is taken (WCAG's ratio, from the points' luminance), and each ink is
// judged by its worst tenth, as LABEL_INK was measured (islands.astro). The ink changes only when the other holds
// better by SWITCH, so a ground near the line does not flicker it; the colour eases over the change (islands.astro).
// Nothing is read while the page is hidden, a room is being entered, or the explainer's cards are open.
import type { IslandHandle } from '../types';

const SAMPLE_MS = 300;
/** the other ink must hold this much better (its worst tenth's contrast over the shown ink's) to take over */
const SWITCH = 1.25;
/** the kit's dark ink (tokens.css, --g12, light theme) and the white over-ink, as luminance */
const DARK = lum([0x1e / 255, 0x1c / 255, 0x1a / 255]);
const LIGHT = 1;

function lin(c: number): number {
  return c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
}
function lum([r, g, b]: number[]): number {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
const ratio = (a: number, b: number): number => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
/** the worst tenth's contrast of an ink over the points */
function worst(ink: number, ls: number[]): number {
  const c = ls.map((l) => ratio(ink, l)).sort((x, y) => x - y);
  return c[Math.floor(c.length * 0.1)] ?? 1;
}

export function startLabelInk(current: () => IslandHandle | null): void {
  const root = document.documentElement;
  let busy = false;
  const tick = async (): Promise<void> => {
    setTimeout(() => void tick(), SAMPLE_MS);
    const h = current();
    if (busy || !h || innerWidth < 720 || document.hidden || !root.hasAttribute('data-live') || root.hasAttribute('data-entering') || root.hasAttribute('data-explaining')) return;
    const label = document.querySelector<HTMLElement>('.room:not([hidden]) .room__label');
    const canvas = document.querySelector<HTMLCanvasElement>('#island canvas');
    // the shown island's own treatment, or the one ?labelink= names for all
    if (!label || !canvas || (root.dataset.labelink ?? label.dataset.treat) !== 'auto') return;
    // the title's text, tight (a tree's top under the small lines below must not turn the title's ink)
    const place = label.querySelector('.room__label-place');
    const range = document.createRange();
    range.selectNodeContents(place ?? label);
    const r = range.getBoundingClientRect();
    const c = canvas.getBoundingClientRect();
    const x = Math.max(0, r.left - c.left);
    const y = Math.max(0, r.top - c.top);
    const w = Math.min(c.width - x, r.width);
    const hgt = Math.min(c.height - y, r.height);
    if (w < 8 || hgt < 8) return;
    busy = true;
    const px = await h.readTone(x, y, w, hgt).finally(() => (busy = false));
    if (!px || current() !== h) return;
    const ls: number[] = [];
    for (let i = 0; i < px.length; i += 4) ls.push(lum([px[i], px[i + 1], px[i + 2]].map((v) => Math.min(1, Math.max(0, v)))));
    const dark = worst(DARK, ls);
    const light = worst(LIGHT, ls);
    const was = label.dataset.auto;
    const now = was === 'light' ? (dark > light * SWITCH ? 'dark' : 'light') : was === 'dark' ? (light > dark * SWITCH ? 'light' : 'dark') : light > dark ? 'light' : 'dark';
    if (now !== was) label.dataset.auto = now;
    label.dataset.autoRead = `${dark.toFixed(1)}:${light.toFixed(1)}`;
  };
  void tick();
}
