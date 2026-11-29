// A room's order and sizes as Jack set them on the arranging page (tools/arrange/README.md), in place of the order in the
// room's _room.ts. Build time only: Room.astro reads one JSON file per room, from ARRANGE_DIR (the arranging page's
// saves, for a preview build) or from src/arrangements/ (an order he has approved, committed). With no file the room
// is as coded.
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { RoomConfigError, type RoomConfig, type RoomItem, type RoomSection } from './room.ts';

/** What the arranging page saves for a room: each section's items, whole, in order. */
export interface Arrangement {
  sections: Record<string, RoomItem[]>;
}

const fixed = (items: readonly RoomItem[]): string[] =>
  items.flatMap((it) => (it.kind === 'slot' ? [`slot ${it.name}`] : it.kind === 'row' ? it.cells.flatMap((c) => ('slot' in c ? [`slot ${c.slot}`] : c.under && 'slot' in c.under ? [`slot ${c.under.slot}`] : [])) : [])).sort();

/**
 * The coded sections with the arrangement's items in them. The sections themselves stay as coded (their order, grounds,
 * labels and gaps), and each must keep its slots, once each: an arrangement made before a drawing was added or taken
 * away is out of date, and is refused.
 */
export function arrangeLayout(room: string, layout: readonly RoomSection[], a: Arrangement): RoomSection[] {
  const ids = new Set(layout.map((s) => s.id));
  for (const id of Object.keys(a.sections)) if (!ids.has(id)) throw new RoomConfigError(`room ${room}: the arrangement names section ${id}, which the room does not have`);
  return layout.map((sec) => {
    const items = a.sections[sec.id];
    if (!items) return sec;
    const want = fixed(sec.items).join(', '), got = fixed(items).join(', ');
    if (want !== got) throw new RoomConfigError(`room ${room}: the arrangement of ${sec.id} is out of date (it has ${got || 'no slots'}; the room has ${want || 'none'})`);
    return { ...sec, items };
  });
}

/** The room as arranged, or as coded where there is no arrangement. `coded` is the layout before it. */
export function arranged(room: RoomConfig): RoomConfig & { coded?: RoomSection[] } {
  if (!room.layout) return room;
  const dir = process.env.ARRANGE_DIR ?? join(process.cwd(), 'src/arrangements');
  const file = join(dir, `${room.id}.json`);
  if (!existsSync(file)) return { ...room, coded: room.layout };
  return { ...room, coded: room.layout, layout: arrangeLayout(room.id, room.layout, JSON.parse(readFileSync(file, 'utf8')) as Arrangement) };
}
