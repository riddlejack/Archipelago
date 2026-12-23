"""The keeper of the shared world: takes places that strangers send as pull requests, has them reviewed, and lets in what is better.

    python -m photocopy.keeper pick --dir DIR     read what is open; turn back what is not in order; choose one to draw. Reads only
    (referee.py: draw, then judge)
    python -m photocopy.keeper act --dir DIR      say what came of it on the pull request, and merge what may be merged

On GitHub these run apart, each with no more than it needs (.github/workflows/places.yml). A pull request is only ever read, as one file
of data at one commit: its code is never fetched, let alone run, and what is merged is what was judged, to the byte.

Who decides: a place that the review finds better waits for a maintainer, unless the repository's own setting PLACES_AUTOMERGE is `on`.
What the review does not dare to settle always waits. A maintainer says yes by approving the pull request; the yes holds for that commit.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
from collections import Counter
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

from . import earth, referee
from .place import REPO, _gh

ROBOT = os.environ.get("PLACES_ROBOT", "github-actions[bot]")
MARK = "photocopy/place"  # the name of the robot's verdict on a commit. Only who may write to the repository can set one
JUDGED = re.compile(r"<!-- judged [0-9a-f]{40} ([A-Za-z0-9-]{1,39}) -->")
A_DAY, EACH = int(os.environ.get("PLACES_A_DAY") or 20), 5  # places judged in a day: in all, and by one sender
YOUNG = 7  # days: an account made since then has a person look at what it sends
STATES = {"merged": "success", "ready": "success", "person": "pending", "change": "failure"}
SHORT = {"merged": "in the shared world", "ready": "closer to the real place; a maintainer has the last word", "person": "a person has to look at it", "change": "not yet: see the comment"}


class Hub:
    def __init__(self, repo: str = REPO, call=_gh):
        self.repo, self.call = repo, call

    def get(self, what: str):
        return self.call(f"repos/{self.repo}/{what}")

    def send(self, what: str, body: dict, method: str = "POST"):
        return self.call(f"repos/{self.repo}/{what}", body=body, method=method)

    def file(self, path: str, ref: str) -> tuple[bytes, str] | None:
        """A plain file at a commit, and git's own name for it."""
        try:
            q = self.get(f"contents/{quote(path)}?ref={ref}")
        except RuntimeError as e:
            if "404" in str(e):
                return None
            raise
        if not isinstance(q, dict) or q.get("type") != "file" or "target" in q or q.get("submodule_git_url"):
            raise earth.Refused(["the file has to be a plain file"])
        if q["size"] > earth.BYTES:
            raise earth.Refused([f"the file is larger than {earth.BYTES // 1000} kB"])
        return base64.b64decode(q["content"]), q["sha"]

    def verdict(self, sha: str) -> str | None:
        """What the robot has said of a commit already."""
        return next((s["state"] for s in self.get(f"commits/{sha}/status")["statuses"] if s["context"] == MARK), None)


def examine(hub: Hub, pr: dict) -> dict | None:
    """One pull request as a job for the referee, or None if it is about something else. Everything is read at one commit."""
    sha = pr["head"]["sha"]
    c = hub.get(f"compare/main...{sha}")
    files = c.get("files") or []
    ours = [f for f in files if f["filename"].startswith("earth/") or str(f.get("previous_filename", "")).startswith("earth/")]
    if not ours:
        return None
    if len(files) != len(ours):
        return dict(state="person", why=["it changes places and other files at once"])
    if len(files) != 1:
        return dict(state="change", why=["one place at a time: send a pull request for each, with its place.json and nothing else"])
    f = files[0]
    if f["status"] not in ("added", "modified"):
        return dict(state="person", why=["it takes a place away or moves it"])
    if not earth.PATH.fullmatch(f["filename"]):
        return dict(state="change", why=["the only file there may be is earth/CELL/NAME/place.json"])
    try:
        new = hub.file(f["filename"], sha)
        now, base = hub.file(f["filename"], "main"), hub.file(f["filename"], c["merge_base_commit"]["sha"])
    except earth.Refused as e:
        return dict(state="change", why=e.wrong)
    if new is None:
        return dict(state="person", why=["its file could not be read"])
    job = referee.look(new[0], f["filename"], now and now[0], base and base[0], pr["user"]["login"])
    plain = job["state"] == "draw" and job["text"].encode() == new[0] and (now and now[0]) == (base and base[0])
    return dict(job, plain=plain)  # plain: GitHub's own merge comes to just this text


