// THE SAME AGAIN, ELSEWHERE. A frame of a city is five or six hundred things drawn, one after another, and for each of them three.js goes over
// everything its shader reads: every number, whether it changed, every picture, whether it is still the one on the card. That is most of the
// page's work in a frame, and nearly all of it is done again and again: of 545 things in a frame at Times Square 438 wear a material that another
// thing in the same pass has just been drawn with, by the same shader. There is nothing to find out for them but where they stand.
//
// So whoever comes first with a shader and a material in a pass is drawn as three.js does it, and leads. Those who follow with the same two
// take over what it found: only the numbers that are each thing's own are worked out, sent if they changed, and it is drawn. What is
// asked of a follower all the same: that it was once drawn in full (`at`), and that since then no picture, sampler or list that its shader reads
// has been swapped for another (`epoch`, which goes up when the leader finds a different one).
//
// And most of them stand in the same place: a city's houses, streets and cars are laid out in the world's own metres, so what is each thing's own
// comes out as it did for the one before. Such a thing needs no list of numbers of its own on the card either. It is drawn with the other's
// (`twin`), and the card is told nothing but its shape: of 685 things a frame in a draft of Soho some 480.
//
// The sun's maps are five passes a frame over the whole world, and what throws no shadow (tufts, paint, paving, whatever lies in the shade of a hill) was looked for in the sun's view, put in a
// list, sorted, and only then passed over: of 1750 things looked at in each at Dumbo some forty were drawn. Now it is passed over at once (`?throws=all`: as before).
//
// Switches: ?follow=off, ?twins=off
import { flat } from './flat';
import * as THREE from 'three/webgpu';

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type N = any;

/** what is known of a shader (three's NodeBuilderState) */
interface Shader {
  /** may anybody follow: nothing is to be done before or after each single thing */
  plain: boolean;
  /** what has to be asked anew for each thing, such as where it stands */
  own: N[];
  /** what the last leader found in it: pictures and which copy of each on the card, samplers, lists */
  held: unknown[];
  epoch: number;
  /** whose own numbers were found last, and what they are */
  twin: N;
  now: unknown[];
}

/** Its value is the same for everything that wears the material: a number of the material or of some one thing, a picture, the marker of a group. */
const common = (n: N): boolean => n.isTextureNode || n.type === 'UniformGroupNode' || n.type === 'MaterialReferenceNode' || (n.type === 'ReferenceNode' && !!n.object);
const each = (n: N): boolean => n.getUpdateBeforeType?.() === 'object' || n.getUpdateAfterType?.() === 'object';

/** nothing done to it just before it is drawn, which might set a number that no node asks for */
const still = THREE.Object3D.prototype.onBeforeRender;

/** `on` may be set, to time one against the other */
export interface Follows { on: boolean; twins: boolean; drawn: number; followed: number; alike: number }

