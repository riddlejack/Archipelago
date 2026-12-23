# {title}, for Unreal

1. In a project made with Unreal Engine 5.4 or later, turn on **Edit > Plugins > Python Editor Script Plugin** and restart.
2. Choose **File > Execute Python Script...** and pick `open_in_unreal.py` from this folder.

It imports `place.glb` with Unreal's own glTF reader, which takes some minutes, and makes a level under `/Game/Photocopy`. In it are the ground and walls, solid to walk on; Unreal's own sky, air and clouds, with the sun where it stood at that hour; and a cinema camera at each spot a photo was taken from, with that photo's lens. For films, add a camera to a Level Sequence. Turn the light called Sun and the time of day changes.

**Not yet tried in Unreal itself.** The names it uses were checked against the engine's published Python interface, and the place itself was opened in Blender and Godot. If something is off, please open an issue.

{credits}
