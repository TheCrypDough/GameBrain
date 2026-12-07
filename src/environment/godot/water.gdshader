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
varying vec2 water_position;
varying float crest;

vec3 wave(vec4 band, float phase_offset, float amplitude, vec2 position) {
	float phase = band.z * dot(band.xy, position - water_drift) - time_seconds * band.w + phase_offset;
	return vec3(amplitude * sin(phase), amplitude * band.z * cos(phase) * band.xy);
}

void vertex() {
	water_position = vec2(VERTEX.x, -VERTEX.z);
	vec3 surface = wave(wave_a, phase_offsets.x, wave_height * 0.5 * shares.x, water_position)
		+ wave(wave_b, phase_offsets.y, wave_height * 0.5 * shares.y, water_position)
		+ wave(wave_c, phase_offsets.z, (wave_height * shares.z + wind_chop) * 0.5, water_position);
	VERTEX.y += surface.x;
	NORMAL = normalize(vec3(-surface.y, 1.0, surface.z));
	crest = surface.x / max(wave_height * 0.5, 0.01);
}

void fragment() {
	float ripple = sin(water_position.x * 12.0 + time_seconds * 9.5)
		* sin(water_position.y * 11.3 - time_seconds * 13.1);
	float foam = smoothstep(0.72, 1.0, crest) * clamp(wave_height * 0.45, 0.0, 0.75);
	foam += max(ripple - 0.85, 0.0) * min(rainfall / 60.0, 1.0);
	vec3 water_color = mix(vec3(0.025, 0.23, 0.29), vec3(0.025, 0.12, 0.16), clamp(rainfall / 85.0, 0.0, 0.7));
	ALBEDO = mix(water_color, vec3(0.57, 0.82, 0.82), foam);
	ROUGHNESS = 0.27 + min(rainfall * 0.002, 0.35);
	METALLIC = 0.14;
}
