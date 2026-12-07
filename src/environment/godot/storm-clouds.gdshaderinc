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
