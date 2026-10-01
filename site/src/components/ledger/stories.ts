// Story loading (T6). Stories are content/photography/stories/<id>.json; generated
// data beside them is content/photography/stories/data/<name>.json; media files
// (the climb video) go under content/photography/stories/media/. Vite resolves the
// globs at build time, so a missing media file is simply absent from MEDIA and
// its slot renders nothing, while a missing story or data file fails the build.
import { buildMode, content, isDisplayable, type BuildMode } from '../../lib/content';
import { relief, reliefRegions } from '../../atmosphere/relief/regions';
import { resolveStory, StoryDataError, type Deps, type ResolvedStory } from './ledger';
import { imperialEntry } from './units';

const ROOT = '../../../../content/photography/stories/';
const STORIES = import.meta.glob<unknown>('../../../../content/photography/stories/*.json', { eager: true, import: 'default' });
const DATA = import.meta.glob<unknown>('../../../../content/photography/stories/data/*.json', { eager: true, import: 'default' });
const MEDIA = import.meta.glob<string>('../../../../content/photography/stories/media/**/*.{mp4,webm,m4v,jpg}', {
  eager: true,
  query: '?url',
  import: 'default',
});

const rel = (k: string) => k.slice(ROOT.length);
const byName = (m: Record<string, unknown>, dir: string) =>
  Object.fromEntries(Object.entries(m).map(([k, v]) => [rel(k).slice(dir.length).replace(/\.json$/, ''), v]));

/** The build mode from the PUBLISH environment value (see lib/content.ts buildMode). */
export function currentMode(): BuildMode {
  const env = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env;
  return buildMode(env?.PUBLISH);
}

export function storyDeps(): Deps {
  return {
    photos: content.photos,
    isDisplayable,
    relief: (region) => relief(region).data,
    reliefRegions: reliefRegions(),
    data: byName(DATA, 'data/'),
    media: Object.fromEntries(Object.entries(MEDIA).map(([k, v]) => [rel(k), v])),
  };
}

export function storyIds(): string[] {
  return Object.keys(byName(STORIES, '')).sort();
}

/** The raw story file, or undefined. */
export function storyFile(id: string): unknown {
  return STORIES[`${ROOT}${id}.json`];
}

/** A resolved story, its figures in the display units. Throws StoryDataError (failing the build) when it is missing or invalid. */
export function story(id: string, deps: Deps = storyDeps()): ResolvedStory {
  const file = storyFile(id);
  if (file === undefined) throw new StoryDataError(id, [`no story file content/photography/stories/${id}.json`]);
  const s = resolveStory(file, deps);
  if (s.id !== id) throw new StoryDataError(id, [`file ${id}.json holds story "${s.id}"`]);
  // The records stay metric; the visitor reads imperial units (units.ts).
  return { ...s, shown: s.shown.map(imperialEntry) };
}
