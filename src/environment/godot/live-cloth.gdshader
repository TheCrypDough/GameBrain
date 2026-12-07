shader_type spatial;
render_mode cull_disabled;

uniform vec4 cloth_color : source_color;
uniform float wetness = 0.0;

void fragment() {
	vec3 face = cross(dFdx(VERTEX), dFdy(VERTEX));
	NORMAL = normalize(length(face) > 0.0000001 ? face : vec3(0.0, 0.0, 1.0));
	float seam = 1.0 - smoothstep(0.01, 0.035, min(min(UV.x, 1.0 - UV.x), 1.0 - UV.y));
	ALBEDO = cloth_color.rgb * (1.0 - seam * 0.60) * (1.0 - wetness * 0.34);
	ROUGHNESS = 0.89 - wetness * 0.33;
}
