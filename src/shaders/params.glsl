// keep in sync with lib/params.ts
#define MAX_TRAIL 120
#define MAX_RIPPLES 30
#define MAX_AREAS 16
#define REGIONS ivec2(3, 5)
#define AVERAGE_WEIGHT 4.0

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
    ivec2 u_taps;
    bool u_shapeMatching;
    bool u_videoMode;
    bool u_scatterEffect;
    bool u_spreadEffect;
    float u_mouseBrightness;
    float u_shapeContrast;
    int u_trailCount;
    int u_rippleCount;
    int u_areaCount;
    vec4 u_trail[MAX_TRAIL]; // xy, radius
    vec4 u_ripples[MAX_RIPPLES]; // xy, radius, brightness
    vec4 u_areas[MAX_AREAS]; // left, top, right, bottom
    vec4 u_areaInks[MAX_AREAS]; // rgb, 1 = own colors, 2 = inverted media colors
    vec4 u_areaBackgrounds[MAX_AREAS]; // rgb, 1 = dark ink on a light background
};
