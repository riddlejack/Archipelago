# For agents

- To make a world for somebody, follow [skills/photocopy/SKILL.md](skills/photocopy/SKILL.md).
- To change the tool, read [docs/photocopy/ARCHITECTURE.md](docs/photocopy/ARCHITECTURE.md) first. `photocopy/` is the builder and solver (Python), `viewer/` is the page (TypeScript, three.js), and `photocopy/web/` is the built page, checked in so that opening a world needs no Node. Rebuild it with `cd viewer && npm ci && npm run build` whenever you touch `viewer/src`.
- Tests: `python -m pytest tests -q -n auto --dist loadfile` (side by side, a third of the time), and `cd viewer && npm run check`.
- After any change to a material: `VIEWER=http://localhost:5199 node tests/shaders.mjs worlds/somewhere` (with `PHOTOCOPY_FS=1 npx vite --port 5199` running in `viewer/`). It has Chrome make every shader the world asks for, as a real graphics card would, in under a minute and a half. WebGL pictures do not show what WebGPU refuses. One pass may read 16 pictures at most.
- `islands/` holds six worlds made by hand before the tool existed. It has its own README and shares no code with the rest.
- Never commit anybody's photos, worlds or exact locations. `/worlds/` and `/photos/` are ignored for that reason.
- Anything a world makes up must say so in its receipt (`World.note(..., how="invented")`).
