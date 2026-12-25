// WHAT IS SAID ONCE NEEDS NO ROOM. three.js writes every value of a shader into a variable that belongs to the whole program, and our larger
// shaders have more than a thousand. WebGPU allows 8192 bytes of those. Chrome never counts them. Safari does, and refuses the shader:
// there was no ground, no scree and no cliff in it. Most of them are given one value and never another, so they are made into plain names for
// that value (`let`), which count for nothing. It says the same, to the letter, and leaves the browser less to work out.
//
// A variable stays one if it is written more than once, in part, or by its address, if a function outside of `main` knows it, or if it is
// read before the line that writes it or outside of the braces that line stands in.
//
// tests/shaders.mjs counts the bytes that are left (`PRIVATE`).
import type * as THREE from 'three/webgpu';

const DECLARED = /^var<private> (\w+) : ([^;]+);$/gm, NAME = /[A-Za-z_]\w*/g;

export function lets(code: string): string {
  const at = code.search(/^@(fragment|vertex|compute)\b/m), types = new Map<string, string>();
  if (at < 0) return code;
  const head = code.slice(0, at), lines = code.slice(at).split('\n');
  for (const m of head.matchAll(DECLARED)) types.set(m[1], m[2]);
  if (!types.size) return code;
  for (const m of head.replace(DECLARED, '').matchAll(NAME)) types.delete(m[0]);

  // which braces each line stands in, and where each name is written and first and last seen
  const inside: number[][] = [], written = new Map<string, number>(), first = new Map<string, number>(), seen = new Map<string, number[]>(), open = [0];
  let blocks = 0;
  for (const [i, line] of lines.entries()) {
    const text = line.replace(/\/\/.*$/, ''), gives = /^\s*(\w+) = [^;]*;\s*$/.exec(text)?.[1];
    inside.push([...open]);
    for (const c of text) { if (c === '{') open.push(++blocks); else if (c === '}') open.pop(); }
    let whole = gives !== undefined;
    for (const m of text.matchAll(NAME)) {
      const n = m[0];
      if (!types.has(n) || text[m.index - 1] === '.') continue;
      if (!first.has(n)) { first.set(n, i); seen.set(n, []); }
      seen.get(n)!.push(i);
      if (n === gives && whole) {
        whole = false;
        // once more: it is a variable after all
        if (written.has(n)) types.delete(n); else written.set(n, i);
      } else if (n === gives || text[m.index - 1] === '&' || /^\s*(\.\w+|\[[^\]]*\])*\s*([-+*/%&|^]|<<|>>)?=(?!=)/.test(text.slice(m.index + n.length)) || /^\s*(\.\w+|\[[^\]]*\])*\s*(\+\+|--)/.test(text.slice(m.index + n.length))) types.delete(n);
    }
  }
  const made = new Set<string>();
  for (const [n, i] of written) {
    const type = types.get(n);
    if (!type || first.get(n) !== i) continue;
    const own = inside[i].at(-1)!;
    if (!seen.get(n)!.every((j) => inside[j].includes(own))) continue;
    lines[i] = lines[i].replace(`${n} = `, `let ${n} : ${type} = `);
    made.add(n);
  }
  return head.replace(DECLARED, (line, n: string) => (made.has(n) ? '' : line)).replace(/\n{3,}/g, '\n\n') + lines.join('\n');
}

/** Two kinds of name hold a number that is another one each time or in each place, though all else is the same: a list of numbers goes by the number of its node, and
 *  what a vertex shader works out by how much was worked out for its pixels before. So the ground's shaders, the longest there are, never were the ones the browser
 *  had kept, nor those made ahead (ahead.ts). Here both are counted in the order they come. */
export function counted(code: string): string {
  for (const name of ['NodeBuffer_', 'VERTEX_nodeVar']) {
    if (!code.includes(name)) continue;
    const seen = new Map<string, number>();
    code = code.replace(new RegExp(`${name}(\\d+)`, 'g'), (_, n: string) => { if (!seen.has(n)) seen.set(n, seen.size); return name + seen.get(n); });
  }
  return code;
}

interface Builder { vertexShader: string | null; fragmentShader: string | null; computeShader: string | null; buildCode(): void }

/** Every shader three.js writes for this renderer goes through `lets`. `?lets=off`: as three.js wrote it. */
export function sparing(renderer: THREE.WebGPURenderer): void {
  const b = renderer.backend as unknown as { isWebGPUBackend?: boolean; createNodeBuilder(...a: unknown[]): Builder };
  if (!b.isWebGPUBackend || new URLSearchParams(location.search).get('lets') === 'off') return;
  const make = b.createNodeBuilder;
  b.createNodeBuilder = (...a) => {
    const n = make.apply(b, a), build = n.buildCode;
    n.buildCode = () => {
      build.call(n);
      for (const k of ['vertexShader', 'fragmentShader', 'computeShader'] as const) if (n[k]) n[k] = lets(counted(n[k]));
    };
    return n;
  };
}
