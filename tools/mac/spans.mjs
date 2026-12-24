// Has every function of a built script say when it is at work, for an engine that has no profiler to ask (Safari's).
//   node tools/mac/spans.mjs FILE.js ...            rewrites the files where they are; built with --minify false, so that names mean something
//
// Then `__spans.take()` in the page gives [[function, calls, milliseconds], ...] since it was last asked: each function's own time, without what it had others do
// that say so themselves. A function that waits (await, yield) is not at work meanwhile. Short functions, under LEAST letters, and OFTEN count toward whoever called them:
// they run by the million, and timing them would cost more than they do. run.mjs asks at each stop of the page when a request says "functions": true.
// Everything runs slower with it, so it says who, not how long an opening takes.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { basename, join } from 'node:path';
import { pathToFileURL } from 'node:url';

const LEAST = 400, OFTEN = /^hypot/;
const need = createRequire(join(process.env.SPANS_FROM ?? process.cwd(), 'package.json')), { parseAst } = await import(pathToFileURL(need.resolve('rollup/parseAst')).href);

/** Goes before the script, once a page. */
const HEAD = `const __spans = (globalThis.__spans ??= (() => {
  const names = [], calls = [], took = [], stack = [], met = [];
  let last = 0;
  const to = (t) => { if (stack.length) { const id = stack[stack.length - 1].id; if (!calls[id] && !took[id]) met.push(id); took[id] += t - last; } last = t; };
  return {
    names(list) { const n = names.length; for (const q of list) { names.push(q); calls.push(0); took.push(0); } return n; },
    go(id) { const q = { id, on: true }; to(performance.now()); stack.push(q); if (!calls[id] && !took[id]) met.push(id); calls[id]++; return q; },
    end(q) { if (!q.on) return; to(performance.now()); q.on = false; while (stack.length && stack.pop() !== q); },
    wait(q, v) { this.end(q); return v; },
    back(q, v) { if (!q.on) { to(performance.now()); q.on = true; stack.push(q); } return v; },
    take() { to(performance.now()); const all = [...new Set(met)].map((id) => [names[id], calls[id], took[id]]); for (const id of met) calls[id] = took[id] = 0; met.length = 0; return all; },
  };
})());
`;

for (const file of process.argv.slice(2)) {
  const code = await readFile(file, 'utf8'), ast = parseAst(code), names = [], put = [];
  const line = (() => { const at = [0]; for (let i = code.indexOf('\n'); i >= 0; i = code.indexOf('\n', i + 1)) at.push(i + 1); return (p) => { let a = 0, b = at.length; while (b - a > 1) { const m = (a + b) >> 1; at[m] <= p ? (a = m) : (b = m); } return a + 1; }; })();
  /** `from`: the function being timed that this stands in, or null */
  const walk = (n, name, from) => {
    if (!n || typeof n.type !== 'string') return;
    let inside = from;
    if (/^(FunctionDeclaration|FunctionExpression|ArrowFunctionExpression)$/.test(n.type)) {
      const body = n.body, timed = body.type === 'BlockStatement' && body.end - body.start >= LEAST && !OFTEN.test(n.id?.name ?? name ?? '');
      inside = null;
      if (timed) {
        const id = names.push(`${n.id?.name ?? name ?? '?'}:${line(n.start)}`) - 1, q = `__q${id}`;
        inside = q;
        // ("use strict" and the like have to stay first)
        const first = body.body.find((s) => !s.directive), at = first ? first.start : body.start + 1;
        put.push([at, `const ${q} = __spans.go(__at + ${id}); try { `], [body.end - 1, ` } finally { __spans.end(${q}); }`]);
      }
    }
    if (from && inside === from && (n.type === 'AwaitExpression' || (n.type === 'YieldExpression'))) {
      // the thing waited for is worked out still at work; then not, until the answer is there
      put.push([n.start, `__spans.back(${from}, `]);
      if (n.argument) put.push([n.argument.start, `__spans.wait(${from}, `], [n.argument.end, ')']);
      else put.push([n.end, ` __spans.wait(${from})`]);
      put.push([n.end, ')']);
    }
    for (const [k, v] of Object.entries(n)) {
      if (k === 'type' || !v || typeof v !== 'object') continue;
      const called = n.type === 'VariableDeclarator' ? n.id.name : n.type === 'MethodDefinition' ? `${n.kind === 'constructor' ? 'new ' : ''}${name ?? ''}${n.kind === 'constructor' ? '' : `.${n.key.name ?? '?'}`}` : n.type === 'PropertyDefinition' ? `${name ?? ''}.${n.key.name ?? '?'}` : n.type === 'Property' ? n.key.name ?? name : n.type === 'AssignmentExpression' ? n.left.property?.name ?? n.left.name ?? name : /^Class/.test(n.type) ? n.id?.name ?? name : /Function/.test(n.type) ? `${n.id?.name ?? name ?? '?'}>` : name;
      for (const c of Array.isArray(v) ? v : [v]) walk(c, called, inside);
    }
  };
  walk(ast, undefined, null);
  // (what is put in at one spot stays in the order it was asked for, but ends come before beginnings, the inner end first)
  const order = put.map((p, i) => [...p, i, /^[ )]/.test(p[1]) ? 0 : 1]).sort((a, b) => a[0] - b[0] || a[3] - b[3] || (a[3] ? a[2] - b[2] : 0));
  let out = `${HEAD}const __at = __spans.names(${JSON.stringify(names)});\n`, from = 0;
  for (const [at, text] of order) { out += code.slice(from, at) + text; from = at; }
  // (imports may stand anywhere at the top of a module, so the head can go before them)
  await writeFile(file, out + code.slice(from));
  console.log(`${basename(file)}: ${names.length} functions say when they are at work`);
}
