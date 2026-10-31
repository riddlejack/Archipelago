// What the live site leaves out of its navigation. One switch: a room named here is not among the islands page's
// names, arrows, keys or swipe (site/src/islands/page/page.ts, islands.astro). Delete its name to bring it back.
//
// Hidden is not removed: its room's page is still built at its address, and the islands page still opens its island
// when the address names it (?island=australia), so Jack can look at it on the live site; for that visit it joins
// the row of names in its usual place.
//
// October 10, 2026: Jack ruled that the site can go live with Australia hidden until Australia meets his bar
// (docs/photography-run/islands/round-six.md, "The goal").
//
// October 12, 2026: Jack reviews every room on one build (round-seven.md, "One place for him to look"), so a review
// build (PUBLIC_REVIEW=1 at build time, tools/ship/review-build.sh) hides nothing. A publish build never sets it.
//
// October 15, 2026: Jack made Australia public at launch (his decision, relayed by his session that evening). Nothing is hidden; the switch stays for a room that needs it.
export const HIDDEN_ROOMS: readonly string[] = [];
