extends RefCounted

var pins: Dictionary
var vertices := PackedVector3Array()
var faces: Array
var anchors: Array
var tree: Array
var boxes: Array[AABB]
var samples := PackedFloat32Array()
var moving := true
var pose_time := 0.0
var last_time := -1.0
var duration: float
var nearest_distance: float
var nearest: Vector3
var nearest_normal: Vector3
var deck := AABB()
var has_deck := false
var thickness := 0.004
var contact_range := 0.15

func setup(model: Dictionary, motion: PackedByteArray) -> bool:
	var body: Dictionary = model.body
	if body.fps != 30 or motion.size() != int(body.vertices) * int(body.frames) * 12:
		return false
	vertices.resize(int(body.vertices))
	samples = motion.to_float32_array()
	duration = (float(body.frames) - 1.0) / 30.0
	faces = body.triangles
	anchors = model.anchors
	tree = model.tree
	if model.has("mount"):
		thickness /= float(model.mount.scale)
		contact_range /= float(model.mount.scale)
		var low := Vector3(float(model.mount.deck[0][0]), float(model.mount.deck[0][1]), float(model.mount.deck[0][2]))
		var high := Vector3(float(model.mount.deck[1][0]), float(model.mount.deck[1][1]), float(model.mount.deck[1][2]))
		deck = AABB(low, high - low)
		has_deck = true
	boxes.resize(tree.size())
	for anchor in anchors:
		pins[int(anchor.point)] = true
	return true

func pose(delta: float, points: PackedVector3Array, reset: bool) -> void:
	if reset:
		pose_time = 0.0
	elif moving:
		pose_time = fmod(pose_time + delta, duration * 2.0)
	var time := minf(pose_time, duration * 2.0 - pose_time)
	if last_time == time and not reset:
		return
	last_time = time
	var frame := time * 30.0
	var from_frame := mini(floori(frame), int(round(duration * 30.0)) - 1)
	var size := vertices.size() * 3
	for vertex in range(vertices.size()):
		var at := from_frame * size + vertex * 3
		vertices[vertex] = Vector3(samples[at], samples[at + 1], samples[at + 2]).lerp(
			Vector3(samples[at + size], samples[at + size + 1], samples[at + size + 2]), frame - from_frame)
	refit()
	for anchor in anchors:
		var a := vertices[int(anchor.face[0])]
		var b := vertices[int(anchor.face[1])]
		var c := vertices[int(anchor.face[2])]
		var tangent := (b - a).normalized()
		var normal := tangent.cross(c - a).normalized()
		points[int(anchor.point)] = a * float(anchor.weight[0]) + b * float(anchor.weight[1]) + c * float(anchor.weight[2]) \
			+ tangent * float(anchor.offset[0]) + normal.cross(tangent) * float(anchor.offset[1]) + normal * float(anchor.offset[2])

func refit() -> void:
	for node in range(tree.size() - 1, -1, -1):
		var branch: Dictionary = tree[node]
		if branch.has("faces"):
			var first: Array = faces[int(branch.faces[0])]
			var bounds := AABB(vertices[int(first[0])], Vector3.ZERO)
			for index in branch.faces:
				for vertex in faces[int(index)]:
					bounds = bounds.expand(vertices[int(vertex)])
			boxes[node] = bounds
		else:
			boxes[node] = boxes[int(branch.left)].merge(boxes[int(branch.right)])

func contact_point(point: Vector3) -> Vector3:
	nearest_distance = contact_range * contact_range
	nearest_normal = Vector3.ZERO
	search(0, point, box_distance(0, point))
	if nearest_normal != Vector3.ZERO:
		point += nearest_normal * maxf(0.0, thickness - (point - nearest).dot(nearest_normal))
	if has_deck and deck.has_point(point):
		var low := point - deck.position
		var high := deck.end - point
		var depth := low.min(high)
		var axis := depth.min_axis_index()
		if depth.y == depth[axis]:
			axis = Vector3.AXIS_Y
		point[axis] = deck.position[axis] - thickness if low[axis] < high[axis] else deck.end[axis] + thickness
	return point

func box_distance(node: int, point: Vector3) -> float:
	return point.distance_squared_to(point.clamp(boxes[node].position, boxes[node].end))

func search(node: int, point: Vector3, distance: float) -> void:
	if distance >= nearest_distance:
		return
	var branch: Dictionary = tree[node]
	if branch.has("faces"):
		for index in branch.faces:
			var face: Array = faces[int(index)]
			consider(point, vertices[int(face[0])], vertices[int(face[1])], vertices[int(face[2])])
		return
	var left := int(branch.left)
	var right := int(branch.right)
	var left_distance := box_distance(left, point)
	var right_distance := box_distance(right, point)
	if left_distance <= right_distance:
		search(left, point, left_distance)
		search(right, point, right_distance)
	else:
		search(right, point, right_distance)
		search(left, point, left_distance)

func consider(point: Vector3, a: Vector3, b: Vector3, c: Vector3) -> void:
	var normal := (b - a).cross(c - a).normalized()
	if normal == Vector3.ZERO:
		return
	var candidate := point - normal * (point - a).dot(normal)
	var weights := Geometry3D.get_triangle_barycentric_coords(candidate, a, b, c)
	if weights.x < 0.0 or weights.y < 0.0 or weights.z < 0.0:
		candidate = Geometry3D.get_closest_point_to_segment(point, a, b)
		var edge := Geometry3D.get_closest_point_to_segment(point, b, c)
		if point.distance_squared_to(edge) < point.distance_squared_to(candidate):
			candidate = edge
		edge = Geometry3D.get_closest_point_to_segment(point, c, a)
		if point.distance_squared_to(edge) < point.distance_squared_to(candidate):
			candidate = edge
	var distance := point.distance_squared_to(candidate)
	if distance < nearest_distance:
		nearest_distance = distance
		nearest = candidate
		nearest_normal = normal
