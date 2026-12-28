// keep in sync with lib/params.ts
#define MAX_TRAIL 30
#define MAX_RIPPLES 10

layout(std140) uniform Params {
    ivec2 u_resolution;
    ivec2 u_cellSize;
    ivec2 u_gridSize;
    ivec2 u_gridOffset;
    vec2 u_cropOffset;
    vec2 u_cropScale;
    float u_brightness;
    float u_saturation;
    float u_bgOpacity;
    float u_revealProgress;
    int u_revealType;
    int u_numChars;
    int u_numScatterChars;
    int u_circleN;
    bool u_shapeMatching;
    bool u_videoMode;
    bool u_scatterEffect;
    bool u_spreadEffect;
    float u_mouseBrightness;
    vec4 u_trail[MAX_TRAIL]; // xy, radius
    vec4 u_ripples[MAX_RIPPLES]; // xy, radius, brightness
};
