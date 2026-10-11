/** The living touches (ferry, gulls, riders, elk) are off until the address asks: ?<name>=on (gulls also ?gulls=<n>),
 *  or ?touches=on for all four. ?<name>=off still wins over ?touches=on. Off builds and fetches nothing. */
export function touchOn(q: URLSearchParams, name: 'ferry' | 'gulls' | 'riders' | 'elk'): boolean {
  const v = q.get(name);
  if (v === 'off' || v === '0') return false;
  if (v === 'on' || (v !== null && Number.isFinite(Number(v)) && v !== '')) return true;
  return q.get('touches') === 'on';
}