def pick(hub: Hub, folder: Path, only: int | None = None) -> dict:
    """What is new: those to turn back at once, and the one to draw next. Senders take turns, so that nobody can crowd out the others."""
    folder.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc)
    since = (now - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    done: Counter = Counter()
    for page in range(1, 11):
        some = hub.get(f"issues/comments?since={since}&per_page=100&page={page}")
        done.update(m[1].lower() for c in some if c["user"]["login"] == ROBOT and c["created_at"] >= since and (m := JUDGED.search(c["body"] or "")))
        if len(some) < 100:
            break
    prs = [hub.get(f"pulls/{only}")] if only else hub.get("pulls?state=open&base=main&sort=created&direction=asc&per_page=100")
    turns, queue = Counter(done), []
    for p in prs:
        if p["state"] == "open" and not p.get("draft") and p["user"]:
            who = p["user"]["login"].lower()
            queue.append((turns[who], p["number"], p))
            turns[who] += 1
    out = dict(turned=[], pr=None, job=None)
    for _, n, p in sorted(queue, key=lambda q: q[:2]):
        sha, who = p["head"]["sha"], p["user"]["login"]
        if not only and hub.verdict(sha):
            continue
        job = examine(hub, p)
        if job is None:
            continue
        tag = dict(number=n, sha=sha, by=who)
        if job["state"] != "draw":
            out["turned"].append(dict(tag, state=job["state"], why=job["why"]))
        elif not only and (sum(done.values()) >= A_DAY or done[who.lower()] >= EACH):
            continue  # its turn comes tomorrow
        else:
            born = datetime.fromisoformat(hub.call(f"users/{who}")["created_at"].replace("Z", "+00:00"))
            if (now - born).days < YOUNG:
                job["ask"].append("it comes from an account made this week")
            out["pr"], out["job"] = tag, job
            break
        if len(out["turned"]) >= 20:
            break
    for k, v in out.items():
        (folder / f"{k}.json").write_text(json.dumps(v, ensure_ascii=False, indent=1), encoding="utf-8")
    return out


# ------------------------------------------------------------------------------------------------ act

def say(hub: Hub, tag: dict, state: str, why: list[str], judged: bool = False):
    """The verdict on the commit, and one comment. Every word of it is ours: nothing a sender or a judge wrote is ever said again here."""
    run = os.environ.get("GITHUB_RUN_ID")
    where = f"https://github.com/{hub.repo}/actions/runs/{run}" if run else None
    L = {"merged": ["This is now the place everybody gets. Thank you."],
         "ready": ["The review found this closer to the real place. A maintainer has the last word: approving this pull request lets it in."],
         "person": ["Thank you for working on this place. The review leaves it to a person, because:"],
         "change": ["Thank you for working on this place. It is not in yet, because:"]}[state]
    L += ["", *(f"- {w[0].upper()}{w[1:]}." for w in why)] if why else []
    if state == "change":
        L += ["", "Push a new version to this branch and it is looked at again. `python -m photocopy place try FILE` shows what the review sees."]
    if where and judged:
        L += ["", f"Its pictures, before and after, are kept with [the review]({where})."]
    if judged:
        L += ["", f"<!-- judged {tag['sha']} {tag['by']} -->"]
    hub.send(f"statuses/{tag['sha']}", dict(state=STATES[state], context=MARK, description=SHORT[state], **({"target_url": where} if where else {})))
    hub.send(f"issues/{tag['number']}/comments", dict(body="\n".join(L)))


def approved(hub: Hub, pr: dict) -> bool:
    """Whether somebody who may write to the repository has approved this very commit, and not taken it back."""
    last = {}
    for r in hub.get(f"pulls/{pr['number']}/reviews?per_page=100"):
        if r["user"] and r["state"] in ("APPROVED", "CHANGES_REQUESTED", "DISMISSED"):
            last[r["user"]["login"]] = r
    yes = [who for who, r in last.items() if r["state"] == "APPROVED" and r["commit_id"] == pr["head"]["sha"] and who != pr["user"]["login"]]
    return any(hub.get(f"collaborators/{who}/permission")["permission"] in ("admin", "write") for who in yes)


def land(hub: Hub, pr: dict, job: dict, home: Path):
    """Into the shared world: by merging, where that comes to exactly what was judged, or else by writing down what was judged."""
    n, sha, who = pr["number"], pr["head"]["sha"], pr["user"]
    title = f"Place: {job['id']} (#{n})"
    if job["plain"]:
        hub.send(f"pulls/{n}/merge", dict(sha=sha, merge_method="squash", commit_title=title, commit_message=""), "PUT")
    else:  # somebody else's work on this place came in meanwhile, and both are kept
        now = hub.file(job["path"], "main")
        hub.send(f"contents/{job['path']}", dict(message=f"{title}\n\nCo-authored-by: {who['login']} <{int(who['id'])}+{who['login']}@users.noreply.github.com>", branch="main",
                                                 content=base64.b64encode(job["text"].encode()).decode(), **({"sha": now[1]} if now else {})), "PUT")
        hub.send(f"pulls/{n}", dict(state="closed"), "PATCH")
    f = home / Path(job["path"]).relative_to("earth")
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(job["text"], encoding="utf-8")


def tell(hub: Hub, home: Path):
    """earth/index.json, the list that the map of all places is drawn from."""
    earth.keep_index(home)
    new, now = (home / "index.json").read_bytes(), None
    try:
        q = hub.get("contents/earth/index.json?ref=main")
        now = q["sha"]
        if base64.b64decode(q["content"]) == new:
            return
    except RuntimeError as e:
        if "404" not in str(e):
            raise
    hub.send("contents/earth/index.json", dict(message="The list of places", branch="main", content=base64.b64encode(new).decode(), **({"sha": now} if now else {})), "PUT")


def act(hub: Hub, folder: Path, home: Path, alone: bool = False) -> list[str]:
    """Say what came of everything, and let in what may come in; `alone`: also what no person has looked at. Returns the ids that changed."""
    have = lambda n: json.loads((folder / n).read_text(encoding="utf-8")) if (folder / n).is_file() else None
    came = []

    def fresh(tag):  # the pull request as it is now, if it is still the one that was looked at
        p = hub.get(f"pulls/{int(tag['number'])}")
        return p if p["state"] == "open" and p["head"]["sha"] == tag["sha"] and p["user"]["login"] == tag["by"] else None
    for t in have("turned.json") or []:
        if (p := fresh(t)) and (job := examine(hub, p)) and job["state"] != "draw":  # read again here, not taken on trust
            say(hub, t, job["state"], job["why"])
    if (tag := have("pr.json")) and (p := fresh(tag)):
        job, drawn, verdict, was = examine(hub, p), have("drawn.json"), have("verdict.json"), have("job.json")
        same = job and job["state"] == "draw" and job["text"] == was["text"] and (drawn is None or drawn["ground"] == referee.ground(json.loads(job["text"])["at"], home))
        if same:  # if not, main has moved under it, and it is drawn again next time
            job["ask"] = was["ask"]
            d = referee.decide(job, drawn, verdict)
            if d["state"] == "merge" and alone:
                land(hub, p, job, home)
                came.append(job["id"])
                say(hub, tag, "merged", d["why"], True)
            else:
                say(hub, tag, "ready" if d["state"] == "merge" else d["state"], d["why"], True)
    for p in hub.get("pulls?state=open&base=main&sort=created&direction=asc&per_page=100"):
        if hub.verdict(p["head"]["sha"]) in ("success", "pending") and approved(hub, p):
            job = examine(hub, p)
            if job and job["state"] == "draw":
                land(hub, p, job, home)
                came.append(job["id"])
                say(hub, dict(number=p["number"], sha=p["head"]["sha"], by=p["user"]["login"]), "merged", [])
    if came:
        tell(hub, home)
    return came


def main(argv=None):
    p = argparse.ArgumentParser(prog="python -m photocopy.keeper", description="the keeper of the shared world")
    p.add_argument("do", choices=("pick", "act"))
    p.add_argument("--dir", type=Path, required=True)
    p.add_argument("--repo", default=os.environ.get("GITHUB_REPOSITORY") or REPO)
    p.add_argument("--earth", type=Path, default=earth.HOME)
    p.add_argument("--only", type=int, help="look at this pull request, also if it was looked at before")
    a = p.parse_args(argv)
    hub = Hub(a.repo)
    out = os.environ.get("GITHUB_OUTPUT")
    tell_ = lambda k, v: out and Path(out).open("a").write(f"{k}={v}\n")
    if a.do == "pick":
        got = pick(hub, a.dir, a.only)
        tell_("draw", "yes" if got["job"] else "no")
        print(f"{len(got['turned'])} settled at once; " + (f"#{got['pr']['number']} is drawn next" if got["pr"] else "nothing to draw"))
    else:
        came = act(hub, a.dir, a.earth, os.environ.get("PLACES_AUTOMERGE", "").strip().lower() == "on")
        tell_("came", " ".join(came))
        print("let in: " + (", ".join(came) or "nothing"))


if __name__ == "__main__":
    main()
