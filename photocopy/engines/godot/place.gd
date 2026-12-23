extends Node3D
## Lights the place as it was at that hour, and makes its ground, walls and rocks solid. The numbers come from place.json.
##
## From a command line: godot --path FOLDER -- --still picture.png   draws the first photo's view and leaves;
##                      godot --path FOLDER -- --walk 5             walks ahead for so many seconds and says where that led.

const SOLID := ["Ground, at the camera", "Ground, round the camera", "Ground, near", "Ground, middle", "Buildings", "Pavement", "Rock faces", "Rocks", "Street", "Bridges", "Posts and rails"]

@onready var walker: CharacterBody3D = $Walker
@onready var eye: Camera3D = $Walker/Eye

var facts: Dictionary
var stop := 0


func _ready() -> void:
	facts = JSON.parse_string(FileAccess.get_file_as_string("res://place.json"))
	get_window().title = facts.title
	light()
	dress($World)
	eye.make_current() # the place's file brings cameras of its own, and one of those would be looked through
	go(0)
	$Screen/Help.text = "WASD to walk, Shift to run, Space to jump, F to fly, mouse to look, Esc to let the mouse go" + ("\n1 to %d: where the photos were taken    C: lay the photo over it" % facts.stands.size() if facts.photos else "")
	get_tree().create_timer(9).timeout.connect($Screen/Help.hide)
	var said := OS.get_cmdline_user_args()
	if "--still" in said:
		$Screen/Help.hide()
		await wait(40)
		get_viewport().get_texture().get_image().save_png(said[said.find("--still") + 1])
		get_tree().quit()
	elif "--walk" in said:
		await wait(5)
		var from := get_viewport().get_camera_3d().global_position
		Input.action_press("ui_up")
		await get_tree().create_timer(float(said[said.find("--walk") + 1])).timeout
		print("walked ", snappedf(from.distance_to(get_viewport().get_camera_3d().global_position), .1), " m, on the ground: ", walker.is_on_floor())
		get_tree().quit()


func wait(frames: int) -> void:
	for i in frames:
		await get_tree().process_frame


func light() -> void:
	var sun: DirectionalLight3D = $Sun
	var e := Environment.new()
	var L = facts.get("light")
	e.tonemap_mode = Environment.TONE_MAPPER_FILMIC
	e.background_mode = Environment.BG_SKY
	e.sky = Sky.new()
	e.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	e.reflected_light_source = Environment.REFLECTION_SOURCE_SKY
	e.ssao_enabled = true
	e.ssao_radius = 1.5
	if L:
		var p := PanoramaSkyMaterial.new()
		p.panorama = load("res://sky.hdr")
		e.sky.sky_material = p
		e.sky_rotation = Vector3(0, PI, 0) # its middle is north
		var way := Vector3(L.way[0], L.way[1], L.way[2])
		var power: float = max(L.sun[0], L.sun[1], L.sun[2], 1e-6)
		sun.look_at_from_position(way * 100, Vector3.ZERO, Vector3.UP if absf(way.y) < .99 else Vector3.RIGHT)
		sun.light_color = Color(L.sun[0] / power, L.sun[1] / power, L.sun[2] / power).linear_to_srgb()
		sun.light_energy = power / PI # Godot leaves out the pi that a dull surface divides by
		develop(e, L.exposure)
		if L.has("air"):
			e.fog_enabled = true
			e.fog_density = L.air + L.haze
			e.fog_aerial_perspective = 1.0
			e.fog_sky_affect = 0.0
			e.fog_light_energy = 0.0
	$Air.environment = e


## The viewer's own film: light and colour go in step, and only near white does it bend.
func develop(e: Environment, exposure: Array) -> void:
	const MOST := 6.0
	const KNEE := .6
	e.tonemap_mode = Environment.TONE_MAPPER_LINEAR
	e.tonemap_exposure = exposure[1] / MOST
	var strip := Image.create_empty(2048, 1, false, Image.FORMAT_RGBF)
	for i in 2048:
		var c := Color()
		for k in 3: # the white balance is in it too
			var x: float = Color(i / 2047.0, 0, 0).srgb_to_linear().r * MOST * exposure[k] / exposure[1]
			var p := 25 * x * x if x < .02 else x - .01 # the viewer takes a veil of .02 off the brightest colour and hardly any off the others
			var y := p if p < KNEE else 1 - (1 - KNEE) ** 2 / (p + 1 - 2 * KNEE)
			c[k] = Color(y, 0, 0).linear_to_srgb().r
		strip.set_pixel(i, 0, c)
	e.adjustment_enabled = true
	e.adjustment_saturation = 1.1
	e.adjustment_color_correction = ImageTexture.create_from_image(strip)


