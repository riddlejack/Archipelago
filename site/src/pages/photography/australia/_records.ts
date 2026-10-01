// The Australia room's records, for the server components (the colophon, the ledger line) and, as one JSON
// payload on the page, for the generated layers the later stages add (they read [data-australia-records]).
// Everything here is read from files the pipeline wrote; nothing is typed.
import coast from '../../../atmosphere/records/generated/australia/coast.json';
import mountains from '../../../atmosphere/records/generated/australia/mountains.json';
import sun from '../../../atmosphere/records/generated/australia/sun.json';
import clock from '../../../atmosphere/records/generated/australia/clock.json';
import registration from '../../../atmosphere/records/generated/australia/registration.json';
import { content } from '../../../lib/content';
import { australiaRoom, ev100 } from './_room';

export { coast, mountains, sun, clock, registration };

/** Each section's photographs, in scroll order, from the room's layout. */
export function sectionPhotos(): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const sec of australiaRoom().layout ?? []) {
    out[sec.id] = sec.items.flatMap((it) => (it.kind === 'photo' ? [it.id] : it.kind === 'row' ? it.cells.flatMap((c) => ('id' in c ? [c.id] : [])) : []));
  }
  return out;
}

/** EV at ISO 100 for every Australia photograph that carries its exposure (one decimal), null for the others. */
export function evById(): Record<string, number | null> {
  const out: Record<string, number | null> = {};
  for (const p of content.photos) if (p.trip === 'australia') {
    const v = ev100(p);
    out[p.id] = v === null ? null : Math.round(v * 10) / 10;
  }
  return out;
}

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? (s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2) : null;
};

/** The median EV of each section's photographs that carry one (the meter's resting reading for the others). */
export function evMedians(): Record<string, number | null> {
  const ev = evById();
  const secs = sectionPhotos();
  // The library's medians count the comparison's edit and the sleeper too (they are its photographs).
  const extra: Record<string, string[]> = { library: ['australia-20260316-001', 'australia-20260316-003'] };
  return Object.fromEntries(
    Object.entries(secs).map(([id, ids]) => {
      const vals = [...ids, ...(extra[id] ?? [])].map((x) => ev[x]).filter((v): v is number => typeof v === 'number');
      const m = median(vals);
      return [id, m === null ? null : Math.round(m * 10) / 10];
    }),
  );
}

/** The payload the later stages read: EV, the section medians, the sun per photo, and the hourly records. */
export function layerPayload() {
  return {
    ev: evById(),
    evMedian: evMedians(),
    sections: sectionPhotos(),
    sun: sun,
    coast: { sea: coast.sea.hours, air: coast.air.hours, point: coast.point },
    mountains: { hours: mountains.hours, point: mountains.point },
  };
}
