"""Nobody's forearm lies beside its elbow, whatever two poses they are between (tests/arms.mjs)."""
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).parents[1]


@pytest.mark.skipif(not (ROOT / "viewer" / "node_modules").exists(), reason="needs npm ci in viewer/")
def test_arms_stay_in_one_piece():
    r = subprocess.run(["node", ROOT / "tests" / "arms.mjs"], capture_output=True, text=True, timeout=60)
    assert not r.returncode, r.stdout + r.stderr
