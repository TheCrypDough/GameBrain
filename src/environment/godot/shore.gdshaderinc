// Both engines shade the imported ground in metres relative to still water.
// Use continuous launch coordinates so changing tiles never restarts the grain.
float shore_hash(vec2 p) {
	vec3 v = fract(p.xyx * vec3(0.1031, 0.1030, 0.0973));
	v += dot(v, v.yzx + 33.33);
	return fract((v.x + v.y) * v.z);
}

float shore_noise(vec2 p) {
	vec2 cell = floor(p);
	vec2 t = smoothstep(vec2(0.0), vec2(1.0), fract(p));
	return mix(mix(shore_hash(cell), shore_hash(cell + vec2(1.0, 0.0)), t.x),
		mix(shore_hash(cell + vec2(0.0, 1.0)), shore_hash(cell + vec2(1.0)), t.x), t.y);
}

vec3 shore_color(vec3 point, float upright) {
	vec2 site = point.xz + point.y * vec2(0.37, -0.64);
	float patchiness = shore_noise(site * 0.22);
	float grit = shore_noise(site * 2.3);
	float flecks = shore_noise(site * 12.0);
	float band = point.y + 0.12 * (grit - 0.5) + 0.04 * flecks;
	float strata = shore_noise(vec2(site.x * 0.34 + site.y * 0.19, band * 3.2 + patchiness));
	float cliff = 1.0 - smoothstep(0.73, 0.94, upright + (patchiness - 0.5) * 0.22 + (grit - 0.5) * 0.14);
	float beach = 1.0 - smoothstep(0.42, 1.19, band - 0.85 * patchiness + 0.28 * grit);
	vec3 sand = mix(vec3(0.31, 0.209, 0.113), vec3(0.68, 0.539, 0.315), grit);
	vec3 turf = mix(vec3(0.039, 0.095, 0.047), vec3(0.23, 0.317, 0.093), patchiness);
	vec3 stone = mix(vec3(0.058, 0.075, 0.084), vec3(0.33, 0.321, 0.284), strata * 0.66 + grit * 0.34);
	vec3 ground = mix(mix(turf, sand, beach), stone, cliff);
	float dry = smoothstep(0.11, 0.22, band - 0.1 * patchiness);
	return ground * (0.73 + 0.31 * flecks + 0.22 * grit) * mix(vec3(0.27, 0.34, 0.4), vec3(1.0), dry);
}
