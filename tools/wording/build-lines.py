#!/usr/bin/env python3
"""Build tools/wording/lines.json from the October 16 sweep (tools/wording/sweep/*.json, one file per page, written
by seven read-only sweeps of site/src and checked: each line's `source` is in its file once, at its line).

    python3 tools/wording/build-lines.py

What this adds to the sweep: the pages in the order a visitor meets them; which page a shared line belongs to; one
entry where two sweeps found the same source; how capture.mjs finds each line on the rendered page; and the
approval switches apply.mjs flips (a marker comment, a badge, a gate, a JSON status), each an exact find/replace
read from the source today. Lines that a visitor never sees in any build (dev-only, display:none) and the drafts'
own badges are left out and listed at the end. Run it again only when the sweep is redone: lines.json is the record
Jack rules on, and his rulings name its ids.
"""
import json, os, re, sys

HERE = os.path.dirname(os.path.realpath(__file__))
ROOT = os.path.realpath(os.path.join(HERE, '..', '..'))
SWEEP = os.path.join(HERE, 'sweep')
DATE_NOTE = "Jack's words ({date}, the wording page)"

PAGES = [
    {'key': 'islands', 'title': 'The islands page', 'short': 'Islands', 'url': '/lab/islands/', 'note': 'The landing page: one island at a time in the dark, his name and the room’s words round it. At release it moves to /photography/.'},
    {'key': 'abisko', 'title': 'Abisko', 'url': '/photography/abisko/'},
    {'key': 'sand-to-sea', 'title': 'Sand to sea', 'url': '/photography/sand-to-sea/'},
    {'key': 'high-places', 'title': 'High places', 'url': '/photography/high-places/'},
    {'key': 'australia', 'title': 'Australia', 'url': '/photography/australia/'},
    {'key': 'holy-cities', 'title': 'Holy Cities', 'url': '/photography/holy-cities/'},
    {'key': 'wyoming', 'title': 'Wyoming', 'url': '/photography/wyoming/'},
    {'key': 'every-room', 'title': 'In every room', 'short': 'Every room', 'url': '/photography/sand-to-sea/', 'note': 'The bar along the top of each room, and the small words every room’s captions and photograph viewer share. One ruling here covers all six rooms.'},
    {'key': 'sources', 'title': 'Sources and credits', 'short': 'Sources', 'url': '/lab/islands/sources/', 'note': 'The islands’ colophon, linked from the islands page’s foot. The 71 credits themselves follow each licence’s required form; their wording around them is a builder’s.'},
    {'key': 'shell', 'title': 'The missing-address page', 'short': '404', 'url': '/404.html'},
    {'key': 'photography-index', 'title': 'The old /photography/ page', 'short': '/photography/', 'url': '/photography/', 'note': 'The October 4 covers page, which the islands page replaces at release. Only its description is listed.'},
]
ROOMS = {'abisko', 'sand-to-sea', 'high-places', 'australia', 'holy-cities', 'wyoming'}

# never on the page in any build, or the drafts' own badges: not words to rule on
LEAVE_OUT = {
    'sts-draft-badge': 'the local-only draft badge, not site words',
    'sts-colophon-badge': 'the local-only draft badge, not site words',
    'wy-sun-draft-badge': 'the About this day badge; it ships today (draft: true at _page.ts:254) and goes when the About lines are approved',
    'sts-rail-readout-wind': 'display:none in every build (_Rail.astro:37)',
    'sts-rail-readout-sun': 'hidden in every build since October 5 (_Sea.astro:16)',
    'hp-label-meteora-head': 'display:none in every build',
    'hp-rock-name': 'display:none in every build',
    'islands-copied': 'the C key works only in dev and review builds: no visitor sees it',
}
# the same source found by two sweeps: the room's own entry is kept
DUPLICATE_OF = {f'shell-share-{r}': None for r in ROOMS}

# approved lines the sweeps marked approved on weak evidence: ruled here like any other
NOT_APPROVED = {
    'islands-enter': 'He liked the Enter button (homepage review 1); no ruling on its words.',
}
# lines the brief names as his approved words, kept approved whatever the sweep found, with what it found
HIS = {
    'islands-owner': 'His name.',
    'islands-standing': 'His sentence, ruled October 5 (rooms/REVIEW-2026-10-05.md:180).',
    'islands-prompt-abisko': 'His words, review 9 (October 15): he gave the pop-up its wording.',
}
GLANCE_NOTE = {
    'islands-glance-sand-to-sea': 'Approved by him October 10 (see ideation/2026-10-10-sand-to-sea-r5-review.verbatim.md).',
}
GLANCE_WEAK = 'Counted as his (words.ts GLANCE, from the ISLANDS.md plan table of October 7). The sweep found no line-level ruling of his on this one.'

# where an edit cannot be written by itself: why
NOT_EDITABLE = {
    'wy-title-dsc-8056': '_page.ts:139 finds this photograph by its title: a builder renames both together.',
}


def read(rel):
    with open(os.path.join(ROOT, rel), encoding='utf-8') as f: return f.read()


def line_text(rel, n):
    return read(rel).split('\n')[n - 1]


def marker(rel, n, token, first):
    """A comment line's marker token swapped for his: the whole line is the find, so it is unique."""
    t = line_text(rel, n)
    if token not in t: sys.exit(f'{rel}:{n} has no {token!r}: {t!r}')
    return {'file': rel, 'find': t, 'replace': t.replace(token, f"{DATE_NOTE}; first {first}" if first else DATE_NOTE)}


