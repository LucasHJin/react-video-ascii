import type { ParsedProps } from './ascii-props';

const MAX_RIPPLES = 10;

export function createClickEffect(getOptions: () => ParsedProps, getPixelScale: () => number) {
    const ripples: { x: number, y: number, t: number }[] = [];

    return {
        handleClick(x: number, y: number) {
            if (!getOptions().clickEnabled) {
                return;
            }
            ripples.push({ x, y, t: performance.now() });
            if (ripples.length > MAX_RIPPLES) {
                ripples.shift();
            }
        },

        isActive() {
            return getOptions().clickEnabled && ripples.length > 0;
        },

        reset() {
            ripples.length = 0;
        },

        tick(
            gl: WebGL2RenderingContext,
            canvas: HTMLCanvasElement,
            ripplePositionsLoc: WebGLUniformLocation | null,
            rippleRadiiLoc: WebGLUniformLocation | null,
            rippleBrightnessesLoc: WebGLUniformLocation | null,
        ) {
            if (!getOptions().clickEnabled) return;
            const now = performance.now();
            const maxDist = Math.hypot(canvas.width, canvas.height);
            const speedPx = getOptions().clickSpeed * getPixelScale();
            const ripplePositions = new Float32Array(MAX_RIPPLES * 2);
            const rippleRadii = new Float32Array(MAX_RIPPLES);
            const rippleBrightnesses = new Float32Array(MAX_RIPPLES);
            while (ripples.length > 0 && (now - ripples[0].t) * speedPx >= maxDist) {
                ripples.shift();
            }
            for (let i = 0; i < ripples.length; i++) {
                const radius = (now - ripples[i].t) * speedPx;
                const t = radius / maxDist;
                const brightness = 1.0 + (getOptions().clickBrightness - 1.0) * (1 - t ** 2);
                ripplePositions[i * 2] = ripples[i].x;
                ripplePositions[i * 2 + 1] = ripples[i].y;
                rippleRadii[i] = radius;
                rippleBrightnesses[i] = brightness;
            }
            gl.uniform2fv(ripplePositionsLoc, ripplePositions);
            gl.uniform1fv(rippleRadiiLoc, rippleRadii);
            gl.uniform1fv(rippleBrightnessesLoc, rippleBrightnesses);
        },
    };
}
