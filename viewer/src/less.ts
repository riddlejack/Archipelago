// HOW MUCH IS PUT ON THE CARD. A phone gets less of everything that lies there. So does a computer whose graphics card has given up on a
// place once (`?less`, asked for by whoever opens it again): the largest copy of every picture is left out, the sun's maps are smaller, and
// the picture has at most a pixel for each of the window's own.

const q = new URLSearchParams(location.search);

/** a phone or a tablet */
export const PHONE = matchMedia('(pointer: coarse)').matches;
/** a computer that has to do with less (`?less=crags,…` is something else: parts of the ground's shader left out, to see what each costs) */
export const LESS = !PHONE && q.has('less') && !/[a-z]/.test(q.get('less') ?? '');

/** Whether this computer's card shares little memory with everything else that runs: then every place begins with less. (Chrome and its kin say how much
 *  there is, up to 8 GB; Intel's graphics from before Arc draw a street at a few frames a second with all of it.) */
export async function weak(): Promise<boolean> {
  const n = navigator as unknown as { deviceMemory?: number; gpu?: { requestAdapter(): Promise<{ info?: { vendor: string; architecture: string } } | null> } };
  if ((n.deviceMemory ?? 8) < 8) return true;
  const { vendor = '', architecture = '' } = (await n.gpu?.requestAdapter().catch(() => null))?.info ?? {};
  return vendor === 'intel' && /^gen-/.test(architecture);
}