def swap(rel, find, replace, after=None, once=False):
    text = read(rel)
    if after is not None:
        if text.count(after) != 1: sys.exit(f'{rel}: anchor {after!r} found {text.count(after)} times')
        if find not in text[text.index(after):]: sys.exit(f'{rel}: {find!r} not after {after!r}')
    elif text.count(find) != 1: sys.exit(f'{rel}: {find!r} found {text.count(find)} times')
    s = {'file': rel, 'find': find, 'replace': replace}
    if after is not None: s['after'] = after
    if once: s['once'] = True
    return s


W = 'site/src/islands/page/words.ts'
SHARE = 'site/src/lib/share.ts'
HP = 'site/src/pages/photography/high-places/'
STS = 'site/src/pages/photography/sand-to-sea/'
HC = 'site/src/pages/photography/holy-cities/'
WY = 'site/src/pages/photography/wyoming/'
AU = 'site/src/pages/photography/australia/'
LAB = 'site/src/pages/lab/'

# switches standing for several lines: flipped once all of them are ruled (apply.mjs)
GROUPS = {
    'islands-labels': {'label': 'the screen-reader names (words.ts LABELS)', 'members': ['islands-aria-previous', 'islands-aria-next', 'islands-aria-rooms'],
                       'swaps': [marker(W, 96, 'STAND-IN', 'a stand-in')]},
    'sources-heading': {'label': 'the colophon page’s heading and lead (words.ts)', 'members': ['sources-title', 'sources-lead'],
                        'swaps': [marker(W, 118, 'DRAFT FOR JACK (round nine)', 'a draft, round nine')]},
    'share': {'label': 'the descriptions for search results and shared links (share.ts)',
              'members': ['shell-share-islands', 'abisko-meta-description', 'sts-meta-description', 'hp-meta-description', 'au-meta-description', 'hc-meta-description', 'wy-meta-description'],
              'swaps': [marker(SHARE, 10, "the builder's wording, DRAFT FOR JACK: his to rewrite or approve before publishing", ''),
                        marker(SHARE, 17, 'DRAFT FOR JACK', 'drafts')]},
    'sources-words': {'label': 'the colophon page’s small words (sources.astro WORDS)', 'members': ['sources-licence-word', 'sources-written-from', 'sources-shared-heading', 'sources-back'],
                      'swaps': [marker('site/src/pages/[...islands]/sources.astro', 21, 'DRAFT FOR JACK', 'drafts')]},
    'sources-colophon': {'label': 'the colophon’s builder lines (colophon.ts)',
                         'members': ['sources-credits-block', 'sources-refs-abisko', 'sources-refs-sand-to-sea', 'sources-refs-high-places', 'sources-refs-australia', 'sources-refs-holy-cities', 'sources-refs-wyoming', 'sources-group-ground', 'sources-group-sky', 'sources-refs-sky', 'sources-group-touches', 'sources-refs-touches', 'sources-group-engine', 'sources-refs-engine'],
                         'swaps': [marker('site/src/islands/page/colophon.ts', 8, 'DRAFT FOR JACK', 'drafts')]},
    'hc-candles': {'label': 'the Holy Sepulchre title’s Draft tag', 'members': ['hc-candles-heading', 'hc-candles-kicker', 'hc-candles-click', 'hc-candles-tap'],
                   'swaps': [swap(HC + '_HolyCities.astro', '{local && <span class="hc-title__draft">Draft</span>}', '', after='hc-title hc-title--candles"')]},
    'hc-palms': {'label': 'the Palm Sunday title’s Draft tag', 'members': ['hc-palms-kicker', 'hc-palms-heading', 'hc-palms-wind', 'hc-palms-prompt'],
                 'swaps': [swap(HC + '_HolyCities.astro', '{local && <span class="hc-title__draft">Draft</span>}', '', after='hc-title--palms"')]},
    'hc-duomo': {'label': 'the Duomo title’s Draft tag', 'members': ['hc-duomo-kicker', 'hc-duomo-heading'],
                 'swaps': [swap(HC + '_HolyCities.astro', '{local && <span class="hc-title__draft">Draft</span>}', '', after='hc-title--duomo"')]},
    'hc-place': {'label': 'the place drawing’s Draft tag', 'members': ['hc-place-where-i-stood'],
                 'swaps': [swap(HC + '_Place.astro', '              {local && <span class="hc-place__draft">Draft</span>}\n', '')]},
    'hc-colophon': {'label': 'the Holy Cities colophon’s first-pass note', 'members': ['hc-colophon-heading', 'hc-colophon-where', 'hc-colophon-when', 'hc-colophon-edits', 'hc-colophon-back'],
                    'swaps': [swap(HC + '_Colophon.astro', "colophon (first pass, October 4, 2026)", "colophon (first pass, October 4, 2026; its words Jack's, {date}, the wording page)")]},
    'sts-colophon': {'label': 'the Sand to sea colophon’s draft badge', 'members': ['sts-colophon-heading', 'sts-colophon-where', 'sts-colophon-when', 'sts-colophon-greenness', 'sts-colophon-weather', 'sts-colophon-sea', 'sts-colophon-light', 'sts-colophon-sky', 'sts-colophon-worm', 'sts-colophon-next'],
                     'swaps': [swap(STS + '_Colophon.astro', '  {local && <p class="sts-colophon__draft">Draft text, not yet approved by Jack. Shown in local builds only.</p>}\n', ''),
                               swap(STS + '_Colophon.astro', 'Draft wording: shown\n// under the draft badge in a local build until Jack has read it.', "Its words are\n// Jack's ({date}, the wording page).")]},
    'sts-sea': {'label': 'the Sand to sea sea words’ draft note', 'members': ['sts-sea-title', 'sts-sea-line', 'sts-sea-back', 'sts-lighthouse-light'],
                'swaps': [marker(LAB + '_sand-to-sea-sea.ts', 58, 'drafts until Jack approves them', ''),
                          swap(STS + '_Sea.astro', "The words are the passage's drafts (WORDS): Jack has not approved them.", "The words (WORDS) are Jack's ({date}, the wording page).")]},
    'hp-section': {'label': 'the rail section’s draft mark', 'members': ['hp-section-what-hallstatt', 'hp-section-what-meteora', 'hp-section-note-scale', 'hp-section-note-heights', 'hp-section-about-summary', 'hp-section-about-hallstatt', 'hp-section-about-meteora'],
                   'swaps': [swap(HP + '_RailSection.astro', '<HighPlacesSection fill draft={local} />', '<HighPlacesSection fill draft={false} />')]},
    'hp-hold': {'label': 'Sixty-eight frames’ lines, shown in every build', 'members': ['hp-hold-line-live', 'hp-hold-line-still'],
                'swaps': [swap(HP + '_HoldStill.astro', 'lines={local ? LINES : []} stillLine={local ? STILL_LINE : undefined} draft={local}', 'lines={LINES} stillLine={STILL_LINE}')]},
    'hp-eve': {'label': 'the afternoon’s lines, shown in every build', 'members': ['hp-eve-title', 'hp-eve-line-1', 'hp-eve-line-2'],
               'swaps': [swap(HP + '_EveningCall.astro', '    {local && <p class="hp-eve__draft" data-draft-badge>Draft text, not yet approved by Jack</p>}\n', ''),
                         swap(HP + '_EveningCall.astro', '      local && (\n        <>', '      (\n        <>', after='<h2 class="hp-eve__title">')]},
    'hp-haze': {'label': 'Meteora’s title lines, shown in every build', 'members': ['hp-haze-name', 'hp-haze-when', 'hp-haze-say'],
                'swaps': [swap(HP + '_MeteoraMist.astro', '<HighPlacesHaze draft={local} say={local} />', '<HighPlacesHaze draft={false} />')]},
    'hp-night': {'label': 'the dusk’s and the climb’s lines, shown in every build', 'members': ['hp-dusk-name', 'hp-dusk-line', 'hp-climb-name', 'hp-climb-line-1', 'hp-climb-line-2'],
                 'swaps': [swap(HP + '_Night.astro', '{local ? <HighPlacesClimb draft screens={CLIMB_SCREENS} /> : <HighPlacesClimb lines={[]} duskLines={[]} screens={CLIMB_SCREENS} />}', '<HighPlacesClimb screens={CLIMB_SCREENS} />')]},
    'hp-colophon': {'label': 'the High places colophon’s draft badge', 'members': ['hp-colophon-heading', 'hp-colophon-where', 'hp-colophon-when', 'hp-colophon-hold-still', 'hp-colophon-water', 'hp-colophon-haze', 'hp-colophon-rock', 'hp-colophon-section', 'hp-colophon-afternoon-sky', 'hp-colophon-dusk-climb', 'hp-colophon-elevation', 'hp-colophon-sky', 'hp-colophon-conditions', 'hp-colophon-next'],
                    'swaps': [swap(HP + '_Colophon.astro', '  {local && <p class="hp-colophon__draft">Draft text, not yet approved by Jack. Shown in local builds only.</p>}\n', ''),
                              swap(HP + '_Colophon.astro', '// The Where, When and Drawn wording is a draft: shown under the draft badge in a local build until Jack has read it.', "// The words are Jack's ({date}, the wording page).")]},
    'au-how': {'label': 'the “How it was taken” draft tag', 'members': ['au-how-label', 'au-how-shoulders', 'au-how-gull'],
               'swaps': [swap(AU + '_Rail.astro', '            {local && it.photo !== HOW[0].photo && <span class="au-draft">draft</span>}\n', '')]},
    'au-colophon': {'label': 'the Australia colophon’s skeleton note', 'members': ['au-colophon-title', 'au-colophon-where', 'au-colophon-map', 'au-colophon-when', 'au-colophon-light', 'au-colophon-library', 'au-colophon-sea', 'au-colophon-sun', 'au-colophon-mountains', 'au-colophon-sand', 'au-colophon-chart', 'au-colophon-fog', 'au-colophon-valley', 'au-colophon-walk', 'au-colophon-drawn'],
                    'swaps': [swap(AU + '_Colophon.astro', "colophon (skeleton, October 1, 2026)", "colophon (skeleton, October 1, 2026; its words Jack's, {date}, the wording page)")]},
    'wy-day': {'label': 'the sun path’s About this day: its draft badge (which ships today) goes', 'members': ['wy-sun-still-label', 'wy-sun-about-label', 'wy-sun-about-path', 'wy-sun-about-gate', 'wy-sun-about-clock', 'wy-sun-about-skyline', 'wy-sun-about-weather'],
               'swaps': [swap(WY + '_page.ts', 'createDay(host, { instant: first, draft: true })', 'createDay(host, { instant: first, draft: false })'),
                         marker(LAB + '_wyoming-day.ts', 98, 'Drafts by the Wyoming thread: Jack has approved none of them.', ''),
                         swap(LAB + '_wyoming-day.ts', "    // The About's words: drafts.", "    // The About's words: Jack's ({date}, the wording page).")]},
    'abisko-hunt': {'label': 'the hunt’s story text: text_status approved', 'members': ['abisko-story-hunt-text'], 'file': 'content/photography/stories/abisko-hunt.json', 'json': {'key': 'text_status', 'from': 'draft', 'to': 'approved'}},
    'abisko-lake': {'label': 'the lake’s story text: text_status approved', 'members': ['abisko-story-lake-text'], 'file': 'content/photography/stories/abisko-lake.json', 'json': {'key': 'text_status', 'from': 'draft', 'to': 'approved'}},
}

