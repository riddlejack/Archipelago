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

const drawings = (items: readonly RoomItem[]): string[] => items.flatMap((it) => (it.kind === 'slot' ? [it.name] : [])).sort();
const clips = (layout: readonly RoomSection[]): string[] =>
  layout.flatMap((s) => s.items.flatMap((it) => (it.kind === 'row' ? it.cells.flatMap((c) => ('slot' in c ? [c.slot] : c.under && 'slot' in c.under ? [c.under.slot] : [])) : []))).sort();

/**
 * The coded sections with the arrangement's items in them. The sections themselves stay as coded (their order, grounds,
 * labels and gaps). Each must keep its drawings (slots), once each, and the room its clips (a row's slots), in any
 * section: an arrangement made before one was added or taken away is out of date, and is refused. A section the
 * arrangement does not name is as coded.
 */
export function arrangeLayout(room: string, layout: readonly RoomSection[], a: Arrangement): RoomSection[] {
  const ids = new Set(layout.map((s) => s.id));
  for (const id of Object.keys(a.sections)) if (!ids.has(id)) throw new RoomConfigError(`room ${room}: the arrangement names section ${id}, which the room does not have`);
  const check = (what: string, want: string, got: string) => {
    if (want !== got) throw new RoomConfigError(`room ${room}: the arrangement of ${what} is out of date (it has ${got || 'none'}; the room has ${want || 'none'})`);
  };
  const out = layout.map((sec) => {
    const items = a.sections[sec.id];
    if (!items) return sec;
    check(sec.id, drawings(sec.items).join(', '), drawings(items).join(', '));
    return { ...sec, items };
  });
  check('its clips', clips(layout).join(', '), clips(out).join(', '));
  return out;
}

/** The room as arranged, or as coded where there is no arrangement. `coded` is the layout before it. */
export function arranged(room: RoomConfig): RoomConfig & { coded?: RoomSection[] } {
  if (!room.layout) return room;
  const dir = process.env.ARRANGE_DIR ?? join(process.cwd(), 'src/arrangements');
  const file = join(dir, `${room.id}.json`);
  if (!existsSync(file)) return { ...room, coded: room.layout };
  return { ...room, coded: room.layout, layout: arrangeLayout(room.id, room.layout, JSON.parse(readFileSync(file, 'utf8')) as Arrangement) };
}

/** A section's items as arranged, for a component that draws them itself (RoomSection.drawnIn). */
export const sectionItems = (room: RoomConfig, id: string): RoomItem[] => arranged(room).layout?.find((s) => s.id === id)?.items ?? [];
