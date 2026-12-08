/** The living touches (ferry, gulls, riders, elk; Mallorca's traffic and people, November 6; the Wyoming eagle; and Jack
 *  at his camera, photographer.ts) are on (Jack turned them all on for now, October 12). ?<name>=off
 *  (or 0) leaves one out, ?touches=off all of them; ?<name>=on wins over ?touches=off. Off builds and fetches nothing. */
export function touchOn(q: URLSearchParams, name: 'ferry' | 'gulls' | 'riders' | 'elk' | 'traffic' | 'people' | 'eagle' | 'photographer'): boolean {
  const v = q.get(name);
  if (v === 'off' || v === '0') return false;
  if (v === 'on' || (v !== null && Number.isFinite(Number(v)) && v !== '')) return true;
  return q.get('touches') !== 'off';
}
