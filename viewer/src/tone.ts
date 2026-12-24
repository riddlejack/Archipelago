// The film: how much light becomes how much colour. The film curves made for cinema (ACES, AgX) bleach a bright blue sky to grey
// and lean it to violet; a phone's picture does not. Here the strongest channel is bent toward white and the others follow
// it, so a colour keeps its hue however bright it gets, and only near the top does it pale. `exposure` is one number a channel: it
// holds the white balance too. `opened` is 1, and more where the eye stands wider than the sun's height asks for.
import { Fn, dot, float, max, mix, oneMinus, vec3 } from './nodes';

type N = any; // eslint-disable-line @typescript-eslint/no-explicit-any

const SPEED = 1.65; // so that the exposure means what it did under ACES
const KNEE = 0.6; // below this, light and colour go in step
const PALE = 0.4; // more, and red brick in full sun is salmon pink wherever the eye has opened for a street in the shade
const VEIL = 0.008;
const DEEP = 1.12; // a camera deepens colours a little, and a picture without that looks dull beside one

export const film = Fn(([light, exposure, opened]: [N, N, N]) => {
  const c = light.mul(exposure).mul(SPEED).toVar();
  c.assign(max(mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, DEEP), vec3(0)));
  const top = max(c.r, max(c.g, c.b)).toVar(), room = 1 - KNEE;
  // the veil a lens lays over everything, taken off again; softly, or shade on grass, which has a fifth of the sun's light, comes out black.
  // It is a share of the scene's own light, so an eye that opens for the shade, with something bright in view, takes off as much more: dark roofs under a bright mountain stay dark
  const peak = top.mul(top).div(top.add(opened.mul(VEIL))).toVar();
  const bent = peak.lessThan(KNEE).select(peak, oneMinus(float(room * room).div(peak.add(room - KNEE)))).toVar();
  c.mulAssign(bent.div(max(top, 1e-6)));
  return mix(c, vec3(bent), oneMinus(float(1).div(peak.sub(bent).mul(PALE).add(1))));
});
