import { REGION_COLS, REGION_ROWS } from './params';
import { createProgram } from './webgl-utils';
import vertexSrc from '../shaders/vertex.glsl';
import regionsSrc from '../shaders/regions.glsl';
import cellSrc from '../shaders/cell.glsl';
import glyphSrc from '../shaders/glyph.glsl';

const TEXTURES = ['media', 'atlas', 'charVectors', 'regions', 'cells', 'cellColors', 'scatterState', 'spreadState', 'zoomAtlas'] as const;

export type TextureName = typeof TEXTURES[number];

export type GLResources = NonNullable<ReturnType<typeof createGLResources>>;

interface Programs {
    regions: WebGLProgram;
    cell: WebGLProgram;
    glyph: WebGLProgram;
    atlas: WebGLUniformLocation | null;
    view: WebGLUniformLocation | null;
    glyphSize: WebGLUniformLocation | null;
}

const programCache = new WeakMap<WebGL2RenderingContext, Programs>();

function getPrograms(gl: WebGL2RenderingContext): Programs | null {
    const cached = programCache.get(gl);
    if (cached && gl.isProgram(cached.cell)) return cached; // a lost context drops its programs

    const regions = createProgram(gl, vertexSrc, regionsSrc);
    const cell = createProgram(gl, vertexSrc, cellSrc);
    const glyph = createProgram(gl, vertexSrc, glyphSrc);
    if (!regions || !cell || !glyph) return null;

    for (const program of [regions, cell, glyph]) {
        gl.useProgram(program);
        TEXTURES.forEach((name, unit) => gl.uniform1i(gl.getUniformLocation(program, `u_${name}`), unit));
    }
    const programs = {
        regions, cell, glyph,
        atlas: gl.getUniformLocation(glyph, 'u_atlas'),
        view: gl.getUniformLocation(glyph, 'u_view'),
        glyphSize: gl.getUniformLocation(glyph, 'u_glyphSize'),
    };
    programCache.set(gl, programs);
    return programs;
}

export function createGLResources(gl: WebGL2RenderingContext) {
    const programs = getPrograms(gl);
    if (!programs) return null;

    // every texture has its own unit
    const textures = {} as Record<TextureName, WebGLTexture>;
    TEXTURES.forEach((name, unit) => {
        const filter = name === 'media' || name === 'zoomAtlas' ? gl.LINEAR : gl.NEAREST;
        textures[name] = gl.createTexture()!;
        gl.activeTexture(gl.TEXTURE0 + unit);
        gl.bindTexture(gl.TEXTURE_2D, textures[name]);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    });

    const regionTarget = gl.createFramebuffer()!;
    const cellTarget = gl.createFramebuffer()!;

    const select = (name: TextureName) => {
        gl.activeTexture(gl.TEXTURE0 + TEXTURES.indexOf(name));
        gl.bindTexture(gl.TEXTURE_2D, textures[name]);
    };

    return {
        programs,
        regionTarget,
        cellTarget,

        select,

        bindAll() {
            TEXTURES.forEach(select);
        },

        // draws the part of the canvas that starts at x, y, enlarged by scale
        drawGlyphs(atlas: 'atlas' | 'zoomAtlas', glyphW: number, glyphH: number, x: number, y: number, scale: number, width: number, height: number) {
            gl.viewport(0, 0, width, height);
            gl.useProgram(programs.glyph);
            gl.uniform1i(programs.atlas, TEXTURES.indexOf(atlas));
            gl.uniform2i(programs.glyphSize, glyphW, glyphH);
            gl.uniform4f(programs.view, x, y + height / scale, 1 / scale, -1 / scale); // webgl counts from the bottom
            gl.drawArrays(gl.TRIANGLES, 0, 3);
        },

        resizeCells(cols: number, rows: number) {
            select('regions');
            gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB10_A2, cols * REGION_COLS, rows * REGION_ROWS, 0, gl.RGBA, gl.UNSIGNED_INT_2_10_10_10_REV, null);
            gl.bindFramebuffer(gl.FRAMEBUFFER, regionTarget);
            gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, textures.regions, 0);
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
            gl.deleteFramebuffer(regionTarget);
            gl.deleteFramebuffer(cellTarget);
        },
    };
}
