// A room's order, sizes and crops as Jack set them on the arranging page (tools/arrange/README.md), in place of the order
// in the room's _room.ts. Build time only: Room.astro reads one JSON file per room and one of crops, from ARRANGE_DIR (the
// arranging page's saves, for a preview build) or from src/arrangements/ (what he has approved, committed). With no file
// the room is as coded.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Photo } from '../../lib/content.ts';
import { RoomConfigError, type RoomConfig, type RoomItem, type RoomSection } from './room.ts';

/** What the arranging page saves for a room. */
export interface Arrangement {
  /** each section's items, whole, in order; a section it does not name is as coded */
  sections: Record<string, RoomItem[]>;
  /** the sections' order, every one named; absent: as coded */
  order?: string[];
  /** drawings and labels he has taken out of the room */
  aside?: RoomItem[];
}

const drawings = (items: readonly RoomItem[]): string[] => items.flatMap((it) => (it.kind === 'slot' ? [it.name] : [])).sort();
const clips = (layout: readonly RoomSection[]): string[] =>
  layout.flatMap((s) => s.items.flatMap((it) => (it.kind === 'row' ? it.cells.flatMap((c) => ('slot' in c ? [c.slot] : c.under && 'slot' in c.under ? [c.under.slot] : [])) : []))).sort();

/** The ground a section comes after (a section drawn inside a passage has none of its own). */
const groundBefore = (layout: readonly RoomSection[], id: string): string | undefined => {
  const own = layout.filter((s) => !s.drawnIn);
  return own.slice(0, own.findIndex((s) => s.id === id)).filter((s) => s.ground).pop()?.ground;
};

/**
 * The coded sections in the arrangement's order, with its items in them. A section's ground, label, gap and passage stay
 * with it. The first and last sections stay first and last and keep their drawings; every other drawing (slot) is in the
 * room once, in any section, or set aside (but for one that stays its section's first or last); every clip (a row's slot) is in the room once. A passage between two grounds
 * still comes after the ground it was drawn from, and a section drawn inside a passage stays before the section whose
 * gap holds it. An arrangement that breaks one of these (one made before a drawing was added, say) is refused.
 */
export function arrangeLayout(room: string, layout: readonly RoomSection[], a: Arrangement): RoomSection[] {
  const byId = new Map(layout.map((s) => [s.id, s]));
  const refuse = (why: string): never => {
    throw new RoomConfigError(`room ${room}: ${why}`);
  };
  for (const id of [...Object.keys(a.sections), ...(a.order ?? [])]) if (!byId.has(id)) refuse(`the arrangement names section ${id}, which the room does not have`);
  const check = (what: string, want: string, got: string) => {
    if (want !== got) refuse(`the arrangement of ${what} is out of date (it has ${got || 'none'}; the room has ${want || 'none'})`);
  };
  const order = a.order ?? layout.map((s) => s.id);
  check('its sections', [...byId.keys()].sort().join(', '), [...order].sort().join(', '));
  const out = order.map((id) => (a.sections[id] ? { ...byId.get(id)!, items: a.sections[id] } : byId.get(id)!));
  const ends = [0, layout.length - 1];
  if (ends.some((i) => out[i].id !== layout[i].id)) refuse(`sections ${ends.map((i) => layout[i].id).join(' and ')} are the room's first and last`);
  if (layout.length > 2) for (const i of ends) check(layout[i].id, drawings(layout[i].items).join(', '), drawings(out[i].items).join(', '));
  for (const it of layout.flatMap((s) => s.items)) if (it.kind === 'slot' && it.end && (out[out.length - 2].items.at(-1) as { name?: string } | undefined)?.name !== it.name) refuse(`${it.name} is its ending, and stands last`);
  for (const s of layout)
    for (const it of s.items) if (it.kind === 'slot' && it.stays && (out.find((x) => x.id === s.id)!.items.at(it.stays === 'first' ? 0 : -1) as { name?: string } | undefined)?.name !== it.name) refuse(`${it.name} is ${s.id}'s own scene, and stands ${it.stays} in it`);
  check('its drawings', drawings(layout.flatMap((s) => s.items)).join(', '), drawings([...out.flatMap((s) => s.items), ...(a.aside ?? [])]).join(', '));
  check('its clips', clips(layout).join(', '), clips(out).join(', '));
  if (a.order)
    out.forEach((s, i) => {
      if (s.drawnIn && out.slice(i).find((x) => !x.drawnIn)?.gap?.slot !== s.drawnIn) refuse(`section ${s.id} is drawn in the passage ${s.drawnIn} and stands before the section it comes to`);
      if (s.follows && out[i - 1]?.id !== s.follows) refuse(`section ${s.id}: its passage is drawn out of ${s.follows}, and it comes straight after it`);
      if (s.gap?.slot && groundBefore(out, s.id) !== groundBefore(layout, s.id)) refuse(`section ${s.id}: its passage ${s.gap.slot} starts from a ${groundBefore(layout, s.id)} section`);
    });
  return out;
}

const dir = (): string => process.env.ARRANGE_DIR ?? join(process.cwd(), 'src/arrangements');

/** The room as arranged, or as coded where there is no arrangement. `coded` is the layout before it. */
export function arranged(room: RoomConfig): RoomConfig & { coded?: RoomSection[] } {
  if (!room.layout) return room;
  const file = join(dir(), `${room.id}.json`);
  if (!existsSync(file)) return { ...room, coded: room.layout };
  return { ...room, coded: room.layout, layout: arrangeLayout(room.id, room.layout, JSON.parse(readFileSync(file, 'utf8')) as Arrangement) };
}

/** A section's items as arranged, for a component that draws them itself (RoomSection.drawnIn). */
export const sectionItems = (room: RoomConfig, id: string): RoomItem[] => arranged(room).layout?.find((s) => s.id === id)?.items ?? [];

// --- crops ----------------------------------------------------------------------------------------------------------
/**
 * A crop of a photograph in the rooms' rows (Jack, November 29: "I'm just cropping the preview": the viewer shows the
 * whole photograph). The frame's middle (cx, cy, shares of the photograph), its width (w, a share of the photograph's
 * width, in the photograph's own pixels) and its shape (ar); the photograph mirrored (flip) and then turned about that
 * middle, t quarter turns and a degrees clockwise. tools/arrange/crops.py cuts the files, crop.js is where he makes it.
 */
export interface Crop {
  cx: number;
  cy: number;
  w: number;
  ar: number;
  a?: number;
  t?: number;
  flip?: boolean;
  /** the folder its files are in: /photos/<id>/crop-<key>/ */
  key: string;
}

/** Every crop, by photograph. */
export function crops(): Record<string, Crop> {
  const file = join(dir(), 'crops.json');
  return existsSync(file) ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, Crop>) : {};
}

/** The photograph as the rooms' rows show it: its crop's files and shape, or itself. Its id and all it says of itself stay. */
export function cropped(p: Photo): Photo {
  const c = crops()[p.id];
  if (!c) return p;
  const at = `/photos/${p.id}/crop-${c.key}`;
  const made = join(process.cwd(), 'public', at, 'crop.json');
  if (!existsSync(made)) throw new RoomConfigError(`${p.id}: its crop ${c.key} has not been cut (tools/arrange/crops.py)`);
  const m = JSON.parse(readFileSync(made, 'utf8')) as { width: number; height: number; widths: number[] };
  return {
    ...p,
    width: m.width,
    height: m.height,
    renditions: { lqip_hex: p.renditions.lqip_hex, sizes: m.widths.map((w) => ({ w, avif: `${at}/${w}.avif`, webp: `${at}/${w}.webp` })) },
  };
}
