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

## The wordmark's candidates (round two, October 23, 2026)

Static instances of each family's variable font at the one setting a candidate uses, cut to the letters of his name
(`Jack RiddleJACKRIDLE`), as WOFF2 under `mark/`, made by `site/src/pages/lab/_kit/mark-fonts.py` from the files in
Google Fonts' repository (github.com/google/fonts), fetched October 23, 2026. An instance and a subset are Modified
Versions (OFL-FAQ 2.6); none of these families declares a Reserved Font Name, so the files keep their names.
Used only by `site/src/styles/wordmark.css` (`?mark=1..6`).

- **Archivo** (candidates 1 and 5), `mark/Archivo-Expanded-ExtraBold.woff2`: width 125, weight 800.
  Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo)
- **Big Shoulders Display** (candidate 2), `mark/BigShouldersDisplay-ExtraBold.woff2`: weight 800.
  Copyright 2019 The Big Shoulders Project Authors (https://github.com/xotypeco/big_shoulders)
- **Fraunces** (candidates 3 and 6), `mark/Fraunces-Soft-SemiBold-Lamp.woff2` (optical size 72, weight 600, SOFT 100,
  WONK 1; its `i` mapped to the dotless stem, so the page draws the dot) and `mark/Fraunces-Soft-ExtraBold.woff2`
  (the same at weight 800).
  Copyright 2018 The Fraunces Project Authors (https://github.com/undercasetype/Fraunces)
- **EB Garamond** Italic (candidate 4), `mark/EBGaramond-MediumItalic-Swash.woff2`: weight 500, with its swash (`swsh`)
  and final (`fina`) forms kept.
  Copyright 2017 The EB Garamond Project Authors (https://github.com/octaviopardo/EBGaramond12)
- Candidate 5's italic is the kit's own **Spectral** Italic, above.

## An alternative display face (the Projects index's `?face=gloock`, October 23, 2026)

- **Gloock** (display serif), `gloock/Gloock-Regular.woff2`: static 400, the latin subset as served by Google Fonts,
  unmodified. Fetched October 23, 2026.
  Copyright 2022 The Gloock Project Authors (https://github.com/duartp/gloock)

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
