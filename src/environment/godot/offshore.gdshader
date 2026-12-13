shader_type sky;
render_mode use_debanding;

uniform vec2 drift;
uniform float rain;

float hash_field(vec2 p) {
	vec3 n = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
	n += dot(n, n.yzx + 33.33);
	return fract((n.x + n.z) * n.y);
}

float field(vec2 p) {
	vec2 i = floor(p), a = fract(p);
	a = a * a * (3.0 - 2.0 * a);
	return mix(mix(hash_field(i), hash_field(i + vec2(1, 0)), a.x),
		mix(hash_field(i + vec2(0, 1)), hash_field(i + 1.0), a.x), a.y);
}

float ridge(vec2 p) {
	return field(p) * 0.63 + field(p * 2.31) * 0.24 + field(p * 5.9) * 0.1 + field(p * 14.0) * 0.03;
}

void sky() {
	vec3 d = EYEDIR;
	float r = length(d - normalize(vec3(-0.37, 0.142, -1.0)));
	vec3 backdrop = mix(vec3(1.0, 0.68, 0.44), vec3(0.15, 0.54, 0.8), smoothstep(0.0, 0.32, d.y));
	vec2 p = d.xz * 1.7 / max(0.04, d.y) - drift * 0.0018;
	float vapor = smoothstep(0.4 - 0.28 * rain, 0.73, ridge(p * vec2(0.6, 1.7)));
	backdrop = mix(backdrop, mix(vec3(1.0, 0.86, 0.7), vec3(0.74, 0.79, 0.84), vapor), vapor * smoothstep(0.03, 0.12, d.y));
	backdrop += vec3(1.0, 0.74, 0.33) * (0.32 * exp(-6.0 * r) + 0.32 * exp(-19.0 * r));
	backdrop = mix(backdrop, vec3(1.0, 0.99, 0.8), 1.0 - smoothstep(0.029, 0.031, r));
	float horizon = max(0.0, ridge(d.xz * 9.0) - 0.28) * 0.16;
	backdrop = mix(backdrop, vec3(0.26, 0.36, 0.47), 1.0 - smoothstep(horizon, horizon + 0.0015, d.y));
	float shore = max(0.0, ridge(d.xz * 14.0 + 0.12) - 0.34) * 0.115;
	backdrop = mix(backdrop, vec3(0.09, 0.2, 0.27), 1.0 - smoothstep(shore, shore + 0.001, d.y));
	COLOR = mix(backdrop, vec3(0.34, 0.42, 0.47), rain);
}
