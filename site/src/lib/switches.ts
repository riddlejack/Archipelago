// The review switches (round two, October 23, 2026; round three's since): options built into the site for Jack to pick
// from, live on every page. Each is read from the address before the first paint and kept in this browser's storage,
// so a choice follows him from page to page until he changes it; `=0` puts the default back.
//
//   ?j=b         the wordmark's J (styles/wordmark.css): b, the tail, instead of a, the ball (the default); data-j on
//                <html>.
//   ?nav=2|3     the nav's face (tokens.css --font-nav, components/kit/Nav.astro): 2 Jost, 3 Schibsted Grotesk, instead
//                of 1, Fraunces at a text size (the default); data-nav on <html>.
//
// Round two's switches (?mark=, ?hover=, ?home=) are retired: their picks are the site. The script forgets any of
// them a browser still keeps, so a stored pick from round two never comes back.
//
// Written into the page as an inline script by the kit's shell (components/kit/Page.astro, in <head>) and by the
// photography pages' wordmark (components/Wordmark.astro), only where lib/devtools.ts DEV_TOOLS is on: a production
// build shows the defaults and nothing else.

export const JS = ['a', 'b'] as const;
export const NAVS = ['1', '2', '3'] as const;
const RETIRED = ['mark', 'hover', 'home'];

/** Before the first paint: read each switch from the address or from storage, and set it on <html>. */
export const SWITCH_SCRIPT = `(function(){var h=document.documentElement,q=new URLSearchParams(location.search),S={j:${JSON.stringify(JS)},nav:${JSON.stringify(NAVS)}};function st(k,v){try{if(v===null)localStorage.removeItem('jr-'+k);else localStorage.setItem('jr-'+k,v)}catch(e){}}function ld(k){try{return localStorage.getItem('jr-'+k)}catch(e){return null}}${JSON.stringify(RETIRED)}.forEach(function(k){st(k,null)});for(var k in S){var v=q.get(k);if(v==='0'||v==='default'){st(k,null);v=null}else if(v!==null&&S[k].indexOf(v)>=0){st(k,v)}else{v=ld(k);if(S[k].indexOf(v)<0)v=null}if(v!==null)h.setAttribute('data-'+k,v)}})();`;
