// The review switches (round two, October 23, 2026; round three's and four's since): options built into the site for
// Jack to pick from, live on every page. A sticky switch is read from the address before the first paint and kept in
// this browser's storage, so a choice follows him from page to page until he picks another; a link to one names it
// (`?nav=1`, never a bare address). A one-load switch is read from the address alone and never stored: a bare address
// shows the default, whatever was opened before.
//
//   ?nav=1|2|3   sticky. The nav's face (tokens.css --font-nav, components/kit/Nav.astro): 1 Fraunces at a text size
//                (the default), 2 Jost, 3 Schibsted Grotesk, the kit's sans; data-nav on <html>.
//   ?projects=0  one load. The Projects index (pages/projects/index.astro): today's lead and gallery instead of the
//                stage, which is the default; data-projects="0" on <html>. One load only since November 5, 2026 (Jack:
//                "whenever I set one, it then permanently changes the version of the site so that the next link doesn't
//                open what the next link is supposed to"); the pick a browser still keeps from before is forgotten.
// Retired switches (their picks are the site): round two's ?mark=, ?hover=, ?home=, round three's ?j= (the
// wordmark's J is the ball), November 5's ?tiles=a|b|c (the Projects index's thumbnails: Jack picked one per
// project that evening, and each record's `thumb` names its files, lib/projects.ts) and ?about= (short2 is the About
// page), and the Projects index's bento (?projects=b, November 5: "not a fan of the bento look"). The script forgets
// any of them a browser still keeps, so a stored pick never comes back.
//
// Written into the page as an inline script by the kit's shell (components/kit/Page.astro, in <head>) and by the
// photography pages' wordmark (components/Wordmark.astro), only where lib/devtools.ts DEV_TOOLS is on: a production
// build shows the defaults and nothing else.

export const NAVS = ['1', '2', '3'] as const;
/** the Projects index's layouts other than the default (the stage), for one load */
export const PROJECT_LAYOUTS = ['0'] as const;
const RETIRED = ['mark', 'hover', 'home', 'j', 'tiles', 'about', 'projects'];

/** Before the first paint: read each switch (a sticky one from the address or from storage, a one-load one from the address alone) and set it on <html>. */
export const SWITCH_SCRIPT = `(function(){var h=document.documentElement,q=new URLSearchParams(location.search),S={nav:${JSON.stringify(NAVS)}},O={projects:${JSON.stringify(PROJECT_LAYOUTS)}};function st(k,v){try{if(v===null)localStorage.removeItem('jr-'+k);else localStorage.setItem('jr-'+k,v)}catch(e){}}function ld(k){try{return localStorage.getItem('jr-'+k)}catch(e){return null}}${JSON.stringify(RETIRED)}.forEach(function(k){st(k,null)});var k,v;for(k in S){v=q.get(k);if(v==='0'||v==='default'){st(k,null);v=null}else if(v!==null&&S[k].indexOf(v)>=0){st(k,v)}else{v=ld(k);if(S[k].indexOf(v)<0)v=null}if(v!==null)h.setAttribute('data-'+k,v)}for(k in O){v=q.get(k);if(v!==null&&O[k].indexOf(v)>=0)h.setAttribute('data-'+k,v)}})();`;
