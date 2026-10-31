// The hook for a room's generated layers (the Abisko aurora, snow, frost, sled team, polar dial).
//
// A room whose sections declare grounds renders, behind its content and never over a photograph:
// - one fixed, viewport-sized host, [data-layer-sky] (for things anchored to the screen: the aurora
//   behind the night sections, falling snow);
// - one host per section, [data-layer-slot="<section id>"], absolutely filling that section (for
//   things anchored to the page: a line along the top of the dog section, paw prints);
// - in the rail, [data-instrument="polar-dial"], the night instrument's slot under the map.
// A layer registers with registerRoomLayer(roomId, layer). The room mounts it once (now, or when the
// room is ready), gives it the hosts, and calls frame(state) on every scroll, resize, hover and focus
// change; a layer that animates on its own sets `animate: true` and is called every animation frame
// while the page is visible. Under prefers-reduced-motion the room calls frame() only on those events
// and state.reducedMotion is true: draw the still end state. Nothing here may move the page.

import type { Ground } from './room.ts';
import type { GroundState } from './ground.ts';

export interface LayerSection {
  id: string;
  ground: Ground | null;
  /** document y of the section's top and bottom, px */
  top: number;
  bottom: number;
  /** 0 when the section's top meets the viewport's bottom, 1 when its bottom meets the viewport's top */
  progress: number;
  /** share of the viewport the section covers, 0..1 */
  visible: number;
}

export interface LayerPhoto {
  id: string;
  /** the section the photo sits in */
  section: string | null;
  /** on screen, viewport px */
  rect: { left: number; top: number; width: number; height: number };
  /** the photo is under the pointer or has keyboard focus (else it is only the largest in view) */
  hovered: boolean;
}

export interface LayerState {
  /** window.scrollY, viewport size, and progress through the whole room (0..1) */
  scrollY: number;
  vw: number;
  vh: number;
  progress: number;
  sections: LayerSection[];
  /** the ground: share of day, phase (night, whiteout, day, blue-hour), the colour on screen */
  ground: GroundState & { css: string };
  /** the photograph the room is showing in its caption: hovered or focused, else the largest in view */
  active: LayerPhoto | null;
  /** last pointer position in viewport px, or null (touch, or outside the window) */
  pointer: { x: number; y: number } | null;
  reducedMotion: boolean;
  /** milliseconds, performance.now() */
  now: number;
}

export interface LayerHosts {
  room: HTMLElement;
  sky: HTMLElement | null;
  slots: Map<string, HTMLElement>;
  instrument: HTMLElement | null;
}

export interface RoomLayer {
  /** set true to be called every animation frame (still only while the page is visible) */
  animate?: boolean;
  /** with animate: whether the layer has anything to move at this state (default yes). When no layer
   * wants frames the room's loop stops entirely; scrolls, resizes, hovers and focus still call frame(). */
  wants?(state: LayerState): boolean;
  mount(hosts: LayerHosts, state: LayerState): void;
  frame(state: LayerState): void;
  unmount?(): void;
}

type Listener = (layer: RoomLayer) => void;
const layers = new Map<string, RoomLayer[]>();
const listeners = new Map<string, Listener[]>();

/** Add a generated layer to a room (by its RoomConfig id, e.g. "abisko"). */
export function registerRoomLayer(roomId: string, layer: RoomLayer): void {
  layers.set(roomId, [...(layers.get(roomId) ?? []), layer]);
  for (const fn of listeners.get(roomId) ?? []) fn(layer);
}

/** The room's side: every layer registered so far, then each one registered later. */
export function onRoomLayer(roomId: string, fn: Listener): void {
  listeners.set(roomId, [...(listeners.get(roomId) ?? []), fn]);
  for (const l of layers.get(roomId) ?? []) fn(l);
}
