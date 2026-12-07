shader_type spatial;
render_mode world_vertex_coords;

uniform vec4 tint : source_color;
uniform vec2 field_phase;
uniform vec2 base_wind;
uniform float gust_strength;
uniform float crown_lag;
uniform float leaf;
varying float shade;

vec2 wind_at_crown(vec2 root) {
	// Evaluate the same travelling fronts as sampler.gd at a short species-dependent lag.
	vec2 site = root + base_wind * crown_lag;
	float front = field_phase.x + TAU * dot(site, vec2(0.85, 0.53)) / 43.0;
	float eddy = field_phase.y + TAU * dot(site, vec2(-0.39, 0.92)) / 16.0;
	float surge = 0.5 + 0.35 * sin(front) + 0.15 * sin(eddy);
	float scale = gust_strength / max(length(base_wind), 1.5);
	return base_wind * (1.0 + surge * scale)
		+ vec2(-base_wind.y, base_wind.x) * (0.24 * scale * surge * sin(eddy));
}

void vertex() {
	vec3 root = MODEL_MATRIX[3].xyz;
	float height = length(MODEL_MATRIX[1].xyz);
	float fraction = clamp((VERTEX.y - root.y) / max(height, 0.001), 0.0, 1.0);
	vec2 wind = wind_at_crown(vec2(root.x, -root.z));
	float speed_squared = dot(wind, wind);
	vec2 bend = vec2(wind.x, -wind.y) * (0.215 * tanh(speed_squared / 290.0) / max(sqrt(speed_squared), 0.001));
	VERTEX.xz += bend * (height * fraction * fraction);
	NORMAL.y -= 2.0 * fraction * dot(NORMAL.xz, bend);
	NORMAL = normalize(NORMAL);
	shade = mix(0.82, 1.15, INSTANCE_CUSTOM.r) * (0.93 + 0.13 * leaf * fraction);
}

void fragment() {
	ALBEDO = tint.rgb * shade;
	ROUGHNESS = 0.92;
}
