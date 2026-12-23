extends CharacterBody3D
## Somebody on foot, who can also fly.

const WALK := 1.6
const RUN := 6.0
const TALL := 1.65

@onready var eye: Camera3D = $Eye
var flying := false
var turn := Vector2.ZERO


func stand(at: Vector3, yaw: float, pitch: float, roll: float) -> void:
	# a photo taken from the air or from a window begins in flight, anything else on its feet
	position = at - Vector3(0, TALL, 0)
	velocity = Vector3.ZERO
	turn = Vector2(yaw, pitch)
	rotation = Vector3(0, yaw, 0)
	eye.position = Vector3(0, TALL, 0)
	eye.rotation = Vector3(pitch, 0, roll)
	flying = true


func _unhandled_input(e: InputEvent) -> void:
	if e is InputEventMouseButton and e.pressed:
		Input.mouse_mode = Input.MOUSE_MODE_CAPTURED
	elif e is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		turn.x -= e.relative.x * .0022
		turn.y = clampf(turn.y - e.relative.y * .0022, -1.5, 1.5)
		rotation.y = turn.x
		eye.rotation = Vector3(turn.y, 0, 0)
	elif e is InputEventKey and e.pressed and not e.echo:
		if e.keycode == KEY_ESCAPE:
			Input.mouse_mode = Input.MOUSE_MODE_VISIBLE
		elif e.keycode == KEY_F:
			flying = not flying


func _physics_process(dt: float) -> void:
	var go := Vector3(axis(KEY_D, KEY_A, &"ui_right", &"ui_left"), 0, axis(KEY_S, KEY_W, &"ui_down", &"ui_up"))
	if go and flying and not Input.is_key_pressed(KEY_F) and eye.projection == Camera3D.PROJECTION_FRUSTUM:
		var high := eye.size
		eye.projection = Camera3D.PROJECTION_PERSPECTIVE # the photo's own lens is only for the photo's own spot
		eye.fov = rad_to_deg(2 * atan(high / 2 / eye.near))
	var fast := RUN if Input.is_key_pressed(KEY_SHIFT) else WALK
	if go and flying and near_ground():
		flying = false
	if flying:
		var up := axis(KEY_E, KEY_Q, &"ui_page_up", &"ui_page_down")
		velocity = (eye.global_basis * go.normalized() + Vector3.UP * up) * fast * 6
	else:
		var way := basis * go.normalized() * fast
		velocity.x = move_toward(velocity.x, way.x, 20 * dt)
		velocity.z = move_toward(velocity.z, way.z, 20 * dt)
		velocity.y -= 9.81 * dt
		if is_on_floor() and Input.is_key_pressed(KEY_SPACE):
			velocity.y = 3.6
	floor_snap_length = .4
	move_and_slide()


func near_ground() -> bool:
	var q := PhysicsRayQueryParameters3D.create(position + Vector3.UP * .5, position + Vector3.DOWN * 1.5, 0xFFFFFFFF, [get_rid()])
	return not get_world_3d().direct_space_state.intersect_ray(q).is_empty()


func axis(a: Key, b: Key, c: StringName, d: StringName) -> float:
	return float(Input.is_key_pressed(a) or Input.is_action_pressed(c)) - float(Input.is_key_pressed(b) or Input.is_action_pressed(d))
