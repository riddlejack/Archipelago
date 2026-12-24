// The words that carry a place over to somebody's own coding agent.
import type { Thing } from './world';
import { plain } from './places';

export interface Order { name: string; where: string; lat: number; lon: number; link: string; wrong: string; /** something true about the spot, to be told there */ story: string; things: { thing: Thing; note: string }[]; /** people have worked on it before */ again: boolean }

const REPO = 'https://github.com/riddlejack/Archipelago';
const at = (lat: number, lon: number, n = 5) => `${lat.toFixed(n)},${lon.toFixed(n)}`;

export function prompt(o: Order): string {
  const name = plain(o.name), spot = at(o.lat, o.lon), where = plain(o.where, 90), wrong = o.wrong.trim().slice(0, 4000);
  const seen: string[] = [];
  if (wrong) seen.push(wrong);
  for (const { thing, note } of o.things) seen.push(`- At ${at(thing.lat, thing.lon, 6)}: ${note.trim() ? `${note.trim().slice(0, 600)} ` : 'Look at this one. '}(Now it is ${thing.long}.)`);
  const story = o.story.trim().slice(0, 1200);
  return `Make this place better in Photocopy, an open source program that builds real places in 3D from open data.

Place: ${[name, where].filter(Boolean).join(', ') || 'it has no name on the map'}
Where: ${spot}
See it as it is now: ${o.link}

${seen.length ? `What I can tell you is wrong:\n${seen.join('\n')}\n` : 'I have not said what is wrong. Find out from photos.\n'}${story ? `
A story about this spot, for people who walk by: ${story}
Check that it is true, find where it can be read, and add it as a "story" touch. If you can't find a source, tell me and leave it out.
` : ''}
1. If you are not in the repository already: git clone --depth 1 ${REPO} photocopy && cd photocopy && pip install -e .
2. Read skills/photocopy/PLACES.md and follow it. It is all you need: how to work, what may be changed, and which photos may be used.
3. python -m photocopy place start ${spot} --name "${name || 'the name people use for it'}"
   ${o.again ? 'People have worked on this place before, so it finds their file. Leave standing what is right.' : 'It begins the file for the place, or finds the one that is there.'} It names the landmarks, brings openly licensed photos of them, and builds the place meanwhile.
4. Look at the photos beside what the program builds. Write down what is wrong as touches, each with its reason: first what is true of the whole place (walls, roofs, floors, street surfaces), then single houses, trees and landmarks. python -m photocopy place look FILE shows each change in about half a minute.
5. python -m photocopy place try FILE      then look at its before and after pictures yourself, beside the photos, and correct what is still off
6. Show me the before and after pictures and ask me. Only when I say yes: python -m photocopy place send FILE --yes
   That opens a pull request from my GitHub account.`;
}
