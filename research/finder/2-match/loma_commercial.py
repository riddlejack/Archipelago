"""Run compare_matchers.py with LoMa weights trained only on commercially licensed data.

  python3 loma_commercial.py --weights URL_OR_FILE --arch LoMaB --pairs pairs.tar --out matchesC

Weights: the release page named in LoMa's README under "September 26" (davnords/storage, tag "loma").
--arch is the LoMa size those weights belong to: LoMaB, LoMaB128, LoMaL or LoMaG. A wrong size stops with an error.
It prints whether the file also replaces the point detector and the descriptor, because the default detector
is a separate download with its own training data. Everything else is identical to compare_matchers.py --models loma.
"""
import argparse, pathlib, runpy, subprocess, sys

parser = argparse.ArgumentParser(formatter_class=argparse.RawDescriptionHelpFormatter, description=__doc__)
parser.add_argument("--weights", required=True)
parser.add_argument("--arch", default="LoMaB", choices=["LoMaB", "LoMaB128", "LoMaL", "LoMaG"])
parser.add_argument("--pairs", required=True)
parser.add_argument("--out", required=True)
args = parser.parse_args()

try:
    import vismatch
except ImportError:
    subprocess.run([sys.executable, "-m", "pip", "install", "-q", "vismatch==1.6.0"], check=True)
    import vismatch
import torch
import vismatch.im_models.loma as wrapper

state = (torch.load(args.weights, map_location="cpu") if pathlib.Path(args.weights).exists()
         else torch.hub.load_state_dict_from_url(args.weights, map_location="cpu", file_name="commercial_" + args.weights.split("/")[-1]))
state = state.get("model", state) if isinstance(state, dict) else state
for part in ("_detector", "_descriptor", "transformers"):
    print(part, "is in the file:", any(k.replace("module.", "").startswith(part) for k in state), flush=True)

Original = wrapper.LoMa


class Commercial(Original):
    """LoMa of the chosen size with the commercial weights in place of the default ones."""

    def __init__(self, cfg=None):
        super().__init__(getattr(wrapper, args.arch)())
        missing, unexpected = self.load_state_dict({k.replace("module.", ""): v for k, v in state.items()}, strict=False)
        print("missing:", sorted({m.split(".")[0] for m in missing}), "unexpected:", unexpected[:5], flush=True)
        if unexpected or any(m.startswith(("transformers", "log_assignment", "posenc")) for m in missing):
            raise SystemExit("These weights don't fit this size.")


wrapper.LoMa = Commercial
sys.argv = ["compare_matchers.py", "--pairs", args.pairs, "--out", args.out, "--models", "loma"]
runpy.run_path(str(pathlib.Path(__file__).with_name("compare_matchers.py")), run_name="__main__")
