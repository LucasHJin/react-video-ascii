export const MAX_TRAIL = 120;
export const MAX_RIPPLES = 30;
// 15 regions and their average make up a shape, which exactly fills a mat4
export const REGION_COLS = 3;
export const REGION_ROWS = 5;
export const AVERAGE_WEIGHT = 4;

// offsets in 4-byte units, keep in sync with shaders/params.glsl
const OFFSETS = {
    resolution: 0,
    cellSize: 2,
    gridSize: 4,
    gridOffset: 6,
    cropOffset: 8,
    cropScale: 10,
    brightness: 12,
    saturation: 13,
    bgOpacity: 14,
    revealProgress: 15,
    revealType: 16,
    numChars: 17,
    taps: 18,
    shapeMatching: 20,
    videoMode: 21,
    scatterEffect: 22,
    spreadEffect: 23,
    mouseBrightness: 24,
    shapeContrast: 25,
    trailCount: 26,
    rippleCount: 27,
    trail: 28,
    ripples: 28 + MAX_TRAIL * 4,
};
const SIZE = OFFSETS.ripples + MAX_RIPPLES * 4;

type ParamName = keyof typeof OFFSETS;

export function createParams(gl: WebGL2RenderingContext) {
    const floats = new Float32Array(SIZE);
    const ints = new Int32Array(floats.buffer);
    const buffer = gl.createBuffer()!;
    gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer);
    gl.bufferData(gl.UNIFORM_BUFFER, floats, gl.DYNAMIC_DRAW);

    return {
        trail: floats.subarray(OFFSETS.trail, OFFSETS.ripples),
        ripples: floats.subarray(OFFSETS.ripples),

        setFloat(name: ParamName, x: number, y?: number) {
            floats[OFFSETS[name]] = x;
            if (y !== undefined) floats[OFFSETS[name] + 1] = y;
        },

        setInt(name: ParamName, x: number | boolean, y?: number) {
            ints[OFFSETS[name]] = Number(x);
            if (y !== undefined) ints[OFFSETS[name] + 1] = y;
        },

        upload() {
            gl.bindBufferBase(gl.UNIFORM_BUFFER, 0, buffer);
            gl.bufferSubData(gl.UNIFORM_BUFFER, 0, floats);
        },

        destroy() {
            gl.deleteBuffer(buffer);
        },
    };
}
