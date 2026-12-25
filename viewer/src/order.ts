// A MESH'S TRIANGLES IN AN ORDER THE GRAPHICS CARD LIKES
//
// A card works a corner out once for all the triangles round it only while it still remembers it, which is some sixteen
// to thirty corners long. The cars came out of the kit with 1.5 corners worked out for each triangle where 1.1 will do, and three
// quarters of a million of their triangles stand in Times Square. Next to one another in the list, the same triangles draw the same picture.
//
// `ordered` is Sander, Nehab and Barczak's "tipsify" (SIGGRAPH 2007): fans round one corner after another, the next one the
// neighbour that will be forgotten soonest. It takes a time that grows with the triangles alone (some 8,000 a millisecond),
// changes no triangle and turns none round. `?order=off` leaves every mesh as it came. Not for what is seen through: there the order is the picture.

/** The corners in the cards' memory that the order is made for: what is good for 16 is good for more. */
const HELD = 16;
const UNORDERED = new URLSearchParams(globalThis.location?.search ?? '').get('order') === 'off';

/** How many corners a memory of `held` works out for this list. */
export function worked(index: ArrayLike<number>, vertices: number, held = HELD): number {
  const when = new Int32Array(vertices).fill(-held);
  let n = 0;
  for (let i = 0; i < index.length; i++) if (n - when[index[i]] >= held) when[index[i]] = n++;
  return n;
}
/** The same triangles, each still wound as it was, in the order to draw them. `vertices`: how many corners there are to point at. */
export function ordered<T extends Uint16Array | Uint32Array>(index: T, vertices: number, held = HELD): T {
  const n = (index.length / 3) | 0;
  if (UNORDERED || n < 8) return index;
  // the triangles round each corner, one list after another
  const live = new Int32Array(vertices), first = new Int32Array(vertices + 1);
  for (let i = 0; i < n * 3; i++) live[index[i]]++;
  for (let v = 0; v < vertices; v++) first[v + 1] = first[v] + live[v];
  const fill = first.slice(0, vertices), round = new Int32Array(n * 3);
  for (let i = 0; i < n * 3; i++) round[fill[index[i]]++] = (i / 3) | 0;
  const out = index.slice() as T, done = new Uint8Array(n), when = new Int32Array(vertices);
  /** corners lately drawn, to go back to when a fan has no neighbour left */
  const back = new Int32Array(n * 3);
  let backs = 0, time = held + 1, put = 0, next = 0, fan = index[0];
  while (fan >= 0) {
    const from = put;
    for (let k = first[fan]; k < first[fan + 1]; k++) {
      const t = round[k];
      if (done[t]) continue;
      done[t] = 1;
      for (let c = 0; c < 3; c++) {
        const v = index[t * 3 + c];
        out[put++] = v;
        back[backs++] = v;
        live[v]--;
        if (time - when[v] > held) when[v] = time++;
      }
    }
    // of the corners just drawn, the one longest in memory that will still be there when its own fan is through
    let best = -1, most = -1;
    for (let k = from; k < put; k++) {
      const v = out[k];
      if (live[v] <= 0) continue;
      const age = time - when[v], p = age + 2 * live[v] <= held ? age : 0;
      if (p > most) {
        most = p;
        best = v;
      }
    }
    if (best < 0) while (backs > 0 && best < 0) { const v = back[--backs]; if (live[v] > 0) best = v; }
    if (best < 0) {
      while (next < vertices && live[next] <= 0) next++;
      best = next < vertices ? next : -1;
    }
    fan = best;
  }
  // (some come in a good order already: a ring's rows)
  return worked(out, vertices, held) < worked(index, vertices, held) ? out : index;
}
