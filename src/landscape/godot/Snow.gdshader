shader_type spatial;
render_mode unshaded, cull_disabled, depth_draw_never;

uniform vec3 shift;
uniform vec3 origin;
uniform vec2 axis;
uniform vec2 wind_travel;
uniform float moment;
uniform float density;
varying float opacity;

void vertex() {
    vec3 flake = vec3(UV, UV2.x);
    float phase = flake.x * TAU;
    float t = phase + moment * (0.88 + 0.72 * flake.y);
    vec3 p = VERTEX + shift;
    p.xz += wind_travel * (0.24 + 0.25 * flake.y) + vec2(sin(t), cos(1.35 * t)) * 0.19;
    p.y += 0.08 * cos(1.63 * t) - moment * (0.76 + 0.91 * flake.z);
    // Film stage builds a local set around the cast. Wrap in the original
    // landscape coordinates, then return the offset to the active camera.
    mat2 heading = mat2(axis, vec2(-axis.y, axis.x));
    vec3 lens = CAMERA_POSITION_WORLD;
    lens.xz = heading * lens.xz;
    vec3 ray = mod(p - lens - origin + 22.0, 44.0) - 22.0;
    ray.xz = transpose(heading) * ray.xz;
    float d = length(ray);
    float weight = smoothstep(flake.x * 0.86, flake.x * 0.86 + 0.14, density);
    opacity = weight * smoothstep(0.6, 2.8, d) * (1.0 - smoothstep(13.0, 22.0, d)) * (0.56 + 0.36 * flake.z);
    vec4 eye = VIEW_MATRIX * vec4(CAMERA_POSITION_WORLD + ray, 1.0);
    VERTEX = CAMERA_POSITION_WORLD + ray;
    float size = (0.024 + 0.05 * flake.y) * (0.92 + 0.08 * cos(t * 2.0));
    POINT_SIZE = clamp(VIEWPORT_SIZE.y * 0.5 * size * abs(PROJECTION_MATRIX[1][1]) / max(0.1, -eye.z), 1.15, 18.0);
}

void fragment() {
    ALBEDO = vec3(0.86, 0.94, 1.0);
    ALPHA = opacity * (1.0 - smoothstep(0.18, 0.50, length(POINT_COORD - 0.5)));
}
