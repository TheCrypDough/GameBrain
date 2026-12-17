shader_type spatial;
render_mode unshaded;

// GLB vertex colors are linear. Godot's Compatibility output is sRGB.
void fragment() {
    vec3 c = COLOR.rgb;
    if (OUTPUT_IS_SRGB) {
        vec3 high = 1.055 * pow(max(vec3(0.0), c), vec3(1.0 / 2.4)) - .055;
        c = mix(c * 12.92, high, greaterThan(c, vec3(.0031308)));
    }
    ALBEDO = c;
}
