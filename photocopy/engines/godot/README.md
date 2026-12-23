# {title}, for Godot

Open this folder in Godot 4.3 or later (Import > project.godot) and press F5. The first opening takes a few minutes, while Godot reads place.glb.

| | |
| --- | --- |
| W A S D, mouse | walk and look (click first, Esc lets the mouse go) |
| Shift, Space | run, jump |
| F, Q, E | fly, down, up |
| 1 to 9 | the spots the photos were taken from |
| C | lay the photo over the place |

`place.gd` lights the place and makes it solid, `walker.gd` is whoever walks in it, `place.json` holds the numbers. Your own things go into `place.tscn`. If you export the place again, only place.glb, place.json, sky.hdr and the photos change.

{credits}
