// The High places island: the Hallstatt bowl at dawn on 28 April 2025. Assembles the cut, its forest and its
// town on a stage and runs the morning's clock, 06:00 to 08:30. Today the stage is the stand-in; the engine's
// takes its place (IslandDef in site/src/islands/types.ts) and this file keeps only what is the island's.
import * as THREE from 'three/webgpu';
import { createStage, type Stage, type View } from './_stage-standin';
import { loadCut, type Cut, type CutName } from './cut';
import { createCanopy, createGround } from './ground';
import { createHeroes } from './heroes';
import { COVER_MIN, createEnv, SPAN_MIN, type Env } from './light';
import { createTown } from './town';
import { createTrees } from './trees';

export interface HighPlacesOptions {
  canvas: HTMLCanvasElement;
  cut?: CutName;
  /** minutes after 06:00 to start at; default 07:03, the stack's last frame */
  minute?: number;
  /** hold the clock */
  hold?: boolean;
  mirror?: boolean;
  town?: boolean;
  forest?: boolean;
  scale?: number;
}

export interface HighPlaces {
  stage: Stage;
  cut: Cut;
  env: Env;
  tripodAt(e: number, n: number): void;
  minute(): number;
  setMinute(m: number, hold?: boolean): void;
  label(): string;
}

/** Replayed minutes per real second: the morning in about a minute and a half, slower round the cover's minute. */
const RATE = 1.9;

export async function mountHighPlaces(o: HighPlacesOptions): Promise<HighPlaces> {
  const cut = await loadCut(o.cut ?? 'bowl');
  const env = createEnv(cut);
  const stage = await createStage(o.canvas, cut, env, { mirror: o.mirror, scale: o.scale });
  stage.scene.add((await createGround(cut, env)).object);
  if (o.forest !== false) {
    // near cuts: a tree for every surveyed crown over a dark understorey; the whole lake: the canopy as one surface
    const trees = cut.name === 'lake' ? null : await createTrees(cut, env);
    if (trees) stage.scene.add(trees.object);
    else stage.scene.add(createCanopy(cut, env).object);
  }
  if (o.town !== false) {
    const town = await createTown(cut, env);
    if (town) stage.scene.add(town.object);
    const heroes = createHeroes(cut, env);
    if (heroes) stage.scene.add(heroes.object);
  }

  // where he stood: solved from the stack photograph (pipeline/island_high_places.py, VANTAGE_XY), with the
  // lens's heading, pitch and field as the frame shows them. `gps` is the phone's record of the same morning.
  const v = cut.doc.places.vantage, g = cut.doc.places.vantage_gps, c = cut.doc.places.church;
  const look = (x: number, z: number): View => {
    const [bx, bz] = cut.bearing(v.heading_deg);
    const t = Math.tan(THREE.MathUtils.degToRad(v.pitch_deg));
    return { from: [x, v.eye_m, z], to: [x + bx * 200, v.eye_m + t * 200, z + bz * 200], fov: v.fov_v_deg };
  };
  stage.views.vantage = look(v.x, v.z);
  stage.views.gps = look(g.x, g.z);
  // a candidate tripod spot by its map coordinates (metres east and north of the origin), for the choices page
  // the lens is turned so the Evangelical tower stands where it does in the frame, 0.85 degrees right of centre
  const tripodAt = (e: number, n: number) => {
    const [x, z] = cut.fromMap(e, n);
    const [tx, tz] = cut.fromMap(10.0, 64.9);
    const a = Math.atan2(tx - x, -(tz - z)) - THREE.MathUtils.degToRad(0.85);
    const t = Math.tan(THREE.MathUtils.degToRad(v.pitch_deg));
    stage.cam({ from: [x, v.eye_m, z], to: [x + Math.sin(a) * 200, v.eye_m + t * 200, z - Math.cos(a) * 200], fov: v.fov_v_deg });
  };
  stage.views.town = { from: [c.x + 150, 260, c.z + 620], to: [c.x - 40, 30, c.z], fov: 30 };
  stage.views.front = { from: [c.x + 20, 38, c.z + 330], to: [c.x - 20, 22, c.z], fov: 30 };
  stage.views.church = { from: [c.x + 55, 16, c.z + 95], to: [c.x - 6, 19, c.z - 4], fov: 30 };
  stage.views.roofs = { from: [c.x + 120, 120, c.z + 190], to: [c.x - 30, 14, c.z - 10], fov: 30 };
  stage.views.wall = { from: [c.x - 200, 420, c.z + 900], to: [c.x, 330, c.z - 400], fov: 30 };

  let minute = o.minute ?? COVER_MIN;
  let hold = !!o.hold;
  let dir = 1;
  env.setMinute(minute);
  stage.onFrame((dt, t) => {
    env.uTime.value = t;
    if (hold) return;
    // out to 08:30 and back to 06:00: the light's edge comes down the wall and climbs it again; no jump
    const near = 1 - 0.55 * Math.exp(-(((minute - COVER_MIN) / 9) ** 2));
    minute += dir * dt * RATE * near;
    if (minute >= SPAN_MIN) { minute = SPAN_MIN; dir = -1; }
    if (minute <= 0) { minute = 0; dir = 1; }
    env.setMinute(minute);
  });
  stage.start();
  return {
    stage, cut, env, tripodAt,
    minute: () => minute,
    setMinute(m, h = true) { minute = m; hold = h; env.setMinute(m); },
    label: () => env.label(),
  };
}
