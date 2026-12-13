extends Node3D

var fleet: Array[MultiMesh] = []
var routes: Array[Dictionary] = []
var per_route := 0
var vehicle_scale := 1.0
var resident: Callable

func setup(plan: Dictionary, content: Node, visible_at: Callable) -> bool:
	if not content:
		return false
	var meshes := {}
	for model in content.find_children("*", "MeshInstance3D", true, false):
		meshes[str(model.name)] = model.mesh
	content.free()
	per_route = int(plan.perRoute)
	vehicle_scale = float(plan.scale)
	resident = visible_at
	if int(plan.schema) != 1 or per_route not in [2, 6] or plan.routes.is_empty() or plan.routes.size() > 24:
		return false
	for route in plan.routes:
		if route.points.size() < 8 or route.points.size() % 4 != 0 or route.points.size() > 1280:
			return false
		var track := PackedFloat64Array(route.points)
		if track[0] != 0.0:
			return false
		for i in range(4, track.size(), 4):
			if track[i] <= track[i - 4]:
				return false
		routes.append({"points": track, "phase": float(route.phase)})
	for label in ["Taxi", "Van", "Coupe"]:
		if not meshes.get(label):
			return false
		var instances := MultiMesh.new()
		instances.transform_format = MultiMesh.TRANSFORM_3D
		instances.mesh = meshes[label]
		instances.instance_count = ceili(float(per_route * routes.size()) / 3.0)
		instances.visible_instance_count = 0
		var batch := MultiMeshInstance3D.new()
		batch.name = label
		batch.multimesh = instances
		add_child(batch)
		fleet.append(instances)
	return true

func move_cars(keys: Array, seconds: float) -> void:
	var clock := traffic_clock(keys, seconds)
	var visible_counts := [0, 0, 0]
	var index := 0
	for route in routes:
		var points: PackedFloat64Array = route.points
		var period := points[-4]
		for i in range(per_route):
			var kind := index % 3
			index += 1
			var t := clock + (float(route.phase) + float(i) / per_route) * period
			var center := route_point(points, t)
			if not resident.call(Vector2(center.x, center.z)):
				continue
			var direction := route_point(points, t + 0.1) - route_point(points, t - 0.1)
			var facing := Basis.looking_at(direction, Vector3.UP, true).scaled(Vector3.ONE * vehicle_scale)
			fleet[kind].set_instance_transform(visible_counts[kind], Transform3D(facing, center))
			visible_counts[kind] += 1
	for kind in range(3):
		fleet[kind].visible_instance_count = visible_counts[kind]

func traffic_clock(keys: Array, seconds: float) -> float:
	var elapsed := 0.0
	for i in range(1, keys.size()):
		var a: Dictionary = keys[i - 1]
		var b: Dictionary = keys[i]
		var dt := minf(seconds, b.at) - float(a.at)
		var finish := lerpf(a.rain, b.rain, dt / (b.at - a.at))
		var low := minf(a.rain, finish) / 46.0
		var high := maxf(a.rain, finish) / 46.0
		var wet := 1.0
		if high <= 1.0:
			wet = (low + high) / 2.0
		elif low < 1.0:
			wet -= (1.0 - low) * (1.0 - low) / (2.0 * (high - low))
		elapsed += dt * (1.0 - 0.38 * wet)
		if seconds <= b.at:
			return elapsed
	return elapsed + (seconds - float(keys.back().at)) * (1.0 - 0.38 * minf(1.0, float(keys.back().rain) / 46.0))

func route_point(track: PackedFloat64Array, seconds: float) -> Vector3:
	var t := fposmod(seconds, track[-4])
	var low := 0
	var high := (track.size() >> 2) - 1
	while high - low > 1:
		var mid := (high + low) >> 1
		if track[mid * 4] <= t:
			low = mid
		else:
			high = mid
	var j := low * 4
	var a := Vector3(track[j+1], track[j+2], track[j+3])
	var b := Vector3(track[j+5], track[j+6], track[j+7])
	return a.lerp(b, (t - track[j]) / (track[j+4] - track[j]))
