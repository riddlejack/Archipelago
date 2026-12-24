"""The keeper of the shared world: takes places that strangers send as pull requests, has them reviewed, and lets in what is better.

    python -m photocopy.keeper pick --dir DIR     read what is open; turn back what is not in order; choose one to draw. Reads only
    (referee.py: draw, then judge)
    python -m photocopy.keeper act --dir DIR      say what came of it on the pull request, and merge what may be merged

On GitHub these run apart, each with no more than it needs (.github/workflows/places.yml). A pull request is only ever read, as one file
of data at one commit: its code is never fetched, let alone run. Nor is it merged: the keeper writes the very text that was judged into
main itself, with its sender as the author, and closes the pull request. A merge would bring along whatever else its history holds, which
no list of changed files need show.

Who decides: a place that the review finds better waits for a maintainer, unless the repository's own setting PLACES_AUTOMERGE is `on`.
What the review does not dare to settle always waits. A maintainer says yes by approving the pull request; the yes holds for that commit.
"""

from __future__ import annotations

import argparse
import base64
import json
import os
import re
import signal
from collections import Counter
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import quote

from . import earth, referee
from .place import REPO, _gh

ROBOT = os.environ.get("PLACES_ROBOT", "github-actions[bot]")
MARK = "photocopy/place"  # the robot's verdict on a commit, one for each pull request that has it. Only who may write to the repository can set one
JUDGED = re.compile(r"<!-- judged [0-9a-f]{40} ([A-Za-z0-9-]{1,39}) -->")
RESTED = "<!-- the judge rests -->"  # or has no photos to judge by
A_DAY, EACH = int(os.environ.get("PLACES_A_DAY") or 20), 5  # places judged in a day: in all, and by one sender
YOUNG = 7  # days: what an account made since then sends is drawn only when a person asks for it
PATIENCE = 60  # seconds one file may take to read
NEW = "it comes from an account made this week. A maintainer can have it drawn: Actions, Places, Run workflow, with the number of this pull request"
GONE = "it was changed or closed while it was being looked at. The new version gets its own turn"
STATES = {"merged": "success", "ready": "success", "person": "pending", "change": "failure", "later": "pending"}
SHORT = {"merged": "in the shared world", "ready": "closer to the real place; a maintainer has the last word", "person": "a person has to look at it", "change": "not yet: see the comment",
         "later": "drawn; it is judged later, by itself"}
REST = 3  # hours in which nothing is drawn after the judge had no time; twice as many after the second time in a day, and so on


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

    def pages(self, what: str, most: int = 10) -> list:
        out = []
        for page in range(1, most + 1):
            some = self.get(f"{what}{'&' if '?' in what else '?'}per_page=100&page={page}")
            out += some
            if len(some) < 100:
                break
        return out

    def open(self) -> list[dict]:
        """Every open pull request into main that is no draft, the oldest first."""
        some = self.pages("pulls?state=open&base=main&sort=created&direction=asc")
        return [p for p in some if p["state"] == "open" and not p.get("draft") and p.get("user")]

    def verdict(self, pr: dict) -> str | None:
        """What the robot has said already of this commit of this pull request."""
        some = self.pages(f"commits/{pr['head']['sha']}/statuses")  # the newest first
        return next((s["state"] for s in some if s["context"] == f"{MARK}/{pr['number']}"), None)

    def waits(self, pr: dict) -> bool:
        """Whether the last word on it was `later`."""
        some = self.pages(f"commits/{pr['head']['sha']}/statuses")
        return next((s.get("description") == SHORT["later"] for s in some if s["context"] == f"{MARK}/{pr['number']}"), False)


@contextmanager
def patience(seconds: int = PATIENCE):
    """No file may keep the robot from all the others. Where there is no alarm clock (Windows), there is no robot either."""
    def ring(*_):
        raise TimeoutError
    if not hasattr(signal, "SIGALRM"):
        yield
        return
    old = signal.signal(signal.SIGALRM, ring)
    signal.alarm(seconds)
    try:
        yield
    finally:
        signal.alarm(0)
        signal.signal(signal.SIGALRM, old)


