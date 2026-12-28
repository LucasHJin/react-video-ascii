#version 300 es

precision highp float;
precision highp int;
precision highp usampler2D;

#include params.glsl;
#include color.glsl;

uniform sampler2D u_media;
uniform sampler2D u_atlas;
uniform sampler2D u_cellColors;
uniform usampler2D u_cells;

out vec4 fragColor;

void main() {
    ivec2 pixel = ivec2(gl_FragCoord.xy);
    pixel.y = u_resolution.y - 1 - pixel.y;

    ivec2 gridPixel = pixel - u_gridOffset;
    ivec2 cell = gridPixel / u_cellSize;
    ivec2 local = gridPixel - cell * u_cellSize;

    uvec2 data = texelFetch(u_cells, cell, 0).rg;
    int glyph = int(data.r);
    float light = float(data.g) / 256.0;
    bool isEffect = glyph >= u_numChars;

    vec3 color;
    vec3 background;
    if (u_videoMode) {
        vec2 uv = u_cropOffset + (vec2(pixel) + 0.5) / vec2(u_resolution) * u_cropScale;
        color = adjustColor(texture(u_media, uv).rgb);
        background = color;
    } else {
        color = texelFetch(u_cellColors, cell, 0).rgb;
        background = color * u_bgOpacity;
    }

    int perRow = textureSize(u_atlas, 0).x / u_cellSize.x;
    float ink = texelFetch(u_atlas, ivec2(glyph % perRow, glyph / perRow) * u_cellSize + local, 0).r;
    fragColor = vec4(min(mix(background, isEffect ? vec3(1.0) : color, ink) * light, 1.0), 1.0);
}
