"""Have worlds drawn and timed on GitHub's Macs, which have a real graphics card and cost a public repository nothing.

    python tools/mac/draw.py start REQUEST.json [--macs 2]      hands it over and says its number
    python tools/mac/draw.py get NUMBER [--out DIR] [--wait 9]  the pictures, the times, and what went wrong; waits up to 9 minutes for them

The code is that of the branch you are on, as it was last pushed. REQUEST.json:

    {"worlds": [{"name": "times-square",                        small letters, digits and hyphens
                 "make": ["--at=40.758,-73.9855", "--when", "2025-07-03T16:30", "--no-others"],     as for `photocopy make`
                 "views": ["view=1", "at=1,2,3,90,0,48"],       as for `photocopy still`: they come back as times-square-1.jpg, -2.jpg
                 "query": "&probe=off",                         switches of the viewer, if any; or "queries": ["", "&probe=off"], timed one after the other
                 "time": true,                                  also say how long a frame takes, standing and riding
                 "parts": true,                                 and without each kind of thing in turn, and finer and coarser
                 "stay": true,                                  a visitor who stays four minutes: looks about, walks, rides, flies ("loaded": true: beside other work for the card)
                 "film": [{"name": "windows", "beside": [0, 0], "yaw": 200, "look": 20, "query": "&pieces=3"}],     every frame of somebody walking, riding or flying (run.mjs, film)
                 "card": true,                                  and how long the card is at each pass of a frame
                 "whose": true,                                 and whose work the page does in a frame, by function (Chrome)
                 "tries": [["no cars", "a.x = 1", "a.x = 0"]]}],  and with something changed by hand and changed back: `a` is window.photocopy
     "drafts": [{"name": "Soho", "at": "51.5136,-0.1365", "kind": "city"}],     rough drafts, opened as a visitor of the site opens them
                                                                ("functions": true: in each stop, which functions of the page were at work, in any engine)
                                                                ("way": "film": a picture every half second until one stands there; "pace": when frames came late meanwhile;
                                                                 "globe": the front page instead, its Earth turned, dragged and wheeled down to that spot and out again)
     "kits": ["gb-london"],     the site's own kits for those drafts (kits.find tells which); else one is baked from each spot, which no visitor gets
     "made": ["eiffel-tower", "bridge"],   the landmarks built by hand that those drafts see (viewer/tools/made.py): places of earth/, all the great bridges
     "tests": ["whereabouts-card.mjs --many 40000"],            tests of ours that need a real card, with no world at all
     "browsers": ["chrome", "webkit"],                          times in these; webkit is Safari's engine
     "size": "1920x1080", "samples": 24}

With the times come `stops`: when the page stood still while it opened, for how many milliseconds, and what it asked of the card meanwhile
(call, how often, milliseconds).

Worlds are built side by side, one machine each, and kept: the same place with the same builder is not built twice. At most five Macs run at
once for the whole repository, whoever asks, so ask for many views at a time and for few Macs.

Not every survey answers GitHub's machines: Italy's did not on 2026-12-24, and a place there stood on coarse ground. `get` says so when the
build did (POORER THAN IT COULD BE), but only in the run that built it, not in later ones that use it again.

Everything here is public: the request, the log and the pictures. Never send a photo, a private place, or pictures of somebody else's site.
"""

from __future__ import annotations

import argparse
import json
import re
import secrets
import subprocess
import sys
import time
from pathlib import Path

REPO, FLOW = "riddlejack/archipelago", "draw.yml"


def run(*cmd: str, **k) -> str:
    got = subprocess.run(cmd, capture_output=True, text=True, **k)
    if got.returncode:
        sys.exit(f"{' '.join(cmd[:4])} ...: {(got.stderr or got.stdout).strip()[:500]}")
    return got.stdout


def api(path: str, body: dict | None = None):
    out = run("gh", "api", *(["-X", "POST", "--input", "-"] if body is not None else []), f"repos/{REPO}/{path}", input=json.dumps(body) if body is not None else None)
    return json.loads(out) if out.strip() else None


