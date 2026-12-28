#version 300 es

precision highp float;
precision highp int;
precision highp usampler2D;

#include params.glsl;
#include color.glsl;

uniform sampler2D u_regions; // 2 x 3 average colors per cell
uniform sampler2D u_charVectors;
uniform usampler2D u_scatterState; // 0 = inactive, otherwise (charIdx + 1)
uniform usampler2D u_spreadState;

layout(location = 0) out uvec2 outCell; // atlas glyph, light * 256
layout(location = 1) out vec4 outColor;

const vec3 LUMA = vec3(0.299, 0.587, 0.114);

float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031);
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y) * p3.z);
}

float revealThreshold(vec2 cell) {
    vec2 gridSize = vec2(u_gridSize);
    if (u_revealType == 1) return (cell.x + cell.y) / (gridSize.x + gridSize.y - 2.0);
    if (u_revealType == 2) return length(cell / gridSize - 0.5) / 0.7071;
    if (u_revealType == 3) return hash(cell);
    return 0.0;
}

vec2 cellToPixels(vec2 cell) {
    return vec2(u_gridOffset) + cell * vec2(u_cellSize);
}

uint matchShape(vec3 regions[6]) {
    float sv[6];
    for (int i = 0; i < 6; i++) sv[i] = dot(regions[i], LUMA);

    vec4 shapeA = vec4(sv[0], sv[1], sv[2], sv[3]);
    vec2 shapeB = vec2(sv[4], sv[5]);
    vec4 peaks = max(shapeA, shapeB.xyxy);
    float peak = max(max(peaks.x, peaks.y), max(peaks.z, peaks.w));
    if (peak > 0.0) {
        shapeA = peak * pow(shapeA / peak, vec4(u_shapeContrast));
        shapeB = peak * pow(shapeB / peak, vec2(u_shapeContrast));
    }

    uint bestChar = 0u;
    float bestDist = 1e10;
    for (int i = 0; i < u_numChars; i++) {
        vec4 diffA = shapeA - texelFetch(u_charVectors, ivec2(i, 0), 0);
        vec2 diffB = shapeB - texelFetch(u_charVectors, ivec2(i, 1), 0).rg;
        float dist = dot(diffA, diffA) + dot(diffB, diffB);
        if (dist < bestDist) {
            bestDist = dist;
            bestChar = uint(i);
        }
    }
    return bestChar;
}

uint effectGlyph(ivec2 cell) {
    uint state = u_scatterEffect ? texelFetch(u_scatterState, cell, 0).r : 0u;
    if (state == 0u && u_spreadEffect) state = texelFetch(u_spreadState, cell, 0).r;
    return state;
}

float effectLight(vec2 center) {
    float light = 1.0;
    for (int i = 0; i < u_trailCount; i++) {
        if (distance(center, u_trail[i].xy) < u_trail[i].z) {
            light = u_mouseBrightness;
            break;
        }
    }
    for (int i = 0; i < u_rippleCount; i++) {
        vec4 ripple = u_ripples[i];
        if (ripple.w > 1.0 && distance(center, ripple.xy) < ripple.z) light *= ripple.w;
    }
    return light;
}

void main() {
    vec2 cell = floor(gl_FragCoord.xy);
    if (revealThreshold(cell) > u_revealProgress) {
        outCell = uvec2(0u);
        outColor = vec4(0.0);
        return;
    }

    vec3 regions[6];
    vec3 light = vec3(0.0);
    for (int i = 0; i < 6; i++) {
        regions[i] = texelFetch(u_regions, ivec2(cell) * ivec2(2, 3) + ivec2(i % 2, i / 2), 0).rgb;
        light += toLinear(regions[i]) / 6.0;
    }
    vec3 color = toGamma(light);
    outColor = vec4(adjustColor(color), 1.0);

    // effect glyphs follow the regular ones in the atlas
    uint effect = effectGlyph(ivec2(cell));
    if (effect > 0u) {
        outCell = uvec2(uint(u_numChars) + effect - 1u, 256u);
        return;
    }

    uint glyph = 0u;
    if (!u_videoMode) {
        glyph = u_shapeMatching ? matchShape(regions) : uint(dot(color, LUMA) * float(u_numChars - 1) + 0.001);
    }
    outCell = uvec2(glyph, uint(min(effectLight(cellToPixels(cell + 0.5)) * 256.0 + 0.5, 65535.0)));
}
