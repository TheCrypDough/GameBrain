vec3 wave(vec4 band, float phase_offset, float amplitude, vec2 position) {
	float phase = band.z * dot(band.xy, position - water_drift) - time_seconds * band.w + phase_offset;
	return vec3(amplitude * sin(phase), amplitude * band.z * cos(phase) * band.xy);
}

vec4 water_texel(sampler2D image, vec2 uv) {
#ifdef GAMEBRAIN_FLOAT_NEAREST
	// WebGL 2 can use float textures even when linear filtering for them is unavailable.
	vec2 sample_point = uv * coastal_width - vec2(0.5);
	ivec2 low = ivec2(floor(max(sample_point, vec2(0.0))));
	ivec2 high = min(low + ivec2(1), ivec2(int(coastal_width) - 1));
	vec2 ratio = sample_point - vec2(low);
	vec4 a = mix(texelFetch(image, low, 0), texelFetch(image, ivec2(high.x, low.y), 0), ratio.x);
	vec4 b = mix(texelFetch(image, ivec2(low.x, high.y), 0), texelFetch(image, high, 0), ratio.x);
	return mix(a, b, ratio.y);
#else
	return textureLod(image, uv, 0.0);
#endif
}

vec3 coastal_surface(vec2 position, vec3 amplitudes, float depth_limit) {
	vec2 grid = clamp(position / coastal_span + vec2(0.5), vec2(0.0), vec2(1.0));
	vec2 uv = (grid * (coastal_width - 1.0) + vec2(0.5)) / coastal_width;
	vec4 bed = water_texel(coastal_phase, uv);
	bed.r = min(bed.r, depth_limit);
	vec3 adjusted = amplitudes * water_texel(coastal_gain, uv).rgb;
	float total = adjusted.x + adjusted.y + adjusted.z;
	float limit_factor = total > 0.0 ? min(1.0, max(0.0, bed.r) * 0.39 / total) : 1.0;
	float height = wave(wave_a, phase_offsets.x + bed.g, adjusted.x, position).x
		+ wave(wave_b, phase_offsets.y + bed.b, adjusted.y, position).x
		+ wave(wave_c, phase_offsets.z + bed.a, adjusted.z, position).x;
	return vec3(height * limit_factor, bed.r, (1.0 - limit_factor) * smoothstep(0.0, 0.4, bed.r));
}

// Keep a dense, uniform grid around the viewer and stretch the outer rings
// to the four edges. Wave phase stays in launch coordinates as the grid moves.
vec2 regional_point(vec2 grid) {
	vec2 centre = clamp(water_focus, water_rect.xy, water_rect.xy + water_rect.zw);
	vec2 edge = water_rect.xy + step(vec2(0.0), grid) * water_rect.zw;
	vec2 near_span = min(abs(edge - centre), vec2(55.0));
	vec2 t = max(abs(grid) - vec2(0.58), vec2(0.0)) / 0.42;
	return centre + grid * near_span + sign(grid) * (abs(edge - centre) - near_span) * t * t * t * t;
}

// Re-sample per pixel too. A kilometre-wide triangle at the horizon must
// never bridge a dry ridge, even with nearest-only float texture support.
float regional_depth(vec2 point) {
	ivec2 last = textureSize(regional_bed, 0) - ivec2(1);
	vec2 uv = clamp((point - water_rect.xy) / water_rect.zw, vec2(0.0), vec2(1.0));
	vec2 at = uv * vec2(last);
	ivec2 low = ivec2(floor(at));
	ivec2 high = min(low + ivec2(1), last);
	vec2 t = fract(at);
	float a = mix(texelFetch(regional_bed, low, 0).r, texelFetch(regional_bed, ivec2(high.x, low.y), 0).r, t.x);
	float b = mix(texelFetch(regional_bed, ivec2(low.x, high.y), 0).r, texelFetch(regional_bed, high, 0).r, t.x);
	return mix(a, b, t.y);
}

