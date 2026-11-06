# The kit's typefaces and their licences

Every face under `site/public/fonts/` is licensed under the SIL Open Font License, Version 1.1, whose text is
copied once at the end of this file. Each family's copyright line follows, as its font files state it. The files
are the latin subsets (the unicode ranges in `site/src/styles/fonts.css`), one weight (400) and, for each kit's
serif, its italic. Fetched October 21, 2026.

## Paper (the default kit)

- **Spectral** (display serif), `spectral/Spectral-Regular.woff2`, `Spectral-Italic.woff2`: static 400 and italic
  400, as served by Google Fonts, unmodified.
  Copyright 2017 The Spectral Project Authors (https://github.com/productiontype/Spectral)
- **Schibsted Grotesk** (text), `schibsted-grotesk/SchibstedGrotesk-VF.woff2`: variable (wght 400 to 900), as served
  by Google Fonts, unmodified.
  Copyright 2023 The Schibsted-Grotesk Project Authors (https://github.com/schibsted/schibsted-grotesk)
- **Geist Mono** (captions, data), `geist-mono/GeistMono-VF.woff2`: variable (wght 100 to 900), as served by Google
  Fonts, unmodified.
  Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font)

## Field

- **Alegreya** (display serif), `alegreya/Alegreya-VF.woff2`, `Alegreya-Italic-VF.woff2`: variable (wght 400 to
  900), as served by Google Fonts, unmodified.
  Copyright 2011 The Alegreya Project Authors (https://github.com/huertatipografica/Alegreya)
- **Public Sans** (text), `public-sans/PublicSans-VF.woff2`: variable (wght 100 to 900), as served by Google Fonts,
  unmodified.
  Copyright 2015 The Public Sans Project Authors (https://github.com/uswds/public-sans)
- **JetBrains Mono** (captions, data), `jetbrains-mono/JetBrainsMono-VF.woff2`: variable (wght 100 to 800), as served
  by Google Fonts, unmodified.
  Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono)

## Ledger

- **Ledger Serif** (prose and display), `ledger-serif/LedgerSerif-Regular.woff2`, `LedgerSerif-Italic.woff2`: a
  Modified Version of **Charis 7.000** (SIL Global, https://software.sil.org/charis/), the web sibling of Bitstream
  Charter. It is a latin subset that keeps Charis's small capitals (`smcp`, `c2sc`), old-style and lining figures
  and kerning, which the Google Fonts build of Charis SIL leaves out. Because a subset is a Modified Version
  (OFL-FAQ 2.6) and the licence reserves the names "Charis" and "SIL", the subset is renamed Ledger Serif. Made by
  `site/src/pages/lab/_kit/ledger-serif.py` from the release's `web/Charis-Regular.woff2` and `Charis-Italic.woff2`.
  Copyright (c) 1997-2025 SIL Global (https://www.sil.org/), with Reserved Font Names "Charis" and "SIL".
- **Source Sans 3** (interface), `source-sans-3/SourceSans3-VF.woff2`: variable (wght 200 to 900), as served by
  Google Fonts, unmodified.
  © 2023 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.
- **Source Code Pro** (captions, data), `source-code-pro/SourceCodePro-VF.woff2`: variable (wght 200 to 900), as
  served by Google Fonts, unmodified.
  © 2023 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.

## The wordmark and the nav (round two and three, October 23, 2026)

Static instances of each family's variable font at the one setting the site uses, as WOFF2, made from the files in
Google Fonts' repository (github.com/google/fonts), fetched October 23, 2026. An instance, a subset and a redrawn
glyph make a Modified Version (OFL-FAQ 2.6); neither family declares a Reserved Font Name, so the files keep their
names.

- **Fraunces**, the wordmark (Lamp): `mark/Fraunces-Soft-SemiBold-Lamp.woff2` and `mark/Fraunces-Soft-SemiBold-Lamp-Jb.woff2`
  (optical size 72, weight 600, SOFT 100, WONK 1), cut to the letters of his name by
  `site/src/pages/lab/_kit/mark-fonts.py`: its `i` mapped to the dotless stem, so the page draws the dot, and its `J`
  redrawn (`site/src/pages/lab/_kit/lamp_j.py`, two versions, one per file). Used by `site/src/styles/wordmark.css`.
  The nav's first candidate, `nav/Fraunces-Text-Medium.woff2` (optical size 24, weight 500, SOFT 100, WONK 0), basic
  Latin, by `site/src/pages/lab/_kit/nav-fonts.py`.
  Copyright 2018 The Fraunces Project Authors (https://github.com/undercasetype/Fraunces)
- **Jost**, the nav's second candidate: `nav/Jost-Medium.woff2` (weight 500), basic Latin, by
  `site/src/pages/lab/_kit/nav-fonts.py`.
  Copyright 2020 The Jost Project Authors (https://github.com/indestructible-type)

## The tiles' type study (November 5, 2026)

Two candidates for the tiles' and films' numbers and labels, used only in experimental study loops
(experimental study loops and `-t3*`, rendered into the video); no stylesheet loads them yet.
Each is a Latin subset made by `Portfolio/builds/type-study-2026-11-05/tools/subset.py` from Google Fonts'
repository (github.com/google/fonts, fetched November 5, 2026): the site's unicode range plus ← ↑ → ↓ ≈ ≤ ≥, every
OpenType feature kept. A subset or a partial instance is a Modified Version (OFL-FAQ 2.6); neither family declares a
Reserved Font Name, so the files keep their names.

- **Reddit Sans**, `reddit-sans/RedditSans-VF.woff2`: variable (wght 200 to 900), from `ofl/redditsans/RedditSans[wght].ttf`
  (version 1.014).
  Copyright © 2020-23, Reddit, Inc. (https://github.com/reddit/redditsans)
- **Archivo**, `archivo/Archivo-VF.woff2`: variable, cut to wght 300 to 700 and wdth 62 to 100 (fontTools' instancer),
  from `ofl/archivo/Archivo[wdth,wght].ttf` (version 2.001).
  Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo)

## The tiles' type (November 6, 2026)

Every Projects tile sets its numbers in **Schibsted Grotesk** 400 and every other word in **Source Sans 3** 400 (Jack's
§11 choice of numbers, the tiles-type thread's pick of the labels' face). The words are rendered into the tiles' videos
and stills; no stylesheet loads a font for them and no font file is served for them. The renders read the unmodified
upstream files from Google Fonts' repository (github.com/google/fonts, fetched November 5 and 6, 2026), kept beside the
scenes in `Portfolio/builds/tiles-type-2026-11-06/fonts/upstream/` with each family's OFL.txt. Source Sans 3 carries
the Reserved Font Name "Source", so it is never subset or otherwise modified for the tiles.

- **Schibsted Grotesk**, `ofl/schibstedgrotesk/SchibstedGrotesk[wght].ttf`, version 1.100, sha256 6ceeadf6...823d.
  Copyright 2023 The Schibsted-Grotesk Project Authors (https://github.com/schibsted/schibsted-grotesk)
- **Source Sans 3**, `ofl/sourcesans3/SourceSans3[wght].ttf`, version 3.052, sha256 042fe2cc...c7b9 (the same family
  as `source-sans-3/` above, which the site serves unmodified for the Ledger kit).
  © 2023 Adobe (http://www.adobe.com/), with Reserved Font Name 'Source'.

## SIL Open Font License, Version 1.1

```
-----------------------------------------------------------
SIL OPEN FONT LICENSE Version 1.1 - 26 February 2007
-----------------------------------------------------------

PREAMBLE
The goals of the Open Font License (OFL) are to stimulate worldwide
development of collaborative font projects, to support the font creation
efforts of academic and linguistic communities, and to provide a free and
open framework in which fonts may be shared and improved in partnership
with others.

The OFL allows the licensed fonts to be used, studied, modified and
redistributed freely as long as they are not sold by themselves. The
fonts, including any derivative works, can be bundled, embedded,
redistributed and/or sold with any software provided that any reserved
names are not used by derivative works. The fonts and derivatives,
however, cannot be released under any other type of license. The
requirement for fonts to remain under this license does not apply
to any document created using the fonts or their derivatives.

DEFINITIONS
"Font Software" refers to the set of files released by the Copyright
Holder(s) under this license and clearly marked as such. This may
include source files, build scripts and documentation.

"Reserved Font Name" refers to any names specified as such after the
copyright statement(s).

"Original Version" refers to the collection of Font Software components as
distributed by the Copyright Holder(s).

"Modified Version" refers to any derivative made by adding to, deleting,
or substituting -- in part or in whole -- any of the components of the
Original Version, by changing formats or by porting the Font Software to a
new environment.

"Author" refers to any designer, engineer, programmer, technical
writer or other person who contributed to the Font Software.

PERMISSION & CONDITIONS
Permission is hereby granted, free of charge, to any person obtaining
a copy of the Font Software, to use, study, copy, merge, embed, modify,
redistribute, and sell modified and unmodified copies of the Font
Software, subject to the following conditions:

1) Neither the Font Software nor any of its individual components,
in Original or Modified Versions, may be sold by itself.

2) Original or Modified Versions of the Font Software may be bundled,
redistributed and/or sold with any software, provided that each copy
contains the above copyright notice and this license. These can be
included either as stand-alone text files, human-readable headers or
in the appropriate machine-readable metadata fields within text or
binary files as long as those fields can be easily viewed by the user.

3) No Modified Version of the Font Software may use the Reserved Font
Name(s) unless explicit written permission is granted by the corresponding
Copyright Holder. This restriction only applies to the primary font name as
presented to the users.

4) The name(s) of the Copyright Holder(s) or the Author(s) of the Font
Software shall not be used to promote, endorse or advertise any
Modified Version, except to acknowledge the contribution(s) of the
Copyright Holder(s) and the Author(s) or with their explicit written
permission.

5) The Font Software, modified or unmodified, in part or in whole,
must be distributed entirely under this license, and must not be
distributed under any other license. The requirement for fonts to
remain under this license does not apply to any document created
using the Font Software.

TERMINATION
This license becomes null and void if any of the above conditions are
not met.

DISCLAIMER
THE FONT SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO ANY WARRANTIES OF
MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT
OF COPYRIGHT, PATENT, TRADEMARK, OR OTHER RIGHT. IN NO EVENT SHALL THE
COPYRIGHT HOLDER BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
INCLUDING ANY GENERAL, SPECIAL, INDIRECT, INCIDENTAL, OR CONSEQUENTIAL
DAMAGES, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF THE USE OR INABILITY TO USE THE FONT SOFTWARE OR FROM
OTHER DEALINGS IN THE FONT SOFTWARE.
```

## Kit Glyphs, Kit Glyphs Serif (kit-glyphs/, October 29, 2026)

Subsets of DejaVu Sans and DejaVu Serif (as shipped with matplotlib 3.x), cut to the few characters the kit's Latin
subsets leave out (arrows, ≈, Δ, subscripts, Latin Extended-A, ℄, ◦) and renamed, as the licence asks of a modified
font. Fonts are (c) Bitstream (Bitstream Vera licence); DejaVu changes are in the public domain; glyphs from Arev are
(c) Tavmjong Bah. Full text: kit-glyphs/LICENSE_DEJAVU.txt.