# a draft paragraph in a component shown only in local builds (sand-to-sea/_Draft.astro): approved, it is shown in
# every build without the badge; the component learns `approved` the first time (the same change for both stories)
DRAFT_ASTRO = STS + '_Draft.astro'
DRAFT_ONCE = [
    swap(DRAFT_ASTRO, 'interface Props {\n  text: string;\n}\nconst { text } = Astro.props;',
         "interface Props {\n  text: string;\n  /** Jack approved the words (tools/wording): shown in every build, without the badge */\n  approved?: boolean;\n}\nconst { text, approved = false } = Astro.props;", once=True),
    swap(DRAFT_ASTRO, '  local && (\n    <div class="sts-draft">\n      <p class="sts-draft__badge" data-draft-badge>Draft text, not yet approved by Jack. Shown in local builds only.</p>',
         '  (local || approved) && (\n    <div class="sts-draft">\n      {!approved && <p class="sts-draft__badge" data-draft-badge>Draft text, not yet approved by Jack. Shown in local builds only.</p>}', once=True),
]
PER_LINE_SWAPS = {
    'sts-startrail-story': [swap(STS + '_NightSky.astro', '<Draft text={DRAFT} />', '<Draft text={DRAFT} approved />'), *DRAFT_ONCE],
    'sts-lighthouse-story': [swap(STS + '_StoryLighthouse.astro', '<Draft text={DRAFT} />', '<Draft text={DRAFT} approved />'), *DRAFT_ONCE],
    'sts-sea-line': [swap(STS + '_Sea.astro', '{local && <span class="sts-draft-tag">draft</span>}', '', after='sts-sea-end__line"')],
    'sts-lighthouse-light': [swap(STS + '_StoryLighthouse.astro', '{local && <span class="sts-draft-tag">draft</span>}', '', after='sts-story-light"')],
    'wy-ride-title': [marker(WY + '_room.ts', 133, "A PLACEHOLDER: the words are Jack's to approve.", '')],
    'wy-caterpillar-label': [marker(LAB + '_wyoming-caterpillar.ts', 90, 'Drafts by the Wyoming thread; Jack has approved none of them.', '')],
    'shell-404-line': [marker('site/src/pages/404.astro', 8, "STAND-IN, DRAFT FOR JACK: the builder's line, his to rewrite or approve.", '')],
    'photography-index-description': [marker('site/src/pages/photography/index.astro', 38, "A draft of the homepage thread's (no claim in it that the page does not already make).", '')],
}
# words.ts: each constant's own marker comment (the nearest STAND-IN / DRAFT FOR JACK comment above it)
WORDS_MARKERS = {
    'islands-credit': (44, "STAND-IN (draft, kept as worded by the director's ruling of October 8)", 'a stand-in'),
    'islands-controls': (55, 'DRAFT FOR JACK (round four, the free eye: camera.ts)', 'a draft, round four'),
    'islands-controls-touch': (62, 'STAND-IN (islands-page-r8, October 13, 2026)', 'a stand-in'),
    'islands-keys-more': (66, 'STAND-IN (islands-page-r8)', 'a stand-in'),
    'islands-waking': (69, 'STAND-IN (islands-page-r8)', 'a stand-in'),
    'islands-where': (73, 'STAND-IN (islands-page-r8)', 'a stand-in'),
    'islands-live': (89, 'STAND-IN (islands-ship-r6, October 10, 2026)', 'a stand-in'),
    'islands-fault': (93, 'STAND-IN.', 'a stand-in.'),
    'shell-sitebar-back': (103, 'STAND-IN (r8-roombar, October 13, 2026)', 'a stand-in'),
    'shell-sitebar-fold': (107, 'STAND-IN (r8-roombar)', 'a stand-in'),
    'islands-sources-link': (115, 'DRAFT FOR JACK (round nine)', 'a draft, round nine'),
}
for lid, (n, token, first) in WORDS_MARKERS.items():
    PER_LINE_SWAPS[lid] = [marker(W, n, token, first)]

