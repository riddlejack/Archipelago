// THE SKELETON OF AN OUTLINE: its edges moved inward together, all at one speed, until nothing is left. What each edge sweeps
// is the slope of roof that rises from it, so any outline, wings and courtyards and all, gets a roof that is tight at every
// valley. Rings are x, z, x, z…, the outer one with turn() below zero and holes above it: the outside is on the left's far
// side, at (-dz, dx) from an edge that runs along (dx, dz). Stopped on the way it is an outline drawn in by so much, which
// makes the foot of a parapet or the flat top of a mansard.

export interface Skeleton {
  /** x, z and how far in from its edges each node lies; the outline's own corners come first */
  nodes: number[];
  /** a face an edge: the nodes from the edge's end round to its start, neither of them in the list */
  faces: number[][];
  /** what is left in the middle where it was stopped, as rings of nodes */
  left: number[][];
}

interface Corner { l: number; r: number; prev: Corner; next: Corner; node: number; /** place at nought, and the way it goes */ x: number; z: number; u: number; w: number; bent: boolean; dead: boolean }

/** `stop`: how far in to go. Null where the sums do not come out. */
export function skeleton(rings: number[][], stop = Infinity): Skeleton | null {
  // an edge: its start, its direction, the way in and how far that lies from the middle
  const X: number[] = [], Z: number[] = [], DX: number[] = [], DZ: number[] = [], C: number[] = [];
  const nodes: number[] = [], after: number[] = [];
  let total = 0;
  for (const p of rings) {
    const n = p.length / 2, o = X.length;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, dx = p[j * 2] - p[i * 2], dz = p[j * 2 + 1] - p[i * 2 + 1], l = Math.hypot(dx, dz);
      if (l < 1e-6) return null;
      X.push(p[i * 2]); Z.push(p[i * 2 + 1]); DX.push(dx / l); DZ.push(dz / l);
      C.push((p[i * 2] * dz - p[i * 2 + 1] * dx) / l);
      nodes.push(p[i * 2], p[i * 2 + 1], 0);
      after.push(o + j);
      total += p[i * 2] * p[j * 2 + 1] - p[j * 2] * p[i * 2 + 1];
    }
  }
  const E = X.length, live: Corner[] = [], arcs: number[][] = X.map(() => []);
  /** where the lines of two edges meet as they go in */
  const corner = (l: number, r: number, node: number): Corner | null => {
    const nx = DZ[l], nz = -DX[l], mx = DZ[r], mz = -DX[r], det = nx * mz - nz * mx, c = { l, r, node, dead: false, bent: false } as Corner;
    if (Math.abs(det) < 0.02) {
      if (DX[l] * DX[r] + DZ[l] * DZ[r] < 0) { c.x = nodes[node * 3]; c.z = nodes[node * 3 + 1]; c.u = c.w = 0; return c; } // two that face each other: the ridge between them
      const t = nodes[node * 3 + 2], kx = nx + mx, kz = nz + mz, k = Math.hypot(kx, kz);
      c.u = kx / k; c.w = kz / k; c.x = nodes[node * 3] - c.u * t; c.z = nodes[node * 3 + 1] - c.w * t;
      return c;
    }
    c.x = (C[l] * mz - C[r] * nz) / det; c.z = (nx * C[r] - mx * C[l]) / det;
    c.u = (mz - nz) / det; c.w = (nx - mx) / det;
    // it turns the other way than the outline's own corners do
    c.bent = DX[l] * DZ[r] - DZ[l] * DX[r] > 0.02;
    return c;
  };
  let o = 0;
  for (const p of rings) {
    const n = p.length / 2, all: Corner[] = [];
    for (let i = 0; i < n; i++) { const c = corner(o + (i + n - 1) % n, o + i, o + i); if (!c) return null; all.push(c); }
    all.forEach((c, i) => { c.next = all[(i + 1) % n]; c.prev = all[(i + n - 1) % n]; });
    live.push(...all);
    o += n;
  }
  const put = (x: number, z: number, t: number): number => { nodes.push(x, z, t); return nodes.length / 3 - 1; };
  const arc = (a: number, b: number, l: number, r: number): void => { if (a !== b) { arcs[l].push(a, b); if (l !== r) arcs[r].push(a, b); } };
  const twain = (c: Corner): void => { // a ring of two is a line: the ridge
    if (c.dead) return;
    if (c.next.next === c) { arc(c.node, c.next.node, c.l, c.r); c.dead = c.next.dead = true; return; }
    // one wall over against others that are all nearly in line: a ridge with slight bends, and it is reached now
    const still = (q: Corner): boolean => !q.u && !q.w;
    let s: Corner | null = null, n = 1;
    for (let q = c.next; q !== c; q = q.next) n++;
    for (let q = c, i = 0; i < n; q = q.next, i++) if (still(q) && still(q.next)) s = q;
    if (!s) return;
    const t = s.next, others: Corner[] = [];
    for (let q = t.next; q !== s; q = q.next) { if (still(q) || Math.hypot(q.u, q.w) > 1.02) return; others.push(q); }
    let from = t.node;
    for (const q of others) { const k = put(q.x + q.u * now, q.z + q.w * now, now); arc(q.node, k, q.l, q.r); arc(from, k, s.r, q.l); from = k; }
    arc(from, s.node, s.r, s.l);
    for (const q of [s, t, ...others]) q.dead = true;
  };
  let now = 0;
  for (let go = 0; go < E * 5 + 8; go++) {
    let best = Infinity, who: Corner | null = null, hit: Corner | null = null, any = false;
    for (const a of live) {
      if (a.dead) continue;
      any = true;
      const b = a.next, e = a.r, L0 = (b.x - a.x) * DX[e] + (b.z - a.z) * DZ[e], v = (b.u - a.u) * DX[e] + (b.w - a.w) * DZ[e];
      if (v < -1e-7) { const t = Math.max(now, -L0 / v); if (t < best) { best = t; who = a; hit = null; } }
      if (!a.bent) continue;
      for (const c of live) {
        if (c.dead) continue;
        const f = c.r;
        if (f === a.l || f === a.r) continue;
        const nx = DZ[f], nz = -DX[f], s = nx * a.u + nz * a.w - 1;
        if (s > -1e-7) continue; // the edge flees from it
        const t = (C[f] - nx * a.x - nz * a.z) / s;
        if (t < now - 1e-6 || t >= best) continue;
        const x = a.x + a.u * t, z = a.z + a.w * t, d = c.next, along = x * DX[f] + z * DZ[f];
        if (along < (c.x + c.u * t) * DX[f] + (c.z + c.w * t) * DZ[f] - 1e-3 || along > (d.x + d.u * t) * DX[f] + (d.z + d.w * t) * DZ[f] + 1e-3) continue;
        best = Math.max(now, t); who = a; hit = c;
      }
    }
    if (!any) return close(null);
    if (best >= stop) { // drawn in as far as was asked
      const left: number[][] = [];
      for (const a of live) {
        if (a.dead) continue;
        const ring: number[] = [];
        let c = a;
        do { const k = put(c.x + c.u * stop, c.z + c.w * stop, stop); arc(c.node, k, c.l, c.r); c.node = k; c.dead = true; ring.push(k); c = c.next; } while (!c.dead);
        c = a;
        do { arcs[c.r].push(c.node, c.next.node); c = c.next; } while (c !== a);
        left.push(ring);
      }
      return close(left);
    }
    if (!who || !Number.isFinite(best)) return null;
    now = best;
    const x = who.x + who.u * best, z = who.z + who.w * best, k = put(x, z, best);
    if (!hit) {
      const a = who, b = a.next;
      arc(a.node, k, a.l, a.r); arc(b.node, k, b.l, b.r);
      a.dead = b.dead = true;
      if (b.next === a) continue;
      const c = corner(a.l, b.r, k);
      if (!c) return null;
      c.prev = a.prev; c.next = b.next; c.prev.next = c; c.next.prev = c;
      live.push(c);
      twain(c);
    } else {
      arc(who.node, k, who.l, who.r);
      const a = corner(who.l, hit.r, k), b = corner(hit.r, who.r, k), d = hit.next;
      if (!a || !b) return null;
      who.dead = true;
      a.prev = who.prev; a.next = d; who.prev.next = a; d.prev = a;
      b.prev = hit; b.next = who.next; hit.next = b; who.next.prev = b;
      live.push(a, b);
      twain(a); twain(b);
    }
  }
  return null;

  function close(left: number[][] | null): Skeleton | null {
    // nothing lies outside the outline: two walls a hair from parallel can meet a mile off, in a spike without any area
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < E; i++) { x0 = Math.min(x0, X[i]); x1 = Math.max(x1, X[i]); z0 = Math.min(z0, Z[i]); z1 = Math.max(z1, Z[i]); }
    for (let k = E * 3; k < nodes.length; k += 3) if (!(nodes[k] > x0 - 0.1 && nodes[k] < x1 + 0.1 && nodes[k + 1] > z0 - 0.1 && nodes[k + 1] < z1 + 0.1)) return null;
    const faces: number[][] = [];
    let area = 0;
    for (let e = 0; e < E; e++) {
      const q = arcs[e], from = after[e], to = e, used = new Uint8Array(q.length / 2), chain: number[] = [];
      for (let at = from; at !== to;) {
        let i = 0;
        for (; i < used.length; i++) if (!used[i] && (q[i * 2] === at || q[i * 2 + 1] === at)) break;
        if (i === used.length) return null;
        used[i] = 1;
        at = q[i * 2] === at ? q[i * 2 + 1] : q[i * 2];
        if (at !== to) chain.push(at);
      }
      faces.push(chain);
      const all = [to, from, ...chain];
      for (let i = 0; i < all.length; i++) { const a = all[i] * 3, b = all[(i + 1) % all.length] * 3; area += nodes[a] * nodes[b + 1] - nodes[b] * nodes[a + 1]; }
    }
    for (const r of left ?? []) for (let i = 0; i < r.length; i++) { const a = r[i] * 3, b = r[(i + 1) % r.length] * 3; area += nodes[a] * nodes[b + 1] - nodes[b] * nodes[a + 1]; }
    if (!(Math.abs(area - total) < 0.01 * Math.abs(total) + 0.5)) return null;
    return { nodes, faces, left: left ?? [] };
  }
}
