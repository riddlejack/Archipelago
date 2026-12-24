// How roads look in the country a world lies in, and what drives on them, as photocopy/road_tables.py and
// photocopy/traffic_tables.py write them. What each field means is told there.

export type Line = [kind: 'dash' | 'solid' | 'double' | 'double_dash' | 'solid_dash' | 'none', dash: number, gap: number, width: number];
type RGB = [number, number, number];

export interface RoadPost {
  shape: 'flat' | 'wedge' | 'round' | 'square' | 'half_round'; height: number; width: number; body: string;
  bands: [fromTop: number, height: number, colour: string][]; reflectors: [colour: string, side: 'near' | 'far', shape: 'dot' | 'bar'][]; spacing: number; share: number;
}

export interface RoadLook {
  middle_colour: string; middle_town: Line; middle_open: Line; middle_ban: [string, string]; middle_from: number; lane: RGB;
  crossing: [string, number, number, number]; crossing_share: number; stop_line_width: number; give_way: string; arrows_share: number; words: string[];
  parking_marks: string; kerb_paint: [string, string, number][];
  tar: RGB; tar_new: RGB; chip: number; smooth: number; patched: number; sealed_cracks: number; cracked: number; concrete: number; seams: boolean;
  shoulder_open: string; shoulder_width: number; soil: RGB; unpaved_share?: number;
  posts: RoadPost[]; rail: string; chevron: [string, string];
  poles: { material: string; height: number; arms: number; notes: string }; wires: number; wires_at: string;
  signs: {
    post: string; post_colour: string; back_colour: string; warn: [shape: string, ground: string, border: string]; stop: [shape: string, word: string]; speed: [style: string, unit: string];
    yield_word: string; street_name: [ground: string, ink: string, place: string]; direction: Record<string, [string, string]>;
  };
  signals: { mount: string; housing: string; backplate: [boolean, string] };
  lamp: [head: string, light: string];
  plates: { front: [string, string, string]; rear: [string, string, string]; stripe: [string, string] };
  /** things as big as a hand that lie along ten metres of a town's kerb */ litter?: number;
  clues: string[]; sure: number;
}

export interface TrafficLook {
  /** shares of what moves, by kind (KINDS), in a town and on a country road */
  bodies: Record<string, number>; bodies_open: Record<string, number>;
  /** the year all this is of */ year?: number;
  age: number; old_share: number; dirt: number; colours: Record<string, number>;
  livery: Record<string, [share: number, body: string, second: string][]>;
  park: Record<string, number>; park_gap: number; full: number; against: number;
  /** traffic against what is usual */ busy?: number; /** how many of those with a motorcycle or scooter are out on it, the day being as cold as it is */ ridden?: number;
  lane_discipline: number; filter: number; follow: number; speed_town: number; speed_open: number; turn_on_red: boolean; priority: 'right' | 'main' | 'all_way_stop' | 'none';
  jaywalk: number; walk_in_road: number; pavement_obstructed: number;
  cycle: Record<string, number>; cycle_colour: string | null; cycle_where: 'whole' | 'conflicts'; open_shoulder_walk: number; livestock: string[]; bus_lane: string | null;
  by_hour: [number[], number[]]; left: boolean; wheel_right: number; carless: boolean; see: string[]; sure: number;
  /** what the law comes to here (photocopy/lanes.py, rules): metres kept clear by parked cars, and what is allowed */
  rules?: { junction: number; crossing: number; hydrant: number; stop: number; driveway: number; against: boolean; pavement: boolean; hill: boolean; use_crossing: number; cross_anywhere: boolean; filter: boolean; bicycle_on_pavement: boolean };
}