# ------------------------------------------------------------------ how capture.mjs finds a line
ISLAND_WAIT = 'document.documentElement.dataset.live !== undefined'
# shown only on a phone (read from each line's locate state, October 16), on a touch screen at desk width, or to a
# visitor who asks for less motion
PHONE = {'islands-controls-touch', 'islands-live', 'abisko-ice-title-touch', 'abisko-ice-tap', 'abisko-lights-presets', 'au-plan-about-label-narrow',
         'au-plan-about-narrow', 'hc-candles-tap', 'shell-sitebar-fold', 'hp-hold-line-still'}
TABLET = {'abisko-rail-ice-hint-tap'}
REDUCED = {'abisko-ice-click-reduced'}


def capture_for(e, page):
    loc = e.get('locate') or {}
    st = (loc.get('state') or '')
    sel = loc.get('selector') or None
    url = loc.get('url') or next(p['url'] for p in PAGES if p['key'] == page)
    c = {'url': url, 'find': loc.get('contains') or e['text'][:60], 'selector': sel}
    # meta: the browser tab and the link previews
    if sel and (sel in ('title', 'head > title') or sel.startswith('meta')):
        c = {'kind': 'meta', 'url': url}
        return c
    if url.startswith('/lab/islands'):
        if '?island=' not in url and not url.startswith('/lab/islands/sources'): c['url'] = url + ('&' if '?' in url else '?') + 'island=abisko'
        if not url.startswith('/lab/islands/sources'): c['waitFor'] = ISLAND_WAIT
    elif url.startswith('/photography/') and url != '/photography/':
        # tier 0, and Holy Cities' titles held while pinned (?titles=hold, _titles.ts) so a photograph can catch one
        c['url'] = url + ('&' if '?' in url else '?') + 'tier=0' + ('&titles=hold' if url.startswith('/photography/holy-cities/') else '')
    if e['id'] in PHONE: c['viewport'] = 'phone'
    if e['id'] in TABLET: c['viewport'] = 'tablet'
    if e['id'] in REDUCED: c['reduced'] = True
    if 'inside <details>' in st or 'click to open' in st: c['openDetails'] = True
    if re.search(r'aria-label|accessible name', st): c['shows'] = 'Not shown: a screen reader says it for the marked control'
    if 'drawn in canvas' in st: c['shows'] = 'Drawn into the picture, not set as text'; c['find'] = ''
    if re.search(r'\btooltip\b|on hover|hover or focus|hover the', st): c['hover'] = True
    # a ledger's tooltip words are also in its "How these were measured" (a <details>): looked for in the whole ledger,
    # where capture.mjs opens that and photographs them there
    if sel and ('.lline__tip' in sel or (sel in ('.night-ledger',) and 'How these were measured' in st)):
        c['selector'] = sel.split()[0] + ' *'; c.pop('hover', None)
        c['shows'] = 'In \u201cHow these were measured\u201d, opened; the same words are the tooltip of the figure on the ledger line'
    return c


