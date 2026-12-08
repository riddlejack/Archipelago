// Whether this build keeps the tools made for Jack and the checks, and not for a visitor (round nine, October 16,
// 2026, docs/photography-run/TODO-2026-10-15.md 5d). One boolean, read here and nowhere else.
//
// Off only in a production build: PUBLISH=1 without PUBLIC_REVIEW (tools/ship/review-build.sh MODE=publish, which
// tools/ship/deploy.sh production runs). On everywhere else: the dev server, Jack's review build (PUBLIC_REVIEW=1),
// and the https preview (MODE=preview, PUBLISH=1 and PUBLIC_REVIEW=1), where friends send `?diag=1` readings.
// astro.config.mjs sets it at build time (Vite `define`, from the build's environment: client code sees no other
// variable than PUBLIC_*); a script run outside Vite (a node tool importing a site module) sees it on.
//
// What it gates, when off:
//   - every dev switch in the address (DEV_PARAMS below: the debug views, ?diag, ?fail=, the probes and timers, the
//     cliff's lab switches) is taken out of the address by the first script of every page (components/SiteHead.astro)
//     before any module reads it, so no island or room code needs a gate of its own and none of it changes;
//   - the C key that copies the camera view (islands/camera.ts).
// The old-look switches (`?x=old`) and the debug globals on `window` (`__island`, `__trip`, `__islandsPage`) stay.
declare const __DEV_TOOLS__: boolean | undefined;

export const DEV_TOOLS: boolean = typeof __DEV_TOOLS__ === 'undefined' ? true : __DEV_TOOLS__;

declare const __REVIEW_BOARD__: boolean | undefined;
/** Jack's review switchboard (review/board.ts, November 7): narrower than DEV_TOOLS, on only where he reviews (the dev
 *  server and his review build, PUBLIC_REVIEW=1 without PUBLISH), off in every PUBLISH=1 build: production and the
 *  https preview other people open, whose ?diag readings DEV_TOOLS keeps. */
export const REVIEW_BOARD: boolean = typeof __REVIEW_BOARD__ === 'undefined' ? true : __REVIEW_BOARD__;

/** A dev switch's name: a debug view, the readings overlay, a forced fault, a probe, a timer, a log, an extra load.
 *  Matched against every parameter's name (case ignored). A new debug switch named with one of these words is gated
 *  with no change here. */
export const DEV_PARAM_RE = /debug|dbg|diag|fail|spy|demo|perf|probe|gputime|gpuload|^hud$|log$/i;

/** Dev switches whose names say nothing: the cliff's lab switches (Sand to sea, round nine), the plants' shade lab, and
 *  the islands' readings with the intro film's (?stats=1, page/diag.ts, November 5). */
export const DEV_PARAMS: readonly string[] = ['gshadow', 'capek', 'streaks', 'streakdark', 'streakbroad', 'groundshade', 'stats'];

/** The first script of every page in a production build (SiteHead.astro), as source: the address without its dev
 *  switches, put back with replaceState so the page's own modules (deferred, run after it) never see them. */
export const STRIP_SCRIPT = `(function(){try{var u=new URL(location.href),q=u.searchParams,re=${DEV_PARAM_RE.toString()},set=${JSON.stringify(DEV_PARAMS)},k=[];q.forEach(function(_,n){if(re.test(n)||set.indexOf(n)>=0)k.push(n)});if(!k.length)return;k.forEach(function(n){q.delete(n)});history.replaceState(history.state,'',u.pathname+(q.toString()?'?'+q.toString():'')+u.hash)}catch(e){}})();`;
