const CONTEXT_OPTIONS: WebGLContextAttributes = { alpha: false, antialias: false, depth: false };

// browsers drop the oldest context past a limit (as low as 8), so later instances draw through one shared context
const MAX_OWN_CONTEXTS = 4;

export interface Surface {
    gl: WebGL2RenderingContext;
    shared: boolean;
    begin(width: number, height: number): void;
    present(width: number, height: number): void;
    release(): void;
}

const ownCanvases = new WeakSet<HTMLCanvasElement>();
let ownCount = 0;
let sharedGL: WebGL2RenderingContext | null = null;
let sharedCount = 0;

function loseContext(gl: WebGL2RenderingContext) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
}

function createOwnSurface(canvas: HTMLCanvasElement): Surface | null {
    const gl = canvas.getContext('webgl2', CONTEXT_OPTIONS);
    if (!gl) return null;
    ownCanvases.add(canvas);
    ownCount++;

    return {
        gl,
        shared: false,
        begin() {},
        present() {},
        release() {
            ownCount--;
            // react strict mode remounts on the same canvas, so only free contexts of removed ones
            setTimeout(() => {
                if (!canvas.isConnected) loseContext(gl);
            });
        },
    };
}

function createSharedSurface(canvas: HTMLCanvasElement): Surface | null {
    sharedGL ??= document.createElement('canvas').getContext('webgl2', CONTEXT_OPTIONS);
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!sharedGL || !ctx) return null;
    const gl = sharedGL;
    sharedCount++;

    return {
        gl,
        shared: true,
        begin(width, height) {
            if (gl.canvas.width < width) gl.canvas.width = width;
            if (gl.canvas.height < height) gl.canvas.height = height;
        },
        present(width, height) {
            ctx.drawImage(gl.canvas, 0, gl.canvas.height - height, width, height, 0, 0, width, height);
        },
        release() {
            if (--sharedCount > 0) return;
            loseContext(gl);
            sharedGL = null;
        },
    };
}

export function createSurface(canvas: HTMLCanvasElement): Surface | null {
    const own = ownCanvases.has(canvas) || ownCount < MAX_OWN_CONTEXTS;
    // a canvas that was shared before can't switch to webgl
    return (own ? createOwnSurface(canvas) : null) ?? createSharedSurface(canvas);
}
