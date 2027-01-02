extends Node3D
# Same seeded sampler and wave shader as the Environment workspace.
const Sampler = preload("res://sampler.gd")
const Snow = preload("res://Snow.gd")
const Water = preload("res://water.gdshader")
const MOOD = {
	"day": ["5aaaae", "ffe7bc", "fff8d7", -55.0, 1.3],
	"dawn": ["488cc8", "ffb689", "fff0ce", -16.0, 1.18],
	"dusk": ["534d87", "ff9364", "ffc389", -12.0, 0.98],
	"moon": ["0d1a39", "446885", "c7e8ff", -28.0, 0.38]
}

var sampler: Sampler
var ocean := ShaderMaterial.new()
var sun := DirectionalLight3D.new()
var atmosphere := Environment.new()
var drops: CPUParticles3D
var horizon: Color
var snow: Snow
var dim := 0.0
var level: float
var clock: float
var strength: float
var state: Dictionary

func setup(data: Dictionary, sea: MeshInstance3D) -> void:
	sampler = Sampler.new(data.conditions)
	level = data.conditions.waterLevel
	clock = data.clock
	var palette: Array = MOOD[data.light]
	strength = palette[4]
	sun.rotation_degrees = Vector3(palette[3], 149.0, 0)
	sun.light_color = Color(palette[2])
	sun.shadow_enabled = true
	sun.directional_shadow_max_distance = 150.0
	add_child(sun)
	var sky := ProceduralSkyMaterial.new()
	sky.sky_top_color = Color(palette[0])
	sky.sky_horizon_color = Color(palette[1])
	sky.ground_horizon_color = sky.sky_horizon_color
	sky.ground_bottom_color = Color("25435a")
	atmosphere.sky = Sky.new()
	atmosphere.sky.sky_material = sky
	atmosphere.background_mode = Environment.BG_SKY
	atmosphere.ambient_light_source = Environment.AMBIENT_SOURCE_SKY
	atmosphere.fog_enabled = true
	atmosphere.fog_light_color = Color(palette[1])
	var air := WorldEnvironment.new()
	air.environment = atmosphere
	add_child(air)
	if data.has("snow"):
		horizon = Color(palette[1])
		atmosphere.fog_sky_affect = .4
		snow = Snow.new()
		snow.setup(data)
		add_child(snow)
	else:
		make_rain()
	# Use a subdivided plane for waves. The GLB keeps a light, flat version.
	var plane := PlaneMesh.new()
	plane.size = Vector2(512,512)
	plane.subdivide_width = 255
	plane.subdivide_depth = 255
	sea.mesh = plane
	sea.extra_cull_margin = 6.0
	sea.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	ocean.shader = Water
	sea.material_override = ocean
	var waves: Array = sampler.waves
	for i in 3:
		var wave: Dictionary = waves[i]
		ocean.set_shader_parameter(["wave_a","wave_b","wave_c"][i],
			Vector4(wave.direction.x,wave.direction.y,wave.wave_number,wave.speed))
	ocean.set_shader_parameter("phase_offsets",Vector3(waves[0].phase,waves[1].phase,waves[2].phase))
	ocean.set_shader_parameter("shares",Vector3(waves[0].share,waves[1].share,waves[2].share))
	update(0.0,Vector3.ZERO)

func make_rain() -> void:
	drops = CPUParticles3D.new()
	var streak := BoxMesh.new()
	streak.size = Vector3(.012,.58,.012)
	var wet := StandardMaterial3D.new()
	wet.transparency = BaseMaterial3D.TRANSPARENCY_ALPHA
	wet.albedo_color = Color(0.75,0.85,1.0,0.46)
	streak.material = wet
	drops.mesh = streak
	drops.emitting = false
	drops.amount = 850
	drops.lifetime = 1.25
	drops.emission_shape = CPUParticles3D.EMISSION_SHAPE_BOX
	drops.emission_box_extents = Vector3(13,1,13)
	drops.direction = Vector3.DOWN
	drops.initial_velocity_min = 12
	drops.initial_velocity_max = 15
	drops.spread = 0
	drops.cast_shadow = GeometryInstance3D.SHADOW_CASTING_SETTING_OFF
	add_child(drops)

func update(delta: float, at: Vector3) -> void:
	clock += delta
	state = sampler.sample(clock)
	var rain: float = state.rain
	dim = snow.sample_at(state) if snow else clampf(rain/78.0,0.0,1.0)
	sun.light_energy = strength * (1.0 - dim * .6)
	atmosphere.fog_density = 1.2/maxf(20.0,state.visibility)
	atmosphere.ambient_light_energy = .8 - .31*dim
	if snow:
		var cloud := horizon.lerp(Color("8da1b8"), .35 + .55 * dim)
		cloud *= clampf(strength, .48, 1.0)
		atmosphere.fog_light_color = cloud
		atmosphere.fog_density *= .58
		var sky: ProceduralSkyMaterial = atmosphere.sky.sky_material
		sky.sky_horizon_color = cloud
		sky.ground_horizon_color = cloud
	if drops:
		drops.emitting = rain > 0.8
		var wind: Vector2 = state.wind
		drops.position = at + Vector3(-.06*wind.x,12,.06*wind.y)
		drops.gravity = Vector3(.36*wind.x,-9.8,-.36*wind.y)
		drops.scale_amount_min = .2 + .6*dim
		drops.scale_amount_max = .3 + .8*dim
	ocean.set_shader_parameter("time_seconds",clock)
	ocean.set_shader_parameter("wave_height",state.wave_height)
	ocean.set_shader_parameter("wind_chop",state.wind_chop)
	ocean.set_shader_parameter("water_drift",state.drift)
	ocean.set_shader_parameter("rainfall",rain)

func surface(at: Vector3) -> float:
	return sampler.water(state,Vector2(at.x,-at.z))
