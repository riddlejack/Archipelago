// The page change (whimsy-d, November 6, 2026; docs/SITE-WHIMSY-2026-11-05.md 1.7). Between two pages that take part
// (every kit page, components/kit/Page.astro, and the islands page, pages/lab/islands.astro; styles/page-change.css),
// the browser's own cross-document view transition:
//
//   - The band holds still. The wordmark and the nav ([data-vt-band]) stay exactly where they are and only the page
//     under them changes, in a --dur-1 crossfade, so there is no white flash between pages, Photography included.
//   - The nav's marker travels. It is named apart from the band, so it moves on --spring-snap from the name it stood
//     under to the new page's. glide.ts runs after the first paint, so the script below places it on the new page
//     before the browser captures it (pagereveal; the page's <link rel=expect blocking=render> holds the first paint
//     until the band is parsed).
//   - The name you click becomes the page's title. A project's name on a tile of the Projects index (.kit-pt__name)
//     or on a project page's Next card (.kit-next__name) rises into the place of the new page's h1
//     (.kit-hero__title) on --spring-snap; going back, the title returns into the name that links to it, where that
//     name is on screen. Text only, never a picture.
//
// Nothing is named that is off screen (the homepage's band scrolled away over the photograph, a name or a title out
// of view would fly in from off screen), and the names are cleared when the transition ends. Chrome and Safari (18.2)
// run it; a browser without the Navigation API's activation (Safari) gets the band and the crossfade without the
// title's travel back; any other browser a plain navigation. Reduced motion: no transition (the stylesheet).
//
// A page that takes no part is never a page change's end: the photography rooms (and /photography/) do not opt in, and
// a transition the old page began towards one is cut short by the browser ("ViewTransition opt-in disabled") after the
// old page has been captured, so one frame of flat colour showed between the island's last picture and the room's first
// (Wyoming's Enter, the Wyoming lane's proxy, 3 of 3 runs; site-notes-4, November 6, evening, bead site-yjtd). pageswap
// skips the transition for those, and the navigation is a plain one, as under reduced motion; except an island's
// arrival in its room (the islands page's note for that room in sessionStorage, written just before it navigates):
// that room opts in for the one navigation (components/room/ArrivalHold.astro) to hold the island's last frame until
// his photograph is decoded, so the transition runs with nothing named (the whole window, held, then cut).
//
// With the dev tools on, ?pagechange=off (kept for the session) turns it off, to compare with a plain navigation.
//
// The script is plain ES5 in a string, run inline in the head of each page that takes part, before its first paint.

const CORE = String.raw`var OUT=/\/photography\//,named=[],NAMES='.kit-pt__name,.kit-next__name',clicked=null;
function nm(el,n){if(el){el.style.viewTransitionName=n;named.push(el);}}
function clear(){for(var i=0;i<named.length;i++)named[i].style.viewTransitionName='';named=[];}
function seen(el){if(!el||!el.getClientRects().length)return false;var r=el.getBoundingClientRect();if(r.bottom<=0||r.top>=innerHeight||r.right<=0||r.left>=innerWidth)return false;return !el.checkVisibility||el.checkVisibility({opacityProperty:true,visibilityProperty:true});}
function path(u){try{return new URL(u,location.href).pathname;}catch(e){return '';}}
function nameTo(p){var a=document.querySelectorAll('a[href]');for(var i=0;i<a.length;i++){if(path(a[i].getAttribute('href'))!==p)continue;var n=a[i].querySelector(NAMES);if(seen(n))return n;}return null;}
function title(){var h=document.querySelector('.kit-hero__title');return seen(h)?h:null;}
function still(){var band=document.querySelector('[data-vt-band]');if(band&&!seen(band)){nm(band,'none');nm(document.querySelector('.kit-nav [data-glide-line]'),'none');}}
function arriving(p){try{var n=JSON.parse(sessionStorage.getItem('island-arrival')||'null'),sl=function(q){return String(q).replace(/\/?$/,'/');};return !!n&&typeof n.photo==='string'&&sl(n.path)===sl(p)&&Date.now()-n.t<8000;}catch(e){return false;}}
function mark(){try{sessionStorage.setItem('vt-title','1');}catch(e){}}
function marked(){try{var m=sessionStorage.getItem('vt-title')==='1';sessionStorage.removeItem('vt-title');return m;}catch(e){return false;}}
addEventListener('click',function(e){var a=e.target&&e.target.closest?e.target.closest('a[href]'):null;clicked=a;},true);
addEventListener('pageswap',function(e){if(!e.viewTransition)return;if(off()){e.viewTransition.skipTransition();return;}clear();still();
var to=e.activation&&e.activation.entry?path(e.activation.entry.url):'',back=e.activation&&e.activation.navigationType==='traverse';
if(OUT.test(to)){clear();if(!arriving(to))e.viewTransition.skipTransition();return;}
var n=clicked&&path(clicked.getAttribute('href'))===to?clicked.querySelector(NAMES):null;if(!n&&!back&&to)n=nameTo(to);
if(seen(n)){nm(n,'kit-title');mark();}else if(back){var t=title();if(t){nm(t,'kit-title');mark();}}});
addEventListener('pagereveal',function(e){if(!e.viewTransition)return;if(off()){e.viewTransition.skipTransition();return;}clear();
var line=document.querySelector('.kit-nav [data-glide-line]'),at=document.querySelector('.kit-nav [aria-current="page"]');
if(line&&at&&!line.hasAttribute('data-on')){var g=document.createRange();g.selectNodeContents(at);var b=g.getBoundingClientRect(),o=line.parentElement.getBoundingClientRect();
line.setAttribute('data-jump','');line.style.setProperty('--x',(b.left-o.left).toFixed(2)+'px');line.style.setProperty('--y',(b.top-o.top).toFixed(2)+'px');line.style.setProperty('--w',b.width.toFixed(2)+'px');line.style.setProperty('--h',b.height.toFixed(2)+'px');line.setAttribute('data-on','');line.setAttribute('data-at',at.getAttribute('data-glide-item')||'');void line.offsetWidth;line.removeAttribute('data-jump');}
still();if(marked()){var a=window.navigation&&navigation.activation,back=a&&a.navigationType==='traverse',from=a&&a.from?path(a.from.url):'';nm(back&&from?nameTo(from):title(),'kit-title');}
e.viewTransition.finished.then(clear,clear);});`;

const OFF_DEV = String.raw`function off(){try{var q=new URLSearchParams(location.search).get('pagechange');if(q)sessionStorage.setItem('pagechange',q);return sessionStorage.getItem('pagechange')==='off';}catch(e){return false;}}`;
const OFF_NONE = 'function off(){return false;}';

/** The inline script for a page that takes part; `dev` adds the ?pagechange=off switch. */
export const pageChangeScript = (dev: boolean): string =>
  `(function(){if(!('onpagereveal' in window))return;${dev ? OFF_DEV : OFF_NONE}${CORE}})();`;
