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
uniform vec4 u_view; // from output pixels to canvas pixels: offset, scale
uniform ivec2 u_glyphSize; // of one character in the atlas

out vec4 fragColor;

void main() {
    vec2 pixel = u_view.xy + gl_FragCoord.xy * u_view.zw;

    vec2 gridPixel = pixel - vec2(u_gridOffset);
    ivec2 cell = ivec2(gridPixel / vec2(u_cellSize));
    vec2 local = (gridPixel - vec2(cell * u_cellSize)) / vec2(u_cellSize);

    uvec2 data = texelFetch(u_cells, cell, 0).rg;
    int glyph = int(data.r);
    float light = float(data.g) / 256.0;
    bool isEffect = glyph >= u_numChars;

    vec3 color;
    vec3 background;
    if (u_videoMode) {
        color = adjustColor(texture(u_media, u_cropOffset + pixel / vec2(u_resolution) * u_cropScale).rgb);
        background = color;
    } else {
        color = texelFetch(u_cellColors, cell, 0).rgb;
        background = color * u_bgOpacity;
    }

    ivec2 atlasSize = textureSize(u_atlas, 0);
    int perRow = atlasSize.x / u_glyphSize.x;
    vec2 size = vec2(u_glyphSize);
    vec2 inGlyph = clamp(local * size, vec2(0.5), size - 0.5); // never blends in a neighbor
    float ink = texture(u_atlas, (vec2(glyph % perRow, glyph / perRow) * size + inGlyph) / vec2(atlasSize)).r;
    fragColor = vec4(min(mix(background, isEffect ? vec3(1.0) : color, ink) * light, 1.0), 1.0);
}
