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
uniform bool offshore = false;
uniform bool piloting = false;
uniform vec2 wake_center;
uniform sampler2D wake_field : filter_linear, repeat_disable;
varying vec2 water_position;
varying float crest;
varying float coastal_depth;
varying float breaking;

#include "res://water-surface.gdshaderinc"

vec2 wash_at(vec2 point) {
	vec2 offset = (point * vec2(1.0, -1.0) - wake_center) / (96.0 * 0.38);
	if (max(abs(offset.x), abs(offset.y)) >= 0.5) {
		return vec2(0.0);
	}
	vec2 texel = textureLod(wake_field, 0.5 + offset * (96.0 / 97.0), 0.0).rg;
	return vec2((texel.r * 255.0 - 128.0) / 310.0, texel.g);
}

void vertex() {
	water_position = vec2(VERTEX.x, -VERTEX.z);
	if (regional_enabled) {
		water_position = regional_point(water_position);
		VERTEX.xz = vec2(water_position.x, -water_position.y);
	} else if (offshore) {
		// A dense patch around the boat with a sparse skirt to the horizon.
		vec2 edge = max((abs(water_position) - 0.72) / 0.28, vec2(0.0));
		water_position = water_focus + water_position * 49.0 + sign(water_position) * 3000.0 * pow(edge, vec2(4.0));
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
	if (offshore) {
		surface *= 1.0 - smoothstep(55.0, 210.0, length(water_position - water_focus));
	}
	if (piloting) {
		surface.x += wash_at(water_position).x;
		if (coastal_enabled || regional_enabled) {
			float limit = max(0.0, coastal_depth) * 0.39;
			surface.x = clamp(surface.x, -limit, limit);
		}
	}
	VERTEX.y += surface.x;
	NORMAL = normalize(vec3(-surface.y, 1.0, surface.z));
	crest = surface.x / max(wave_height * 0.5, piloting ? 0.22 : 0.01);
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
	if (regional_enabled || piloting) {
		if (offshore || (!regional_enabled && !coastal_enabled)) {
			depth = 12.0;
		}
		water_color = regional_color(water_color, water_position, depth, crest);
		foam *= smoothstep(0.0, 1.2, wave_height) * water_noise(water_position * 1.9 - water_drift);
	}
	if (piloting) {
		foam += smoothstep(0.02, 0.68, wash_at(water_position).y) * (0.32 + 0.92 * water_noise((water_position - water_drift) * 4.0));
	}
	ALBEDO = mix(water_color, vec3(0.57, 0.82, 0.82), clamp(foam, 0.0, 1.0));
	if (offshore) {
		vec3 ray = (INV_VIEW_MATRIX * vec4(-VIEW, 0.0)).xyz;
		float horizon = pow(1.0 - clamp(-ray.y, 0.0, 1.0), 6.0);
		float streak = max(dot(normalize(ray.xz), normalize(vec2(-0.37, -1.0))), 0.0);
		float glint = water_noise(water_position * vec2(1.7, 4.0) + time_seconds);
		float light = pow(streak, 80.0) * smoothstep(0.42, 0.84, glint + crest * 0.18);
		ALBEDO += horizon * (vec3(0.09, 0.12, 0.14) + vec3(1.0, 0.57, 0.22) * light * 1.6) * (1.0 - min(rainfall / 38.0, 1.0));
	}
	ROUGHNESS = 0.27 + min(rainfall * 0.002, 0.35);
	METALLIC = 0.14;
}
