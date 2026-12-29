extends CharacterBody3D
const Conditions = preload("res://Conditions.gd")
const EDGE = 254.0
const HEIGHT = 1.68
const RADIUS = .38

var camera := Camera3D.new()
var collider := CollisionShape3D.new()
var flying := false
var swimming := false
var weather: Conditions
var pad := -1
var look_touch := -1
var base := Vector2.ZERO
var stick := Vector2.ZERO
var blocked := ""
var with_actor := false
var driven := false
var running := false

func setup(climate: Conditions) -> void:
	weather = climate
	collision_layer = 4
	collision_mask = 3
	floor_max_angle = deg_to_rad(49.4)
	floor_snap_length = .52
	var body := CapsuleShape3D.new()
	body.radius = RADIUS
	body.height = 1.84
	collider.shape = body
	collider.position.y = .92
	add_child(collider)
	camera.near = .075
	camera.far = 1800.0
	camera.position.y = HEIGHT
	camera.fov = 62.0
	add_child(camera)
	camera.make_current()

func restart(data: Dictionary) -> void:
	flying = false
	swimming = false
	velocity = Vector3.ZERO
	driven = false
	running = false
	position = Vector3(data.start[0],maxf(data.start[1]+.08,weather.level-.47),data.start[2])
	rotation.y = -deg_to_rad(data.heading)
	camera.rotation.x = deg_to_rad(data.pitch)
	camera.position.y = HEIGHT
	blocked = ""
	clear_touch()

func horizontal() -> Vector2:
	return Vector2(position.x,position.z)

func turn(shift: Vector2) -> void:
	rotation.y = wrapf(rotation.y-shift.x,-PI,PI)
	camera.rotation.x = clampf(camera.rotation.x-shift.y,-1.42,1.42)

func clear_touch() -> void:
	pad = -1
	look_touch = -1
	stick = Vector2.ZERO

func input(event: InputEvent) -> void:
	if event is InputEventMouseMotion and Input.mouse_mode == Input.MOUSE_MODE_CAPTURED:
		turn(event.relative * .003)
	elif event is InputEventScreenTouch:
		if not event.pressed:
			if event.index == pad:
				pad = -1
				stick = Vector2.ZERO
			if event.index == look_touch:
				look_touch = -1
		elif event.position.x < get_viewport().get_visible_rect().size.x*.5 and pad < 0:
			pad = event.index
			base = event.position
		elif look_touch < 0:
			look_touch = event.index
	elif event is InputEventScreenDrag:
		if event.index == pad:
			stick = ((event.position-base)/92.).limit_length()
		elif event.index == look_touch:
			turn(event.relative*.006)

func ground_at(x: float, z: float) -> float:
	var ray := PhysicsRayQueryParameters3D.create(Vector3(x,430,z),Vector3(x,-150,z),1)
	var hit := get_world_3d().direct_space_state.intersect_ray(ray)
	return hit.position.y if hit else -INF

func change_flight() -> void:
	if flying:
		var surface := ground_at(position.x,position.z)
		if not is_finite(surface):
			blocked = "Move over the terrain before landing"
			return
		var landing := Vector3(position.x,maxf(weather.level-.47,surface+.08),position.z)
		var test := PhysicsShapeQueryParameters3D.new()
		test.shape = collider.shape
		test.transform = Transform3D(Basis.IDENTITY,landing+Vector3.UP*.92)
		test.collision_mask = 2
		if not get_world_3d().direct_space_state.intersect_shape(test,1).is_empty():
			blocked = "Move clear of the tree to land"
			return
		position = landing
	else:
		position.y = maxf(position.y,weather.level)+8.
	flying = not flying
	swimming = false
	blocked = ""
	velocity = Vector3.ZERO

func axis(positive: Key, negative: Key) -> float:
	return float(Input.is_physical_key_pressed(positive))-float(Input.is_physical_key_pressed(negative))

func travel(delta: float) -> void:
	turn(Vector2(axis(KEY_RIGHT,KEY_LEFT),axis(KEY_DOWN,KEY_UP))*delta*1.65)
	var movement := (stick+Vector2(axis(KEY_D,KEY_A),axis(KEY_S,KEY_W))).limit_length()
	var speed := (26.0 if flying else 3.6 if swimming else 6.0)
	driven = movement.length_squared() > .001
	running = Input.is_physical_key_pressed(KEY_SHIFT)
	if with_actor and not flying and not swimming:
		speed = 5.0 if running else 1.94
	elif running:
		speed *= 1.8
	var basis_source := camera.global_basis if flying else global_basis
	var step := basis_source*Vector3(movement.x,0,movement.y)*speed
	if movement.length_squared() > .001:
		blocked = ""
	if flying:
		step.y += axis(KEY_E,KEY_Q)*speed
		position += step*delta
		position.x = clampf(position.x,-EDGE,EDGE)
		position.z = clampf(position.z,-EDGE,EDGE)
		position.y = clampf(position.y,maxf(ground_at(position.x,position.z),weather.level)+1.,360.)
		camera.position.y = HEIGHT
		return
	var floor_y := ground_at(position.x,position.z)
	swimming = floor_y < weather.level-.88
	if swimming:
		var current: Vector2 = weather.state.current
		step += Vector3(current.x,0,-current.y)
		step.y = clampf((weather.level-.55-position.y)*7.0,-12.,12.)
	else:
		step.y = maxf(-28.0,velocity.y-23.0*delta)
	velocity = step
	move_and_slide()
	position.x = clampf(position.x,-EDGE,EDGE)
	position.z = clampf(position.z,-EDGE,EDGE)
	var desired := maxf(HEIGHT,weather.surface(position)+.34-position.y)
	camera.position.y = lerpf(camera.position.y,desired,minf(1.,delta*9.0))
