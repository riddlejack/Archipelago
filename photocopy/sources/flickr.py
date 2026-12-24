"""Photos of a named thing that their makers gave away, from Flickr's public feeds (no key).

A feed holds the twenty newest pictures that carry some tags, each with its licence; only those that let anybody use them with a credit are kept.
They do not say where they were taken, so what they show goes by their titles and tags alone. Only the tags are sent.
"""

from __future__ import annotations

import html
import re
import xml.etree.ElementTree as ET

from .. import net
from .commons import Found

FEED = "https://www.flickr.com/services/feeds/photos_public.gne"
FREE = re.compile(r"creativecommons\.org/(?:licenses/(by|by-sa)/([\d.]+)|publicdomain/(zero|mark)/([\d.]+))/")
A = "{http://www.w3.org/2005/Atom}"


def parse(raw: bytes) -> list[Found]:
    out = []
    for e in ET.fromstring(raw).iter(f"{A}entry"):
        links = {k.get("rel"): k.get("href", "") for k in e.iter(f"{A}link")}
        m = FREE.search(links.get("license", ""))
        page, file = links.get("alternate", ""), links.get("enclosure", "")
        if not m or not file.startswith("https://live.staticflickr.com/") or not page.startswith("https://www.flickr.com/photos/"):
            continue
        said = f"CC {m[1].upper()} {m[2]}" if m[1] else "CC0" if m[3] == "zero" else "Public domain"
        tags = " ".join(c.get("term", "") for c in e.iter(f"{A}category"))
        p = Found(title=html.unescape(e.findtext(f"{A}title") or "").strip(), file=file, full=file, page=page, by=(e.findtext(f"{A}author/{A}name") or "unknown").strip(), licence=said, lat=0.0, lon=0.0, width=1024, height=768, when=(e.findtext(f"{A}published") or "")[:19] or None)
        p.tags = tags
        out.append(p)
    return out


def tagged(*tags: str) -> list[Found]:
    """The newest open pictures that carry all of these tags."""
    clean = [re.sub(r"[^\w]", "", t).lower() for t in tags]
    return parse(net.get(FEED, params=dict(tags=",".join(t for t in clean if t), tagmode="all", format="atom"), tries=2, timeout=20))


def glance(p: Found) -> bytes:
    """The picture 640 pixels wide or high, only to be looked at."""
    return net.get(re.sub(r"_b\.jpg$", "_z.jpg", p.file), tries=2, timeout=20)