def examine(hub: Hub, pr: dict, home: Path) -> dict | None:
    """One pull request as a job for the referee, or None if it is about something else. Whatever goes wrong with one stays with that one."""
    try:
        with patience():
            return _examine(hub, pr, home)
    except RuntimeError as e:  # GitHub did not answer: next time, then
        print(f"#{int(pr['number'])}: {e}")
        return None
    except Exception as e:  # noqa: BLE001 - a stranger's file is no reason to stop
        print(f"#{int(pr['number'])}: {type(e).__name__}")
        return dict(state="person", why=["the review could not get through it"])


def _examine(hub: Hub, pr: dict, home: Path) -> dict | None:
    """Everything is read at one commit."""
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
    return referee.look(new[0], f["filename"], now and now[0], base and base[0], pr["user"]["login"], home)


def pick(hub: Hub, folder: Path, only: int | None = None, home: Path = earth.HOME) -> dict:
    """What is new: those to turn back at once, and the one to draw next. Senders take turns, so that nobody can crowd out the others."""
    folder.mkdir(parents=True, exist_ok=True)
    now = datetime.now(timezone.utc)
    since = (now - timedelta(days=1)).strftime("%Y-%m-%dT%H:%M:%SZ")
    done: Counter = Counter()
    rests = []
    for c in hub.pages(f"issues/comments?since={since}&sort=created&direction=desc", 30):
        if (c.get("user") or {}).get("login") == ROBOT and c["created_at"] >= since:
            if m := JUDGED.search(c["body"] or ""):
                done[m[1].lower()] += 1
            elif RESTED in (c["body"] or ""):
                rests.append(datetime.fromisoformat(c["created_at"].replace("Z", "+00:00")))
    tired = bool(rests) and now - max(rests) < timedelta(hours=REST * len(rests))  # one judge for all: no other place and no new version wakes it
    prs = [hub.get(f"pulls/{int(only)}")] if only else hub.open()
    turns, queue = Counter(done), []
    for p in prs:
        who = p["user"]["login"].lower()
        queue.append((turns[who], p["number"], p))
        turns[who] += 1
    out = dict(turned=[], pr=None, job=None)
    for _, n, p in sorted(queue, key=lambda q: q[:2]):
        sha, who = p["head"]["sha"], p["user"]["login"]
        waits = not only and hub.waits(p)
        if not only and hub.verdict(p) and not waits:
            continue
        job = examine(hub, p, home)
        if job is None:
            continue
        tag = dict(number=n, sha=sha, by=who)
        if job["state"] != "draw":
            out["turned"].append(dict(tag, state=job["state"], why=job["why"]))
        elif not only and (tired or sum(done.values()) >= A_DAY or done[who.lower()] >= EACH):
            continue  # its turn comes later
        elif not only and not waits and (now - datetime.fromisoformat(hub.call(f"users/{quote(who)}")["created_at"].replace("Z", "+00:00"))).days < YOUNG:
            out["turned"].append(dict(tag, state="person", why=[NEW]))
        else:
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
    mark = lambda: hub.send(f"statuses/{tag['sha']}", dict(state=STATES[state], context=f"{MARK}/{tag['number']}", description=SHORT[state], **({"target_url": where} if where else {})))
    L = {"merged": ["This is now the place everybody gets. Thank you."],
         "ready": ["The review found this closer to the real place. A maintainer has the last word: approving this pull request lets it in."],
         "person": ["Thank you for working on this place. The review leaves it to a person, because:"],
         "change": ["Thank you for working on this place. It is not in yet, because:"],
         "later": ["Thank you for working on this place. It is drawn and in order. There is no time to judge it just now; the review takes it up again by itself, and there is nothing you need to do."]}[state]
    L += ["", *(f"- {w[0].upper()}{w[1:]}." for w in why)] if why and state != "later" else []
    if state == "change":
        L += ["", "Push a new version to this branch and it is looked at again. `python -m photocopy place try FILE` shows what the review sees."]
    if where and judged:
        L += ["", f"Its pictures, before and after, are kept with [the review]({where})."]
    if state == "later":
        L += ["", RESTED]
    elif judged:  # whatever came of it, it had its turn
        L += ["", f"<!-- judged {tag['sha']} {tag['by']} -->"]
    mark()
    hub.send(f"issues/{tag['number']}/comments", dict(body="\n".join(L)))


