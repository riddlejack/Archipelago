// What a TSL node is, for the type checker. three's typings (r186) give every node its GLSL type, `Node<'float'>`,
// `Node<'vec3'>`: a helper that takes or returns nodes names the one it means. Types only: nothing here reaches
// the bundle.
import type { Node } from 'three/webgpu';

export type F = Node<'float'>;
export type V2 = Node<'vec2'>;
export type V3 = Node<'vec3'>;
export type V4 = Node<'vec4'>;
