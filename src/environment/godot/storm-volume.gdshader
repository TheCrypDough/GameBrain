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

float cloud_hash(vec3 position) {
	position = fract(position * 0.1031);
	position += dot(position, position.yzx + 33.33);
	return fract((position.x + position.y) * position.z);
}

float noise_3d(vec3 position) {
	vec3 cell = floor(position);
	vec3 mix_at = smoothstep(vec3(0.0), vec3(1.0), fract(position));
	float back = mix(mix(cloud_hash(cell), cloud_hash(cell + vec3(1, 0, 0)), mix_at.x),
		mix(cloud_hash(cell + vec3(0, 1, 0)), cloud_hash(cell + vec3(1, 1, 0)), mix_at.x), mix_at.y);
	float front = mix(mix(cloud_hash(cell + vec3(0, 0, 1)), cloud_hash(cell + vec3(1, 0, 1)), mix_at.x),
		mix(cloud_hash(cell + vec3(0, 1, 1)), cloud_hash(cell + vec3(1, 1, 1)), mix_at.x), mix_at.y);
	return mix(back, front, mix_at.z);
}

vec4 volume(vec3 eye, vec3 ray, float scene_distance) {
	float top = cloud_base + cloud_depth;
	float vertical = abs(ray.y) < 0.001 ? (ray.y < 0.0 ? -0.001 : 0.001) : ray.y;
	vec2 bounds = (vec2(cloud_base, top) - eye.y) / vertical;
	float entry = max(0.0, min(bounds.x, bounds.y));
	float exit = min(scene_distance, max(bounds.x, bounds.y));
	if (exit <= entry || coverage <= 0.0) {
		return vec4(0.0);
	}
	float step_size = (exit - entry) / 18.0;
	float through = 1.0;
	vec3 color = vec3(0.0);
	for (int step = 0; step < 18; step++) {
		vec3 point = eye + ray * (entry + (float(step) + 0.5) * step_size);
		float height = (point.y - cloud_base) / cloud_depth;
		vec2 p = (point.xz + field_offset) / 580.0;
		vec3 cell = vec3(p.x + seed_phase, height * 1.4, p.y - seed_phase);
		float density = max(0.0, 0.74 * noise_3d(cell) + 0.26 * noise_3d(cell * 3.13) - mix(0.84, 0.31, coverage));
		density *= smoothstep(0.0, 0.2, height) * (1.0 - smoothstep(0.74, 1.0, height));
		float opacity = 1.0 - exp(-density * step_size * 0.024);
		vec3 shade = mix(vec3(0.125, 0.17, 0.23), vec3(0.76, 0.81, 0.82), height * (1.0 - 0.43 * coverage));
		if (flash > 0.0) {
			vec3 separation = point - bolt;
			shade += vec3(0.72, 0.79, 1.0) * flash * 1.9 * exp(-dot(separation, separation) / 240000.0);
		}
		color += through * opacity * shade;
		through *= 1.0 - opacity;
		if (through < 0.025) {
			break;
		}
	}
	return vec4(color, 1.0 - through);
}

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
