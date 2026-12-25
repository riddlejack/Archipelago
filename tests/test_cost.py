"""The comparison of what a place costs (tools/cost): that every token is counted once, and that the judges' spots are whole."""

import importlib.util
import json
from pathlib import Path

HERE = Path(__file__).resolve().parents[1] / "tools" / "cost"
spec = importlib.util.spec_from_file_location("count", HERE / "count.py")
count = importlib.util.module_from_spec(spec)
spec.loader.exec_module(count)


def _said(ident, at, out, read=0, write=0):
    return json.dumps(dict(type="assistant", timestamp=f"2026-12-25T10:{at}Z", message=dict(id=ident, model="claude-opus-5-6", usage=dict(input_tokens=10, output_tokens=out, cache_read_input_tokens=read, cache_creation_input_tokens=write, cache_creation=dict(ephemeral_5m_input_tokens=write, ephemeral_1h_input_tokens=0)))))


def test_every_answer_is_counted_once_and_a_silence_is_told():
    lines = [_said("a", "00:00", 5, write=40_000), _said("a", "00:03", 900, write=40_000), "not a record", json.dumps(dict(type="user")), _said("b", "00:30", 100, read=40_000, write=2_000), _said("c", "09:30", 100, read=0, write=45_000)]
    got = count.total(count.requests(lines))
    assert got["requests"] == 3 and got["output"] == 1100 and got["read"] == 40_000 and got["write"] == 87_000 and got["input"] == 30
    assert got["cold"] == 45_000 and got["seconds"] == 570 and got["tokens"] == 87_000 + 40_000 + 1100 + 30
    assert abs(got["dollars"] - (87_000 * 5 + 40_000 * .2 + 1100 * 20 + 30 * 4) / 1e6) < .006


def test_the_judges_spots_are_whole():
    towns = {k: v for k, v in json.loads((HERE / "spots.json").read_text(encoding="utf-8")).items() if k != "what"}
    assert towns
    for town in towns.values():
        assert len(town["spots"]) == 6 and "T" in town["when"]
        for s in town["spots"]:
            assert abs(s["lat"] - town["at"][0]) < .01 and abs(s["lon"] - town["at"][1]) < .01 and 0 <= s["bearing"] < 360 and s["up"] > 0 and 20 < s["fov"] < 90
