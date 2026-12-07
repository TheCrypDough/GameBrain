shader_type spatial;
render_mode unshaded, fog_disabled, cull_disabled, depth_test_disabled, depth_draw_never;

uniform sampler2D scene_depth : hint_depth_texture, repeat_disable, filter_nearest;
uniform float cloud_base;
uniform float cloud_depth;
uniform float coverage;
uniform float seed_phase;
uniform vec2 field_offset;
uniform vec3 bolt;
uniform float flash;
uniform vec4 horizon : source_color;

#include "res://storm-clouds.gdshaderinc"

void vertex() {
	POSITION = vec4(VERTEX.xy, 1.0, 1.0);
}

void fragment() {
	float depth = texture(scene_depth, SCREEN_UV).r;
	#if CURRENT_RENDERER == RENDERER_COMPATIBILITY
		vec3 ndc = vec3(SCREEN_UV, depth) * 2.0 - 1.0;
	#else
		vec3 ndc = vec3(SCREEN_UV * 2.0 - 1.0, depth);
	#endif
	vec4 view_point = INV_PROJECTION_MATRIX * vec4(ndc, 1.0);
	vec3 ray_end = view_point.xyz / view_point.w;
	vec3 ray = normalize((INV_VIEW_MATRIX * vec4(ray_end, 0.0)).xyz);
	bool background = depth <= 0.0;
	float distance_limit = background ? 6500.0 : min(6500.0, length(ray_end));
	vec4 clouds = volume(CAMERA_POSITION_WORLD, ray, distance_limit);
	if (background) {
		vec3 zenith = mix(vec3(0.27, 0.48, 0.68), vec3(0.14, 0.20, 0.29), coverage);
		vec3 clear_sky = mix(horizon.rgb, zenith, smoothstep(0.0, 0.75, ray.y));
		clear_sky += flash * vec3(0.13, 0.16, 0.23);
		ALBEDO = clouds.rgb + (1.0 - clouds.a) * clear_sky;
		ALPHA = 1.0;
	} else {
		ALBEDO = clouds.rgb / max(clouds.a, 0.00001);
		ALPHA = clouds.a;
	}
}