def approved(hub: Hub, pr: dict) -> bool:
    """Whether somebody who may write to the repository has approved this very commit, and not taken it back."""
    last = {}
    for r in hub.pages(f"pulls/{pr['number']}/reviews"):
        if r["user"] and r["state"] in ("APPROVED", "CHANGES_REQUESTED", "DISMISSED"):
            last[r["user"]["login"]] = r
    may = {who: r for who, r in last.items() if r["state"] != "DISMISSED" and who != pr["user"]["login"] and hub.get(f"collaborators/{quote(who)}/permission")["permission"] in ("admin", "write")}
    return any(r["state"] == "APPROVED" and r["commit_id"] == pr["head"]["sha"] for r in may.values()) and not any(r["state"] == "CHANGES_REQUESTED" for r in may.values())


def land(hub: Hub, pr: dict, job: dict, home: Path):
    """Into the shared world: the text that was judged and nothing else, as its sender's work."""
    n, who = int(pr["number"]), pr["user"]
    now = hub.file(job["path"], "main")
    hub.send(f"contents/{job['path']}", dict(message=f"Place: {job['id']} (#{n})", branch="main", content=base64.b64encode(job["text"].encode()).decode(),
                                             author=dict(name=who["login"], email=f"{int(who['id'])}+{who['login']}@users.noreply.github.com"), **({"sha": now[1]} if now else {})), "PUT")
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
        return p if p["state"] == "open" and p["head"]["sha"] == tag["sha"] and p["base"]["ref"] == "main" and p["user"]["login"] == tag["by"] else None
    for t in have("turned.json") or []:
        if (p := fresh(t)) and (job := examine(hub, p, home)):  # read again here, not taken on trust
            if job["state"] != "draw":
                say(hub, t, job["state"], job["why"])
            elif t["why"] == [NEW]:
                say(hub, t, "person", [NEW])
    tag = have("pr.json")
    if tag and not (p := fresh(tag)):
        say(hub, tag, "change", [GONE], True)
    elif tag:
        job, drawn, verdict, was = examine(hub, p, home), have("drawn.json"), have("verdict.json"), have("job.json")
        same = job and job["state"] == "draw" and job["text"] == was["text"] and (drawn is None or drawn["ground"] == referee.ground(json.loads(job["text"])["at"], home))
        if same:  # if not, main has moved under it, and it is drawn again next time
            d = referee.decide(job, drawn, verdict)
            state = "ready" if d["state"] == "merge" else d["state"]
            if state == "ready" and alone:
                try:
                    land(hub, p, job, home)
                    came.append(job["id"])
                    state = "merged"
                except RuntimeError as e:
                    print(f"#{int(p['number'])} could not be let in: {e}")
            say(hub, tag, state, d["why"], True)
    try:
        for p in hub.open():
            try:
                if hub.verdict(p) in ("success", "pending") and approved(hub, p) and (job := examine(hub, p, home)) and job["state"] == "draw":
                    land(hub, p, job, home)
                    came.append(job["id"])
                    say(hub, dict(number=p["number"], sha=p["head"]["sha"], by=p["user"]["login"]), "merged", [])
            except RuntimeError as e:  # GitHub would not: the others are not to wait for it
                print(f"#{int(p['number'])} was approved and could not be let in: {e}")
    finally:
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
        got = pick(hub, a.dir, a.only, a.earth)
        tell_("draw", "yes" if got["job"] else "no")
        print(f"{len(got['turned'])} settled at once; " + (f"#{got['pr']['number']} is drawn next" if got["pr"] else "nothing to draw"))
    else:
        came = act(hub, a.dir, a.earth, os.environ.get("PLACES_AUTOMERGE", "").strip().lower() == "on")
        tell_("came", " ".join(came))
        print("let in: " + (", ".join(came) or "nothing"))


if __name__ == "__main__":
    main()
