shader_type spatial;
render_mode world_vertex_coords;
uniform vec2 breeze;
uniform float moment;

void vertex(){
    // UV.x is common to a tree, UV.y carries the squared lever arm in metres.
    float bend = 0.72 + 0.18 * sin(moment * 1.7 + UV.x) + 0.10 * sin(moment * 2.9 + UV.x * 0.8);
    float speed = length(breeze);
    VERTEX.xz += breeze * (bend * UV.y * 0.22 * tanh(speed * speed / 290.0) / max(0.001, speed));
}

void fragment(){
    ALBEDO = COLOR.rgb;
    ROUGHNESS = 0.94;
}
