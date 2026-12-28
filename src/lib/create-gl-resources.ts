import { createProgram } from './webgl-utils';
import vertexSrc from '../shaders/vertex.glsl';
import cellSrc from '../shaders/cell.glsl';
import glyphSrc from '../shaders/glyph.glsl';

const TEXTURES = ['media', 'atlas', 'charVectors', 'cells', 'cellColors', 'scatterState', 'spreadState'] as const;

export type TextureName = typeof TEXTURES[number];

export type GLResources = NonNullable<ReturnType<typeof createGLResources>>;

export function createGLResources(gl: WebGL2RenderingContext) {
    const cellProgram = createProgram(gl, vertexSrc, cellSrc);
    const glyphProgram = createProgram(gl, vertexSrc, glyphSrc);
    if (!cellProgram || !glyphProgram) return null;

    for (const program of [cellProgram, glyphProgram]) {
        gl.useProgram(program);
        TEXTURES.forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(program, `u_${name}`), unit));
    }

    // every texture stays bound to its own unit
    const textures = {} as Record<TextureName, WebGLTexture>;
    TEXTURES.forEach((name, unit) => {
        const filter = name === 'media' ? gl.LINEAR : gl.NEAREST;
        textures[name] = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, textures[name]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    });

    const cellTarget = gl.createFramebuffer()!;

    const select = (name: TextureName) => gl.activeTexture(gl.TEXTURE0 + TEXTURES.indexOf(name));

    return {
        cellProgram,
        glyphProgram,
        cellTarget,

        select,

        resizeCells(cols: number, rows: number) {
            select('cells');
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RG16UI, cols, rows, 0, gl.RG_INTEGER, gl.UNSIGNED_SHORT, null);
            select('cellColors');
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, cols, rows, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, cellTarget);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures.cells, 0);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT1, gl.TEXTURE_2D, textures.cellColors, 0);
            gl.drawBuffers([gl.COLOR_ATTACHMENT0, gl.COLOR_ATTACHMENT1]);
            gl.bindFramebuffer(gl.FRAMEBUFFER, null);
        },

        destroy() {
            TEXTURES.forEach(name => gl.deleteTexture(textures[name]));
            gl.deleteFramebuffer(cellTarget);
            gl.deleteProgram(cellProgram);
            gl.deleteProgram(glyphProgram);
        },
    };
}
