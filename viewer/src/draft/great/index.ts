// GREAT BUILDINGS BY RULE: churches, mosques, lighthouses, palaces, town halls, castles, anywhere, from the record of a site alone (site.ts). No building has a rule of its
// own here: what one learns from one place goes into the rules for all of them. The rough copy, the finished place and the bench (../../../tools/great) call the same `raise`.
import { fallen, roofless } from './church-ruin';
import { Work } from './work';
import { brief } from './brief';
import type { Site } from './site';
import { church } from './church';
import { wear } from './wear';
import { light } from './light';
import { mosque, eastern } from './mosque';
import { palace } from './palace';
import { townhall, castle, station } from './town';
import { baroque } from './baroque';
import { oriental, temple } from './temple';

export { brief };
export interface Raised { position: Float32Array; normal: Int8Array; stuff: Uint8Array; colour: Uint8Array; size: Uint8Array; arc: Float32Array; water: Float32Array; index: Uint32Array; /** the way one looks when facing its front, degrees from north; the front's middle */ front: number; door: [number, number] }
/** What a builder says when it is done: which way its front lies. */
export interface Done { front: number; door: [number, number] }
export function raise(site: Site, fine: 0 | 1 | 2 = 2): Raised | null {
  const b = brief(site), w = new Work(fine); let d: Done | null = null;
  if (oriental(site, b.kind)) b.kind = 'temple'; // the map calls many a temple of the East a shrine, and its catalogue a museum
  switch (b.kind) {
    case 'church': d = (roofless(site) ? fallen(w, site, b) : /orthodox|byzantine/.test(b.manner) ? eastern(w, site, b) : /renaissance|baroque|classical/.test(b.manner) ? baroque(w, site, b) : null) ?? church(w, site, b); break;
    case 'mosque': case 'synagogue': d = mosque(w, site, b); break;
    case 'temple': d = temple(w, site, b); break;
    case 'lighthouse': case 'tower': d = light(w, site, b); break;
    case 'palace': case 'theatre': case 'museum': case 'parliament': d = palace(w, site, b); break;
    case 'townhall': d = townhall(w, site, b); break;
    case 'castle': d = castle(w, site, b); break;
    case 'station': d = station(w, site, b); break;
  }
  if (d && w.triangles) wear(w, (b.year > 1950 ? 0.25 : b.year > 1850 ? 0.45 : 0.65) * (/arabia|maghreb|levante|india|persia/.test(b.land) ? 0.75 : 1));
  return d && w.triangles ? { ...w.pack(), ...d } : null;
}
