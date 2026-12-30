shader_type canvas_item;
render_mode unshaded, blend_disabled;

// Display RGB, for the compatibility renderer in this project.
// Draw after the game world, before the interface and sound captions.
uniform sampler2D screen_image : hint_screen_texture, repeat_disable, filter_nearest;
uniform vec3 shade0;
uniform vec3 shade1;
uniform vec3 shade2;
uniform vec3 shade3;
uniform vec3 shade4;
uniform float strength : hint_range(0.0, 1.0);
uniform float exposure_gain;
uniform float contrast_gain;
uniform float saturation;
uniform float warmth;
uniform float tint_amount;
uniform float steps_amount;

vec3 ramp(float x) {
    float v = round(x * 255.0) * (4.0 / 255.0);
    if (v < 1.0) return mix(shade0, shade1, v);
    if (v < 2.0) return mix(shade1, shade2, v - 1.0);
    if (v < 3.0) return mix(shade2, shade3, v - 2.0);
    return mix(shade3, shade4, v - 3.0);
}

vec3 neutral(float y) {
    float l = clamp(y * exposure_gain * contrast_gain + (118.0 / 255.0) * (1.0 - contrast_gain), 0.0, 1.0);
    float count = 12.0 - floor(steps_amount * 9.0 + 0.5);
    l = mix(l, floor(l * count + 0.5) / count, steps_amount);
    return clamp(mix(vec3(l), ramp(l), tint_amount) + warmth * vec3(1.0, 0.12, -1.0), vec3(0.0), vec3(1.0));
}

void fragment() {
    vec3 source = textureLod(screen_image, SCREEN_UV, 0.0).rgb;
    float y = dot(source, vec3(0.2126, 0.7152, 0.0722));
    float chroma = saturation * exposure_gain * contrast_gain * (1.0 - 0.32 * steps_amount) * (1.0 - tint_amount);
    float slot = y * 255.0;
    vec3 tone = mix(neutral(floor(slot) / 255.0), neutral(ceil(slot) / 255.0), fract(slot));
    COLOR = vec4(clamp(mix(source, tone + chroma * (source - y), strength), vec3(0.0), vec3(1.0)), 1.0);
}