func dress(n: Node) -> void:
	if n is Light3D:
		n.visible = false # the sun above stands in for the file's own
	if n is MeshInstance3D:
		var m: Mesh = n.mesh
		for i in m.get_surface_count():
			var s := m.surface_get_material(i) as StandardMaterial3D
			if s == null:
				continue
			if s.emission_enabled and facts.has("light"):
				s.emission_energy_multiplier = 1.0 / facts.light.exposure[1]
			if s.resource_name.begins_with("Leaves") and s.resource_name != "Leaves of grass" or s.resource_name.begins_with("Trees far"):
				s.backlight_enabled = true
				s.backlight = Color(.35, .4, .2)
			if s.resource_name.begins_with("Leaves") or s.resource_name.begins_with("Trees far") or s.resource_name.begins_with("Ground"):
				s.metallic_specular = .12 # living and loose ground is matt; held low, a plain surface would wear the sky
			if s.resource_name == "Leaves of grass":
				s.albedo_color = Color(.62, .62, .62).linear_to_srgb() # blades stand in each other's shade, too fine for the sun's shadows here
			if s.resource_name.begins_with("Rock ") and facts.has("rock"): # the stone itself, for whoever stands close
				var r := ShaderMaterial.new()
				r.shader = load("res://rock.gdshader")
				r.set_shader_parameter("colour", s.albedo_texture)
				r.set_shader_parameter("relief", s.normal_texture)
				r.set_shader_parameter("dull", s.roughness_texture)
				var metres := Vector2.ONE
				var most := Vector2.ZERO
				for k in mini(facts.rock.size(), 2):
					metres[k] = facts.rock[k].metres
					most[k] = facts.rock[k].most
					r.set_shader_parameter("share_%d" % (k + 1), load("res://rock-share-%d.jpg" % (k + 1)))
					r.set_shader_parameter("relief_%d" % (k + 1), load("res://rock-relief-%d.jpg" % (k + 1)))
				r.set_shader_parameter("metres", metres)
				r.set_shader_parameter("most", most)
				n.set_surface_override_material(i, r)
			if s.resource_name.begins_with("Water"):
				var w: ShaderMaterial = load("res://water.tres").duplicate()
				w.set_shader_parameter("deep", s.albedo_color)
				w.set_shader_parameter("pictured", s.albedo_texture != null)
				w.set_shader_parameter("colour", s.albedo_texture)
				w.set_shader_parameter("shine", s.roughness_texture)
				n.set_surface_override_material(i, w)
		if n.name.begins_with("Trees far") or n.name.begins_with("Ground, horizon") or n.name.begins_with("Ground, far") or n.name.begins_with("Water"):
			n.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
		for s in SOLID:
			if String(n.name).begins_with(s.replace(",", "")) or String(n.name).begins_with(s):
				var shape := m.create_trimesh_shape()
				shape.backface_collision = true
				var body := StaticBody3D.new()
				var hull := CollisionShape3D.new()
				hull.shape = shape
				body.add_child(hull)
				n.add_child(body)
				break
	for c in n.get_children():
		if not c is StaticBody3D:
			dress(c)


## Stand where a photo was taken, or where the place looks best, and look the same way.
func go(i: int) -> void:
	stop = i
	var s: Dictionary = facts.stands[i]
	var at := Vector3(s.at[0], s.at[1], s.at[2])
	walker.stand(at, deg_to_rad(-s.yaw), deg_to_rad(s.pitch), deg_to_rad(-s.roll))
	eye.projection = Camera3D.PROJECTION_PERSPECTIVE
	eye.fov = s.vfov
	if s.shift[0] or s.shift[1]: # a cropped photo's lens looks through a point off its middle
		var high: float = 2 * eye.near * tan(deg_to_rad(s.vfov) / 2)
		eye.set_frustum(high, Vector2(-s.shift[0] * high * s.width / s.height, s.shift[1] * high), eye.near, eye.far)
	if s.has("photo"):
		$Screen/Photo.texture = load("res://" + s.photo)
	else:
		$Screen/Photo.visible = false


func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventKey and e.pressed and not e.echo:
		if e.keycode >= KEY_1 and e.keycode < KEY_1 + mini(9, facts.stands.size()):
			go(e.keycode - KEY_1)
		elif e.keycode == KEY_C and facts.stands[stop].has("photo"):
			if not $Screen/Photo.visible:
				go(stop)
			$Screen/Photo.visible = not $Screen/Photo.visible
			$Screen/Photo.modulate.a = .6
