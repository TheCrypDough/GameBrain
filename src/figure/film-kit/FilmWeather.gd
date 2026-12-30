extends "res://Conditions.gd"

# Stage space is centred on the actors. Rotate the sampled east/north
# directions, currents and gusts together when the director turns the set.
var start_time := 0.0
var heading := 0.0
var leaves: ShaderMaterial
var base_key := 0.0
var key: DirectionalLight3D

func attach(data: Dictionary, location: Node3D, key_light: DirectionalLight3D) -> void:
    var sea: MeshInstance3D = location.find_child("Water", true, false)
    setup(data, sea)
    # Concentrate vertices near the actors and retain a distant horizon.
    sea.mesh.size = Vector2(2.0, 2.0)
    ocean.set_shader_parameter("offshore", true)
    key = key_light
    base_key = key.light_energy
    sun.visible = false
    start_time = data.clock
    heading = deg_to_rad(data.bearing)
    sampler = Sampler.new(data.conditions, data.east, data.north)
    var phases := Vector3.ZERO
    for i in 3:
        var w: Dictionary = sampler.waves[i]
        var direction: Vector2 = w.direction.rotated(heading)
        ocean.set_shader_parameter(["wave_a", "wave_b", "wave_c"][i],
            Vector4(direction.x, direction.y, w.wave_number, w.speed))
        phases[i] = w.phase
    ocean.set_shader_parameter("phase_offsets", phases)
    var trees: MeshInstance3D = location.find_child("Woodland", true, false)
    if trees:
        leaves = ShaderMaterial.new()
        leaves.shader = preload("res://Foliage.gdshader")
        trees.material_override = leaves
    atmosphere.ambient_light_source = Environment.AMBIENT_SOURCE_COLOR
    atmosphere.ambient_light_color = Color(MOOD[data.light][2])
    atmosphere.sky.sky_material.sun_angle_max = 0.0
    sample_at(0, Vector3.ZERO)

func sample_at(seconds: float, at: Vector3) -> void:
    clock = start_time + seconds
    update(0.0, at)
    var wind: Vector2 = state.wind.rotated(heading)
    drops.position = at + Vector3(-0.06 * wind.x, 12, 0.06 * wind.y)
    drops.gravity = Vector3(0.36 * wind.x, -9.8, -0.36 * wind.y)
    ocean.set_shader_parameter("water_drift", state.drift.rotated(heading))
    if leaves:
        leaves.set_shader_parameter("breeze", Vector2(wind.x, -wind.y))
        leaves.set_shader_parameter("moment", clock)
    var wet := clampf(float(state.rain) / 78.0, 0, 1)
    key.light_energy = base_key * (1.0 - 0.38 * wet)
    atmosphere.ambient_light_energy = 0.4 - 0.13 * wet
    atmosphere.fog_density = maxf(0.0045, atmosphere.fog_density)
