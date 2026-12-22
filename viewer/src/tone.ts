// The film: how much light becomes how much colour. The film curves made for cinema (ACES, AgX) bleach a bright blue sky to grey
// and lean it to violet; a phone's picture does not. Here the strongest channel is bent toward white and the others follow
// it, so a colour keeps its hue however bright it gets, and only near the top does it pale.
import { Fn, float, max, min, mix, oneMinus, vec3 } from './nodes';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const SPEED = 1.65; // so that the exposure means what it did under ACES
const KNEE = 0.68; // below this, light and colour go in step
const PALE = 0.7;

export const film = Fn(([light, exposure]: [N, N]) => {
  const c = max(light.mul(exposure).mul(SPEED), vec3(0)).toVar();
  // the veil a lens lays over everything, taken off again
  const x = min(c.r, min(c.g, c.b)).toVar();
  c.subAssign(x.lessThan(0.04).select(x.sub(x.mul(x).mul(12.5)), float(0.02)));
  const peak = max(c.r, max(c.g, c.b)).toVar(), room = 1 - KNEE;
  const bent = peak.lessThan(KNEE).select(peak, oneMinus(float(room * room).div(peak.add(room - KNEE)))).toVar();
  c.mulAssign(bent.div(max(peak, 1e-6)));
  return mix(c, vec3(bent), oneMinus(float(1).div(peak.sub(bent).mul(PALE).add(1))));
});