export function followers(renderer: THREE.WebGPURenderer): Follows {
  const count: Follows = { on: true, twins: true, drawn: 0, followed: 0, alike: 0 }, r = renderer as N, { _nodes: nodes, _bindings: bindings, _objects: objects, _geometries: geometries, _pipelines: pipelines, backend } = r;
  const whole = r._renderObjectDirect, scene = r._renderScene;
  if (!whole || !scene || !nodes?.updateGroup || !bindings?.textures || !objects?.get || !geometries || !pipelines || new URLSearchParams(location.search).get('follow') === 'off') return count;
  count.twins = new URLSearchParams(location.search).get('twins') !== 'off';
  const known = new WeakMap<object, Shader>(), at = new WeakMap<object, number>();
  /** in this pass: the material that each shader was last led with */
  let led = new Map<object, unknown>();

  let casting = false;
  const project = r._projectObject, skips = !!project && new URLSearchParams(location.search).get('throws') !== 'all';
  if (skips) r._projectObject = function (o: N, ...rest: N[]) {
    if (casting && o.isMesh && !o.castShadow && !o.children.length) return;
    project.call(this, o, ...rest);
  };

  r._renderScene = function (...a: N[]) {
    led = new Map();
    const over = a[0]?.overrideMaterial, was = casting;
    casting = !!over?.isShadowPassMaterial;
    if (casting) flat(over);
    // (one pass may ask for another in the middle, a mirror or the shadows; after it everybody is led anew)
    try { return scene.apply(this, a); } finally { led = new Map(); casting = was; }
  };

  const read = (state: N): Shader => ({
    plain: !state.updateBeforeNodes.some(each) && !state.updateAfterNodes.some(each), epoch: 0, held: [], twin: null, now: [],
    own: state.updateNodes.filter((n: N) => n.getUpdateType() === 'object' && !common(n)),
  });

  /** Write down what is one thing's own, after three.js or `own` has worked it out. Says whether it is what the last one's was. */
  const noted = (s: Shader): boolean => {
    const { now, own } = s;
    let i = 0, same = true;
    const see = (v: unknown): void => { if (now[i] !== v) { now[i] = v; same = false; } i++; };
    for (const n of own) {
      const v = n.uniformNode ? n.uniformNode.value : n.node && n.value === undefined ? n.node.value : n.value;
      const list = v?.elements ?? (Array.isArray(v) || ArrayBuffer.isView(v) ? v : null);
      if (list) for (let k = 0; k < list.length; k++) { if (typeof list[k] === 'object') return false; see(list[k]); }
      else if (typeof v === 'number' || typeof v === 'boolean') see(v);
      else if (v?.isColor) { see(v.r); see(v.g); see(v.b); }
      else if (v?.isVector2 || v?.isVector3 || v?.isVector4) { see(v.x); see(v.y); see(v.z); see(v.w); }
      else return false; // (something else: nobody is its twin)
    }
    return same;
  };

  /** Compare what the leader's shader reads with what the last one's did. */
  const compare = (s: Shader, ro: N): void => {
    let i = 0, other = false;
    const see = (v: unknown): void => { if (s.held[i] !== v) { s.held[i] = v; other = true; } i++; };
    for (const g of ro.getBindings()) {
      if (g.bindings[0]?.groupNode.shared) continue;
      for (const b of g.bindings) {
        if (b.isStorageBuffer) see(b.attribute);
        else if (b.isSampledTexture) { see(b.texture); see(bindings.textures.get(b.texture).generation); }
        else if (b.isSampler) see(b.samplerKey);
      }
    }
    if (other) s.epoch++;
  };

  r._renderObjectDirect = function (object: THREE.Mesh, material: N, sc: N, camera: N, lights: N, group: N, clipping: N, pass: N) {
    count.drawn++;
    if (!count.on || r._currentRenderBundle !== null) return whole.call(this, object, material, sc, camera, lights, group, clipping, pass);
    const ro = objects.get(object, material, sc, camera, lights, r._currentRenderContext, clipping, pass), state = ro._nodeBuilderState;
    let s = state ? known.get(state) : undefined;
    if (s && s.plain && led.get(state) === material && at.get(ro) === s.epoch) {
      count.followed++;
      ro.drawRange = object.geometry.drawRange;
      ro.group = group;
      geometries.updateForRender(ro);
      const frame = nodes.getNodeFrameForRender(ro);
      for (const n of s.own) frame.updateNode(n);
      if (count.twins) {
        if (noted(s) && s.twin && object.onBeforeRender === still) {
          count.alike++;
          pipelines.updateForRender(ro);
          if (!pipelines.isReady(ro)) return;
          const its = ro._bindings;
          ro._bindings = s.twin._bindings;
          try { backend.draw(ro, r.info); } finally { ro._bindings = its; }
          return;
        }
        s.twin = object.onBeforeRender === still ? ro : null;
      }
      for (const g of ro.getBindings()) {
        if (g.bindings[0].groupNode.shared) continue;
        for (const b of g.bindings) if (b.isUniformBuffer) {
          if (b.update()) backend.updateBinding(b);
          if (b.updateRanges.length > 0) b.clearUpdateRanges();
        }
      }
      pipelines.updateForRender(ro);
      if (pipelines.isReady(ro)) backend.draw(ro, r.info);
      return;
    }
    whole.call(this, object, material, sc, camera, lights, group, clipping, pass);
    const now = ro._nodeBuilderState;
    if (!now) return; // (its shader is still to come)
    s = known.get(now);
    if (!s) known.set(now, (s = read(now)));
    compare(s, ro);
    at.set(ro, s.epoch);
    led.set(now, material);
    noted(s);
    s.twin = object.onBeforeRender === still ? ro : null;
  };
  return count;
}