vec3 mapped_surface(vec2 point, vec3 amplitudes) {
	if (!regional_enabled) {
		return coastal_surface(point, amplitudes, 1.0e6);
	}
	float depth = regional_depth(point);
	float total = amplitudes.x + amplitudes.y + amplitudes.z;
	float gain = total > 0.0 ? min(1.0, max(0.0, depth) * 0.39 / total) : 1.0;
	float height = wave(wave_a, phase_offsets.x, amplitudes.x, point).x
		+ wave(wave_b, phase_offsets.y, amplitudes.y, point).x
		+ wave(wave_c, phase_offsets.z, amplitudes.z, point).x;
	vec3 result = vec3(height * gain, depth, (1.0 - gain) * smoothstep(0.0, 0.4, depth));
	if (coastal_enabled) {
		float blend = smoothstep(0.4, 0.5, max(abs(point.x), abs(point.y)) / coastal_span);
		if (blend < 1.0) {
			result = mix(coastal_surface(point, amplitudes, depth), result, blend);
		}
	}
	// Fade displacement where stretched triangles can no longer resolve waves.
	result.x *= 1.0 - smoothstep(32.0, 90.0, distance(point, water_focus));
	return result;
}

float water_hash(vec2 p) {
	vec3 u = fract(vec3(p.xyx) * vec3(0.1031, 0.11369, 0.13787));
	u += dot(u, u.yzx + 19.19);
	return fract((u.x + u.y) * u.z);
}

float water_noise(vec2 p) {
	vec2 cell = floor(p);
	vec2 t = smoothstep(vec2(0.0), vec2(1.0), fract(p));
	return mix(mix(water_hash(cell), water_hash(cell + vec2(1.0, 0.0)), t.x),
		mix(water_hash(cell + vec2(0.0, 1.0)), water_hash(cell + vec2(1.0)), t.x), t.y);
}

// Swell, small wind streaks and the hull's foam trail share the same water frame.
vec3 regional_color(vec3 base, vec2 point, float depth, float crest_height) {
	vec2 p = point - water_drift;
	float clock = time_seconds;
	float swell = water_noise(p * 0.18 + vec2(clock * 0.18, 0.0));
	vec2 ripple = vec2(dot(p, vec2(0.43, -0.22)), dot(p, vec2(0.81, 1.57))) + vec2(swell, 2.0 * swell - clock * 0.84);
	float detail = water_noise(ripple);
	float flecks = water_noise(ripple * 3.8 + vec2(clock * 0.8, clock * 0.4));
	float glitter = smoothstep(0.72, 0.94, detail * 0.68 + flecks * 0.32);
	float shallows = 1.0 - smoothstep(0.0, 3.5, depth);
	vec3 color = mix(base * vec3(0.41, 0.48, 0.65), vec3(0.024, 0.34, 0.32), shallows);
	color *= 0.58 + swell * 0.41 + detail * 0.43 + crest_height * 0.14;
	color += vec3(0.33, 0.44, 0.52) * (glitter * 0.62 + 0.07 * flecks);
	float wash = 1.0 - smoothstep(0.0, 0.18 + 0.26 * swell + 0.12 * sin(2.0 * clock + detail), depth);
	float foam = wash * (0.36 + flecks * 0.58);
	float speed = length(hull_motion.zw);
	if (speed > 0.34) {
		vec2 heading = hull_motion.zw / speed;
		vec2 relative = point - hull_motion.xy;
		float aft = -dot(relative, heading);
		float across = abs(dot(relative, vec2(-heading.y, heading.x)));
		float trail = abs(across - 0.54 - aft * 0.33 + 0.31 * (detail - 0.5));
		float fade = smoothstep(0.34, 2.6, speed) * smoothstep(-0.7, 0.4, aft)
			* (1.0 - smoothstep(0.0, min(24.0, speed * 3.7), aft));
		foam += fade * (1.0 - smoothstep(0.0, 0.37 + max(aft, 0.0) * 0.06, trail)) * (0.34 + flecks);
	}
	return mix(color, vec3(0.62, 0.85, 0.89), clamp(foam, 0.0, 1.0));
}
