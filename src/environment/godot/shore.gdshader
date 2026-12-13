shader_type spatial;
#include "res://shore.gdshaderinc"

uniform float still_level;
varying vec3 shore_point;
varying float shore_up;

void vertex() {
	shore_point = (MODEL_MATRIX * vec4(VERTEX, 1.0)).xyz;
	shore_point.y -= still_level;
	shore_up = normalize(MODEL_NORMAL_MATRIX * NORMAL).y;
}

void fragment() {
	ALBEDO = shore_color(shore_point, shore_up);
	ROUGHNESS = 0.94;
}
