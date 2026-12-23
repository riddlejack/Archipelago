"""Builds a Photocopy place in Unreal: the ground, houses and trees out of place.glb, the sun where it stood at that hour, air and
clouds, solid ground, and a cinema camera at every spot a photo was taken from.

In the editor: Edit > Plugins > "Python Editor Script Plugin" must be on, then File > Execute Python Script... and pick this file.
It makes a level of its own under /Game/Photocopy and leaves everything else in the project alone.
"""

import json
import os

import unreal

HERE = os.path.dirname(os.path.abspath(__file__))
SOLID = ("ground", "buildings", "pavement", "rock_faces", "rock faces", "great_wall", "great wall", "street", "rocks", "bridges", "posts")


def point(p, scale=100.0):
    """The file has metres with x east, y up and z south; Unreal has centimetres with x east, y south and z up."""
    return unreal.Vector(p[0] * scale, p[2] * scale, p[1] * scale)


def turned(ahead, above):
    return unreal.MathLibrary.make_rot_from_xz(point(ahead, 1), point(above, 1))


def main():
    with open(os.path.join(HERE, "place.json"), encoding="utf-8") as f:
        facts = json.load(f)
    name = "".join(c if c.isascii() and c.isalnum() else "_" for c in facts["title"]).strip("_") or "Place"
    home = f"/Game/Photocopy/{name}"
    levels = unreal.get_editor_subsystem(unreal.LevelEditorSubsystem)
    actors = unreal.get_editor_subsystem(unreal.EditorActorSubsystem)
    if unreal.EditorAssetLibrary.does_asset_exist(f"{home}/{name}"):
        levels.load_level(f"{home}/{name}")
        actors.destroy_actors([a for a in actors.get_all_level_actors() if "Photocopy" in [str(t) for t in a.tags]])
    else:
        levels.new_level(f"{home}/{name}")

    def put(kind, label, at=(0, 0, 0), look=None):
        a = actors.spawn_actor_from_class(kind, point(at), look or unreal.Rotator())
        a.set_actor_label(label)
        a.tags = [*a.tags, "Photocopy"]
        return a

    # the place itself
    before = {a.get_name() for a in actors.get_all_level_actors()}
    manager = unreal.InterchangeManager.get_interchange_manager_scripted()
    source = unreal.InterchangeManager.create_source_data(os.path.join(HERE, "place.glb"))
    how = unreal.ImportAssetParameters()
    how.is_automated = True
    how.replace_existing = True
    if not manager.import_scene(f"{home}/Parts", source, how):
        unreal.log_error("Photocopy: Unreal could not read place.glb")
        return
    meshes = unreal.get_editor_subsystem(unreal.StaticMeshEditorSubsystem)
    done = set()
    for a in actors.get_all_level_actors():
        if a.get_name() in before:
            continue
        a.tags = [*a.tags, "Photocopy"]
        if isinstance(a, (unreal.Light, unreal.CameraActor)):
            actors.destroy_actor(a)  # better ones follow
            continue
        for c in a.get_components_by_class(unreal.StaticMeshComponent):
            m = c.static_mesh
            if not m or m.get_name() in done:
                continue
            done.add(m.get_name())
            said = f"{a.get_actor_label()} {m.get_name()}".lower()
            if any(s in said for s in SOLID):
                m.get_editor_property("body_setup").set_editor_property("collision_trace_flag", unreal.CollisionTraceFlag.CTF_USE_COMPLEX_AS_SIMPLE)
                unreal.EditorAssetLibrary.save_loaded_asset(m)
            if any(s in said for s in ("buildings", "rock faces", "rock_faces", "great wall", "great_wall")):
                n = meshes.get_nanite_settings(m)
                n.enabled = True
                meshes.set_nanite_settings(m, n)

    # the hour's light, in Unreal's own sky, so that the time of day can be turned
    way = facts.get("light", {}).get("way")
    if way is None:
        import math
        alt, az = (math.radians(facts["sun"][k]) for k in ("alt", "az"))
        way = [math.sin(az) * math.cos(alt), math.sin(alt), -math.cos(az) * math.cos(alt)]
    sun = put(unreal.DirectionalLight, "Sun", (0, 100, 0), unreal.MathLibrary.make_rot_from_x(point([-v for v in way], 1)))
    s = sun.light_component
    s.set_mobility(unreal.ComponentMobility.MOVABLE)
    s.set_editor_property("atmosphere_sun_light", True)
    s.set_editor_property("dynamic_shadow_distance_movable_light", 60000.0)
    put(unreal.SkyAtmosphere, "Air")
    sky = put(unreal.SkyLight, "Sky")
    sky.light_component.set_mobility(unreal.ComponentMobility.MOVABLE)
    sky.light_component.set_editor_property("real_time_capture", True)
    put(unreal.VolumetricCloud, "Clouds")
    put(unreal.ExponentialHeightFog, "Haze").component.set_fog_density(0.004)

    # a camera for every photo, with its own lens
    for i, q in enumerate(facts["stands"]):
        c = put(unreal.CineCameraActor, q["name"], q["at"], turned(q["ahead"], q["above"]))
        lens = c.get_cine_camera_component()
        high, wide = 24.0, 24.0 * q["width"] / q["height"]
        back = lens.filmback
        back.sensor_width, back.sensor_height = wide, high
        back.sensor_horizontal_offset, back.sensor_vertical_offset = -q["shift"][0] * wide, q["shift"][1] * high
        lens.set_editor_property("filmback", back)
        lens.set_field_of_view(2 * unreal.MathLibrary.deg_atan(unreal.MathLibrary.deg_tan(q["vfov"] / 2) * wide / high))
        focus = lens.focus_settings
        focus.focus_method = unreal.CameraFocusMethod.DISABLE
        lens.set_editor_property("focus_settings", focus)
        if i == 0:
            flat = [q["ahead"][0], 0, q["ahead"][2]]
            put(unreal.PlayerStart, "Start", [q["at"][0], q["at"][1] - 0.7, q["at"][2]], turned(flat, [0, 1, 0]))
            unreal.get_editor_subsystem(unreal.UnrealEditorSubsystem).set_level_viewport_camera_info(point(q["at"]), turned(q["ahead"], q["above"]))
    levels.save_all_dirty_levels()
    unreal.EditorAssetLibrary.save_directory(home)
    unreal.log(f"Photocopy: {facts['title']} is ready in {home}")


main()
