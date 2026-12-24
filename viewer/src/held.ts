// The power or the root of a number below nought is no number at all on a real graphics card, and whatever is added to it or multiplied by it
// after that is black: a line over the fronts of a whole town at the height of the eye, black holes for the stone under its houses. Software,
// which draws the pictures in the cloud, mostly lets it pass, so nobody sees it there. A shader is never asked for one on purpose, but
// 1 - |dot| comes out a hair below nought on a wall seen square on, and so does many a distance. So here all of them are held:
//   x to an even power   the power of |x|, which is what it is
//   x to any other       nought where x is below it
//   a root               the same
//   the angle of a sine or cosine a hair past 1   as if it were 1
import { MathNode } from 'three/webgpu';
import * as TSL from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
interface Sum { method: string; aNode: N; bNode: N; setup: (builder: unknown) => unknown }

let held = false;
export function holdRoots(): void {
  if (held) return;
  held = true;
  const M = MathNode as unknown as { POW: string; SQRT: string; INVERSE_SQRT: string; ASIN: string; ACOS: string; prototype: Sum; new (method: string, a: N, b?: N): Sum };
  const T = TSL as N, done = new WeakSet<object>(), setup = M.prototype.setup;
  /** How `x` is asked for instead, or null where it may stay. */
  const safe = (s: Sum): N => {
    const a = T.nodeObject(s.aNode);
    if (s.method === M.POW) {
      const by = s.bNode?.node ?? s.bNode, even = by?.isConstNode === true && typeof by.value === 'number' && by.value % 2 === 0;
      return even ? T.abs(a) : T.max(a, 0);
    }
    if (s.method === M.SQRT || s.method === M.INVERSE_SQRT) return T.max(a, 0);
    if (s.method === M.ASIN || s.method === M.ACOS) return T.clamp(a, -1, 1);
    return null;
  };
  M.prototype.setup = function (this: Sum, builder) {
    const x = done.has(this) ? null : safe(this);
    if (x === null) return setup.call(this, builder);
    const again = new M(this.method, x, this.bNode);
    done.add(again);
    return T.nodeObject(again);
  };
}
