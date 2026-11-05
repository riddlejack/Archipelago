// The review switches (round two, October 23, 2026; round three's and four's since): options built into the site for
// Jack to pick from, live on every page. Each is read from the address before the first paint and kept in this
// browser's storage, so a choice follows him from page to page until he picks another. A link to an option names it
// (`?nav=1`, never a bare address): a bare address shows the last pick this browser kept, not the default.
//
//   ?nav=1|2|3   the nav's face (tokens.css --font-nav, components/kit/Nav.astro): 1 Fraunces at a text size (the
//                default), 2 Jost, 3 Schibsted Grotesk, the kit's sans; data-nav on <html>.
//   ?about=short|short2   a shorter About page (November 5, 2026; lib/about.ts CUTS, pages/about/index.astro): short
//                its one race photograph and no projects list; short2 that, without Earlier, the photograph under
//                both columns; data-about on <html>. ?about=0 is today's page, the default.
//   ?tiles=a|b|c the Projects index's thumbnails (November 5, 2026; lib/projects.ts thumbOptions, drawn by
//                components/kit/ProjectTile.astro): a the drawn scenes (the default), b the real thing (photographs,
//                footage, the products recorded in use), c the project's analysis drawn over a real picture; data-tiles
//                on <html>. A tile without the chosen option keeps its thumbnail.
//
// Retired switches (their picks are the site): round two's ?mark=, ?hover=, ?home=, and round three's ?j= (the
// wordmark's J is the ball). The script forgets any of them a browser still keeps, so a stored pick never comes back.
//
// Written into the page as an inline script by the kit's shell (components/kit/Page.astro, in <head>) and by the
// photography pages' wordmark (components/Wordmark.astro), only where lib/devtools.ts DEV_TOOLS is on: a production
// build shows the defaults and nothing else.

export const NAVS = ['1', '2', '3'] as const;
/** The About page's shorter cuts (lib/about.ts CUTS, whose ids the page checks against these) */
export const ABOUTS = ['short', 'short2'] as const;
/** The Projects index's thumbnail options (lib/projects.ts thumbOptions) */
export const TILES = ['a', 'b', 'c'] as const;
const RETIRED = ['mark', 'hover', 'home', 'j'];

/** Before the first paint: read each switch from the address or from storage, and set it on <html>. */
export const SWITCH_SCRIPT = `(function(){var h=document.documentElement,q=new URLSearchParams(location.search),S={nav:${JSON.stringify(NAVS)},about:${JSON.stringify(ABOUTS)},tiles:${JSON.stringify(TILES)}};function st(k,v){try{if(v===null)localStorage.removeItem('jr-'+k);else localStorage.setItem('jr-'+k,v)}catch(e){}}function ld(k){try{return localStorage.getItem('jr-'+k)}catch(e){return null}}${JSON.stringify(RETIRED)}.forEach(function(k){st(k,null)});for(var k in S){var v=q.get(k);if(v==='0'||v==='default'){st(k,null);v=null}else if(v!==null&&S[k].indexOf(v)>=0){st(k,v)}else{v=ld(k);if(S[k].indexOf(v)<0)v=null}if(v!==null)h.setAttribute('data-'+k,v)}})();`;
