// The kit's values inside a room's bars (R10, October 23, 2026). A room cannot load styles/tokens.css: its sections
// carry a data-ground of their own (Room.astro), which the kit's ground selectors would re-ink. The photography bars
// (components/SiteBar.astro on top, components/RoomBar.astro at the foot) are the main site's own pieces on the kit's
// light ground, so they need the kit's names and nothing else of it. This turns tokens.css, at build time, into the
// same declarations scoped to `.pkit`: `:root` and the light ground become `.pkit`, the kits' variants and the dark
// ground are left out (a room sets neither), and only custom properties are kept. One source: a change to tokens.css
// reaches the bars at the next build.
import postcss, { type ChildNode, type Container } from 'postcss';
import TOKENS from '../styles/tokens.css?raw';

/** The scope's class: an element carrying it resolves the kit's names as the main site's light ground does. */
export const KIT_SCOPE = 'pkit';

const LIGHT = /^(:root|\[data-ground(=['"]?light['"]?)?\])$/;

function scopeSelector(sel: string): string | null {
  const s = sel.trim();
  if (LIGHT.test(s)) return `.${KIT_SCOPE}`;
  // the nav's companion faces (lib/switches.ts, dev tools): html[data-nav='2'] and the like
  const m = /^(html\[data-nav=[^\]]+\])$/.exec(s);
  if (m) return `${m[1]} .${KIT_SCOPE}`;
  return null;
}

function walk(node: Container): void {
  node.each((child: ChildNode) => {
    if (child.type === 'rule') {
      const sels = child.selectors.map(scopeSelector).filter((x): x is string => !!x);
      if (!sels.length) return void child.remove();
      child.selectors = [...new Set(sels)];
      child.each((d) => {
        if (d.type !== 'decl' || !d.prop.startsWith('--')) d.remove();
      });
      if (!child.nodes.length) child.remove();
    } else if (child.type === 'atrule') {
      if (child.name === 'media' || child.name === 'supports') {
        walk(child);
        if (!child.nodes?.length) child.remove();
      } else child.remove();
    } else if (child.type === 'comment') child.remove();
  });
}

let cached: string | null = null;

/** tokens.css as `.pkit` declarations (custom properties only), for a <style> in a room. */
export function kitScopeCss(): string {
  if (cached !== null) return cached;
  const root = postcss.parse(TOKENS);
  walk(root);
  cached = root.toString().replace(/\n\s*\n/g, '\n');
  return cached;
}

/** One of the kit's values as the light ground sets it at :root (outside any media query), e.g. kitToken('--nav-h'):
 *  for a room's own elements that follow the band, which the `.pkit` scope does not reach. */
export function kitToken(name: string): string | null {
  let found: string | null = null;
  postcss.parse(TOKENS).walkRules((rule) => {
    if (found !== null || rule.parent?.type !== 'root' || !rule.selectors.some((s) => s.trim() === ':root')) return;
    rule.walkDecls(name, (d) => {
      found ??= d.value;
    });
  });
  return found;
}