def start(a) -> None:
    ask = json.loads(a.request.read_text())
    for w in ask.get("worlds", []):
        if not re.fullmatch(r"[a-z0-9][a-z0-9-]*", w["name"]):
            sys.exit(f"{w['name']}: a world's name is small letters, digits and hyphens")
        if any(not str(m).startswith("-") and Path(str(m)).suffix.lower() in (".jpg", ".jpeg", ".heic", ".png", ".webp") for m in w["make"]):
            sys.exit(f"{w['name']}: photos stay at home. Everything sent there is public")
    ref = a.ref or run("git", "branch", "--show-current").strip()
    here, there = run("git", "rev-parse", "HEAD").strip(), run("git", "ls-remote", "origin", f"refs/heads/{ref}").split()
    if not there:
        sys.exit(f"push {ref} first: the Macs fetch it from GitHub")
    if not a.ref and there[0] != here:
        print(f"note: what is drawn is {there[0][:8]}, as last pushed, and not your {here[:8]}", file=sys.stderr)
    n = secrets.token_hex(3)
    api(f"actions/workflows/{FLOW}/dispatches", {"ref": ref, "inputs": {"request": json.dumps(ask), "macs": json.dumps(list(range(1, a.macs + 1))), "number": n}})
    print(n)


def get(a) -> None:
    until = time.monotonic() + a.wait * 60
    while True:
        its = next((r for r in api(f"actions/workflows/{FLOW}/runs?per_page=100")["workflow_runs"] if r["name"] == f"Draw {a.number}" or r["display_title"] == f"Draw {a.number}"), None)
        if its and its["status"] == "completed":
            break
        if time.monotonic() > until:
            at = [f"{j['name']}: {j['status']}" for j in api(f"actions/runs/{its['id']}/jobs?per_page=100")["jobs"]] if its else ["not begun"]
            sys.exit("not done yet. " + "; ".join(at))
        time.sleep(15)
    bad, refused = 0, {}
    for j in api(f"actions/runs/{its['id']}/jobs?per_page=100")["jobs"]:
        log = run("gh", "api", f"repos/{REPO}/actions/jobs/{j['id']}/logs") if j["conclusion"] != "skipped" else ""
        for line in re.findall(r"TOLD (\{.*\})", log):
            print(line)
            bad |= '"failed":' in line or '"missing":' in line
            told = json.JSONDecoder(strict=False).decode(line)
            for t in told.get("trouble") or []:
                if re.search(r"pipeline|shader|WGSL|infringes|exceeds", t, re.I):
                    refused.setdefault(t.strip()[:400], set()).add(f"{told['name']} in {told.get('engine', 'chrome')}")
        # a source that says nothing to GitHub's machines leaves a poorer place that looks finished: Manarola on 30 m ground, without its terraces (2026-12-24)
        for line in dict.fromkeys(m.strip(" |") for m in re.findall(r"^\S+Z (.*(?:no aerial picture|did not answer).*)$", log, re.M)):
            print(f"POORER THAN IT COULD BE, {j['name']}: {line[:240]}", file=sys.stderr)
        if j["conclusion"] not in ("success", "skipped"):
            bad = 1
            print(f"{j['name']} failed: https://github.com/{REPO}/actions/runs/{its['id']}/job/{j['id']}", file=sys.stderr)
            print("\n".join(line[29:300] for line in log.splitlines()[-400:] if re.search(r"error|Error|refus|could not", line))[-2500:], file=sys.stderr)
    if refused:  # nobody misses what is not there: a car whose shader is refused leaves an empty street, and the times look fine
        bad = 1
        print(f"\nNOT DRAWN: {len(refused)} shaders were refused by the graphics card, and what they draw is missing", file=sys.stderr)
        for t, where in refused.items():
            print(f"  {', '.join(sorted(where))}: {t}", file=sys.stderr)
    out = a.out or Path(f"/tmp/drawn/{a.number}")
    pictures(a.number, out)
    sys.exit(bad)


def pictures(n: str, out: Path) -> None:
    """They lie on a branch of their own for a day, drawn/NUMBER, which nobody needs to check out."""
    branch = f"drawn/{n}"
    if not run("git", "ls-remote", "origin", f"refs/heads/{branch}").strip():
        return print("no pictures came back", file=sys.stderr)
    run("git", "fetch", "-q", "--depth=1", "origin", f"refs/heads/{branch}")
    out.mkdir(parents=True, exist_ok=True)
    for name in run("git", "ls-tree", "--name-only", "FETCH_HEAD").split("\n"):
        if name:
            (out / name).write_bytes(subprocess.run(["git", "cat-file", "blob", f"FETCH_HEAD:{name}"], capture_output=True, check=True).stdout)
    print(f"pictures: {out}", file=sys.stderr)


p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
sub = p.add_subparsers(required=True)
q = sub.add_parser("start")
q.add_argument("request", type=Path)
q.add_argument("--macs", type=int, default=1, choices=(1, 2, 3))
q.add_argument("--ref", help="another branch than the one you are on")
q.set_defaults(fn=start)
q = sub.add_parser("get")
q.add_argument("number")
q.add_argument("--out", type=Path)
q.add_argument("--wait", type=float, default=0, help="minutes")
q.set_defaults(fn=get)
a = p.parse_args()
a.fn(a)
