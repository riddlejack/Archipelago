// The main site's frame: where its navigation goes and how to reach him (the kit, October 21, 2026). The kit's
// page shell (components/kit/Page.astro) draws it on every main-site page: the wordmark and NAV in the band at the
// top (kit/Wordmark.astro, kit/Nav.astro), CONTACT in the footer (kit/Footer.astro). Nothing else is navigation.
//
// Jack's rulings (.claude/skills/site-direction/SKILL.md, constant 7): one quiet navigation device, decided once: the
// wordmark top left and Photography, Projects, About. Contact sits in the footer and nothing else does: email,
// LinkedIn, GitHub, résumé. (The left-hand menu of October 19, home-scaffold's SiteMenu, is retired.)
import { ISLANDS_HREF, OWNER } from '../islands/page/words';

/** His name: the wordmark, the islands page's owner line and the share tags all read this one constant. */
export { OWNER };

export type NavId = 'photography' | 'projects' | 'about';

export interface NavItem {
  id: NavId;
  /** Jack's word for it */
  name: string;
  href: string;
}

/** The three places, in his order. Photography is the islands page: /lab/islands/ today, /photography/ at release
 *  (words.ts ISLANDS_HREF; every link to it goes through that one constant). */
export const NAV: readonly NavItem[] = [
  { id: 'photography', name: 'Photography', href: ISLANDS_HREF },
  { id: 'projects', name: 'Projects', href: '/projects/' },
  { id: 'about', name: 'About', href: '/about/' },
];

export const EMAIL = '[email removed]';
export const GITHUB = 'https://github.com/riddlejack';
export const LINKEDIN = 'https://www.linkedin.com/in/jack-riddle';

export type ContactId = 'email' | 'linkedin' | 'github' | 'resume';

export interface ContactItem {
  id: ContactId;
  /** Jack's word for it */
  name: string;
  /** null: PLACEHOLDER, the address or file is Jack's to give; shown without a link and marked data-placeholder */
  href: string | null;
  /** what a copy-to-clipboard control would copy (the email's address); the footer writes it as data-copy */
  copy?: string;
}

export const CONTACT: readonly ContactItem[] = [
  { id: 'email', name: 'Email', href: `mailto:${EMAIL}`, copy: EMAIL },
  { id: 'linkedin', name: 'LinkedIn', href: LINKEDIN },
  { id: 'github', name: 'GitHub', href: GITHUB },
  // his résumé, RESUME_PATH, linked only in a build whose site/public holds the file (lib/resume.ts RESUME; the
  // footer reads it there): with no file the row is Email, LinkedIn, GitHub (launch copy, November 23, 2026)
  { id: 'resume', name: 'Résumé', href: null },
];

/** Where his résumé is served once its PDF is in site/public (launch copy, November 23, 2026: the homepage's
 *  "background in consulting", About's last line and the footer's Résumé). Whether the file is there is read at build
 *  time by lib/resume.ts, which is server-only; this module also runs in the browser. */
export const RESUME_PATH = '/Jack-Riddle-Resume.pdf';

/** STAND-IN, not shown (the words are the builder's, for Jack to rewrite or approve): what a screen reader is told
 *  the band's navigation, the contact row and an outside link are, and the skip link's words (seen only when a
 *  keyboard focuses it). */
export const LABELS = {
  nav: 'Main',
  contact: 'Contact',
  external: '(opens in a new tab)',
  skip: 'Skip to content',
  /** the footer's Email, once its address is copied: the word it rolls up to (seen), and what a screen reader hears */
  copied: 'Copied',
  copiedSaid: 'Email address copied',
};

/** The site's own address (astro.config `site`): a link to any other host is an outside link. */
const SITE_HOST = 'jackriddle.com';

/** An outside link: an absolute http(s) address on another host. It opens in a new tab and carries the small arrow. */
export function isExternal(href: string): boolean {
  if (!/^https?:\/\//i.test(href)) return false;
  try {
    const host = new URL(href).host.replace(/^www\./, '');
    return host !== SITE_HOST;
  } catch {
    return false;
  }
}

/** A page's <title>: his name alone on the homepage, "<page> · Jack Riddle" elsewhere. */
export function pageTitle(page?: string): string {
  return page ? `${page} · ${OWNER}` : OWNER;
}
