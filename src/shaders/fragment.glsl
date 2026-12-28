#version 300 es

precision highp float;
precision highp usampler2D;

#include params.glsl;

uniform sampler2D u_texture;
uniform sampler2D u_atlas;
uniform sampler2D u_scatterAtlas;
uniform usampler2D u_fboTexture;
uniform usampler2D u_scatterStateTexture; // 0 = inactive, otherwise (charIdx + 1)
uniform usampler2D u_spreadStateTexture;

out vec4 fragColor;

// hash function to simulate randomness
float hash(vec2 p) {
    vec3 p3 = fract(vec3(p.xyx) * 0.1031); // mix up axes to avoid symmetry
    p3 += dot(p3, p3.yzx + 33.33); // nonlienar mixing + avoid smaller number collapse
    return fract((p3.x + p3.y) * p3.z); // final fract to be between 0 and 1
}

vec3 rgb2hsl(vec3 c) {
    float maxC = max(c.r, max(c.g, c.b));
    float minC = min(c.r, min(c.g, c.b));
    float l = (maxC + minC) * 0.5;
    float d = maxC - minC;
    float h = 0.0, s = 0.0;
    if (d > 0.0) {
        s = d / (1.0 - abs(2.0 * l - 1.0));
        if (maxC == c.r) h = mod((c.g - c.b) / d, 6.0) / 6.0;
        else if (maxC == c.g) h = ((c.b - c.r) / d + 2.0) / 6.0;
        else h = ((c.r - c.g) / d + 4.0) / 6.0;
    }
    return vec3(h, s, l);
}

vec3 hsl2rgb(vec3 c) {
    float h = c.x, s = c.y, l = c.z;
    float a = s * (1.0 - abs(2.0 * l - 1.0));
    vec3 rgb = clamp(abs(mod(h * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
    return l + a * (rgb - 0.5);
}

void main() {
    vec2 resolution = vec2(u_resolution);
    vec2 cellSize = vec2(u_cellSize);
    vec2 gridSize = vec2(u_gridSize);
    vec2 gridOffset = vec2(u_gridOffset);
    vec2 fragCoord = vec2(gl_FragCoord.x, resolution.y - gl_FragCoord.y); // flip y coords
    vec2 gridCoord = fragCoord - gridOffset;
    vec2 cellCoordF = floor(gridCoord / cellSize);
    bool inGrid = all(greaterThanEqual(cellCoordF, vec2(0.0))) && all(lessThan(cellCoordF, gridSize));
    vec2 cellCoord = clamp(cellCoordF, vec2(0.0), gridSize - 1.0);

    if (u_revealType == 1) {
        // reveal effect -> show what should be revealed, make rest black
        float revealThreshold = (cellCoord.x + cellCoord.y) / (gridSize.x + gridSize.y - 2.0);
        if (revealThreshold > u_revealProgress) {
            fragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
        }
    } else if (u_revealType == 2) {
        float dist = length(cellCoord / gridSize - vec2(0.5));
        float revealThreshold = dist / 0.7071; // sqrt of 0.5
        if (revealThreshold > u_revealProgress) {
            fragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
        }
    } else if (u_revealType == 3) {
        float revealThreshold = hash(cellCoord);
        if (revealThreshold > u_revealProgress) {
            fragColor = vec4(0.0, 0.0, 0.0, 1.0);
            return;
        }
    }

    vec2 cellCenter = gridOffset + (cellCoord + 0.5) * cellSize; // figure out center pixel of cell
    // sample per pixel vs per cell center (video vs ascii), then remap into cropped video region
    vec2 rawUV = u_videoMode ? (fragCoord / resolution) : (cellCenter / resolution);
    vec2 sampleUV = u_cropOffset + rawUV * u_cropScale;

    vec3 cellColor = texture(u_texture, sampleUV).rgb;
    float luminosity = dot(cellColor, vec3(0.299, 0.587, 0.114)); // luminance of pixel
    vec3 hsl = rgb2hsl(cellColor);
    hsl.z = clamp(hsl.z * u_brightness, 0.0, 1.0);
    hsl.y = clamp(hsl.y * u_saturation, 0.0, 1.0);
    cellColor = hsl2rgb(hsl);

    vec2 withinCellPos = fract(gridCoord / cellSize);

    // ascii char lookup
    float glyphMask = 0.0;
    if (!u_videoMode && inGrid) {
        uint charInd;
        if (u_shapeMatching) {
            charInd = texelFetch(u_fboTexture, ivec2(cellCoord), 0).r;
        } else {
            charInd = uint(floor(luminosity * (float(u_numChars) - 1.0)));
        }
        float atlasU = (float(charInd) + withinCellPos.x) / float(u_numChars);
        float atlasV = withinCellPos.y;
        glyphMask = texture(u_atlas, vec2(atlasU, atlasV)).r;
    }

    vec3 bgColor = cellColor * u_bgOpacity;

    bool scatterHit = false;
    vec3 scatterColor = vec3(0.0);
    if (u_scatterEffect && inGrid) {
        uint state = texelFetch(u_scatterStateTexture, ivec2(cellCoord), 0).r;
        if (state > 0u) {
            int idx = int(state) - 1;
            float su = (float(idx) + withinCellPos.x) / float(u_numScatterChars);
            float mask = texture(u_scatterAtlas, vec2(su, withinCellPos.y)).r;
            // video mode -> scatter chars composites over video pixel 
            vec3 scatterBg = u_videoMode ? cellColor : bgColor;
            scatterColor = mix(scatterBg, vec3(1.0), mask);
            scatterHit = true;
        }
    }
    
    if (!scatterHit && u_spreadEffect && inGrid) { // scatter takes priority
        uint state = texelFetch(u_spreadStateTexture, ivec2(cellCoord), 0).r;
        if (state > 0u) {
            int idx = int(state) - 1;
            float su = (float(idx) + withinCellPos.x) / float(u_numScatterChars);
            float mask = texture(u_scatterAtlas, vec2(su, withinCellPos.y)).r;
            vec3 scatterBg = u_videoMode ? cellColor : bgColor;
            scatterColor = mix(scatterBg, vec3(1.0), mask);
            scatterHit = true;
        }
    }

    vec3 finalColor;
    if (scatterHit) {
        finalColor = scatterColor;
    } else {
        finalColor = u_videoMode ? cellColor : mix(bgColor, cellColor, glyphMask);

        {
            bool inside = false;
            for (int i = 0; i < MAX_TRAIL; i++) {
                if (distance(cellCenter, u_trail[i].xy) < u_trail[i].z) {
                    inside = true;
                    break;
                }
            }
            if (inside) {
                finalColor = clamp(finalColor * u_mouseBrightness, 0.0, 1.0);
            }
        }

        {
            float boost = 1.0;
            for (int i = 0; i < MAX_RIPPLES; i++) {
                vec4 ripple = u_ripples[i];
                if (ripple.w > 1.0 && distance(cellCenter, ripple.xy) < ripple.z) {
                    boost *= ripple.w;
                }
            }
            if (boost > 1.0) {
                finalColor = clamp(finalColor * boost, 0.0, 1.0);
            }
        }
    }

    fragColor = vec4(finalColor, 1.0);
}
