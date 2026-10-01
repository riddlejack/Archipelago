// Small shared helpers for the mountains layers: local minutes and the sun's computed altitude.
export const minutesOf = (hhmm: string) => {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
};

/** The sun's altitude at a local minute, from the computed track (every ten minutes, 14:00 to 21:00). */
export function sunAlt(track: { local: string; altitude_deg: number }[], min: number): number {
  const xs = track.map((t) => minutesOf(t.local));
  if (min <= xs[0]) return track[0].altitude_deg;
  for (let i = 1; i < xs.length; i++) {
    if (min <= xs[i]) {
      const k = (min - xs[i - 1]) / (xs[i] - xs[i - 1]);
      return track[i - 1].altitude_deg + (track[i].altitude_deg - track[i - 1].altitude_deg) * k;
    }
  }
  return track[track.length - 1].altitude_deg;
}
