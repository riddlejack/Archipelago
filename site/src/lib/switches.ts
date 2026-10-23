// The review switches of round two (October 23, 2026): options built into the site for Jack to pick from, live on
// every page. Each is read from the address before the first paint and kept in this browser's storage, so a choice
// follows him from page to page until he changes it; `=0` puts the default back.
//
//   ?mark=1..6   a wordmark candidate (styles/wordmark.css); data-mark on <html>. The default is today's mark.
//                ?mark=old, ?mark=edge and ?mark=gutter are components/Wordmark.astro's own and are not kept.
//   ?hover=a|b|c the hover treatment of the nav and the footer's contact row (components/kit/Nav.astro); data-hover on
//                <html>. a, the travelling marker, is the default: the styles read no attribute as a.
//   ?home=hybrid the homepage's first screen as it was (the lighthouse with the band and one line laid over it);
//                data-home on <html>. The default is Hardman's shape (pages/index.astro).
//
// Written into the page as an inline script by the kit's shell (components/kit/Page.astro, in <head>) and by the
// photography pages' wordmark (components/Wordmark.astro), only where lib/devtools.ts DEV_TOOLS is on: a production
// build shows the defaults and nothing else.

export const MARKS = ['1', '2', '3', '4', '5', '6'] as const;
export const HOVERS = ['a', 'b', 'c'] as const;

/** Before the first paint: read each switch from the address or from storage, and set it on <html>. */
export const SWITCH_SCRIPT = `(function(){var h=document.documentElement,q=new URLSearchParams(location.search),S={mark:${JSON.stringify(MARKS)},hover:${JSON.stringify(HOVERS)},home:['hybrid']};function st(k,v){try{if(v===null)localStorage.removeItem('jr-'+k);else localStorage.setItem('jr-'+k,v)}catch(e){}}function ld(k){try{return localStorage.getItem('jr-'+k)}catch(e){return null}}for(var k in S){var v=q.get(k);if(v==='0'||v==='default'){st(k,null);v=null}else if(v!==null&&S[k].indexOf(v)>=0){st(k,v)}else{v=ld(k);if(S[k].indexOf(v)<0)v=null}if(v!==null)h.setAttribute('data-'+k,v)}})();`;
