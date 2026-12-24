// The horse's stage (Wyoming room): one coordinate system for the cut-out (IMG_3278), the frame it was cut from
// (DSC_8574) and the pen drawing of the cut-out, so the horse stands in the same place in all three.
//
// records/generated/wyoming/horse-registration.json (written by pipeline/wyoming_horse.py, `register`) holds the
// similarity transform from the cut-out's pixels to the frame's, measured on the horse itself (SIFT features,
// RANSAC, least squares; its residual is in the record), and the stage: the box round the frame and the cut-out
// together, in frame px. Each photograph's box is given in percent of the stage, the cut-out's turned by a
// fraction of a degree about its own top left corner. The frame stays square to the page (its edges are seen);
// the cut-out's are black on black, so it is the one that turns.
//
// The stage's size: as wide as the column less its margins, and no taller than the window less its margins and
// the control row under the cell, so the whole stage is on screen at once. The cell (_Horse.astro) and the drawing
// (lab/_WyomingHorsePen.astro) use the same rule, so one sits directly under the other at the same size and place.
import reg from '../../../atmosphere/records/generated/wyoming/horse-registration.json';

export const HORSE_REG = reg;

/** The control row under the cell's stage, CSS px (the drawing keeps the same room, so the two stages match). */
export const CONTROL_H = 44;

/** The stage's width as a CSS expression; the element it is used in must sit in an inline-size container. */
export const STAGE_W = `min(100cqw - 2 * var(--hz-pad-x), (100svh - 2 * var(--hz-pad-y) - ${CONTROL_H}px) * ${reg.stage.aspect})`;

/** CSS custom properties for a stage and the boxes on it. */
export function stageVars(): string {
  const f = reg.css.frame;
  const c = reg.css.cutout;
  return [
    `--hz-ar:${reg.stage.w} / ${reg.stage.h}`,
    `--hz-frame-l:${f.left}%`,
    `--hz-frame-t:${f.top}%`,
    `--hz-frame-w:${f.width}%`,
    `--hz-frame-h:${f.height}%`,
    `--hz-cut-l:${c.left}%`,
    `--hz-cut-t:${c.top}%`,
    `--hz-cut-w:${c.width}%`,
    `--hz-cut-h:${c.height}%`,
    `--hz-cut-rot:${c.rotate_deg}deg`,
  ].join(';');
}

/** `sizes` for the two photographs: the stage's width, and the cut-out's share of it. */
export function sizes(share: number): string {
  const s = share / 100;
  return `min(${(100 * s).toFixed(2)}vw, calc((100vh - 164px) * ${(reg.stage.aspect * s).toFixed(4)}))`;
}
