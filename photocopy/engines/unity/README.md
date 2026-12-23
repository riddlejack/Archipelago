# {title}, for Unity

Drag this whole folder into `Assets` of a project made with Unity Hub's **Universal 3D** template (2022.3 or later; Unity 6 is best). Unity then

1. adds its own glTF reader, `com.unity.cloud.gltfast`, by itself,
2. imports `place.glb`, which takes a few minutes the first time,
3. makes `Place.unity` beside it, with the hour's sun and sky, solid ground and walls, moving water and somebody to walk about.

Open `Place.unity` and press Play.

| | |
| --- | --- |
| W A S D, mouse | walk and look (click first, Esc lets the mouse go) |
| Shift, Space | run, jump |
| F, Q, E | fly, down, up |
| 1 to 9 | the spots the photos were taken from |
| C | lay the photo over the place |

If nothing happens, choose **Tools > Photocopy > Build the scene again**. That also makes the scene afresh after another export, so keep your own things in a scene of your own, or in prefabs.

`Place.cs`, `Walker.cs` and `Ripples.cs` run in the game; `Editor/Builder.cs` only makes the scene. The pictures inside place.glb are kept uncompressed on the graphics card, so export with a lower `--detail` for a phone.

**Not yet tried in Unity itself.** The scripts were compiled against Unity's own libraries, and the place itself was opened in Blender and Godot. If something is off, please open an issue.

{credits}
