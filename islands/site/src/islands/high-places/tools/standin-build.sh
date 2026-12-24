#!/usr/bin/env bash
# STAND-IN: bundles the island's lab script with the stand-in stage into a folder that a static server can serve,
# so the cuts can be looked at before the engine and its lab page exist. Deleted with _stage-standin.ts.
#   site/src/islands/high-places/tools/standin-build.sh <out dir>
set -euo pipefail
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
site="$(cd "$here/../../../.." && pwd)"
out="${1:?out dir}"
mkdir -p "$out"
(cd "$site" && node_modules/.bin/esbuild src/islands/high-places/lab.ts --bundle --format=esm --target=es2022 \
  --outfile="$out/lab.js" --log-level=warning)
ln -sfn "$site/public/_islands" "$out/_islands"
cat > "$out/index.html" <<'HTML'
<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>High places island (stand-in stage)</title>
<style>
  html, body { margin: 0; height: 100%; background: #05070a; overflow: hidden; }
  canvas { position: fixed; inset: 0; width: 100vw; height: 100vh; display: block; }
  p { position: fixed; left: 32px; bottom: 28px; margin: 0; color: #c9cdc8; font: 15px/1.4 ui-sans-serif, system-ui, sans-serif; letter-spacing: 0.01em; }
</style>
<canvas data-island-canvas></canvas>
<p data-island-minute></p>
<script type="module" src="./lab.js"></script>
</html>
HTML
echo "built $out"
