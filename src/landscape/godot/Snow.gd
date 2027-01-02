extends MeshInstance3D
# Match the fixed field in landscape/mesh.mjs. No per-frame simulation
# history is needed when the director jumps between shots.
const SnowShader = preload("res://Snow.gdshader")
const COUNT := 12288
var key := 9143
var effect := ShaderMaterial.new()
var arc: Array

func next_value() -> float:
	key = (1664525 * key + 1013904223) & 0xffffffff
	return key / 4294967296.0

func setup(data: Dictionary) -> void:
	arc = data.snow
	var positions := PackedVector3Array()
	var flutter := PackedVector2Array()
	var fall := PackedVector2Array()
	positions.resize(COUNT)
	flutter.resize(COUNT)
	fall.resize(COUNT)
	for i in COUNT:
		var x := next_value()
		var y := next_value()
		var z := next_value()
		positions[i] = Vector3(x, y, z) * 44.0
		var phase := next_value()
		flutter[i] = Vector2(phase, next_value())
		fall[i] = Vector2(next_value(), 0)
	var buffers := []
	buffers.resize(Mesh.ARRAY_MAX)
	buffers[Mesh.ARRAY_VERTEX] = positions
	buffers[Mesh.ARRAY_TEX_UV] = flutter
	buffers[Mesh.ARRAY_TEX_UV2] = fall
	var field := ArrayMesh.new()
	field.add_surface_from_arrays(Mesh.PRIMITIVE_POINTS, buffers)
	mesh = field
	# Vertex shader wraps this volume around any active camera in the kit.
	custom_aabb = AABB(Vector3.ONE * -800, Vector3.ONE * 1600)
	cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	effect.shader = SnowShader
	var value := int(data.conditions.seed)
	effect.set_shader_parameter("shift", Vector3(value % 41, value % 37, value % 31))
	var heading := deg_to_rad(float(data.get("bearing", 0)))
	effect.set_shader_parameter("axis", Vector2(cos(heading), sin(heading)))
	effect.set_shader_parameter("origin", Vector3(data.get("east", 0), data.get("height", 0), -data.get("north", 0)))
	material_override = effect

func sample_at(state: Dictionary) -> float:
	var t := clampf(state.time / 8.0, 0, 2)
	var i := mini(1, int(t))
	var density := lerpf(arc[i], arc[i + 1], t - i)
	effect.set_shader_parameter("moment", state.time)
	effect.set_shader_parameter("density", density)
	effect.set_shader_parameter("wind_travel", Vector2(state.wind_drift.x, -state.wind_drift.y))
	return density
