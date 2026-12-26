shader_type spatial;
render_mode unshaded, world_vertex_coords;
uniform vec3 sun;
uniform bool dusk;
varying vec3 place;
void vertex() {
    place = VERTEX;
}
void fragment() {
    vec3 eye = normalize(CAMERA_POSITION_WORLD - place);
    float wave = sin(place.z * 3.1 + sin(place.x * 0.54) + cos(place.x * 0.15 + place.z));
    wave += sin(place.z * 7.1 + cos(place.x * 0.43 + place.z * 1.71)) * 0.53;
    vec3 normal = normalize(vec3(0.046 * cos(place.x + place.z * 3.0), 1.0, wave * 0.085));
    float fleck = pow(max(0.0, dot(reflect(-sun, normal), eye)), 72.0);
    vec3 sea = mix(vec3(0.42, 0.57, 0.65), vec3(0.12, 0.37, 0.41), smoothstep(0.01, 0.22, eye.y));
    vec3 light = dusk ? vec3(0.53, 0.71, 0.93) : vec3(1.0, 0.83, 0.61);
    ALBEDO = sea * (dusk ? 0.66 : 1.0) + light * (fleck * 0.61 + wave * 0.046);
}
