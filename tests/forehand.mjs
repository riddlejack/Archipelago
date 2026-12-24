// Shaders that differ in numbers only become one form, and each finds its own numbers in it again (viewer/src/forehand-sums.ts).
//   node --experimental-strip-types tests/forehand.mjs
import assert from 'node:assert/strict';
import { fits, form, plain, read, shape } from '../viewer/src/forehand-sums.ts';

const shader = (rock, layer, low) => `diagnostic( off, derivative_uniformity );
struct NodeBuffer_37490Struct {
	value : array< vec4<f32>, 96 >
};
@binding( 4 ) @group( 1 ) var<uniform> NodeBuffer_37490 : NodeBuffer_37490Struct;
	let nodeVar0 : f32 = ( ( a.x * ${rock} ) + 0.5 );
	let nodeVar1 : vec4<f32> = textureSampleGrad( nodeUniform2, nodeUniform2_sampler, uv, ${layer}, ( dx * vec2<f32>( ${low}, -0.25 ) ), dy );
	let nodeVar2 : f32 = NodeBuffer_37490.value[ 15u ].x;
	nodeVar3 = ( ( nodeVar0 - 1e-7 ) / ${rock} );`;
const a = shader('1.44', 9, '-131072.0'), b = shader('1.152', 8, '0.0'), one = shape([a, b], 2, 1), f = form(one);

assert.equal(plain(shader('1.0', 1, '1.0')).includes('37490'), false);
assert.ok(one.trimEnd().endsWith('@group( 2 ) @binding( 1 ) var<uniform> OWN : array< vec4<f32>, 1 >;'));
assert.ok(one.indexOf('diagnostic(') < one.indexOf('@group( 2 )'), 'directives come before all else');
assert.equal(f.bones, read(a).bones);
assert.deepEqual([...fits(f.form, read(a).numbers)], [1.44, 9, -131072, 1.44].map(Math.fround));
assert.deepEqual([...fits(f.form, read(b).numbers)], [1.152, 8, 0, 1.152].map(Math.fround));
// a third place, which nobody had seen
assert.deepEqual([...fits(f.form, read(shader('2.0', 3, '7.5')).numbers)], [2, 3, 7.5, 2]);
// a number that was the same in both is part of the form
assert.equal(fits(f.form, read(a.replace('+ 0.5', '+ 0.6')).numbers), null);
assert.equal(shape([a, a], 2, 1), a);
console.log('forehand: right');
