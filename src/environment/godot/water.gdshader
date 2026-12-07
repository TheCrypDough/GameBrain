shader_type spatial;
render_mode cull_disabled, diffuse_burley, specular_schlick_ggx, world_vertex_coords;

uniform float time_seconds;
uniform float wave_height;
uniform float wind_chop;
uniform float rainfall;
uniform vec2 water_drift;
uniform vec4 wave_a;
uniform vec4 wave_b;
uniform vec4 wave_c;
uniform vec3 phase_offsets;
uniform vec3 shares;
uniform bool coastal_enabled = false;
uniform sampler2D coastal_phase : filter_linear, repeat_disable;
uniform sampler2D coastal_gain : filter_linear, repeat_disable;
uniform float coastal_span;
uniform float coastal_width;
varying vec2 water_position;
varying float crest;
varying float coastal_depth;
varying float breaking;

vec3 wave(vec4 band, float phase_offset, float amplitude, vec2 position) {
	float phase = band.z * dot(band.xy, position - water_drift) - time_seconds * band.w + phase_offset;
	return vec3(amplitude * sin(phase), amplitude * band.z * cos(phase) * band.xy);
}

vec3 coastal_surface(vec2 position, vec3 amplitudes) {
	vec2 grid = clamp(position / coastal_span + vec2(0.5), vec2(0.0), vec2(1.0));
	vec2 uv = (grid * (coastal_width - 1.0) + vec2(0.5)) / coastal_width;
	vec4 bed = textureLod(coastal_phase, uv, 0.0);
	vec3 adjusted = amplitudes * textureLod(coastal_gain, uv, 0.0).rgb;
	float total = adjusted.x + adjusted.y + adjusted.z;
	float limit_factor = total > 0.0 ? min(1.0, max(0.0, bed.r) * 0.39 / total) : 1.0;
	float height = wave(wave_a, phase_offsets.x + bed.g, adjusted.x, position).x
		+ wave(wave_b, phase_offsets.y + bed.b, adjusted.y, position).x
		+ wave(wave_c, phase_offsets.z + bed.a, adjusted.z, position).x;
	return vec3(height * limit_factor, bed.r, (1.0 - limit_factor) * smoothstep(0.0, 0.4, bed.r));
}

void vertex() {
	water_position = vec2(VERTEX.x, -VERTEX.z);
	vec3 amplitudes = (wave_height * shares + vec3(0.0, 0.0, wind_chop)) * 0.5;
	vec3 surface;
	if (coastal_enabled) {
		vec3 adjusted = coastal_surface(water_position, amplitudes);
		float east_slope = (coastal_surface(water_position + vec2(0.12, 0.0), amplitudes).x
			- coastal_surface(water_position - vec2(0.12, 0.0), amplitudes).x) / 0.24;
		float north_slope = (coastal_surface(water_position + vec2(0.0, 0.12), amplitudes).x
			- coastal_surface(water_position - vec2(0.0, 0.12), amplitudes).x) / 0.24;
		surface = vec3(adjusted.x, east_slope, north_slope);
		coastal_depth = adjusted.y;
		breaking = adjusted.z;
	} else {
		surface = wave(wave_a, phase_offsets.x, amplitudes.x, water_position)
			+ wave(wave_b, phase_offsets.y, amplitudes.y, water_position)
			+ wave(wave_c, phase_offsets.z, amplitudes.z, water_position);
	}
	VERTEX.y += surface.x;
	NORMAL = normalize(vec3(-surface.y, 1.0, surface.z));
	crest = surface.x / max(wave_height * 0.5, 0.01);
}

void fragment() {
	if (coastal_enabled && coastal_depth <= 0.0) {
		discard;
	}
	float ripple = sin(water_position.x * 12.0 + time_seconds * 9.5)
		* sin(water_position.y * 11.3 - time_seconds * 13.1);
	float foam = smoothstep(0.72, 1.0, crest) * clamp(wave_height * 0.45, 0.0, 0.75);
	if (coastal_enabled) {
		foam += breaking * smoothstep(-0.16, 0.14, crest) * 0.8;
	}
	foam += max(ripple - 0.85, 0.0) * min(rainfall / 60.0, 1.0);
	vec3 water_color = mix(vec3(0.025, 0.23, 0.29), vec3(0.025, 0.12, 0.16), clamp(rainfall / 85.0, 0.0, 0.7));
	ALBEDO = mix(water_color, vec3(0.57, 0.82, 0.82), clamp(foam, 0.0, 1.0));
	ROUGHNESS = 0.27 + min(rainfall * 0.002, 0.35);
	METALLIC = 0.14;
}
