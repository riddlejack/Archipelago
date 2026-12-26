// Which finds of faults.mjs a visitor would see and call broken: how big each kind has to be, and how near to where one arrives.
const LEAST = {
  hanging: [0.5, 160], overhanging: [0.8, 200], 'house under water': [0.3, 400], 'house in open water': [1e9, 0], 'house sunk': [1.2, 200], 'house in the air': [0.7, 200], 'hole in a roof': [1.5, 200],
  'tree in the air': [0.6, 150], 'tree sunk': [1.5, 100], 'tree through a house': [2.5, 150], 'tree in a wall': [2.5, 60], 'tree against a wall': [2.5, 60], 'path loses its side': [1.7, 100], 'tree in water': [0.7, 200], 'tree in the road': [0.9, 150],
  'road under water': [0.3, 300], 'road through a house': [4, 150], 'step in a road': [0.45, 200], 'path breaks off': [1.2, 150],
  'street not drawn': [15, 200], 'kerb waves': [0.2, 80], 'kerb goes up and down': [0.13, 80], 'ground comes through': [0.13, 80], 'pavement under water': [1e9, 0], 'water over its bank': [0.6, 200],
  'road in the air': [0.55, 150], 'pavement in the air': [0.55, 150], 'road tilts': [0.4, 100], 'pavement tilts': [0.6, 100], 'scrap of tar': [4, 80],
  'person in the air': [0.15, 120], 'person sunk': [0.15, 120], 'person in water': [0.3, 200], 'person in a wall': [0, 80], 'person stands in the road': [1, 80],
  'car in the air': [0.4, 120], 'car sunk': [0.4, 120], 'car in water': [0.2, 200], 'car in a wall': [1, 100], 'cars in each other': [0, 100],
  'animal in the air': [0.3, 120], 'animal sunk': [0.3, 120], 'animal in water': [0.5, 120],
  'teeth before a wall': [0.35, 120], 'spike in the land': [2.5, 200], 'pit in the land': [2.5, 200], 'seam in the land': [2, 700],
};
export const grave = (r) => (r.faults ?? []).filter((f) => { const l = LEAST[f.kind]; return !l || (f.size >= l[0] && (f.from ?? 0) <= l[1]); });
