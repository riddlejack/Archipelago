// The windows visitors look at the islands through, for the films' coverage checks (intro-cover.mjs, trip-cover.mjs;
// flight28, October 28, 2026): Macs in points at 2, PCs in CSS px at Windows' scaling, 4K and 5K, 21:9 and 32:9, tablets.
// Each is the viewport (the browser's own bar taken off), unless it says full screen.

/** [label, CSS width, CSS height (the viewport: a browser window's, chrome off), device pixels a CSS px] */
export const WINDOWS = [
  // Macs (points; Safari or Chrome with its bar: about 80 to 120 points off the height)
  ['his window', 2000, 1200, 2], ['his display, full width', 2056, 1204, 2], ['his display, full screen', 2056, 1329, 2],
  ['MacBook Air 13 (1470x956)', 1470, 860, 2], ['MacBook Air 13 old (1440x900)', 1440, 789, 2], ['MacBook Air 15 (1710x1112)', 1710, 1012, 2],
  ['MacBook Pro 14 (1512x982)', 1512, 882, 2], ['MacBook Pro 16 (1728x1117)', 1728, 1017, 2], ['iMac 24 (2240x1260)', 2240, 1160, 2],
  ['Studio Display / 27" 5K (2560x1440)', 2560, 1340, 2], ['Studio Display, full screen', 2560, 1440, 2], ['Pro Display XDR (3008x1692)', 3008, 1592, 2],
  ['4K monitor on a Mac, looks like 1920x1080', 1920, 980, 2], ['4K monitor on a Mac, looks like 2560x1440', 2560, 1340, 1.5],
  // PCs (CSS px at Windows scaling; Chrome's bar about 110 px off)
  ['1366x768 laptop', 1366, 657, 1], ['1920x1080 at 125% (1536x864)', 1536, 754, 1.25], ['1920x1080 at 100%', 1920, 969, 1], ['1920x1080 full screen', 1920, 1080, 1],
  ['2560x1440 at 100%', 2560, 1329, 1], ['2560x1440 at 125%', 2048, 1042, 1.25], ['2560x1440 full screen', 2560, 1440, 1],
  ['3840x2160 at 150%', 2560, 1329, 1.5], ['3840x2160 at 100%', 3840, 2049, 1], ['3840x2160 full screen', 3840, 2160, 1], ['3840x2160 at 200%', 1920, 969, 2],
  // ultrawide
  ['21:9 2560x1080', 2560, 969, 1], ['21:9 3440x1440', 3440, 1329, 1], ['21:9 3440x1440 full screen', 3440, 1440, 1], ['21:9 3840x1600', 3840, 1489, 1],
  ['21:9 5120x2160 (5K2K)', 5120, 2049, 1], ['32:9 3840x1080', 3840, 969, 1], ['32:9 5120x1440', 5120, 1329, 1], ['32:9 5120x1440 full screen', 5120, 1440, 1],
  ['32:9 7680x2160 (57")', 7680, 2049, 1],
  // tablets (the page's phone breakpoint is 719 px wide: a phone gets its picture, not the live island)
  ['iPad 10.9 portrait', 820, 1106, 2], ['iPad 10.9 landscape', 1180, 746, 2], ['iPad Pro 13 landscape', 1376, 970, 2],
];