# where the sweep's locate is not enough for capture.mjs (found by the first capture runs): merged into the line's
# capture; a key ending in '*' covers every id with that prefix
SECTION = lambda sel, wait=2500, at=0: [{'scrollTo': {'selector': sel, 'find': ''}, 'top': True, 'at': at}, {'wait': wait}]
CAPTURE_OVERRIDES = {
    'islands-about': {'selector': '.owner', 'find': '', 'shows': 'Empty today: the about would stand here, under his name'},
    'islands-controls-touch': {'actions': [{'click': {'find': 'See this island live'}}, {'wait': 9000}]},
    'abisko-rail-wind-tooltip': {'actions': SECTION('#day', 3000, 0.1)},
    'au-plan-ink-*': {'actions': SECTION('[data-au-slot="library-plan"]', 6000), 'noScroll': True, 'minW': 2000, 'minH': 1200},
    'wy-title-img-2375': {'actions': [{'wait': 1500}]},
    'hc-place-where-i-stood': {'actions': SECTION('#florence', 3000, -0.35), 'noScroll': True},
    'islands-fault': {'actions': [{'eval': "document.querySelector('[data-fault]').hidden = false, document.documentElement.toggleAttribute('data-fault', true), 0"}, {'wait': 600}],
                      'shows': 'Staged: the line shows only when an island fails to load, so it is switched on for this picture'},
    'islands-waking': {'fresh': True, 'waitFor': None, 'settle': 1400, 'noScroll': True, 'shows': 'While the island loads'},
    'islands-live': {'fresh': True, 'waitFor': None, 'settle': 7000, 'shows': 'On a phone, under the still picture that stands in for the live island'},
    'abisko-map-lake-label': {'actions': SECTION('#day', 3500, 0.1), 'noScroll': True},
    'abisko-rail-wind-line': {'find': 'Snow drifting at the recorded wind', 'actions': SECTION('#day', 3500, 0.1), 'noScroll': True},
    'abisko-rail-ice-hint-click': {'actions': SECTION('#day', 3500, -0.6), 'noScroll': True},
    # (the title says it first, held while it shows; the rail's line comes once the visitor has scrolled on past it)
    'abisko-rail-ice-hint-tap': {'actions': SECTION('#day', 5000, -0.6) + [{'gesture': 360}, {'wait': 2500}, {'gesture': 360}, {'wait': 3000}], 'noScroll': True,
                                 'shows': 'On a touch screen at desk width (a tablet), once the ice\u2019s title has been scrolled past'},
    'abisko-ice-click-reduced': {'shows': 'For a visitor who has asked for less motion'},
    'sts-stack-again': {'actions': [{'scrollTo': {'selector': '[data-sts-stack-play]', 'find': ''}, 'at': 0.5}, {'wait': 1500}, {'click': {'selector': '[data-sts-stack-play]', 'find': ''}}, {'wait': 11000}],
                        'noScroll': True, 'shows': 'After the stack has played once'},
    'sts-sea-back': {'reduced': True, 'shows': 'For a visitor who asks for less motion; on a desk it comes up with the sea\u2019s blue hour'},
    'sts-sig-area-only': {'selector': None},
    'sts-sig-time-unverified': {'hover': True},
    'sts-viewer-close': {'actions': [{'scrollTo': {'selector': '.room figure[data-photo] img', 'find': ''}, 'at': 0.5}, {'wait': 1200}, {'click': {'selector': '.room figure[data-photo] img', 'find': ''}}, {'wait': 1800}],
                         'noScroll': True, 'fresh': True, 'shows': 'In the photograph viewer'},
    # the 68 frames hold the scroll where they stand (754 px down at 2000x1200) and build on a clock: the name and the
    # line are up from about 0.9 s to 4.2 s after the page gets there, the count's last figure from about 4.3 s
    'hp-hold-name': {'fresh': True, 'noScroll': True, 'actions': [{'gesture': 1000}, {'wait': 1600}], 'shows': 'While the 68 frames build (it goes when they are done)'},
    'hp-hold-line-live': {'fresh': True, 'noScroll': True, 'actions': [{'gesture': 1000}, {'wait': 1600}], 'shows': 'While the 68 frames build (it goes when they are done)'},
    'hp-hold-counter': {'fresh': True, 'noScroll': True, 'actions': [{'gesture': 1000}, {'wait': 4500}], 'shows': 'Its last figure, held a moment on the finished photograph'},
    # Australia's rail instruments: each shows while its section is across the middle of the window
    'au-rail-plan-*': {'actions': SECTION('[data-au-slot="library-plan"]', 6000), 'noScroll': True, 'shows': 'The rail\u2019s caption while the drawn plan is on screen'},
    'au-plan-head': {'actions': SECTION('#library', 3000, -0.8), 'noScroll': True},
    'au-plan-label-*': {'actions': SECTION('#library', 3000, -0.8), 'noScroll': True},
    'au-plan-about-label': {'actions': SECTION('#library', 3000, -0.8), 'noScroll': True},
    'au-plan-about-1': {'actions': SECTION('[data-au-slot="library-plan"]', 6000), 'noScroll': True},
    'au-plan-about-2': {'actions': SECTION('[data-au-slot="library-plan"]', 6000), 'noScroll': True},
    'au-plan-about-3': {'actions': SECTION('[data-au-slot="library-plan"]', 6000), 'noScroll': True},
    'au-plan-lead': {'actions': SECTION('[data-au-slot="library-plan"]', 6000), 'noScroll': True},
    # (on a phone the sentence and its About go as the water opens, from the plan's centre passing the window's: caught
    # with the drawing still low in the window)
    'au-plan-about-label-narrow': {'actions': SECTION('[data-au-slot="library-plan"]', 4000, 0.3), 'noScroll': True},
    'au-plan-about-narrow': {'actions': SECTION('[data-au-slot="library-plan"]', 4000, 0.3), 'noScroll': True},
    'au-chart-*': {'actions': SECTION('#coast', 3000, -2.5), 'noScroll': True},
    'au-walk-what': {'actions': SECTION('#mountains', 3000, -2.5), 'noScroll': True},
    'au-walk-steps': {'actions': SECTION('#mountains', 3000, -2.5), 'noScroll': True},
    'au-walk-axis-*': {'actions': SECTION('#mountains', 3000, -2.5), 'noScroll': True},
    'au-walk-about-label': {'actions': SECTION('#mountains', 3000, -2.5), 'noScroll': True},
    'au-walk-about': {'actions': SECTION('#mountains', 3000, -2.5), 'noScroll': True},
    'au-walk-story': {'actions': SECTION('#mountains', 3000, -2.5) + [{'hover': {'selector': '[data-walk-shoes]', 'find': ''}}, {'wait': 900}], 'noScroll': True,
                      'shows': 'With the pointer on the shoes in the walk profile'},
    'au-rain-lead': {'actions': SECTION('#mountains', 3000, -4.0), 'noScroll': True},
    'au-rain-text': {'actions': SECTION('#mountains', 3000, -4.0), 'noScroll': True},
    'au-rain-switch': {'actions': SECTION('#mountains', 3000, -4.0), 'noScroll': True},
    'au-rain-hint-on': {'actions': SECTION('#mountains', 3000, -4.0), 'noScroll': True},
    'au-rain-hint-off': {'actions': SECTION('#mountains', 3000, -4.0) + [{'click': {'find': 'Water on the lens', 'selector': '.au-rainnote__switch > span:last-child'}}, {'wait': 1200}],
                         'noScroll': True, 'fresh': True, 'shows': 'After \u201cWater on the lens\u201d is unticked'},
    'au-how-label': {'actions': [{'scrollTo': {'selector': 'figure[data-photo="australia-20260317-009"]', 'find': ''}, 'at': 0.5}, {'wait': 1500}, {'hover': {'selector': 'figure[data-photo="australia-20260317-009"]', 'find': ''}}, {'wait': 900}], 'noScroll': True,
                     'shows': 'With the pointer on the photograph of the two stacks'},
    'au-how-shoulders': {'actions': [{'scrollTo': {'selector': 'figure[data-photo="australia-20260317-009"]', 'find': ''}, 'at': 0.5}, {'wait': 1500}, {'hover': {'selector': 'figure[data-photo="australia-20260317-009"]', 'find': ''}}, {'wait': 900}], 'noScroll': True,
                         'shows': 'With the pointer on the photograph of the two stacks'},
    'au-how-gull': {'actions': [{'scrollTo': {'selector': 'figure[data-photo="australia-20260317-001"]', 'find': ''}, 'at': 0.5}, {'wait': 1500}, {'hover': {'selector': 'figure[data-photo="australia-20260317-001"]', 'find': ''}}, {'wait': 900}], 'noScroll': True,
                    'shows': 'With the pointer on the gull photograph'},
    'au-ledger-note': {'actions': [{'scrollTo': {'selector': '.au-ledger__line', 'find': ''}, 'at': 0.5}, {'wait': 1200}, {'hover': {'selector': '.au-ledger__line', 'find': ''}}, {'wait': 900}], 'noScroll': True,
                       'shows': 'With the pointer on the ledger line'},
    'au-gull-hint': {'actions': [{'scrollTo': {'selector': '.au-gull__hint', 'find': ''}, 'at': 0.5}, {'wait': 1500}, {'eval': "document.querySelector('.au-gull__hint')?.setAttribute('data-on', ''), 0"}, {'wait': 900}], 'noScroll': True,
                     'after': [{'eval': "(() => { const h = document.querySelector('.au-gull__hint'); h?.setAttribute('data-on', ''); h?.style.setProperty('opacity', '0.9', 'important'); })(), 0"}, {'wait': 300}],
                     'shows': 'Staged: the words come up once the gull has flown off (a click on him), so they are switched on for this picture'},
    'au-valley-clock-lead': {'find': '', 'shows': 'Its figures change with the photographs\u2019 times'},
    'au-valley-rain-words': {'find': '', 'shows': 'The word changes with the replayed hour'},
    'au-section-mountains': {'wait': 5000},
    'abisko-dial-what-variants': {'find': '', 'actions': SECTION('#lights', 3000, -0.5), 'noScroll': True, 'shows': 'The line as the replay stood when photographed: its other forms are in the text'},
    'sts-sig-time-unverified': {'actions': [{'scrollTo': {'selector': 'figure[data-photo]', 'find': 'time unverified'}, 'at': 0.5}, {'wait': 1200}, {'hover': {'selector': 'figure[data-photo]', 'find': 'time unverified'}}, {'wait': 900}], 'noScroll': True},
    'wy-rail-camera-clock': {'selector': '[data-now-sig]', 'actions': [{'scrollTo': {'selector': 'figure[data-photo]', 'find': 'camera clock, corrected from phone metadata'}, 'at': 0.5}, {'wait': 1200}, {'hover': {'selector': 'figure[data-photo]', 'find': 'camera clock, corrected from phone metadata'}}, {'wait': 900}], 'noScroll': True,
                             'shows': 'The rail\u2019s line for a photograph whose camera clock was corrected'},
    'hp-ledger-shared-clock-jack': {'selector': None},
    # (early in the climb the swan is in the upper left of the stage once the camera has settled from the scroll: the
    # pointer rested on it, as a visitor's would; else looked for across the window, resting long enough to count)
    'hp-star-*': {'actions': SECTION('section.climb', 6000, -1.4) + [{'point': [0.385, 0.36]}, {'wait': 3000}], 'noScroll': True, 'seekSelf': True, 'fresh': True,
                  'shows': 'With the pointer resting near the swan: its name comes up once the line has reached its star'},
    'hp-section-what-meteora': {'actions': SECTION('#meteora', 3000, -2.0), 'noScroll': True},
    'hp-section-note-heights': {'actions': SECTION('#meteora', 3000, -2.0), 'noScroll': True},
    'hp-section-about-meteora': {'actions': SECTION('#meteora', 3000, -2.0), 'noScroll': True},
}


