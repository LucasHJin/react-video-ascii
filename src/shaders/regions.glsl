#version 300 es

precision highp float;
precision highp int;

#include params.glsl;
#include color.glsl;

uniform sampler2D u_media;

out vec4 outColor;

// averages the part of the media behind one region, a sixth of a cell
void main() {
    vec2 size = vec2(u_cellSize) / vec2(2.0, 3.0);
    vec2 toUV = u_cropScale / vec2(u_resolution);
    vec2 start = u_cropOffset + (vec2(u_gridOffset) + floor(gl_FragCoord.xy) * size) * toUV;
    vec2 stepUV = size * toUV / vec2(u_taps);

    vec3 total = vec3(0.0);
    for (int y = 0; y < u_taps.y; y++) {
        for (int x = 0; x < u_taps.x; x++) {
            total += toLinear(textureLod(u_media, start + (vec2(x, y) + 0.5) * stepUV, 0.0).rgb);
        }
    }
    outColor = vec4(toGamma(total / float(u_taps.x * u_taps.y)), 1.0);
}
