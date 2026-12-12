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
uniform bool regional_enabled = false;
uniform sampler2D regional_bed : filter_nearest, repeat_disable;
uniform vec2 water_focus;
uniform vec4 water_rect;
uniform vec4 hull_motion;
varying vec2 water_position;
varying float crest;
varying float coastal_depth;
varying float breaking;

#include "res://water-surface.gdshaderinc"

void vertex() {
	water_position = vec2(VERTEX.x, -VERTEX.z);
	if (regional_enabled) {
		water_position = regional_point(water_position);
		VERTEX.xz = vec2(water_position.x, -water_position.y);
	}
	vec3 amplitudes = (wave_height * shares + vec3(0.0, 0.0, wind_chop)) * 0.5;
	vec3 surface;
	if (coastal_enabled || regional_enabled) {
		vec3 adjusted = mapped_surface(water_position, amplitudes);
		float east_slope = (mapped_surface(water_position + vec2(0.12, 0.0), amplitudes).x
			- mapped_surface(water_position - vec2(0.12, 0.0), amplitudes).x) / 0.24;
		float north_slope = (mapped_surface(water_position + vec2(0.0, 0.12), amplitudes).x
			- mapped_surface(water_position - vec2(0.0, 0.12), amplitudes).x) / 0.24;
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
	float depth = regional_enabled ? regional_depth(water_position) : coastal_depth;
	if ((coastal_enabled || regional_enabled) && depth <= 0.0) {
		discard;
	}
	float ripple = sin(water_position.x * 12.0 + time_seconds * 9.5)
		* sin(water_position.y * 11.3 - time_seconds * 13.1);
	float foam = smoothstep(0.72, 1.0, crest) * clamp(wave_height * 0.45, 0.0, 0.75);
	if (coastal_enabled || regional_enabled) {
		foam += breaking * smoothstep(-0.16, 0.14, crest) * 0.8;
	}
	foam += max(ripple - 0.85, 0.0) * min(rainfall / 60.0, 1.0);
	vec3 water_color = mix(vec3(0.025, 0.23, 0.29), vec3(0.025, 0.12, 0.16), clamp(rainfall / 85.0, 0.0, 0.7));
	if (regional_enabled) {
		water_color = regional_color(water_color, water_position, depth, crest);
		foam *= smoothstep(0.0, 1.2, wave_height) * water_noise(water_position * 1.9 - water_drift);
	}
	ALBEDO = mix(water_color, vec3(0.57, 0.82, 0.82), clamp(foam, 0.0, 1.0));
	ROUGHNESS = 0.27 + min(rainfall * 0.002, 0.35);
	METALLIC = 0.14;
}
