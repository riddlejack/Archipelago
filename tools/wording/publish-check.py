#!/usr/bin/env python3
"""Check each line's "ships today" / "hidden in a publish build" against two real builds of the same commit.

    python3 tools/wording/publish-check.py --publish <dist built with PUBLISH=1> --local <dist built without> [--commit <sha>]

For every line in lines.json: is its text in the publish build (the page's HTML, or the scripts it can load), and in
the local build? The sweep's claim (`publish`: shown or hidden) agrees when the publish build has the text exactly
where the claim says it does. Writes tools/wording/publish-check.json, which serve.py hands the review page: a line
whose check disagrees is flagged there. The text is matched as typed quotes, entities and script escapes decoded, in
the longest run of it that holds no computed part; a short line (a word or two) is matched only as a whole string
(between tags or quotes), and a line not found in the local build either is reported as unchecked, not as agreeing.
"""
import html, json, os, re, sys
from datetime import datetime

HERE = os.path.dirname(os.path.realpath(__file__))
arg = lambda n, d=None: sys.argv[sys.argv.index(n) + 1] if n in sys.argv else d
PUB, LOC = arg('--publish'), arg('--local')
if not PUB or not LOC: sys.exit(__doc__)

QUOTES = str.maketrans({'\u2019': "'", '\u2018': "'", '\u201c': '"', '\u201d': '"', '\u00a0': ' ', '\u2009': ' ', '\u202f': ' '})


def norm(s):
    return re.sub(r'\s+', ' ', s.translate(QUOTES)).strip()


def js_decode(s):
    s = re.sub(r'\\u\{([0-9a-fA-F]+)\}', lambda m: chr(int(m.group(1), 16)), s)
    s = re.sub(r'\\u([0-9a-fA-F]{4})', lambda m: chr(int(m.group(1), 16)), s)
    s = re.sub(r'\\x([0-9a-fA-F]{2})', lambda m: chr(int(m.group(1), 16)), s)
    return s.replace("\\'", "'").replace('\\"', '"').replace('\\n', ' ')


class Build:
    def __init__(self, root):
        self.root, self.pages = root, {}
        js = []
        for d, _, fs in os.walk(os.path.join(root, '_astro')):
            for f in fs:
                if f.endswith('.js'):
                    with open(os.path.join(d, f), encoding='utf-8', errors='replace') as fh: js.append(js_decode(fh.read()))
        self.js = norm(html.unescape('\n'.join(js)))

    def page(self, url):
        path = url.split('?')[0]
        f = os.path.join(self.root, path.lstrip('/'), 'index.html') if path.endswith('/') else os.path.join(self.root, path.lstrip('/'))
        if f not in self.pages:
            if not os.path.exists(f): self.pages[f] = None
            else:
                with open(f, encoding='utf-8') as fh: raw = fh.read()
                # inline scripts are code, not words on the page: matched with the scripts
                inline = ' '.join(re.findall(r'<script[^>]*>(.*?)</script>', raw, re.S))
                body = re.sub(r'<script[^>]*>.*?</script>|<style[^>]*>.*?</style>', ' ', raw, flags=re.S)
                self.pages[f] = (norm(html.unescape(body)), norm(html.unescape(js_decode(inline))))
        return self.pages[f]


def probes(text):
    """Runs of the text to look for, best first: the whole of it (to 60 characters), then the stretches between its
    computed parts (the sweep writes one as {name}, alternatives as a / b; a script may build the line from pieces),
    longest first, each to 60 characters."""
    t = norm(text)
    out = [t[:60].strip()]
    for rx in (r'\s*[·|•]\s*|\s{2,}|\{[^}]*\}|\s/\s', r'\s*[·|•]\s*|\{[^}]*\}|\s/\s|[()"\'`]|\.\s'):
        out += sorted((p.strip(' ,.:;') for p in re.split(rx, t) if len(p.strip(' ,.:;')) >= 4), key=len, reverse=True)
    seen = []
    for p in out:
        p = p[:60].strip()
        if p and p not in seen: seen.append(p)
    return seen


def where(b, url, p):
    pg = b.page(url)
    if pg is None: return None
    body, inline = pg
    if len(p) < 12:
        pat = re.compile(r'(?:>\s*|["\'`])' + re.escape(p) + r'(?:\s*<|["\'`])')
        return [n for n, s in (('page', body), ('inline script', inline), ('scripts', b.js)) if pat.search(s)]
    return [n for n, s in (('page', body), ('inline script', inline), ('scripts', b.js)) if p in s]


def main():
    data = json.load(open(os.path.join(HERE, 'lines.json'), encoding='utf-8'))
    pub, loc = Build(PUB), Build(LOC)
    out, tally = {}, {'agrees': 0, 'disagrees': 0, 'unchecked': 0}
    for l in data['lines']:
        url = l['capture'].get('url') or '/'
        if l['page'] == 'shell' and '404' in l['id']: url = '/404.html'
        text = l.get('text') or ''
        if not text.strip():
            out[l['id']] = {'agrees': None, 'detail': 'empty line: nothing to find'}; tally['unchecked'] += 1; continue
        if loc.page(url) is None or pub.page(url) is None:
            out[l['id']] = {'agrees': None, 'detail': f'page {url} not in a build'}; tally['unchecked'] += 1; continue
        # the first run of it the local build has (where the line certainly is): then the same run in the publish build
        cands = probes(text)
        p = next((c for c in cands if where(loc, url, c)), None)
        if p is None:
            out[l['id']] = {'agrees': None, 'detail': f'not found in the local build either (looked for "{cands[0]}" and {len(cands) - 1} runs of it): unchecked'}; tally['unchecked'] += 1; continue
        ph = where(pub, url, p)
        note = ('short: matched as a whole string' if len(p) < 12 else '') + ('' if p == cands[0] else f'{"; " if len(p) < 12 else ""}matched on "{p}"')
        claim = l.get('publish')
        in_page = 'page' in ph or (l['capture'].get('kind') == 'meta' and ph)
        if claim == 'shown':
            ok = bool(ph)
            detail = f'publish build has it ({", ".join(ph)})' if ph else 'not in the publish build, though the sweep says it ships'
        else:
            ok = not in_page
            detail = ('not in the publish build\u2019s page' + (f'; its words are still in the {", ".join(h for h in ph if h != "page")} (gated as the page runs)' if ph else '')) if ok else 'in the publish build\u2019s page, though the sweep says it is hidden there'
        if note: detail += f' ({note})'
        out[l['id']] = {'agrees': ok, 'detail': detail, 'probe': p}
        tally['agrees' if ok else 'disagrees'] += 1
    res = {'note': 'Each line\u2019s claim checked against a PUBLISH=1 build and a local build of the same commit (publish-check.py).',
           'commit': arg('--commit'), 'updated': datetime.now().isoformat(timespec='seconds'), 'tally': tally, 'lines': out}
    with open(os.path.join(HERE, 'publish-check.json'), 'w', encoding='utf-8') as f:
        json.dump(res, f, indent=1, ensure_ascii=False); f.write('\n')
    print(tally)
    for i, r in out.items():
        if r['agrees'] is False or r['agrees'] is None: print(('DISAGREES ' if r['agrees'] is False else 'unchecked '), i, '|', r['detail'][:150])


main()
