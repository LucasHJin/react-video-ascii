#version 300 es

precision highp float;
precision highp int;
precision highp usampler2D;

#include params.glsl;
#include color.glsl;

uniform sampler2D u_media;
uniform sampler2D u_charVectors;
uniform usampler2D u_scatterState; // 0 = inactive, otherwise (charIdx + 1)
uniform usampler2D u_spreadState;

layout(location = 0) out uvec2 outCell; // atlas glyph, light * 256
layout(location = 1) out vec4 outColor;

const vec3 LUMA = vec3(0.299, 0.587, 0.114);

const vec2 CIRCLES[6] = vec2[6](
    vec2(0.25, 0.25), vec2(0.75, 0.25),
    vec2(0.25, 0.50), vec2(0.75, 0.50),
    vec2(0.25, 0.75), vec2(0.75, 0.75)
);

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

vec2 pixelsToUV(vec2 pixels) {
    return u_cropOffset + pixels / vec2(u_resolution) * u_cropScale;
}

uint matchShape(vec2 cell) {
    vec2 stepUV = vec2(float(u_cellSize.x) / 5.0) / vec2(u_resolution) * u_cropScale / float(u_circleN);

    float sv[6];
    for (int ci = 0; ci < 6; ci++) {
        vec2 centerUV = pixelsToUV(cellToPixels(cell + CIRCLES[ci]));
        float total = 0.0;
        float count = 0.0;
        for (int dx = -u_circleN; dx <= u_circleN; dx++) {
            int extent = int(sqrt(float(u_circleN * u_circleN - dx * dx)) + 0.001);
            for (int dy = -extent; dy <= extent; dy++) {
                total += dot(texture(u_media, centerUV + vec2(dx, dy) * stepUV).rgb, LUMA);
                count++;
            }
        }
        sv[ci] = total / count;
    }

    vec4 shapeA = vec4(sv[0], sv[1], sv[2], sv[3]);
    vec2 shapeB = vec2(sv[4], sv[5]);
    vec4 peaks = max(shapeA, shapeB.xyxy);
    float peak = max(max(peaks.x, peaks.y), max(peaks.z, peaks.w));
    if (peak > 0.0) {
        shapeA *= shapeA / peak;
        shapeB *= shapeB / peak;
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
    for (int i = 0; i < MAX_TRAIL; i++) {
        if (distance(center, u_trail[i].xy) < u_trail[i].z) {
            light = u_mouseBrightness;
            break;
        }
    }
    for (int i = 0; i < MAX_RIPPLES; i++) {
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

    vec2 center = cellToPixels(cell + 0.5);
    vec3 color = texture(u_media, pixelsToUV(center)).rgb;
    outColor = vec4(adjustColor(color), 1.0);

    // effect glyphs follow the regular ones in the atlas
    uint effect = effectGlyph(ivec2(cell));
    if (effect > 0u) {
        outCell = uvec2(uint(u_numChars) + effect - 1u, 256u);
        return;
    }

    uint glyph = 0u;
    if (!u_videoMode) {
        glyph = u_shapeMatching ? matchShape(cell) : uint(floor(dot(color, LUMA) * float(u_numChars - 1)));
    }
    outCell = uvec2(glyph, uint(min(effectLight(center) * 256.0 + 0.5, 65535.0)));
}
