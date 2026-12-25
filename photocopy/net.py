"""Downloads with an on-disk cache. Everything Photocopy reads is open data that needs no key."""

from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from urllib.parse import urlsplit

import requests

USER_AGENT = "photocopy/1.0 (open-data world builder)"
# Wikimedia asks every program to say where its makers can be found, and turns away those that do not. Nobody else is told.
WIKIMEDIA_AGENT = "photocopy/1.0 (https://github.com/riddlejack/archipelago)"
CACHE = Path(os.environ.get("PHOTOCOPY_CACHE", Path.home() / ".cache" / "photocopy"))

PATIENCE = 90.0  # seconds one run waits, all told, for a host that keeps saying it is busy

_local = threading.local()
_waited: dict[str, float] = {}

SILENT = 6  # answers that never came, one after the other, before a host is taken for down
_silent: dict[str, int] = {}


class Unavailable(RuntimeError):
    """A source could not be reached. Callers fall back to the next one and note it on the receipt."""


def rested(*hosts: str):
    """Time has gone by: these are asked again as if they had never been busy."""
    for h in hosts:
        _waited.pop(h, None)
        _silent.pop(h, None)


def _answers(url: str) -> str:
    """The host, if it still speaks. One that lets every line hang (the weather archive, one night) would hold a world up for half an hour, a minute at a time."""
    host = urlsplit(url).netloc
    if _silent.get(host, 0) >= SILENT:
        raise Unavailable(f"{host} does not answer")
    return host


def session() -> requests.Session:
    if not hasattr(_local, "s"):
        _local.s = requests.Session()
        _local.s.headers["User-Agent"] = USER_AGENT
    return _local.s


def agent(url: str) -> str:
    host = urlsplit(url).hostname or ""
    return WIKIMEDIA_AGENT if host == "wikimedia.org" or host.endswith(".wikimedia.org") else USER_AGENT


def cache_path(url: str, suffix: str = "") -> Path:
    h = hashlib.sha1(url.encode()).hexdigest()
    return CACHE / h[:2] / (h + suffix)


def kept(url: str, params: dict | None = None) -> bool:
    return cache_path(requests.Request("GET", url, params=params).prepare().url).is_file()


def get(url: str, *, params: dict | None = None, cache: bool = True, timeout: float = 60, tries: int = 3,
        missing_ok: bool = False, keep=None) -> bytes | None:
    """Fetch a URL, cached. Returns None for a 403/404 when missing_ok (public buckets answer 403 for absent keys)."""
    full = requests.Request("GET", url, params=params).prepare().url
    p = cache_path(full)
    if cache and p.is_file():
        return p.read_bytes()
    last: Exception | None = None
    for attempt in range(tries):
        host = _answers(full)
        try:
            r = session().get(full, timeout=timeout, headers={"User-Agent": agent(full)})
            _silent.pop(host, None)
            if r.status_code in (403, 404):
                if missing_ok:
                    return None
                raise Unavailable(f"{r.status_code} from {url}")
            if r.status_code == 429:  # busy: wait as long as it asks, within reason
                asks = r.headers.get("Retry-After") or ""
                asks = float(asks) if asks.isdigit() else 5.0
                if asks > 90:
                    raise Unavailable(f"{host} is busy and asks to be left alone for {asks / 60:.0f} minutes")
                if _waited.get(host, 0) + asks > PATIENCE:
                    raise Unavailable(f"429 from {host}, busy for too long")
                if attempt < tries - 1:
                    _waited[host] = _waited.get(host, 0) + asks
                    time.sleep(asks)
            if r.status_code == 429 or r.status_code >= 500:
                raise requests.HTTPError(f"{r.status_code} from {url}")
            r.raise_for_status()
            if cache and (keep is None or keep(r.content)):
                _keep(p, r.content)
            return r.content
        except requests.exceptions.ProxyError as e:
            if attempt == tries - 1 or re.search(r"\b40[37]\b|orbidden", str(e)):
                raise Unavailable(f"the network does not allow {url.split('/')[2]}") from e
            last = e  # (a proxy that merely lost the line says so in the same words, and once cost Giza its map)
            time.sleep(1.5 * 2**attempt)
        except (requests.RequestException, OSError) as e:
            last = e
            if isinstance(e, requests.Timeout) or "timed out" in str(e):
                _silent[host] = _silent.get(host, 0) + 1
            if attempt < tries - 1:
                time.sleep(1.5 * 2**attempt)
    raise Unavailable(f"{url}: {last}")


def piece(url: str, start: int, length: int, tries: int = 4, state: str | None = "") -> bytes | None:
    """`length` bytes of a large file from `start` (or the last ones of it: -length), cached. None when the file is not there.
    `state`: for a file that is still being written, what it was like when its layout was read; None asks anew."""
    p = cache_path(f"{url}#{start}+{length}" + (f"@{state}" if state else ""))
    if state is not None and p.is_file():
        return p.read_bytes()
    last: Exception | None = None
    for attempt in range(tries):
        host = _answers(url)
        try:
            r = session().get(url, headers={"Range": f"bytes={start}-{start + length - 1}" if start >= 0 else f"bytes={start}"}, timeout=(10, 20), stream=True)
            if r.status_code in (403, 404):
                return None
            if r.status_code != 206:
                raise requests.HTTPError(f"{r.status_code} from {url}")
            raw, late = bytearray(), time.monotonic() + 30 * (attempt + 1) + abs(length) / 2e5
            for part in r.iter_content(1 << 16):
                raw += part
                if time.monotonic() > late:  # it only drips: another line is quicker than the wait
                    r.close()
                    raise requests.ConnectionError(f"{url} timed out, too slow")
            if (said := r.headers.get("Content-Length", "")).isdigit() and len(raw) < int(said) and "Content-Encoding" not in r.headers:
                raise requests.ConnectionError(f"{url} was cut short")
            _silent.pop(host, None)
            if state is not None:
                _keep(p, bytes(raw))
            return bytes(raw)
        except requests.exceptions.ProxyError as e:
            if attempt == tries - 1 or re.search(r"\b40[37]\b|orbidden", str(e)):
                raise Unavailable(f"the network does not allow {url.split('/')[2]}") from e
            last = e  # (a proxy that merely lost the line says so in the same words, and once cost Giza its map)
            time.sleep(1.5 * 2**attempt)
        except (requests.RequestException, OSError) as e:
            last = e
            if isinstance(e, requests.Timeout) or "timed out" in str(e):
                _silent[host] = _silent.get(host, 0) + 1
            time.sleep(1.5 * 2**attempt)
    raise Unavailable(f"{url}: {last}")


def _keep(p: Path, raw: bytes):
    p.parent.mkdir(parents=True, exist_ok=True)
    tmp = p.with_suffix(f".{os.getpid()}.{threading.get_ident()}.tmp")
    tmp.write_bytes(raw)
    tmp.replace(p)


def get_json(url: str, **kw):
    raw = get(url, **kw)
    return None if raw is None else json.loads(raw)


def many(fn, items, workers: int = 16) -> list:
    """Run fn over items in threads, in order."""
    items = list(items)
    if not items:
        return []
    with ThreadPoolExecutor(min(workers, len(items))) as ex:
        return list(ex.map(fn, items))
