// three's shader nodes with their types let go: the published types can't follow swizzles and mixed arithmetic yet, and
// the shaders are checked by being compiled and looked at.
import * as TSL from 'three/tsl';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const {
  Break, Continue, Fn, If, Loop, Return, abs, acos, all, any, asin, atan, attribute, blendColor, bool, cameraFar, cameraNear, cameraProjectionMatrix, cameraProjectionMatrixInverse, cameraViewMatrix, cameraWorldMatrix, clamp, color, convertToTexture, cos, cross, cubeTexture, dFdx, dFdy, depth, dot, equal, exp, exp2, faceDirection, float, floor, fract, frontFacing, frameId, fwidth, getViewPosition, greaterThan, hash, instanceIndex, int, interleavedGradientNoise, ivec2, ivec3, length, lights, lessThan, linearDepth, log2, mat3, mat4, max, min, mix, mod, modelWorldMatrix, mrt, nodeObject, normalGeometry, normalLocal, normalView, normalWorld, normalize, not, oneMinus, output, pass, perspectiveDepthToViewZ, positionGeometry, positionLocal, positionView, positionViewDirection, positionWorld, pow, premultiplyAlpha, property, reference, reflect, reflector, refract, renderGroup, renderOutput, rotate, rotateUV, round, rtt, sRGBTransferEOTF, sRGBTransferOETF, screenCoordinate, screenSize, screenUV, select, shadowPositionWorld, sign, sin, smoothstep, sqrt, step, storage, tan, texture, texture3D, textureLoad, textureSize, time, transformNormalToView, triNoise3D, uint, uniform, uniformArray, uniformTexture, uv, uvec2, varying, varyingProperty, vec2, vec3, vec4, velocity, vertexColor, viewZToPerspectiveDepth, viewportDepthTexture, viewportSharedTexture, viewportUV,
} = TSL as any;

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;
/** Where the eye is. While a surface is being taken out of the page (take.ts) there is none: each point is then seen square on from near by. */
export const cameraPosition: N = !new URLSearchParams(location.search).has('take') ? (TSL as N).cameraPosition
  : (TSL as N).Fn((b: { shaderStage: string | null; material?: { userData: { take?: boolean; facing?: N } } }) => {
    const u = b.material?.userData;
    return u?.take && u.facing && b.shaderStage === 'fragment' ? (TSL as N).positionWorld.add(u.facing.mul(4)) : (TSL as N).cameraPosition;
  })();

const taking = new URLSearchParams(location.search).has('take');
/** 1 while take.ts asks where the corners of things are: one that a material hides must still say so, or it would be taken to lie at the middle of the world. */
export const whole: N = (TSL as N).uniform(0);
/** How much of the fallen rock that is only painted on the ground shows: none in what is taken out of the viewer, which gets real blocks (photocopy/gltf.py). */
export const strewn: N = (TSL as N).uniform(1);
/** Leave this pixel out, always or `when`. */
export const Discard: N = !taking ? (TSL as N).Discard : (when?: N): N => (TSL as N).Discard(when === undefined ? whole.lessThan(0.5) : when.and(whole.lessThan(0.5)));
