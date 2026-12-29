extends Node3D

# The explorer remains the collision body. This node follows it, so
# changing a camera or skipping a movie cannot advance a route stop.
const Explorer = preload("res://Explorer.gd")
const ANGLES = ["Follow","Portrait","First person"]
var explorer: Explorer
var camera := Camera3D.new()
var model: Node3D
var animation: AnimationPlayer
var outfit: Dictionary
var angle := 0
var performing := false
var phase := 0.0
var distance := 0.0
var heading := 0.0
var active := ""
var arms: Array[Node3D] = []
var thighs: Array[Node3D] = []
const RouteHud = preload("res://RouteHud.gd")
var hud: RouteHud
var view_button: Button
var act_button: Button

func setup(body: Explorer,recipe: Dictionary) -> void:
	explorer = body
	explorer.with_actor = true
	outfit = recipe
	model = load("res://Player.glb").instantiate()
	add_child(model)
	animation = model.find_children("*","AnimationPlayer",true,false)[0]
	for side in ["_L","_R"]:
		arms.append(model.find_child("UpperArm"+side,true,false))
		thighs.append(model.find_child("Thigh"+side,true,false))
	camera.far = 1800.0
	camera.near = .075
	camera.fov = 48.
	add_child(camera)
	reset()

func reset() -> void:
	angle = 0
	performing = false
	distance = 0
	active = ""
	heading = explorer.rotation.y+PI
	pose(0.,Vector3.ZERO)
	frame(false)

func controls(visible_now: bool) -> void:
	model.visible = visible_now and angle != 2
	hud.set_action(view_button,ANGLES[angle]+" · C")
	act_button.disabled = angle == 2 or explorer.flying or explorer.swimming
	hud.set_action(act_button,"Stop · X" if performing else "Perform · X")

func lens() -> Camera3D:
	return explorer.camera if angle == 2 else camera

func cycle_view() -> void:
	angle = (angle+1)%3
	if angle == 2:
		performing = false
	frame(false)
	lens().make_current()
	controls(true)

func perform() -> void:
	if angle == 2 or explorer.flying or explorer.swimming:
		return
	performing = not performing
	active = ""
	controls(true)

func advance(delta: float,before: Vector3) -> void:
	var offset := explorer.position-before
	offset.y = 0
	if explorer.driven or explorer.swimming or explorer.flying:
		performing = false
	if explorer.driven and offset.length_squared() > .000001:
		heading = lerp_angle(heading,atan2(offset.x,offset.z),minf(1.,delta*15.))
	pose(delta,offset)
	frame(true)
	controls(true)

func pose(delta: float,offset: Vector3) -> void:
	var afloat := explorer.flying or explorer.swimming
	var gait := "run" if explorer.running else "walk"
	var stepping := not afloat and explorer.driven and offset.length_squared() > .000001
	var clip: String = outfit.motion if performing else gait if stepping else "still"
	if active != clip:
		animation.play(clip)
		animation.pause()
		active = clip
		distance = 0
		phase = 0
	distance += offset.length()
	phase += delta
	var duration := animation.get_animation(clip).length
	var seconds := fmod(phase,duration)
	if stepping:
		seconds = fmod(distance/float(outfit[clip]),1.)*duration
	animation.seek(seconds,true)
	model.position = explorer.position
	model.rotation = Vector3(0,heading,0)
	if afloat:
		var swim := explorer.swimming
		var tilt := 1.03 if swim else .94
		var joint_height := float(outfit.hip)
		var altitude := explorer.weather.surface(explorer.position)-.125 if swim else explorer.position.y+1.18
		model.rotation.x = tilt
		model.position.y = altitude-cos(tilt)*joint_height
		model.position -= Vector3(sin(heading),0,cos(heading))*joint_height*sin(tilt)
		for i in 2:
			var side := 1.0 if i == 0 else -1.0
			var swing := side*sin(phase*(5.3 if swim else 2.5))
			if arms[i]:
				arms[i].rotation = Vector3(-.68+1.26*swing if swim else -.25,0,side*(.86 if swim else 1.48))
			if thighs[i]:
				thighs[i].rotation.x = swing*(.25 if swim else .09)

func frame(collide: bool) -> void:
	var front := angle == 1
	var reach := 3.28 if front else 4.46
	var centre := explorer.position+Vector3.UP*1.04
	if explorer.swimming:
		centre.y = explorer.weather.surface(explorer.position)+.16
	var boom := explorer.global_basis.z*reach*(-1.0 if front else 1.0)
	var slope := tan(clampf(.24-explorer.camera.rotation.x,-.3,1.))
	if collide:
		for i in range(1,13):
			var p := centre+boom*(float(i)/12.)
			var floor_y := maxf(explorer.ground_at(p.x,p.z),explorer.weather.level)
			var d := reach*float(i)/12.
			slope = maxf(slope,(floor_y+minf(.42,.17*d)-centre.y)/d)
	var position_out := centre+boom+Vector3.UP*reach*slope
	if collide:
		var ray := PhysicsRayQueryParameters3D.create(centre,position_out,2)
		var hit := get_world_3d().direct_space_state.intersect_ray(ray)
		if hit:
			var gap := centre.distance_to(hit.position)
			position_out = centre+centre.direction_to(position_out)*maxf(.87,gap-.32)
	camera.position = position_out
	camera.look_at(centre)
	camera.fov = clampf(rad_to_deg(2.*atan(1.65/centre.distance_to(position_out))),48.,105.)