def override(l):
    for k, v in CAPTURE_OVERRIDES.items():
        if l['id'] == k or (k.endswith('*') and l['id'].startswith(k[:-1])): l['capture'].update(v)
    c = l['capture']
    if c.pop('seekSelf', False):
        me = {'find': c.get('find', ''), 'selector': c.get('selector')}
        c['actions'] = c.get('actions', []) + [{'seek': me, 'rest': 450, 'hold': 3000}]


def main():
    raw = {}
    for p in PAGES:
        f = os.path.join(SWEEP, p['key'] + '.json')
        if os.path.exists(f):
            with open(f, encoding='utf-8') as fh: raw[p['key']] = json.load(fh)
    entries = [e for k in ('islands', 'abisko', 'sand-to-sea', 'high-places', 'australia', 'holy-cities', 'wyoming') for e in raw.get(k, [])]
    left_out, seen, lines = [], {}, []
    for e in entries:
        if e['id'] in LEAVE_OUT: left_out.append((e['id'], e['text'][:60], LEAVE_OUT[e['id']])); continue
        if e['id'] in DUPLICATE_OF: continue
        key = (e['file'], e['source'])
        if key in seen:
            seen[key].setdefault('alsoOn', []).append(e['page']); continue
        page = e['page']
        f = e['file']
        # shared parts of every room
        if page in ROOMS and (f.endswith('components/room/room.ts') or f.endswith('components/room/Room.astro') or f.endswith('RoomClip.astro')):
            page = 'every-room'
        if e['id'].startswith('shell-sitebar') or f.endswith('components/ledger/LedgerLine.astro'): page = 'every-room'
        if e['id'] == 'shell-share-islands': page = 'islands'
        l = {k: e[k] for k in ('id', 'label', 'text', 'file', 'line', 'endLine', 'source', 'kind', 'status', 'publish', 'publishWhy') if k in e}
        l['page'] = page
        if e.get('jsonPath'): l['jsonPath'] = e['jsonPath']
        g = e.get('gate') or {}
        l['gate'] = {'type': g.get('type'), 'detail': g.get('detail')}
        if e.get('notes'): l['notes'] = e['notes']
        # his
        if l['id'] in NOT_APPROVED: l['status'] = 'unmarked'; l['notes'] = (NOT_APPROVED[l['id']] + ' ' + l.get('notes', '')).strip()
        if l['id'] in HIS: l['status'] = 'approved'; l['evidence'] = HIS[l['id']]
        if l['id'].startswith('islands-glance-'): l['status'] = 'approved'; l['evidence'] = GLANCE_NOTE.get(l['id'], GLANCE_WEAK)
        if l['status'] == 'approved' and 'evidence' not in l: l['evidence'] = (e.get('notes') or '')[:400]
        if l['id'] in NOT_EDITABLE: l['editable'] = False; l['editWhy'] = NOT_EDITABLE[l['id']]
        l['capture'] = capture_for(e, page if page != 'every-room' else e['page'])
        if l['capture'].get('kind') == 'meta':
            l['capture']['metaUrl'] = 'jackriddle.com' + l['capture']['url']
        if l['id'] in PER_LINE_SWAPS: l['gate']['swaps'] = PER_LINE_SWAPS[l['id']]
        # Wyoming's titles: the CSV cell, and the compiled copy in content.json beside it
        if l['kind'] == 'csv-field':
            m = re.search(r'content id (\S+?);', l.get('notes', ''))
            if not m: sys.exit(f"{l['id']}: no content id in notes")
            cid = m.group(1)
            l['photo'] = cid
            l['cell'] = l['text'] if not re.search(r'[",\n]', l['text']) else '"' + l['text'].replace('"', '""') + '"'
            l['also'] = [{'file': 'content/photography/content.json', 'kind': 'json-kv', 'key': 'title', 'after': f'\n      "id": "{cid}",', 'source': f'"title": {json.dumps(l["text"], ensure_ascii=False)}'}]
            # the opener is not a room photograph: its alt text is written out in the room's page
            if cid == 'wyoming-20250808-001':
                l['also'].append({'file': WY + '_Wyoming.astro', 'kind': 'attr', 'source': f'alt="{l["text"]}"'})
            l['capture'] = {'url': '/photography/wyoming/?tier=0', 'find': l['text'], 'selector': '[data-now-title]', 'noScroll': True,
                            'actions': [{'scrollTo': {'selector': f'figure[data-photo="{cid}"]', 'find': ''}, 'at': 0.45}, {'wait': 1200}, {'hover': {'selector': f'figure[data-photo="{cid}"]', 'find': ''}}, {'wait': 700}],
                            'markAlso': {'selector': f'figure[data-photo="{cid}"]', 'find': ''},
                            'minW': 2000, 'minH': 1200, 'shows': 'The rail names the photograph under the pointer (the dashed box)'}
        override(l)
        seen[key] = l
        lines.append(l)
    # groups: members must exist
    ids = {l['id'] for l in lines}
    for gid, g in GROUPS.items():
        for m in g['members']:
            if m not in ids: sys.exit(f'group {gid}: no line {m}')
        for l in lines:
            if l['id'] in g['members']: l['group'] = gid
    groups = {gid: {k: v for k, v in g.items() if k != 'members'} for gid, g in GROUPS.items()}
    # the title of a page's tab, for its meta lines' preview card
    for l in lines:
        if l['capture'].get('kind') == 'meta':
            t = next((x['text'] for x in lines if x['page'] == l['page'] and 'title' in x['label'].lower() and x['capture'].get('kind') == 'meta' and x is not l), None)
            l['capture']['metaTitle'] = t or l['text']
    # page order, then each page's meta lines last (they are not on the page)
    order = {p['key']: i for i, p in enumerate(PAGES)}
    lines.sort(key=lambda l: (order[l['page']], l['capture'].get('kind') == 'meta'))
    # check every source once more, now
    bad = []
    for l in lines:
        t = read(l['file'])
        if t.count(l['source']) != 1 and l['kind'] != 'csv-field': bad.append(l['id'])
    if bad: sys.exit(f'sources no longer found once: {bad}')
    out = {
        'note': 'Every line of the site’s builder-worded copy, swept October 16, 2026 (tools/wording/sweep/, build-lines.py). serve.py shows them; apply.mjs writes Jack’s rulings into the source.',
        'pages': PAGES, 'groups': groups, 'lines': lines,
        'leftOut': [{'id': i, 'text': t, 'why': w} for i, t, w in left_out],
    }
    with open(os.path.join(HERE, 'lines.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, indent=1, ensure_ascii=False); f.write('\n')
    from collections import Counter
    c = Counter(l['page'] for l in lines)
    marked = Counter(l['page'] for l in lines if l['status'] in ('draft', 'stand-in', 'placeholder'))
    his = Counter(l['page'] for l in lines if l['status'] == 'approved')
    for p in PAGES:
        print(f"{p['key']:18} {c[p['key']]:4} lines: {marked[p['key']]:3} marked drafts/stand-ins, {c[p['key']] - marked[p['key']] - his[p['key']]:3} unmarked, {his[p['key']]:2} his")
    print(f'{len(lines)} lines, {len(left_out)} left out')


main()
