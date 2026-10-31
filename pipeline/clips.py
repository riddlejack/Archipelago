"""Short muted web clips for a room (CLI, not an enrich stage): python -m pipeline.clips [--force]

pipeline/config/clips.json lists source videos (paths under ~/Pictures/Lightroom Exports) with an optional
trim and crop. Each is transcoded once with ffmpeg to H.264 without an audio track (the site has no sound),
at most WIDTH pixels wide, 30 fps, faststart, plus a poster frame, into the room's media folder; a manifest
beside them (clips.json) records each clip's source file, its own recorded time and GPS as the file states
them (QuickTime creation date and ISO 6709 location; nothing typed), its size and duration. Re-running skips
clips whose output exists unless --force.
"""

import argparse
import json
import re
import subprocess
import sys
from pathlib import Path

from . import paths

CONFIG = paths.PIPELINE_DIR / "config" / "clips.json"
WIDTH = 960


def probe(path: Path) -> dict:
    out = subprocess.run(["ffprobe", "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def recorded(info: dict) -> dict:
    tags = info.get("format", {}).get("tags", {})
    out = {}
    cd = tags.get("com.apple.quicktime.creationdate")
    if cd:
        m = re.fullmatch(r"(\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2})([+-]\d{2})(\d{2})", cd)
        out["recorded_local"] = f"{m.group(1)}{m.group(2)}:{m.group(3)}" if m else cd
        out["recorded_source"] = "the clip's own QuickTime creation date"
    elif tags.get("creation_time"):
        out["recorded_utc"] = tags["creation_time"].replace(".000000Z", "Z")
        out["recorded_source"] = "the file's creation time (for a screen recording, when the recording was made)"
    loc = tags.get("com.apple.quicktime.location.ISO6709")
    if loc:
        m = re.match(r"([+-]\d+\.\d+)([+-]\d+\.\d+)", loc)
        if m:
            out["gps"] = {"lat": float(m.group(1)), "lon": float(m.group(2)), "source": "the clip's own ISO 6709 location"}
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(prog="python -m pipeline.clips", description=__doc__.splitlines()[0])
    ap.add_argument("--config", default=str(CONFIG))
    ap.add_argument("--force", action="store_true")
    a = ap.parse_args(argv)
    cfg = json.loads(Path(a.config).read_text(encoding="utf-8"))
    for room in cfg["rooms"]:
        out_dir = paths.REPO_ROOT / room["out"]
        out_dir.mkdir(parents=True, exist_ok=True)
        manifest = []
        for c in room["clips"]:
            src = paths.source_path(Path("/nonexistent"), c["source"])
            if not paths.is_export(c["source"]) or not src.is_file():
                print(f"error: {c['source']}: not a file under the Lightroom exports root", file=sys.stderr)
                return 1
            mp4, poster = out_dir / f"{c['id']}.mp4", out_dir / f"{c['id']}.poster.jpg"
            vf = []
            if c.get("crop"):
                vf.append(f"crop={c['crop']}")
            vf += [f"scale='min({WIDTH},iw)':-2", "fps=30", "format=yuv420p"]
            trim = (["-ss", str(c["start_s"])] if c.get("start_s") is not None else []) + \
                   (["-t", str(c["duration_s"])] if c.get("duration_s") is not None else [])
            if a.force or not mp4.is_file():
                subprocess.run(["ffmpeg", "-v", "error", "-y", *trim, "-i", str(src), "-an", "-sn", "-dn",
                                "-map_metadata", "-1", "-vf", ",".join(vf), "-c:v", "libx264", "-preset", "slow",
                                "-crf", str(c.get("crf", 27)), "-profile:v", "high", "-movflags", "+faststart",
                                str(mp4)], check=True)
                subprocess.run(["ffmpeg", "-v", "error", "-y", "-ss", "0.5", "-i", str(mp4), "-frames:v", "1",
                                "-q:v", "4", str(poster)], check=True)
            info, made = probe(src), probe(mp4)
            v = next(s for s in made["streams"] if s["codec_type"] == "video")
            manifest.append({"id": c["id"], "caption": c["caption"], "file": mp4.name, "poster": poster.name,
                             "width": v["width"], "height": v["height"], "duration_s": round(float(made["format"]["duration"]), 2),
                             "bytes": mp4.stat().st_size, "audio": False, "source": c["source"],
                             "trim": {k: c[k] for k in ("start_s", "duration_s") if c.get(k) is not None} or None,
                             "crop": c.get("crop"), **recorded(info)})
            print(f"clips: {c['id']}: {v['width']}x{v['height']}, {manifest[-1]['duration_s']} s, {manifest[-1]['bytes']} bytes")
        (out_dir / "clips.json").write_text(json.dumps({"$comment": "Written by pipeline/clips.py; do not edit by hand.",
                                                        "room": room["id"], "clips": manifest}, indent=2, ensure_ascii=False) + "\n",
                                            encoding="utf-8")
    return 0


if __name__ == "__main__":
    sys.exit(main())
