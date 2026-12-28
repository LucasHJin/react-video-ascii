import { isIOS } from './webkit';
const CONTEXT_OPTIONS: WebGLContextAttributes = { alpha: false, antialias: false, depth: false };

// browsers drop the oldest context past a limit (as low as 8), so later instances draw through one shared context
const MAX_OWN_CONTEXTS = 4;

export interface Surface {
    gl: WebGL2RenderingContext;
    shared: boolean;
    begin(width: number, height: number): void;
    present(width: number, height: number): void;
    copyTo(target: CanvasRenderingContext2D, x: number, y: number, width: number, height: number): void;
    release(): void;
}

const ownCanvases = new WeakSet<HTMLCanvasElement>();
let ownCount = 0;
let shared: { gl: WebGL2RenderingContext, users: number } | null = null;

function loseContext(gl: WebGL2RenderingContext) {
    gl.getExtension('WEBGL_lose_context')?.loseContext();
}

function watchContext(gl: WebGL2RenderingContext, onRestored: () => void) {
    // browsers only restore a context whose loss event was cancelled
    const onLost = (e: Event) => e.preventDefault();
    gl.canvas.addEventListener('webglcontextlost', onLost);
    gl.canvas.addEventListener('webglcontextrestored', onRestored);
    return () => {
        gl.canvas.removeEventListener('webglcontextlost', onLost);
        gl.canvas.removeEventListener('webglcontextrestored', onRestored);
    };
}

// gl draws into the bottom left corner
function createCopy(gl: WebGL2RenderingContext): Surface['copyTo'] {
    const copiesLate = isIOS();
    return (target, x, y, width, height) => {
        target.drawImage(gl.canvas, 0, gl.canvas.height - height, width, height, x, y, width, height);
        // without this, iOS shows what gl draws next
        if (copiesLate) target.getImageData(x, y, 1, 1);
    };
}

function createOwnSurface(canvas: HTMLCanvasElement, onRestored: () => void): Surface | null {
    const gl = canvas.getContext('webgl2', CONTEXT_OPTIONS);
    if (!gl) return null;
    ownCanvases.add(canvas);
    ownCount++;
    const unwatch = watchContext(gl, onRestored);

    return {
        gl,
        shared: false,
        begin() {},
        present() {},
        copyTo: createCopy(gl),
        release() {
            ownCount--;
            unwatch();
            // react strict mode remounts on the same canvas, so only free contexts of removed ones
            setTimeout(() => {
                if (!canvas.isConnected) loseContext(gl);
            });
        },
    };
}

function createSharedSurface(canvas: HTMLCanvasElement, onRestored: () => void): Surface | null {
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) return null;
    if (!shared || shared.gl.isContextLost()) {
        const newGL = document.createElement('canvas').getContext('webgl2', CONTEXT_OPTIONS);
        if (!newGL) return null;
        shared = { gl: newGL, users: 0 };
    }
    const context = shared;
    const { gl } = context;
    context.users++;
    const unwatch = watchContext(gl, onRestored);
    const copyTo = createCopy(gl);

    return {
        gl,
        shared: true,
        copyTo,
        begin(width, height) {
            if (gl.canvas.width < width) gl.canvas.width = width;
            if (gl.canvas.height < height) gl.canvas.height = height;
        },
        present(width, height) {
            copyTo(ctx, 0, 0, width, height);
        },
        release() {
            unwatch();
            if (--context.users > 0) return;
            loseContext(gl);
            if (shared === context) shared = null;
        },
    };
}

export function createSurface(canvas: HTMLCanvasElement, onRestored: () => void): Surface | null {
    const own = ownCanvases.has(canvas) || ownCount < MAX_OWN_CONTEXTS;
    // a canvas that was shared before can't switch to webgl
    return (own ? createOwnSurface(canvas, onRestored) : null) ?? createSharedSurface(canvas, onRestored);
}
