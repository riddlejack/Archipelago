// What makes shaders of different places alike (forehand.ts says what for). Two cities have the same ground, but in one its rock is 1.44 m thick
// and in the other 1.152, and three.js writes such numbers into the text of the shader. So a text that was seen in several places, with other
// numbers here and there, is kept once, as a form: where it differed it reads the number from a list, and the list is handed over with the shader.
//
//   let a : f32 = ( b / 1.44 );   let a : f32 = ( b / 1.152 );   ->   let a : f32 = ( b / OWN[ 0 ].x );
//
// The numbers are found by comparing (site/tools/shaders.mjs), so nobody who writes a material need think of it. What a shader works out is the same,
// but for the last bit of a sum of two such numbers, which the browser would have added up beforehand.

/** A number in a shader: not part of a name, nor counted as `3u` or `2i`; and those that a form reads from its list. */
const NUMBER = /i32\( OWN\[ (\d+) \]\.([xyzw]) \)|OWN\[ (\d+) \]\.([xyzw])|(?<![\w.])(-?\d+(?:\.\d*)?(?:e[-+]?\d+)?)(?![\w.])/g;
const FIRST = /^\/\/ (\d+) numbers of its own, group (\d+)\n/, LAST = '\n@group( ', AXES = 'xyzw';
/** lines in which a number says what a thing is, and can't be read from anywhere */
const FIXED = /^\s*(@|var|struct|value :|diagnostic|enable|fn |const )|array</;

export interface Read { /** the text with # for every number that could be another */ bones: string; numbers: string[] }
export interface Form { /** which number of the list stands at each place, or -1 and the number it always is */ list: number[]; always: string[]; count: number; group: number }

/** The same shader with three.js's buffers counted from nought: their names count on through a visit. */
export function plain(code: string): string {
  const names = new Map<string, string>();
  return code.replace(/\bNodeBuffer_(\d+)/g, (_, n: string) => { let k = names.get(n); if (k === undefined) names.set(n, (k = `NodeBuffer_${names.size}`)); return k; });
}

function numbers(code: string, each: (own: number, number: string) => string): string {
  let out = '', from = 0;
  while (from < code.length) {
    const end = code.indexOf('\n', from) + 1 || code.length, line = code.slice(from, end);
    out += FIXED.test(line) ? line : line.replace(NUMBER, (_, i: string | undefined, ia: string, k: string | undefined, ka: string, n: string) => (i !== undefined ? each(+i * 4 + AXES.indexOf(ia), '0') : k !== undefined ? each(+k * 4 + AXES.indexOf(ka), '0.0') : each(-1, n)));
    from = end;
  }
  return out;
}

export function read(code: string): Read {
  const l: string[] = [];
  return { bones: numbers(code, (_, n) => { l.push(n); return n.includes('.') || n.includes('e') ? '#' : '#i'; }), numbers: l };
}
/** What a text of a list is, if it is a form. */
export function form(text: string): { bones: string; form: Form } | null {
  const m = FIRST.exec(text);
  if (!m) return null;
  const list: number[] = [], always: string[] = [];
  const bones = numbers(text.slice(m[0].length, text.lastIndexOf(LAST)), (own, n) => { list.push(own); always.push(n); return n.includes('.') || n.includes('e') ? '#' : '#i'; });
  return { bones, form: { list, always, count: +m[1], group: +m[2] } };
}
/** The numbers a shader hands over to be drawn by a form, or null if it is another. */
export function fits(f: Form, numbers_: string[]): Float32Array<ArrayBuffer> | null {
  if (numbers_.length !== f.list.length) return null;
  const out = new Float32Array(Math.ceil(f.count / 4) * 4), set = new Uint8Array(f.count);
  for (let i = 0; i < numbers_.length; i++) {
    const k = f.list[i], n = numbers_[i];
    if (k < 0) { if (n !== f.always[i]) return null; } else {
      const v = Math.fround(+n);
      if (set[k] && out[k] !== v) return null;
      out[k] = v; set[k] = 1;
    }
  }
  return out;
}

/** One form for texts that differ in numbers only. (Two that were the same in each of these places still get a number each: elsewhere they may differ.) */
export function shape(texts: string[], group: number, binding: number): string {
  const all = texts.map((t) => read(t).numbers);
  let count = 0;
  const at = all[0].map((n, i) => (all.every((l) => l[i] === n) ? -1 : count++));
  if (!count) return texts[0];
  let i = 0;
  const body = numbers(texts[0], (_, n) => {
    const k = at[i++];
    if (k < 0) return n;
    const own = `OWN[ ${k >> 2} ].${AXES[k & 3]}`;
    return n.includes('.') || n.includes('e') ? own : `i32( ${own} )`;
  });
  return `// ${count} numbers of its own, group ${group}\n${body}${LAST}${group} ) @binding( ${binding} ) var<uniform> OWN : array< vec4<f32>, ${Math.ceil(count / 4)} >;\n`;
}
