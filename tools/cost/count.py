"""What an agent spent, read from the record that Claude Code keeps of a session (~/.claude/projects/FOLDER/SESSION.jsonl; those of its helpers lie in files beside it).

    python tools/cost/count.py ~/.claude/projects/-home-me-place/*.jsonl

Every request is counted once, by its id. `cold` is what had to be written into the cache anew although it had been there: the price of a silence
of more than five minutes. The dollars are what the same tokens cost over the API at the list prices given, whoever paid for them and how.
"""

import argparse
import json
import sys
from datetime import datetime
from pathlib import Path

PRICES = dict(read=.20, write=5.0, write_hour=8.0, input=4.0, output=20.0)  # dollars a million tokens: Claude Opus 5.6, December 2026
COLD = 25_000  # tokens: more than one step ever adds


def requests(lines) -> list[dict]:
    """One row for each answer of the model, in order. A record repeats an answer once for every part of it, with the same id."""
    by: dict[str, dict] = {}
    for line in lines:
        try:
            e = json.loads(line)
        except ValueError:
            continue
        m = e.get("message") if isinstance(e, dict) and e.get("type") == "assistant" else None
        if not m or not m.get("usage"):
            continue
        u = m["usage"]
        c = u.get("cache_creation") or {}
        hour = c.get("ephemeral_1h_input_tokens", 0)
        r = by.setdefault(m["id"], dict(at=e["timestamp"], model=m.get("model", ""), read=u.get("cache_read_input_tokens", 0), write=c.get("ephemeral_5m_input_tokens", u.get("cache_creation_input_tokens", 0) - hour), write_hour=hour, input=u.get("input_tokens", 0), output=0))
        r["output"] = max(r["output"], u.get("output_tokens", 0))
        r["until"] = e["timestamp"]
    return sorted(by.values(), key=lambda r: r["at"])


def total(rows: list[dict], prices: dict = PRICES) -> dict:
    s = {k: sum(r[k] for r in rows) for k in PRICES}
    when = lambda t: datetime.fromisoformat(t.replace("Z", "+00:00")).timestamp()
    cold = sum(w for r in rows[1:] if (w := r["write"] + r["write_hour"]) > COLD and r["read"] < w)
    return dict(s, requests=len(rows), tokens=sum(s.values()), cold=cold, seconds=round(when(max(r["until"] for r in rows)) - when(rows[0]["at"])), dollars=round(sum(s[k] * prices[k] for k in PRICES) / 1e6, 2), models=sorted({r["model"] for r in rows}))


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("records", type=Path, nargs="+")
    for k, v in PRICES.items():
        ap.add_argument(f"--{k.replace('_', '-')}", type=float, default=v, metavar="DOLLARS", help=f"a million tokens, {v:g} if left out")
    a = ap.parse_args()
    prices = {k: getattr(a, k) for k in PRICES}
    for f in a.records:
        with open(f, encoding="utf-8") as lines:
            rows = requests(lines)
        if rows:
            print(json.dumps(dict(record=f.name, **total(rows, prices))))
    return 0


if __name__ == "__main__":
    sys.exit(main())
