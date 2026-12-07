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

vec3 coastal_surface(vec2 position, vec3 amplitudes) {
	vec2 grid = clamp(position / coastal_span + vec2(0.5), vec2(0.0), vec2(1.0));
	vec2 uv = (grid * (coastal_width - 1.0) + vec2(0.5)) / coastal_width;
	vec4 bed = water_texel(coastal_phase, uv);
	vec3 adjusted = amplitudes * water_texel(coastal_gain, uv).rgb;
	float total = adjusted.x + adjusted.y + adjusted.z;
	float limit_factor = total > 0.0 ? min(1.0, max(0.0, bed.r) * 0.39 / total) : 1.0;
	float height = wave(wave_a, phase_offsets.x + bed.g, adjusted.x, position).x
		+ wave(wave_b, phase_offsets.y + bed.b, adjusted.y, position).x
		+ wave(wave_c, phase_offsets.z + bed.a, adjusted.z, position).x;
	return vec3(height * limit_factor, bed.r, (1.0 - limit_factor) * smoothstep(0.0, 0.4, bed.r));
}
