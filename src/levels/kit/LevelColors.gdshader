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

// Optional treatments for a fitted actor. This CanvasItem sees the finished
// world image, so find visible contours by contrast rather than lens depth.
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
uniform bool finish_enabled = false;
uniform int surface_kind = 0;
uniform float block_px = 1.0;
uniform float contour_amount = 0.0;
uniform float grain_amount = 0.0;
uniform float glow_amount = 0.0;

float paper_noise(vec2 q) {
    vec3 k = fract(q.xyx * vec3(0.1031, 0.103, 0.0973));
    k += dot(k, k.yzx + 33.33);
    return fract((k.x + k.y) * k.z);
}

vec3 sample_at(vec2 q) {
    return textureLod(screen_image, q, 0.0).rgb;
}

float outline(vec2 uv, vec2 axis, float y) {
    float a = dot(sample_at(uv + axis), LUMA);
    float b = dot(sample_at(uv - axis), LUMA);
    return smoothstep(0.075, 0.38, max(abs(y - a), abs(y - b)));
}

vec3 paint_surface(vec3 tone, vec2 uv, vec2 pixel, float y, float unit) {
    float v = clamp((y * exposure_gain - 118.0 / 255.0) * contrast_gain + 118.0 / 255.0, 0.0, 1.0);
    vec2 pos = uv / (pixel * unit);
    float grain = paper_noise(floor(pos)) - 0.5;
    if (glow_amount > 0.0) {
        // A small cross of bright samples avoids a full mipmapped back buffer.
        vec2 d = pixel * (unit * 5.0);
        vec3 light = sample_at(uv + vec2(d.x, 0.0)) + sample_at(uv - vec2(d.x, 0.0));
        light += sample_at(uv + vec2(0.0, d.y)) + sample_at(uv - vec2(0.0, d.y));
        tone += glow_amount * 0.39 * max(light * 0.25 - 0.55, vec3(0.0));
    }
    if (surface_kind == 1) {
        vec2 tile = fract(mat2(vec2(0.866, 0.5), vec2(-0.5, 0.866)) * pos / 6.0) - 0.5;
        float dots = 1.0 - smoothstep(0.0, 0.15, length(tile) - 0.44 * (1.0 - v));
        tone = mix(tone, shade0, 0.60 * dots);
    } else if (surface_kind == 2) {
        float a = 1.0 - smoothstep(0.06, 0.22, abs(fract((pos.x - pos.y * 0.58) / 5.0) - 0.5));
        float b = 1.0 - smoothstep(0.06, 0.21, abs(fract((pos.y + pos.x * 0.27) / 6.0) - 0.5));
        float hatch = a * (1.0 - smoothstep(0.1, 0.59, v)) + b * (1.0 - smoothstep(0.0, 0.31, v));
        tone = mix(tone, shade0, min(0.7 * hatch, 0.83));
    } else if (surface_kind == 4) {
        float paper = paper_noise(floor(pos * vec2(0.31, 0.97))) - 0.5;
        tone += 0.1 * paper + 0.042 * grain;
    }
    if (contour_amount > 0.0 || surface_kind == 3) {
        vec2 axis = pixel * max(1.0, unit * (0.8 + contour_amount * 0.68));
        float edge = max(outline(uv, vec2(axis.x, 0.0), y), outline(uv, vec2(0.0, axis.y), y));
        if (surface_kind == 3) {
            tone += mix(shade2, shade3, v) * edge * 0.8;
        } else {
            // Preserve facial detail where two nearby ink lines meet.
            tone = mix(tone, shade0, contour_amount * edge * mix(0.52, 0.87, v));
        }
    }
    return tone + grain * grain_amount * 0.48;
}

void fragment() {
    vec2 uv = SCREEN_UV;
    float unit = 1.0 / (max(SCREEN_PIXEL_SIZE.x, SCREEN_PIXEL_SIZE.y) * 720.0);
    if (finish_enabled && block_px > 1.0 && strength > 0.0) {
        float side = round(mix(1.0, block_px, strength) * unit);
        if (side > 1.0) {
            vec2 span = SCREEN_PIXEL_SIZE * side;
            uv = (floor(uv / span) + 0.5) * span;
        }
    }
    vec3 source = sample_at(uv);
    float y = dot(source, LUMA);
    float chroma = saturation * exposure_gain * contrast_gain * (1.0 - 0.32 * steps_amount) * (1.0 - tint_amount);
    float slot = y * 255.0;
    vec3 tone = mix(neutral(floor(slot) / 255.0), neutral(ceil(slot) / 255.0), fract(slot));
    tone += chroma * (source - y);
    if (finish_enabled && strength > 0.0) {
        tone = clamp(paint_surface(tone, uv, SCREEN_PIXEL_SIZE, y, unit), vec3(0.0), vec3(1.0));
    }
    COLOR = vec4(clamp(mix(source, tone, strength), vec3(0.0), vec3(1.0)), 1.0);
}
